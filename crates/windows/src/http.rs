//! One HTTP request, for the assistant provider a person typed in. Nothing else in SuperDock contacts another computer.

use crate::{wide, Error, Result};
use std::ffi::c_void;
use windows::core::{PCWSTR, PWSTR};
use windows::Win32::Networking::WinHttp::*;

const LIMIT: usize = 16 << 20;

struct Handle(*mut c_void);
impl Handle {
    fn new(p: *mut c_void) -> Result<Handle> {
        if p.is_null() {
            return Err(windows::core::Error::from_thread().into());
        }
        Ok(Handle(p))
    }
}
impl Drop for Handle {
    fn drop(&mut self) {
        unsafe {
            let _ = WinHttpCloseHandle(self.0);
        }
    }
}

struct Url {
    secure: bool,
    host: String,
    port: u16,
    path: String,
}

fn parse(url: &str) -> Result<Url> {
    let bad = || Error("Use an address such as http://localhost:8080/v1".into());
    let (kind, rest) = url.trim().split_once("://").ok_or_else(bad)?;
    let secure = match kind.to_ascii_lowercase().as_str() {
        "http" => false,
        "https" => true,
        _ => return Err(bad()),
    };
    let (place, path) = rest.split_at(rest.find('/').unwrap_or(rest.len()));
    let (host, port) = match place.rsplit_once(':') {
        Some((h, p)) if !p.ends_with(']') => (h, p.parse().map_err(|_| bad())?),
        _ => (place, if secure { 443 } else { 80 }),
    };
    if host.is_empty() || host.contains(['@', ' ', '?', '#']) || url.chars().any(char::is_control) {
        return Err(bad());
    }
    Ok(Url { secure, host: host.into(), port, path: if path.is_empty() { "/".into() } else { path.into() } })
}

/// True when the address stays on this PC, so the page can say where words go.
pub fn is_local(url: &str) -> bool {
    parse(url).is_ok_and(|u| {
        let h = u.host.trim_matches(['[', ']']);
        h.eq_ignore_ascii_case("localhost") || h.parse::<std::net::IpAddr>().is_ok_and(|a| a.is_loopback())
    })
}

/// Sends JSON when there is a body, and returns the status and text. A key never travels unencrypted to another computer.
pub fn send(url: &str, key: Option<&str>, body: Option<&str>) -> Result<(u32, String)> {
    let u = parse(url)?;
    if !u.secure && key.is_some() && !is_local(url) {
        return Err("Use an https address when the provider needs a key".into());
    }
    unsafe {
        let proxy = if is_local(url) { WINHTTP_ACCESS_TYPE_NO_PROXY } else { WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY };
        let session = Handle::new(WinHttpOpen(windows::core::w!("SuperDock"), proxy, PCWSTR::null(), PCWSTR::null(), 0))?;
        // a model on a small PC can think for minutes before its first word
        WinHttpSetTimeouts(session.0, 5_000, 5_000, 30_000, 600_000)?;
        let host = wide(&u.host);
        let connection = Handle::new(WinHttpConnect(session.0, PCWSTR(host.as_ptr()), u.port, 0))?;
        let (verb, path) = (wide(if body.is_some() { "POST" } else { "GET" }), wide(&u.path));
        let flags = if u.secure { WINHTTP_FLAG_SECURE } else { WINHTTP_OPEN_REQUEST_FLAGS(0) };
        let request = Handle::new(WinHttpOpenRequest(
            connection.0,
            PCWSTR(verb.as_ptr()),
            PCWSTR(path.as_ptr()),
            PCWSTR::null(),
            PCWSTR::null(),
            std::ptr::null(),
            flags,
        ))?;
        // a redirect could carry the key to somebody else
        let never = WINHTTP_OPTION_REDIRECT_POLICY_NEVER.to_ne_bytes();
        WinHttpSetOption(Some(request.0), WINHTTP_OPTION_REDIRECT_POLICY, Some(&never))?;
        let mut head = String::from("Content-Type: application/json\r\n");
        if let Some(k) = key {
            if k.chars().any(char::is_control) {
                return Err("That key is not valid".into());
            }
            head += &format!("Authorization: Bearer {k}\r\n");
        }
        let head: Vec<u16> = head.encode_utf16().collect();
        let b = body.unwrap_or("").as_bytes();
        let away = |_| Error("The provider did not answer. Check that it is running and that the address is right".into());
        WinHttpSendRequest(request.0, Some(&head), Some(b.as_ptr() as _), b.len() as u32, b.len() as u32, 0).map_err(away)?;
        WinHttpReceiveResponse(request.0, std::ptr::null_mut()).map_err(away)?;
        let (mut status, mut size) = (0u32, 4u32);
        WinHttpQueryHeaders(
            request.0,
            WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            PCWSTR(PWSTR::null().0),
            Some(&mut status as *mut _ as _),
            &mut size,
            std::ptr::null_mut(),
        )?;
        let mut out = Vec::new();
        let mut part = vec![0u8; 16 << 10];
        loop {
            let mut n = 0;
            WinHttpReadData(request.0, part.as_mut_ptr() as _, part.len() as u32, &mut n)?;
            if n == 0 {
                break;
            }
            out.extend_from_slice(&part[..n as usize]);
            if out.len() > LIMIT {
                return Err("The provider sent too much".into());
            }
        }
        Ok((status, String::from_utf8_lossy(&out).into_owned()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};

    #[test]
    fn addresses_are_checked() {
        let u = parse("https://example.com/v1").unwrap();
        assert_eq!((u.secure, u.host.as_str(), u.port, u.path.as_str()), (true, "example.com", 443, "/v1"));
        assert_eq!(parse("http://127.0.0.1:81").unwrap().port, 81);
        for bad in ["file:///c:/x", "localhost", "http://", "http://a@b/", "http://a:x/"] {
            assert!(parse(bad).is_err(), "{bad}");
        }
        assert!(is_local("http://localhost:1/") && is_local("http://[::1]:5/") && !is_local("http://localhost.example.com"));
        assert!(send("http://example.com/", Some("k"), None).is_err(), "a key must not leave unencrypted");
    }

    #[test]
    fn talks_to_a_local_provider() {
        let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/v1/x", l.local_addr().unwrap());
        let t = std::thread::spawn(move || {
            let mut s = l.accept().unwrap().0;
            let (mut got, mut b) = (String::new(), [0; 4096]);
            while !got.ends_with("{\"a\":1}") {
                let n = s.read(&mut b).unwrap();
                got += std::str::from_utf8(&b[..n]).unwrap();
            }
            s.write_all(b"HTTP/1.1 201 Created\r\nContent-Length: 2\r\n\r\nok").unwrap();
            got
        });
        assert_eq!(send(&url, Some("secret"), Some("{\"a\":1}")).unwrap(), (201, "ok".into()));
        let got = t.join().unwrap();
        assert!(got.starts_with("POST /v1/x ") && got.contains("Bearer secret"));
    }
}

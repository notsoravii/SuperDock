//! Sends files to a phone or another computer on the same network. It listens only while the person has it on,
//! only for the files they chose, and only behind a long random address.

use crate::host::*;
use serde_json::json;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering::*};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use superdock_core::images;
use superdock_windows::network;

static ON: Mutex<Option<(Arc<AtomicBool>, u16)>> = Mutex::new(None);

pub fn start(paths: &[PathBuf]) -> R {
    stop();
    let files: Vec<PathBuf> = paths.iter().filter(|p| p.is_file()).cloned().collect();
    if files.is_empty() {
        return Err("Zip a folder first, then share the zip".into());
    }
    let ip = network::local_address()?;
    let l = TcpListener::bind((ip, 0))?;
    let port = l.local_addr()?.port();
    let key = crate::agents::secret()?;
    let on = Arc::new(AtomicBool::new(true));
    *locked(&ON) = Some((on.clone(), port));
    let url = format!("http://{ip}:{port}/{key}/");
    std::thread::Builder::new().name("share".into()).spawn(move || {
        let files = Arc::new(files);
        let busy = Arc::new(AtomicUsize::new(0));
        for s in l.incoming().flatten() {
            if !on.load(SeqCst) {
                break;
            }
            if busy.load(SeqCst) >= 8 {
                continue;
            }
            let (files, key, busy, on) = (files.clone(), key.clone(), busy.clone(), on.clone());
            busy.fetch_add(1, SeqCst);
            let _ = std::thread::Builder::new().name("share-one".into()).spawn(move || {
                if let Err(e) = serve(s, &key, &files, &on) {
                    tracing::debug!(error = %e, "a shared file did not finish");
                }
                busy.fetch_sub(1, SeqCst);
            });
        }
    })?;
    Ok(json!({"url": url, "qr": images::qr_svg(&url)?, "n": paths.len()}))
}

pub fn stop() {
    if let Some((on, port)) = locked(&ON).take() {
        on.store(false, SeqCst);
        // wakes the thread that waits for the next visitor, so it can end
        if let Ok(ip) = network::local_address() {
            let _ = TcpStream::connect_timeout(&(ip, port).into(), Duration::from_millis(300));
        }
    }
}

fn escape(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
}

/// Which file a request is for: the list, one of the files, or nothing.
fn wanted(line: &str, key: &str, n: usize) -> Option<Option<usize>> {
    let path = line.strip_prefix("GET /")?.split(' ').next()?;
    let rest = path.strip_prefix(key)?;
    match rest.strip_prefix('/')? {
        "" => Some(None),
        k => k.parse().ok().filter(|k| *k < n).map(Some),
    }
}

fn serve(mut s: TcpStream, key: &str, files: &[PathBuf], on: &AtomicBool) -> std::io::Result<()> {
    s.set_read_timeout(Some(Duration::from_secs(10)))?;
    s.set_write_timeout(Some(Duration::from_secs(30)))?;
    let mut line = String::new();
    let mut r = BufReader::new((&s).take(16 << 10));
    r.read_line(&mut line)?;
    // read the rest of the request, or closing the line makes some browsers show an error
    let mut head = String::new();
    while r.read_line(&mut head)? > 2 {
        head.clear();
    }
    drop(r);
    let safe =
        "X-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\nCache-Control: no-store\r\nConnection: close\r\n";
    let name = |p: &PathBuf| p.file_name().unwrap_or_default().to_string_lossy().into_owned();
    let Some(what) = wanted(&line, key, files.len()) else {
        return write!(s, "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n{safe}\r\n");
    };
    let Some(k) = what else {
        let rows: String =
            files.iter().enumerate().map(|(k, p)| format!("<p><a href=\"{k}\" download>{}</a></p>", escape(&name(p)))).collect();
        let page = format!("<!DOCTYPE html><meta charset=utf-8><meta name=viewport content=\"width=device-width\"><title>SuperDock</title><style>body{{font:18px system-ui;margin:24px;color-scheme:light dark}}a{{word-break:break-word}}</style><h1>Files from this PC</h1>{rows}");
        return write!(
            s,
            "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\n{safe}\r\n{page}",
            page.len()
        );
    };
    let mut f = std::fs::File::open(&files[k])?;
    let all = f.metadata()?.len();
    let n: String = name(&files[k])
        .bytes()
        .map(|b| if b.is_ascii_alphanumeric() || b".-_".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") })
        .collect();
    write!(s, "HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\nContent-Length: {all}\r\nContent-Disposition: attachment; filename*=UTF-8''{n}\r\n{safe}\r\n")?;
    let mut part = vec![0; 256 << 10];
    let mut sent = 0;
    while on.load(Relaxed) {
        let got = f.read(&mut part)?;
        if got == 0 {
            break;
        }
        s.write_all(&part[..got])?;
        sent += got as u64;
    }
    if ready() && sent == all {
        host().tell(json!({"t": "shared", "name": name(&files[k])}));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_right_address_gets_a_file() {
        assert_eq!(wanted("GET /k1/ HTTP/1.1", "k1", 2), Some(None));
        assert_eq!(wanted("GET /k1/1 HTTP/1.1", "k1", 2), Some(Some(1)));
        for bad in [
            "GET / HTTP/1.1",
            "GET /k1/2 HTTP/1.1",
            "GET /k2/0 HTTP/1.1",
            "GET /k1/../0 HTTP/1.1",
            "GET /k1/..%2f HTTP/1.1",
            "POST /k1/0 HTTP/1.1",
        ] {
            assert_eq!(wanted(bad, "k1", 2), None, "{bad}");
        }
    }

    #[test]
    fn sends_the_whole_file() {
        let p = std::env::temp_dir().join(format!("sd share {}.txt", std::process::id()));
        std::fs::write(&p, "hello").unwrap();
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let at = l.local_addr().unwrap();
        let files = vec![p.clone()];
        let t = std::thread::spawn(move || serve(l.accept().unwrap().0, "key", &files, &AtomicBool::new(true)).unwrap());
        let mut c = TcpStream::connect(at).unwrap();
        c.write_all(b"GET /key/0 HTTP/1.1\r\nHost: x\r\n\r\n").unwrap();
        let mut out = String::new();
        c.read_to_string(&mut out).unwrap();
        t.join().unwrap();
        std::fs::remove_file(p).unwrap();
        assert!(out.starts_with("HTTP/1.1 200") && out.ends_with("\r\n\r\nhello") && out.contains("sd%20share"));
    }
}

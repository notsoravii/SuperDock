//! Everything SuperDock asks of Windows. Every function returns a message a person can read when Windows says no.

pub mod apps;
pub mod audio;
pub mod bluetooth;
pub mod capture;
pub mod clipboard;
pub mod cutout;
pub mod drives;
pub mod http;
pub mod input;
pub mod lockbox;
pub mod media;
pub mod network;
pub mod overlay;
pub mod pc;
pub mod procs;
pub mod radio;
pub mod recognise;
pub mod registry;
pub mod sound;
pub mod system;
pub mod video;
pub mod wins;

use windows::core::{HSTRING, PWSTR};
use windows::Win32::System::Com::{CoInitializeEx, CoTaskMemFree, COINIT_MULTITHREADED};

#[derive(Debug)]
pub struct Error(pub String);
pub type Result<T> = std::result::Result<T, Error>;

impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}
impl std::error::Error for Error {}
impl From<&str> for Error {
    fn from(s: &str) -> Self {
        Error(s.into())
    }
}
impl From<String> for Error {
    fn from(s: String) -> Self {
        Error(s)
    }
}
impl From<windows::core::Error> for Error {
    fn from(e: windows::core::Error) -> Self {
        tracing::debug!(error = %e, "windows call failed");
        let m = e.message();
        Error(if m.is_empty() { format!("Windows refused ({:#x})", e.code().0) } else { m })
    }
}
impl From<std::io::Error> for Error {
    fn from(e: std::io::Error) -> Self {
        Error(e.to_string())
    }
}

/// Makes COM ready on this thread. Every worker thread calls this before it uses COM; calling it again is harmless.
pub fn com() {
    thread_local!(static READY: () = unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    });
    READY.with(|_| ());
}

pub(crate) fn wide(s: impl AsRef<std::ffi::OsStr>) -> Vec<u16> {
    use std::os::windows::ffi::OsStrExt;
    s.as_ref().encode_wide().chain([0]).collect()
}
pub(crate) fn from_wide(b: &[u16]) -> String {
    String::from_utf16_lossy(&b[..b.iter().position(|c| *c == 0).unwrap_or(b.len())])
}
/// Reads a string Windows allocated for us, and frees it.
pub(crate) unsafe fn taken(p: PWSTR) -> String {
    let s = p.to_string().unwrap_or_default();
    CoTaskMemFree(Some(p.0 as _));
    s
}
pub(crate) fn h(s: &str) -> HSTRING {
    HSTRING::from(s)
}

/// Starts a program without a console window.
pub fn quiet(program: &str) -> std::process::Command {
    use std::os::windows::process::CommandExt;
    let mut c = std::process::Command::new(program);
    c.creation_flags(0x0800_0000);
    c
}

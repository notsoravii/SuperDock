//! SuperDock application logic. Nothing in this crate opens a window or a network connection.

pub mod access;
pub mod agents;
pub mod files;
pub mod images;
pub mod index;
pub mod license;
pub mod mcp_clients;
pub mod notify;
pub mod packages;
pub mod pdf;
pub mod private;
pub mod projects;
pub mod signing;
pub mod store;
pub mod update;
pub mod usage;
pub use image;

use std::fmt;

/// A message that is safe to show to the person using SuperDock.
#[derive(Debug)]
pub struct Error(pub String);
pub type Result<T> = std::result::Result<T, Error>;

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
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
macro_rules! from {
    ($($t:ty => $m:literal),* $(,)?) => {$(impl From<$t> for Error {
        fn from(e: $t) -> Self { tracing::debug!(error = %e, $m); Error(format!(concat!($m, ": {}"), e)) }
    })*};
}
from! {
    std::io::Error => "The file could not be used",
    rusqlite::Error => "Saved data could not be used",
    zip::result::ZipError => "The archive could not be used",
    image::ImageError => "The picture could not be used",
    lopdf::Error => "The PDF could not be used",
    serde_json::Error => "The data is not valid",
}

pub fn now_ms() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64)
}

pub fn base64(b: &[u8]) -> String {
    base64::Engine::encode(&base64::engine::general_purpose::STANDARD, b)
}
/// The start of a day in milliseconds since 1970, in world time.
pub fn day_start(y: i64, m: i64, d: i64) -> i64 {
    let (y, m) = if m <= 2 { (y - 1, m + 9) } else { (y, m - 3) };
    (y * 365 + y / 4 - y / 100 + y / 400 + (153 * m + 2) / 5 + d - 1 - 719_468) * 86_400_000
}
/// Random bytes from Windows, good enough for keys.
pub fn random(b: &mut [u8]) -> Result<()> {
    getrandom::fill(b).map_err(|_| "Windows gave no random numbers".into())
}

/// Shared by every long job: reports progress from 0 to 1 and stops the job when it returns false.
pub type Progress<'a> = &'a mut dyn FnMut(f32) -> bool;
pub const CANCELLED: &str = "Cancelled";
pub fn step(p: &mut dyn FnMut(f32) -> bool, done: usize, all: usize) -> Result<()> {
    if p(done as f32 / all.max(1) as f32) {
        Ok(())
    } else {
        Err(CANCELLED.into())
    }
}

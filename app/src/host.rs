//! What every part of the app shares: storage, running jobs, the files the page may touch, and messages to the page.

use serde::de::DeserializeOwned;
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicIsize, AtomicU32, Ordering::*};
use std::sync::{Arc, Mutex, MutexGuard, OnceLock};
use std::time::Instant;
use superdock_core::store::Store;
use superdock_windows::{clipboard, wins};
use tauri::{AppHandle, Emitter};

/// An error a person can read.
#[derive(Debug)]
pub struct Fail(pub String);
pub type R<T = Value> = Result<T, Fail>;
macro_rules! fail_from {
    ($($t:ty),*) => {$(impl From<$t> for Fail { fn from(e: $t) -> Self { Fail(e.to_string()) } })*};
}
fail_from!(superdock_core::Error, superdock_windows::Error, std::io::Error, serde_json::Error, tauri::Error, &str, String);

pub fn locked<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

enum Source {
    File(PathBuf),
    Bytes(Arc<Vec<u8>>, &'static str),
}

pub struct Host {
    pub app: AppHandle,
    pub store: Store,
    /// Settings, clips and logs of this Windows account.
    pub data: PathBuf,
    /// Our own window.
    pub main: isize,
    /// The window the person used last that is not ours.
    pub front: AtomicIsize,
    jobs: Mutex<HashMap<u64, Arc<AtomicBool>>>,
    served: Mutex<BTreeMap<u32, Source>>,
    next: AtomicU32,
    known: Mutex<HashSet<String>>,
}

static HOST: OnceLock<Host> = OnceLock::new();
pub fn host() -> &'static Host {
    HOST.get().expect("the host is set before anything runs")
}
pub fn ready() -> bool {
    HOST.get().is_some()
}
pub fn set(app: AppHandle, store: Store, data: PathBuf, main: isize) {
    let known = store.get("host.known").ok().flatten().and_then(|v| serde_json::from_value(v).ok()).unwrap_or_default();
    let _ = HOST.set(Host {
        app,
        store,
        data,
        main,
        front: AtomicIsize::new(wins::front()),
        jobs: Mutex::default(),
        served: Mutex::default(),
        next: AtomicU32::new(1),
        known: Mutex::new(known),
    });
}

fn address(id: u32) -> String {
    format!("http://sd.localhost/{id}")
}
// shortcut: only the newest 600 addresses work, raise it if a page ever shows more pictures at once
const SERVED: usize = 600;
fn keep_newest<T>(all: &mut BTreeMap<u32, T>, id: u32, s: T) {
    all.insert(id, s);
    if all.len() > SERVED {
        all.pop_first();
    }
}

fn plain(p: &Path) -> String {
    p.to_string_lossy().trim_start_matches(r"\\?\").trim_end_matches('\\').to_lowercase()
}

impl Host {
    pub fn tell(&self, v: Value) {
        if let Err(e) = self.app.emit_to("main", "sd", v) {
            tracing::warn!(error = %e, "the page did not get a message");
        }
    }

    /* ---------- files the page may use ---------- */

    /// Remembers a file or folder the person gave to SuperDock, or that SuperDock made. The page can use no other.
    pub fn learn(&self, p: &Path) {
        let mut k = locked(&self.known);
        if k.len() > 5000 {
            k.retain(|p| Path::new(p).exists());
        }
        if k.insert(plain(p)) {
            if let Err(e) = self.store.set("host.known", &json!(*k)) {
                tracing::warn!(error = %e, "could not remember a file");
            }
        }
    }
    pub fn may_use(&self, p: &Path) -> bool {
        if !p.is_absolute() || p.components().any(|c| matches!(c, Component::ParentDir)) {
            return false;
        }
        let k = locked(&self.known);
        let here = PathBuf::from(plain(p));
        let found = here.ancestors().any(|a| k.contains(a.to_string_lossy().trim_end_matches('\\')));
        found
    }
    /// What the page shows about a file. Also gives it permission to use that file.
    pub fn info(&self, p: &Path) -> R {
        let m = std::fs::metadata(p).map_err(|_| Fail(format!("{} is not there anymore", p.display())))?;
        self.learn(p);
        let name = p.file_name().map_or_else(|| p.to_string_lossy().into_owned(), |n| n.to_string_lossy().into_owned());
        Ok(json!({"path": p, "name": name, "size": m.len(), "dir": m.is_dir()}))
    }
    pub fn infos(&self, ps: &[PathBuf]) -> Value {
        ps.iter().filter_map(|p| self.info(p).ok()).collect::<Vec<_>>().into()
    }

    /* ---------- showing files and pictures in the page ---------- */

    fn serve(&self, s: Source) -> u32 {
        let id = self.next.fetch_add(1, Relaxed);
        keep_newest(&mut locked(&self.served), id, s);
        id
    }
    pub fn serve_file(&self, p: &Path) -> String {
        address(self.serve(Source::File(p.into())))
    }
    pub fn serve_bytes(&self, b: Vec<u8>, mime: &'static str) -> String {
        address(self.serve(Source::Bytes(Arc::new(b), mime)))
    }
    /// For a picture that takes the place of an earlier one, such as the desktop behind the glass. `last` holds the two
    /// newest, because the page may still be loading the one before.
    pub fn serve_next(&self, last: &Mutex<[u32; 2]>, b: Vec<u8>, mime: &'static str) -> String {
        let id = self.serve(Source::Bytes(Arc::new(b), mime));
        let mut last = locked(last);
        locked(&self.served).remove(&last[0]);
        *last = [last[1], id];
        address(id)
    }

    /* ---------- long work ---------- */

    pub fn start_job(&self, id: u64) -> Job {
        let on = Arc::new(AtomicBool::new(true));
        locked(&self.jobs).insert(id, on.clone());
        Job { id, on, told: Instant::now() }
    }
    pub fn cancel(&self, id: u64) {
        if let Some(j) = locked(&self.jobs).get(&id) {
            j.store(false, SeqCst);
        }
    }

    /* ---------- secrets, encrypted for this Windows account ---------- */

    pub fn secret(&self, key: &str) -> R<Option<String>> {
        let Some(v) = self.store.get(&format!("host.{key}"))? else { return Ok(None) };
        let b: Vec<u8> = serde_json::from_value(v)?;
        Ok(Some(String::from_utf8_lossy(&clipboard::unprotect(&b)?).into_owned()))
    }
    pub fn set_secret(&self, key: &str, text: &str) -> R<()> {
        let v = if text.is_empty() { Value::Null } else { json!(clipboard::protect(text.as_bytes())?) };
        Ok(self.store.set(&format!("host.{key}"), &v)?)
    }
}

/// Work that shows its progress and can be stopped.
pub struct Job {
    pub id: u64,
    pub on: Arc<AtomicBool>,
    told: Instant,
}
impl Job {
    pub fn go(&mut self, part: f32) -> bool {
        if self.told.elapsed().as_millis() > 100 {
            self.told = Instant::now();
            host().tell(json!({"t": "progress", "job": self.id, "part": part}));
        }
        self.on.load(Relaxed)
    }
}
impl Drop for Job {
    fn drop(&mut self) {
        locked(&host().jobs).remove(&self.id);
    }
}

/// What the page sent with a call. Everything is checked here before it is used.
pub struct Args(pub Value);
impl Args {
    pub fn text(&self, k: &str) -> R<&str> {
        self.0[k].as_str().ok_or_else(|| Fail(format!("{k} is missing")))
    }
    pub fn some(&self, k: &str) -> Option<&str> {
        self.0[k].as_str().filter(|s| !s.is_empty())
    }
    pub fn num(&self, k: &str) -> R<f64> {
        self.0[k].as_f64().filter(|n| n.is_finite()).ok_or_else(|| Fail(format!("{k} is missing")))
    }
    pub fn int(&self, k: &str) -> R<i64> {
        Ok(self.num(k)? as i64)
    }
    pub fn on(&self, k: &str) -> bool {
        self.0[k].as_bool().unwrap_or(false)
    }
    pub fn get<T: DeserializeOwned>(&self, k: &str) -> R<T> {
        serde_json::from_value(self.0[k].clone()).map_err(|_| Fail(format!("{k} is not valid")))
    }
    fn allowed(p: &str) -> R<PathBuf> {
        let p = PathBuf::from(p);
        if !host().may_use(&p) {
            return Err("Choose that file or folder again first".into());
        }
        Ok(p)
    }
    pub fn path(&self, k: &str) -> R<PathBuf> {
        Self::allowed(self.text(k)?)
    }
    pub fn paths(&self, k: &str) -> R<Vec<PathBuf>> {
        let v: Vec<String> = self.get(k)?;
        if v.is_empty() {
            return Err("Choose a file first".into());
        }
        v.iter().map(|p| Self::allowed(p)).collect()
    }
    pub fn job(&self) -> Job {
        host().start_job(self.0["job"].as_u64().unwrap_or(0))
    }
}

/// Answers the page's requests for pictures, sound and video, a part at a time when it asks for one.
pub fn answer(r: tauri::http::Request<Vec<u8>>) -> tauri::http::Response<Vec<u8>> {
    let build = |code: u16| {
        tauri::http::Response::builder()
            .status(code)
            .header("Access-Control-Allow-Origin", "http://tauri.localhost")
            .header("Cache-Control", "no-store")
    };
    let nothing = || build(404).body(Vec::new()).unwrap_or_default();
    if !ready() {
        return nothing();
    }
    let id = r.uri().path().trim_start_matches('/').parse().unwrap_or(0);
    let range = r
        .headers()
        .get("range")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("bytes=")?.split_once('-'))
        .map(|(a, b)| (a.parse::<u64>().unwrap_or(0), b.parse::<u64>().ok()));
    let got = match locked(&host().served).get(&id) {
        Some(Source::File(p)) => Err(p.clone()),
        Some(Source::Bytes(b, mime)) => Ok((b.clone(), *mime)),
        None => return nothing(),
    };
    let read = || -> std::io::Result<tauri::http::Response<Vec<u8>>> {
        use std::io::{Read, Seek, SeekFrom};
        let bad = |e: tauri::http::Error| std::io::Error::other(e);
        let p = match got {
            Ok((b, mime)) => return build(200).header("Content-Type", mime).body(b.to_vec()).map_err(bad),
            Err(p) => p,
        };
        let mut f = std::fs::File::open(&p)?;
        let all = f.metadata()?.len();
        let mime = mime(&p);
        let Some((from, to)) = range else {
            let mut b = Vec::new();
            f.read_to_end(&mut b)?;
            return build(200).header("Content-Type", mime).header("Accept-Ranges", "bytes").body(b).map_err(bad);
        };
        // a film never sits in memory whole
        let to = to.unwrap_or(u64::MAX).min(from.saturating_add(2 << 20)).min(all.saturating_sub(1));
        if from > to {
            return build(416).header("Content-Range", format!("bytes */{all}")).body(Vec::new()).map_err(bad);
        }
        f.seek(SeekFrom::Start(from))?;
        let mut b = Vec::new();
        f.take(to - from + 1).read_to_end(&mut b)?;
        build(206)
            .header("Content-Type", mime)
            .header("Accept-Ranges", "bytes")
            .header("Content-Range", format!("bytes {from}-{to}/{all}"))
            .body(b)
            .map_err(bad)
    };
    read().unwrap_or_else(|_| nothing())
}

fn mime(p: &Path) -> &'static str {
    match p.extension().unwrap_or_default().to_string_lossy().to_lowercase().as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "bmp" => "image/bmp",
        "avif" => "image/avif",
        "ico" => "image/x-icon",
        "mp4" | "m4v" => "video/mp4",
        "mov" => "video/quicktime",
        "webm" => "video/webm",
        "mkv" => "video/x-matroska",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "m4a" | "aac" => "audio/mp4",
        "flac" => "audio/flac",
        "ogg" => "audio/ogg",
        // never a web page: a file must not be able to run as one
        _ => "application/octet-stream",
    }
}

/// A folder of our own inside the data folder.
pub fn folder(name: &str) -> R<PathBuf> {
    let d = host().data.join(name);
    std::fs::create_dir_all(&d)?;
    Ok(d)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_oldest_picture_goes_first_and_a_replaced_one_makes_room() {
        let mut all = BTreeMap::new();
        for id in 1..=SERVED as u32 {
            keep_newest(&mut all, id, ());
        }
        // a picture that is replaced again and again must not push out the ones that are still shown
        for id in 0..5000 {
            all.remove(&(SERVED as u32 + id));
            keep_newest(&mut all, SERVED as u32 + id + 1, ());
        }
        assert!(all.contains_key(&1) && all.len() == SERVED);
        keep_newest(&mut all, 9000, ());
        assert!(!all.contains_key(&1) && all.len() == SERVED);
    }
}

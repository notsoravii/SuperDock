//! What SuperDock notices by itself. Windows tells it about most things. A slow loop looks after the rest, and only while a feature needs it.

use crate::host::*;
use crate::shell;
use serde_json::{json, Map, Value};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicI64, AtomicU32, Ordering::*};
use std::sync::{Mutex, RwLock};
use std::time::Duration;
use superdock_core::{images, notify, now_ms, private};
use superdock_windows::{
    apps, audio, bluetooth, clipboard, drives, input, input::Event, media, network, overlay, procs, system, wins,
};

/// Copies of the settings this file needs, so the loop never has to ask the database.
static SET: RwLock<Option<Map<String, Value>>> = RwLock::new(None);
/// Clipboard changes up to this number were made by SuperDock. One copy can be several changes.
static OURS: AtomicU32 = AtomicU32::new(0);
static DIM: AtomicU32 = AtomicU32::new(0);
static LAST_NOTE: AtomicI64 = AtomicI64::new(0);
static PLAYING: Mutex<Option<(String, String)>> = Mutex::new(None);
static COVER_AT: Mutex<[u32; 2]> = Mutex::new([0; 2]);
static FOLDERS: Mutex<Vec<(PathBuf, drives::Watch)>> = Mutex::new(Vec::new());

fn on(k: &str, usual: bool) -> bool {
    let s = SET.read().unwrap_or_else(|e| e.into_inner());
    match s.as_ref().and_then(|s| s.get(k)) {
        Some(Value::Bool(b)) => *b,
        Some(Value::String(t)) => t == "On",
        _ => usual,
    }
}
/// The number at the start of a choice such as "5 min".
fn minutes(k: &str, usual: u64) -> u64 {
    let s = SET.read().unwrap_or_else(|e| e.into_inner());
    let t = s.as_ref().and_then(|s| s.get(k)).and_then(|v| v.as_str()).unwrap_or_default();
    t.split(' ').next().and_then(|n| n.parse().ok()).unwrap_or(usual)
}
pub fn settings(new: &Map<String, Value>) {
    let mut s = SET.write().unwrap_or_else(|e| e.into_inner());
    let s = s.get_or_insert_default();
    for (k, v) in new.iter().filter(|(k, _)| k.starts_with("p.") || k.starts_with("s.")) {
        // only switches matter here, so long texts are not kept twice
        if v.is_boolean() || v.as_str().is_some_and(|t| t.len() < 40) {
            s.insert(k.clone(), v.clone());
        } else {
            s.remove(k);
        }
    }
    let unseen = s.get("p.nocap").is_some_and(|v| v == "On");
    if ready() && shell::UNSEEN.swap(unseen, SeqCst) != unseen {
        if let Err(e) = wins::hide_from_capture(host().main, unseen) {
            tracing::warn!(error = %e, "could not hide from capture");
        }
    }
}

/// What is selected in the window the person came from. What they had copied comes back afterwards.
pub fn selection() -> R {
    OURS.store(u32::MAX, SeqCst);
    let r = copy_selection();
    OURS.store(clipboard::stamp(), SeqCst);
    r
}
fn copy_selection() -> R {
    let f = host().front.load(SeqCst);
    if !wins::exists(f) {
        return Err("Select some text in another window first".into());
    }
    if wins::front() != f {
        wins::bring(f)?;
        std::thread::sleep(Duration::from_millis(80));
    }
    let old = clipboard::read().ok().flatten();
    let was = clipboard::stamp();
    input::copy();
    for _ in 0..30 {
        std::thread::sleep(Duration::from_millis(20));
        if clipboard::stamp() != was {
            std::thread::sleep(Duration::from_millis(40)); // some apps write their formats one after the other
            let got = clipboard::read()?;
            // a copied picture does not come back, but it is still in Clips
            match old {
                Some(clipboard::Clip::Text(t)) => clipboard::write_text(&t, true)?,
                Some(clipboard::Clip::Files(f)) => clipboard::write_files(&f)?,
                _ => {}
            }
            return match got {
                Some(clipboard::Clip::Text(t)) if !t.trim().is_empty() => Ok(json!(t)),
                _ => Err("There is no text in that selection".into()),
            };
        }
    }
    Err("Select some text first, then press the shortcut".into())
}
pub fn set_dim(p: Option<u32>) {
    DIM.store(p.unwrap_or(0), SeqCst);
    overlay::dim(p, host().front.load(SeqCst));
}

pub fn start() {
    let h = host();
    if let Ok(all) = h.store.all() {
        settings(&all);
    }
    if let Ok(Some(v)) = h.store.get("host.recent") {
        *locked(&RECENT) = serde_json::from_value(v).unwrap_or_default();
    }
    let keys = input::start();
    let run = |name: &str, f: Box<dyn FnOnce() + Send>| {
        if let Err(e) = std::thread::Builder::new().name(name.into()).spawn(f) {
            tracing::error!(error = %e, name, "a watcher did not start");
        }
    };
    run("events", Box::new(move || keys.into_iter().for_each(event)));
    clipboard::listen(clip);
    run("slow", Box::new(slow));
}

/* ---------- keys, pointer and windows ---------- */

fn event(e: Event) {
    let h = host();
    h.tell(match e {
        Event::Shortcut(id) => json!({"t": "shortcut", "id": id}),
        Event::Key { text, ctrl, alt, shift, win, .. } => {
            let v = json!({"t": "key", "text": text, "ctrl": ctrl, "alt": alt, "shift": shift, "win": win});
            to_effects(&v);
            json!({"t": "typed"})
        }
        Event::CapsLock(on) => json!({"t": "caps", "on": on}),
        Event::DoubleCtrl => json!({"t": "double_ctrl"}),
        Event::Click { x, y, right } => return to_effects(&json!({"t": "click", "x": x, "y": y, "right": right})),
        Event::Move { x, y } => return to_effects(&json!({"t": "move", "x": x, "y": y})),
        Event::Front(id) => {
            if !wins::is_app(id) || id == h.main {
                return;
            }
            h.front.store(id, SeqCst);
            used(id);
            wins::to_front_quietly(h.main);
            let dim = DIM.load(SeqCst);
            if dim > 0 {
                overlay::dim(Some(dim), id);
            }
            json!({"t": "front", "id": id, "full": wins::full_screen()})
        }
        Event::Snippet(code) => json!({"t": "snippet", "code": code}),
        Event::Picked { x, y, cancelled } => match superdock_windows::capture::colour(x, y) {
            Ok(c) if !cancelled => json!({"t": "colour", "hex": c}),
            _ => json!({"t": "colour"}),
        },
        Event::Shake { x, y } => json!({"t": "shake", "x": x, "y": y}),
        Event::LockEnded => json!({"t": "lock_end"}),
    });
}
fn to_effects(v: &Value) {
    use tauri::Emitter;
    let _ = host().app.emit_to("effects", "sd", v);
}

/* ---------- recent apps ---------- */

#[derive(serde::Serialize, serde::Deserialize, Clone)]
struct Recent {
    name: String,
    path: String,
    window: isize,
}
static RECENT: Mutex<Vec<Recent>> = Mutex::new(Vec::new());
static RECENT_NEW: AtomicBool = AtomicBool::new(false);

/// Puts the app of this window first. Parts of Windows that only host other things are not apps.
// shortcut: store apps drawn by the Windows frame host are left out, resolve their real program if people miss them
fn used(window: isize) {
    let Some(path) = wins::process(window) else { return };
    let low = path.to_lowercase();
    if low.contains("\\windows\\") && (low.ends_with("host.exe") || low.ends_with("lockapp.exe")) {
        return;
    }
    let mut all = locked(&RECENT);
    all.retain(|r| r.path != path);
    all.insert(0, Recent { name: procs::label(&path), path, window });
    all.truncate(12);
    RECENT_NEW.store(true, SeqCst);
}
fn recent_one(a: &Args) -> R<Recent> {
    let p = a.text("path")?;
    locked(&RECENT).iter().find(|r| r.path == p).cloned().ok_or("That app is not in the list anymore".into())
}
pub fn recent(what: &str, a: &Args) -> R {
    let h = host();
    match what {
        "recent_apps" => Ok(locked(&RECENT)
            .iter()
            .map(|r| json!({"name": r.name, "path": r.path, "open": wins::process(r.window).as_deref() == Some(&r.path)}))
            .collect()),
        "recent_icon" => crate::api::icon(&recent_one(a)?.path, 48, false),
        "recent_open" => {
            let r = recent_one(a)?;
            // window numbers are used again, so it has to be the same program
            if wins::process(r.window).as_deref() == Some(&r.path) {
                wins::bring(r.window)?;
                return Ok(Value::Null);
            }
            // the Start menu entry also starts apps from the store, whose files cannot be started directly
            match h.store.find(&r.name, 20)?.into_iter().find(|f| f.2 == "App" && f.0.eq_ignore_ascii_case(&r.name)) {
                Some(f) => apps::start(&f.1)?,
                None => apps::open(std::path::Path::new(&r.path))?,
            }
            Ok(Value::Null)
        }
        _ => Err("SuperDock does not know that".into()),
    }
}

/* ---------- clipboard ---------- */

/// Windows' own marks for copies that no history should keep are already handled in the clipboard module.
fn clip(from: String) {
    if clipboard::stamp() <= OURS.load(SeqCst) || !on("s.clips", true) {
        return;
    }
    let h = host();
    let kept_out = SET.read().ok().and_then(|s| s.as_ref()?.get("p.neverfrom").and_then(|v| v.as_str().map(str::to_lowercase)));
    if kept_out.is_some_and(|l| l.split(',').any(|x| !x.trim().is_empty() && from.to_lowercase().contains(x.trim()))) {
        return;
    }
    let got = match clipboard::read() {
        Ok(Some(c)) => c,
        Ok(None) => return,
        Err(e) => return tracing::debug!(error = %e, "clipboard not read"),
    };
    let r = (|| -> R<Option<Value>> {
        Ok(Some(match got {
            clipboard::Clip::Text(t) if t.trim().is_empty() || t.len() > 2_000_000 => return Ok(None),
            clipboard::Clip::Text(t) if on("p.csec", true) && private::is_private(&t) => json!({"t": "clip", "private": true}),
            clipboard::Clip::Text(t) => json!({"t": "clip", "text": t, "from": from}),
            clipboard::Clip::Files(p) => json!({"t": "clip", "files": h.infos(&p), "from": from}),
            clipboard::Clip::Picture(b) => {
                let im = images::from_bytes(&b)?;
                let at = folder("clips")?.join(format!("Picture {}.png", now_ms()));
                std::fs::write(&at, images::encode(&im, images::Format::Png, 100)?)?;
                json!({"t": "clip", "picture": h.info(&at)?, "from": from})
            }
        }))
    })();
    match r {
        Ok(Some(v)) => h.tell(v),
        Ok(None) => {}
        Err(e) => tracing::warn!(error = e.0, "a copy was not kept"),
    }
}

/* ---------- folders ---------- */

/// Watches exactly these folders. Finished downloads and new screenshots show up as they land.
pub fn folders(names: &[String]) -> R {
    let mut have = locked(&FOLDERS);
    have.clear();
    let mut failed = Vec::new();
    for n in names {
        let p = if n.contains(['\\', '/']) {
            let p = PathBuf::from(n);
            if !host().may_use(&p) {
                failed.push(n.clone());
                continue;
            }
            p
        } else {
            drives::known(&n.to_lowercase())?
        };
        match drives::watch(&p, |c| {
            // a browser first writes to a temporary name, so the rename is the finished file
            let (drives::Change::Added(p) | drives::Change::Renamed(_, p)) = c else { return };
            let low = p.to_string_lossy().to_lowercase();
            if p.is_dir() || [".tmp", ".part", ".crdownload", ".download", ".ini", "-part"].iter().any(|x| low.ends_with(x)) {
                return;
            }
            std::thread::sleep(Duration::from_millis(400));
            if std::fs::metadata(&p).is_ok_and(|m| m.len() > 0) {
                if let Ok(f) = host().info(&p) {
                    host().tell(json!({"t": "new_file", "file": f, "folder": p.parent()}));
                }
            }
        }) {
            Ok(w) => have.push((p, w)),
            Err(e) => {
                tracing::warn!(error = %e, "folder not watched");
                failed.push(n.clone());
            }
        }
    }
    Ok(json!({"failed": failed}))
}

/* ---------- the slow loop ---------- */

/// The song that plays in any app. The cover is only read again when the song changes.
pub fn playing() -> Value {
    let Some(p) = media::now() else { return Value::Null };
    let key = format!("{}|{}|{}", p.title, p.artist, p.album);
    let mut v = json!(p);
    let mut last = locked(&PLAYING);
    let cover = match &*last {
        Some((k, c)) if *k == key && !c.is_empty() => c.clone(),
        _ => media::cover()
            .and_then(|b| {
                let im = images::from_bytes(&b).ok()?.thumbnail(512, 512);
                Some(host().serve_next(&COVER_AT, images::encode(&im, images::Format::Jpg, 88).ok()?, "image/jpeg"))
            })
            .unwrap_or_default(),
    };
    v["cover"] = json!(cover);
    *last = Some((key, cover));
    v
}

/// Tells the page only when something is different from last time.
struct Told(Value);
impl Told {
    fn new() -> Told {
        Told(json!("never"))
    }
    fn tell(&mut self, t: &str, v: Value) {
        if self.0 != v {
            self.0 = v.clone();
            host().tell(json!({"t": t, "v": v}));
        }
    }
}

fn slow() {
    superdock_windows::com();
    let h = host();
    let (mut song, mut power, mut dev, mut guard, mut disks, mut vol, mut full, mut away) =
        (Told::new(), Told::new(), Told::new(), Told::new(), Told::new(), Told::new(), Told::new(), Told::new());
    let mut devices = bluetooth::Devices::default();
    let mut net = network::traffic().ok();
    let mut day = String::new();
    let mut laptop = true;
    for n in 0u64.. {
        std::thread::sleep(Duration::from_secs(1));
        // nobody sees anything behind the lock screen, so only its end and the counting matter
        if away.0 == true && n % 4 != 1 && n % 60 != 59 {
            continue;
        }
        if n % 2 == 0 && on("s.music", true) {
            song.tell("song", playing());
        }
        if n % 2 == 1 && on("p.volpop", true) {
            let mut bright = vol.0["bright"].as_u64().map(|b| b as u32);
            if laptop && n % 10 == 1 {
                bright = system::laptop_brightness().ok();
                laptop = bright.is_some(); // a desktop PC has none, so it is not asked again
            }
            vol.tell("level", json!({"volume": audio::level(false).ok(), "bright": bright}));
        }
        if n % 3 == 0 {
            full.tell("full", json!(wins::full_screen()));
            // a screen was added, removed or resized
            if let Err(e) = shell::to_screen(None) {
                tracing::debug!(error = e.0, "screen not checked");
            }
        }
        if n % 4 == 1 {
            let locked = system::locked();
            away.tell("away", json!(locked));
            crate::vault::tick(locked, minutes("p.pwlock", 5));
        }
        if n % 10 == 0 {
            power.tell("battery", json!(system::battery()));
        }
        if n % 8 == 0 && on("p.devwatch", true) {
            match devices.read() {
                Ok(d) => dev.tell("devices", json!(d)),
                Err(e) => tracing::debug!(error = %e, "devices not read"),
            }
        }
        if n % 3 == 1 && on("p.guardpop", true) {
            guard.tell("guard", system::in_use().into_iter().map(|(k, app)| json!({"kind": k, "app": app})).collect());
        }
        if n % 5 == 2 {
            disks.tell("drives", json!(drives::list().into_iter().map(|d| json!({"root": d.root, "name": d.name, "removable": d.removable, "low": d.free < 5 << 30 && !d.removable, "free": if d.removable { 0 } else { d.free >> 30 }})).collect::<Vec<_>>()));
        }
        if n % 5 == 3 && on("p.notifpop", false) {
            new_notes();
        }
        if n % 5 == 4 && on("p.ucount", false) && !system::idle(120) {
            let app = wins::about(wins::front()).app;
            if !app.is_empty() {
                let _ = h.store.count("app", &today(), &app, 5);
            }
        }
        if n % 60 == 59 {
            if RECENT_NEW.swap(false, SeqCst) {
                let _ = h.store.set("host.recent", &json!(*locked(&RECENT)));
            }
            if let Ok(now) = network::traffic() {
                if let Some(old) = net {
                    for (name, add) in [("down", now.0.saturating_sub(old.0)), ("up", now.1.saturating_sub(old.1))] {
                        let _ = h.store.count("net", &today(), name, add as i64);
                    }
                }
                net = Some(now);
            }
            // once a day: a backup, and old counts go
            let d = today();
            if day != d {
                day = d;
                if let Err(e) = h.store.backup().and_then(|_| h.store.clean(&system::day(400))) {
                    tracing::warn!(error = %e, "daily upkeep failed");
                }
                match crate::upkeep::own_files() {
                    Ok(0) => {}
                    Ok(bytes) => tracing::info!(bytes, "cleared temporary files nothing uses"),
                    Err(e) => tracing::warn!(error = e.0, "temporary files not cleared"),
                }
            }
        }
    }
}
fn today() -> String {
    system::day(0)
}

fn new_notes() {
    let Ok(local) = crate::api::local_folder() else { return };
    let seen = LAST_NOTE.load(SeqCst);
    match notify::read(&notify::default_file(&local), seen) {
        Ok(list) => {
            LAST_NOTE.store(list.iter().map(|n| n.id).fold(seen.max(1), i64::max), SeqCst);
            // the first look only finds where the list ends, because older ones are not news
            if seen > 0 && !list.is_empty() {
                host().tell(json!({"t": "notes", "n": list.len(), "last": list.last().map(|n| json!({"title": n.title, "text": n.text, "app": n.app, "code": notify::code(&n.text)}))}));
            }
        }
        Err(e) => tracing::debug!(error = %e, "notifications not read"),
    }
}

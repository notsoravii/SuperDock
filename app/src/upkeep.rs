//! Search index, storage cleanup, app updates and the small terminal.

use crate::host::*;
use serde_json::{json, Value};
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::Ordering::*;
use superdock_core::files;
use superdock_windows::{apps, drives, quiet};

/* ---------- search ---------- */

/// Names of installed apps, and of files in the person's own folders. Contents are never read.
pub fn index() -> R<usize> {
    let h = host();
    let list: Vec<(String, String)> = apps::list()?.into_iter().map(|a| (a.name, a.id)).collect();
    h.store.index_replace("App", &list)?;
    let mut out = Vec::new();
    let mut todo: Vec<(PathBuf, u32)> = ["desktop", "documents", "downloads", "pictures", "music", "videos"]
        .iter()
        .filter_map(|k| Some((drives::known(k).ok()?, 0)))
        .collect();
    // shortcut: 30,000 names and 5 folders deep, which keeps the search quick on a small PC
    while let Some((d, depth)) = todo.pop() {
        for e in std::fs::read_dir(&d).into_iter().flatten().flatten() {
            let name = e.file_name().to_string_lossy().into_owned();
            if name.starts_with(['.', '~', '$'])
                || name == "node_modules"
                || name == "target"
                || name == "desktop.ini"
                || out.len() >= 30_000
            {
                continue;
            }
            let p = e.path();
            if depth < 5 && e.file_type().is_ok_and(|t| t.is_dir()) {
                todo.push((p.clone(), depth + 1));
            }
            out.push((name, p.to_string_lossy().into_owned()));
        }
    }
    h.store.index_replace("File", &out)?;
    Ok(list.len() + out.len())
}

/* ---------- storage ---------- */

/// Folders whose contents Windows or an app makes again when it needs them.
fn caches() -> Vec<(&'static str, &'static str, &'static str, PathBuf)> {
    let env = |k: &str| std::env::var_os(k).map(PathBuf::from);
    let (local, win, user) = (env("LOCALAPPDATA"), env("SystemRoot"), env("USERPROFILE"));
    let mut v = Vec::new();
    let mut add = |id, name, why, p: Option<PathBuf>| {
        if let Some(p) = p.filter(|p| p.is_dir()) {
            v.push((id, name, why, p));
        }
    };
    let l = |p: &str| local.as_ref().map(|d| d.join(p));
    let u = |p: &str| user.as_ref().map(|d| d.join(p));
    add("temp", "Temporary files", "Left behind by apps. Only files older than two days are cleared", l("Temp"));
    add("wtemp", "Windows temporary files", "Only files older than two days are cleared", win.as_ref().map(|d| d.join("Temp")));
    add("crash", "Crash reports", "Kept by Windows after an app stops working", l("CrashDumps"));
    add("reports", "Error reports", "Reports Windows has already handled", l(r"Microsoft\Windows\WER"));
    add("shader", "Graphics cache", "Built again the next time an app draws", l("D3DSCache"));
    add("webcache", "Web cache", "Pages Windows apps kept. Downloaded again when needed", l(r"Microsoft\Windows\INetCache"));
    add("nodepk", "Script package cache", "Downloaded again when needed", l("npm-cache"));
    add("rustpk", "Compiler package cache", "Downloaded again when needed", u(r".cargo\registry\cache"));
    add("pypk", "Python package cache", "Downloaded again when needed", l(r"pip\Cache"));
    add("buildpk", "Build tool cache", "Downloaded again when needed", u(r".gradle\caches"));
    v
}

pub fn storage(a: &Args) -> R {
    let mut j = a.job();
    let drive = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".into());
    let (free, total) = drives::space(&format!("{drive}\\"))?;
    let all = caches();
    // most of the time is spent waiting for the disk, so the folders are read side by side
    let (tx, rx) = std::sync::mpsc::channel();
    let on = j.on.clone();
    let sizes = std::thread::scope(|s| {
        for (n, c) in all.iter().enumerate() {
            let (tx, on) = (tx.clone(), &on);
            s.spawn(move || tx.send((n, files::folder_size(&c.3, &|| on.load(Relaxed)))));
        }
        drop(tx);
        let mut sizes = vec![0; all.len()];
        for (k, (n, bytes)) in rx.iter().enumerate() {
            sizes[n] = bytes;
            j.go((k + 1) as f32 / all.len() as f32);
        }
        sizes
    });
    if !on.load(Relaxed) {
        return Err("Cancelled".into());
    }
    let mut items = Vec::new();
    for ((id, name, info, p), bytes) in all.iter().zip(sizes) {
        if bytes > 1 << 20 {
            host().learn(p);
            items.push(json!({"id": id, "name": name, "info": info, "path": p, "bytes": bytes}));
        }
    }
    items.sort_by_key(|i| std::cmp::Reverse(i["bytes"].as_u64()));
    let (n, bytes) = drives::bin()?;
    Ok(json!({"drive": drive, "free": free, "total": total, "items": items, "bin": {"n": n, "bytes": bytes}}))
}

/// Clears one place the person chose. Files in use, and new temporary files, stay.
pub fn storage_clear(id: &str) -> R {
    if id == "bin" {
        drives::empty_bin()?;
        return Ok(json!({"freed": 0}));
    }
    let (_, name, _, dir) = caches().into_iter().find(|c| c.0 == id).ok_or("That place is not in the list")?;
    let age = if id.ends_with("temp") { 2 * 86_400 } else { 0 };
    let freed = clear(&dir, age);
    host().store.log("files", &json!({"did": "Cleared", "what": name, "bytes": freed}))?;
    Ok(json!({"freed": freed}))
}

/// Empties a folder and keeps the folder itself. Links are never followed, so nothing outside it can go.
fn clear(dir: &Path, older_than: u64) -> u64 {
    let mut freed = 0;
    for e in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        let Ok(m) = std::fs::symlink_metadata(e.path()) else { continue };
        if m.is_dir() && !m.file_type().is_symlink() {
            freed += clear(&e.path(), older_than);
            let _ = std::fs::remove_dir(e.path()); // only goes when it is empty
        } else if m.is_file() {
            let old = m.modified().ok().and_then(|t| t.elapsed().ok()).is_some_and(|t| t.as_secs() >= older_than);
            if old && std::fs::remove_file(e.path()).is_ok() {
                freed += m.len();
            }
        }
    }
    freed
}

/// Copies SuperDock made for itself, in `work` and `clips`. They go after a week, unless a saved list still names them.
pub fn own_files() -> R<u64> {
    if after_damage(&host().data) {
        return Ok(0);
    }
    let saved = serde_json::to_string(&host().store.all()?)?;
    Ok(unused(&folder("work")?, &saved, 7 * 86_400) + unused(&folder("clips")?, &saved, 7 * 86_400))
}
/// A damaged database was set aside here, so the lists may be old or empty and the files may be all that is left.
fn after_damage(data: &Path) -> bool {
    let aside = |e: std::fs::DirEntry| e.file_name().to_string_lossy().starts_with("superdock.damaged-");
    std::fs::read_dir(data).map_or(true, |d| d.flatten().any(aside))
}
fn unused(dir: &Path, saved: &str, older_than: u64) -> u64 {
    let mut freed = 0;
    for e in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        let Ok(m) = e.metadata() else { continue };
        let old = m.modified().ok().and_then(|t| t.elapsed().ok()).is_some_and(|t| t.as_secs() >= older_than);
        // a name that cannot be written as text cannot be looked for, so that file stays
        let named = e.file_name().to_str().is_none_or(|n| saved.contains(n));
        if m.is_file() && old && !named && std::fs::remove_file(e.path()).is_ok() {
            freed += m.len();
        }
    }
    freed
}

/* ---------- app updates, through the package manager that comes with Windows ---------- */

pub fn app_updates() -> R {
    let o = quiet("winget.exe")
        .args(["upgrade", "--disable-interactivity", "--accept-source-agreements"])
        .output()
        .map_err(|_| "Windows has no package manager on this PC. It comes with App Installer")?;
    Ok(json!(table(&String::from_utf8_lossy(&o.stdout))))
}

/// The program prints a table with columns as wide as their longest text, so the header tells where each one starts.
fn table(text: &str) -> Vec<Value> {
    let lines: Vec<&str> = text.lines().map(|l| l.rsplit('\r').next().unwrap_or(l)).collect();
    let Some(bar) = lines.iter().position(|l| l.len() > 20 && l.chars().all(|c| c == '-')) else { return Vec::new() };
    let Some(head) = bar.checked_sub(1).map(|n| lines[n].chars().collect::<Vec<_>>()) else { return Vec::new() };
    let mut at: Vec<usize> = (0..head.len()).filter(|&n| head[n] != ' ' && (n == 0 || head[n - 1] == ' ')).collect();
    at.push(usize::MAX);
    if at.len() < 5 {
        return Vec::new();
    }
    let rows = lines[bar + 1..].iter().map_while(|l| {
        let c: Vec<char> = l.chars().collect();
        let part = |k: usize| {
            c.get(at[k]..at[k + 1].min(c.len())).map(|p| p.iter().collect::<String>().trim().to_string()).unwrap_or_default()
        };
        let (name, id, have, new) = (part(0), part(1), part(2), part(3));
        // the table ends with a line that counts it
        (!new.is_empty() && !id.contains(' ')).then(|| json!({"name": name, "id": id, "have": have, "new": new}))
    });
    rows.collect()
}

pub fn app_update(id: &str) -> R {
    if id.is_empty()
        || id.len() > 120
        || id.starts_with('-')
        || !id.chars().all(|c| c.is_ascii_alphanumeric() || "._-+".contains(c))
    {
        return Err("That is not an app id".into());
    }
    let o = quiet("winget.exe")
        .args([
            "upgrade",
            "--id",
            id,
            "--exact",
            "--silent",
            "--disable-interactivity",
            "--accept-package-agreements",
            "--accept-source-agreements",
        ])
        .output()?;
    if !o.status.success() {
        let text = String::from_utf8_lossy(&o.stdout).into_owned();
        let last = text
            .lines()
            .map(|l| l.rsplit('\r').next().unwrap_or(l).trim())
            .rfind(|l| l.len() > 10)
            .unwrap_or("The update did not finish");
        return Err(Fail(last.chars().take(200).collect()));
    }
    Ok(Value::Null)
}

/* ---------- terminal ---------- */

/// Runs one command in PowerShell and passes its output on line by line. The page keeps the folder for the next one.
pub fn terminal(a: &Args) -> R {
    let h = host();
    let j = a.job();
    let at = a
        .some("folder")
        .map(PathBuf::from)
        .filter(|p| p.is_dir())
        .or_else(|| std::env::var_os("USERPROFILE").map(PathBuf::from))
        .unwrap_or_default();
    // the last line says where the command ended up, so cd works from one command to the next
    let mark = format!("superdock-{}", crate::agents::secret()?);
    let script = format!("[Console]::OutputEncoding=[Text.Encoding]::UTF8\n& {{\n{}\n}} 2>&1 | Out-String -Stream -Width 160\n\"{mark}$((Get-Location).ProviderPath)\"", a.text("command")?);
    let encoded: Vec<u8> = script.encode_utf16().flat_map(u16::to_le_bytes).collect();
    let mut c = quiet("powershell.exe")
        .args(["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", &superdock_core::base64(&encoded)])
        .current_dir(&at)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()?;
    let out = c.stdout.take().ok_or("The terminal did not start")?;
    let (on, pid) = (j.on.clone(), c.id());
    let ended = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    let e = ended.clone();
    std::thread::spawn(move || {
        while !e.load(Relaxed) {
            if !on.load(Relaxed) {
                // the command may have started others, and stopping only the shell would leave them running
                let _ = quiet("taskkill.exe").args(["/T", "/F", "/PID", &pid.to_string()]).output();
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(150));
        }
    });
    let mut folder = at;
    let mut r = BufReader::new(out);
    let mut b = Vec::new();
    while r.read_until(b'\n', &mut b).unwrap_or(0) > 0 {
        let l = String::from_utf8_lossy(&b).trim_end().to_string();
        b.clear();
        if let Some(d) = l.strip_prefix(&mark) {
            folder = d.into();
        } else {
            h.tell(json!({"t": "term", "job": j.id, "text": l}));
        }
    }
    let _ = c.wait();
    ended.store(true, Relaxed);
    Ok(json!({"folder": folder}))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_update_table() {
        let t = "\r - \r \rName         Id            Version Available Source\r\n--------------------------------------------------\r\nPaint Tool   Maker.Paint   1.0     1.2       main\r\nÜber Editor  Maker.Editor  8.1     8.2       main\r\n2 upgrades available.\r\n";
        let v = table(t);
        assert_eq!(v.len(), 2);
        assert_eq!(v[1], json!({"name": "Über Editor", "id": "Maker.Editor", "have": "8.1", "new": "8.2"}));
        assert!(table("No installed package found").is_empty());
    }

    #[test]
    fn clearing_keeps_new_files_and_the_folder() {
        let d = std::env::temp_dir().join(format!("sd-clear-{}", std::process::id()));
        std::fs::create_dir_all(d.join("a/b")).unwrap();
        std::fs::write(d.join("a/b/x"), "12345").unwrap();
        assert_eq!(clear(&d, 3600), 0);
        assert!(d.join("a/b/x").exists());
        assert_eq!(clear(&d, 0), 5);
        assert!(d.exists() && !d.join("a").exists());
        std::fs::remove_dir(d).unwrap();
    }

    #[test]
    fn own_files_stay_while_a_list_names_them_or_they_are_new() {
        let d = std::env::temp_dir().join(format!("sd-own-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        for n in ["1 kept.png", "2 gone.png", "3 \u{e9}t\u{e9}.png"] {
            std::fs::write(d.join(n), "1234").unwrap();
        }
        let saved = json!({"x.tray": [{"path": d.join("1 kept.png")}, {"path": d.join("3 \u{e9}t\u{e9}.png")}]}).to_string();
        assert_eq!(unused(&d, &saved, 3600), 0, "new files stay");
        assert_eq!(unused(&d, &saved, 0), 4);
        assert!(d.join("1 kept.png").exists() && d.join("3 \u{e9}t\u{e9}.png").exists() && !d.join("2 gone.png").exists());
        assert!(!after_damage(&d));
        std::fs::write(d.join("superdock.damaged-17"), "").unwrap();
        assert!(after_damage(&d), "nothing is cleared while a damaged database waits there");
        std::fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn update_ids_cannot_be_options() {
        for bad in ["", "--all", "a b", "a;b", "a\"b"] {
            assert!(app_update(bad).is_err(), "{bad}");
        }
    }
}

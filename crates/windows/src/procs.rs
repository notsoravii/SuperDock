//! Running programs, what starts with Windows, and which program keeps a file open.

use crate::{from_wide, h, registry as reg, wins, Result};
use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Instant;
use windows::core::{PCWSTR, PWSTR};
use windows::Win32::Foundation::*;
use windows::Win32::System::Diagnostics::ToolHelp::*;
use windows::Win32::System::ProcessStatus::*;
use windows::Win32::System::RestartManager::*;
use windows::Win32::System::Threading::*;

/* ---------- running programs ---------- */

#[derive(Serialize)]
pub struct Running {
    pub name: String,
    pub processes: usize,
    pub memory: u64,
    /// Share of the whole processor since the last look, 0 to 1.
    pub cpu: f64,
    /// Windows needs it, or it is SuperDock, so it cannot be ended here.
    pub keep: bool,
}

struct One {
    pid: u32,
    parent: u32,
    path: String,
}

fn processes() -> Result<Vec<One>> {
    let mut out = Vec::new();
    unsafe {
        let all = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0)?;
        let mut e = PROCESSENTRY32W { dwSize: size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut more = Process32FirstW(all, &mut e);
        while more.is_ok() {
            // programs of Windows or another account do not tell us their path, and nothing could be done with them
            if let Some(path) = wins::process_path(e.th32ProcessID) {
                out.push(One { pid: e.th32ProcessID, parent: e.th32ParentProcessID, path });
            }
            more = Process32NextW(all, &mut e);
        }
        let _ = CloseHandle(all);
    }
    Ok(out)
}

/// SuperDock, also another copy of it, and everything it started, such as the web view that draws it.
fn ours(pid: u32, all: &[One]) -> bool {
    let me = std::process::id();
    let mut at = pid;
    for _ in 0..16 {
        if at == me {
            return true;
        }
        match all.iter().find(|p| p.pid == at) {
            Some(p) if Path::new(&p.path).file_name().is_some_and(|n| n.eq_ignore_ascii_case("superdock.exe")) => return true,
            Some(p) => at = p.parent,
            None => return false,
        }
    }
    false
}

/// Reading a program's own name opens its file, so each is read once.
pub fn label(path: &str) -> String {
    static NAMES: Mutex<Option<HashMap<String, String>>> = Mutex::new(None);
    let mut names = NAMES.lock().unwrap_or_else(|e| e.into_inner());
    names.get_or_insert_default().entry(path.into()).or_insert_with(|| wins::path_label(path)).clone()
}
fn name_of(p: &One, all: &[One]) -> String {
    if ours(p.pid, all) {
        "SuperDock".into()
    } else {
        label(&p.path)
    }
}
fn of_windows(path: &str) -> bool {
    path.to_lowercase().contains("\\windows\\")
}

/// Memory in bytes, and processor time in units of 100 nanoseconds.
fn use_of(pid: u32) -> Option<(u64, u64)> {
    unsafe {
        let p = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut m = PROCESS_MEMORY_COUNTERS::default();
        let (mut a, mut b, mut kernel, mut user) = Default::default();
        let got = GetProcessMemoryInfo(p, &mut m, size_of::<PROCESS_MEMORY_COUNTERS>() as u32)
            .and_then(|_| GetProcessTimes(p, &mut a, &mut b, &mut kernel, &mut user));
        let _ = CloseHandle(p);
        got.ok()?;
        let n = |f: FILETIME| (f.dwHighDateTime as u64) << 32 | f.dwLowDateTime as u64;
        Some((m.WorkingSetSize as u64, n(kernel) + n(user)))
    }
}

type Look = (Instant, HashMap<u32, u64>);

/// One row for each program, the one with the most memory first.
pub fn running() -> Result<Vec<Running>> {
    static LAST: Mutex<Option<Look>> = Mutex::new(None);
    let all = processes()?;
    let cores = std::thread::available_parallelism().map_or(1, |n| n.get()) as f64;
    let mut last = LAST.lock().unwrap_or_else(|e| e.into_inner());
    let now = Instant::now();
    let mut times = HashMap::new();
    let mut out: HashMap<String, Running> = HashMap::new();
    for p in &all {
        let Some((memory, time)) = use_of(p.pid) else { continue };
        times.insert(p.pid, time);
        let cpu = last.as_ref().and_then(|(at, was)| {
            let spent = time.checked_sub(*was.get(&p.pid)?)? as f64 / 1e7;
            Some(spent / now.duration_since(*at).as_secs_f64().max(0.05) / cores)
        });
        let name = name_of(p, &all);
        let keep = name == "SuperDock" || of_windows(&p.path);
        let row = out.entry(name.clone()).or_insert(Running { name, processes: 0, memory: 0, cpu: 0.0, keep: false });
        row.processes += 1;
        row.memory += memory;
        row.cpu = (row.cpu + cpu.unwrap_or(0.0)).min(1.0);
        row.keep |= keep;
    }
    *last = Some((now, times));
    let mut out: Vec<Running> = out.into_values().collect();
    out.sort_by_key(|r| std::cmp::Reverse(r.memory));
    Ok(out)
}

/// Ends one program at once. It cannot save first.
pub fn end(pid: u32) -> Result<()> {
    if pid <= 4 || ours(pid, &processes()?) || wins::process_path(pid).is_none_or(|p| of_windows(&p)) {
        return Err("That belongs to Windows or to SuperDock, so it stays open".into());
    }
    unsafe {
        let p = OpenProcess(PROCESS_TERMINATE, false, pid).map_err(|_| "Windows did not allow ending that program")?;
        let r = TerminateProcess(p, 1);
        let _ = CloseHandle(p);
        Ok(r?)
    }
}

/// Ends every process of a program from the list, and answers how many there were.
pub fn end_app(name: &str) -> Result<usize> {
    let all = processes()?;
    let hit: Vec<u32> = all.iter().filter(|p| name_of(p, &all) == name).map(|p| p.pid).collect();
    if hit.iter().any(|&pid| ours(pid, &all)) {
        return Err("SuperDock stays open. Quit it from its own menu".into());
    }
    if hit.is_empty() {
        return Err(format!("{name} is not running anymore").into());
    }
    let (mut n, mut fail) = (0, None);
    for pid in hit {
        match end(pid) {
            Ok(()) => n += 1,
            // ending the first process often ends the others
            Err(_) if wins::process_path(pid).is_none() => {}
            Err(e) => fail = Some(e),
        }
    }
    match fail {
        Some(e) if n == 0 => Err(e),
        _ => Ok(n),
    }
}

/* ---------- what starts with Windows ---------- */

#[derive(Serialize)]
pub struct Startup {
    pub id: String,
    pub name: String,
    pub command: String,
    pub on: bool,
    /// Entries for every account need administrator rights, so Windows Settings changes those.
    pub can: bool,
}

const RUN: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\Run";
const RUN32: &str = "Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run";
const APPROVED: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved";

/// Windows notes the choice of Task Manager in twelve bytes. An odd first byte means off.
fn approved(root: reg::HKEY, kind: &str, name: &str) -> bool {
    reg::bytes(root, &format!("{APPROVED}\\{kind}"), name).is_none_or(|b| b.first().is_none_or(|b| b & 1 == 0))
}
fn startup_folder() -> Option<PathBuf> {
    Some(PathBuf::from(std::env::var_os("APPDATA")?).join("Microsoft\\Windows\\Start Menu\\Programs\\Startup"))
}

pub fn startup() -> Vec<Startup> {
    let mut out = Vec::new();
    for (root, path, kind, can) in
        [(reg::USER, RUN, "Run", true), (reg::MACHINE, RUN, "Run", false), (reg::MACHINE, RUN32, "Run32", false)]
    {
        for name in reg::names(root, path) {
            // SuperDock has its own switch in About, and two switches for one thing would disagree
            if name.is_empty() || can && name == "SuperDock" {
                continue;
            }
            let command = reg::text(root, path, &name).unwrap_or_default();
            out.push(Startup { on: approved(root, kind, &name), id: format!("{kind}\\{name}"), name, command, can });
        }
    }
    for e in startup_folder().and_then(|d| std::fs::read_dir(d).ok()).into_iter().flatten().flatten() {
        let file = e.file_name().to_string_lossy().into_owned();
        if file.eq_ignore_ascii_case("desktop.ini") {
            continue;
        }
        let name = e.path().file_stem().unwrap_or_default().to_string_lossy().into_owned();
        let command = e.path().to_string_lossy().into_owned();
        out.push(Startup {
            on: approved(reg::USER, "StartupFolder", &file),
            id: format!("StartupFolder\\{file}"),
            name,
            command,
            can: true,
        });
    }
    out.sort_by_key(|s| s.name.to_lowercase());
    out
}

/// Turns one entry on or off the way Task Manager does. The entry itself is never removed.
pub fn set_startup(id: &str, on: bool) -> Result<()> {
    if !startup().iter().any(|s| s.can && s.id == id) {
        return Err("That app is not in the list anymore".into());
    }
    let (kind, name) = id.split_once('\\').ok_or("That app is not in the list anymore")?;
    let mut b = [0u8; 12];
    b[0] = if on { 2 } else { 3 };
    reg::set_bytes(&format!("{APPROVED}\\{kind}"), name, &b)
}

/* ---------- which program keeps a file open ---------- */

#[derive(Serialize, Debug)]
pub struct Holder {
    pub pid: u32,
    pub name: String,
    pub keep: bool,
}

/// Asks Windows the same question installers ask. Nothing is closed by asking.
pub fn holders(files: &[PathBuf]) -> Result<Vec<Holder>> {
    let names: Vec<_> = files.iter().map(|p| h(&p.to_string_lossy())).collect();
    let names: Vec<PCWSTR> = names.iter().map(|n| PCWSTR(n.as_ptr())).collect();
    let all = processes()?;
    unsafe {
        let (mut s, mut key) = (0, [0u16; CCH_RM_SESSION_KEY as usize + 1]);
        RmStartSession(&mut s, None, PWSTR(key.as_mut_ptr())).ok()?;
        let ask = || -> Result<Vec<RM_PROCESS_INFO>> {
            RmRegisterResources(s, Some(&names), None, None).ok()?;
            let (mut need, mut why) = (0, 0);
            let mut rows: Vec<RM_PROCESS_INFO> = vec![Default::default(); 16];
            // programs can open the file between two questions, so the list may have to grow more than once
            for _ in 0..5 {
                let mut n = rows.len() as u32;
                match RmGetList(s, &mut need, &mut n, Some(rows.as_mut_ptr()), &mut why) {
                    ERROR_MORE_DATA => rows.resize(need as usize + 8, Default::default()),
                    r => {
                        r.ok()?;
                        rows.truncate(n as usize);
                        return Ok(rows);
                    }
                }
            }
            Err("Too many programs use that at once".into())
        };
        let rows = ask();
        let _ = RmEndSession(s);
        Ok(rows?
            .iter()
            .map(|r| {
                let pid = r.Process.dwProcessId;
                let path = wins::process_path(pid);
                let keep = ours(pid, &all) || path.as_ref().is_none_or(|p| of_windows(p));
                let name = path.map(|p| label(&p)).filter(|n| !n.is_empty()).unwrap_or_else(|| from_wide(&r.strAppName));
                Holder { pid, name, keep }
            })
            .collect())
    }
}

/// Ends a program, but only while it still holds one of these files. Process numbers are used again.
pub fn end_holder(files: &[PathBuf], pid: u32) -> Result<()> {
    if !holders(files)?.iter().any(|h| h.pid == pid) {
        return Err("That program does not use it anymore".into());
    }
    end(pid)
}

/// The files to ask about: the file itself, or what is inside the folder.
// shortcut: the first 2,000 files of a folder, because Windows gets slow with more
pub fn files_of(p: &Path) -> Vec<PathBuf> {
    if !p.is_dir() {
        return vec![p.into()];
    }
    let (mut out, mut todo) = (Vec::new(), vec![p.to_path_buf()]);
    while let Some(d) = todo.pop() {
        for e in std::fs::read_dir(d).into_iter().flatten().flatten() {
            match e.file_type() {
                Ok(t) if t.is_dir() => todo.push(e.path()),
                Ok(t) if t.is_file() && out.len() < 2000 => out.push(e.path()),
                _ => {}
            }
        }
        if out.len() >= 2000 {
            break;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::os::windows::fs::OpenOptionsExt;

    #[test]
    fn programs_are_listed_and_ours_cannot_be_ended() {
        let r = running().unwrap();
        assert!(r.iter().any(|r| r.name == "SuperDock" && r.keep && r.memory > 0), "the test itself counts as ours");
        assert!(end(std::process::id()).is_err() && end(4).is_err());
        assert!(end_app("no such program").is_err());
        // only looked up, never ended: a SuperDock may be running on the PC that tests this
        let one = |pid, parent, path: &str| One { pid, parent, path: path.into() };
        let all = [one(90, 1, "C:\\a\\SuperDock.exe"), one(91, 90, "C:\\b\\view.exe"), one(92, 1, "C:\\b\\view.exe")];
        assert!(ours(90, &all) && ours(91, &all) && !ours(92, &all));
    }

    #[test]
    fn startup_entries_can_be_read_and_unknown_ones_not_changed() {
        assert!(startup().iter().all(|s| !s.name.is_empty() && s.id.contains('\\')));
        assert!(set_startup("Run\\no such entry", false).is_err() && set_startup("x", true).is_err());
    }

    #[test]
    fn finds_who_keeps_a_file_open() {
        let d = std::env::temp_dir().join(format!("sd-hold-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        let p = d.join("a.txt");
        std::fs::write(&p, "x").unwrap();
        assert!(holders(&files_of(&d)).unwrap().is_empty());
        let f = std::fs::OpenOptions::new().read(true).share_mode(0).open(&p).unwrap();
        let who = holders(&files_of(&d)).unwrap();
        assert!(who.iter().any(|h| h.pid == std::process::id() && h.keep), "{who:?}");
        assert!(end_holder(std::slice::from_ref(&p), std::process::id()).is_err());
        drop(f);
        std::fs::remove_dir_all(d).unwrap();
    }
}

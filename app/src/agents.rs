//! Coding agents start this program as a hook. The hook passes the event to the running SuperDock over this PC's own
//! network address, with a secret from a file only this Windows account can read, and prints the answer back to the agent.

use crate::host::*;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::mpsc::{channel, RecvTimeoutError, Sender};
use std::sync::{LazyLock, Mutex};
use std::time::Duration;
use superdock_core::agents::{self as core, Answer, Hub, Reply};

static HUB: LazyLock<Mutex<Hub>> = LazyLock::new(Default::default);
static WAITING: LazyLock<Mutex<HashMap<String, Sender<String>>>> = LazyLock::new(Default::default);
static USED: LazyLock<Mutex<superdock_core::usage::Usage>> = LazyLock::new(Default::default);
const LIMIT: u64 = 8 << 20;

fn note(data: &Path) -> PathBuf {
    data.join("agent.port")
}

fn changed() {
    host().tell(json!({"t": "agents", "v": locked(&HUB).snapshot()}));
}

/// Runs inside the agent. Any problem here must leave the agent working, so it only ever says nothing.
pub fn hook(data: &Path, name: &str) {
    let go = || -> Option<()> {
        let mut event = String::new();
        std::io::stdin().take(LIMIT).read_to_string(&mut event).ok()?;
        let event: Value = serde_json::from_str(event.trim_start_matches('\u{feff}')).ok()?;
        let place = std::fs::read_to_string(note(data)).ok()?;
        let (port, key) = place.trim().split_once(' ')?;
        let mut s = TcpStream::connect_timeout(&([127, 0, 0, 1], port.parse().ok()?).into(), Duration::from_secs(2)).ok()?;
        writeln!(s, "{}", json!({"key": key, "name": name, "event": event})).ok()?;
        let mut out = String::new();
        s.read_to_string(&mut out).ok()?;
        std::io::stdout().write_all(out.as_bytes()).ok()
    };
    go();
}

pub fn start() -> R<()> {
    let l = TcpListener::bind(("127.0.0.1", 0))?;
    let key = secret()?;
    std::fs::write(note(&host().data), format!("{} {key}", l.local_addr()?.port()))?;
    std::thread::Builder::new().name("agents".into()).spawn(move || {
        for s in l.incoming().flatten() {
            let key = key.clone();
            let _ = std::thread::Builder::new().name("agent".into()).spawn(move || {
                if let Err(e) = one(s, &key) {
                    tracing::debug!(error = e.0, "agent event not used");
                }
            });
        }
    })?;
    Ok(())
}

pub fn secret() -> R<String> {
    let mut b = [0u8; 24];
    superdock_core::random(&mut b)?;
    Ok(b.iter().map(|b| format!("{b:02x}")).collect())
}

/// Compares two keys in full, so the time it takes says nothing about them.
pub fn same(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0, |d, (a, b)| d | (a ^ b)) == 0
}

fn one(mut s: TcpStream, key: &str) -> R<()> {
    s.set_read_timeout(Some(Duration::from_secs(5)))?;
    let mut line = String::new();
    BufReader::new((&s).take(LIMIT + 1000)).read_line(&mut line)?;
    let v: Value = serde_json::from_str(&line)?;
    if !same(v["key"].as_str().unwrap_or(""), key) {
        return Err("a program without the key was refused".into());
    }
    let name = v["name"].as_str().unwrap_or("Agent");
    let reply = locked(&HUB).event(name, name, &v["event"], true);
    let Reply::Wait(id) = reply else {
        changed();
        return Ok(());
    };
    let (tx, rx) = channel();
    locked(&WAITING).insert(id.clone(), tx);
    changed();
    s.set_read_timeout(Some(Duration::from_millis(1)))?;
    let text = loop {
        match rx.recv_timeout(Duration::from_millis(400)) {
            Ok(t) => break Some(t),
            Err(RecvTimeoutError::Disconnected) => break None,
            Err(RecvTimeoutError::Timeout) => {}
        }
        // the agent closed the line, or the person answered in the agent's own window
        let gone = matches!(s.read(&mut [0; 1]), Ok(0));
        if gone || !locked(&HUB).is_pending(&id) {
            break None;
        }
    };
    locked(&WAITING).remove(&id);
    match text {
        Some(t) => s.write_all(t.as_bytes())?,
        None => locked(&HUB).gave_up(&id),
    }
    changed();
    Ok(())
}

/// Coding agents on this PC, and where their commands are.
fn found() -> Vec<core::Found> {
    let dir = |k: &str| std::env::var_os(k).map(PathBuf::from);
    let Some(home) = dir("USERPROFILE") else { return Vec::new() };
    let others: Vec<PathBuf> = [Some(home.join(".config")), dir("APPDATA"), dir("LOCALAPPDATA")].into_iter().flatten().collect();
    let path: Vec<PathBuf> =
        std::env::var_os("PATH").iter().flat_map(std::env::split_paths).filter(|p| p.is_absolute()).collect();
    core::discover(&home, &others, &|n| {
        path.iter().flat_map(|d| ["exe", "cmd", "bat"].map(|x| d.join(format!("{n}.{x}")))).find(|p| p.is_file())
    })
}

pub fn command(name: &str) -> R<String> {
    if name.is_empty() || name.len() > 40 || !name.chars().all(|c| c.is_alphanumeric() || " -_.".contains(c)) {
        return Err("Use letters, numbers and spaces for the name".into());
    }
    let me = std::env::current_exe()?;
    Ok(format!("\"{}\" {} \"{name}\"", me.display().to_string().replace('\\', "/"), core::MARK))
}

pub fn run(what: &str, a: &Args) -> R {
    let h = host();
    match what {
        "agent_state" => Ok(locked(&HUB).snapshot()),
        "agent_answer" => {
            let ans: Answer = a.get("answer")?;
            let (text, row) = locked(&HUB).answer(&ans)?;
            h.store.log("agent", &row)?;
            if let Some(tx) = locked(&WAITING).remove(&ans.id) {
                let _ = tx.send(text);
            }
            Ok(Value::Null)
        }
        "agent_forget" => {
            locked(&HUB).forget(a.text("key")?);
            Ok(Value::Null)
        }
        "agent_folder" => {
            let p = a.text("path")?;
            if !locked(&HUB).knows_folder(p) {
                return Err("No agent works in that folder".into());
            }
            superdock_windows::apps::reveal(Path::new(&p.replace('/', "\\")))?;
            Ok(Value::Null)
        }
        "agent_list" => Ok(connected()?
            .into_iter()
            .map(|(name, file)| json!({"name": name, "file": file, "on": core::is_connected(&file)}))
            .collect()),
        "agent_found" => Ok(json!(found())),
        "agent_usage" => {
            let days: Vec<i64> = a.get("days")?;
            if days.len() > 31 || !days.is_sorted() {
                return Err("Those are not days".into());
            }
            let mut all: Vec<(String, PathBuf)> = connected()?
                .into_iter()
                .filter_map(|(n, f)| Some((n, f.parent()?.to_path_buf())))
                .chain(found().into_iter().map(|f| (f.name, f.dir)))
                .collect();
            let mut seen = std::collections::HashSet::new();
            all.retain(|(_, d)| seen.insert(d.to_string_lossy().to_lowercase().replace('/', "\\")));
            let mut u = locked(&USED);
            let now = superdock_core::now_ms();
            Ok(all.into_iter().filter_map(|(name, d)| Some(json!({"name": name, "used": u.look(&d, &days, now)?}))).collect())
        }
        "agent_start" => {
            let name = a.text("name")?;
            let cmd = found().into_iter().find(|f| f.name == name).and_then(|f| f.command).ok_or("Its command was not found")?;
            let dir = match a.some("folder") {
                Some(_) => a.path("folder")?,
                None => std::env::var_os("USERPROFILE").map(PathBuf::from).ok_or("Choose a folder first")?,
            };
            use std::os::windows::process::CommandExt;
            const NEW_CONSOLE: u32 = 0x10;
            // the window stays when the agent ends, so an error can be read
            std::process::Command::new("cmd.exe")
                .raw_arg(format!("/k \"\"{}\"\"", cmd.display()))
                .current_dir(dir)
                .creation_flags(NEW_CONSOLE)
                .spawn()?;
            Ok(Value::Null)
        }
        "agent_join" => {
            // the file comes from our own search, never from the page
            let f = found().into_iter().find(|f| f.name == a.0["name"]).ok_or("That agent is not here anymore")?;
            let file = f.settings.ok_or("This agent has no settings SuperDock can add to")?;
            core::connect(&file, Some(&command(&f.name)?))?;
            remember(&f.name, Some(&file))
        }
        "agent_connect" => {
            let (name, file) = (a.text("name")?.trim(), a.path("file")?);
            core::connect(&file, Some(&command(name)?))?;
            remember(name, Some(&file))
        }
        "agent_disconnect" => {
            let (name, file) = (a.text("name")?, PathBuf::from(a.text("file")?));
            if !connected()?.iter().any(|(_, f)| *f == file) {
                return Err("That agent is not in the list".into());
            }
            if file.exists() {
                core::connect(&file, None)?;
            }
            remember(name, None)
        }
        _ => Err("SuperDock does not know that".into()),
    }
}
/// The agents the person added, with the settings file of each.
fn connected() -> R<Vec<(String, PathBuf)>> {
    Ok(host().store.get("host.agents")?.map(serde_json::from_value).transpose()?.unwrap_or_default())
}
fn remember(name: &str, file: Option<&Path>) -> R {
    let s = &host().store;
    let mut list = connected()?;
    list.retain(|(n, f)| n != name && Some(f.as_path()) != file);
    if let Some(f) = file {
        list.push((name.into(), f.into()));
    }
    s.set("host.agents", &json!(list))?;
    Ok(Value::Null)
}

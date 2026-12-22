//! The local MCP server: AI tools on this PC can search, read and act through it, as far as the person allows each of them.
//! `server` speaks the protocol, `tools` holds what can be done, `keeper` keeps the file index up to date. This file holds the
//! settings, the clients, the questions to the person, and what the Settings page can ask for.

pub mod keeper;
pub mod server;
mod tools;

use crate::host::*;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::*};
use std::sync::mpsc::{channel, RecvTimeoutError, Sender};
use std::sync::{LazyLock, Mutex};
use std::time::{Duration, Instant};
use superdock_core::access::{self, Access, Place};
use superdock_core::mcp_clients::{self as kinds, Way};
use superdock_core::{index, now_ms, private};
use superdock_windows::{drives, quiet};

/// What a client may do. Each is given on its own.
#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Can {
    Read,
    Search,
    Files,
    Desktop,
    Advanced,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Client {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub can: Vec<Can>,
    /// The allowed folders this client gets. `None` means all of them.
    #[serde(default)]
    pub folders: Option<Vec<PathBuf>>,
    pub made: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(default)]
pub struct Setup {
    pub on: bool,
    pub stdio: bool,
    pub http: bool,
    pub port: u16,
    pub folders: Vec<Place>,
    pub skip: Vec<String>,
    pub paused: bool,
    /// The indexer rests three times as long as it works.
    pub gentle: bool,
    pub clients: Vec<Client>,
}
impl Default for Setup {
    fn default() -> Self {
        let none = Vec::new;
        Setup {
            on: false,
            stdio: true,
            http: true,
            port: 7411,
            folders: none(),
            skip: vec![],
            paused: false,
            gentle: true,
            clients: vec![],
        }
    }
}

static SETUP: LazyLock<Mutex<Setup>> = LazyLock::new(|| {
    let saved = host().store.get("host.mcp").ok().flatten();
    Mutex::new(saved.and_then(|v| serde_json::from_value(v).ok()).unwrap_or_default())
});
pub fn setup() -> Setup {
    locked(&SETUP).clone()
}
fn change<T>(f: impl FnOnce(&mut Setup) -> R<T>) -> R<T> {
    let mut s = locked(&SETUP);
    let mut new = s.clone();
    let r = f(&mut new)?;
    host().store.set("host.mcp", &serde_json::to_value(&new)?)?;
    *s = new;
    Ok(r)
}
pub fn client(id: &str) -> Option<Client> {
    locked(&SETUP).clients.iter().find(|c| c.id == id).cloned()
}

/// The keys of all clients, encrypted for this Windows account.
pub fn keys() -> R<BTreeMap<String, String>> {
    Ok(host().secret("mcp.keys")?.map(|t| serde_json::from_str(&t)).transpose()?.unwrap_or_default())
}
fn keep_keys(k: &BTreeMap<String, String>) -> R<()> {
    host().set_secret("mcp.keys", &serde_json::to_string(k)?)
}

/// The folders a client can reach. SuperDock's own data is never among them.
pub fn access(c: &Client) -> Access {
    let s = setup();
    let write = c.can.contains(&Can::Files);
    let mine = s.folders.into_iter().filter(|p| c.folders.as_ref().is_none_or(|f| f.contains(&p.path)));
    Access::new(&mine.map(|p| Place { write: p.write && write, ..p }).collect::<Vec<_>>(), std::slice::from_ref(&host().data))
}
/// Everything the index may hold: all allowed folders together.
pub fn rules() -> index::Rules {
    let s = setup();
    index::Rules { access: Access::new(&s.folders, std::slice::from_ref(&host().data)), skip: s.skip }
}

pub fn changed() {
    host().tell(json!({"t": "mcp", "asks": asks()}));
}

/* ---------- questions to the person ---------- */

struct Ask {
    id: u64,
    client: String,
    title: String,
    detail: String,
    at: i64,
    to: Sender<bool>,
}
static ASKS: Mutex<Vec<Ask>> = Mutex::new(Vec::new());
static NEXT: AtomicU64 = AtomicU64::new(1);
/// Shorter than the time most clients wait for a tool.
const WAIT: Duration = Duration::from_secs(50);

fn asks() -> Vec<Value> {
    locked(&ASKS)
        .iter()
        .map(|a| json!({"id": a.id, "client": a.client, "title": a.title, "detail": a.detail, "at": a.at}))
        .collect()
}

/// Asks the person and waits. Only a clear yes is a yes.
pub fn ask(client: &str, title: &str, detail: &str, on: &AtomicBool) -> R<()> {
    let (to, answer) = channel();
    let id = NEXT.fetch_add(1, Relaxed);
    {
        let mut all = locked(&ASKS);
        if all.len() >= 5 {
            return Err("There are already five questions waiting in SuperDock. Wait for the person to answer them".into());
        }
        all.push(Ask { id, client: client.into(), title: title.into(), detail: detail.into(), at: now_ms(), to });
    }
    changed();
    let start = Instant::now();
    let said = loop {
        match answer.recv_timeout(Duration::from_millis(300)) {
            Ok(yes) => break Some(yes),
            Err(RecvTimeoutError::Disconnected) => break None,
            Err(RecvTimeoutError::Timeout) if start.elapsed() > WAIT || !on.load(SeqCst) => break None,
            Err(RecvTimeoutError::Timeout) => {}
        }
    };
    locked(&ASKS).retain(|a| a.id != id);
    changed();
    match said {
        Some(true) => Ok(()),
        Some(false) => Err("The person said no to this in SuperDock".into()),
        None => Err("Nothing was changed, because nobody answered in SuperDock within 50 seconds. Ask the person to look at SuperDock, then try again".into()),
    }
}

/* ---------- start and stop ---------- */

/// Called once when SuperDock starts, and again after every change that matters to the server.
pub fn apply() {
    server::restart();
    keeper::tell(keeper::Do::Rules);
    changed();
}

fn wide(p: &str) -> R<PathBuf> {
    let path = PathBuf::from(p);
    let drive = drives::list().into_iter().any(|d| d.root == p);
    let own = OWN.iter().any(|k| drives::known(k).is_ok_and(|d| d == path));
    if !drive && !own && !host().may_use(&path) {
        return Err("Choose that folder again first".into());
    }
    let real = access::real(&path)?;
    if !real.is_dir() {
        return Err("Choose a folder".into());
    }
    if access::is_under(&real, &access::real(&host().data)?) {
        return Err("SuperDock keeps its own data there, so that folder cannot be shared".into());
    }
    Ok(real)
}

/// The person's own folders and the other drives, for one click.
fn suggest(s: &Setup) -> Vec<Value> {
    let own = OWN.iter().filter_map(|k| Some((k[..1].to_uppercase() + &k[1..], drives::known(k).ok()?)));
    let all = own.chain(drives::list().into_iter().map(|d| (d.root.clone(), PathBuf::from(d.root))));
    all.filter(|(_, p)| !s.folders.iter().any(|f| f.path == *p)).map(|(n, p)| json!({"name": n, "path": p})).collect()
}
const OWN: [&str; 6] = ["documents", "desktop", "downloads", "pictures", "music", "videos"];

fn home() -> R<(PathBuf, PathBuf)> {
    let d = |k: &str| std::env::var_os(k).map(PathBuf::from).ok_or_else(|| Fail(format!("Windows gave no {k} folder")));
    Ok((d("USERPROFILE")?, d("APPDATA")?))
}

/// Runs `f` with the way this client connects, by program or by address.
fn with_way<T>(c: &Client, way: &str, f: impl FnOnce(&Way) -> R<T>) -> R<T> {
    if way == "http" {
        let key = keys()?.remove(&c.id).ok_or("This client has no key. Make a new one")?;
        return f(&Way::Address { url: &url(&setup()), key: &key });
    }
    f(&Way::Program { exe: &std::env::current_exe()?, client: &c.id })
}
fn url(s: &Setup) -> String {
    format!("http://127.0.0.1:{}/mcp", s.port)
}

/// Claude Code writes its own settings file all the time, so its own command makes the change.
fn claude(c: &Client, way: Option<&Way>) -> R<bool> {
    if c.kind != "claude-code" {
        return Ok(false);
    }
    let Some(exe) = tools::on_path("claude") else { return Ok(false) };
    // removing first makes adding again work. It fails when there is nothing to remove, which is fine
    quiet(&exe.to_string_lossy()).args(["mcp", "remove", "--scope", "user", "superdock"]).output()?;
    if let Some(w) = way {
        let all: Value = serde_json::from_str(&kinds::kind(&c.kind)?.snippet(w))?;
        let one = all["mcpServers"]["superdock"].to_string();
        let r = quiet(&exe.to_string_lossy()).args(["mcp", "add-json", "--scope", "user", "superdock", &one]).output()?;
        if !r.status.success() {
            return Err(Fail(format!(
                "Claude Code did not take the settings: {}",
                private::hide_values(String::from_utf8_lossy(&r.stderr).trim())
            )));
        }
    }
    Ok(true)
}

fn write(c: &Client, way: Option<&Way>) -> R<()> {
    let k = kinds::kind(&c.kind)?;
    let (home, data) = home()?;
    let file = k.file(&home, &data).ok_or("Copy the text into that client's own settings")?;
    if !claude(c, way)? {
        k.write(&file, way)?;
    }
    Ok(())
}

/* ---------- what the Settings page can ask for ---------- */

fn state() -> R {
    let s = setup();
    let live = server::live();
    let (home, data) = home()?;
    let clients: Vec<Value> = s
        .clients
        .iter()
        .map(|c| {
            let k = kinds::kind(&c.kind).ok();
            let file = k.and_then(|k| k.file(&home, &data));
            json!({"id": c.id, "name": c.name, "kind": c.kind, "can": c.can, "folders": c.folders,
                "set": k.zip(file.as_ref()).is_some_and(|(k, f)| k.is_set(f)), "file": file, "seen": server::seen(&c.id),
                "live": live.iter().filter(|l| l.client == c.id).map(|l| json!({"as": l.name, "via": l.via, "since": l.since})).collect::<Vec<_>>()})
        })
        .collect();
    Ok(json!({
        "on": s.on, "stdio": s.stdio, "http": s.http, "port": s.port, "url": url(&s), "running": server::running(), "error": server::problem(),
        "folders": s.folders.iter().map(|p| json!({"path": p.path, "write": p.write, "there": p.path.is_dir(), "system": access::is_system(&p.path)})).collect::<Vec<_>>(),
        "skip": s.skip, "always": index::SKIP, "paused": s.paused, "gentle": s.gentle, "index": keeper::status(),
        "clients": clients, "asks": asks(), "tools": tools::about(),
        "kinds": kinds::KINDS.iter().map(|k| json!({"id": k.id, "name": k.name})).collect::<Vec<_>>(),
        "suggest": suggest(&s),
    }))
}

pub fn run(what: &str, a: &Args) -> R {
    let done = Ok(Value::Null);
    let id = || a.text("id");
    let find = |s: &mut Setup, id: &str| {
        s.clients.iter().position(|c| c.id == id).ok_or_else(|| Fail("That client is not in the list anymore".into()))
    };
    match what {
        "mcp_state" => state(),
        "mcp_set" => {
            change(|s| {
                let on = |k: &str, old: bool| a.0[k].as_bool().unwrap_or(old);
                (s.on, s.stdio, s.http) = (on("on", s.on), on("stdio", s.stdio), on("http", s.http));
                (s.paused, s.gentle) = (on("paused", s.paused), on("gentle", s.gentle));
                if let Some(p) = a.0["port"].as_u64() {
                    s.port = u16::try_from(p).ok().filter(|p| *p >= 1024).ok_or("Choose a port from 1024 to 65535")?;
                }
                if !s.stdio && !s.http {
                    return Err("Leave at least one way to connect on".into());
                }
                Ok(())
            })?;
            apply();
            state()
        }
        "mcp_folder" => {
            let p = a.text("path")?;
            if a.on("remove") {
                change(|s| {
                    s.folders.retain(|f| f.path != Path::new(p));
                    for c in &mut s.clients {
                        if let Some(f) = &mut c.folders {
                            f.retain(|f| f != Path::new(p));
                        }
                    }
                    Ok(())
                })?;
            } else {
                let known = setup().folders.into_iter().any(|f| f.path == Path::new(p));
                let path = if known { PathBuf::from(p) } else { wide(p)? };
                change(|s| {
                    let write = a.on("write");
                    match s.folders.iter_mut().find(|f| f.path == path) {
                        Some(f) => f.write = write,
                        None => s.folders.push(Place { path, write }),
                    }
                    Ok(())
                })?;
            }
            keeper::tell(keeper::Do::Rules);
            state()
        }
        "mcp_skip" => {
            let list: Vec<String> = a.get("list")?;
            let list: Vec<String> = list
                .into_iter()
                .map(|t| t.trim().trim_end_matches(['\\', '/']).replace('/', "\\"))
                .filter(|t| !t.is_empty())
                .collect();
            if list.len() > 200 || list.iter().any(|t| t.len() > 260 || t.contains(['*', '?', '"', '<', '>', '|'])) {
                return Err("Type a folder or file name, such as build, or a full path".into());
            }
            change(|s| {
                s.skip = list;
                Ok(())
            })?;
            keeper::tell(keeper::Do::Rules);
            state()
        }
        "mcp_client_add" => {
            let kind = kinds::kind(a.text("kind")?)?;
            let name = a.some("name").unwrap_or(kind.name).trim().chars().take(40).collect::<String>();
            let id = crate::agents::secret()?[..12].to_string();
            let mut k = keys()?;
            k.insert(id.clone(), crate::agents::secret()?);
            keep_keys(&k)?;
            change(|s| {
                if s.clients.len() >= 50 {
                    return Err("Remove a client first".into());
                }
                // a new client can look, and nothing more, until the person gives it more
                s.clients.push(Client {
                    id: id.clone(),
                    name,
                    kind: kind.id.into(),
                    can: vec![Can::Read, Can::Search],
                    folders: None,
                    made: now_ms(),
                });
                Ok(())
            })?;
            Ok(json!(id))
        }
        "mcp_client_set" => {
            change(|s| {
                let n = find(s, id()?)?;
                let c = &mut s.clients[n];
                if !a.0["can"].is_null() {
                    c.can = a.get("can")?;
                }
                if let Some(f) = a.0.get("folders") {
                    c.folders = serde_json::from_value(f.clone())?;
                }
                if let Some(n) = a.some("name") {
                    c.name = n.trim().chars().take(40).collect();
                }
                Ok(())
            })?;
            server::tools_changed(id()?);
            state()
        }
        "mcp_client_remove" => {
            let c = client(id()?).ok_or("That client is not in the list anymore")?;
            change(|s| {
                s.clients.retain(|x| x.id != c.id);
                Ok(())
            })?;
            let mut k = keys()?;
            k.remove(&c.id);
            keep_keys(&k)?;
            server::drop_client(&c.id);
            // only settings that name this very client are ours to clean
            let (home, data) = home()?;
            let file = kinds::kind(&c.kind)?.file(&home, &data);
            let ours = file.and_then(|f| std::fs::read_to_string(f).ok()).is_some_and(|t| t.contains(&c.id));
            if ours {
                write(&c, None)?;
            }
            state()
        }
        "mcp_client_key" => {
            let c = client(id()?).ok_or("That client is not in the list anymore")?;
            let mut k = keys()?;
            k.insert(c.id.clone(), crate::agents::secret()?);
            keep_keys(&k)?;
            server::drop_client(&c.id);
            done
        }
        "mcp_snippet" => {
            let c = client(id()?).ok_or("That client is not in the list anymore")?;
            let k = kinds::kind(&c.kind)?;
            let (home, data) = home()?;
            let text = with_way(&c, a.text("way")?, |w| Ok(k.snippet(w)))?;
            Ok(json!({"text": text, "file": k.file(&home, &data), "then": k.then}))
        }
        "mcp_write" => {
            let c = client(id()?).ok_or("That client is not in the list anymore")?;
            if a.on("on") {
                with_way(&c, a.text("way")?, |w| write(&c, Some(w)))?;
            } else {
                write(&c, None)?;
            }
            state()
        }
        "mcp_test" => {
            let c = client(id()?).ok_or("That client is not in the list anymore")?;
            if !setup().on {
                return Err("Turn the server on first".into());
            }
            server::test(&c, a.text("way")?)
        }
        "mcp_answer" => {
            let (id, yes) = (a.0["id"].as_u64().unwrap_or(0), a.on("yes"));
            let mut all = locked(&ASKS);
            let n = all.iter().position(|x| x.id == id).ok_or("That question is not waiting anymore")?;
            let _ = all.remove(n).to.send(yes);
            done
        }
        "mcp_reindex" => {
            keeper::tell(keeper::Do::Again);
            done
        }
        "mcp_catalog" => {
            tools::catalog(a.get("list")?);
            done
        }
        _ => Err("SuperDock does not know that".into()),
    }
}

/// One line for the activity log. Texts are shortened, and never hold a value that looks like a secret.
pub fn note(c: &Client, tool: &str, args: &Value, start: Instant, r: &R) {
    let about = ["path", "from", "query", "name", "app", "open", "id"].iter().find_map(|k| args[*k].as_str()).unwrap_or("");
    let about: String = private::hide_values(about).chars().take(160).collect();
    let row = json!({"client": c.name, "id": c.id, "tool": tool, "about": about, "ok": r.is_ok(), "ms": start.elapsed().as_millis() as u64,
        "why": r.as_ref().err().map(|e| private::hide_values(&e.0))});
    if let Err(e) = host().store.log("mcp", &row) {
        tracing::warn!(error = %e, "a client's call was not written down");
    }
}

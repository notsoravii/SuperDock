//! Activity and approvals for coding agents. SuperDock knows no agent by name: a person adds one with a name and its
//! settings file, and any agent that runs command hooks with JSON on standard input can connect. See docs/AGENTS.md.

use crate::{now_ms, Error, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::path::{Path, PathBuf};

/// The argument that starts the program as a hook. It also marks our entries in an agent's settings.
pub const MARK: &str = "--superdock-hook";
const OTHER_SHAPE: &str = "That settings file has another shape, so it was left alone";

#[derive(Serialize, Clone, Debug, Default)]
pub struct Session {
    pub key: String,
    pub agent: String,
    pub name: String,
    pub cwd: String,
    pub project: String,
    pub state: &'static str,
    pub task: String,
    pub doing: String,
    pub reply: String,
    pub model: String,
    pub start: i64,
    pub at: i64,
    pub add: usize,
    pub del: usize,
    #[serde(serialize_with = "count")]
    pub files: BTreeSet<String>,
    #[serde(serialize_with = "count")]
    pub subs: BTreeSet<String>,
}
fn count<S: serde::Serializer>(s: &BTreeSet<String>, to: S) -> std::result::Result<S::Ok, S::Error> {
    to.serialize_u64(s.len() as u64)
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Pending {
    pub id: String,
    pub session: String,
    pub sub: String,
    pub agent: String,
    pub name: String,
    pub project: String,
    pub tool: String,
    pub at: i64,
    pub kind: &'static str,
    pub from_sub: bool,
    pub edits: bool,
    pub questions: Value,
    pub preview: Value,
    #[serde(skip)]
    args: Value,
}

#[derive(Deserialize, Debug, Default)]
pub struct Answer {
    pub id: String,
    #[serde(default)]
    pub choice: String,
    #[serde(default)]
    pub message: String,
    #[serde(default)]
    pub answers: Vec<Vec<String>>,
}

/// What the hook program should do with an event.
#[derive(Debug, PartialEq)]
pub enum Reply {
    /// Say nothing. The agent goes on as if SuperDock was not there.
    Silent,
    /// Wait for the person, then send the answer for this request.
    Wait(String),
}

#[derive(Default)]
pub struct Hub {
    sessions: HashMap<String, Session>,
    pending: BTreeMap<String, Pending>,
    next: u64,
}

fn clip(s: &str, n: usize) -> String {
    let s = s.split_whitespace().collect::<Vec<_>>().join(" ");
    if s.chars().count() > n {
        s.chars().take(n - 1).chain(['…']).collect()
    } else {
        s
    }
}
fn text(v: &Value) -> String {
    match v {
        Value::Null => String::new(),
        Value::String(s) => s.clone(),
        v => v.to_string(),
    }
}
fn field<'a>(v: &'a Value, keys: &[&str]) -> &'a Value {
    keys.iter().map(|k| &v[*k]).find(|v| !v.is_null()).unwrap_or(&Value::Null)
}
fn base(p: &str) -> String {
    p.rsplit(['/', '\\']).find(|s| !s.is_empty()).unwrap_or("").into()
}
fn has(tool: &str, words: &[&str]) -> bool {
    let t = tool.to_lowercase();
    words.iter().any(|w| t.contains(w))
}

fn label(tool: &str, a: &Value) -> String {
    let file = base(&text(field(a, &["file_path", "filePath", "path"])));
    let file = if file.is_empty() { "files".into() } else { file };
    if a["command"].is_string() {
        format!("Running {}", clip(&text(&a["command"]), 90))
    } else if has(tool, &["edit", "write", "patch", "replace"]) {
        format!("Editing {file}")
    } else if has(tool, &["read", "view"]) {
        format!("Reading {file}")
    } else if has(tool, &["grep", "glob", "search", "find", "list"]) {
        "Searching".into()
    } else {
        format!("Using {}", clip(&tool.replace('_', " "), 60))
    }
}

fn preview(tool: &str, a: &Value) -> Value {
    let cut = |s: &str| s.chars().take(20_000).collect::<String>();
    if a["plan"].is_string() {
        return json!({"kind": "plan", "text": cut(&text(&a["plan"]))});
    }
    if let Some(c) = a["command"].as_str().filter(|c| !c.is_empty()) {
        return json!({"kind": "command", "text": cut(c), "cut": c.chars().count() > 20_000});
    }
    if has(tool, &["edit", "write"]) {
        let edits = a["edits"].as_array().cloned().unwrap_or_else(|| vec![a.clone()]);
        let get = |k: &[&str]| -> Vec<String> {
            edits.iter().flat_map(|e| text(field(e, k)).lines().map(String::from).collect::<Vec<_>>()).collect()
        };
        let del = get(&["old_string", "oldString"]);
        let add = get(&["new_string", "newString", "content"]);
        return json!({
            "kind": "diff", "file": text(field(a, &["file_path", "filePath", "path"])).replace('\\', "/"),
            "del": &del[..del.len().min(200)], "add": &add[..add.len().min(200)],
            "more": del.len().saturating_sub(200) + add.len().saturating_sub(200),
            "dels": del.len(), "adds": add.len()
        });
    }
    let row = |(k, v): (&String, &Value)| format!("{k}: {}", clip(&text(v), 300));
    let rows: Vec<_> = a.as_object().into_iter().flatten().take(8).map(row).collect();
    json!({"kind": "fields", "text": rows.join("\n")})
}

fn questions(args: &Value) -> Value {
    let option = |o: &Value| json!({"label": text(&o["label"]), "info": text(&o["description"])});
    let list = args["questions"].as_array().into_iter().flatten().map(|q| {
        let options: Vec<_> = q["options"].as_array().into_iter().flatten().map(option).collect();
        json!({"q": text(&q["question"]), "many": q["multiSelect"].as_bool().unwrap_or(false), "options": options})
    });
    list.collect::<Vec<_>>().into()
}

impl Hub {
    pub fn snapshot(&self) -> Value {
        let mut s: Vec<_> = self.sessions.values().filter(|s| now_ms() - s.at < 12 * 3_600_000).collect();
        s.sort_by_key(|s| -s.at);
        s.truncate(30);
        json!({"sessions": s, "pending": self.pending.values().collect::<Vec<_>>()})
    }

    fn end(&mut self, key: &str, state: &'static str, say: String) {
        if let Some(s) = self.sessions.get_mut(key) {
            s.state = state;
            s.doing.clear();
            s.subs.clear();
            if !say.is_empty() {
                s.reply = clip(&say, 4000);
            }
        }
        self.pending.retain(|_, p| p.session != key);
    }

    /// `watched` is false when no SuperDock window can answer, and then the agent asks in its own window.
    pub fn event(&mut self, agent: &str, name: &str, e: &Value, watched: bool) -> Reply {
        let ev = text(field(e, &["hook_event_name", "hookEventName"]));
        let id = clip(&text(field(e, &["session_id", "sessionId"])), 100);
        let key = format!("{agent}:{}", if id.is_empty() { "main" } else { &id });
        let mut args = field(e, &["tool_input", "toolInput"]).clone();
        if let Some(s) = args.as_str() {
            args = serde_json::from_str(s).unwrap_or_else(|_| json!({"command": s}));
        }
        if !args.is_object() {
            args = json!({});
        }
        let tool = text(field(e, &["tool_name", "toolName"]));
        let sub = text(&e["agent_id"]);
        if self.sessions.len() > 200 {
            if let Some(k) = self.sessions.values().min_by_key(|s| s.at).map(|s| s.key.clone()) {
                self.sessions.remove(&k);
            }
        }
        let fresh = || Session { key: key.clone(), agent: agent.into(), state: "idle", ..Default::default() };
        let s = self.sessions.entry(key.clone()).or_insert_with(fresh);
        s.name = clip(name, 60);
        s.at = now_ms();
        if let Some(c) = e["cwd"].as_str() {
            s.cwd = c.replace('\\', "/");
            s.project = base(c);
        }
        if e["model"].is_string() {
            s.model = text(&e["model"]);
        }
        let question = tool == "AskUserQuestion";
        match ev.as_str() {
            "UserPromptSubmit" => {
                let task = clip(&text(&e["prompt"]), 160);
                s.state = "working";
                s.doing = "Thinking".into();
                s.reply.clear();
                s.start = now_ms();
                (s.add, s.del) = (0, 0);
                s.files.clear();
                if !task.is_empty() && !task.starts_with('<') {
                    s.task = task;
                }
            }
            "PreToolUse" => {
                s.state = "working";
                s.doing = label(&tool, &args);
            }
            "PostToolUse" => {
                s.state = "working";
                s.doing = label(&tool, &args);
                if has(&tool, &["edit", "write"]) {
                    let p = preview(&tool, &args);
                    s.add += p["adds"].as_u64().unwrap_or(0) as usize;
                    s.del += p["dels"].as_u64().unwrap_or(0) as usize;
                    if let Some(f) = p["file"].as_str().filter(|f| !f.is_empty()) {
                        s.files.insert(f.into());
                    }
                }
                // it was answered in the agent's own window
                self.pending.retain(|_, p| !(p.session == key && p.sub == sub && p.tool == tool));
            }
            "SubagentStart" => {
                s.subs.insert(sub.clone());
            }
            "SubagentStop" => {
                s.subs.remove(&sub);
            }
            "Stop" => self.end(&key, "done", text(&e["last_assistant_message"])),
            "StopFailure" => self.end(&key, "error", text(field(e, &["error_details", "error"]))),
            "SessionEnd" if s.state != "done" => self.end(&key, "idle", String::new()),
            "Notification" => {
                s.state = "waiting";
                s.doing = clip(&text(&e["message"]), 160);
            }
            _ => {}
        }
        let asks = question && ev == "PreToolUse" || !question && ev == "PermissionRequest";
        if !asks || !watched {
            return Reply::Silent;
        }
        let Some(s) = self.sessions.get_mut(&key) else { return Reply::Silent };
        s.state = "waiting";
        s.doing = if question { "Has a question" } else { "Needs your approval" }.into();
        self.next += 1;
        let id = format!("{}-{}", now_ms(), self.next);
        let edit_offer = |x: &Value| x["type"] == "setMode" && x["mode"] == "acceptEdits" && x["destination"] == "session";
        let p = Pending {
            id: id.clone(),
            session: key,
            from_sub: !sub.is_empty(),
            sub,
            agent: agent.into(),
            name: s.name.clone(),
            project: s.project.clone(),
            at: now_ms(),
            kind: if question { "question" } else { "permission" },
            edits: e["permission_suggestions"].as_array().is_some_and(|x| x.iter().any(edit_offer)),
            questions: if question { questions(&args) } else { Value::Null },
            preview: if question { Value::Null } else { preview(&tool, &args) },
            tool,
            args,
        };
        self.pending.insert(id.clone(), p);
        Reply::Wait(id)
    }

    pub fn is_pending(&self, id: &str) -> bool {
        self.pending.contains_key(id)
    }

    /// The agent stopped waiting, or was answered in its own window.
    pub fn gave_up(&mut self, id: &str) {
        if let Some(p) = self.pending.remove(id) {
            if let Some(s) = self.sessions.get_mut(&p.session).filter(|s| s.state == "waiting") {
                s.state = "working";
            }
        }
    }

    /// Returns the text for the agent, and a row for the log.
    pub fn answer(&mut self, a: &Answer) -> Result<(String, Value)> {
        let gone = "That request was already answered";
        let p = self.pending.get(&a.id).ok_or(gone)?;
        let skip = a.choice == "skip";
        if a.choice == "edits" && !p.edits {
            return Err("Not offered for this request".into());
        }
        if !skip && p.kind == "question" {
            let n = p.questions.as_array().map_or(0, Vec::len);
            if a.answers.len() != n || a.answers.iter().any(Vec::is_empty) {
                return Err("Pick an answer first".into());
            }
        } else if !["allow", "deny", "edits", "skip"].contains(&a.choice.as_str()) {
            return Err("That is not an answer".into());
        }
        let p = self.pending.remove(&a.id).ok_or(gone)?;
        if let Some(s) = self.sessions.get_mut(&p.session) {
            s.state = if skip { "waiting" } else { "working" };
            s.doing = if skip { "Waiting in its own window" } else { "Carrying on" }.into();
        }
        let out = if skip {
            String::new()
        } else if p.kind == "question" {
            let mut input = p.args.clone();
            let asked = p.questions.as_array().into_iter().flatten();
            let map: Map<String, Value> = asked.zip(&a.answers).map(|(q, x)| (text(&q["q"]), x.join(", ").into())).collect();
            input["answers"] = map.into();
            let o = json!({"hookEventName": "PreToolUse", "permissionDecision": "allow", "updatedInput": input});
            json!({ "hookSpecificOutput": o }).to_string()
        } else {
            let mut d = json!({"behavior": "allow", "updatedInput": p.args});
            if a.choice == "deny" {
                let m = clip(&a.message, 2000);
                d = json!({"behavior": "deny", "message": if m.is_empty() { "Denied from SuperDock".into() } else { m }});
            }
            if a.choice == "edits" {
                // fixed values, never what the agent sent
                d["updatedPermissions"] = json!([{"type": "setMode", "mode": "acceptEdits", "destination": "session"}]);
            }
            json!({"hookSpecificOutput": {"hookEventName": "PermissionRequest", "decision": d}}).to_string()
        };
        let did = match (skip, p.kind, a.choice.as_str()) {
            (true, ..) => "Left to the agent",
            (_, "question", _) => "Answered",
            (_, _, "deny") => "Denied",
            (_, _, "edits") => "Allowed edits this session",
            _ => "Allowed",
        };
        let what = [&p.preview["file"], &p.preview["text"], &p.questions[0]["q"]];
        let what = what.into_iter().map(text).find(|t| !t.is_empty()).unwrap_or(p.tool);
        let what = crate::private::redact(&clip(&what, 200));
        Ok((out, json!({"agent": p.name, "project": p.project, "did": did, "what": what})))
    }

    pub fn forget(&mut self, key: &str) {
        self.sessions.remove(key);
        self.pending.retain(|_, p| p.session != key);
    }
    pub fn knows_folder(&self, path: &str) -> bool {
        self.sessions.values().any(|s| s.cwd == path)
    }
}

/* ---------- adding the hook to an agent's settings ---------- */

/// Event names with how many seconds the agent may wait. Only the two that ask a person wait long.
const EVENTS: [(&str, u32); 9] = [
    ("UserPromptSubmit", 5),
    ("PreToolUse", 86_400),
    ("PostToolUse", 5),
    ("PermissionRequest", 86_400),
    ("Notification", 5),
    ("SubagentStart", 5),
    ("SubagentStop", 5),
    ("Stop", 5),
    ("SessionEnd", 5),
];

/// A coding agent this PC seems to have.
#[derive(serde::Serialize, Clone, Debug)]
pub struct Found {
    /// From its own folder, because SuperDock knows no agent by name.
    pub name: String,
    #[serde(skip)]
    pub dir: PathBuf,
    pub command: Option<PathBuf>,
    /// The file `connect` can add to.
    pub settings: Option<PathBuf>,
    /// True when that file already uses events SuperDock knows. False when nothing in it says so.
    pub sure: bool,
}
const PARTS: [&str; 9] = ["agents", "commands", "sessions", "projects", "plugins", "hooks", "memories", "rules", "history.jsonl"];

/// Looks at the folders directly inside `home` that start with a dot, and all folders directly inside `others`.
/// An agent has settings for hooks or tool servers, or a `skills` folder beside another part agents keep.
pub fn discover(home: &Path, others: &[PathBuf], command: &dyn Fn(&str) -> Option<PathBuf>) -> Vec<Found> {
    let inside = |d: &Path| std::fs::read_dir(d).into_iter().flatten().flatten().map(|e| e.path()).filter(|p| p.is_dir());
    let mut all: Vec<Found> = Vec::new();
    let places = inside(home).map(|p| (p, true)).chain(others.iter().flat_map(|d| inside(d)).map(|p| (p, false)));
    for (dir, dotted) in places {
        let id = dir.file_name().unwrap_or_default().to_string_lossy().to_lowercase();
        let id = match (dotted, id.strip_prefix('.')) {
            (true, Some(x)) => x.to_string(),
            (true, None) => continue,
            (false, _) => id,
        };
        if id.is_empty() || id.len() > 40 {
            continue;
        }
        let read = |n: &str| -> Option<Value> {
            let f = dir.join(n);
            let small = std::fs::metadata(&f).ok()?.len() < 2 << 20;
            small.then(|| std::fs::read_to_string(&f).ok()).flatten()?.trim_start_matches('\u{feff}').parse().ok()
        };
        let tools = ["settings.json", "config.json", "hooks.json", "mcp.json", "mcp_config.json", "mcp-config.json"]
            .iter()
            .filter_map(|n| read(n))
            .any(|v| ["hooks", "mcpServers"].iter().any(|k| v.get(k).is_some_and(Value::is_object)))
            || std::fs::read_to_string(dir.join("config.toml")).is_ok_and(|t| t.contains("[mcp_servers"));
        let cmd = command(&id);
        let skills = dir.join("skills").is_dir() && (cmd.is_some() || PARTS.iter().any(|p| dir.join(p).exists()));
        // outside the home folder many programs keep a tool server list for somebody else
        if !(skills || tools && (dotted || cmd.is_some())) {
            continue;
        }
        let known =
            |v: &Value| v["hooks"].as_object().map(|h| EVENTS.iter().any(|(e, _)| *e != "SessionEnd" && h.contains_key(*e)));
        // a file whose events are all strange to us belongs to an agent that works another way, so it is left alone
        let settings = ["settings.json", "hooks.json"].iter().find_map(|n| match read(n).filter(Value::is_object) {
            Some(v) => known(&v).is_none_or(|k| k).then(|| (dir.join(n), known(&v) == Some(true))),
            None => None,
        });
        let (settings, sure) = settings.map_or((None, false), |(f, k)| (Some(f), k));
        let mut name = id;
        if let Some(first) = name.get_mut(..1) {
            first.make_ascii_uppercase();
        }
        match all.iter_mut().find(|f| f.name == name) {
            Some(f) if f.settings.is_none() => (f.settings, f.sure) = (settings, sure),
            Some(_) => {}
            None => all.push(Found { name, dir, command: cmd, settings, sure }),
        }
    }
    all.sort_by(|a, b| (b.command.is_some(), &a.name).cmp(&(a.command.is_some(), &b.name)));
    all
}

fn ours(v: &Value) -> bool {
    v.to_string().contains(MARK)
}

pub fn is_connected(file: &Path) -> bool {
    std::fs::read_to_string(file).is_ok_and(|t| t.contains(MARK))
}

/// Adds our hooks next to the ones that are there, or takes only ours out again. A backup is saved first.
pub fn connect(file: &Path, command: Option<&str>) -> Result<()> {
    if !file.extension().is_some_and(|e| e.eq_ignore_ascii_case("json")) {
        return Err("Choose the agent's settings file. It ends in .json".into());
    }
    let old = if file.exists() { std::fs::read_to_string(file)? } else { String::new() };
    let mut v = json!({});
    if !old.trim().is_empty() {
        v = serde_json::from_str(old.trim_start_matches('\u{feff}'))
            .map_err(|_| Error("That settings file could not be read, so it was left alone".into()))?;
    }
    let root = v.as_object_mut().ok_or(OTHER_SHAPE)?;
    let hooks = root.entry("hooks").or_insert_with(|| json!({})).as_object_mut().ok_or(OTHER_SHAPE)?;
    for list in hooks.values_mut().filter_map(Value::as_array_mut) {
        list.retain_mut(|group| match group.get_mut("hooks").and_then(Value::as_array_mut) {
            Some(h) => {
                let had = h.len();
                h.retain(|h| !ours(h));
                h.len() == had || !h.is_empty()
            }
            None => !ours(group),
        });
    }
    hooks.retain(|_, l| l.as_array().is_none_or(|l| !l.is_empty()));
    if let Some(cmd) = command {
        for (ev, timeout) in EVENTS {
            let list = hooks.entry(ev).or_insert_with(|| json!([])).as_array_mut().ok_or(OTHER_SHAPE)?;
            list.push(json!({"hooks": [{"type": "command", "command": cmd, "timeout": timeout}]}));
        }
    }
    if hooks.is_empty() {
        root.remove("hooks");
    }
    if !old.is_empty() {
        let b = file.with_extension("json.before-superdock");
        if !b.exists() {
            std::fs::write(b, &old)?;
        }
    }
    crate::files::write_whole(file, (serde_json::to_string_pretty(&v)? + "\n").as_bytes())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn ask(h: &mut Hub, watched: bool) -> Reply {
        let e = json!({"hook_event_name": "PermissionRequest", "session_id": "1", "cwd": "C:\\work\\site",
            "tool_name": "Shell", "tool_input": {"command": "build"}});
        h.event("a", "Helper", &e, watched)
    }
    fn pick(id: &str, choice: &str) -> Answer {
        Answer { id: id.into(), choice: choice.into(), ..Default::default() }
    }

    #[test]
    fn agents_are_found_by_what_they_keep() {
        let d = tempfile::tempdir().unwrap();
        let put = |p: &str, t: &str| {
            let f = d.path().join(p);
            std::fs::create_dir_all(f.parent().unwrap()).unwrap();
            std::fs::write(f, t).unwrap();
        };
        put(".one/settings.json", r#"{"hooks":{"PreToolUse":[]}}"#);
        put(".two/settings.json", r#"{"hooks":{"SomethingElse":[]},"mcpServers":{}}"#);
        put(".three/skills/a.md", "");
        put(".three/settings.json", "{}");
        put(".three/sessions/a", "");
        put(".notes/skills/a.md", ""); // one part alone is no agent
        put(".tool/sessions/a", "");
        put("plain/skills/a.md", ""); // no dot
        put("other/four/skills/a.md", "");
        put("other/copy/config.json", r#"{"mcpServers":{}}"#);
        let cmd = |n: &str| (n == "four" || n == "one").then(|| PathBuf::from(n));
        let f = discover(d.path(), &[d.path().join("other"), d.path().join("missing")], &cmd);
        let got: Vec<_> = f.iter().map(|f| (f.name.as_str(), f.command.is_some(), f.settings.is_some(), f.sure)).collect();
        assert_eq!(
            got,
            [
                ("Four", true, false, false),
                ("One", true, true, true),
                ("Three", false, true, false),
                ("Two", false, false, false)
            ]
        );
    }
    #[test]
    fn approval_goes_back_to_the_agent_once() {
        let mut h = Hub::default();
        assert_eq!(ask(&mut h, false), Reply::Silent);
        let Reply::Wait(id) = ask(&mut h, true) else { panic!() };
        assert_eq!(h.snapshot()["sessions"][0]["project"], "site");
        let (out, row) = h.answer(&pick(&id, "allow")).unwrap();
        let v: Value = serde_json::from_str(&out).unwrap();
        assert_eq!(v["hookSpecificOutput"]["decision"]["behavior"], "allow");
        assert_eq!(row["did"], "Allowed");
        assert!(h.answer(&pick(&id, "allow")).is_err());
    }

    #[test]
    fn unknown_choices_never_allow() {
        let mut h = Hub::default();
        let Reply::Wait(id) = ask(&mut h, true) else { panic!() };
        for c in ["", "yes", "edits"] {
            assert!(h.answer(&pick(&id, c)).is_err());
        }
        assert!(h.is_pending(&id));
        h.event("a", "Helper", &json!({"hook_event_name": "Stop", "session_id": "1"}), true);
        assert!(!h.is_pending(&id));
    }

    #[test]
    fn connecting_keeps_other_hooks_and_can_be_undone() {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("settings.json");
        let mine = json!({"model": "x", "hooks": {"Stop": [{"hooks": [{"type": "command", "command": "mine"}]}]}});
        std::fs::write(&f, mine.to_string()).unwrap();
        for _ in 0..2 {
            connect(&f, Some(&format!("superdock.exe {MARK} a"))).unwrap();
        }
        let read = || serde_json::from_str::<Value>(&std::fs::read_to_string(&f).unwrap()).unwrap();
        assert_eq!(read()["hooks"]["Stop"].as_array().unwrap().len(), 2);
        assert!(is_connected(&f));
        connect(&f, None).unwrap();
        assert_eq!(read(), mine);
        std::fs::write(&f, "{broken").unwrap();
        assert!(connect(&f, Some("x")).is_err());
        assert_eq!(std::fs::read_to_string(&f).unwrap(), "{broken");
    }
}

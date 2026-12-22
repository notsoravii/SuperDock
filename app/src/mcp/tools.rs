//! What a client can do. Every tool has a typed input and output, and every call passes `call`, which checks the permission
//! and writes the call down. Every path passes `Access::check`.

use super::{keeper, Can, Client};
use crate::host::*;
use rmcp::model::{Tool, ToolAnnotations};
use schemars::JsonSchema;
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::BTreeMap;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering::*};
use std::sync::{Arc, LazyLock, Mutex};
use std::time::{Duration, Instant};
use superdock_core::access::{self, Access, Need};
use superdock_core::index::{self, Filter, Hit, Look};
use superdock_core::private::{self, HIDDEN};
use superdock_core::{files, packages, projects};
use superdock_windows::{apps, clipboard, drives, pc, quiet, system, wins};

/// Clients see the tools with this in front, and may leave it out.
const BEFORE: &str = "superdock.";

pub struct Entry {
    /// Nothing means every client may use it.
    can: Option<Can>,
    pub tool: Tool,
    run: Box<dyn Fn(&Ctx, Value) -> R + Send + Sync>,
}
impl Entry {
    pub fn open_to(&self, c: &Client) -> bool {
        self.can.is_none_or(|k| c.can.contains(&k))
    }
    fn short(&self) -> &str {
        self.tool.name.trim_start_matches(BEFORE)
    }
}

/// One call: who makes it, what it may reach, and whether it is still wanted.
struct Ctx {
    client: Client,
    access: Access,
    on: Arc<AtomicBool>,
    can: Option<Can>,
}
impl Ctx {
    fn go(&self) -> bool {
        self.on.load(Relaxed)
    }
    /// Asks the person. The settings may have changed while the question waited, so they are looked at again.
    fn ask(&self, title: &str, detail: &str) -> R<Access> {
        super::ask(&self.client.name, title, detail, &self.on)?;
        let c = super::client(&self.client.id).filter(|c| self.can.is_none_or(|k| c.can.contains(&k)));
        Ok(super::access(&c.ok_or("This permission was taken away while the question waited")?))
    }
    /// A folder to search in, or none for all of them.
    fn folder(&self, p: &Option<String>) -> R<Option<PathBuf>> {
        Ok(p.as_deref().filter(|p| !p.trim().is_empty()).map(|p| self.dir(p)).transpose()?)
    }
    fn dir(&self, p: &str) -> R<PathBuf> {
        let p = self.access.check(p, Need::Read)?;
        if !p.is_dir() {
            return Err("That is a file. Give a folder".into());
        }
        Ok(p)
    }
}

#[derive(Clone, Copy, PartialEq)]
enum Does {
    Look,
    Change,
    /// Can lose something, so the person is asked.
    Risk,
}

/* ---------- schemas ---------- */

/// The plain part of JSON Schema that every client understands: nothing by reference, no number formats, no null.
fn plain(v: &mut Value, names: bool) {
    match v {
        Value::Object(o) => {
            if !names {
                for k in ["$schema", "title", "format", "default"] {
                    o.remove(k);
                }
                if let Some(Value::Array(e)) = o.get_mut("enum") {
                    e.retain(|v| !v.is_null());
                }
                if let Some(t) = o.get_mut("type").filter(|t| t.is_array()) {
                    let real = t.as_array().into_iter().flatten().find(|t| *t != "null").cloned();
                    *t = real.unwrap_or(Value::Null);
                }
                if let Some(any) = o.get("anyOf").and_then(Value::as_array).filter(|a| a.iter().any(|x| x["type"] == "null")) {
                    if let Some(Value::Object(real)) = any.iter().find(|x| x["type"] != "null").cloned() {
                        o.remove("anyOf");
                        for (k, v) in real {
                            o.entry(k).or_insert(v);
                        }
                    }
                }
            }
            for (k, v) in o.iter_mut() {
                plain(v, !names && k == "properties");
            }
        }
        Value::Array(a) => a.iter_mut().for_each(|v| plain(v, false)),
        _ => {}
    }
}
fn schema<T: JsonSchema>() -> Arc<Map<String, Value>> {
    let make = schemars::generate::SchemaSettings::draft2020_12().with(|s| s.inline_subschemas = true).into_generator();
    let mut v = make.into_root_schema_for::<T>().to_value();
    plain(&mut v, false);
    let mut o = match v {
        Value::Object(o) => o,
        _ => Map::new(),
    };
    o.entry("type").or_insert_with(|| json!("object"));
    o.entry("properties").or_insert_with(|| json!({}));
    Arc::new(o)
}
/// Leaves out what is not known, as the schemas say.
fn no_nulls(v: &mut Value) {
    match v {
        Value::Object(o) => {
            o.retain(|_, v| !v.is_null());
            o.values_mut().for_each(no_nulls);
        }
        Value::Array(a) => a.iter_mut().for_each(no_nulls),
        _ => {}
    }
}

fn entry<I: DeserializeOwned + JsonSchema + 'static, O: Serialize + JsonSchema + 'static>(
    can: impl Into<Option<Can>>,
    does: Does,
    name: &str,
    title: &str,
    about: &'static str,
    run: fn(&Ctx, I) -> R<O>,
) -> Entry {
    let hints =
        ToolAnnotations::with_title(title).read_only(does == Does::Look).destructive(does == Does::Risk).open_world(false);
    let tool = Tool::new(format!("{BEFORE}{name}"), about, schema::<I>())
        .with_title(title)
        .with_raw_output_schema(schema::<O>())
        .with_annotations(hints);
    let run = move |c: &Ctx, v: Value| {
        let i = serde_json::from_value(v).map_err(|e| Fail(format!("The input is not right: {e}")))?;
        let mut o = serde_json::to_value(run(c, i)?)?;
        no_nulls(&mut o);
        Ok(o)
    };
    Entry { can: can.into(), tool, run: Box::new(run) }
}

pub fn find(name: &str) -> Option<&'static Entry> {
    // some clients turn the dot into something else
    let short = name.strip_prefix(BEFORE).or_else(|| name.strip_prefix("superdock_")).unwrap_or(name);
    TOOLS.iter().find(|t| t.short() == short)
}

/// Runs a tool for a client. This is the only way to one.
pub fn call(t: &'static Entry, client: Client, on: Arc<AtomicBool>, args: Value) -> R {
    let start = Instant::now();
    let r = if t.open_to(&client) {
        let c = Ctx { access: super::access(&client), client: client.clone(), on, can: t.can };
        (t.run)(&c, args.clone())
    } else {
        Err("This client does not have permission for that. The person can give it in SuperDock, under MCP server, Clients"
            .into())
    };
    super::note(&client, t.short(), &args, start, &r);
    r
}

pub fn about() -> Vec<Value> {
    TOOLS.iter().map(|t| json!({"name": t.short(), "title": t.tool.title, "can": t.can, "about": t.tool.description})).collect()
}

pub static TOOLS: LazyLock<Vec<Entry>> = LazyLock::new(|| {
    use Can::*;
    use Does::*;
    vec![
        entry(None, Look, "get_app_status", "SuperDock status", "Says which folders and permissions this client has, and whether the file index is complete. Call this first.", app_status),
        // searching
        entry(Search, Look, "search_everything", "Search everything", "Looks for a text in file and folder names, inside files, in installed apps and in SuperDock's own tools at once. Use the narrower searches when you know what you want.", search_everything),
        entry(Search, Look, "search_files", "Search files and folders", "Finds files and folders by name, type, size, date or folder on all allowed drives. Every word of the query has to be in the name. An empty query lists what the filters let through, newest first.", search_files),
        entry(Search, Look, "search_code", "Search inside files", "Finds lines with a text in code, settings and documents (PDF, Word, Excel and PowerPoint too). Exact by default, as in an editor. Words match from their start. Values of keys and passwords are shown as [hidden].", search_code),
        entry(Search, Look, "search_projects", "Search projects", "Finds code projects by name, folder or language, from their manifests such as Cargo.toml or package.json.", search_projects),
        entry(Search, Look, "search_tools", "Search SuperDock tools", "Finds SuperDock's own tools, such as the picture resizer or the colour picker, by what they do.", search_tools),
        // reading
        entry(Read, Look, "get_file_metadata", "File details", "Size, dates and kind of a file or folder.", metadata),
        entry(Read, Look, "list_directory", "List a folder", "The files and folders directly in a folder, folders first.", list_directory),
        entry(Read, Look, "read_file", "Read a file", "The text of a file, with line numbers to go on from. Reads PDF and Office documents too. Secret values are replaced by [hidden].", read_file),
        entry(Read, Look, "get_drives", "Drives", "The drives of this PC with their free space.", get_drives),
        entry(Read, Look, "get_system_info", "About this PC", "Windows version, processor, graphics, memory, screens, battery and current load. With the permission for system details also the environment variables, without secret values.", system_info),
        entry(Read, Look, "get_running_apps", "Running apps", "Programs that run now, with their memory use, the largest first.", running_apps),
        entry(Read, Look, "get_installed_apps", "Installed apps", "Installed programs with version and maker, and the names launch_app accepts.", installed_apps),
        entry(Read, Look, "discover_repositories", "Find Git repositories", "All Git repositories in the allowed folders, with their current branch.", repositories),
        entry(Read, Look, "inspect_project", "Look at a project", "Languages, manifests, settings files, scripts, read-me and Git state of a project folder. Nothing is run.", inspect_project),
        entry(Read, Look, "get_project_structure", "Project structure", "The folders and files of a project as an indented list. Folders with downloaded or built files are named but not opened.", structure),
        entry(Read, Look, "get_dependencies", "Dependencies", "What a project depends on, with the asked and the locked versions. Reads Cargo, npm, Python, Go, .NET and Composer files.", dependencies),
        entry(Read, Look, "get_git_status", "Git status", "Branch, changed files and last commits of the repository a folder is in.", git_status),
        entry(Read, Look, "find_development_tools", "Development tools", "Compilers, runtimes, package managers and editors on this PC, with their versions.", dev_tools),
        entry(Read, Look, "get_installed_tools", "SuperDock tools", "Every tool SuperDock has, and the packages added to it.", installed_tools),
        // changing files
        entry(Files, Change, "create_file", "Make a file", "Makes a new text file. Fails when it already exists.", create_file),
        entry(Files, Risk, "write_file", "Write a file", "Replaces the text of a file, or adds to its end with append. The person is asked before anything is replaced. Never send [hidden] back.", write_file),
        entry(Files, Change, "create_folder", "Make a folder", "Makes one new folder in a folder that is there.", create_folder),
        entry(Files, Change, "copy_file", "Copy a file", "Copies a file to a new full path. Never replaces anything.", copy_file),
        entry(Files, Change, "move_file", "Move a file or folder", "Moves a file or folder to a new full path. Never replaces anything.", move_file),
        entry(Files, Change, "rename_file", "Rename a file or folder", "Gives a file or folder another name in the same folder. Never replaces anything.", rename_file),
        entry(Files, Risk, "delete_file", "Delete a file or folder", "Moves a file or folder to the Recycle Bin, after the person agrees.", delete_file),
        // the desktop
        entry(Desktop, Change, "launch_app", "Start an app", "Starts an installed app by name, or opens a project folder in a code editor. With a folder and no app, the first editor on this PC is used.", launch_app),
        entry(Desktop, Look, "get_window_info", "Open windows", "The open windows with their place on the screen. Their ids are used by manage_window and close_app.", window_info),
        entry(Desktop, Change, "manage_window", "Move a window", "Brings a window to the front, or minimises, maximises or places it on its screen.", manage_window),
        entry(Desktop, Look, "get_clipboard", "Read the clipboard", "The text or the allowed files on the clipboard. What a password manager copied is never given.", get_clipboard),
        entry(Desktop, Change, "set_clipboard", "Set the clipboard", "Puts a text on the clipboard.", set_clipboard),
        entry(Desktop, Change, "launch_tool", "Open a SuperDock tool", "Opens one of SuperDock's own tools on the screen, by its id from search_tools.", launch_tool),
        entry(Advanced, Risk, "close_app", "Close a window", "Asks a window to close, after the person agrees. Its app can still offer to save.", close_app),
    ]
});

/* ---------- shapes that several tools share ---------- */

#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
struct Nothing {}
#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
struct OnePath {
    /// The full Windows path.
    path: String,
}
#[derive(Serialize, JsonSchema)]
struct Done {
    /// The full path of what was made or changed.
    path: String,
    /// What was done.
    did: String,
}
fn done(p: &Path, did: &str) -> R<Done> {
    Ok(Done { path: text(p), did: did.into() })
}
#[derive(Serialize, JsonSchema)]
struct Item {
    path: String,
    name: String,
    folder: bool,
    /// In bytes. Not given for folders.
    size: Option<u64>,
    /// When it was last changed, in UTC.
    changed: Option<String>,
}
fn item(h: Hit) -> Item {
    Item { path: text(&h.path), name: h.name, folder: h.folder, size: (!h.folder).then_some(h.size), changed: day(h.changed) }
}
fn text(p: &Path) -> String {
    p.to_string_lossy().into_owned()
}
fn some(t: impl Into<String>) -> Option<String> {
    Some(t.into()).filter(|t| !t.trim().is_empty())
}

/// `2026-12-21T09:30:00Z`, by the usual count of days in the civil calendar.
fn day(ms: i64) -> Option<String> {
    let s = ms.div_euclid(1000);
    let (d, t) = (s.div_euclid(86_400) + 719_468, s.rem_euclid(86_400));
    let e = d.rem_euclid(146_097);
    let y = (e - e / 1460 + e / 36_524 - e / 146_096) / 365;
    let n = e - (365 * y + y / 4 - y / 100);
    let m = (5 * n + 2) / 153;
    let (day, month) = (n - (153 * m + 2) / 5 + 1, if m < 10 { m + 3 } else { m - 9 });
    let year = y + d.div_euclid(146_097) * 400 + i64::from(month <= 2);
    (ms > 0).then(|| format!("{year}-{month:02}-{day:02}T{:02}:{:02}:{:02}Z", t / 3600, t / 60 % 60, t % 60))
}
/// The start of a day such as `2026-12-21`, in milliseconds.
fn start_of(t: &str) -> R<i64> {
    let no = || Fail(format!("{t} is not a date such as 2026-12-21"));
    let p: Vec<i64> = t.trim().split('-').map(|n| n.parse().map_err(|_| no())).collect::<R<_>>()?;
    let [y, m, d] = p[..] else { return Err(no()) };
    if !(1970..=9999).contains(&y) || !(1..=12).contains(&m) || !(1..=31).contains(&d) {
        return Err(no());
    }
    Ok(superdock_core::day_start(y, m, d))
}

/// Says so when the index is not finished, so nobody takes "not found" for "not there".
fn unfinished(c: &Ctx) -> Option<String> {
    if c.access.places().is_empty() {
        return some("This client has no folders. The person can add them in SuperDock, under MCP server, Folders");
    }
    let s = keeper::status();
    match s["doing"].as_str().unwrap_or("") {
        "ready" | "updating" => None,
        "paused" => some("The file index is paused, so new files can be missing"),
        "reading" => some(format!("The index is still reading files. {} are left, so some text can be missing", s["waiting"])),
        _ => some("The file index is still being made, so results can be missing. Try again in a while"),
    }
}

/* ---------- searching ---------- */

#[derive(Deserialize, JsonSchema, Default)]
#[serde(deny_unknown_fields)]
struct FindFiles {
    /// Words that have to be in the name.
    #[serde(default)]
    query: String,
    /// Search only in this folder and below it. Full path.
    folder: Option<String>,
    /// File endings such as rs, pdf or jpg.
    #[serde(default)]
    extensions: Vec<String>,
    /// all, files or folders.
    kind: Option<Kind>,
    /// In bytes.
    min_size: Option<u64>,
    /// In bytes.
    max_size: Option<u64>,
    /// Changed on or after this day, such as 2026-12-21.
    changed_after: Option<String>,
    /// Changed before this day, such as 2026-12-21.
    changed_before: Option<String>,
    /// At most 200. 50 when not given.
    limit: Option<usize>,
    /// How many results to pass over, to go on from an earlier search.
    #[serde(default)]
    skip: usize,
}
#[derive(Deserialize, JsonSchema, PartialEq, Clone, Copy)]
#[serde(rename_all = "lowercase")]
enum Kind {
    All,
    Files,
    Folders,
}
#[derive(Serialize, JsonSchema)]
struct FoundFiles {
    results: Vec<Item>,
    /// There are more. Search again with skip.
    more: bool,
    note: Option<String>,
}
fn search_files(c: &Ctx, i: FindFiles) -> R<FoundFiles> {
    let kind = i.kind.unwrap_or(Kind::All);
    let f = Filter {
        folder: c.folder(&i.folder)?,
        ext: i.extensions,
        folders_only: kind == Kind::Folders,
        files_only: kind == Kind::Files,
        min_size: i.min_size,
        max_size: i.max_size,
        after: i.changed_after.as_deref().map(start_of).transpose()?,
        before: i.changed_before.as_deref().map(|d| start_of(d).map(|t| t - 1)).transpose()?,
    };
    let limit = i.limit.unwrap_or(50).clamp(1, 200);
    let mut hits = keeper::index()?.names(&c.access, &i.query, &f, limit + 1, i.skip)?;
    let more = hits.len() > limit;
    hits.truncate(limit);
    Ok(FoundFiles { results: hits.into_iter().map(item).collect(), more, note: unfinished(c) })
}

#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
struct FindCode {
    /// The text to look for, such as fn load_user or STRIPE_API_KEY.
    query: String,
    /// Match the text exactly as typed. When false, a file needs all of the words, in any order. True when not given.
    exact: Option<bool>,
    /// Tell capital and small letters apart.
    #[serde(default)]
    match_case: bool,
    /// Search only in this folder and below it. Full path.
    folder: Option<String>,
    /// File endings such as rs, ts or md.
    #[serde(default)]
    extensions: Vec<String>,
    /// At most 100 files. 30 when not given.
    max_files: Option<usize>,
    /// At most 50 lines of each file. 5 when not given.
    lines_per_file: Option<usize>,
}
#[derive(Serialize, JsonSchema)]
struct FoundLines {
    results: Vec<InFile>,
    /// There are more files. Use a longer text, a folder or endings to narrow it down.
    more: bool,
    note: Option<String>,
}
#[derive(Serialize, JsonSchema)]
struct InFile {
    path: String,
    lines: Vec<Line>,
    /// Other files with exactly the same text.
    copies: Vec<String>,
}
#[derive(Serialize, JsonSchema)]
struct Line {
    line: usize,
    text: String,
}
fn lines(c: &Ctx, q: &str, look: Look, f: &Filter) -> R<(Vec<InFile>, bool)> {
    let (found, more) = keeper::index()?.lines(&c.access, q, look, f, &|| c.go())?;
    let one = |f: index::Found| InFile {
        path: text(&f.path),
        lines: f.lines.into_iter().map(|(line, text)| Line { line, text }).collect(),
        copies: f.copies.iter().map(|p| text(p)).collect(),
    };
    Ok((found.into_iter().map(one).collect(), more))
}
fn search_code(c: &Ctx, i: FindCode) -> R<FoundLines> {
    let look = Look {
        exact: i.exact.unwrap_or(true),
        case: i.match_case,
        files: i.max_files.unwrap_or(30).clamp(1, 100),
        lines: i.lines_per_file.unwrap_or(5).clamp(1, 50),
    };
    let f = Filter { folder: c.folder(&i.folder)?, ext: i.extensions, ..Default::default() };
    let (results, more) = lines(c, &i.query, look, &f)?;
    Ok(FoundLines { results, more, note: unfinished(c) })
}

#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
struct Query {
    /// The words to look for.
    query: String,
}
#[derive(Serialize, JsonSchema)]
struct Everything {
    /// Files and folders with these words in their name.
    files: Vec<Item>,
    /// Files with these words inside.
    inside_files: Vec<InFile>,
    /// Installed apps, by the name launch_app accepts.
    apps: Vec<String>,
    /// SuperDock's own tools.
    tools: Vec<Own>,
    note: Option<String>,
}
fn has(t: &str, words: &str) -> bool {
    let t = t.to_lowercase();
    words.to_lowercase().split_whitespace().all(|w| t.contains(w))
}
fn search_everything(c: &Ctx, i: Query) -> R<Everything> {
    if i.query.trim().is_empty() {
        return Err("Say what to look for".into());
    }
    let look = Look { exact: false, case: false, files: 15, lines: 3 };
    // a text of only signs can still be in a name
    let inside =
        if i.query.chars().any(char::is_alphanumeric) { lines(c, &i.query, look, &Filter::default())?.0 } else { vec![] };
    Ok(Everything {
        files: keeper::index()?.names(&c.access, &i.query, &Filter::default(), 25, 0)?.into_iter().map(item).collect(),
        inside_files: inside,
        apps: apps::list()?.into_iter().map(|a| a.name).filter(|n| has(n, &i.query)).take(10).collect(),
        tools: own(&i.query),
        note: unfinished(c),
    })
}

#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
struct FindProjects {
    /// Words that have to be in the path of the project. Empty for all.
    #[serde(default)]
    query: String,
    /// Such as Rust, JavaScript, Python, Go or C#.
    language: Option<String>,
    /// Search only in this folder and below it. Full path.
    folder: Option<String>,
}
#[derive(Serialize, JsonSchema)]
struct FoundProjects {
    projects: Vec<Place>,
    /// There are more than 200.
    more: bool,
    note: Option<String>,
}
#[derive(Serialize, JsonSchema)]
struct Place {
    name: String,
    path: String,
    languages: Vec<String>,
    /// The files that say what it is.
    manifests: Vec<String>,
}
fn search_projects(c: &Ctx, i: FindProjects) -> R<FoundProjects> {
    let names: Vec<&str> = projects::MANIFESTS.iter().map(|m| m.0).collect();
    let ends: Vec<&str> = projects::ENDINGS.iter().map(|m| m.0).collect();
    let mut all: BTreeMap<PathBuf, Place> = BTreeMap::new();
    for h in keeper::index()?.named(&c.access, &names, &ends, c.folder(&i.folder)?.as_deref())?.into_iter().filter(|h| !h.folder)
    {
        let (Some(dir), Some(l)) = (h.path.parent(), projects::language(&h.name)) else { continue };
        let p = all.entry(dir.into()).or_insert_with(|| Place {
            name: dir.file_name().unwrap_or_default().to_string_lossy().into_owned(),
            path: text(dir),
            languages: vec![],
            manifests: vec![],
        });
        if !p.languages.iter().any(|x| x == l) {
            p.languages.push(l.into());
        }
        p.manifests.push(h.name);
    }
    let lang = i.language.unwrap_or_default();
    let mut found: Vec<Place> = all
        .into_values()
        .filter(|p| {
            has(&p.path, &i.query) && (lang.trim().is_empty() || p.languages.iter().any(|l| l.eq_ignore_ascii_case(lang.trim())))
        })
        .collect();
    let more = found.len() > 200;
    found.truncate(200);
    Ok(FoundProjects { projects: found, more, note: unfinished(c) })
}

/* ---------- reading ---------- */

#[derive(Serialize, JsonSchema)]
struct Details {
    #[serde(flatten)]
    item: Item,
    /// What kind of file it is, such as Pictures or Documents.
    kind: Option<String>,
    created: Option<String>,
    read_only: bool,
    /// Its content is only online for now, so it cannot be read here.
    only_online: bool,
    /// This client may change it.
    can_change: bool,
}
fn hit(p: &Path, m: &std::fs::Metadata) -> Hit {
    let name = p.file_name().map_or_else(|| text(p), |n| n.to_string_lossy().into_owned());
    Hit { path: p.into(), name, folder: m.is_dir(), size: m.len(), changed: index::changed(m) }
}
fn metadata(c: &Ctx, i: OnePath) -> R<Details> {
    let p = c.access.check(&i.path, Need::Read)?;
    let m = p.metadata()?;
    let made = m.created().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as i64);
    Ok(Details {
        kind: (!m.is_dir()).then(|| files::kind(&p).to_string()),
        created: day(made),
        read_only: m.permissions().readonly(),
        only_online: access::is_away(&m),
        can_change: c.access.check(&i.path, Need::Write).is_ok(),
        item: item(hit(&p, &m)),
    })
}

#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
struct ListDir {
    /// The full path of the folder.
    path: String,
    /// At most 500. 200 when not given.
    limit: Option<usize>,
    /// How many to pass over, to go on from an earlier list.
    #[serde(default)]
    skip: usize,
}
#[derive(Serialize, JsonSchema)]
struct Listed {
    items: Vec<Item>,
    /// How many there are in the folder.
    all: usize,
    more: bool,
}
fn list_directory(c: &Ctx, i: ListDir) -> R<Listed> {
    let dir = c.dir(&i.path)?;
    let rules = super::rules();
    let mut all: Vec<Hit> = std::fs::read_dir(&dir)?
        .flatten()
        .filter(|e| c.access.covers(&e.path(), false) && !rules.skipped(&e.path()))
        .filter_map(|e| Some(hit(&e.path(), &e.metadata().ok()?)))
        .collect();
    all.sort_by_key(|h| (!h.folder, h.name.to_lowercase()));
    let limit = i.limit.unwrap_or(200).clamp(1, 500);
    let n = all.len();
    Ok(Listed { items: all.into_iter().skip(i.skip).take(limit).map(item).collect(), all: n, more: i.skip + limit < n })
}

#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
struct ReadFile {
    /// The full path of the file.
    path: String,
    /// The first line to read, from 1.
    from_line: Option<usize>,
    /// How many lines. 1000 when not given.
    lines: Option<usize>,
}
#[derive(Serialize, JsonSchema)]
struct Text {
    path: String,
    text: String,
    from_line: usize,
    to_line: usize,
    all_lines: usize,
    /// There is more. Read on with from_line.
    more: bool,
    /// Secret values were taken out, so this is not exactly what is in the file.
    hidden: bool,
}
/// About as much as a client takes in one answer.
const PART: usize = 60_000;
fn read_file(c: &Ctx, i: ReadFile) -> R<Text> {
    let p = c.access.check(&i.path, Need::Read)?;
    if p.is_dir() {
        return Err("That is a folder. Use list_directory".into());
    }
    let t = access::text(&p, access::LIMIT)?.ok_or(
        "SuperDock found no text to give from this file. It is a picture or program, or it holds keys, which are never shown",
    )?;
    let all: Vec<&str> = t.lines().collect();
    let from = i.from_line.unwrap_or(1).max(1);
    if from > all.len().max(1) {
        return Err(Fail(format!("The file has only {} lines", all.len())));
    }
    let (mut out, mut n) = (String::new(), 0);
    for l in all.iter().skip(from - 1).take(i.lines.unwrap_or(1000).max(1)) {
        if out.len() + l.len() > PART {
            if n > 0 {
                break;
            }
            // one line can be a whole file
            out.extend(l.chars().take(PART / 4));
            out += " ... (this line is longer)\n";
            n += 1;
            break;
        }
        out += l;
        out.push('\n');
        n += 1;
    }
    let to = from + n - usize::from(n > 0);
    Ok(Text {
        path: text(&p),
        hidden: out.contains(HIDDEN),
        text: out,
        from_line: from,
        to_line: to,
        all_lines: all.len(),
        more: to < all.len(),
    })
}

#[derive(Serialize, JsonSchema)]
struct Drives {
    drives: Vec<Drive>,
}
#[derive(Serialize, JsonSchema)]
struct Drive {
    root: String,
    name: String,
    /// It can be taken out, such as a USB drive.
    removable: bool,
    free: u64,
    total: u64,
    /// This client may search all of it.
    allowed: bool,
}
fn get_drives(c: &Ctx, _: Nothing) -> R<Drives> {
    let one = |d: drives::Drive| Drive {
        allowed: c.access.covers(Path::new(&d.root), false),
        root: d.root,
        name: d.name,
        removable: d.removable,
        free: d.free,
        total: d.total,
    };
    Ok(Drives { drives: drives::list().into_iter().map(one).collect() })
}

#[derive(Serialize, JsonSchema)]
struct System {
    windows: String,
    build: String,
    processor: String,
    cores: usize,
    graphics: Vec<String>,
    /// In bytes.
    memory: u64,
    memory_free: u64,
    maker: String,
    model: String,
    /// In percent.
    processor_use: Option<f64>,
    screens: Vec<String>,
    /// In percent.
    battery: Option<u8>,
    plugged_in: Option<bool>,
    /// Only with the permission for system details. Secret values are [hidden].
    environment: Option<BTreeMap<String, String>>,
}
fn system_info(c: &Ctx, _: Nothing) -> R<System> {
    let p = pc::computer();
    let b = system::battery();
    let safe = |(k, v): (std::ffi::OsString, std::ffi::OsString)| {
        let (k, v) = (k.to_string_lossy().into_owned(), v.to_string_lossy().into_owned());
        let v = if private::is_secret_name(&k) || private::is_private(&v) { HIDDEN.into() } else { private::hide_values(&v) };
        (k, v)
    };
    Ok(System {
        windows: p.windows,
        build: p.build,
        processor: p.processor,
        cores: p.cores,
        graphics: p.graphics,
        memory: p.memory,
        memory_free: p.memory_free,
        maker: p.maker,
        model: p.model,
        processor_use: system::stats().ok().map(|s| s.cpu),
        screens: system::displays().into_iter().map(|d| format!("{} {} x {} at {} Hz", d.name, d.w, d.h, d.hz)).collect(),
        battery: b.as_ref().map(|b| b.level),
        plugged_in: b.map(|b| b.plugged),
        environment: c.client.can.contains(&Can::Advanced).then(|| std::env::vars_os().map(safe).collect()),
    })
}

#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
struct Maybe {
    /// Words that have to be in the name. Empty for all.
    #[serde(default)]
    query: String,
}
#[derive(Serialize, JsonSchema)]
struct RunningApps {
    apps: Vec<RunningApp>,
}
#[derive(Serialize, JsonSchema)]
struct RunningApp {
    name: String,
    path: String,
    processes: usize,
    /// In bytes, for all of its processes together.
    memory: u64,
}
fn running_apps(_: &Ctx, i: Maybe) -> R<RunningApps> {
    let one = |r: pc::Running| RunningApp { name: r.name, path: r.path, processes: r.pids.len(), memory: r.memory };
    Ok(RunningApps {
        apps: pc::running().into_iter().filter(|r| has(&format!("{} {}", r.name, r.path), &i.query)).map(one).collect(),
    })
}
#[derive(Serialize, JsonSchema)]
struct InstalledApps {
    programs: Vec<Program>,
    /// Names launch_app accepts, Store apps too.
    can_launch: Vec<String>,
}
#[derive(Serialize, JsonSchema)]
struct Program {
    name: String,
    maker: Option<String>,
    version: Option<String>,
}
fn installed_apps(_: &Ctx, i: Maybe) -> R<InstalledApps> {
    let one = |a: apps::Installed| Program { name: a.name, maker: some(a.maker), version: some(a.version) };
    Ok(InstalledApps {
        programs: apps::installed().into_iter().filter(|a| has(&format!("{} {}", a.name, a.maker), &i.query)).map(one).collect(),
        can_launch: apps::list()?.into_iter().map(|a| a.name).filter(|n| has(n, &i.query)).collect(),
    })
}

/* ---------- development ---------- */

#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
struct FindRepos {
    /// Only repositories in this folder and below it. Full path.
    folder: Option<String>,
}
#[derive(Serialize, JsonSchema)]
struct Repos {
    repositories: Vec<Repo>,
    note: Option<String>,
}
#[derive(Serialize, JsonSchema)]
struct Repo {
    name: String,
    path: String,
    branch: Option<String>,
}
fn repositories(c: &Ctx, i: FindRepos) -> R<Repos> {
    let hits = keeper::index()?.named(&c.access, &[".git"], &[], c.folder(&i.folder)?.as_deref())?;
    let one = |p: PathBuf| {
        let head = std::fs::read_to_string(p.join(".git\\HEAD")).ok();
        let branch = head.and_then(|h| Some(h.trim().strip_prefix("ref: refs/heads/")?.to_string()));
        Repo { name: p.file_name().unwrap_or_default().to_string_lossy().into_owned(), path: text(&p), branch }
    };
    Ok(Repos { repositories: index::parents(&hits).into_iter().map(one).collect(), note: unfinished(c) })
}

#[derive(Serialize, JsonSchema)]
struct Project {
    name: String,
    path: String,
    languages: Vec<String>,
    manifests: Vec<String>,
    /// Settings of compilers, linters, containers and builds.
    settings: Vec<String>,
    /// Commands the project has, by name. SuperDock does not run them.
    scripts: BTreeMap<String, String>,
    /// The start of its read-me.
    about: Option<String>,
    git: bool,
    dependencies: usize,
}
fn inspect_project(c: &Ctx, i: OnePath) -> R<Project> {
    let dir = c.dir(&i.path)?;
    let p = projects::inspect(&c.access, &dir)?;
    Ok(Project {
        name: p.name,
        path: text(&dir),
        languages: p.languages.into_iter().map(Into::into).collect(),
        manifests: p.manifests,
        settings: p.settings,
        scripts: p.scripts,
        about: p.about,
        git: p.git,
        dependencies: projects::dependencies(&c.access, &dir)?.len(),
    })
}

#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
struct Shape {
    /// The full path of the project folder.
    path: String,
    /// How many levels deep, at most 10. 4 when not given.
    depth: Option<usize>,
    /// At most 2000 lines. 400 when not given.
    limit: Option<usize>,
}
#[derive(Serialize, JsonSchema)]
struct Tree {
    /// One file or folder on each line, indented by two spaces for each level. Folders end in /.
    tree: String,
    /// Something was left out because of the depth or the limit.
    more: bool,
}
fn structure(c: &Ctx, i: Shape) -> R<Tree> {
    let dir = c.dir(&i.path)?;
    let rules = index::Rules { access: c.access.clone(), skip: super::setup().skip };
    let (t, more) = projects::tree(&rules, &dir, i.depth.unwrap_or(4).clamp(1, 10), i.limit.unwrap_or(400).clamp(1, 2000));
    Ok(Tree { tree: t.join("\n"), more })
}

#[derive(Serialize, JsonSchema)]
struct Dependencies {
    dependencies: Vec<Dependency>,
}
#[derive(Serialize, JsonSchema)]
struct Dependency {
    name: String,
    /// The version the project asks for.
    wants: Option<String>,
    /// The version its lock file names.
    locked: Option<String>,
    group: String,
    file: String,
}
fn dependencies(c: &Ctx, i: OnePath) -> R<Dependencies> {
    let one = |d: projects::Dependency| Dependency {
        name: d.name,
        wants: some(private::hide_values(&d.wants)),
        locked: d.locked,
        group: d.group,
        file: d.file,
    };
    let all = projects::dependencies(&c.access, &c.dir(&i.path)?)?;
    if all.is_empty() {
        return Err(
            "No dependencies were found directly in this folder. search_projects lists the folders with a manifest".into()
        );
    }
    Ok(Dependencies { dependencies: all.into_iter().map(one).collect() })
}

/// Finds a program the way a command line would, but never in the current folder.
pub fn on_path(name: &str) -> Option<PathBuf> {
    let path = std::env::var_os("PATH")?;
    std::env::split_paths(&path)
        .filter(|d| d.is_absolute())
        .flat_map(|d| ["exe", "cmd", "bat"].map(|e| d.join(format!("{name}.{e}"))))
        .find(|p| p.is_file())
}
/// Runs a program and gives what it said, or nothing when it takes too long.
fn output(c: &mut Command, wait: Duration) -> Option<(bool, String)> {
    let mut p = c.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().ok()?;
    let out = p.stdout.take()?;
    let read = std::thread::spawn(move || {
        let mut b = Vec::new();
        let _ = out.take(1 << 20).read_to_end(&mut b);
        String::from_utf8_lossy(&b).into_owned()
    });
    let end = Instant::now() + wait;
    let ok = loop {
        match p.try_wait() {
            Ok(Some(s)) => break s.success(),
            _ if Instant::now() > end => {
                let _ = p.kill();
                let _ = p.wait();
                return None;
            }
            _ => std::thread::sleep(Duration::from_millis(15)),
        }
    };
    Some((ok, read.join().ok()?))
}

#[derive(Serialize, JsonSchema)]
struct Git {
    /// The folder the repository starts in.
    root: String,
    branch: Option<String>,
    /// The branch on the server it follows.
    follows: Option<String>,
    /// Commits that are not on the server yet.
    ahead: u32,
    /// Commits on the server that are not here yet, as of the last fetch.
    behind: u32,
    clean: bool,
    changes: Vec<GitChange>,
    /// There are more than 300 changes.
    more: bool,
    /// The last five commits.
    commits: Vec<String>,
}
#[derive(Serialize, JsonSchema)]
struct GitChange {
    path: String,
    /// changed, new, or conflict.
    state: String,
    /// Marked for the next commit.
    staged: bool,
}
fn git_status(c: &Ctx, i: OnePath) -> R<Git> {
    let dir = c.dir(&i.path)?;
    let root = dir.ancestors().find(|d| d.join(".git").exists()).filter(|d| c.access.covers(d, false));
    let root = root.ok_or("That folder is not in a Git repository this client may see")?;
    let git = on_path("git").ok_or("Git is not installed on this PC")?;
    let run = |args: &[&str]| {
        let mut g = quiet(&git.to_string_lossy());
        // nothing the repository brings along is run, and nothing in it is written
        g.current_dir(root).args(["-c", "core.fsmonitor=false", "-c", "core.hooksPath=NUL", "--no-optional-locks"]).args(args);
        for (k, _) in std::env::vars_os().filter(|(k, _)| k.to_string_lossy().starts_with("GIT_")) {
            g.env_remove(k);
        }
        output(&mut g, Duration::from_secs(20)).filter(|r| r.0).map(|r| r.1)
    };
    let s = run(&["status", "--porcelain=v2", "--branch", "--ignore-submodules=dirty"])
        .ok_or("Git did not answer for this repository")?;
    let mut g = Git {
        root: text(root),
        branch: None,
        follows: None,
        ahead: 0,
        behind: 0,
        clean: true,
        changes: vec![],
        more: false,
        commits: vec![],
    };
    git_lines(&s, &mut g);
    // a new repository has no commits yet, which is not a mistake
    let log = run(&["log", "-n", "5", "--no-show-signature", "--format=%h %cs %s"]).unwrap_or_default();
    g.commits = log.lines().map(private::hide_values).collect();
    Ok(g)
}
fn git_lines(s: &str, g: &mut Git) {
    for l in s.lines() {
        if let Some(b) = l.strip_prefix("# branch.head ") {
            g.branch = Some(b.into());
        } else if let Some(b) = l.strip_prefix("# branch.upstream ") {
            g.follows = Some(b.into());
        } else if let Some((a, b)) = l.strip_prefix("# branch.ab +").and_then(|r| r.split_once(" -")) {
            (g.ahead, g.behind) = (a.parse().unwrap_or(0), b.parse().unwrap_or(0));
        } else {
            // the name comes after a fixed number of parts, and a renamed file has its old name after a tab
            let (parts, state) = match l.as_bytes().first() {
                Some(b'1') => (9, "changed"),
                Some(b'2') => (10, "changed"),
                Some(b'u') => (11, "conflict"),
                Some(b'?') => (2, "new"),
                _ => continue,
            };
            g.clean = false;
            if g.changes.len() == 300 {
                g.more = true;
                return;
            }
            let Some(name) = l.splitn(parts, ' ').nth(parts - 1) else { continue };
            let staged = parts > 2 && !l[2..].starts_with('.');
            g.changes.push(GitChange {
                path: name.split('\t').next().unwrap_or(name).trim_matches('"').into(),
                state: state.into(),
                staged,
            });
        }
    }
}

const EDITORS: &[(&str, &str)] = &[
    ("code", "Visual Studio Code"),
    ("cursor", "Cursor"),
    ("windsurf", "Windsurf"),
    ("codium", "VSCodium"),
    ("code-insiders", "Visual Studio Code Insiders"),
    ("zed", "Zed"),
    ("subl", "Sublime Text"),
    ("idea64", "IntelliJ IDEA"),
    ("pycharm64", "PyCharm"),
    ("webstorm64", "WebStorm"),
    ("rustrover64", "RustRover"),
];
/// Programs by their command, what they are, and how they are asked for their version.
const DEV: &[(&str, &str, &str)] = &[
    ("git", "Git", "--version"),
    ("node", "Node.js", "--version"),
    ("npm", "npm", "--version"),
    ("pnpm", "pnpm", "--version"),
    ("yarn", "Yarn", "--version"),
    ("bun", "Bun", "--version"),
    ("deno", "Deno", "--version"),
    ("python", "Python", "--version"),
    ("pip", "pip", "--version"),
    ("uv", "uv", "--version"),
    ("rustc", "Rust", "--version"),
    ("cargo", "Cargo", "--version"),
    ("go", "Go", "version"),
    ("java", "Java", "--version"),
    ("mvn", "Maven", "--version"),
    ("gradle", "Gradle", "--version"),
    ("dotnet", ".NET", "--version"),
    ("gcc", "GCC", "--version"),
    ("clang", "Clang", "--version"),
    ("cmake", "CMake", "--version"),
    ("ruby", "Ruby", "--version"),
    ("php", "PHP", "--version"),
    ("flutter", "Flutter", ""),
    ("docker", "Docker", "--version"),
    ("kubectl", "kubectl", ""),
    ("gh", "GitHub CLI", "--version"),
    ("ffmpeg", "FFmpeg", "-version"),
];
#[derive(Serialize, JsonSchema)]
struct DevTools {
    tools: Vec<DevTool>,
}
#[derive(Serialize, JsonSchema)]
struct DevTool {
    name: String,
    command: String,
    path: String,
    version: Option<String>,
    /// It can open a project with launch_app.
    editor: bool,
}
fn dev_tools(c: &Ctx, _: Nothing) -> R<DevTools> {
    let all: Vec<(&str, &str, &str, PathBuf)> = DEV
        .iter()
        .map(|d| (d.0, d.1, d.2))
        .chain(EDITORS.iter().map(|e| (e.0, e.1, "")))
        .filter_map(|(a, b, v)| Some((a, b, v, on_path(a)?)))
        .collect();
    let version = |arg: &str, p: &Path| {
        if arg.is_empty() || !c.go() {
            return None;
        }
        let t = output(quiet(&p.to_string_lossy()).arg(arg), Duration::from_secs(8))?.1;
        t.lines().map(str::trim).find(|l| !l.is_empty()).map(|l| l.chars().take(80).collect::<String>())
    };
    let mut tools = Vec::new();
    // a few at a time, because each of them is a new program
    for some in all.chunks(3) {
        let v: Vec<Option<String>> = std::thread::scope(|s| {
            let run: Vec<_> = some.iter().map(|t| s.spawn(|| version(t.2, &t.3))).collect();
            run.into_iter().map(|r| r.join().ok().flatten()).collect()
        });
        for ((command, name, arg, path), version) in some.iter().zip(v) {
            // Windows has a file named python that only opens the Store
            if version.is_none() && !arg.is_empty() && text(path).contains("\\WindowsApps\\") {
                continue;
            }
            let editor = EDITORS.iter().any(|e| e.0 == *command);
            tools.push(DevTool { name: name.to_string(), command: command.to_string(), path: text(path), version, editor });
        }
    }
    Ok(DevTools { tools })
}

/* ---------- changing files ---------- */

#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
struct NewFile {
    /// The full path of the new file. Its folder has to be there.
    path: String,
    /// What to put in it.
    text: String,
}
fn no_hidden(t: &str) -> R<()> {
    if t.contains(HIDDEN) {
        return Err("The text has [hidden] in it. That is what SuperDock shows in place of a secret, so writing it would destroy the real value. Change that part by hand".into());
    }
    Ok(())
}
fn create_file(c: &Ctx, i: NewFile) -> R<Done> {
    no_hidden(&i.text)?;
    let p = c.access.check(&i.path, Need::Make)?;
    let mut f = std::fs::File::create_new(&p).map_err(|e| match e.kind() {
        std::io::ErrorKind::AlreadyExists => Fail("That file already exists. Use write_file to change it".into()),
        _ => e.into(),
    })?;
    f.write_all(i.text.as_bytes())?;
    done(&p, "Made the file")
}

#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
struct WriteFile {
    /// The full path of the file.
    path: String,
    /// The whole new text, or the text to add.
    text: String,
    /// Add to the end and keep what is there.
    #[serde(default)]
    append: bool,
}
fn write_file(c: &Ctx, i: WriteFile) -> R<Done> {
    no_hidden(&i.text)?;
    if !Path::new(&i.path).exists() {
        return create_file(c, NewFile { path: i.path, text: i.text });
    }
    let p = c.access.check(&i.path, Need::Write)?;
    if !p.is_file() {
        return Err("That is a folder".into());
    }
    if i.append {
        std::fs::OpenOptions::new().append(true).open(&p)?.write_all(i.text.as_bytes())?;
        return done(&p, "Added to the file");
    }
    let old = p.metadata()?.len();
    let start: String = i.text.chars().take(600).collect();
    let now = c.ask(
        &format!("replace {}", p.file_name().unwrap_or_default().to_string_lossy()),
        &format!("{}\n{old} bytes now, {} bytes after. The new text starts with:\n\n{start}", p.display(), i.text.len()),
    )?;
    let p = now.check(&i.path, Need::Write)?;
    files::write_whole(&p, i.text.as_bytes())?;
    done(&p, "Replaced the text")
}
fn create_folder(c: &Ctx, i: OnePath) -> R<Done> {
    let p = c.access.check(&i.path, Need::Make)?;
    if p.exists() {
        return Err("That already exists".into());
    }
    std::fs::create_dir(&p)?;
    done(&p, "Made the folder")
}

#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
struct FromTo {
    /// The full path it has now.
    from: String,
    /// The full new path, with the name.
    to: String,
}
fn free(p: &Path) -> R<()> {
    if p.exists() {
        return Err(Fail(format!("{} already exists, and nothing is ever replaced this way", p.display())));
    }
    Ok(())
}
fn copy_file(c: &Ctx, i: FromTo) -> R<Done> {
    let (from, to) = (c.access.check(&i.from, Need::Read)?, c.access.check(&i.to, Need::Make)?);
    if !from.is_file() {
        return Err("Only files can be copied, one at a time".into());
    }
    // under another name it would no longer be known as a file with keys
    if access::secret(&from).is_some() {
        return Err("That file holds keys, so SuperDock does not copy it for a client".into());
    }
    free(&to)?;
    std::fs::copy(&from, &to)?;
    done(&to, "Copied the file")
}
fn move_file(c: &Ctx, i: FromTo) -> R<Done> {
    let (from, to) = (c.access.check(&i.from, Need::Write)?, c.access.check(&i.to, Need::Make)?);
    free(&to)?;
    if access::is_under(&to, &from) {
        return Err("A folder cannot be moved into itself".into());
    }
    files::move_file(&from, &to)?;
    done(&to, "Moved it")
}
#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
struct Rename {
    /// The full path it has now.
    path: String,
    /// Only the new name, not a path.
    name: String,
}
fn rename_file(c: &Ctx, i: Rename) -> R<Done> {
    files::check_name(&i.name)?;
    let from = c.access.check(&i.path, Need::Write)?;
    let to = from.with_file_name(&i.name);
    // only the letter case changes: then the new name is the same file, and nothing is replaced
    let same = i.name.to_lowercase() == from.file_name().unwrap_or_default().to_string_lossy().to_lowercase();
    if !same {
        free(&c.access.check(&text(&to), Need::Make)?)?;
    }
    std::fs::rename(&from, &to)?;
    done(&to, "Renamed it")
}
fn delete_file(c: &Ctx, i: OnePath) -> R<Done> {
    let p = c.access.check(&i.path, Need::Write)?;
    let what = if p.is_dir() {
        let n = std::fs::read_dir(&p)?.count();
        format!("A folder with {n} {} directly in it", if n == 1 { "item" } else { "items" })
    } else {
        format!("A file of {} bytes", p.metadata()?.len())
    };
    let now = c.ask(
        &format!("delete {}", p.file_name().unwrap_or_default().to_string_lossy()),
        &format!("{}\n{what}. It goes to the Recycle Bin.", p.display()),
    )?;
    let p = now.check(&i.path, Need::Write)?;
    drives::recycle(std::slice::from_ref(&p))?;
    done(&p, "Moved it to the Recycle Bin")
}

/* ---------- the desktop ---------- */

#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
struct Launch {
    /// The name of the app, as get_installed_apps gives it. For a folder, an editor such as code or Cursor.
    app: Option<String>,
    /// The full path of a project folder to open in the editor.
    folder: Option<String>,
}
#[derive(Serialize, JsonSchema)]
struct Launched {
    app: String,
    folder: Option<String>,
}
fn launch_app(c: &Ctx, i: Launch) -> R<Launched> {
    let want = i.app.unwrap_or_default().trim().to_lowercase();
    if let Some(f) = c.folder(&i.folder)? {
        // only editors are given a folder, never any other program
        let fits = |e: &&(&str, &str)| want.is_empty() || e.0 == want || e.1.to_lowercase().contains(&want);
        let found = EDITORS.iter().filter(fits).find_map(|e| Some((e.1, on_path(e.0)?)));
        let (name, exe) = found.ok_or("No such code editor was found on this PC. find_development_tools lists them")?;
        quiet(&exe.to_string_lossy()).arg(&f).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn()?;
        return Ok(Launched { app: name.into(), folder: Some(text(&f)) });
    }
    if want.is_empty() {
        return Err("Say which app to start".into());
    }
    let all = apps::list()?;
    let near: Vec<&apps::App> = all.iter().filter(|a| a.name.to_lowercase().contains(&want)).collect();
    let app = match (all.iter().find(|a| a.name.to_lowercase() == want), &near[..]) {
        (Some(a), _) => a,
        (None, [a]) => *a,
        (None, []) => return Err("No installed app has that name. get_installed_apps lists them".into()),
        (None, many) => {
            let names: Vec<&str> = many.iter().take(10).map(|a| a.name.as_str()).collect();
            return Err(Fail(format!("More than one app fits: {}. Give the full name", names.join(", "))));
        }
    };
    apps::start(&app.id)?;
    Ok(Launched { app: app.name.clone(), folder: None })
}

#[derive(Serialize, JsonSchema)]
struct Windows {
    windows: Vec<OneWindow>,
}
#[derive(Serialize, JsonSchema)]
struct OneWindow {
    id: i64,
    title: String,
    app: String,
    /// It is the one in use.
    front: bool,
    minimized: bool,
    x: i32,
    y: i32,
    width: i32,
    height: i32,
}
fn window_info(_: &Ctx, i: Maybe) -> R<Windows> {
    let front = wins::front();
    let one = |w: wins::Window| {
        let p = wins::place(w.id);
        OneWindow {
            id: w.id as i64,
            title: private::hide_values(&w.title),
            app: w.app,
            front: w.id == front,
            minimized: w.minimized,
            x: p.x,
            y: p.y,
            width: p.w,
            height: p.h,
        }
    };
    Ok(Windows {
        windows: wins::list().into_iter().filter(|w| has(&format!("{} {}", w.title, w.app), &i.query)).map(one).collect(),
    })
}
/// Only windows a person could see in the task list, so nothing hidden can be reached by its number.
fn window(id: i64) -> R<wins::Window> {
    wins::list()
        .into_iter()
        .find(|w| w.id as i64 == id)
        .ok_or_else(|| "That window is closed. get_window_info lists the open ones".into())
}

#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
struct Manage {
    /// The id from get_window_info.
    id: i64,
    /// front, minimize, maximize or place.
    action: Action,
    /// For place: the left edge, in percent of the screen.
    left: Option<f64>,
    /// For place: the top edge, in percent of the screen.
    top: Option<f64>,
    /// For place: in percent of the screen, at least 10.
    width: Option<f64>,
    /// For place: in percent of the screen, at least 10.
    height: Option<f64>,
}
#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
enum Action {
    Front,
    Minimize,
    Maximize,
    Place,
}
fn manage_window(c: &Ctx, i: Manage) -> R<Windows> {
    let id = window(i.id)?.id;
    match i.action {
        Action::Front => wins::bring(id)?,
        Action::Minimize => wins::minimize(id),
        Action::Maximize => wins::maximize(id),
        Action::Place => {
            let (l, t) = (i.left.unwrap_or(0.0) / 100.0, i.top.unwrap_or(0.0) / 100.0);
            let (w, h) = (i.width.map_or(1.0 - l, |v| v / 100.0), i.height.map_or(1.0 - t, |v| v / 100.0));
            wins::snap(id, [l, t, w, h])?;
        }
    }
    std::thread::sleep(Duration::from_millis(250)); // the window moves with an animation
    let mut all = window_info(c, Maybe { query: String::new() })?;
    all.windows.retain(|w| w.id == i.id);
    Ok(all)
}
#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
struct CloseApp {
    /// The id of the window, from get_window_info.
    id: i64,
}
#[derive(Serialize, JsonSchema)]
struct Closed {
    title: String,
    /// It is gone. When false, its app may be asking the person something, such as whether to save.
    closed: bool,
}
fn close_app(c: &Ctx, i: CloseApp) -> R<Closed> {
    let w = window(i.id)?;
    c.ask(&format!("close {}", w.app), &format!("{}\nIts app can still offer to save.", w.title))?;
    // the number may belong to another window by now
    let now = window(i.id)?;
    if now.pid != w.pid {
        return Err("That window is closed already".into());
    }
    wins::close(now.id)?;
    let end = Instant::now() + Duration::from_secs(3);
    while wins::exists(now.id) && Instant::now() < end {
        std::thread::sleep(Duration::from_millis(100));
    }
    Ok(Closed { title: private::hide_values(&w.title), closed: !wins::exists(now.id) })
}

#[derive(Serialize, JsonSchema)]
struct Clip {
    /// text, files, picture or empty.
    kind: String,
    text: Option<String>,
    files: Option<Vec<String>>,
    note: Option<String>,
}
fn get_clipboard(c: &Ctx, _: Nothing) -> R<Clip> {
    let clip = |kind: &str| Clip { kind: kind.into(), text: None, files: None, note: None };
    Ok(match clipboard::read()? {
        Some(clipboard::Clip::Text(t)) if private::is_private(&t) => {
            Clip { note: some("There is a text that looks like a key or a card number, so it is not shown"), ..clip("text") }
        }
        Some(clipboard::Clip::Text(t)) => {
            let cut = t.chars().count() > PART;
            let t: String = t.chars().take(PART).collect();
            Clip { text: Some(private::hide_values(&t)), note: cut.then(|| "The text is longer".into()), ..clip("text") }
        }
        Some(clipboard::Clip::Files(f)) => {
            let ok: Vec<String> = f.iter().filter_map(|p| c.access.check(&text(p), Need::Read).ok()).map(|p| text(&p)).collect();
            let left = f.len() - ok.len();
            Clip {
                files: Some(ok),
                note: (left > 0).then(|| format!("{left} more are outside the folders of this client")),
                ..clip("files")
            }
        }
        Some(clipboard::Clip::Picture(_)) => {
            Clip { note: some("There is a picture on the clipboard. Pictures are not given to clients"), ..clip("picture") }
        }
        None => Clip { note: some("There is nothing on the clipboard that can be shown"), ..clip("empty") },
    })
}
#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
struct SetClip {
    text: String,
}
#[derive(Serialize, JsonSchema)]
struct Copied {
    characters: usize,
}
fn set_clipboard(_: &Ctx, i: SetClip) -> R<Copied> {
    if i.text.is_empty() || i.text.len() > 1 << 20 {
        return Err("Give a text of up to one million characters".into());
    }
    clipboard::write_text(&i.text, false)?;
    Ok(Copied { characters: i.text.chars().count() })
}

/* ---------- SuperDock itself ---------- */

/// One of SuperDock's own tools, as the page lists them.
#[derive(Serialize, Deserialize, JsonSchema, Clone)]
pub struct Own {
    /// For launch_tool.
    id: String,
    name: String,
    group: String,
    about: String,
}
static OWN: Mutex<Vec<Own>> = Mutex::new(Vec::new());
pub fn catalog(list: Vec<Own>) {
    *locked(&OWN) = list;
}
fn own(q: &str) -> Vec<Own> {
    locked(&OWN).iter().filter(|o| has(&format!("{} {} {}", o.name, o.group, o.about), q)).cloned().collect()
}
#[derive(Serialize, JsonSchema)]
struct OwnTools {
    tools: Vec<Own>,
    /// Packages the person added to SuperDock.
    packages: Option<Vec<String>>,
}
fn search_tools(_: &Ctx, i: Query) -> R<OwnTools> {
    Ok(OwnTools { tools: own(&i.query), packages: None })
}
fn installed_tools(_: &Ctx, _: Nothing) -> R<OwnTools> {
    let all = packages::list(&host().store)?.into_iter().map(|p| format!("{} {}", p.manifest.name, p.manifest.version)).collect();
    Ok(OwnTools { tools: own(""), packages: Some(all) })
}
#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
struct OneId {
    /// The id from search_tools.
    id: String,
}
#[derive(Serialize, JsonSchema)]
struct Opened {
    name: String,
}
fn launch_tool(_: &Ctx, i: OneId) -> R<Opened> {
    let o = own("").into_iter().find(|o| o.id == i.id).ok_or("SuperDock has no tool with that id. search_tools lists them")?;
    host().tell(json!({"t": "mcp_open", "id": o.id}));
    Ok(Opened { name: o.name })
}

#[derive(Serialize, JsonSchema)]
struct Status {
    version: String,
    /// What this client may do: read, search, files, desktop, advanced.
    permissions: Vec<String>,
    folders: Vec<Allowed>,
    /// off, paused, scanning, updating, reading or ready.
    index: String,
    indexed_files: u64,
    /// Files whose text is still to be read.
    waiting: u64,
    note: Option<String>,
}
#[derive(Serialize, JsonSchema)]
struct Allowed {
    path: String,
    can_change: bool,
}
fn app_status(c: &Ctx, _: Nothing) -> R<Status> {
    let s = keeper::status();
    Ok(Status {
        version: env!("CARGO_PKG_VERSION").into(),
        permissions: c.client.can.iter().filter_map(|k| Some(serde_json::to_value(k).ok()?.as_str()?.to_string())).collect(),
        folders: c
            .access
            .places()
            .iter()
            .map(|p| Allowed { path: text(&p.path), can_change: p.write && !access::is_system(&p.path) })
            .collect(),
        index: s["doing"].as_str().unwrap_or("off").into(),
        indexed_files: s["files"].as_u64().unwrap_or(0),
        waiting: s["waiting"].as_u64().unwrap_or(0),
        note: unfinished(c),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_tool_says_what_it_takes_and_gives() {
        let mut seen = std::collections::HashSet::new();
        for t in TOOLS.iter() {
            assert!(seen.insert(t.short().to_string()) && find(&t.tool.name).is_some() && find(t.short()).is_some());
            let (i, o) = (&t.tool.input_schema, t.tool.output_schema.as_ref().unwrap());
            for s in [i, o] {
                assert!(s["type"] == "object" && s["properties"].is_object(), "{}", t.tool.name);
                let s = serde_json::to_string(&**s).unwrap();
                assert!(!s.contains("$ref") && !s.contains("null") && !s.contains("\"format\""), "{}: {s}", t.tool.name);
            }
            assert!(t.tool.description.as_ref().is_some_and(|d| d.len() > 20));
        }
        assert_eq!(seen.len(), 34);
        for must in "search_everything search_files search_code search_projects get_file_metadata list_directory get_drives get_system_info get_running_apps get_installed_apps read_file create_file write_file create_folder copy_file move_file rename_file delete_file discover_repositories inspect_project get_project_structure get_dependencies get_git_status find_development_tools launch_app close_app get_window_info manage_window get_clipboard set_clipboard search_tools launch_tool get_installed_tools get_app_status".split(' ') {
            assert!(seen.contains(must), "{must}");
        }
    }

    #[test]
    fn a_property_named_like_a_schema_word_stays() {
        let mut v = json!({"title": "X", "properties": {"title": {"type": ["string", "null"], "format": "x"}, "n": {"anyOf": [{"type": "object", "properties": {}}, {"type": "null"}]}}});
        plain(&mut v, false);
        assert_eq!(v, json!({"properties": {"title": {"type": "string"}, "n": {"type": "object", "properties": {}}}}));
    }

    #[test]
    fn days_go_there_and_back() {
        for (t, ms) in [("1970-01-01", 0), ("2000-02-29", 951_782_400_000), ("2026-12-21", 1_797_811_200_000)] {
            assert_eq!(start_of(t).unwrap(), ms, "{t}");
            assert!(day(ms + 1).is_some_and(|d| d.starts_with(t)), "{t}");
        }
        assert!(start_of("21.12.2026").is_err() && start_of("2026-13-01").is_err() && day(0).is_none());
    }

    #[test]
    fn git_output_is_understood() {
        let mut g = Git {
            root: String::new(),
            branch: None,
            follows: None,
            ahead: 0,
            behind: 0,
            clean: true,
            changes: vec![],
            more: false,
            commits: vec![],
        };
        git_lines("# branch.oid x\n# branch.head main\n# branch.upstream origin/main\n# branch.ab +2 -1\n1 .M N... 1 1 1 a b src/my file.rs\n2 R. N... 1 1 1 a b R100 new.rs\told.rs\n? extra.txt\n", &mut g);
        assert_eq!((g.branch.as_deref(), g.ahead, g.behind, g.clean), (Some("main"), 2, 1, false));
        let c: Vec<_> = g.changes.iter().map(|c| (c.path.as_str(), c.state.as_str(), c.staged)).collect();
        assert_eq!(c, [("src/my file.rs", "changed", false), ("new.rs", "changed", true), ("extra.txt", "new", false)]);
    }

    #[test]
    fn a_program_that_hangs_is_ended() {
        let start = Instant::now();
        assert!(output(quiet("ping").args(["-n", "20", "127.0.0.1"]), Duration::from_millis(300)).is_none());
        assert!(start.elapsed() < Duration::from_secs(3));
        assert!(output(quiet("cmd").args(["/c", "echo hi"]), Duration::from_secs(5)).is_some_and(|o| o.0 && o.1.trim() == "hi"));
        assert!(on_path("cmd").is_some() && on_path("no-such-program").is_none());
    }

    #[test]
    fn what_stands_for_a_secret_is_never_written() {
        assert!(no_hidden("KEY=[hidden]").is_err() && no_hidden("KEY=1").is_ok());
    }
}

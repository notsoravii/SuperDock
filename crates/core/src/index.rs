//! The list of files outside programs can search: names, sizes, dates and words. It is a copy of what is on the disk, in a file
//! of its own, so it can be thrown away and made again. Nothing here decides what a program may see, `access` does.

use crate::access::{self, is_under, Access};
use crate::Result;
use rusqlite::{params, params_from_iter, types::Value as Sql, Connection, OptionalExtension};
use serde::Serialize;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

const VERSION: i64 = 1;
const TABLES: &str = "
CREATE TABLE file(id INTEGER PRIMARY KEY, path TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL COLLATE NOCASE, ext TEXT NOT NULL,
  dir INTEGER NOT NULL, size INTEGER NOT NULL, at INTEGER NOT NULL, run INTEGER NOT NULL, words INTEGER NOT NULL, hash INTEGER);
CREATE INDEX file_name ON file(name);
CREATE INDEX file_ext ON file(ext);
CREATE INDEX file_todo ON file(at) WHERE words=0;
CREATE VIRTUAL TABLE names USING fts5(name, content='', contentless_delete=1, tokenize='trigram');
CREATE VIRTUAL TABLE words USING fts5(body, content='', contentless_delete=1, detail=none, tokenize=\"unicode61 remove_diacritics 2 tokenchars '_'\");";

/// Folders that hold what a tool made or downloaded. They are listed by name only, never opened.
pub const SKIP: &[&str] = &[
    "node_modules",
    "bower_components",
    "target",
    "dist",
    ".git",
    ".svn",
    ".hg",
    ".next",
    ".nuxt",
    ".cache",
    ".venv",
    "venv",
    "__pycache__",
    ".gradle",
    ".vs",
    ".idea",
    ".terraform",
    ".pnpm-store",
    ".cargo",
    ".rustup",
    ".nuget",
    ".npm",
];
/// The largest text file whose words are kept.
const WORDS: u64 = 2 << 20;

// what `words` says about a file
const TODO: i64 = 0;
const READ: i64 = 1;
const NONE: i64 = 2;

pub struct Rules {
    pub access: Access,
    /// Names, or whole paths, the person wants left out.
    pub skip: Vec<String>,
}
impl Rules {
    pub fn skipped(&self, p: &Path) -> bool {
        let name = p.file_name().unwrap_or_default().to_string_lossy().to_lowercase();
        !self.access.covers(p, false)
            || self.skip.iter().any(|s| if s.contains('\\') { is_under(p, Path::new(s)) } else { s.to_lowercase() == name })
    }
    /// Whether what is inside a folder is left out.
    pub fn closed(p: &Path) -> bool {
        let name = p.file_name().unwrap_or_default().to_string_lossy().to_lowercase();
        SKIP.contains(&name.as_str()) || access::secret(p) == Some(access::Secret::Closed)
    }
    /// Whether a file belongs in the list, judged by every folder between it and the allowed one.
    fn wants(&self, p: &Path) -> bool {
        let top = self.access.places().iter().filter(|a| is_under(p, &a.path)).map(|a| a.path.components().count()).min();
        let Some(top) = top else { return false };
        let between = p.components().count().saturating_sub(top + 1);
        !self.skipped(p) && p.ancestors().skip(1).take(between).all(|d| !self.skipped(d) && !Self::closed(d))
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Hit {
    pub path: PathBuf,
    pub name: String,
    pub folder: bool,
    pub size: u64,
    /// Milliseconds since 1970.
    pub changed: i64,
}
#[derive(Clone, Debug)]
pub struct Found {
    pub path: PathBuf,
    /// Line numbers from 1, with their text.
    pub lines: Vec<(usize, String)>,
    /// Other files with exactly the same words.
    pub copies: Vec<PathBuf>,
}

#[derive(Default, Clone, Debug)]
pub struct Filter {
    pub folder: Option<PathBuf>,
    /// Without the dot.
    pub ext: Vec<String>,
    pub folders_only: bool,
    pub files_only: bool,
    pub min_size: Option<u64>,
    pub max_size: Option<u64>,
    pub after: Option<i64>,
    pub before: Option<i64>,
}

/// How to look for lines.
#[derive(Default, Clone, Copy, Debug)]
pub struct Look {
    /// The text as it is typed, as code search does. Otherwise a file needs every word, and lines with any of them are shown.
    pub exact: bool,
    pub case: bool,
    pub files: usize,
    pub lines: usize,
}

#[derive(Serialize, Default, Debug, Clone)]
pub struct Status {
    pub files: u64,
    pub folders: u64,
    /// Files whose words can be searched.
    pub read: u64,
    /// Files whose words are still to be read.
    pub waiting: u64,
    pub bytes: u64,
}

/// One connection writes and one reads, so a search never waits for the indexer.
pub struct Index {
    write: Mutex<Connection>,
    read: Mutex<Connection>,
    path: PathBuf,
}

/// Everything below a folder, as a range the path index can use. `]` is the character after `\`.
const BELOW: &str = "(f.path = ? OR f.path >= ? AND f.path < ?)";
fn below(p: &Path) -> [Sql; 3] {
    let p = p.to_string_lossy();
    let p = p.trim_end_matches('\\');
    [p.to_string().into(), format!("{p}\\").into(), format!("{p}]").into()]
}
pub fn changed(m: &std::fs::Metadata) -> i64 {
    m.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as i64)
}
fn quoted(t: &str) -> String {
    format!("\"{}\"", t.replace('"', "\"\""))
}
/// The words of a text, cut the way the word list cuts them.
fn tokens(t: &str) -> Vec<&str> {
    t.split(|c: char| !c.is_alphanumeric() && c != '_').filter(|t| !t.is_empty()).collect()
}
fn like(t: &str) -> String {
    t.replace('\\', "\\\\").replace('%', "\\%").replace('_', "\\_")
}
fn hit(r: &rusqlite::Row) -> rusqlite::Result<Hit> {
    Ok(Hit {
        path: r.get::<_, String>(0)?.into(),
        name: r.get(1)?,
        folder: r.get(2)?,
        size: r.get::<_, i64>(3)? as u64,
        changed: r.get(4)?,
    })
}

impl Index {
    /// Opens the list. One that is damaged or from another version is made again.
    pub fn open(path: &Path) -> Result<Index> {
        let one = || -> rusqlite::Result<Connection> {
            let c = Connection::open(path)?;
            c.busy_timeout(std::time::Duration::from_secs(10))?;
            c.execute_batch(
                "PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA cache_size=-4096; PRAGMA temp_store=MEMORY; PRAGMA journal_size_limit=8388608;",
            )?;
            Ok(c)
        };
        let open = || -> rusqlite::Result<(Connection, Connection)> {
            let w = one()?;
            let v: i64 = w.query_row("PRAGMA user_version", [], |r| r.get(0))?;
            if v == 0 {
                w.execute_batch(&format!("BEGIN; {TABLES} PRAGMA user_version={VERSION}; COMMIT;"))?;
            } else if v != VERSION {
                return Err(rusqlite::Error::InvalidQuery);
            }
            w.query_row("SELECT count(*) FROM (SELECT 1 FROM file LIMIT 1)", [], |_| Ok(()))?;
            Ok((w, one()?))
        };
        let (w, r) = open().or_else(|e| {
            tracing::warn!(error = %e, "the file index is made again");
            for end in ["", "-wal", "-shm"] {
                let mut p = path.as_os_str().to_owned();
                p.push(end);
                let _ = std::fs::remove_file(p);
            }
            open()
        })?;
        Ok(Index { write: Mutex::new(w), read: Mutex::new(r), path: path.into() })
    }
    fn writer(&self) -> MutexGuard<'_, Connection> {
        self.write.lock().unwrap_or_else(|e| e.into_inner())
    }
    fn reader(&self) -> MutexGuard<'_, Connection> {
        self.read.lock().unwrap_or_else(|e| e.into_inner())
    }

    /* ---------- keeping it up to date ---------- */

    /// Puts one file or folder in the list. True when it is new or changed.
    fn put(tx: &Connection, p: &Path, m: &std::fs::Metadata, run: i64) -> rusqlite::Result<bool> {
        let path = p.to_string_lossy();
        let (dir, size, at) = (m.is_dir(), if m.is_dir() { 0 } else { m.len() as i64 }, changed(m));
        let old = tx
            .prepare_cached("SELECT id, dir, size, at FROM file WHERE path=?1")?
            .query_row([&path], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, bool>(1)?, r.get::<_, i64>(2)?, r.get::<_, i64>(3)?)))
            .optional()?;
        if let Some((id, d, s, a)) = old {
            if (d, s) == (dir, size) && (a == at || dir) {
                tx.prepare_cached("UPDATE file SET run=?2, at=?3 WHERE id=?1")?.execute(params![id, run, at])?;
                return Ok(false);
            }
            Self::take(tx, id)?;
        }
        let name = p.file_name().map_or_else(|| path.to_string(), |n| n.to_string_lossy().into_owned());
        let ext = if dir { String::new() } else { p.extension().unwrap_or_default().to_string_lossy().to_lowercase() };
        tx.prepare_cached("INSERT INTO file(path,name,ext,dir,size,at,run,words) VALUES(?1,?2,?3,?4,?5,?6,?7,?8)")?
            .execute(params![path, name, ext, dir, size, at, run, if dir { NONE } else { TODO }])?;
        tx.prepare_cached("INSERT INTO names(rowid,name) VALUES(?1,?2)")?.execute(params![tx.last_insert_rowid(), name])?;
        Ok(true)
    }
    fn take(tx: &Connection, id: i64) -> rusqlite::Result<()> {
        for q in ["DELETE FROM names WHERE rowid=?1", "DELETE FROM words WHERE rowid=?1", "DELETE FROM file WHERE id=?1"] {
            tx.prepare_cached(q)?.execute([id])?;
        }
        Ok(())
    }
    fn take_all(&self, which: &str, with: &[Sql]) -> Result<()> {
        loop {
            // a part at a time, so nothing else waits long
            let mut db = self.writer();
            let tx = db.transaction()?;
            let ids: Vec<i64> = tx
                .prepare(&format!("SELECT f.id FROM file f WHERE {which} LIMIT 2000"))?
                .query_map(params_from_iter(with), |r| r.get(0))?
                .collect::<rusqlite::Result<_>>()?;
            for id in &ids {
                Self::take(&tx, *id)?;
            }
            tx.commit()?;
            if ids.is_empty() {
                return Ok(());
            }
        }
    }

    /// Compares a folder with the list. Only new and changed files are read again later. Links are not followed.
    /// Answers false when `go` stopped it. What is gone from the disk is dropped only after a whole pass.
    pub fn scan(&self, root: &Path, rules: &Rules, go: &dyn Fn() -> bool) -> Result<bool> {
        let run: i64 = self.writer().query_row("SELECT coalesce(max(run),0)+1 FROM file", [], |r| r.get(0))?;
        let mut todo = vec![root.to_path_buf()];
        let mut found = Vec::new();
        let mut unread = Vec::new();
        while let Some(d) = todo.pop() {
            if !go() {
                return Ok(false);
            }
            match std::fs::read_dir(&d) {
                Ok(list) => {
                    for e in list.flatten() {
                        let (Ok(t), Ok(m)) = (e.file_type(), e.metadata()) else { continue };
                        let p = e.path();
                        if t.is_symlink() || rules.skipped(&p) {
                            continue;
                        }
                        if t.is_dir() && !Rules::closed(&p) {
                            todo.push(p.clone());
                        }
                        found.push((p, m));
                    }
                }
                Err(e) if e.kind() == std::io::ErrorKind::NotFound && d != root => {}
                // a drive that was taken out or a folder that is locked says nothing about the files in it
                Err(_) => unread.push(d),
            }
            if found.len() >= 500 || todo.is_empty() {
                let mut db = self.writer();
                let tx = db.transaction()?;
                for (p, m) in found.drain(..) {
                    Self::put(&tx, &p, &m, run)?;
                }
                tx.commit()?;
            }
        }
        let mut which = format!("f.run<{run} AND {BELOW} AND f.path <> ?");
        let mut with = below(root).to_vec();
        with.push(root.to_string_lossy().into_owned().into());
        for d in &unread {
            which += &format!(" AND NOT {BELOW}");
            with.extend(below(d));
        }
        self.take_all(&which, &with)?;
        Ok(true)
    }

    /// Something happened at this path. Looks at it again, and at everything in it when it is a new folder.
    pub fn touch(&self, p: &Path, rules: &Rules, go: &dyn Fn() -> bool) -> Result<()> {
        let there = std::fs::symlink_metadata(p).ok().filter(|m| !m.is_symlink() && rules.wants(p));
        let Some(m) = there else { return self.take_all(BELOW, &below(p)) };
        let new = {
            let mut db = self.writer();
            let tx = db.transaction()?;
            let new = Self::put(&tx, p, &m, 0)?;
            tx.commit()?;
            new
        };
        if new && m.is_dir() && !Rules::closed(p) {
            self.scan(p, rules, go)?;
        }
        Ok(())
    }

    /// Drops everything the rules no longer allow, for when the person takes a folder away.
    pub fn tidy(&self, rules: &Rules) -> Result<()> {
        let mut which = String::from("1");
        let mut with = Vec::new();
        for a in rules.access.places() {
            which += &format!(" AND NOT {BELOW}");
            with.extend(below(&a.path));
        }
        self.take_all(&which, &with)?;
        for s in &rules.skip {
            let out: Vec<PathBuf> = if s.contains('\\') {
                vec![s.into()]
            } else {
                let db = self.reader();
                let mut q = db.prepare("SELECT path FROM file WHERE name=?1")?;
                let v = q.query_map([s], |r| Ok(r.get::<_, String>(0)?.into()))?.collect::<rusqlite::Result<_>>()?;
                v
            };
            for p in out {
                self.take_all(BELOW, &below(&p))?;
            }
        }
        Ok(())
    }

    /// Reads the words of the newest files that still wait. Answers how many it looked at.
    pub fn read_some(&self, rules: &Rules, max: usize, go: &dyn Fn() -> bool) -> Result<usize> {
        let list: Vec<(i64, String)> = {
            let db = self.reader();
            let mut q = db.prepare_cached("SELECT id, path FROM file WHERE words=0 ORDER BY at DESC LIMIT ?1")?;
            let v = q.query_map([max as i64], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
            v
        };
        let mut n = 0;
        for (id, path) in list {
            if !go() {
                break;
            }
            let p = Path::new(&path);
            let text = if rules.access.covers(p, false) { access::text(p, WORDS).unwrap_or(None) } else { None };
            let mut db = self.writer();
            let tx = db.transaction()?;
            if let Some(t) = text.filter(|t| !t.trim().is_empty()) {
                use sha2::Digest;
                let sum = sha2::Sha256::digest(t.as_bytes());
                let hash = sum.iter().take(8).fold(0i64, |h, b| h << 8 | *b as i64);
                tx.prepare_cached("INSERT OR REPLACE INTO words(rowid,body) SELECT id,?2 FROM file WHERE id=?1")?
                    .execute(params![id, t])?;
                tx.prepare_cached("UPDATE file SET words=?2, hash=?3 WHERE id=?1")?.execute(params![id, READ, hash])?;
            } else {
                tx.prepare_cached("UPDATE file SET words=?2 WHERE id=?1")?.execute(params![id, NONE])?;
            }
            tx.commit()?;
            n += 1;
        }
        Ok(n)
    }

    /// Joins the parts of the word lists, once a large piece of work is done.
    pub fn settle(&self) -> Result<()> {
        Ok(self.writer().execute_batch(
            "INSERT INTO names(names, rank) VALUES('merge', 500); INSERT INTO words(words, rank) VALUES('merge', 500); PRAGMA wal_checkpoint(TRUNCATE);",
        )?)
    }
    pub fn clear(&self) -> Result<()> {
        self.take_all("1", &[])?;
        Ok(self.writer().execute_batch("VACUUM; PRAGMA wal_checkpoint(TRUNCATE);")?)
    }

    pub fn status(&self) -> Result<Status> {
        let bytes = std::fs::metadata(&self.path).map_or(0, |m| m.len());
        Ok(self.reader().query_row(
            "SELECT count(*), coalesce(sum(dir),0), coalesce(sum(words=1),0), coalesce(sum(words=0),0) FROM file",
            [],
            |r| {
                let n = |k| r.get::<_, i64>(k).map(|n| n as u64);
                Ok(Status { files: n(0)? - n(1)?, folders: n(1)?, read: n(2)?, waiting: n(3)?, bytes })
            },
        )?)
    }

    /* ---------- searching ---------- */

    /// Limits a search to what this client may see, and to what it asked for.
    fn limits(a: &Access, f: &Filter) -> (String, Vec<Sql>) {
        let mut with = Vec::new();
        let mut places = Vec::new();
        for p in a.places() {
            with.extend(below(&p.path));
            places.push(BELOW);
        }
        let mut q = if places.is_empty() { "0".into() } else { format!("({})", places.join(" OR ")) };
        if let Some(d) = &f.folder {
            q += &format!(" AND {BELOW}");
            with.extend(below(d));
        }
        if !f.ext.is_empty() {
            q += &format!(" AND f.ext IN ({})", vec!["?"; f.ext.len()].join(","));
            with.extend(f.ext.iter().map(|e| Sql::from(e.trim_start_matches('.').to_lowercase())));
        }
        if f.folders_only {
            q += " AND f.dir=1";
        }
        if f.files_only {
            q += " AND f.dir=0";
        }
        let size = |v: Option<u64>| v.map(|v| v.min(i64::MAX as u64) as i64);
        for (part, v) in
            [("f.size>=?", size(f.min_size)), ("f.size<=?", size(f.max_size)), ("f.at>=?", f.after), ("f.at<=?", f.before)]
        {
            if let Some(v) = v {
                q += &format!(" AND {part}");
                with.push(v.into());
            }
        }
        (q, with)
    }

    /// The list can be a moment behind the rules, so every answer is checked against them again.
    fn hits(&self, a: &Access, sql: &str, with: Vec<Sql>) -> Result<Vec<Hit>> {
        let db = self.reader();
        let mut s = db.prepare(&format!("SELECT f.path,f.name,f.dir,f.size,f.at FROM file f WHERE {sql}"))?;
        let all: Vec<Hit> = s.query_map(params_from_iter(with), hit)?.collect::<rusqlite::Result<_>>()?;
        Ok(all.into_iter().filter(|h| a.covers(&h.path, false)).collect())
    }

    /// Files and folders whose name has every word in it. An empty text finds everything the filter lets through, newest first.
    pub fn names(&self, a: &Access, text: &str, f: &Filter, limit: usize, skip: usize) -> Result<Vec<Hit>> {
        let (mut q, mut with) = Self::limits(a, f);
        let (long, short): (Vec<&str>, Vec<&str>) = text.split_whitespace().partition(|w| w.chars().count() >= 3);
        if !long.is_empty() {
            q += " AND f.id IN (SELECT rowid FROM names WHERE names MATCH ?)";
            with.push(long.iter().map(|w| quoted(w)).collect::<Vec<_>>().join(" AND ").into());
        }
        for w in short {
            q += " AND f.name LIKE ? ESCAPE '\\'";
            with.push(format!("%{}%", like(w)).into());
        }
        let t = text.trim();
        if t.is_empty() {
            q += " ORDER BY f.at DESC";
        } else {
            q += " ORDER BY CASE WHEN f.name = ? THEN 0 WHEN f.name LIKE ? ESCAPE '\\' THEN 1 WHEN f.name LIKE ? ESCAPE '\\' THEN 2 ELSE 3 END, length(f.name), f.at DESC";
            with.extend([Sql::from(t.to_string()), format!("{}.%", like(t)).into(), format!("{}%", like(t)).into()]);
        }
        with.extend([Sql::from(limit as i64), Sql::from(skip as i64)]);
        self.hits(a, &format!("{q} LIMIT ? OFFSET ?"), with)
    }

    /// Entries with exactly one of these names or endings, for finding projects.
    pub fn named(&self, a: &Access, names: &[&str], ext: &[&str], folder: Option<&Path>) -> Result<Vec<Hit>> {
        let (q, mut with) = Self::limits(a, &Filter { folder: folder.map(Into::into), ..Default::default() });
        with.extend(names.iter().chain(ext).map(|n| Sql::from(n.to_string())));
        let marks = |n: usize| vec!["?"; n].join(",");
        let (n, e) = (marks(names.len()), marks(ext.len()));
        self.hits(a, &format!("{q} AND (f.name IN ({n}) OR f.ext IN ({e})) ORDER BY f.at DESC LIMIT 5000"), with)
    }

    /// Lines with this text. The files themselves are read, so what is shown is what is there now.
    /// Also answers whether there was more to look at.
    // shortcut: a word is found from its start, so `User` does not find `getUser`. Index parts of words when that is asked for
    pub fn lines(&self, a: &Access, text: &str, look: Look, f: &Filter, go: &dyn Fn() -> bool) -> Result<(Vec<Found>, bool)> {
        const MOST: usize = 3000;
        let parts = tokens(text);
        if parts.is_empty() {
            return Err("Type at least one word or name to look for".into());
        }
        let (mut q, mut with) = Self::limits(a, f);
        // the last word may go on, and so may every word of a plain search
        let find = |(n, w): (usize, &&str)| quoted(w) + if n + 1 == parts.len() || !look.exact { "*" } else { "" };
        q += &format!(" AND f.id IN (SELECT rowid FROM words WHERE words MATCH ?) ORDER BY f.at DESC LIMIT {MOST}");
        with.push(parts.iter().enumerate().map(find).collect::<Vec<_>>().join(" AND ").into());
        let list: Vec<(String, i64)> = {
            let db = self.reader();
            let mut s = db.prepare(&format!("SELECT f.path, coalesce(f.hash,0) FROM file f WHERE {q}"))?;
            let v = s.query_map(params_from_iter(with), |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
            v
        };
        let fold = |s: &str| if look.case { s.to_string() } else { s.to_lowercase() };
        let want: Vec<String> = if look.exact { vec![fold(text.trim())] } else { parts.iter().map(|w| fold(w)).collect() };
        let (mut out, mut seen): (Vec<Found>, Vec<i64>) = Default::default();
        let mut more = list.len() == MOST;
        let start = std::time::Instant::now();
        for (path, hash) in list {
            let path = PathBuf::from(path);
            if !a.covers(&path, false) {
                continue;
            }
            if let Some(k) = seen.iter().position(|h| *h == hash && hash != 0) {
                if out[k].copies.len() < 20 {
                    out[k].copies.push(path);
                }
                continue;
            }
            if out.len() >= look.files || start.elapsed().as_secs() >= 10 || !go() {
                more = true;
                break;
            }
            let Ok(Some(t)) = access::text(&path, WORDS) else { continue };
            let has = |l: &str| {
                let l = fold(l);
                want.iter().any(|w| l.contains(w.as_str()))
            };
            let hits = t.lines().enumerate().filter(|(_, l)| has(l)).take(look.lines);
            let lines: Vec<_> = hits.map(|(n, l)| (n + 1, around(l, &fold(l), &want))).collect();
            if !lines.is_empty() {
                out.push(Found { path, lines, copies: Vec::new() });
                seen.push(hash);
            }
        }
        Ok((out, more))
    }
}

/// A long line is cut to the part around the first match.
fn around(l: &str, folded: &str, want: &[String]) -> String {
    const LONG: usize = 300;
    let c: Vec<char> = l.trim_end().chars().collect();
    if c.len() <= LONG {
        return c.into_iter().collect();
    }
    let at = want.iter().filter_map(|w| folded.find(w.as_str())).min().map_or(0, |b| folded[..b].chars().count());
    let from = at.saturating_sub(LONG / 3).min(c.len() - LONG);
    let cut: String = c[from..from + LONG].iter().collect();
    format!("{}{cut}...", if from > 0 { "..." } else { "" })
}

/// The folders of a list of files, each once.
pub fn parents(hits: &[Hit]) -> Vec<PathBuf> {
    let mut seen = HashSet::new();
    hits.iter().filter_map(|h| h.path.parent()).filter(|p| seen.insert(p.to_path_buf())).map(Into::into).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::access::Place;
    use std::fs;

    /// The test folder is in AppData, so the allowed folder is one that names it.
    fn set(files: &[(&str, &str)]) -> (tempfile::TempDir, PathBuf, Index, Rules) {
        let d = tempfile::tempdir().unwrap();
        let root = access::real(d.path()).unwrap().join("work");
        for (n, t) in files {
            fs::create_dir_all(root.join(n).parent().unwrap()).unwrap();
            fs::write(root.join(n), t).unwrap();
        }
        let i = Index::open(&root.with_file_name("i.db")).unwrap();
        let r = Rules { access: Access::new(&[Place { path: root.clone(), write: false }], &[]), skip: vec![] };
        (d, root, i, r)
    }
    fn all(i: &Index, root: &Path, r: &Rules) {
        assert!(i.scan(root, r, &|| true).unwrap());
        while i.read_some(r, 100, &|| true).unwrap() > 0 {}
    }
    fn names(i: &Index, r: &Rules, t: &str) -> Vec<String> {
        i.names(&r.access, t, &Filter::default(), 50, 0).unwrap().into_iter().map(|h| h.name).collect()
    }
    const CODE: Look = Look { exact: true, case: false, files: 50, lines: 5 };
    fn code(i: &Index, r: &Rules, t: &str) -> Vec<Found> {
        i.lines(&r.access, t, CODE, &Filter::default(), &|| true).unwrap().0
    }

    #[test]
    fn finds_names_and_words_and_leaves_out_what_tools_made() {
        let (_d, root, i, r) = set(&[
            ("app/main.rs", "fn main() {}\nfn load_user(id: u32) {}\n"),
            ("app/maintain.md", "How to maintain it"),
            ("app/node_modules/x/main.js", "load_user"),
            ("app/.git/HEAD", "ref"),
            (".env", "API_TOKEN=verysecretvalue"),
            ("key.pem", "load_user"),
        ]);
        all(&i, &root, &r);
        assert_eq!(names(&i, &r, "main"), ["main.rs", "maintain.md"]);
        assert_eq!(names(&i, &r, "in rs"), ["main.rs"], "short words count too");
        assert!(names(&i, &r, "head").is_empty() && names(&i, &r, "%").is_empty());
        let f = code(&i, &r, "fn load_us");
        assert_eq!((f.len(), f[0].lines[0].0), (1, 2));
        assert_eq!(code(&i, &r, "API_TOKEN")[0].lines[0].1, "API_TOKEN=[hidden]");
        assert!(code(&i, &r, "verysecretvalue").is_empty());
        assert!(i.lines(&r.access, "=>", CODE, &Filter::default(), &|| true).is_err());
        let only = Filter { ext: vec!["md".into()], ..Default::default() };
        assert_eq!(i.names(&r.access, "main", &only, 9, 0).unwrap().len(), 1);
        assert!(i.names(&Access::default(), "main", &Filter::default(), 9, 0).unwrap().is_empty(), "no folders, no answers");
        assert_eq!(parents(&i.named(&r.access, &[".git"], &["md"], None).unwrap()), [root.join("app")]);
    }

    #[test]
    fn only_changes_are_read_again_and_it_goes_on_after_a_restart() {
        let (_d, root, i, r) = set(&[("a.txt", "alpha"), ("b.txt", "beta"), ("c/d.txt", "delta")]);
        i.scan(&root, &r, &|| true).unwrap();
        assert_eq!(i.read_some(&r, 1, &|| true).unwrap(), 1);
        drop(i);
        let i = Index::open(&root.with_file_name("i.db")).unwrap();
        assert_eq!(i.status().unwrap().waiting, 2, "the rest still waits");
        all(&i, &root, &r);
        i.scan(&root, &r, &|| true).unwrap();
        assert_eq!(i.status().unwrap().waiting, 0, "nothing changed, nothing to read");
        fs::write(root.join("a.txt"), "alphabet soup").unwrap();
        fs::remove_dir_all(root.join("c")).unwrap();
        i.scan(&root, &r, &|| true).unwrap();
        let s = i.status().unwrap();
        assert_eq!((s.waiting, s.files), (1, 2));
        all(&i, &root, &r);
        assert_eq!((code(&i, &r, "soup").len(), code(&i, &r, "delta").len()), (1, 0));
    }

    #[test]
    fn a_stopped_scan_or_a_missing_drive_drops_nothing() {
        let (_d, root, i, r) = set(&[("a.txt", "x"), ("b/c.txt", "y")]);
        all(&i, &root, &r);
        assert!(!i.scan(&root, &r, &|| false).unwrap());
        assert_eq!(i.status().unwrap().files, 2);
        fs::rename(&root, root.with_file_name("away")).unwrap();
        i.scan(&root, &r, &|| true).unwrap();
        assert_eq!(i.status().unwrap().files, 2);
    }

    #[test]
    fn single_changes_and_new_rules() {
        let (_d, root, i, mut r) = set(&[("a.txt", "alpha"), ("b/c.txt", "gamma")]);
        all(&i, &root, &r);
        fs::create_dir_all(root.join("n/node_modules")).unwrap();
        fs::write(root.join("n/new.txt"), "omega").unwrap();
        fs::write(root.join("n/node_modules/z.txt"), "omega").unwrap();
        i.touch(&root.join("n"), &r, &|| true).unwrap();
        i.touch(&root.join("n/node_modules/z.txt"), &r, &|| true).unwrap();
        fs::remove_file(root.join("a.txt")).unwrap();
        i.touch(&root.join("a.txt"), &r, &|| true).unwrap();
        while i.read_some(&r, 9, &|| true).unwrap() > 0 {}
        assert_eq!((code(&i, &r, "omega").len(), names(&i, &r, "a.txt").len()), (1, 0));
        r.skip.push("b".into());
        i.tidy(&r).unwrap();
        assert!(names(&i, &r, "c.txt").is_empty() && !names(&i, &r, "new").is_empty());
        r.access = Access::default();
        i.tidy(&r).unwrap();
        assert_eq!(i.status().unwrap().files, 0);
    }

    #[test]
    fn copies_are_shown_once_and_a_broken_index_is_made_again() {
        let (_d, root, i, r) = set(&[("a.txt", "same words"), ("b.txt", "same words"), ("c.txt", "same other")]);
        all(&i, &root, &r);
        let f = code(&i, &r, "same");
        assert_eq!((f.len(), f.iter().map(|f| f.copies.len()).sum::<usize>()), (2, 1));
        drop(i);
        fs::write(root.with_file_name("i.db"), vec![9u8; 5000]).unwrap();
        let i = Index::open(&root.with_file_name("i.db")).unwrap();
        assert_eq!(i.status().unwrap().files, 0);
        all(&i, &root, &r);
        i.settle().unwrap();
        i.clear().unwrap();
        assert_eq!(i.status().unwrap().files, 0);
    }
}

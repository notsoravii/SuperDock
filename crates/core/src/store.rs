//! Everything SuperDock remembers, in one SQLite file on this PC.

use crate::{now_ms, Error, Result};
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::Value;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

/// Each entry runs once, in order, inside its own transaction. Never edit a released entry, add a new one.
const MIGRATIONS: &[&str] = &[include_str!("../migrations/001_start.sql"), include_str!("../migrations/002_no_assistant.sql")];

pub struct Store {
    db: Mutex<Connection>,
    path: PathBuf,
}

impl Store {
    /// Opens the database. A damaged file is set aside and the newest good backup takes its place.
    pub fn open(path: &Path) -> Result<Store> {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        match Self::try_open(path) {
            Ok(s) => Ok(s),
            Err(e) if path.exists() && is_damage(&e) => {
                tracing::error!(error = %e, "database damaged, recovering");
                let aside = path.with_extension(format!("damaged-{}", now_ms()));
                std::fs::rename(path, &aside)?;
                for side in ["-wal", "-shm"] {
                    let mut p = path.as_os_str().to_owned();
                    p.push(side);
                    let _ = std::fs::remove_file(p);
                }
                let backup = path.with_extension("backup");
                if backup.exists() {
                    std::fs::copy(&backup, path)?;
                    if let Ok(s) = Self::try_open(path) {
                        return Ok(s);
                    }
                    std::fs::remove_file(path)?;
                }
                Ok(Self::try_open(path)?)
            }
            Err(e) => Err(e.into()),
        }
    }

    fn try_open(path: &Path) -> rusqlite::Result<Store> {
        let mut db = Connection::open(path)?;
        db.busy_timeout(std::time::Duration::from_secs(5))?;
        db.execute_batch("PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON; PRAGMA cache_size=-1024;")?;
        let ok: String = db.query_row("PRAGMA quick_check(1)", [], |r| r.get(0))?;
        if ok != "ok" {
            return Err(rusqlite::Error::SqliteFailure(rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_CORRUPT), Some(ok)));
        }
        let have: usize = db.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))? as usize;
        for (n, sql) in MIGRATIONS.iter().enumerate().skip(have) {
            let tx = db.transaction()?;
            tx.execute_batch(sql)?;
            tx.pragma_update(None, "user_version", n as i64 + 1)?;
            tx.commit()?;
        }
        Ok(Store { db: Mutex::new(db), path: path.into() })
    }

    fn db(&self) -> MutexGuard<'_, Connection> {
        self.db.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub(crate) fn with<T>(&self, f: impl FnOnce(&Connection) -> rusqlite::Result<T>) -> Result<T> {
        Ok(f(&self.db())?)
    }

    pub fn get(&self, key: &str) -> Result<Option<Value>> {
        let s: Option<String> = self.db().query_row("SELECT value FROM settings WHERE key=?1", [key], |r| r.get(0)).optional()?;
        Ok(s.and_then(|s| serde_json::from_str(&s).ok()))
    }

    pub fn all(&self) -> Result<serde_json::Map<String, Value>> {
        let db = self.db();
        let mut q = db.prepare("SELECT key, value FROM settings")?;
        let rows = q.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
        let mut out = serde_json::Map::new();
        for row in rows {
            let (k, v) = row?;
            if let Ok(v) = serde_json::from_str(&v) {
                out.insert(k, v);
            }
        }
        Ok(out)
    }

    /// Saves several values at once: either all of them are kept or none. `null` removes a value.
    pub fn set_many<'a>(&self, values: impl IntoIterator<Item = (&'a str, &'a Value)>) -> Result<()> {
        let mut db = self.db();
        let tx = db.transaction()?;
        for (k, v) in values {
            if k.is_empty() || k.len() > 100 {
                return Err("That setting has no valid name".into());
            }
            if v.is_null() {
                tx.execute("DELETE FROM settings WHERE key=?1", [k])?;
            } else {
                tx.execute(
                    "INSERT INTO settings(key,value,at) VALUES(?1,?2,?3) ON CONFLICT(key) DO UPDATE SET value=?2, at=?3",
                    params![k, v.to_string(), now_ms()],
                )?;
            }
        }
        Ok(tx.commit()?)
    }

    pub fn set(&self, key: &str, value: &Value) -> Result<()> {
        self.set_many([(key, value)])
    }

    /* ---------- search index ---------- */

    pub fn index_replace(&self, source: &str, rows: &[(String, String)]) -> Result<()> {
        let mut db = self.db();
        let tx = db.transaction()?;
        tx.execute("DELETE FROM search WHERE source=?1", [source])?;
        {
            let mut q = tx.prepare("INSERT OR REPLACE INTO search(source,target,name,name_low) VALUES(?1,?2,?3,?4)")?;
            for (name, target) in rows {
                q.execute(params![source, target, name, name.to_lowercase()])?;
            }
        }
        Ok(tx.commit()?)
    }

    /// Names that start with the text come first, then names with a word that does, then the rest.
    pub fn find(&self, text: &str, limit: u32) -> Result<Vec<(String, String, String)>> {
        let t = text.to_lowercase().replace('\\', "\\\\").replace('%', "\\%").replace('_', "\\_");
        let db = self.db();
        let mut q = db.prepare(
            "SELECT s.name, s.target, s.source FROM search s LEFT JOIN used u ON u.target=s.target
             WHERE s.name_low LIKE '%'||?1||'%' ESCAPE '\\'
             ORDER BY CASE WHEN s.name_low LIKE ?1||'%' ESCAPE '\\' THEN 0 WHEN s.name_low LIKE '% '||?1||'%' ESCAPE '\\' THEN 1 ELSE 2 END,
                      COALESCE(u.times,0) DESC, length(s.name), s.name LIMIT ?2",
        )?;
        let rows = q.query_map(params![t, limit], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Only things found by our own index may be started, so the window cannot ask for an arbitrary program.
    pub fn is_indexed(&self, target: &str) -> Result<bool> {
        Ok(self.db().query_row("SELECT EXISTS(SELECT 1 FROM search WHERE target=?1)", [target], |r| r.get(0))?)
    }

    pub fn mark_used(&self, target: &str) -> Result<()> {
        self.db().execute(
            "INSERT INTO used(target,times,at) VALUES(?1,1,?2) ON CONFLICT(target) DO UPDATE SET times=times+1, at=?2",
            params![target, now_ms()],
        )?;
        Ok(())
    }

    /* ---------- counted per day: screen time and network use ---------- */

    pub fn count(&self, kind: &str, day: &str, name: &str, add: i64) -> Result<()> {
        self.db().execute(
            "INSERT INTO daily(kind,day,name,n) VALUES(?1,?2,?3,?4) ON CONFLICT(kind,day,name) DO UPDATE SET n=n+?4",
            params![kind, day, name, add],
        )?;
        Ok(())
    }

    pub fn counted(&self, kind: &str, since: &str) -> Result<Vec<(String, String, i64)>> {
        let db = self.db();
        let mut q = db.prepare("SELECT day,name,n FROM daily WHERE kind=?1 AND day>=?2 ORDER BY day, n DESC")?;
        let rows = q.query_map([kind, since], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /* ---------- activity log: approvals, moves, installs ---------- */

    pub fn log(&self, kind: &str, data: &Value) -> Result<i64> {
        let db = self.db();
        db.execute("INSERT INTO log(at,kind,data) VALUES(?1,?2,?3)", params![now_ms(), kind, data.to_string()])?;
        Ok(db.last_insert_rowid())
    }

    pub fn logged(&self, kind: &str, limit: u32) -> Result<Vec<(i64, i64, Value)>> {
        let db = self.db();
        let mut q = db.prepare("SELECT id,at,data FROM log WHERE kind=?1 ORDER BY id DESC LIMIT ?2")?;
        let rows = q.query_map(params![kind, limit], |r| Ok((r.get(0)?, r.get(1)?, r.get::<_, String>(2)?)))?;
        rows.map(|r| r.map(|(i, a, d)| (i, a, serde_json::from_str(&d).unwrap_or(Value::Null))).map_err(Error::from)).collect()
    }

    pub fn unlog(&self, id: i64) -> Result<()> {
        self.db().execute("DELETE FROM log WHERE id=?1", [id])?;
        Ok(())
    }

    /* ---------- upkeep ---------- */

    pub fn backup(&self) -> Result<PathBuf> {
        let to = self.path.with_extension("backup");
        let part = self.path.with_extension("backup-part");
        let _ = std::fs::remove_file(&part);
        {
            let mut out = Connection::open(&part)?;
            let db = self.db();
            rusqlite::backup::Backup::new(&db, &mut out)?.run_to_completion(256, std::time::Duration::from_millis(2), None)?;
        }
        std::fs::rename(&part, &to)?; // replaces the old backup only once the new one is complete
        Ok(to)
    }

    /// Drops old counts and log rows, then gives unused space back.
    pub fn clean(&self, oldest_day: &str) -> Result<()> {
        let db = self.db();
        db.execute("DELETE FROM daily WHERE day<?1", [oldest_day])?;
        // a busy client writes many rows, which must not push out the moves a person may still want to undo
        for which in ["kind='mcp'", "kind<>'mcp'"] {
            db.execute(
                &format!(
                    "DELETE FROM log WHERE {which} AND id NOT IN (SELECT id FROM log WHERE {which} ORDER BY id DESC LIMIT 5000)"
                ),
                [],
            )?;
        }
        db.execute_batch("PRAGMA optimize; PRAGMA wal_checkpoint(TRUNCATE);")?;
        Ok(())
    }
}

fn is_damage(e: &rusqlite::Error) -> bool {
    matches!(e.sqlite_error_code(), Some(rusqlite::ErrorCode::DatabaseCorrupt | rusqlite::ErrorCode::NotADatabase))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn values_survive_reopening_and_null_removes() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("a.db");
        Store::open(&p).unwrap().set("look", &json!({"theme":"glass"})).unwrap();
        let s = Store::open(&p).unwrap();
        assert_eq!(s.get("look").unwrap().unwrap()["theme"], "glass");
        s.set("look", &Value::Null).unwrap();
        assert!(s.get("look").unwrap().is_none());
    }

    #[test]
    fn a_failed_batch_keeps_nothing() {
        let d = tempfile::tempdir().unwrap();
        let s = Store::open(&d.path().join("a.db")).unwrap();
        assert!(s.set_many([("ok", &json!(1)), ("", &json!(2))]).is_err());
        assert!(s.get("ok").unwrap().is_none());
    }

    #[test]
    fn a_damaged_file_is_replaced_by_the_backup_and_kept_aside() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("a.db");
        {
            let s = Store::open(&p).unwrap();
            s.set("k", &json!("kept")).unwrap();
            s.backup().unwrap();
        }
        std::fs::write(&p, vec![7u8; 9000]).unwrap();
        let s = Store::open(&p).unwrap();
        assert_eq!(s.get("k").unwrap().unwrap(), "kept");
        assert!(std::fs::read_dir(d.path()).unwrap().any(|f| f.unwrap().file_name().to_string_lossy().contains("damaged")));
    }

    #[test]
    fn search_ranks_starts_first_and_treats_wildcards_as_text() {
        let d = tempfile::tempdir().unwrap();
        let s = Store::open(&d.path().join("a.db")).unwrap();
        let r = |n: &str| (n.to_string(), format!("t:{n}"));
        s.index_replace("app", &[r("Big Note"), r("Notepad"), r("100% Fun")]).unwrap();
        let names: Vec<_> = s.find("note", 9).unwrap().into_iter().map(|x| x.0).collect();
        assert_eq!(names, ["Notepad", "Big Note"]);
        assert_eq!(s.find("%", 9).unwrap().len(), 1);
        assert!(s.is_indexed("t:Notepad").unwrap() && !s.is_indexed("cmd.exe").unwrap());
    }

    #[test]
    fn a_busy_client_does_not_push_out_what_can_be_undone() {
        let d = tempfile::tempdir().unwrap();
        let s = Store::open(&d.path().join("a.db")).unwrap();
        let id = s.log("moves", &json!(1)).unwrap();
        s.with(|c| c.execute_batch("WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x<5100) INSERT INTO log(at,kind,data) SELECT x,'mcp','1' FROM n")).unwrap();
        s.clean("2026-01-01").unwrap();
        assert_eq!(s.logged("moves", 9).unwrap()[0].0, id);
        assert_eq!(s.logged("mcp", 9999).unwrap().len(), 5000);
    }

    #[test]
    fn what_the_assistant_kept_goes_and_the_rest_stays() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("a.db");
        {
            let c = Connection::open(&p).unwrap();
            c.execute_batch(MIGRATIONS[0]).unwrap();
            c.execute_batch(
                "PRAGMA user_version=1; INSERT INTO messages(at,role,text) VALUES(1,'user','hello');
                 INSERT INTO settings VALUES('docky.url','\"x\"',1),('host.docky_key','[1]',1),('p.key.docky','\"Ctrl+Alt+D\"',1),('p.note','\"mine\"',1),('host.vault','[2]',1);
                 INSERT INTO log(at,kind,data) VALUES(1,'docky','1'),(1,'moves','2');",
            )
            .unwrap();
        }
        let s = Store::open(&p).unwrap();
        let keys: Vec<_> = s.all().unwrap().into_iter().map(|x| x.0).collect();
        assert_eq!(keys, ["host.vault", "p.note"]);
        assert_eq!(s.with(|c| c.query_row("SELECT count(*) FROM messages", [], |r| r.get::<_, i64>(0))).unwrap(), 0);
        assert!(s.logged("docky", 9).unwrap().is_empty() && s.logged("moves", 9).unwrap().len() == 1);
    }

    #[test]
    fn several_threads_can_write() {
        let d = tempfile::tempdir().unwrap();
        let s = Store::open(&d.path().join("a.db")).unwrap();
        std::thread::scope(|t| {
            for _ in 0..4 {
                t.spawn(|| (0..50).for_each(|_| s.count("use", "2026-01-01", "x", 1).unwrap()));
            }
        });
        assert_eq!(s.counted("use", "2026").unwrap()[0].2, 200);
    }
}

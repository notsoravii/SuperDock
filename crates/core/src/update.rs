//! Updates from a file on this PC. An update is a zip named `*.sdupdate`: `update.json`, `update.sig` and the program.

use crate::{files, signing, Error, Result};
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

const LIMIT: u64 = 300 << 20;
const PROGRAM: &str = "superdock.exe";

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
pub struct Update {
    pub version: String,
    pub notes: String,
    /// SHA-256 of `superdock.exe`.
    pub sha256: String,
}

/// Checks the signature first, so nothing else in the file is trusted before that.
pub fn check(path: &Path, key: Option<&str>, current: &str) -> Result<Update> {
    Ok(read(path, key, current)?.0)
}

fn read(path: &Path, key: Option<&str>, current: &str) -> Result<(Update, Vec<u8>)> {
    let mut z = ::zip::ZipArchive::new(fs::File::open(path)?)?;
    let mut get = |name: &str, limit: u64| -> Result<Vec<u8>> {
        let mut b = Vec::new();
        z.by_name(name).map_err(|_| Error(format!("The update has no {name}")))?.take(limit + 1).read_to_end(&mut b)?;
        if b.len() as u64 > limit {
            return Err("The update is too large".into());
        }
        Ok(b)
    };
    let info = get("update.json", 1 << 20)?;
    signing::verify(key, &info, &String::from_utf8_lossy(&get("update.sig", 4096)?))?;
    let u: Update = serde_json::from_slice(&info)?;
    if signing::version(&u.version)? <= signing::version(current)? {
        return Err(format!("Version {} is not newer than {current}", u.version).into());
    }
    let exe = get(PROGRAM, LIMIT)?;
    if !signing::sha256(&exe).eq_ignore_ascii_case(&u.sha256) {
        return Err("The program in the update was changed".into());
    }
    Ok((u, exe))
}

fn old(program: &Path) -> PathBuf {
    program.with_extension("exe.old")
}
fn marker(program: &Path) -> PathBuf {
    program.with_extension("update-pending")
}

/// Puts the new program in place and keeps the old one. Windows allows renaming a program that is running.
pub fn apply(path: &Path, key: Option<&str>, current: &str, program: &Path) -> Result<Update> {
    let (u, exe) = read(path, key, current)?;
    let new = program.with_extension("exe.new");
    files::write_whole(&new, &exe)?;
    let old = old(program);
    if old.exists() {
        fs::remove_file(&old)?;
    }
    fs::write(marker(program), "0")?;
    fs::rename(program, &old)?;
    if let Err(e) = fs::rename(&new, program) {
        fs::rename(&old, program)?;
        let _ = fs::remove_file(marker(program));
        return Err(e.into());
    }
    Ok(u)
}

/// Call at every start. An update that failed to start twice is taken back. Returns true when that happened.
pub fn recover(program: &Path) -> Result<bool> {
    let Ok(tries) = fs::read_to_string(marker(program)) else { return Ok(false) };
    let tries: u32 = tries.trim().parse().unwrap_or(0);
    if tries < 2 {
        fs::write(marker(program), (tries + 1).to_string())?;
        return Ok(false);
    }
    rollback(program)?;
    Ok(true)
}

/// Call once the new version has started properly.
pub fn confirm(program: &Path) {
    let _ = fs::remove_file(marker(program));
}

pub fn can_roll_back(program: &Path) -> bool {
    old(program).exists()
}

pub fn rollback(program: &Path) -> Result<()> {
    let old = old(program);
    if !old.exists() {
        return Err("There is no earlier version to go back to".into());
    }
    let bad = program.with_extension("exe.bad");
    let _ = fs::remove_file(&bad);
    fs::rename(program, &bad)?;
    if let Err(e) = fs::rename(&old, program) {
        fs::rename(&bad, program)?;
        return Err(e.into());
    }
    let _ = fs::remove_file(marker(program));
    let _ = fs::remove_file(&bad); // still running when rolling back by hand, so the next rollback clears it
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::signing::test_key;
    use std::io::Write;

    fn make(d: &Path, version: &str, exe: &[u8], claim: &[u8]) -> PathBuf {
        let raw = serde_json::to_vec(&Update { version: version.into(), notes: "Better".into(), sha256: signing::sha256(claim) })
            .unwrap();
        let p = d.join("a.sdupdate");
        let mut z = ::zip::ZipWriter::new(fs::File::create(&p).unwrap());
        for (n, b) in [
            ("update.json", raw.clone()),
            ("update.sig", test_key::sign(&test_key::pair().0, &raw).into()),
            (PROGRAM, exe.to_vec()),
        ] {
            z.start_file(n, ::zip::write::SimpleFileOptions::default()).unwrap();
            z.write_all(&b).unwrap();
        }
        z.finish().unwrap();
        p
    }

    #[test]
    fn apply_confirm_and_roll_back() {
        let d = tempfile::tempdir().unwrap();
        let key = test_key::pair().1;
        let exe = d.path().join(PROGRAM);
        fs::write(&exe, "v1").unwrap();
        let p = make(d.path(), "1.1.0", b"v2", b"v2");
        assert!(check(&p, None, "1.0.0").is_err(), "no key means no update");
        assert!(check(&p, Some(&key), "1.1.0").is_err(), "same version");
        apply(&p, Some(&key), "1.0.0", &exe).unwrap();
        assert_eq!(fs::read(&exe).unwrap(), b"v2");
        assert!(!recover(&exe).unwrap() && !recover(&exe).unwrap());
        assert!(recover(&exe).unwrap(), "third start without confirming goes back");
        assert_eq!(fs::read(&exe).unwrap(), b"v1");
        apply(&p, Some(&key), "1.0.0", &exe).unwrap();
        confirm(&exe);
        assert!(!recover(&exe).unwrap() && can_roll_back(&exe));
        rollback(&exe).unwrap();
        assert_eq!(fs::read(&exe).unwrap(), b"v1");
    }

    #[test]
    fn a_changed_program_is_refused() {
        let d = tempfile::tempdir().unwrap();
        let p = make(d.path(), "1.1.0", b"evil", b"v2");
        assert!(check(&p, Some(&test_key::pair().1), "1.0.0").is_err());
    }
}

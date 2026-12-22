//! Independent apps for SuperDock. A package is a zip named `*.sdpkg`: `manifest.json`, `manifest.sig` and the files.
//! See docs/PACKAGES.md for the format.

use crate::{files, now_ms, signing, store::Store, Error, Result};
use rusqlite::params;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

pub const LIMIT: u64 = 512 << 20;

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Manifest {
    pub format: u32,
    pub id: String,
    pub name: String,
    pub version: String,
    pub category: String,
    pub summary: String,
    pub publisher: String,
    /// The program to start, as a path inside the package.
    pub start: String,
    #[serde(default)]
    pub permissions: Vec<Permission>,
    /// Every other file in the package with its SHA-256.
    pub files: BTreeMap<String, String>,
}

/// What a package says it will use. The person sees this list before anything is installed.
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Permission {
    Files,
    Clipboard,
    Network,
    Notch,
}

#[derive(Serialize, Debug, Clone)]
pub struct Checked {
    pub manifest: Manifest,
    /// Signed with the SuperDock release key. Anything else is shown as "unknown publisher".
    pub trusted: bool,
    pub installed: Option<String>,
    pub bytes: u64,
}

#[derive(Serialize, Debug, Clone)]
pub struct Installed {
    pub manifest: Manifest,
    pub at: i64,
    pub folder: PathBuf,
}

fn check_manifest(m: &Manifest) -> Result<()> {
    let id_ok = m.id.len() <= 80
        && m.id.contains('.')
        && m.id.split('.').all(|p| !p.is_empty() && p.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-'));
    if m.format != 1 {
        return Err("This package was made for another version of SuperDock".into());
    }
    if !id_ok {
        return Err("The package has no valid id".into());
    }
    files::check_name(&m.id)?;
    signing::version(&m.version)?;
    if m.name.trim().is_empty() || m.name.len() > 60 || m.summary.len() > 300 || m.publisher.len() > 80 || m.category.len() > 30 {
        return Err("The package description is not valid".into());
    }
    if !m.files.contains_key(&m.start) || !m.start.to_lowercase().ends_with(".exe") {
        return Err("The package does not say which program to start".into());
    }
    Ok(())
}

/// Reads and checks a whole package without writing anything.
pub fn check(store: &Store, path: &Path, key: Option<&str>) -> Result<Checked> {
    Ok(read(store, path, key)?.0)
}

type Contents = Vec<(PathBuf, Vec<u8>)>;
fn read(store: &Store, path: &Path, key: Option<&str>) -> Result<(Checked, Contents)> {
    let mut z = ::zip::ZipArchive::new(fs::File::open(path)?)?;
    let mut total = 0u64;
    let mut get = |z: &mut ::zip::ZipArchive<fs::File>, name: &str| -> Result<Vec<u8>> {
        let mut b = Vec::new();
        let f = z.by_name(name).map_err(|_| Error(format!("The package has no {name}")))?;
        f.take(LIMIT - total + 1).read_to_end(&mut b)?;
        total += b.len() as u64;
        if total > LIMIT {
            return Err("The package is too large".into());
        }
        Ok(b)
    };
    let raw = get(&mut z, "manifest.json")?;
    let manifest: Manifest =
        serde_json::from_slice(&raw).map_err(|e| Error(format!("The package description is not valid: {e}")))?;
    check_manifest(&manifest)?;
    let trusted = match get(&mut z, "manifest.sig") {
        Ok(sig) => {
            // a signature that is there but wrong means the package was changed
            if key.is_some() {
                signing::verify(key, &raw, &String::from_utf8_lossy(&sig))?;
            }
            key.is_some()
        }
        Err(_) => false,
    };
    let mut out = Vec::new();
    for (name, hash) in &manifest.files {
        let rel = files::inside(name)?;
        let b = get(&mut z, name)?;
        if !signing::sha256(&b).eq_ignore_ascii_case(hash) {
            return Err(format!("{name} was changed after the package was made").into());
        }
        out.push((rel, b));
    }
    for n in z.file_names() {
        let n = n?;
        if !n.ends_with('/') && !["manifest.json", "manifest.sig"].contains(&&*n) && !manifest.files.contains_key(&*n) {
            return Err(format!("{n} is not listed in the package").into());
        }
    }
    let installed = one(store, &manifest.id)?.map(|i| i.manifest.version);
    Ok((Checked { manifest, trusted, installed, bytes: total }, out))
}

/// `agreed` must be the exact permissions the person saw, so a file swapped after the question is refused.
pub fn install(
    store: &Store,
    root: &Path,
    path: &Path,
    key: Option<&str>,
    agreed: &[Permission],
    hash: &str,
) -> Result<Installed> {
    if signing::sha256_file(path)? != hash {
        return Err("The package changed since you looked at it".into());
    }
    let (c, contents) = read(store, path, key)?;
    let m = c.manifest;
    if m.permissions != agreed {
        return Err("Please agree to what this app uses first".into());
    }
    if let Some(old) = &c.installed {
        if signing::version(&m.version)? < signing::version(old)? {
            return Err(format!("A newer version ({old}) is already installed").into());
        }
    }
    let folder = root.join(&m.id);
    let fresh = root.join(format!("{}.new", m.id));
    let old = root.join(format!("{}.old", m.id));
    for d in [&fresh, &old] {
        if d.exists() {
            fs::remove_dir_all(d)?; // left over from an install that was interrupted
        }
    }
    let write = || -> Result<()> {
        for (rel, b) in &contents {
            let p = fresh.join(rel);
            fs::create_dir_all(p.parent().unwrap_or(&fresh))?;
            fs::write(p, b)?;
        }
        Ok(())
    };
    if let Err(e) = write() {
        let _ = fs::remove_dir_all(&fresh);
        return Err(e);
    }
    if folder.exists() {
        fs::rename(&folder, &old).map_err(|_| Error(format!("Close {} first", m.name)))?;
    }
    let finish = || -> Result<()> {
        fs::rename(&fresh, &folder)?;
        store.package_put(&m, &folder)
    };
    if let Err(e) = finish() {
        let _ = fs::remove_dir_all(&folder);
        let _ = fs::rename(&old, &folder);
        return Err(e);
    }
    let _ = fs::remove_dir_all(&old);
    store.log("package", &serde_json::json!({"did": "Installed", "name": m.name, "version": m.version}))?;
    one(store, &m.id)?.ok_or_else(|| "The app could not be installed".into())
}

pub fn list(store: &Store) -> Result<Vec<Installed>> {
    store.packages()
}

fn one(store: &Store, id: &str) -> Result<Option<Installed>> {
    Ok(store.packages()?.into_iter().find(|p| p.manifest.id == id))
}

/// The program to start, only when its files are still the ones that were installed.
pub fn program(store: &Store, id: &str) -> Result<(PathBuf, PathBuf)> {
    let p = one(store, id)?.ok_or("That app is not installed")?;
    for (name, hash) in &p.manifest.files {
        let f = p.folder.join(files::inside(name)?);
        if !f.exists() || !signing::sha256_file(&f)?.eq_ignore_ascii_case(hash) {
            return Err(format!("{} was changed or is missing. Install the app again", name).into());
        }
    }
    Ok((p.folder.join(files::inside(&p.manifest.start)?), p.folder))
}

pub fn uninstall(store: &Store, root: &Path, id: &str) -> Result<()> {
    let p = one(store, id)?.ok_or("That app is not installed")?;
    let folder = root.join(&p.manifest.id);
    if folder != p.folder {
        return Err("That app was not installed here".into());
    }
    if folder.exists() {
        let gone = root.join(format!("{id}.old"));
        fs::rename(&folder, &gone).map_err(|_| Error(format!("Close {} first", p.manifest.name)))?;
        fs::remove_dir_all(&gone)?;
    }
    store.package_drop(id)?;
    store.log("package", &serde_json::json!({"did": "Removed", "name": p.manifest.name, "version": p.manifest.version}))?;
    Ok(())
}

impl Store {
    fn package_put(&self, m: &Manifest, folder: &Path) -> Result<()> {
        self.with(|db| {
            db.execute(
                "INSERT OR REPLACE INTO packages(id,manifest,folder,granted,at) VALUES(?1,?2,?3,?4,?5)",
                params![
                    m.id,
                    serde_json::to_string(m).unwrap_or_default(),
                    folder.to_string_lossy(),
                    serde_json::to_string(&m.permissions).unwrap_or_default(),
                    now_ms()
                ],
            )
        })?;
        Ok(())
    }
    fn package_drop(&self, id: &str) -> Result<()> {
        self.with(|db| db.execute("DELETE FROM packages WHERE id=?1", [id]))?;
        Ok(())
    }
    fn packages(&self) -> Result<Vec<Installed>> {
        let rows: Vec<(String, String, i64)> = self.with(|db| {
            let mut q = db.prepare("SELECT manifest,folder,at FROM packages ORDER BY id")?;
            let r = q.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect();
            r
        })?;
        rows.into_iter().map(|(m, f, at)| Ok(Installed { manifest: serde_json::from_str(&m)?, folder: f.into(), at })).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::signing::test_key;
    use std::io::Write;

    fn make(dir: &Path, version: &str, edit: impl Fn(&mut Manifest), files: &[(&str, &[u8])], sign: bool) -> PathBuf {
        let mut m = Manifest {
            format: 1,
            id: "org.sample.hello".into(),
            name: "Hello".into(),
            version: version.into(),
            category: "Tools".into(),
            summary: "Says hello".into(),
            publisher: "Sample".into(),
            start: "hello.exe".into(),
            permissions: vec![Permission::Notch],
            files: [("hello.exe".to_string(), signing::sha256(b"MZ"))].into(),
        };
        edit(&mut m);
        let raw = serde_json::to_vec(&m).unwrap();
        let p = dir.join(format!("p{version}.sdpkg"));
        let mut z = ::zip::ZipWriter::new(fs::File::create(&p).unwrap());
        let mut put = |n: &str, b: &[u8]| {
            z.start_file(n, ::zip::write::SimpleFileOptions::default()).unwrap();
            z.write_all(b).unwrap();
        };
        put("manifest.json", &raw);
        if sign {
            put("manifest.sig", test_key::sign(&test_key::pair().0, &raw).as_bytes());
        }
        files.iter().for_each(|(n, b)| put(n, b));
        z.finish().unwrap();
        p
    }
    fn setup() -> (tempfile::TempDir, Store, PathBuf) {
        let d = tempfile::tempdir().unwrap();
        let s = Store::open(&d.path().join("a.db")).unwrap();
        let r = d.path().join("apps");
        fs::create_dir(&r).unwrap();
        (d, s, r)
    }
    const EXE: &[(&str, &[u8])] = &[("hello.exe", b"MZ")];

    #[test]
    fn install_update_run_remove() {
        let (d, s, r) = setup();
        let key = test_key::pair().1;
        let p = make(d.path(), "1.0.0", |_| {}, EXE, true);
        let c = check(&s, &p, Some(&key)).unwrap();
        assert!(c.trusted && c.installed.is_none());
        let h = signing::sha256_file(&p).unwrap();
        assert!(install(&s, &r, &p, Some(&key), &[], &h).is_err(), "needs agreement");
        assert!(install(&s, &r, &p, Some(&key), &[Permission::Notch], "other").is_err());
        install(&s, &r, &p, Some(&key), &[Permission::Notch], &h).unwrap();
        let p2 = make(d.path(), "1.1.0", |_| {}, EXE, false);
        assert!(!check(&s, &p2, Some(&key)).unwrap().trusted);
        install(&s, &r, &p2, None, &[Permission::Notch], &signing::sha256_file(&p2).unwrap()).unwrap();
        assert!(install(&s, &r, &p, None, &[Permission::Notch], &h).is_err(), "older version");
        let (exe, _) = program(&s, "org.sample.hello").unwrap();
        fs::write(&exe, b"changed").unwrap();
        assert!(program(&s, "org.sample.hello").is_err());
        uninstall(&s, &r, "org.sample.hello").unwrap();
        assert!(list(&s).unwrap().is_empty() && fs::read_dir(&r).unwrap().next().is_none());
    }

    #[test]
    fn bad_packages_are_refused() {
        let (d, s, _) = setup();
        let key = test_key::pair().1;
        let bad = |p: PathBuf| assert!(check(&s, &p, Some(&key)).is_err());
        bad(make(d.path(), "1.0.0", |_| {}, &[("hello.exe", b"other")], false));
        bad(make(d.path(), "1.0.0", |_| {}, &[("hello.exe", b"MZ"), ("extra.dll", b"x")], false));
        bad(make(d.path(), "1.0.0", |m| m.id = "../up".into(), EXE, false));
        bad(make(
            d.path(),
            "1.0.0",
            |m| {
                m.files.insert("../x".into(), signing::sha256(b""));
            },
            EXE,
            false,
        ));
        bad(make(d.path(), "one", |_| {}, EXE, false));
        bad(make(d.path(), "1.0.0", |m| m.start = "run.bat".into(), EXE, false));
    }

    #[test]
    fn a_wrong_signature_is_worse_than_none() {
        let (d, s, _) = setup();
        let p = make(d.path(), "1.0.0", |_| {}, EXE, true);
        let other = base64::Engine::encode(
            &base64::engine::general_purpose::STANDARD,
            ed25519_dalek::SigningKey::from_bytes(&[3; 32]).verifying_key().as_bytes(),
        );
        assert!(check(&s, &p, Some(&other)).is_err());
    }
}

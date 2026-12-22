//! Which files a program outside SuperDock may reach. Every path from such a program passes `Access::check`, which looks at
//! where the path really leads, so `..`, links and short names cannot get out of the folders the person allowed.

use crate::{files, private, Error, Result};
use serde::{Deserialize, Serialize};
use std::path::{Component, Path, PathBuf};

/// A folder the person allowed.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Place {
    pub path: PathBuf,
    #[serde(default)]
    pub write: bool,
}

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Need {
    Read,
    /// Changes or removes something that is there.
    Write,
    /// Makes something that may not be there yet, in a folder that is.
    Make,
}

#[derive(Clone, Debug, Default)]
pub struct Access {
    places: Vec<Place>,
    hidden: Vec<PathBuf>,
}

/// Folders of Windows and of installed programs, directly on a drive.
const SYSTEM: &[&str] = &[
    "windows",
    "program files",
    "program files (x86)",
    "programdata",
    "$recycle.bin",
    "system volume information",
    "recovery",
    "$windows.~bt",
    "$windows.~ws",
    "windows.old",
    "boot",
    "efi",
    "perflogs",
    "msocache",
    "config.msi",
];
/// Folders in which programs keep keys.
const KEYS: &[&str] = &[".ssh", ".gnupg", ".aws", ".azure", ".kube", ".docker", ".password-store"];

fn low(p: &Path) -> Vec<String> {
    p.components()
        .filter_map(|c| match c {
            Component::RootDir => None,
            c => Some(c.as_os_str().to_string_lossy().to_lowercase()),
        })
        .collect()
}
pub fn is_under(p: &Path, root: &Path) -> bool {
    let (p, root) = (low(p), low(root));
    p.len() >= root.len() && p[..root.len()] == root[..]
}

/// Where a path really leads, without the prefix Windows puts in front.
pub fn real(p: &Path) -> Result<PathBuf> {
    let r = p.canonicalize().map_err(|_| Error(format!("{} was not found", p.display())))?;
    let s = r.to_string_lossy();
    Ok(match s.strip_prefix(r"\\?\UNC\") {
        Some(net) => PathBuf::from(format!(r"\\{net}")),
        None => PathBuf::from(s.trim_start_matches(r"\\?\")),
    })
}

/// How many parts of the path make up the protected folder it is in.
fn guard(parts: &[String]) -> Option<usize> {
    if parts.get(1).is_some_and(|n| SYSTEM.contains(&n.as_str())) {
        return Some(2);
    }
    (parts.get(1).is_some_and(|n| n == "users") && parts.get(3).is_some_and(|n| n == "appdata")).then_some(4)
}
/// Windows, installed programs and what programs keep for themselves.
pub fn is_system(p: &Path) -> bool {
    guard(&low(p)).is_some()
}

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Secret {
    /// Names can be shown, values cannot.
    Settings,
    /// Nothing inside can be shown.
    Closed,
}
pub fn secret(p: &Path) -> Option<Secret> {
    let parts = low(p);
    let name = parts.last()?.as_str();
    if parts.iter().any(|n| KEYS.contains(&n.as_str())) {
        return Some(Secret::Closed);
    }
    if name == ".env" || name == ".envrc" || name.starts_with(".env.") || name.ends_with(".env") {
        return Some(Secret::Settings);
    }
    const ENDS: &[&str] = &[
        ".pem",
        ".key",
        ".pfx",
        ".p12",
        ".kdbx",
        ".kdb",
        ".sdpass",
        ".ppk",
        ".jks",
        ".keystore",
        ".ovpn",
        ".tfstate",
        ".tfvars",
        ".gpg",
        ".rdp",
    ];
    const NAMES: &[&str] = &[
        ".netrc",
        "_netrc",
        ".npmrc",
        ".pypirc",
        ".git-credentials",
        ".htpasswd",
        ".pgpass",
        "credentials",
        "credentials.json",
        "credentials.toml",
        "secrets.json",
        "secrets.yaml",
        "secrets.yml",
        "secrets.toml",
        "wallet.dat",
        "login data",
        "cookies",
        "key4.db",
        "logins.json",
        "cookies.sqlite",
        "local state",
    ];
    let ssh = name.starts_with("id_") && !name.contains('.');
    let service = name.starts_with("service-account") && name.ends_with(".json");
    (ssh || service || NAMES.contains(&name) || ENDS.iter().any(|e| name.ends_with(e))).then_some(Secret::Closed)
}

/// Files that other programs run by themselves. Changing one would be a way to run commands.
fn runs_by_itself(p: &Path) -> bool {
    let parts = low(p);
    let name = parts.last().map_or("", |n| n.as_str());
    parts.iter().any(|n| n == ".git") || name == ".git" || name.ends_with("profile.ps1") || name == "autorun.inf"
}

impl Access {
    /// Folders that are gone, such as those on a drive that was taken out, are left out.
    pub fn new(places: &[Place], hidden: &[PathBuf]) -> Access {
        let to = |p: &Path| real(p).ok();
        Access {
            places: places.iter().filter_map(|p| Some(Place { path: to(&p.path)?, write: p.write })).collect(),
            hidden: hidden.iter().filter_map(|p| to(p)).collect(),
        }
    }
    pub fn places(&self) -> &[Place] {
        &self.places
    }

    /// Whether a real path is inside an allowed folder. A protected folder counts only when it was allowed by name.
    pub fn covers(&self, p: &Path, write: bool) -> bool {
        let guarded = guard(&low(p));
        self.places.iter().any(|a| {
            is_under(p, &a.path) && (!write || a.write && guarded.is_none()) && guarded.is_none_or(|n| low(&a.path).len() >= n)
        }) && !self.hidden.iter().any(|h| is_under(p, h))
    }

    pub fn check(&self, path: &str, need: Need) -> Result<PathBuf> {
        let p = PathBuf::from(path.trim().replace('/', "\\"));
        let drive = path.as_bytes().get(1) == Some(&b':')
            || path.starts_with(r"\\") && !path.starts_with(r"\\?") && !path.starts_with(r"\\.");
        if !p.is_absolute() || !drive {
            return Err("Give the full path, such as C:\\Users\\name\\Documents\\notes.md".into());
        }
        for c in p.components() {
            match c {
                Component::ParentDir => return Err("A path cannot contain ..".into()),
                Component::Normal(n) => files::check_name(&n.to_string_lossy())?,
                _ => {}
            }
        }
        // the same words for a path outside and one that is not there, so nothing can be learned about other folders
        let no = || {
            Error(format!(
                "{path} is not in a folder this client may use, or it does not exist. See get_app_status for the folders"
            ))
        };
        let there = p.symlink_metadata().is_ok();
        let at = match (there, need) {
            (true, _) => real(&p).map_err(|_| no())?,
            (false, Need::Make) => {
                let (dir, name) = (p.parent().ok_or_else(no)?, p.file_name().ok_or_else(no)?);
                real(dir).map_err(|_| no())?.join(name)
            }
            _ => return Err(no()),
        };
        if !self.covers(&at, false) {
            return Err(no());
        }
        if need != Need::Read {
            if !self.covers(&at, true) {
                return Err(format!(
                    "{} can only be read. The person can allow changes in SuperDock, under MCP server, Folders",
                    at.display()
                )
                .into());
            }
            if self.places.iter().any(|a| low(&a.path) == low(&at)) {
                return Err("An allowed folder itself cannot be changed, only what is in it".into());
            }
            if runs_by_itself(&at) || secret(&at).is_some() {
                return Err(format!("SuperDock does not let clients change {}", at.display()).into());
            }
        }
        Ok(at)
    }
}

/// The most SuperDock reads of one file for a client.
pub const LIMIT: u64 = 10 << 20;

/// The words in a file, with keys and passwords taken out. `None` when it has none, or when it is one of the closed files.
pub fn text(p: &Path, limit: u64) -> Result<Option<String>> {
    let m = std::fs::metadata(p)?;
    if !m.is_file() || is_away(&m) {
        return Ok(None);
    }
    let ext = p.extension().unwrap_or_default().to_string_lossy().to_lowercase();
    let secret = secret(p);
    if secret == Some(Secret::Closed) {
        return Ok(None);
    }
    let t = match ext.as_str() {
        "pdf" if m.len() <= 2 * LIMIT => {
            // a damaged file must not end the whole index
            let read = std::panic::catch_unwind(|| crate::pdf::open(p, None).and_then(|d| crate::pdf::text(&d)));
            match read {
                Ok(Ok(t)) => t,
                _ => return Ok(None),
            }
        }
        "docx" | "pptx" | "xlsx" if m.len() <= 2 * LIMIT => match office(p) {
            Ok(t) => t,
            Err(_) => return Ok(None),
        },
        _ if m.len() <= limit => match plain(p)? {
            Some(t) => t,
            None => return Ok(None),
        },
        _ => return Ok(None),
    };
    Ok(Some(if secret == Some(Secret::Settings) { private::only_names(&t) } else { private::hide_values(&t) }))
}

/// A file that is only in the person's cloud storage. Reading it would download it.
pub fn is_away(m: &std::fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    const OFFLINE: u32 = 0x1000;
    const ON_OPEN: u32 = 0x4_0000;
    const ON_READ: u32 = 0x40_0000;
    m.file_attributes() & (OFFLINE | ON_OPEN | ON_READ) != 0
}

/// The whole file is read only when its start looks like text, because most files on a drive are pictures and programs.
fn plain(p: &Path) -> Result<Option<String>> {
    use std::io::Read;
    let mut f = std::fs::File::open(p)?;
    let mut b = Vec::new();
    f.by_ref().take(8192).read_to_end(&mut b)?;
    if b.contains(&0) && !b.starts_with(&[0xFF, 0xFE]) && !b.starts_with(&[0xFE, 0xFF]) {
        return Ok(None);
    }
    f.read_to_end(&mut b)?;
    let wide = |b: &[u8], f: fn([u8; 2]) -> u16| {
        String::from_utf16_lossy(&b[2..].chunks_exact(2).map(|c| f([c[0], c[1]])).collect::<Vec<_>>())
    };
    Ok(Some(match b.as_slice() {
        [0xFF, 0xFE, ..] => wide(&b, u16::from_le_bytes),
        [0xFE, 0xFF, ..] => wide(&b, u16::from_be_bytes),
        _ => match String::from_utf8(b) {
            Ok(t) => t.strip_prefix('\u{feff}').map(str::to_string).unwrap_or(t),
            Err(e) => String::from_utf8_lossy(e.as_bytes()).into_owned(),
        },
    }))
}

/// The words of a document, a presentation or a workbook.
fn office(p: &Path) -> Result<String> {
    use quick_xml::events::Event;
    use std::io::Read;
    let mut z = zip::ZipArchive::new(std::fs::File::open(p)?)?;
    let mut names: Vec<String> = z
        .file_names()
        .filter_map(|n| n.ok())
        .filter(|n| *n == "word/document.xml" || *n == "xl/sharedStrings.xml" || n.starts_with("ppt/slides/slide"))
        .map(|n| n.into_owned())
        .collect();
    names.sort_by_key(|n| (n.len(), n.clone()));
    let mut out = String::new();
    for n in names {
        let mut xml = String::new();
        z.by_name(&n)?.take(4 * LIMIT).read_to_string(&mut xml)?;
        let mut r = quick_xml::Reader::from_str(&xml);
        loop {
            match r.read_event() {
                Ok(Event::Text(t)) => out += &t,
                Ok(Event::GeneralRef(e)) => {
                    let own = e.resolve_char_ref().ok().flatten().map(String::from);
                    out +=
                        &own.or_else(|| quick_xml::escape::resolve_predefined_entity(&e).map(String::from)).unwrap_or_default();
                }
                Ok(Event::End(e)) if ["p", "si"].contains(&e.local_name().as_ref()) => out.push('\n'),
                Ok(Event::Eof) | Err(_) => break,
                _ => {}
            }
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn set(write: bool) -> (tempfile::TempDir, PathBuf, Access) {
        let d = tempfile::tempdir().unwrap();
        let root = real(d.path()).unwrap();
        for n in ["in/deep", "out", "in/.git"] {
            fs::create_dir_all(root.join(n)).unwrap();
        }
        fs::write(root.join("in/a.txt"), "hello").unwrap();
        fs::write(root.join("out/b.txt"), "other").unwrap();
        // the test folder is inside AppData, so the allowed folder is one that names it
        let a = Access::new(&[Place { path: root.join("in"), write }], &[root.join("in/deep")]);
        (d, root, a)
    }
    fn s(p: PathBuf) -> String {
        p.to_string_lossy().into_owned()
    }

    #[test]
    fn only_allowed_folders_can_be_read() {
        let (_d, root, a) = set(false);
        assert!(a.check(&s(root.join("in/a.txt")), Need::Read).is_ok());
        assert!(a.check(&s(root.join("IN/A.TXT")), Need::Read).is_ok(), "letter case does not matter");
        for bad in [
            s(root.join("out/b.txt")),
            format!("{}\\in\\..\\out\\b.txt", root.display()),
            format!("{}/in/../out/b.txt", root.display()),
            format!("{}\\in\\a.txt:hidden", root.display()),
            format!(r"\\?\{}\out\b.txt", root.display()),
            format!(r"\\.\{}\in\a.txt", root.display()),
            format!("{}\\in2\\a.txt", root.display()),
            s(root.join("in/deep")),
            "in\\a.txt".into(),
            "\\Windows\\win.ini".into(),
            "C:\\Windows\\win.ini".into(),
            "C:a.txt".into(),
            s(root.join("in/NUL")),
            String::new(),
        ] {
            assert!(a.check(&bad, Need::Read).is_err(), "{bad}");
        }
    }

    #[test]
    fn a_link_cannot_lead_outside() {
        let (_d, root, a) = set(true);
        // a junction needs no special rights, unlike other links
        let made = std::process::Command::new("cmd")
            .args(["/c", "mklink", "/J"])
            .arg(root.join("in\\way"))
            .arg(root.join("out"))
            .output()
            .unwrap();
        assert!(made.status.success());
        assert!(a.check(&s(root.join("in/way/b.txt")), Need::Read).is_err());
        assert!(a.check(&s(root.join("in/way/new.txt")), Need::Make).is_err());
        assert!(a.check(&s(root.join("in/way")), Need::Write).is_err());
    }

    #[test]
    fn changes_need_a_folder_that_allows_them() {
        let (_d, root, a) = set(false);
        assert!(a.check(&s(root.join("in/a.txt")), Need::Write).is_err());
        // changes are never allowed where programs keep their own files, even when reading is, and the test folder is there
        let b = Access::new(&[Place { path: root.join("in"), write: true }], &[]);
        assert!(!b.covers(&root.join("in/a.txt"), true));
        let w = Access { places: vec![Place { path: "D:\\work".into(), write: true }], hidden: vec!["D:\\work\\own".into()] };
        assert!(w.covers(Path::new("D:\\Work\\x.rs"), true) && !w.covers(Path::new("D:\\worker\\x.rs"), false));
        assert!(!w.covers(Path::new("D:\\work\\own\\superdock.db"), false));
    }

    #[test]
    fn a_whole_drive_leaves_out_windows_and_program_data() {
        let a = Access { places: vec![Place { path: "C:\\".into(), write: true }], hidden: vec![] };
        for p in
            ["C:\\Windows\\win.ini", "C:\\Program Files\\x\\y.dll", "C:\\Users\\me\\AppData\\Local\\x", "C:\\$Recycle.Bin\\x"]
        {
            assert!(!a.covers(Path::new(p), false), "{p}");
        }
        assert!(a.covers(Path::new("C:\\Users\\me\\Documents\\x.txt"), true));
        let named = Access { places: vec![Place { path: "C:\\Program Files\\x".into(), write: true }], hidden: vec![] };
        assert!(named.covers(Path::new("C:\\Program Files\\x\\y.txt"), false), "allowed by name, for reading");
        assert!(!named.covers(Path::new("C:\\Program Files\\x\\y.txt"), true), "never for changes");
    }

    #[test]
    fn closed_files_show_nothing_and_settings_show_names() {
        let (_d, root, _) = set(true);
        for n in ["id_rsa", "server.pem", ".npmrc", "credentials.json", "secrets.yaml"] {
            assert_eq!(secret(Path::new(n)), Some(Secret::Closed), "{n}");
            fs::write(root.join(n), "SECRET").unwrap();
            assert!(text(&root.join(n), LIMIT).unwrap().is_none());
        }
        assert_eq!(secret(Path::new("C:\\u\\.ssh\\config")), Some(Secret::Closed));
        assert!(secret(Path::new("keyboard.rs")).is_none() && secret(Path::new("id_card.txt")).is_none());
        fs::write(root.join(".env"), "# hi\nSTRIPE_KEY=abc123\nexport A = 'x y'\n").unwrap();
        let t = text(&root.join(".env"), LIMIT).unwrap().unwrap();
        assert!(t.contains("STRIPE_KEY=[hidden]") && !t.contains("abc123") && !t.contains("x y"), "{t}");
        assert!(runs_by_itself(Path::new("D:\\p\\.git\\hooks\\pre-commit")) && !runs_by_itself(Path::new("D:\\p\\.gitignore")));
    }

    #[test]
    fn words_come_out_of_documents() {
        use std::io::Write;
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("a.docx");
        let mut z = zip::ZipWriter::new(fs::File::create(&p).unwrap());
        z.start_file("word/document.xml", zip::write::SimpleFileOptions::default()).unwrap();
        z.write_all(br#"<w:d xmlns:w="x"><w:p><w:t>Tea &amp; cake</w:t></w:p><w:p><w:t>Two</w:t></w:p></w:d>"#).unwrap();
        z.finish().unwrap();
        assert_eq!(text(&p, LIMIT).unwrap().unwrap(), "Tea & cake\nTwo\n");
        fs::write(d.path().join("b.bin"), [1u8, 0, 2]).unwrap();
        assert!(text(&d.path().join("b.bin"), LIMIT).unwrap().is_none());
        fs::write(d.path().join("w.txt"), [0xFF, 0xFE, b'h', 0, b'i', 0]).unwrap();
        assert_eq!(text(&d.path().join("w.txt"), LIMIT).unwrap().unwrap(), "hi");
    }
}

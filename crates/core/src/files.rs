//! File tools: zip, duplicates, rename, tidy and folder sizes. Nothing here deletes a person's file.

use crate::{signing::sha256_file, step, Progress, Result};
use serde::{Deserialize, Serialize};
use std::cmp::Reverse;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::path::{Component, Path, PathBuf};

/// One finished move, kept so it can be undone.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
pub struct Move {
    pub from: PathBuf,
    pub to: PathBuf,
}

const RESERVED: &[&str] = &["CON", "PRN", "AUX", "NUL"];

/// Checks a single file name, never a path.
pub fn check_name(name: &str) -> Result<()> {
    let stem = name.split('.').next().unwrap_or("").trim().to_uppercase();
    let port =
        (stem.starts_with("COM") || stem.starts_with("LPT")) && stem.len() == 4 && stem.ends_with(|c: char| c.is_ascii_digit());
    if name.trim().is_empty() || name.ends_with(['.', ' ']) || name.len() > 240 {
        return Err("That name cannot be used".into());
    }
    if name.chars().any(|c| c.is_control() || r#"<>:"/\|?*"#.contains(c)) {
        return Err(format!("{name} has a character Windows does not allow").into());
    }
    if RESERVED.contains(&stem.as_str()) || port {
        return Err(format!("{name} is a name Windows keeps for itself").into());
    }
    Ok(())
}

/// `Photo.jpg`, then `Photo (2).jpg`, so nothing is ever overwritten.
pub fn free_path(dir: &Path, name: &str) -> PathBuf {
    let p = Path::new(name);
    let stem = p.file_stem().unwrap_or_default().to_string_lossy();
    let ext = p.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
    let mut to = dir.join(name);
    let mut n = 2;
    while to.exists() {
        to = dir.join(format!("{stem} ({n}){ext}"));
        n += 1;
    }
    to
}

/// Moves across drives too: the original goes only after the copy is complete and the same size.
pub fn move_file(from: &Path, to: &Path) -> Result<()> {
    if to.exists() {
        return Err(format!("{} already exists", to.display()).into());
    }
    if fs::rename(from, to).is_ok() {
        return Ok(());
    }
    if from.is_dir() {
        return Err("Folders can only be moved on the same drive".into());
    }
    let size = fs::copy(from, to)?;
    if size != fs::metadata(from)?.len() {
        let _ = fs::remove_file(to);
        return Err("The copy was not complete, so nothing was moved".into());
    }
    Ok(fs::remove_file(from)?)
}

/// Undoes moves from last to first and returns how many went back.
pub fn undo(moves: &[Move]) -> Result<usize> {
    let mut n = 0;
    for m in moves.iter().rev() {
        if m.to.exists() && !m.from.exists() {
            if let Some(d) = m.from.parent() {
                fs::create_dir_all(d)?;
            }
            move_file(&m.to, &m.from)?;
            n += 1;
        }
    }
    Ok(n)
}

/* ---------- zip ---------- */

pub fn zip(items: &[PathBuf], to: &Path, progress: Progress) -> Result<PathBuf> {
    let mut list = Vec::new();
    let mut names = HashSet::new();
    for item in items {
        let base = item.file_name().ok_or("That file has no name")?.to_string_lossy().into_owned();
        let mut name = base.clone();
        let mut n = 2;
        while !names.insert(name.to_lowercase()) {
            name = format!("{n} {base}");
            n += 1;
        }
        walk(item, &name, &mut list)?;
    }
    if list.is_empty() {
        return Err("There is nothing to zip".into());
    }
    let part = to.with_extension("zip-part");
    let done = (|| -> Result<()> {
        let mut z = ::zip::ZipWriter::new(File::create(&part)?);
        for (n, (path, name)) in list.iter().enumerate() {
            step(progress, n, list.len())?;
            let opt = ::zip::write::SimpleFileOptions::default().large_file(fs::metadata(path)?.len() > u32::MAX as u64 / 2);
            if path.is_dir() {
                z.add_directory(name.as_str(), opt)?;
            } else {
                z.start_file(name.as_str(), opt)?;
                io::copy(&mut File::open(path)?, &mut z)?;
            }
        }
        z.finish()?.sync_all()?;
        Ok(())
    })();
    if let Err(e) = done {
        let _ = fs::remove_file(&part);
        return Err(e);
    }
    fs::rename(&part, to)?;
    Ok(to.into())
}

fn walk(path: &Path, name: &str, out: &mut Vec<(PathBuf, String)>) -> Result<()> {
    let m = fs::symlink_metadata(path)?;
    if m.file_type().is_symlink() {
        return Ok(());
    }
    out.push((path.into(), name.into()));
    if m.is_dir() {
        for e in fs::read_dir(path)? {
            let e = e?;
            walk(&e.path(), &format!("{name}/{}", e.file_name().to_string_lossy()), out)?;
        }
    }
    Ok(())
}

/// Unpacks into a new folder. Names that point outside it are refused, and so is an archive that grows beyond `limit`.
pub fn unzip(from: &Path, to: &Path, limit: u64, progress: Progress) -> Result<PathBuf> {
    let mut z = ::zip::ZipArchive::new(File::open(from)?)?;
    if z.len() > 100_000 {
        return Err("That archive holds too many files".into());
    }
    fs::create_dir(to)?;
    let done = (|| -> Result<()> {
        let mut total = 0u64;
        let count = z.len();
        for n in 0..count {
            step(progress, n, count)?;
            let mut f = z.by_index(n)?;
            let rel = inside(&f.name()?)?;
            if f.is_symlink() {
                continue;
            }
            let path = to.join(rel);
            if f.is_dir() {
                fs::create_dir_all(&path)?;
                continue;
            }
            if let Some(d) = path.parent() {
                fs::create_dir_all(d)?;
            }
            let left = limit - total;
            let n = io::copy(&mut (&mut f).take(left + 1), &mut File::create_new(&path)?)?;
            if n > left {
                return Err("That archive unpacks to more than is safe".into());
            }
            total += n;
        }
        Ok(())
    })();
    if let Err(e) = done {
        let _ = fs::remove_dir_all(to); // a folder this function created a moment ago
        return Err(e);
    }
    Ok(to.into())
}

/// A name from an archive as a path that cannot leave its folder.
pub fn inside(name: &str) -> Result<PathBuf> {
    let name = name.replace('\\', "/");
    let mut out = PathBuf::new();
    for part in Path::new(&name).components() {
        match part {
            Component::Normal(p) => {
                check_name(&p.to_string_lossy())?;
                out.push(p)
            }
            Component::CurDir => {}
            _ => return Err("The archive tries to write outside its folder".into()),
        }
    }
    if out.as_os_str().is_empty() {
        return Err("The archive has a file without a name".into());
    }
    Ok(out)
}

/* ---------- looking through folders ---------- */

/// Calls `f` for every file below a folder. Links are not followed, and folders without access are passed over.
/// `go` is asked before each folder and stops the walk with false.
pub(crate) fn visit(dir: &Path, go: &mut dyn FnMut() -> bool, f: &mut dyn FnMut(&fs::DirEntry)) -> bool {
    let mut todo = vec![dir.to_path_buf()];
    while let Some(d) = todo.pop() {
        if !go() {
            return false;
        }
        for e in fs::read_dir(d).into_iter().flatten().flatten() {
            match e.file_type() {
                Ok(t) if t.is_dir() => todo.push(e.path()),
                Ok(t) if t.is_file() => f(&e),
                _ => {}
            }
        }
    }
    true
}

#[derive(Serialize, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct Sized {
    pub size: u64,
    pub path: PathBuf,
    pub folder: bool,
}
#[derive(Serialize, Debug, Default)]
pub struct Space {
    pub total: u64,
    /// What lies directly in the folder, the largest first.
    pub inside: Vec<Sized>,
    /// The largest files anywhere below it.
    pub files: Vec<Sized>,
}

/// What takes the space in a folder, found in one walk.
pub fn largest(dir: &Path, keep: usize, progress: Progress) -> Result<Space> {
    let children: Vec<_> = fs::read_dir(dir)?.flatten().collect();
    let mut out = Space::default();
    // only the largest few stay in memory, however many files there are
    let mut top = std::collections::BinaryHeap::new();
    for (n, c) in children.iter().enumerate() {
        let mut size = 0;
        let mut add = |e: &fs::DirEntry| {
            let s = e.metadata().map_or(0, |m| m.len());
            size += s;
            if top.len() < keep || top.peek().is_some_and(|Reverse(t): &Reverse<Sized>| s > t.size) {
                top.push(Reverse(Sized { size: s, path: e.path(), folder: false }));
                if top.len() > keep {
                    top.pop();
                }
            }
        };
        match c.file_type() {
            Ok(t) if t.is_dir() => {
                if !visit(&c.path(), &mut || progress(n as f32 / children.len() as f32), &mut add) {
                    return Err(crate::CANCELLED.into());
                }
            }
            Ok(t) if t.is_file() => add(c),
            _ => {}
        }
        out.total += size;
        if size > 0 {
            out.inside.push(Sized { size, path: c.path(), folder: c.file_type().is_ok_and(|t| t.is_dir()) });
        }
    }
    out.inside.sort_by(|a, b| b.cmp(a));
    out.files = top.into_sorted_vec().into_iter().map(|r| r.0).collect();
    Ok(out)
}

/* ---------- duplicates ---------- */

/// A quick look at the start of a file, so large files that differ early are not read to the end.
fn start_of(p: &Path) -> io::Result<u64> {
    use std::hash::{DefaultHasher, Hasher};
    let mut b = Vec::new();
    File::open(p)?.take(1 << 16).read_to_end(&mut b)?;
    let mut h = DefaultHasher::new();
    h.write(&b);
    Ok(h.finish())
}

/// Groups of files with the same contents. Only files of equal size are read.
pub fn duplicates(paths: &[PathBuf], progress: Progress) -> Result<Vec<Vec<PathBuf>>> {
    let mut files = Vec::new();
    for p in paths {
        if p.is_dir() {
            if !visit(p, &mut || progress(0.0), &mut |e| files.push(e.path())) {
                return Err(crate::CANCELLED.into());
            }
        } else {
            files.push(p.clone());
        }
    }
    let mut seen = HashSet::new();
    files.retain(|p| seen.insert(p.clone()));
    let mut by_size: HashMap<u64, Vec<PathBuf>> = HashMap::new();
    for p in files {
        // a file that is gone or closed to us cannot be compared, but the others can
        let n = fs::metadata(&p).map_or(0, |m| m.len());
        if n > 0 {
            by_size.entry(n).or_default().push(p);
        }
    }
    let mut same = Vec::new();
    for group in by_size.into_values().filter(|g| g.len() > 1) {
        let mut starts: HashMap<u64, Vec<PathBuf>> = HashMap::new();
        for p in group {
            step(progress, 0, 1)?;
            if let Ok(h) = start_of(&p) {
                starts.entry(h).or_default().push(p);
            }
        }
        same.extend(starts.into_values().filter(|g| g.len() > 1).flatten());
    }
    let mut by_hash: BTreeMap<String, Vec<PathBuf>> = BTreeMap::new();
    for (n, p) in same.iter().enumerate() {
        step(progress, n, same.len())?;
        if let Ok(h) = sha256_file(p) {
            by_hash.entry(h).or_default().push(p.clone());
        }
    }
    Ok(by_hash.into_values().filter(|g| g.len() > 1).collect())
}

/* ---------- rename ---------- */

/// New names for a list of files. `{n}` is a number, `{nn}` and `{nnn}` one with zeros in front, and `{name}` the old name.
/// The extension stays.
pub fn rename_plan(paths: &[PathBuf], pattern: &str) -> Result<Vec<Move>> {
    let pattern = pattern.trim();
    if pattern.is_empty() {
        return Err("Type the new name first".into());
    }
    let pattern = if paths.len() > 1 && !pattern.contains("{n") { format!("{pattern} {{n}}") } else { pattern.into() };
    let mut used = HashSet::new();
    let own: HashSet<String> = paths.iter().map(|p| p.to_string_lossy().to_lowercase()).collect();
    paths
        .iter()
        .enumerate()
        .map(|(n, p)| {
            let stem = p.file_stem().unwrap_or_default().to_string_lossy();
            let ext = p.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
            // the old name goes in last, so a name that itself contains {n} stays as it is
            let numbered = (1..=4)
                .fold(pattern.clone(), |t: String, w| t.replace(&format!("{{{}}}", "n".repeat(w)), &format!("{:0w$}", n + 1)));
            let name = format!("{}{ext}", numbered.replace("{name}", &stem));
            check_name(&name)?;
            let to = p.with_file_name(&name);
            let key = to.to_string_lossy().to_lowercase();
            if !used.insert(key.clone()) || to.exists() && !own.contains(&key) {
                return Err(format!("{name} already exists").into());
            }
            Ok(Move { from: p.clone(), to })
        })
        .collect()
}

/// Goes through temporary names, so two files can swap names. A failure puts everything back.
pub fn rename(plan: &[Move]) -> Result<()> {
    let mut done: Vec<Move> = Vec::new();
    let run = |done: &mut Vec<Move>| -> Result<()> {
        let mut second = Vec::new();
        for (n, m) in plan.iter().enumerate().filter(|(_, m)| m.from != m.to) {
            let tmp = m.from.with_file_name(format!(".superdock-{}-{n}.tmp", std::process::id()));
            fs::rename(&m.from, &tmp)?;
            done.push(Move { from: m.from.clone(), to: tmp.clone() });
            second.push(Move { from: tmp, to: m.to.clone() });
        }
        for m in second {
            if m.to.exists() {
                return Err(format!("{} already exists", m.to.display()).into());
            }
            fs::rename(&m.from, &m.to)?;
            done.push(m);
        }
        Ok(())
    };
    run(&mut done).inspect_err(|_| {
        for m in done.iter().rev() {
            let _ = fs::rename(&m.to, &m.from);
        }
    })
}

/* ---------- tidy ---------- */

pub fn kind(path: &Path) -> &'static str {
    match path.extension().unwrap_or_default().to_string_lossy().to_lowercase().as_str() {
        "png" | "jpg" | "jpeg" | "webp" | "gif" | "bmp" | "heic" | "avif" | "tif" | "tiff" | "svg" | "ico" => "Pictures",
        "pdf" | "doc" | "docx" | "xls" | "xlsx" | "csv" | "tsv" | "ppt" | "pptx" | "txt" | "md" | "epub" | "odt" | "rtf" => {
            "Documents"
        }
        "mp4" | "mov" | "mkv" | "webm" | "avi" | "wmv" => "Videos",
        "mp3" | "wav" | "m4a" | "flac" | "ogg" | "aac" | "wma" => "Music",
        "zip" | "rar" | "7z" | "tar" | "gz" => "Archives",
        "exe" | "msi" | "msix" | "appx" => "Installers",
        _ => "Other",
    }
}

/// Only loose files are sorted. Folders, hidden files, shortcuts and unfinished downloads stay where they are.
pub fn tidy_plan(dir: &Path) -> Result<BTreeMap<&'static str, Vec<PathBuf>>> {
    let mut out: BTreeMap<_, Vec<_>> = BTreeMap::new();
    for e in fs::read_dir(dir)? {
        let e = e?;
        let p = e.path();
        let name = e.file_name().to_string_lossy().to_lowercase();
        let skip = name.starts_with('.')
            || [".lnk", ".url", ".ini", ".tmp", ".part", ".crdownload", ".download"].iter().any(|x| name.ends_with(x));
        if e.file_type()?.is_file() && !skip && !hidden(&p) {
            out.entry(kind(&p)).or_default().push(p);
        }
    }
    Ok(out)
}

#[cfg(windows)]
fn hidden(p: &Path) -> bool {
    use std::os::windows::fs::MetadataExt;
    fs::metadata(p).is_ok_and(|m| m.file_attributes() & 0x6 != 0) // hidden or system
}
#[cfg(not(windows))]
fn hidden(_: &Path) -> bool {
    false
}

/// Returns what was moved, also when a later file fails, so that all of it can be undone.
pub fn tidy(dir: &Path, progress: Progress) -> Result<(Vec<Move>, Vec<String>)> {
    let plan = tidy_plan(dir)?;
    let all: usize = plan.values().map(Vec::len).sum();
    let (mut moved, mut failed) = (Vec::new(), Vec::new());
    for (k, files) in plan {
        let folder = dir.join(k);
        fs::create_dir_all(&folder)?;
        for from in files {
            if !progress((moved.len() + failed.len()) as f32 / all.max(1) as f32) {
                return Ok((moved, failed));
            }
            let name = from.file_name().unwrap_or_default().to_string_lossy().into_owned();
            let to = free_path(&folder, &name);
            match move_file(&from, &to) {
                Ok(()) => moved.push(Move { from, to }),
                Err(_) => failed.push(name),
            }
        }
    }
    Ok((moved, failed))
}

/* ---------- sizes ---------- */

/// Bytes inside a folder. Folders without access count as empty.
pub fn folder_size(dir: &Path, go: &dyn Fn() -> bool) -> u64 {
    let mut n = 0;
    visit(dir, &mut || go(), &mut |e| n += e.metadata().map_or(0, |m| m.len()));
    n
}

/// Writes a whole file or nothing: a crash never leaves half of one behind.
pub fn write_whole(path: &Path, data: &[u8]) -> Result<()> {
    let part = path.with_file_name(format!("{}.part", path.file_name().unwrap_or_default().to_string_lossy()));
    let mut f = File::create(&part)?;
    f.write_all(data)?;
    f.sync_all()?;
    drop(f);
    Ok(fs::rename(&part, path)?)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn yes(_: f32) -> bool {
        true
    }
    fn put(d: &Path, n: &str, t: &str) -> PathBuf {
        let p = d.join(n);
        fs::write(&p, t).unwrap();
        p
    }

    #[test]
    fn zip_there_and_back_keeps_everything() {
        let d = tempfile::tempdir().unwrap();
        let a = put(d.path(), "a.txt", "one");
        let sub = d.path().join("sub");
        fs::create_dir(&sub).unwrap();
        put(&sub, "a.txt", "two");
        let z = zip(&[a.clone(), sub.join("a.txt"), sub], &d.path().join("x.zip"), &mut yes).unwrap();
        let o = unzip(&z, &d.path().join("out"), 1 << 20, &mut yes).unwrap();
        assert_eq!(fs::read_to_string(o.join("a.txt")).unwrap(), "one");
        assert_eq!(fs::read_to_string(o.join("2 a.txt")).unwrap(), "two");
        assert_eq!(fs::read_to_string(o.join("sub/a.txt")).unwrap(), "two");
    }

    #[test]
    fn unzip_refuses_escapes_and_bombs_and_leaves_nothing() {
        let d = tempfile::tempdir().unwrap();
        let make = |name: &str, n: usize| {
            let p = d.path().join("bad.zip");
            let mut z = ::zip::ZipWriter::new(File::create(&p).unwrap());
            z.start_file(name, ::zip::write::SimpleFileOptions::default()).unwrap();
            z.write_all(&vec![0; n]).unwrap();
            z.finish().unwrap();
            p
        };
        let out = d.path().join("out");
        for bad in ["../evil.txt", "..\\evil.txt", "/evil.txt", "C:\\evil.txt", "a/../../evil.txt", "x:stream"] {
            assert!(unzip(&make(bad, 1), &out, 100, &mut yes).is_err(), "{bad}");
            assert!(!out.exists() && !d.path().join("evil.txt").exists());
        }
        assert!(unzip(&make("ok.txt", 5000), &out, 100, &mut yes).is_err() && !out.exists());
    }

    #[test]
    fn cancelling_leaves_no_archive() {
        let d = tempfile::tempdir().unwrap();
        let a = put(d.path(), "a.txt", "one");
        let e = zip(&[a], &d.path().join("x.zip"), &mut |_| false).unwrap_err();
        assert_eq!(e.0, crate::CANCELLED);
        assert_eq!(fs::read_dir(d.path()).unwrap().count(), 1);
    }

    #[test]
    fn duplicates_compare_contents() {
        let d = tempfile::tempdir().unwrap();
        put(d.path(), "a", "same");
        put(d.path(), "b", "same");
        put(d.path(), "c", "diff");
        // the same start but another end, longer than the first quick look
        put(d.path(), "d", &("x".repeat(70_000) + "1"));
        put(d.path(), "e", &("x".repeat(70_000) + "2"));
        let g = duplicates(&[d.path().into(), d.path().join("gone")], &mut yes).unwrap();
        assert_eq!((g.len(), g[0].len()), (1, 2));
    }

    #[test]
    fn largest_adds_up_folders_and_keeps_the_biggest_files() {
        let d = tempfile::tempdir().unwrap();
        put(d.path(), "a", "12345");
        fs::create_dir_all(d.path().join("sub/deep")).unwrap();
        put(&d.path().join("sub"), "b", "123");
        put(&d.path().join("sub/deep"), "c", "1234567");
        let s = largest(d.path(), 2, &mut yes).unwrap();
        assert_eq!((s.total, folder_size(d.path(), &|| true)), (15, 15));
        assert_eq!(s.inside.iter().map(|x| x.size).collect::<Vec<_>>(), [10, 5]);
        assert_eq!(s.files.iter().map(|x| x.size).collect::<Vec<_>>(), [7, 5]);
        assert!(largest(d.path(), 2, &mut |_| false).is_err());
    }

    #[test]
    fn rename_can_swap_and_never_overwrites() {
        let d = tempfile::tempdir().unwrap();
        let (a, b) = (put(d.path(), "2.txt", "A"), put(d.path(), "1.txt", "B"));
        let plan = rename_plan(&[a, b], "{n}").unwrap();
        rename(&plan).unwrap();
        assert_eq!(fs::read_to_string(d.path().join("1.txt")).unwrap(), "A");
        assert_eq!(fs::read_to_string(d.path().join("2.txt")).unwrap(), "B");
        let c = put(d.path(), "c.txt", "C");
        let two = rename_plan(&[c.clone(), c.with_file_name("d{n}.txt")], "{nnn} {name}").unwrap();
        assert!(two[0].to.ends_with("001 c.txt") && two[1].to.ends_with("002 d{n}.txt"));
        assert!(rename_plan(std::slice::from_ref(&c), "1").is_err());
        assert!(rename_plan(&[c], "a/b").is_err());
        assert_eq!(undo(&plan[..0]).unwrap(), 0);
    }

    #[test]
    fn tidy_moves_and_undo_restores() {
        let d = tempfile::tempdir().unwrap();
        put(d.path(), "a.jpg", "1");
        put(d.path(), "b.pdf", "2");
        put(d.path(), "c.crdownload", "3");
        fs::create_dir(d.path().join("Pictures")).unwrap();
        put(&d.path().join("Pictures"), "a.jpg", "old");
        let (moved, failed) = tidy(d.path(), &mut yes).unwrap();
        assert_eq!((moved.len(), failed.len()), (2, 0));
        assert_eq!(fs::read_to_string(d.path().join("Pictures/a.jpg")).unwrap(), "old");
        assert!(d.path().join("Pictures/a (2).jpg").exists() && d.path().join("c.crdownload").exists());
        assert_eq!(undo(&moved).unwrap(), 2);
        assert!(d.path().join("a.jpg").exists() && d.path().join("b.pdf").exists());
    }

    #[test]
    fn names() {
        for bad in ["", "a/b", "nul", "COM1.txt", "a.", "a:b", "x\u{0}"] {
            assert!(check_name(bad).is_err(), "{bad}");
        }
        assert!(check_name("Straße 1.txt").is_ok() && check_name("company.txt").is_ok());
    }
}

//! Drives, the Recycle Bin, and watching folders for new files.

use crate::{from_wide, h, wide, Result};
use serde::Serialize;
use std::path::{Path, PathBuf};
use windows::core::PCWSTR;
use windows::Win32::Foundation::*;
use windows::Win32::Storage::FileSystem::*;
use windows::Win32::System::Ioctl::{FSCTL_DISMOUNT_VOLUME, FSCTL_LOCK_VOLUME, IOCTL_STORAGE_EJECT_MEDIA};
use windows::Win32::System::IO::DeviceIoControl;
use windows::Win32::UI::Shell::*;

#[derive(Serialize, Clone, PartialEq)]
pub struct Drive {
    pub root: String,
    pub name: String,
    pub removable: bool,
    pub free: u64,
    pub total: u64,
}

pub fn space(root: &str) -> Result<(u64, u64)> {
    let (mut free, mut total) = (0, 0);
    unsafe { GetDiskFreeSpaceExW(&h(root), Some(&mut free), Some(&mut total), None)? };
    Ok((free, total))
}

pub fn list() -> Vec<Drive> {
    let bits = unsafe { GetLogicalDrives() };
    let one = |n: u32| {
        let root = format!("{}:\\", (b'A' + n as u8) as char);
        let kind = unsafe { GetDriveTypeW(&h(&root)) };
        if kind != 2 && kind != 3 {
            return None; // network and disc drives can take long to answer
        }
        let (free, total) = space(&root).ok()?;
        let mut b = [0u16; 128];
        unsafe {
            let _ = GetVolumeInformationW(&h(&root), Some(&mut b), None, None, None, None);
        }
        let name = from_wide(&b);
        let name = if name.is_empty() {
            if kind == 2 {
                "USB drive".into()
            } else {
                "Local disk".into()
            }
        } else {
            name
        };
        Some(Drive { root, name, removable: kind == 2, free, total })
    };
    (0..26).filter(|n| bits & 1 << n != 0).filter_map(one).collect()
}

/// Locks the drive first, so a drive with files in use is never cut off.
pub fn eject(root: &str) -> Result<()> {
    let d = list().into_iter().find(|d| d.root == root && d.removable).ok_or("That drive is gone")?;
    unsafe {
        let access = GENERIC_READ.0 | GENERIC_WRITE.0;
        let name = h(&format!("\\\\.\\{}", &d.root[..2]));
        let v = CreateFileW(
            &name,
            access,
            FILE_SHARE_READ | FILE_SHARE_WRITE,
            None,
            OPEN_EXISTING,
            FILE_FLAGS_AND_ATTRIBUTES(0),
            None,
        )?;
        let ask = |code| DeviceIoControl(v, code, None, 0, None, 0, None, None);
        let r = ask(FSCTL_LOCK_VOLUME)
            .map_err(|_| format!("{} is in use. Close its files first", d.name))
            .and_then(|_| ask(FSCTL_DISMOUNT_VOLUME).and_then(|_| ask(IOCTL_STORAGE_EJECT_MEDIA)).map_err(|e| e.message()));
        let _ = CloseHandle(v);
        Ok(r?)
    }
}

/// Moves files to the Recycle Bin. Nothing is ever deleted for good.
pub fn recycle(paths: &[PathBuf]) -> Result<()> {
    if paths.is_empty() {
        return Ok(());
    }
    if let Some(p) = paths.iter().find(|p| !p.is_absolute() || !p.exists()) {
        return Err(format!("{} is not there anymore", p.display()).into());
    }
    let mut from: Vec<u16> = paths.iter().flat_map(wide).collect();
    from.push(0);
    let mut op = SHFILEOPSTRUCTW {
        wFunc: FO_DELETE,
        pFrom: PCWSTR(from.as_ptr()),
        // the warning keeps Windows from quietly deleting what the bin cannot hold
        fFlags: (FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_SILENT | FOF_WANTNUKEWARNING).0 as u16,
        ..Default::default()
    };
    let r = unsafe { SHFileOperationW(&mut op) };
    if r != 0 || op.fAnyOperationsAborted.as_bool() {
        return Err("Some files could not be moved to the Recycle Bin. They may be in use".into());
    }
    Ok(())
}
/// Files in the bin and their size.
pub fn bin() -> Result<(i64, i64)> {
    let mut i = SHQUERYRBINFO { cbSize: size_of::<SHQUERYRBINFO>() as u32, ..Default::default() };
    unsafe { SHQueryRecycleBinW(PCWSTR::null(), &mut i)? };
    Ok((i.i64NumItems, i.i64Size))
}
pub fn empty_bin() -> Result<()> {
    if bin()?.0 == 0 {
        return Ok(());
    }
    Ok(unsafe { SHEmptyRecycleBinW(None, PCWSTR::null(), SHERB_NOCONFIRMATION | SHERB_NOPROGRESSUI | SHERB_NOSOUND)? })
}

#[derive(Debug, Clone)]
pub enum Change {
    Added(PathBuf),
    Renamed(PathBuf, PathBuf),
    Removed(PathBuf),
    /// Written to. Only `watch_all` reports this.
    Changed(PathBuf),
    /// More happened than Windows could list, so the folder has to be looked at again.
    Lost,
}

/// Reports changes directly in this folder until the returned stop is dropped.
pub struct Watch(HANDLE);
unsafe impl Send for Watch {}
impl Drop for Watch {
    fn drop(&mut self) {
        unsafe {
            let _ = windows::Win32::System::IO::CancelIoEx(self.0, None);
        }
    }
}
pub fn watch(dir: &Path, f: impl Fn(Change) + Send + 'static) -> Result<Watch> {
    watch_as(dir, false, f)
}
/// Reports changes in this folder and everything below it, writes too.
pub fn watch_all(dir: &Path, f: impl Fn(Change) + Send + 'static) -> Result<Watch> {
    watch_as(dir, true, f)
}
fn watch_as(dir: &Path, deep: bool, f: impl Fn(Change) + Send + 'static) -> Result<Watch> {
    let share = FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE;
    let name = h(&dir.to_string_lossy());
    let d = unsafe { CreateFileW(&name, FILE_LIST_DIRECTORY.0, share, None, OPEN_EXISTING, FILE_FLAG_BACKUP_SEMANTICS, None)? };
    let (raw, dir) = (d.0 as isize, dir.to_path_buf());
    std::thread::Builder::new().name("folder".into()).stack_size(256 * 1024).spawn(move || unsafe {
        let d = HANDLE(raw as _);
        let mut b = vec![0u32; 8192];
        let mut old = None;
        let mut what = FILE_NOTIFY_CHANGE_FILE_NAME;
        if deep {
            what |= FILE_NOTIFY_CHANGE_DIR_NAME | FILE_NOTIFY_CHANGE_LAST_WRITE | FILE_NOTIFY_CHANGE_SIZE;
        }
        loop {
            let mut n = 0;
            if ReadDirectoryChangesW(d, b.as_mut_ptr() as _, 32_768, deep, what, Some(&mut n), None, None).is_err() {
                break;
            }
            if n == 0 {
                f(Change::Lost);
            }
            let base = b.as_ptr() as *const u8;
            let mut at = 0usize;
            while n > 0 && at + 12 < n as usize {
                let i = &*(base.add(at) as *const FILE_NOTIFY_INFORMATION);
                let name = std::slice::from_raw_parts(i.FileName.as_ptr(), i.FileNameLength as usize / 2);
                let p = dir.join(String::from_utf16_lossy(name));
                match i.Action {
                    FILE_ACTION_ADDED => f(Change::Added(p)),
                    FILE_ACTION_REMOVED => f(Change::Removed(p)),
                    FILE_ACTION_MODIFIED => f(Change::Changed(p)),
                    FILE_ACTION_RENAMED_OLD_NAME => old = Some(p),
                    FILE_ACTION_RENAMED_NEW_NAME => {
                        if let Some(o) = old.take() {
                            f(Change::Renamed(o, p));
                        }
                    }
                    _ => {}
                }
                if i.NextEntryOffset == 0 {
                    break;
                }
                at += i.NextEntryOffset as usize;
            }
        }
        let _ = CloseHandle(d);
    })?;
    Ok(Watch(d))
}

/// A folder every person has, such as Downloads.
pub fn known(which: &str) -> Result<PathBuf> {
    let id = match which {
        "downloads" => FOLDERID_Downloads,
        "pictures" => FOLDERID_Pictures,
        "videos" => FOLDERID_Videos,
        "music" => FOLDERID_Music,
        "documents" => FOLDERID_Documents,
        "desktop" => FOLDERID_Desktop,
        "screenshots" => FOLDERID_Screenshots,
        "local" => FOLDERID_LocalAppData,
        _ => return Err("That folder is not known".into()),
    };
    let p = unsafe { crate::taken(SHGetKnownFolderPath(&id, KF_FLAG_CREATE, None)?) };
    Ok(p.into())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn watching_sees_new_and_renamed_files() {
        let d = std::env::temp_dir().join(format!("sd-watch-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        let (tx, rx) = std::sync::mpsc::channel();
        let w = watch(&d, move |c| drop(tx.send(c))).unwrap();
        std::thread::sleep(std::time::Duration::from_millis(100));
        std::fs::write(d.join("a.part"), "x").unwrap();
        std::fs::rename(d.join("a.part"), d.join("a.txt")).unwrap();
        let wait = || rx.recv_timeout(std::time::Duration::from_secs(5)).unwrap();
        assert!(matches!(wait(), Change::Added(p) if p.ends_with("a.part")));
        assert!(matches!(wait(), Change::Renamed(_, p) if p.ends_with("a.txt")));
        drop(w);
        std::fs::remove_dir_all(&d).unwrap();
    }
    #[test]
    fn watching_a_tree_sees_writes_deep_inside() {
        let d = std::env::temp_dir().join(format!("sd-tree-{}", std::process::id()));
        std::fs::create_dir_all(d.join("a/b")).unwrap();
        let (tx, rx) = std::sync::mpsc::channel();
        let w = watch_all(&d, move |c| drop(tx.send(c))).unwrap();
        std::thread::sleep(std::time::Duration::from_millis(100));
        std::fs::write(d.join("a/b/x.txt"), "x").unwrap();
        let end = std::time::Instant::now() + std::time::Duration::from_secs(5);
        let mut seen = false;
        while !seen && std::time::Instant::now() < end {
            seen = matches!(rx.recv_timeout(std::time::Duration::from_secs(1)), Ok(Change::Changed(p)) if p.ends_with("a\\b\\x.txt"));
        }
        assert!(seen);
        drop(w);
        std::fs::remove_dir_all(&d).unwrap();
    }
    #[test]
    fn drives_and_folders_are_real() {
        assert!(list().iter().any(|d| d.root == "C:\\" && d.total > d.free));
        assert!(known("downloads").unwrap().is_absolute() && known("nope").is_err());
        assert!(eject("C:\\").is_err() && recycle(&["relative".into()]).is_err());
    }
}

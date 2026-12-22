//! Installed apps: finding, starting, their icons, and removing them with their own uninstaller.

use crate::{clipboard::item_path, com, h, quiet, registry as reg, taken, Error, Result};
use serde::Serialize;
use std::path::{Path, PathBuf};
use windows::core::{w, Interface, PCWSTR};
use windows::Win32::Foundation::*;
use windows::Win32::Graphics::Gdi::*;
use windows::Win32::System::Com::*;
use windows::Win32::UI::Shell::*;
use windows::Win32::UI::WindowsAndMessaging::*;

#[derive(Serialize, Clone, Debug)]
pub struct App {
    pub name: String,
    /// What Windows uses to start it. Works for classic and store apps.
    pub id: String,
}

/// Everything in the Start menu.
pub fn list() -> Result<Vec<App>> {
    com();
    unsafe {
        let all: IShellItem = SHCreateItemFromParsingName(w!("shell:AppsFolder"), None)?;
        let items: IEnumShellItems = all.BindToHandler(None, &BHID_EnumItems)?;
        let mut out = Vec::new();
        loop {
            let mut i = [None];
            if items.Next(&mut i, None).is_err() {
                break;
            }
            let Some(i) = i[0].take() else { break };
            let (Ok(name), Ok(id)) = (i.GetDisplayName(SIGDN_NORMALDISPLAY), i.GetDisplayName(SIGDN_PARENTRELATIVEPARSING))
            else {
                continue;
            };
            let (name, id) = (taken(name), taken(id));
            if !name.is_empty() && !id.starts_with("http") {
                out.push(App { name, id });
            }
        }
        out.sort_by_key(|a| a.name.to_lowercase());
        Ok(out)
    }
}

fn shell_open(target: &str, args: &str, verb: PCWSTR) -> Result<()> {
    com();
    let (t, a) = (h(target), h(args));
    let mut i = SHELLEXECUTEINFOW {
        cbSize: size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_NOASYNC | SEE_MASK_FLAG_NO_UI,
        lpVerb: verb,
        lpFile: PCWSTR(t.as_ptr()),
        lpParameters: if args.is_empty() { PCWSTR::null() } else { PCWSTR(a.as_ptr()) },
        nShow: SW_SHOWNORMAL.0,
        ..Default::default()
    };
    unsafe {
        ShellExecuteExW(&mut i).map_err(|e| match e.code() {
            c if c == ERROR_CANCELLED.to_hresult() => Error("You said no to the Windows question".into()),
            _ => e.into(),
        })
    }
}

/// Starts an app from `list`.
pub fn start(id: &str) -> Result<()> {
    if id.is_empty() || id.contains(['\0', '\n']) {
        return Err("That app is not known".into());
    }
    shell_open(&format!("shell:AppsFolder\\{id}"), "", PCWSTR::null())
}
/// Opens a file or folder with its usual app.
pub fn open(path: &Path) -> Result<()> {
    if !path.is_absolute() || !path.exists() {
        return Err(format!("{} is not there anymore", path.display()).into());
    }
    shell_open(&path.to_string_lossy(), "", PCWSTR::null())
}
/// Opens a web page in the person's browser. Other kinds of links are refused.
pub fn open_link(url: &str) -> Result<()> {
    if !(url.starts_with("https://") || url.starts_with("http://")) || url.contains(['"', ' ', '\n']) {
        return Err("Only web links can be opened".into());
    }
    shell_open(url, "", PCWSTR::null())
}
/// Shows a file selected in File Explorer.
pub fn reveal(path: &Path) -> Result<()> {
    if !path.exists() {
        return Err(format!("{} is not there anymore", path.display()).into());
    }
    com();
    unsafe {
        let mut id = std::ptr::null_mut();
        SHParseDisplayName(&h(&path.to_string_lossy()), None, &mut id, 0, None)?;
        let r = SHOpenFolderAndSelectItems(id, None, 0);
        CoTaskMemFree(Some(id as _));
        Ok(r?)
    }
}
/// The Windows window for choosing another app for this file.
pub fn open_with(path: &Path) -> Result<()> {
    if !path.exists() {
        return Err("That file is not there anymore".into());
    }
    quiet("rundll32.exe").arg("shell32.dll,OpenAs_RunDLL").arg(path).spawn()?;
    Ok(())
}

pub struct Pixels {
    pub w: u32,
    pub h: u32,
    pub rgba: Vec<u8>,
}

/// The icon or thumbnail of a file, or of an app when `target` is an id from `list`.
pub fn icon(target: &str, size: i32, thumbnail: bool) -> Result<Pixels> {
    com();
    let name = if Path::new(target).is_absolute() { target.to_string() } else { format!("shell:AppsFolder\\{target}") };
    unsafe {
        let f: IShellItemImageFactory = SHCreateItemFromParsingName(&h(&name), None)?;
        let how = if thumbnail { SIIGBF_BIGGERSIZEOK } else { SIIGBF_ICONONLY };
        let b = f.GetImage(SIZE { cx: size, cy: size }, how)?;
        let r = pixels(b);
        let _ = DeleteObject(b.into());
        r
    }
}
pub(crate) unsafe fn pixels(b: HBITMAP) -> Result<Pixels> {
    let mut i = BITMAP::default();
    if GetObjectW(b.into(), size_of::<BITMAP>() as i32, Some(&mut i as *mut _ as _)) == 0 {
        return Err("Windows gave no picture".into());
    }
    let (w, ht) = (i.bmWidth, i.bmHeight.abs());
    let mut head = BITMAPINFO::default();
    head.bmiHeader = BITMAPINFOHEADER {
        biSize: size_of::<BITMAPINFOHEADER>() as u32,
        biWidth: w,
        biHeight: -ht,
        biPlanes: 1,
        biBitCount: 32,
        ..Default::default()
    };
    let mut v = vec![0u8; (w * ht * 4) as usize];
    let dc = GetDC(None);
    let n = GetDIBits(dc, b, 0, ht as u32, Some(v.as_mut_ptr() as _), &mut head, DIB_RGB_COLORS);
    ReleaseDC(None, dc);
    if n == 0 {
        return Err("Windows gave no picture".into());
    }
    let solid = v.chunks_exact(4).all(|p| p[3] == 0);
    for p in v.chunks_exact_mut(4) {
        p.swap(0, 2);
        match p[3] {
            _ if solid => p[3] = 255,
            0 | 255 => {}
            a => p[..3].iter_mut().for_each(|c| *c = (*c as u32 * 255 / a as u32).min(255) as u8),
        }
    }
    Ok(Pixels { w: w as u32, h: ht as u32, rgba: v })
}

/* ---------- removing apps ---------- */

#[derive(Serialize, Clone, Debug)]
pub struct Installed {
    pub key: String,
    pub name: String,
    pub maker: String,
    pub version: String,
    /// In kilobytes, as the app told Windows.
    pub size: u32,
    pub folder: String,
}

const UNINSTALL: [(reg::HKEY, &str); 3] = [
    (reg::USER, "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall"),
    (reg::MACHINE, "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall"),
    (reg::MACHINE, "Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall"),
];

pub fn installed() -> Vec<Installed> {
    let mut out: Vec<Installed> = Vec::new();
    for (n, (root, path)) in UNINSTALL.into_iter().enumerate() {
        for k in reg::keys(root, path) {
            let p = format!("{path}\\{k}");
            let t = |name| reg::text(root, &p, name).unwrap_or_default();
            let name = t("DisplayName");
            let hidden = reg::number(root, &p, "SystemComponent") == Some(1) || !t("ParentKeyName").is_empty();
            if name.is_empty() || hidden || t("UninstallString").is_empty() || out.iter().any(|a| a.name == name) {
                continue;
            }
            let size = reg::number(root, &p, "EstimatedSize").unwrap_or(0);
            out.push(Installed {
                key: format!("{n}:{k}"),
                name,
                maker: t("Publisher"),
                version: t("DisplayVersion"),
                size,
                folder: t("InstallLocation"),
            });
        }
    }
    out.sort_by_key(|a| a.name.to_lowercase());
    out
}

/// Splits a command into its program and the rest, with or without quotes around the program.
fn split(cmd: &str) -> Option<(String, String)> {
    let cmd = cmd.trim();
    if let Some(r) = cmd.strip_prefix('"') {
        let (p, a) = r.split_once('"')?;
        return Some((p.into(), a.trim().into()));
    }
    let end = cmd.to_lowercase().find(".exe").map(|n| n + 4)?;
    Some((cmd.get(..end)?.into(), cmd.get(end..)?.trim().into()))
}

/// Opens the app's own uninstaller. Windows asks for permission when it is needed.
pub fn uninstall(key: &str) -> Result<()> {
    let gone = "That app is not installed anymore";
    let (n, k) = key.split_once(':').ok_or(gone)?;
    let (root, path) = UNINSTALL.get(n.parse::<usize>().unwrap_or(9)).ok_or(gone)?;
    if k.contains('\\') {
        return Err(gone.into());
    }
    let cmd = reg::text(*root, &format!("{path}\\{k}"), "UninstallString").ok_or(gone)?;
    let (program, args) = split(&cmd).ok_or("This app has no uninstaller that can be started")?;
    // /I would open the repair window of the Windows installer
    let args = if program.to_lowercase().ends_with("msiexec.exe") { args.replace("/I{", "/X{") } else { args };
    shell_open(&program, &args, PCWSTR::null())
}

fn letters(s: &str) -> String {
    s.chars().filter(|c| c.is_alphanumeric()).collect::<String>().to_lowercase()
}
/// Folders with exactly this app's name that stayed behind. Only offered once the app itself is gone.
pub fn leftovers(name: &str, folder: &str) -> Vec<PathBuf> {
    let want = letters(name.split(|c: char| c.is_ascii_digit() || c == '(').next().unwrap_or(""));
    if want.len() < 4 || installed().iter().any(|a| a.name == name) {
        return Vec::new();
    }
    let mut out = Vec::new();
    for v in ["APPDATA", "LOCALAPPDATA", "PROGRAMDATA"] {
        let Some(d) = std::env::var_os(v) else { continue };
        for e in std::fs::read_dir(d).into_iter().flatten().flatten() {
            if e.file_type().is_ok_and(|t| t.is_dir()) && letters(&e.file_name().to_string_lossy()) == want {
                out.push(e.path());
            }
        }
    }
    let own = PathBuf::from(folder.trim_matches('"'));
    // a folder this high up would hold other apps too
    if own.is_absolute() && own.components().count() > 3 && own.is_dir() && letters(&own.to_string_lossy()).contains(&want) {
        out.push(own);
    }
    out
}

/// The Windows window for choosing files or a folder.
pub fn choose(owner: isize, folder: bool, many: bool, kinds: Option<(&str, &str)>) -> Result<Vec<PathBuf>> {
    com();
    unsafe {
        let d: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_ALL)?;
        let mut o = d.GetOptions()? | FOS_FORCEFILESYSTEM | FOS_FILEMUSTEXIST;
        if folder {
            o |= FOS_PICKFOLDERS;
        }
        if many {
            o |= FOS_ALLOWMULTISELECT;
        }
        d.SetOptions(o)?;
        let kinds = kinds.map(|(n, k)| (h(n), h(k)));
        if let Some((n, k)) = &kinds {
            d.SetFileTypes(&[Common::COMDLG_FILTERSPEC { pszName: PCWSTR(n.as_ptr()), pszSpec: PCWSTR(k.as_ptr()) }])?;
        }
        if d.Show(Some(crate::wins::hwnd(owner))).is_err() {
            return Ok(Vec::new());
        }
        let r = d.GetResults()?;
        Ok((0..r.GetCount()?).filter_map(|n| item_path(&r.GetItemAt(n).ok()?)).map(PathBuf::from).collect())
    }
}

/// The desktop picture.
pub fn wallpaper() -> Option<PathBuf> {
    let mut b = [0u16; 520];
    unsafe { SystemParametersInfoW(SPI_GETDESKWALLPAPER, 520, Some(b.as_mut_ptr() as _), Default::default()).ok()? };
    Some(PathBuf::from(crate::from_wide(&b))).filter(|p| p.is_file())
}
pub fn set_wallpaper(path: &Path) -> Result<()> {
    if !path.is_file() {
        return Err("That picture is not there anymore".into());
    }
    let p = crate::wide(path);
    let how = SPIF_UPDATEINIFILE | SPIF_SENDCHANGE;
    Ok(unsafe { SystemParametersInfoW(SPI_SETDESKWALLPAPER, 0, Some(p.as_ptr() as _), how)? })
}

/// Creates a Start-menu style shortcut file.
pub fn shortcut(at: &Path, target: &Path, about: &str) -> Result<()> {
    com();
    unsafe {
        let l: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_ALL)?;
        l.SetPath(&h(&target.to_string_lossy()))?;
        l.SetDescription(&h(about))?;
        l.cast::<IPersistFile>()?.Save(&h(&at.to_string_lossy()), true)?;
    }
    Ok(())
}

/// Lets the person drag real files out of a window that already has the mouse button down. Must run on that window's own thread.
pub fn drag(owner: isize, paths: &[PathBuf]) -> Result<bool> {
    use windows::Win32::System::Com::IDataObject;
    use windows::Win32::System::Ole::{OleInitialize, DROPEFFECT, DROPEFFECT_COPY, DROPEFFECT_LINK, DROPEFFECT_NONE};
    use windows::Win32::UI::Shell::{BHID_DataObject, Common::ITEMIDLIST, SHCreateShellItemArrayFromIDLists, SHDoDragDrop};
    unsafe {
        let _ = OleInitialize(None);
        let mut ids: Vec<*const ITEMIDLIST> = Vec::new();
        for p in paths {
            let mut id = std::ptr::null_mut();
            if SHParseDisplayName(&h(&p.to_string_lossy()), None, &mut id, 0, None).is_ok() {
                ids.push(id);
            }
        }
        if ids.is_empty() {
            return Err("Those files are not there anymore".into());
        }
        let all = SHCreateShellItemArrayFromIDLists(&ids);
        for id in ids {
            CoTaskMemFree(Some(id as _));
        }
        let data: IDataObject = all?.BindToHandler(None, &BHID_DataObject)?;
        let how = DROPEFFECT(DROPEFFECT_COPY.0 | DROPEFFECT_LINK.0);
        Ok(SHDoDragDrop(Some(windows::Win32::Foundation::HWND(owner as _)), &data, None, how)? != DROPEFFECT_NONE)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn apps_are_found_with_icons() {
        let a = list().unwrap();
        assert!(a.len() > 5);
        assert!(a.iter().take(10).any(|a| icon(&a.id, 32, false).is_ok_and(|p| p.rgba.iter().any(|b| *b > 0))));
    }
    #[test]
    fn uninstall_commands_are_split() {
        assert_eq!(split("\"C:\\A b\\u.exe\" /S").unwrap(), ("C:\\A b\\u.exe".into(), "/S".into()));
        assert_eq!(split("C:\\A b\\u.exe /S").unwrap(), ("C:\\A b\\u.exe".into(), "/S".into()));
        assert_eq!(split("MsiExec.exe /I{1}").unwrap().1, "/I{1}");
        assert!(split("nothing").is_none());
    }
    #[test]
    fn only_web_links_open() {
        for bad in ["file:///c:/a.exe", "javascript:1", "C:\\a.exe", "https://a b"] {
            assert!(open_link(bad).is_err());
        }
        assert!(start("").is_err() && uninstall("1:..\\x").is_err() && uninstall("zz").is_err());
    }
}

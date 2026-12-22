//! Reading and writing the clipboard, and noticing when it changes.

use crate::{h, taken, wide, wins, Result};
use std::path::PathBuf;
use windows::core::w;
use windows::Win32::Foundation::*;
use windows::Win32::System::DataExchange::*;
use windows::Win32::System::Memory::*;
use windows::Win32::System::Ole::{CF_DIB, CF_HDROP, CF_UNICODETEXT};
use windows::Win32::UI::Shell::{DragQueryFileW, DROPFILES, HDROP};
use windows::Win32::UI::WindowsAndMessaging::*;

pub enum Clip {
    Text(String),
    Files(Vec<PathBuf>),
    /// A bitmap file.
    Picture(Vec<u8>),
}

struct Open;
impl Drop for Open {
    fn drop(&mut self) {
        unsafe {
            let _ = CloseClipboard();
        }
    }
}
fn open() -> Result<Open> {
    for _ in 0..20 {
        if unsafe { OpenClipboard(None) }.is_ok() {
            return Ok(Open);
        }
        std::thread::sleep(std::time::Duration::from_millis(15)); // another app holds it for a moment
    }
    Err("Another app is using the clipboard. Try again".into())
}

/// Password managers mark what they copy. SuperDock keeps none of that.
fn is_private() -> bool {
    let has = |n: &str| unsafe { IsClipboardFormatAvailable(RegisterClipboardFormatW(&h(n))).is_ok() };
    if has("ExcludeClipboardContentFromMonitorProcessing") || has("Clipboard Viewer Ignore") {
        return true;
    }
    unsafe {
        let f = RegisterClipboardFormatW(w!("CanIncludeInClipboardHistory"));
        bytes(f).is_some_and(|b| b.starts_with(&[0, 0, 0, 0]))
    }
}
unsafe fn bytes(format: u32) -> Option<Vec<u8>> {
    let g = HGLOBAL(GetClipboardData(format).ok()?.0);
    let p = GlobalLock(g) as *const u8;
    if p.is_null() {
        return None;
    }
    let b = std::slice::from_raw_parts(p, GlobalSize(g)).to_vec();
    let _ = GlobalUnlock(g);
    Some(b)
}

pub fn read() -> Result<Option<Clip>> {
    let _open = open()?;
    unsafe {
        if is_private() {
            return Ok(None);
        }
        if let Ok(d) = GetClipboardData(CF_HDROP.0 as u32) {
            let d = HDROP(d.0);
            let one = |n| {
                let mut b = [0u16; 1024];
                let len = DragQueryFileW(d, n, Some(&mut b)) as usize;
                PathBuf::from(String::from_utf16_lossy(&b[..len]))
            };
            return Ok(Some(Clip::Files((0..DragQueryFileW(d, u32::MAX, None)).map(one).collect())));
        }
        if let Some(b) = bytes(CF_UNICODETEXT.0 as u32) {
            let t = crate::from_wide(&b.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect::<Vec<_>>());
            return Ok((!t.is_empty()).then_some(Clip::Text(t)));
        }
        Ok(bytes(CF_DIB.0 as u32).and_then(bitmap).map(Clip::Picture))
    }
}
/// The clipboard leaves out the first 14 bytes of a bitmap file.
fn bitmap(dib: Vec<u8>) -> Option<Vec<u8>> {
    let n = |at: usize| Some(u32::from_le_bytes(dib.get(at..at + 4)?.try_into().ok()?));
    let (head, bits, pack, used) = (n(0)?, u16::from_le_bytes(dib.get(14..16)?.try_into().ok()?), n(16)?, n(32)?);
    let colours = if used > 0 {
        used
    } else if bits <= 8 {
        1 << bits
    } else {
        0
    };
    let masks = if head == 40 && pack == 3 { 12 } else { 0 };
    let start = 14u32.checked_add(head)?.checked_add(masks)?.checked_add(colours.checked_mul(4)?)?;
    let mut f = b"BM".to_vec();
    f.extend((14 + dib.len() as u32).to_le_bytes());
    f.extend([0; 4]);
    f.extend(start.to_le_bytes());
    f.extend(dib);
    Some(f)
}

unsafe fn put(format: u32, data: &[u8]) -> Result<()> {
    let g = GlobalAlloc(GMEM_MOVEABLE, data.len())?;
    let p = GlobalLock(g) as *mut u8;
    std::ptr::copy_nonoverlapping(data.as_ptr(), p, data.len());
    let _ = GlobalUnlock(g);
    if let Err(e) = SetClipboardData(format, Some(HANDLE(g.0))) {
        let _ = GlobalFree(Some(g));
        return Err(e.into());
    }
    Ok(())
}
fn as_bytes(w: &[u16]) -> Vec<u8> {
    w.iter().flat_map(|c| c.to_le_bytes()).collect()
}

/// `private` keeps it out of clipboard histories, for passwords.
pub fn write_text(text: &str, private: bool) -> Result<()> {
    let _open = open()?;
    unsafe {
        EmptyClipboard()?;
        put(CF_UNICODETEXT.0 as u32, &as_bytes(&wide(text)))?;
        if private {
            put(RegisterClipboardFormatW(w!("ExcludeClipboardContentFromMonitorProcessing")), &[0; 4])?;
            put(RegisterClipboardFormatW(w!("CanIncludeInClipboardHistory")), &[0; 4])?;
            put(RegisterClipboardFormatW(w!("CanUploadToCloudClipboard")), &[0; 4])?;
        }
    }
    Ok(())
}
/// Takes a 32-bit bitmap file, plus the same picture as PNG for apps that keep transparency.
pub fn write_picture(bmp: &[u8], png: &[u8]) -> Result<()> {
    if bmp.len() < 54 {
        return Err("That is not a picture".into());
    }
    let _open = open()?;
    unsafe {
        EmptyClipboard()?;
        put(RegisterClipboardFormatW(w!("PNG")), png)?;
        put(CF_DIB.0 as u32, &bmp[14..])
    }
}
pub fn write_files(paths: &[PathBuf]) -> Result<()> {
    let head = DROPFILES { pFiles: size_of::<DROPFILES>() as u32, fWide: true.into(), ..Default::default() };
    let mut b = unsafe { std::slice::from_raw_parts(&head as *const _ as *const u8, size_of::<DROPFILES>()) }.to_vec();
    for p in paths {
        b.extend(as_bytes(&wide(p)));
    }
    b.extend([0, 0]);
    let _open = open()?;
    unsafe {
        EmptyClipboard()?;
        put(CF_HDROP.0 as u32, &b)
    }
}
pub fn clear() -> Result<()> {
    let _open = open()?;
    Ok(unsafe { EmptyClipboard()? })
}
/// Changes each time anything is copied.
pub fn stamp() -> u32 {
    unsafe { GetClipboardSequenceNumber() }
}

/// Calls back after each copy, with the name of the app that owns it.
pub fn listen(f: impl Fn(String) + Send + 'static) {
    std::thread::spawn(move || unsafe {
        let none = WINDOW_STYLE(0);
        let made =
            CreateWindowExW(WINDOW_EX_STYLE(0), w!("STATIC"), None, none, 0, 0, 0, 0, Some(HWND_MESSAGE), None, None, None);
        let Ok(win) = made else { return };
        if let Err(e) = AddClipboardFormatListener(win) {
            tracing::error!(error = %e, "clipboard listener");
            return;
        }
        let mut m = MSG::default();
        while GetMessageW(&mut m, None, 0, 0).as_bool() {
            if m.message == WM_CLIPBOARDUPDATE {
                let owner = GetClipboardOwner().map(|o| wins::about(o.0 as isize).app).unwrap_or_default();
                f(owner);
            }
            DispatchMessageW(&m);
        }
    });
}

/// Encrypts for this Windows account on this PC only.
pub fn protect(data: &[u8]) -> Result<Vec<u8>> {
    use windows::Win32::Security::Cryptography::*;
    unsafe {
        let i = CRYPT_INTEGER_BLOB { cbData: data.len() as u32, pbData: data.as_ptr() as _ };
        let mut o = CRYPT_INTEGER_BLOB::default();
        CryptProtectData(&i, w!("SuperDock"), None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut o)?;
        Ok(blob(o))
    }
}
pub fn unprotect(data: &[u8]) -> Result<Vec<u8>> {
    use windows::Win32::Security::Cryptography::*;
    unsafe {
        let i = CRYPT_INTEGER_BLOB { cbData: data.len() as u32, pbData: data.as_ptr() as _ };
        let mut o = CRYPT_INTEGER_BLOB::default();
        CryptUnprotectData(&i, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut o)
            .map_err(|_| "This was saved by another Windows account or PC, so it cannot be opened here")?;
        Ok(blob(o))
    }
}
unsafe fn blob(o: windows::Win32::Security::Cryptography::CRYPT_INTEGER_BLOB) -> Vec<u8> {
    let v = std::slice::from_raw_parts(o.pbData, o.cbData as usize).to_vec();
    let _ = LocalFree(Some(HLOCAL(o.pbData as _)));
    v
}

/// The path a shell item stands for.
pub(crate) unsafe fn item_path(i: &windows::Win32::UI::Shell::IShellItem) -> Option<String> {
    Some(taken(i.GetDisplayName(windows::Win32::UI::Shell::SIGDN_FILESYSPATH).ok()?))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn protected_data_opens_again_and_is_not_readable() {
        let p = protect(b"card 4242").unwrap();
        assert!(!p.windows(4).any(|w| w == b"4242"));
        assert_eq!(unprotect(&p).unwrap(), b"card 4242");
        assert!(unprotect(b"broken").is_err());
    }
    #[test]
    fn bitmap_header_points_at_the_pixels() {
        let mut d = vec![0u8; 44];
        d[0] = 40;
        d[14] = 32;
        assert_eq!(&bitmap(d).unwrap()[..14], [b'B', b'M', 58, 0, 0, 0, 0, 0, 0, 0, 54, 0, 0, 0]);
        assert!(bitmap(vec![1, 2]).is_none());
    }
}

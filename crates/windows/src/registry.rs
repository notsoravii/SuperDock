//! Small typed access to the registry. Writes go to the current user's part only.

use crate::{from_wide, h, Result};
use windows::core::PWSTR;
use windows::Win32::System::Registry::*;

pub use windows::Win32::System::Registry::{HKEY, HKEY_CURRENT_USER as USER, HKEY_LOCAL_MACHINE as MACHINE};

struct Key(HKEY);
impl Drop for Key {
    fn drop(&mut self) {
        unsafe {
            let _ = RegCloseKey(self.0);
        }
    }
}
fn open(root: HKEY, path: &str) -> Option<Key> {
    let mut k = HKEY::default();
    unsafe { RegOpenKeyExW(root, &h(path), None, KEY_READ, &mut k) }.ok().ok()?;
    Some(Key(k))
}

fn raw(root: HKEY, path: &str, name: &str, kind: REG_ROUTINE_FLAGS) -> Option<Vec<u8>> {
    let (p, n) = (h(path), h(name));
    let mut size = 0;
    unsafe {
        RegGetValueW(root, &p, &n, kind, None, None, Some(&mut size)).ok().ok()?;
        let mut b = vec![0u8; size as usize];
        RegGetValueW(root, &p, &n, kind, None, Some(b.as_mut_ptr() as _), Some(&mut size)).ok().ok()?;
        b.truncate(size as usize);
        Some(b)
    }
}

pub fn text(root: HKEY, path: &str, name: &str) -> Option<String> {
    let b = raw(root, path, name, RRF_RT_REG_SZ)?;
    Some(from_wide(&b.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect::<Vec<_>>()))
}
pub fn number(root: HKEY, path: &str, name: &str) -> Option<u32> {
    Some(u32::from_le_bytes(raw(root, path, name, RRF_RT_REG_DWORD)?.try_into().ok()?))
}
pub fn long(root: HKEY, path: &str, name: &str) -> Option<u64> {
    Some(u64::from_le_bytes(raw(root, path, name, RRF_RT_REG_QWORD)?.try_into().ok()?))
}
pub fn bytes(root: HKEY, path: &str, name: &str) -> Option<Vec<u8>> {
    raw(root, path, name, RRF_RT_REG_BINARY)
}

pub fn keys(root: HKEY, path: &str) -> Vec<String> {
    let Some(k) = open(root, path) else { return Vec::new() };
    let mut out = Vec::new();
    for n in 0.. {
        let mut b = [0u16; 256];
        let mut len = 256;
        let r = unsafe { RegEnumKeyExW(k.0, n, Some(PWSTR(b.as_mut_ptr())), &mut len, None, None, None, None) };
        if r.is_err() {
            break;
        }
        out.push(from_wide(&b[..len as usize]));
    }
    out
}

/// The names of the values in a key.
pub fn names(root: HKEY, path: &str) -> Vec<String> {
    let Some(k) = open(root, path) else { return Vec::new() };
    let mut out = Vec::new();
    for n in 0.. {
        // the longest name Windows allows
        let mut b = vec![0u16; 16_384];
        let mut len = b.len() as u32;
        if unsafe { RegEnumValueW(k.0, n, Some(PWSTR(b.as_mut_ptr())), &mut len, None, None, None, None) }.is_err() {
            break;
        }
        out.push(from_wide(&b[..len as usize]));
    }
    out
}

fn set(path: &str, name: &str, kind: REG_VALUE_TYPE, data: &[u8]) -> Result<()> {
    let r = unsafe { RegSetKeyValueW(USER, &h(path), &h(name), kind.0, Some(data.as_ptr() as _), data.len() as u32) };
    Ok(r.ok()?)
}
pub fn set_text(path: &str, name: &str, v: &str) -> Result<()> {
    set(path, name, REG_SZ, &crate::wide(v).iter().flat_map(|c| c.to_le_bytes()).collect::<Vec<_>>())
}
pub fn set_bytes(path: &str, name: &str, v: &[u8]) -> Result<()> {
    set(path, name, REG_BINARY, v)
}
pub fn set_number(path: &str, name: &str, v: u32) -> Result<()> {
    set(path, name, REG_DWORD, &v.to_le_bytes())
}
pub fn remove(path: &str, name: &str) {
    unsafe {
        let _ = RegDeleteKeyValueW(USER, &h(path), &h(name));
    }
}
/// Removes one of our own keys with everything in it.
pub fn remove_tree(path: &str) {
    unsafe {
        let _ = RegDeleteTreeW(USER, &h(path));
    }
}

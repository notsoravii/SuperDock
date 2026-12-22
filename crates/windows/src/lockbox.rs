//! Encryption with a key made from a PIN. Windows does the work: PBKDF2 with SHA-256 makes the key, AES-256-GCM encrypts.

use crate::Result;
use windows::Win32::Foundation::NTSTATUS;
use windows::Win32::Security::Cryptography::*;

pub type Key = [u8; 32];
const NONCE: usize = 12;
const TAG: usize = 16;

fn ok(s: NTSTATUS) -> Result<()> {
    s.ok().map_err(|_| "Windows could not encrypt or decrypt this".into())
}

pub fn random<const N: usize>() -> Result<[u8; N]> {
    let mut b = [0; N];
    ok(unsafe { BCryptGenRandom(None, &mut b, BCRYPT_USE_SYSTEM_PREFERRED_RNG) })?;
    Ok(b)
}

/// Slow on purpose, so trying every PIN takes long.
pub fn key(pin: &str, salt: &[u8], rounds: u32) -> Result<Key> {
    let mut k = [0; 32];
    ok(unsafe {
        BCryptDeriveKeyPBKDF2(BCRYPT_HMAC_SHA256_ALG_HANDLE, Some(pin.as_bytes()), Some(salt), rounds.into(), &mut k, 0)
    })?;
    Ok(k)
}

struct Handle(BCRYPT_KEY_HANDLE);
impl Drop for Handle {
    fn drop(&mut self) {
        let _ = unsafe { BCryptDestroyKey(self.0) };
    }
}
fn handle(key: &Key) -> Result<Handle> {
    let mut k = Handle(BCRYPT_KEY_HANDLE::default());
    ok(unsafe { BCryptGenerateSymmetricKey(BCRYPT_AES_GCM_ALG_HANDLE, &mut k.0, None, key, 0) })?;
    Ok(k)
}
fn mode(nonce: &mut [u8], tag: &mut [u8]) -> BCRYPT_AUTHENTICATED_CIPHER_MODE_INFO {
    BCRYPT_AUTHENTICATED_CIPHER_MODE_INFO {
        cbSize: size_of::<BCRYPT_AUTHENTICATED_CIPHER_MODE_INFO>() as u32,
        dwInfoVersion: BCRYPT_AUTHENTICATED_CIPHER_MODE_INFO_VERSION,
        pbNonce: nonce.as_mut_ptr(),
        cbNonce: nonce.len() as u32,
        pbTag: tag.as_mut_ptr(),
        cbTag: tag.len() as u32,
        ..Default::default()
    }
}

/// A fresh nonce, the tag that proves nothing was changed, and the encrypted data.
pub fn seal(key: &Key, data: &[u8]) -> Result<Vec<u8>> {
    let (k, mut nonce, mut tag, mut out, mut n) = (handle(key)?, random::<NONCE>()?, [0; TAG], vec![0; data.len()], 0);
    let m = mode(&mut nonce, &mut tag);
    ok(unsafe { BCryptEncrypt(k.0, Some(data), Some(&m as *const _ as _), None, Some(&mut out), &mut n, BCRYPT_FLAGS(0)) })?;
    Ok([&nonce[..], &tag, &out].concat())
}

/// Nothing when the key is wrong or a single bit was changed.
pub fn open(key: &Key, sealed: &[u8]) -> Option<Vec<u8>> {
    let (nonce, rest) = sealed.split_at_checked(NONCE)?;
    let (tag, data) = rest.split_at_checked(TAG)?;
    let (k, mut nonce, mut tag, mut out, mut n) = (handle(key).ok()?, nonce.to_vec(), tag.to_vec(), vec![0; data.len()], 0);
    let m = mode(&mut nonce, &mut tag);
    ok(unsafe { BCryptDecrypt(k.0, Some(data), Some(&m as *const _ as _), None, Some(&mut out), &mut n, BCRYPT_FLAGS(0)) })
        .ok()?;
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn opens_only_with_the_right_pin_and_unchanged() {
        // a published PBKDF2-HMAC-SHA256 example: "password", "salt", 2 rounds
        let k = key("password", b"salt", 2).unwrap();
        assert_eq!(k[..4], [0xae, 0x4d, 0x0c, 0x95]);
        let s = seal(&k, b"my password").unwrap();
        assert!(!s.windows(8).any(|w| w == b"password"));
        assert_eq!(open(&k, &s).unwrap(), b"my password");
        assert!(open(&key("passwore", b"salt", 2).unwrap(), &s).is_none());
        assert_ne!(seal(&k, b"my password").unwrap(), s, "a nonce is never used twice");
        for n in 0..s.len() {
            let mut bad = s.clone();
            bad[n] ^= 1;
            assert!(open(&k, &bad).is_none());
        }
        assert!(open(&k, &s[..20]).is_none() && open(&k, &[]).is_none());
        assert_eq!(open(&k, &seal(&k, b"").unwrap()).unwrap(), b"");
    }
}

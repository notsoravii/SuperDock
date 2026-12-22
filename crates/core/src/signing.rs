//! Ed25519 signatures for update packages, extension packages and licences.

use crate::Result;
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use ed25519_dalek::{Signature, VerifyingKey};
use sha2::{Digest, Sha256};

/// The release key, given at build time. Without one, nothing signed is ever accepted: it fails closed.
pub fn release_key() -> Option<&'static str> {
    option_env!("SUPERDOCK_PUBLIC_KEY").filter(|k| !k.is_empty())
}

pub fn verify(key: Option<&str>, data: &[u8], signature: &str) -> Result<()> {
    let key = key.ok_or("This build has no release key, so signed files cannot be checked")?;
    let key: [u8; 32] = B64.decode(key.trim()).ok().and_then(|k| k.try_into().ok()).ok_or("The release key is not valid")?;
    let sig: [u8; 64] = B64.decode(signature.trim()).ok().and_then(|s| s.try_into().ok()).ok_or("The signature is not valid")?;
    VerifyingKey::from_bytes(&key)
        .and_then(|k| k.verify_strict(data, &Signature::from_bytes(&sig)))
        .map_err(|_| "The signature does not match".into())
}

pub fn sha256(data: &[u8]) -> String {
    hex(&Sha256::digest(data))
}

pub fn sha256_file(path: &std::path::Path) -> Result<String> {
    let mut h = Sha256::new();
    std::io::copy(&mut std::fs::File::open(path)?, &mut h)?;
    Ok(hex(&h.finalize()))
}

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

/// `1.10.0` is newer than `1.9.3`. Anything that is not three numbers is refused.
pub fn version(v: &str) -> Result<[u32; 3]> {
    let p: Vec<u32> =
        v.split('.').map(|x| x.parse().map_err(|_| "The version is not valid")).collect::<std::result::Result<_, _>>()?;
    p.try_into().map_err(|_| "The version is not valid".into())
}

#[cfg(test)]
pub(crate) mod test_key {
    use super::*;
    use ed25519_dalek::{Signer, SigningKey};
    pub fn pair() -> (SigningKey, String) {
        let k = SigningKey::from_bytes(&[9; 32]);
        let p = B64.encode(k.verifying_key().as_bytes());
        (k, p)
    }
    pub fn sign(k: &SigningKey, d: &[u8]) -> String {
        B64.encode(k.sign(d).to_bytes())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_the_right_signature_passes() {
        let (k, p) = test_key::pair();
        let s = test_key::sign(&k, b"data");
        assert!(verify(Some(&p), b"data", &s).is_ok());
        assert!(verify(Some(&p), b"Data", &s).is_err());
        assert!(verify(None, b"data", &s).is_err());
        assert!(version("1.10.0").unwrap() > version("1.9.3").unwrap());
        assert!(version("1.0").is_err());
    }
}

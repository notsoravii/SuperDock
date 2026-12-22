//! Licence foundation. A licence is a signed text file that is checked on this PC. No server is involved.

use crate::{signing, Result};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD as B64, Engine};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
pub struct License {
    pub holder: String,
    pub plan: String,
    /// Milliseconds since 1970, or nothing when it does not end.
    pub ends: Option<i64>,
}

#[derive(Serialize, Debug, PartialEq)]
#[serde(tag = "state", rename_all = "lowercase")]
pub enum Status {
    /// Every feature works without a licence in this version.
    None,
    Active {
        license: License,
    },
    Ended {
        license: License,
    },
    Invalid {
        why: String,
    },
}

/// The text is `payload.signature`, both in URL-safe Base64.
pub fn check(key: Option<&str>, text: Option<&str>, now: i64) -> Status {
    let Some(text) = text.map(str::trim).filter(|t| !t.is_empty()) else { return Status::None };
    match read(key, text) {
        Ok(license) if license.ends.is_some_and(|e| e < now) => Status::Ended { license },
        Ok(license) => Status::Active { license },
        Err(e) => Status::Invalid { why: e.0 },
    }
}

fn read(key: Option<&str>, text: &str) -> Result<License> {
    let (body, sig) = text.split_once('.').ok_or("This is not a SuperDock licence")?;
    let body = B64.decode(body).map_err(|_| "This is not a SuperDock licence")?;
    signing::verify(key, &body, sig)?;
    Ok(serde_json::from_slice(&body)?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::signing::test_key;
    #[test]
    fn states() {
        let (k, p) = test_key::pair();
        let make = |ends| {
            let b = serde_json::to_vec(&License { holder: "Sam".into(), plan: "Personal".into(), ends }).unwrap();
            format!("{}.{}", B64.encode(&b), test_key::sign(&k, &b))
        };
        assert_eq!(check(Some(&p), None, 5), Status::None);
        assert!(matches!(check(Some(&p), Some(&make(None)), 5), Status::Active { .. }));
        assert!(matches!(check(Some(&p), Some(&make(Some(4))), 5), Status::Ended { .. }));
        let bad = make(None).replacen('e', "f", 1);
        assert!(matches!(check(Some(&p), Some(&bad), 5), Status::Invalid { .. }));
        assert!(matches!(check(None, Some(&make(None)), 5), Status::Invalid { .. }));
    }
}

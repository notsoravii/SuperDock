//! The Wi-Fi, Bluetooth and mobile data switches of Windows.

use crate::{com, Result};
use serde::Serialize;
use windows::Devices::Radios::{Radio, RadioAccessStatus, RadioKind, RadioState};

#[derive(Serialize, PartialEq, Debug)]
pub struct Switch {
    pub kind: &'static str,
    pub on: bool,
    /// False when a hardware switch or a rule of this PC holds it off.
    pub can: bool,
}

fn kind(r: &Radio) -> Option<&'static str> {
    Some(match r.Kind().ok()? {
        RadioKind::WiFi => "wifi",
        RadioKind::Bluetooth => "bluetooth",
        RadioKind::MobileBroadband => "mobile",
        _ => return None,
    })
}
fn all() -> Result<Vec<Radio>> {
    com();
    Ok(Radio::GetRadiosAsync()?.join()?.into_iter().collect())
}

pub fn list() -> Result<Vec<Switch>> {
    let mut out: Vec<Switch> = Vec::new();
    for r in all()? {
        let (Some(kind), Ok(s)) = (kind(&r), r.State()) else { continue };
        let (on, can) = (s == RadioState::On, s != RadioState::Disabled);
        match out.iter_mut().find(|x| x.kind == kind) {
            Some(x) => (x.on, x.can) = (x.on || on, x.can || can),
            None => out.push(Switch { kind, on, can }),
        }
    }
    Ok(out)
}

pub fn set(name: &str, on: bool) -> Result<()> {
    let mut found = false;
    for r in all()?.iter().filter(|r| kind(r) == Some(name)) {
        found = true;
        let to = if on { RadioState::On } else { RadioState::Off };
        if Radio::RequestAccessAsync()?.join()? != RadioAccessStatus::Allowed
            || r.SetStateAsync(to)?.join()? != RadioAccessStatus::Allowed
        {
            return Err("Windows did not allow changing that. You can still do it in Windows Settings".into());
        }
    }
    if found {
        Ok(())
    } else {
        Err("This PC does not have that".into())
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn switches_can_be_read_and_an_unknown_one_not_changed() {
        let all = super::list().unwrap();
        assert!(all.iter().enumerate().all(|(n, s)| all[..n].iter().all(|x| x.kind != s.kind)), "one of each kind");
        assert!(super::set("nothing like this", false).is_err());
    }
}

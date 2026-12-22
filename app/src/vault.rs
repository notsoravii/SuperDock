//! The password manager. Passwords are encrypted with a key made from the PIN, and then again for this Windows account.
//! The page only gets names, and one password at a time when the person asks for it.

use crate::host::*;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::Path;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use superdock_core::now_ms;
use superdock_windows::{clipboard, drives, lockbox};

const ROUNDS: u32 = 600_000;
const PIN: usize = 6;
/// A file can be tried on any PC, without the Windows account around it, so it needs more than a PIN.
const FILE_PASSWORD: usize = 12;

#[derive(Serialize, Deserialize, Clone, PartialEq)]
struct Login {
    id: i64,
    site: String,
    user: String,
    password: String,
    #[serde(default)]
    note: String,
    at: i64,
}
#[derive(Serialize, Deserialize)]
struct Sealed {
    salt: Vec<u8>,
    rounds: u32,
    data: Vec<u8>,
}
struct Open {
    key: lockbox::Key,
    salt: Vec<u8>,
    rounds: u32,
    list: Vec<Login>,
    used: Instant,
}
impl Drop for Open {
    fn drop(&mut self) {
        // shortcut: only the key is wiped, use the zeroize crate if the passwords themselves must leave memory at once
        self.key = std::hint::black_box([0; 32]);
    }
}
static OPEN: Mutex<Option<Open>> = Mutex::new(None);

fn hold() -> std::sync::MutexGuard<'static, Option<Open>> {
    OPEN.lock().unwrap_or_else(|e| e.into_inner())
}

/// Seconds to wait after this many wrong tries: none for four, then 30 and twice as long each time, up to an hour.
fn pause(tries: u32) -> i64 {
    if tries < 5 {
        0
    } else {
        (30i64 << (tries - 5).min(7)).min(3600)
    }
}
/// How many tries were wrong, and when the last one was.
fn tries() -> R<(u32, i64)> {
    Ok(host().store.get("host.passtries")?.and_then(|v| serde_json::from_value(v).ok()).unwrap_or_default())
}
fn wait() -> R<i64> {
    let (n, at) = tries()?;
    // a clock that was set back must not make the wait longer than it was
    Ok((pause(n) - ((now_ms() - at) / 1000).max(0)).max(0))
}

fn seal(password: &str, list: &[Login]) -> R<(Sealed, lockbox::Key)> {
    let salt = lockbox::random::<16>()?.to_vec();
    let key = lockbox::key(password, &salt, ROUNDS)?;
    let data = lockbox::seal(&key, &serde_json::to_vec(list)?)?;
    Ok((Sealed { salt, rounds: ROUNDS, data }, key))
}
fn unseal(password: &str, s: &Sealed) -> R<Option<(Vec<Login>, lockbox::Key)>> {
    // a file made by someone else could ask for years of work
    if !(100_000..=5_000_000).contains(&s.rounds) {
        return Err("This file cannot be read".into());
    }
    let key = lockbox::key(password, &s.salt, s.rounds)?;
    Ok(match lockbox::open(&key, &s.data) {
        Some(d) => Some((serde_json::from_slice(&d)?, key)),
        None => None,
    })
}
fn stored() -> R<Option<Sealed>> {
    Ok(host().secret("passwords")?.map(|t| serde_json::from_str(&t)).transpose()?)
}
fn keep(o: &Open, list: &[Login]) -> R<()> {
    let data = lockbox::seal(&o.key, &serde_json::to_vec(list)?)?;
    host().set_secret("passwords", &serde_json::to_string(&Sealed { salt: o.salt.clone(), rounds: o.rounds, data })?)
}
/// The PIN opens the list. Wrong ones are counted, also when SuperDock was closed in between.
fn enter(pin: &str) -> R<Open> {
    let w = wait()?;
    if w > 0 {
        return Err(format!("Too many wrong tries. Wait {w} seconds").into());
    }
    let s = stored()?.ok_or("Choose a PIN first")?;
    let (n, _) = tries()?;
    // counted before the check, so ending the program during it does not give free tries
    host().store.set("host.passtries", &json!([n + 1, now_ms()]))?;
    let Some((list, key)) = unseal(pin, &s)? else {
        let w = pause(n + 1);
        return Err(if w > 0 { format!("Wrong PIN. Wait {w} seconds") } else { "Wrong PIN".into() }.into());
    };
    host().store.set("host.passtries", &Value::Null)?;
    Ok(Open { key, salt: s.salt, rounds: s.rounds, list, used: Instant::now() })
}
fn good(pin: &str) -> R<()> {
    if pin.chars().count() < PIN {
        return Err(format!("Use at least {PIN} numbers or letters").into());
    }
    // 111111 and 123456 are what people try first
    let b = pin.as_bytes();
    if [0i16, 1, -1].iter().any(|s| b.windows(2).all(|w| w[1] as i16 - w[0] as i16 == *s)) {
        return Err("That is too easy to guess. Mix the numbers".into());
    }
    Ok(())
}
/// Names only. Passwords stay here.
fn state(o: Option<&Open>) -> R {
    let list = o.map(|o| {
        let mut l: Vec<_> = o.list.iter().collect();
        l.sort_by_cached_key(|l| l.site.to_lowercase());
        l.iter().map(|l| json!({"id": l.id, "site": l.site, "user": l.user, "note": l.note, "at": l.at})).collect::<Vec<_>>()
    });
    Ok(json!({"made": o.is_some() || stored()?.is_some(), "open": o.is_some(), "wait": wait()?, "list": list}))
}

/// Locks when the PC locks, or when nobody used the list for a while.
pub fn tick(away: bool, minutes: u64) {
    let mut o = hold();
    if o.as_ref().is_some_and(|o| away || o.used.elapsed() > Duration::from_secs(minutes.clamp(1, 60) * 60)) {
        *o = None;
        host().tell(json!({"t": "passlock"}));
    }
}

/// Copies without a trace in clipboard histories, and takes it away again if nothing else was copied since.
fn copy(text: &str) -> R<()> {
    clipboard::write_text(text, true)?;
    let mine = clipboard::stamp();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(30));
        if clipboard::stamp() == mine {
            let _ = clipboard::clear();
        }
    });
    Ok(())
}

fn read_file(p: &Path) -> R<Sealed> {
    if std::fs::metadata(p)?.len() > 20_000_000 {
        return Err("That is not a password file".into());
    }
    serde_json::from_slice(&std::fs::read(p)?).map_err(|_| "That is not a password file".into())
}

pub fn run(what: &str, a: &Args) -> R {
    let mut at = hold();
    match what {
        "pass_state" => return state(at.as_ref()),
        "pass_lock" => {
            *at = None;
            return state(None);
        }
        "pass_open" => {
            *at = None;
            *at = Some(enter(a.text("pin")?)?);
            return state(at.as_ref());
        }
        "pass_new" => {
            if stored()?.is_some() {
                return Err("There is a PIN already".into());
            }
            let pin = a.text("pin")?;
            good(pin)?;
            let (s, key) = seal(pin, &[])?;
            host().set_secret("passwords", &serde_json::to_string(&s)?)?;
            *at = Some(Open { key, salt: s.salt, rounds: s.rounds, list: Vec::new(), used: Instant::now() });
            return state(at.as_ref());
        }
        // the way out when the PIN is forgotten. Everything in the list goes
        "pass_reset" => {
            *at = None;
            host().set_secret("passwords", "")?;
            host().store.set("host.passtries", &Value::Null)?;
            return state(None);
        }
        _ => {}
    }
    let o = at.as_mut().ok_or("Enter your PIN first")?;
    o.used = Instant::now();
    let find = |o: &Open| -> R<usize> {
        let id = a.int("id")?;
        o.list.iter().position(|l| l.id == id).ok_or_else(|| "That is not in the list anymore".into())
    };
    match what {
        "pass_see" => Ok(json!(o.list[find(o)?].password)),
        "pass_copy" => {
            let l = &o.list[find(o)?];
            copy(if a.text("what")? == "user" { &l.user } else { &l.password })?;
            Ok(Value::Null)
        }
        "pass_save" => {
            let (site, user, password) = (a.text("site")?.trim(), a.text("user")?.trim(), a.text("password")?);
            if site.is_empty() {
                return Err("Type the website or app first".into());
            }
            let mut list = o.list.clone();
            let note = a.text("note")?.to_string();
            if a.int("id").is_ok() {
                let l = &mut list[find(o)?];
                (l.site, l.user, l.note, l.at) = (site.into(), user.into(), note, now_ms());
                // an empty box means the password stays
                if !password.is_empty() {
                    l.password = password.into();
                }
            } else {
                if password.is_empty() {
                    return Err("Type a password, or make one".into());
                }
                let id = list.iter().map(|l| l.id).max().unwrap_or(0) + 1;
                list.push(Login { id, site: site.into(), user: user.into(), password: password.into(), note, at: now_ms() });
            }
            keep(o, &list)?;
            o.list = list;
            state(Some(o))
        }
        "pass_remove" => {
            let n = find(o)?;
            let mut list = o.list.clone();
            list.remove(n);
            keep(o, &list)?;
            o.list = list;
            state(Some(o))
        }
        "pass_pin" => {
            let pin = a.text("pin")?;
            good(pin)?;
            enter(a.text("old")?)?;
            let (s, key) = seal(pin, &o.list)?;
            host().set_secret("passwords", &serde_json::to_string(&s)?)?;
            (o.key, o.salt, o.rounds) = (key, s.salt, s.rounds);
            state(Some(o))
        }
        "pass_export" => {
            let p = a.text("password")?;
            if p.chars().count() < FILE_PASSWORD {
                return Err(format!("Use at least {FILE_PASSWORD} letters for the file").into());
            }
            let (s, _) = seal(p, &o.list)?;
            let to = drives::known("documents")?.join(format!("SuperDock passwords {}.sdpass", now_ms() / 1000));
            std::fs::write(&to, serde_json::to_vec(&s)?)?;
            host().learn(&to);
            Ok(json!(to))
        }
        "pass_import" => {
            let s = read_file(&a.path("path")?)?;
            let (more, _) = unseal(a.text("password")?, &s)?.ok_or("Wrong password for this file")?;
            let mut list = o.list.clone();
            for mut l in more {
                if !list.iter().any(|x| (&x.site, &x.user, &x.password) == (&l.site, &l.user, &l.password)) {
                    l.id = list.iter().map(|l| l.id).max().unwrap_or(0) + 1;
                    list.push(l);
                }
            }
            keep(o, &list)?;
            let n = list.len() - o.list.len();
            o.list = list;
            Ok(json!({"n": n, "state": state(Some(o))?}))
        }
        _ => Err("SuperDock does not know that".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_list_only_opens_with_its_password_and_easy_pins_are_refused() {
        let l = vec![Login { id: 1, site: "a".into(), user: "b".into(), password: "secret!".into(), note: String::new(), at: 0 }];
        let (mut s, _) = seal("correct 1", &l).unwrap();
        assert!(!String::from_utf8_lossy(&s.data).contains("secret!"));
        assert!(unseal("correct 1", &s).unwrap().unwrap().0 == l && unseal("correct 2", &s).unwrap().is_none());
        s.rounds = u32::MAX;
        assert!(unseal("correct 1", &s).is_err());
        assert!(good("12345").is_err() && good("123456").is_err() && good("999999").is_err() && good("654321").is_err());
        assert!(good("482913").is_ok() && good("ünicode").is_ok());
        assert_eq!([0, 4, 5, 6, 40].map(pause), [0, 0, 30, 60, 3600]);
    }
}

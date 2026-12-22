//! Reads notifications from the database Windows keeps on this PC. Read only, and only when the person turned it on.

use crate::Result;
use quick_xml::events::Event;
use rusqlite::{Connection, OpenFlags};
use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Note {
    pub id: i64,
    /// The name Windows uses for the app. The host turns it into a readable one.
    pub app: String,
    pub title: String,
    pub text: String,
    /// Milliseconds since 1970.
    pub at: i64,
}

pub fn default_file(local: &Path) -> PathBuf {
    local.join("Microsoft/Windows/Notifications/wpndatabase.db")
}

/// Notifications newer than `after`, oldest first.
pub fn read(file: &Path, after: i64) -> Result<Vec<Note>> {
    let c = Connection::open_with_flags(file, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX)?;
    c.busy_timeout(std::time::Duration::from_millis(500))?;
    let mut q = c.prepare(
        "SELECT n.Id, h.PrimaryId, n.Payload, n.ArrivalTime FROM Notification n JOIN NotificationHandler h ON h.RecordId = n.HandlerId
         WHERE n.Type = 'toast' AND n.Id > ?1 ORDER BY n.Id DESC LIMIT 50",
    )?;
    let rows = q.query_map([after], |r| {
        Ok((
            r.get::<_, i64>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, Vec<u8>>(2).or_else(|_| r.get::<_, String>(2).map(String::into_bytes))?,
            r.get::<_, i64>(3)?,
        ))
    })?;
    let mut out: Vec<Note> = rows
        .filter_map(|r| r.ok())
        .filter_map(|(id, app, xml, t)| {
            let mut t2 = texts(&String::from_utf8_lossy(&xml)).into_iter();
            let title = t2.next()?;
            Some(Note { id, app, title, text: t2.collect::<Vec<_>>().join("\n"), at: t / 10_000 - 11_644_473_600_000 })
        })
        .collect();
    out.reverse();
    Ok(out)
}

/// The visible lines of a notification.
fn texts(xml: &str) -> Vec<String> {
    let mut r = quick_xml::Reader::from_str(xml);
    let (mut out, mut inside, mut now) = (Vec::new(), false, String::new());
    loop {
        match r.read_event() {
            Ok(Event::Start(e)) if e.name().as_ref() == "text" => (inside, now) = (true, String::new()),
            Ok(Event::Text(t)) if inside => now += &t,
            Ok(Event::CData(t)) if inside => now += &t,
            Ok(Event::GeneralRef(t)) if inside => {
                let own = t.resolve_char_ref().ok().flatten().map(String::from);
                now += &own.or_else(|| quick_xml::escape::resolve_predefined_entity(&t).map(String::from)).unwrap_or_default();
            }
            Ok(Event::End(e)) if e.name().as_ref() == "text" => {
                inside = false;
                if !now.trim().is_empty() {
                    out.push(now.trim().into());
                }
            }
            Ok(Event::Eof) | Err(_) => return out,
            _ => {}
        }
    }
}

/// Finds a sign-in code in a message, such as 483 920.
pub fn code(text: &str) -> Option<String> {
    let low = text.to_lowercase();
    if !["code", "otp", "verif", "passcode", "pin"].iter().any(|w| low.contains(w)) {
        return None;
    }
    let r = regex::Regex::new(r"(?:^|[^\d.,:/-])(\d{3}[ -]?\d{3}|\d{4,8})(?:$|[^\d,:/-])").ok()?;
    let c: String = r.captures(text)?.get(1)?.as_str().chars().filter(char::is_ascii_digit).collect();
    Some(c)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reads_a_notification_database() {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("w.db");
        let c = Connection::open(&f).unwrap();
        c.execute_batch("CREATE TABLE NotificationHandler(RecordId INTEGER, PrimaryId TEXT); CREATE TABLE Notification(Id INTEGER, HandlerId INTEGER, Type TEXT, Payload BLOB, ArrivalTime INTEGER);
          INSERT INTO NotificationHandler VALUES(1,'app.mail'); INSERT INTO Notification VALUES(5,1,'toast',CAST('<toast><visual><binding><text>Ana &amp; Bo</text><text>Your code is 483 920</text></binding></visual></toast>' AS BLOB),133500000000000000),(6,1,'tile','<x/>',0),(7,1,'toast','<broken',0);").unwrap();
        let n = read(&f, 0).unwrap();
        assert_eq!(n.len(), 1);
        assert_eq!((n[0].title.as_str(), n[0].at), ("Ana & Bo", 1_705_526_400_000));
        assert_eq!(code(&n[0].text).as_deref(), Some("483920"));
        assert!(read(&f, 5).unwrap().is_empty() && read(&d.path().join("no.db"), 0).is_err());
    }
    #[test]
    fn codes_need_a_reason() {
        assert_eq!(code("Meet at 1430 near 48392"), None);
        assert_eq!(code("Use 7781 as your PIN.").as_deref(), Some("7781"));
        assert_eq!(code("Your code expires on 2026-01-05"), None);
    }
}

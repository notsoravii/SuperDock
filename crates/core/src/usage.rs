//! How many tokens coding agents used, counted from the session files they keep on this PC. Only the numbers are
//! taken out of a line. Nothing a person or an agent wrote is kept, and nothing is asked over a network.

use crate::files::visit;
use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::io::{BufRead, BufReader, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

/// Where agents keep one file for each session, below their own folder.
const PLACES: [&str; 2] = ["projects", "sessions"];
/// Where a line keeps the numbers of one answer. Running totals are left out, or answers would count again and again.
const NUMBERS: [&str; 3] = ["/message/usage", "/payload/info/last_token_usage", "/usage"];

#[derive(Serialize, Default, Clone, Copy, Debug, PartialEq)]
pub struct Tokens {
    pub sent: u64,
    pub written: u64,
    /// Read again from the agent's cache, which costs little.
    pub cached: u64,
}
impl Tokens {
    fn add(&mut self, o: Tokens) {
        self.sent += o.sent;
        self.written += o.written;
        self.cached += o.cached;
    }
}

/// How much of a plan is used, when the agent writes that down.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Limit {
    pub percent: f64,
    pub minutes: u64,
    /// When it starts again, in milliseconds.
    pub ends: i64,
}

#[derive(Serialize, Default, Debug)]
pub struct Summary {
    pub hours5: Tokens,
    pub today: Tokens,
    pub week: Tokens,
    /// Sent and written on each day that was asked for.
    pub days: Vec<u64>,
    pub last: i64,
    pub limits: Vec<Limit>,
}

#[derive(Default)]
struct Agent {
    /// How far each file has been read, so only new lines are read next time.
    read: HashMap<PathBuf, u64>,
    /// One row for each answer. A session that goes on in a second file repeats old lines, and those count once.
    rows: HashMap<u64, (i64, Tokens)>,
    limits: (i64, Vec<Limit>),
}
#[derive(Default)]
pub struct Usage(HashMap<PathBuf, Agent>);

/// `2026-12-21T10:20:30.123Z` in milliseconds.
fn when(t: &str) -> Option<i64> {
    let n = |a: usize, b: usize| t.get(a..b)?.parse::<i64>().ok();
    if !t.ends_with('Z') {
        return None;
    }
    Some(crate::day_start(n(0, 4)?, n(5, 7)?, n(8, 10)?) + ((n(11, 13)? * 60 + n(14, 16)?) * 60 + n(17, 19)?) * 1000)
}

fn tokens(v: &Value) -> Option<Tokens> {
    let u = NUMBERS.iter().find_map(|p| v.pointer(p).filter(|u| u.is_object()))?;
    let n = |k: &str| u[k].as_u64().unwrap_or(0);
    // some agents count what came from the cache as part of the input, and some beside it
    let inside = n("cached_input_tokens");
    Some(Tokens {
        sent: n("input_tokens").saturating_sub(inside) + n("cache_creation_input_tokens"),
        written: n("output_tokens"),
        cached: n("cache_read_input_tokens") + inside,
    })
}

fn limits(v: &Value, at: i64) -> Vec<Limit> {
    let l = &v["payload"]["rate_limits"];
    let one = |k: &str| {
        let l = &l[k];
        let ends = l["resets_at"].as_i64().map(|s| s * 1000).or_else(|| Some(at + l["resets_in_seconds"].as_i64()? * 1000))?;
        Some(Limit { percent: l["used_percent"].as_f64()?.clamp(0.0, 100.0), minutes: l["window_minutes"].as_u64()?, ends })
    };
    ["primary", "secondary"].into_iter().filter_map(one).collect()
}

impl Agent {
    fn line(&mut self, text: &str, place: impl Hash) {
        if !(text.contains("\"input_tokens\"") || text.contains("\"rate_limits\"")) {
            return;
        }
        let Ok(v) = serde_json::from_str::<Value>(text) else { return };
        let Some(at) = v["timestamp"].as_str().and_then(when) else { return };
        let l = limits(&v, at);
        if !l.is_empty() && at >= self.limits.0 {
            self.limits = (at, l);
        }
        let Some(t) = tokens(&v) else { return };
        let mut h = DefaultHasher::new();
        match v["message"]["id"].as_str() {
            Some(id) => id.hash(&mut h),
            None => place.hash(&mut h),
        }
        // one answer is written in several lines, and the last one has the full count
        let row = self.rows.entry(h.finish()).or_insert((at, t));
        if t.written >= row.1.written {
            row.1 = t;
        }
    }

    fn file(&mut self, p: &Path, size: u64) -> std::io::Result<()> {
        let mut at = self.read.get(p).copied().filter(|n| *n <= size).unwrap_or(0);
        if at == size {
            return Ok(());
        }
        let mut f = BufReader::new(std::fs::File::open(p)?);
        f.seek(SeekFrom::Start(at))?;
        let mut line = Vec::new();
        loop {
            line.clear();
            let n = f.read_until(b'\n', &mut line)?;
            // the last line may still be half written
            if n == 0 || line.last() != Some(&b'\n') {
                break;
            }
            if let Ok(t) = std::str::from_utf8(&line) {
                self.line(t, (p, at));
            }
            at += n as u64;
        }
        self.read.insert(p.into(), at);
        Ok(())
    }
}

impl Usage {
    /// Reads what is new in an agent's folder. `days` are the starts of the days to add up, the oldest first.
    /// Answers nothing when the agent keeps no session files with numbers.
    pub fn look(&mut self, dir: &Path, days: &[i64], now: i64) -> Option<Summary> {
        let first = *days.first()?;
        let a = self.0.entry(dir.into()).or_default();
        for place in PLACES {
            let mut new = Vec::new();
            visit(&dir.join(place), &mut || true, &mut |e| {
                let p = e.path();
                if p.extension().is_some_and(|x| x == "jsonl") {
                    if let Ok(m) = e.metadata() {
                        let changed =
                            m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as i64);
                        if changed >= first {
                            new.push((p, m.len()));
                        }
                    }
                }
            });
            for (p, size) in new {
                if let Err(e) = a.file(&p, size) {
                    tracing::debug!(error = %e, "a session file was not read");
                }
            }
        }
        a.rows.retain(|_, r| r.0 >= first.min(now - 5 * 3_600_000));
        if a.rows.is_empty() && a.limits.1.is_empty() {
            return None;
        }
        let mut s = Summary { days: vec![0; days.len()], ..Default::default() };
        for (at, t) in a.rows.values() {
            if *at >= now - 5 * 3_600_000 {
                s.hours5.add(*t);
            }
            if let Some(d) = days.iter().rposition(|d| at >= d) {
                s.week.add(*t);
                s.days[d] += t.sent + t.written;
                if d + 1 == days.len() {
                    s.today.add(*t);
                }
            }
            s.last = s.last.max(*at);
        }
        s.limits = a.limits.1.iter().filter(|l| l.ends > now).cloned().collect();
        Some(s)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn counts_each_answer_once_and_only_new_lines() {
        let d = tempfile::tempdir().unwrap();
        let at = |n: i64| when(&format!("2026-12-21T{n:02}:00:00.000Z")).unwrap();
        let days = [at(0) - 86_400_000, at(0)];
        assert_eq!(at(0), 1_797_811_200_000);
        let mut u = Usage::default();
        assert!(u.look(d.path(), &days, at(12)).is_none());

        let one = |id: &str, h: i64, out: u64| {
            format!(
                r#"{{"timestamp":"2026-12-21T{h:02}:00:00.000Z","message":{{"id":"{id}","usage":{{"input_tokens":3,"cache_creation_input_tokens":7,"cache_read_input_tokens":100,"output_tokens":{out}}}}}}}"#
            )
        };
        std::fs::create_dir_all(d.path().join("projects/x")).unwrap();
        let f = d.path().join("projects/x/a.jsonl");
        std::fs::write(&f, format!("{}\n{}\nnot json\n{}", one("a", 1, 1), one("a", 1, 5), one("b", 11, 9))).unwrap();
        let s = u.look(d.path(), &days, at(12)).unwrap();
        assert_eq!(s.today, Tokens { sent: 10, written: 5, cached: 100 }, "the last line is not finished yet");
        assert_eq!(s.hours5, Tokens::default());

        writeln!(std::fs::OpenOptions::new().append(true).open(&f).unwrap()).unwrap();
        // the same answers again in a file that goes on with the session
        std::fs::write(d.path().join("projects/x/b.jsonl"), format!("{}\n", one("a", 1, 5))).unwrap();
        let s = u.look(d.path(), &days, at(12)).unwrap();
        assert_eq!((s.today.written, s.hours5.written, s.days), (14, 9, vec![0, 34]));
    }

    #[test]
    fn reads_agents_that_keep_running_totals_and_limits() {
        let d = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(d.path().join("sessions")).unwrap();
        let line = r#"{"timestamp":"2026-12-21T10:00:00Z","type":"event_msg","payload":{"type":"token_count","info":{"total_token_usage":{"input_tokens":900,"output_tokens":90},"last_token_usage":{"input_tokens":50,"cached_input_tokens":40,"output_tokens":4}},"rate_limits":{"primary":{"used_percent":25.0,"window_minutes":300,"resets_in_seconds":7200},"secondary":null}}}"#;
        std::fs::write(d.path().join("sessions/a.jsonl"), format!("{line}\n")).unwrap();
        let now = when("2026-12-21T11:00:00Z").unwrap();
        let mut u = Usage::default();
        let s = u.look(d.path(), &[now - 40_000_000], now).unwrap();
        assert_eq!(s.today, Tokens { sent: 10, written: 4, cached: 40 });
        assert_eq!((s.limits.len(), s.limits[0].percent, s.limits[0].minutes), (1, 25.0, 300));
        assert!(u.look(d.path(), &[now - 40_000_000], now + 7_200_000).unwrap().limits.is_empty());
    }
}

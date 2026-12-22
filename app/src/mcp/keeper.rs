//! Keeps the file index up to date on one quiet thread: a scan when SuperDock starts, then only what Windows says has changed.

use super::{rules, setup};
use crate::host::*;
use serde_json::{json, Value};
use std::collections::{HashMap, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering::*};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};
use superdock_core::index::{Index, Rules};
use superdock_windows::{drives, pc};

pub enum Do {
    /// The settings changed.
    Rules,
    /// Throw the index away and make it again.
    Again,
    Touch(PathBuf),
    /// Windows could not say what changed in this folder.
    Lost(PathBuf),
}

static TO: Mutex<Option<Sender<Do>>> = Mutex::new(None);
/// Counts changes of the settings, so work that began before one stops.
static ROUND: AtomicU64 = AtomicU64::new(0);
static INDEX: OnceLock<Index> = OnceLock::new();
static DOING: Mutex<&str> = Mutex::new("off");

/// The index, made when it is first needed.
pub fn index() -> R<&'static Index> {
    static MAKING: Mutex<()> = Mutex::new(());
    let _one = locked(&MAKING);
    if INDEX.get().is_none() {
        let _ = INDEX.set(Index::open(&host().data.join("files.db"))?);
    }
    INDEX.get().ok_or_else(|| "The file index could not be opened".into())
}

/// The thread starts with the first message while the server is on. A PC that never uses the server never has it.
pub fn tell(d: Do) {
    let mut to = locked(&TO);
    if to.is_none() {
        if !setup().on {
            return;
        }
        let (tx, rx) = channel();
        let made = std::thread::Builder::new().name("index".into()).spawn(move || work(rx));
        if let Err(e) = made {
            tracing::error!(error = %e, "the file index does not run");
            return;
        }
        *to = Some(tx);
    }
    if matches!(d, Do::Rules | Do::Again) {
        ROUND.fetch_add(1, SeqCst);
    }
    if let Some(to) = &*to {
        let _ = to.send(d);
    }
}

pub fn status() -> Value {
    let doing = *locked(&DOING);
    match INDEX.get().and_then(|i| i.status().ok()) {
        Some(s) => {
            json!({"doing": doing, "files": s.files, "folders": s.folders, "read": s.read, "waiting": s.waiting, "bytes": s.bytes})
        }
        None => json!({"doing": doing, "files": 0, "folders": 0, "read": 0, "waiting": 0, "bytes": 0}),
    }
}

/// How long a changed file has to stay quiet before it is read again.
const REST: Duration = Duration::from_secs(2);

fn work(rx: Receiver<Do>) {
    pc::work_quietly();
    // the start of Windows and of SuperDock comes first. Changes to the settings are not made to wait
    let mut next = rx.recv().ok();
    if superdock_windows::system::started_at() > superdock_core::now_ms() - 180_000 {
        std::thread::sleep(Duration::from_secs(30));
    }
    let mut now = Now::new();
    loop {
        while let Some(d) = next.take().or_else(|| rx.try_recv().ok()) {
            now.take(d);
        }
        let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| now.step()));
        let wait = match r {
            Ok(Ok(w)) => w,
            Ok(Err(e)) => {
                tracing::warn!(error = e.0, "the file index had a problem");
                Some(Duration::from_secs(30))
            }
            Err(_) => Some(Duration::from_secs(30)), // already in the log
        };
        next = match wait {
            Some(w) if w.is_zero() => None,
            Some(w) => match rx.recv_timeout(w) {
                Ok(d) => Some(d),
                Err(RecvTimeoutError::Timeout) => None,
                Err(RecvTimeoutError::Disconnected) => return,
            },
            None => match rx.recv() {
                Ok(d) => Some(d),
                Err(_) => return,
            },
        };
    }
}

struct Now {
    round: u64,
    rules: Rules,
    on: bool,
    gentle: bool,
    again: bool,
    fresh: bool,
    worked: bool,
    watching: HashMap<PathBuf, drives::Watch>,
    scans: VecDeque<PathBuf>,
    touched: HashMap<PathBuf, Instant>,
}
impl Now {
    fn new() -> Now {
        Now {
            round: 0,
            rules: rules(),
            on: false,
            gentle: true,
            again: false,
            fresh: true,
            worked: false,
            watching: HashMap::new(),
            scans: VecDeque::new(),
            touched: HashMap::new(),
        }
    }
    fn take(&mut self, d: Do) {
        match d {
            Do::Rules => self.fresh = true,
            Do::Again => (self.again, self.fresh) = (true, true),
            Do::Lost(p) => self.scan(p),
            Do::Touch(p) => {
                self.touched.insert(p, Instant::now());
                // so much at once, such as an unpacked archive, is cheaper to look through as a whole
                if self.touched.len() > 5000 {
                    self.touched.clear();
                    for a in self.rules.access.places().to_vec() {
                        self.scan(a.path);
                    }
                }
            }
        }
    }
    fn scan(&mut self, p: PathBuf) {
        if !self.scans.contains(&p) {
            self.scans.push_back(p);
        }
    }

    fn renew(&mut self) -> R<()> {
        let s = setup();
        self.round = ROUND.load(SeqCst);
        self.rules = rules();
        (self.on, self.gentle, self.fresh) = (s.on && !s.paused, s.gentle, false);
        let places: Vec<PathBuf> = self.rules.access.places().iter().map(|p| p.path.clone()).collect();
        self.watching.retain(|p, _| s.on && places.contains(p));
        // what was missed while paused is found by the scan after it
        self.scans.clear();
        self.touched.clear();
        if !s.on {
            return Ok(());
        }
        // folders that are only away for now, such as on a drive that is not plugged in, keep their place in the index
        let gone = s.folders.iter().any(|f| !f.path.is_dir());
        let i = index()?;
        if std::mem::take(&mut self.again) {
            i.clear()?;
        } else if !gone {
            i.tidy(&self.rules)?;
        }
        let removable: Vec<PathBuf> = drives::list().into_iter().filter(|d| d.removable).map(|d| d.root.into()).collect();
        for p in places {
            // watching a drive that can be taken out would keep Windows from ejecting it
            if !self.watching.contains_key(&p) && !removable.iter().any(|r| p.starts_with(r)) {
                match watch(&p) {
                    Ok(w) => drop(self.watching.insert(p.clone(), w)),
                    Err(e) => tracing::warn!(error = %e, "a folder is not watched, so changes in it are found at the next start"),
                }
            }
            self.scan(p);
        }
        Ok(())
    }

    /// Does one piece of work. Answers how long to wait before the next, or nothing when only a message can bring more.
    fn step(&mut self) -> R<Option<Duration>> {
        if self.fresh {
            self.renew()?;
        }
        let say = |t: &'static str| *locked(&DOING) = t;
        if !self.on {
            say(if setup().on { "paused" } else { "off" });
            return Ok(None);
        }
        let i = index()?;
        let round = self.round;
        let go = || ROUND.load(SeqCst) == round;
        let start = Instant::now();
        let rest = |gentle: bool| if gentle { (start.elapsed() * 3).min(Duration::from_secs(20)) } else { Duration::ZERO };
        if let Some(p) = self.scans.pop_front() {
            say("scanning");
            if !i.scan(&p, &self.rules, &go)? {
                self.scans.push_front(p);
            }
            self.worked = true;
            return Ok(Some(rest(self.gentle)));
        }
        let ready: Vec<PathBuf> =
            self.touched.iter().filter(|(_, t)| t.elapsed() >= REST).map(|(p, _)| p.clone()).take(200).collect();
        if !ready.is_empty() {
            say("updating");
            for p in ready {
                self.touched.remove(&p);
                i.touch(&p, &self.rules, &go)?;
            }
            return Ok(Some(Duration::ZERO));
        }
        if i.read_some(&self.rules, 10, &go)? > 0 {
            say("reading");
            self.worked = true;
            return Ok(Some(rest(self.gentle)));
        }
        if std::mem::take(&mut self.worked) {
            i.settle()?;
        }
        say("ready");
        Ok(if self.touched.is_empty() { None } else { Some(REST) })
    }
}

fn watch(root: &Path) -> superdock_windows::Result<drives::Watch> {
    // on a whole drive most changes are in folders nobody allowed, so they are left out here already
    let rules = rules();
    let top = root.to_path_buf();
    drives::watch_all(root, move |c| {
        let send = |p: PathBuf| {
            let tool = p.ancestors().skip(1).take_while(|d| *d != top).any(Rules::closed);
            if !tool && !rules.skipped(&p) {
                tell(Do::Touch(p));
            }
        };
        match c {
            drives::Change::Added(p) | drives::Change::Changed(p) | drives::Change::Removed(p) => send(p),
            drives::Change::Renamed(a, b) => {
                send(a);
                send(b);
            }
            drives::Change::Lost => tell(Do::Lost(top.clone())),
        }
    })
}

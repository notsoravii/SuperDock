//! What is playing now, in any app that tells Windows about it.

use crate::{com, Result};
use serde::Serialize;
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession as Session, GlobalSystemMediaTransportControlsSessionManager as Manager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
};
use windows::Storage::Streams::{DataReader, IRandomAccessStreamReference};

#[derive(Serialize, Clone, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct Playing {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub playing: bool,
    /// In seconds.
    pub at: f64,
    pub length: f64,
    pub can_seek: bool,
    pub can_next: bool,
    pub can_back: bool,
}

/// Asking for the manager starts work in another process each time, so one is kept.
fn session() -> Result<Session> {
    static KEPT: std::sync::Mutex<Option<Manager>> = std::sync::Mutex::new(None);
    com();
    let mut kept = KEPT.lock().unwrap_or_else(|e| e.into_inner());
    let m = match &*kept {
        Some(m) => m.clone(),
        None => kept.insert(Manager::RequestAsync()?.join()?).clone(),
    };
    m.GetCurrentSession().map_err(|e| {
        // an empty answer is no error to Windows. A real one means its media service has started again
        if e.code().is_err() {
            *kept = None;
        }
        "Nothing is playing".into()
    })
}

pub fn now() -> Option<Playing> {
    let s = session().ok()?;
    let p = s.TryGetMediaPropertiesAsync().ok()?.join().ok()?;
    let info = s.GetPlaybackInfo().ok()?;
    let c = info.Controls().ok()?;
    let t = s.GetTimelineProperties().ok()?;
    let sec = |t: windows::Foundation::TimeSpan| t.Duration as f64 / 1e7;
    let playing = info.PlaybackStatus().is_ok_and(|s| s == Status::Playing);
    let (mut at, length) = (t.Position().map_or(0.0, sec), t.EndTime().map_or(0.0, sec));
    if playing {
        // apps report their position now and then, so the time since the last report is added
        let from = t.LastUpdatedTime().map_or(0, |d| d.UniversalTime);
        let unix = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_nanos() as i64 / 100);
        let passed = (unix + 116_444_736_000_000_000 - from) as f64 / 1e7;
        if from > 0 && (0.0..86_400.0).contains(&passed) {
            at = (at + passed).min(length.max(at));
        }
    }
    Some(Playing {
        title: p.Title().ok()?.to_string(),
        artist: p.Artist().map(|a| a.to_string()).unwrap_or_default(),
        album: p.AlbumTitle().map(|a| a.to_string()).unwrap_or_default(),
        playing,
        at,
        length,
        can_seek: c.IsPlaybackPositionEnabled().unwrap_or(false),
        can_next: c.IsNextEnabled().unwrap_or(false),
        can_back: c.IsPreviousEnabled().unwrap_or(false),
    })
}

/// The cover picture as the app gave it.
pub fn cover() -> Option<Vec<u8>> {
    let p = session().ok()?.TryGetMediaPropertiesAsync().ok()?.join().ok()?;
    read(&p.Thumbnail().ok()?).ok()
}
fn read(r: &IRandomAccessStreamReference) -> Result<Vec<u8>> {
    let s = r.OpenReadAsync()?.join()?;
    let n = s.Size()?;
    if n == 0 || n > 8 << 20 {
        return Err("No cover".into());
    }
    let d = DataReader::CreateDataReader(&s)?;
    d.LoadAsync(n as u32)?.join()?;
    let mut b = vec![0; n as usize];
    d.ReadBytes(&mut b)?;
    Ok(b)
}

pub enum Do {
    Toggle,
    Pause,
    Next,
    Back,
    Seek(f64),
}
pub fn act(d: Do) -> Result<()> {
    let s = session()?;
    let ok = match d {
        Do::Toggle => s.TryTogglePlayPauseAsync()?,
        Do::Pause => s.TryPauseAsync()?,
        Do::Next => s.TrySkipNextAsync()?,
        Do::Back => s.TrySkipPreviousAsync()?,
        Do::Seek(t) => s.TryChangePlaybackPositionAsync((t.max(0.0) * 1e7) as i64)?,
    }
    .join()?;
    if ok {
        Ok(())
    } else {
        Err("The app that is playing does not allow that".into())
    }
}

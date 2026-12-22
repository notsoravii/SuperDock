//! Listens to what this PC plays and to the microphone, in step with a clock the caller keeps.

use crate::{com, Result};
use std::collections::VecDeque;
use std::time::Duration;
use windows::Win32::Media::Audio::*;
use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_ALL};

/// Samples each second, for each of the two channels.
pub const RATE: u32 = 48_000;
/// How far the sound may be off the clock before it is moved, in frames: 100 milliseconds.
const SLACK: u64 = RATE as u64 / 10;
/// Sound arrives a little after it was made, so it is taken this much later.
const LAG: u64 = RATE as u64 / 4;

fn frames(t: Duration) -> u64 {
    (t.as_micros() * RATE as u128 / 1_000_000) as u64
}

/// Samples of one source, placed on the clock. Windows sends nothing while a PC is silent, so gaps are filled here.
#[derive(Default)]
struct Line {
    q: VecDeque<[i16; 2]>,
    /// Frames put in so far, silence included.
    pos: u64,
}
impl Line {
    fn put(&mut self, new: &[[i16; 2]], now: u64) {
        if new.is_empty() {
            return;
        }
        let end = self.pos + new.len() as u64;
        if now > end + SLACK {
            let gap = now - end;
            self.q.extend(std::iter::repeat_n([0; 2], gap as usize));
            self.pos += gap;
        }
        // a sound clock that runs fast must not push the sound behind the picture
        let extra = (self.pos + new.len() as u64).saturating_sub(now + SLACK) as usize;
        let new = &new[extra.min(new.len())..];
        self.q.extend(new);
        self.pos += new.len() as u64;
    }
    fn take(&mut self, n: usize) -> Vec<[i16; 2]> {
        let have = n.min(self.q.len());
        let mut v: Vec<_> = self.q.drain(..have).collect();
        self.pos += (n - have) as u64;
        v.resize(n, [0; 2]);
        v
    }
}

struct Source {
    client: IAudioClient,
    reader: IAudioCaptureClient,
    line: Line,
}
impl Source {
    fn open(mic: bool) -> Result<Source> {
        unsafe {
            let all: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            let d = all.GetDefaultAudioEndpoint(if mic { eCapture } else { eRender }, eConsole).map_err(|_| {
                if mic {
                    "This PC has no microphone. Choose another sound for the recording"
                } else {
                    "This PC has nothing to play sound on. Choose No sound for the recording"
                }
            })?;
            let client: IAudioClient = d.Activate(CLSCTX_ALL, None)?;
            let f = WAVEFORMATEX {
                wFormatTag: WAVE_FORMAT_PCM as u16,
                nChannels: 2,
                nSamplesPerSec: RATE,
                nAvgBytesPerSec: RATE * 4,
                nBlockAlign: 4,
                wBitsPerSample: 16,
                cbSize: 0,
            };
            let how = AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM
                | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY
                | if mic { 0 } else { AUDCLNT_STREAMFLAGS_LOOPBACK };
            // one second of room, so a slow picture does not lose sound
            client.Initialize(AUDCLNT_SHAREMODE_SHARED, how, 10_000_000, 0, &f, None).map_err(|_| {
                if mic {
                    "Windows does not let apps use the microphone. Turn it on in Windows Settings, under Privacy"
                } else {
                    "Windows did not share the sound of this PC. Another app may use it alone"
                }
            })?;
            let reader = client.GetService()?;
            client.Start()?;
            Ok(Source { client, reader, line: Line::default() })
        }
    }
    fn read(&self) -> Result<Vec<[i16; 2]>> {
        let mut out = Vec::new();
        unsafe {
            while self.reader.GetNextPacketSize()? > 0 {
                let (mut p, mut n, mut flags) = (std::ptr::null_mut(), 0, 0);
                self.reader.GetBuffer(&mut p, &mut n, &mut flags, None, None)?;
                if flags & AUDCLNT_BUFFERFLAGS_SILENT.0 as u32 != 0 {
                    out.resize(out.len() + n as usize, [0; 2]);
                } else {
                    out.extend_from_slice(std::slice::from_raw_parts(p as *const [i16; 2], n as usize));
                }
                self.reader.ReleaseBuffer(n)?;
            }
        }
        Ok(out)
    }
}
impl Drop for Source {
    fn drop(&mut self) {
        unsafe {
            let _ = self.client.Stop();
        }
    }
}

pub struct Ears {
    all: Vec<Source>,
    given: u64,
}
impl Ears {
    /// Nothing when neither is wanted.
    pub fn open(pc: bool, mic: bool) -> Result<Option<Ears>> {
        com();
        let all =
            [(pc, false), (mic, true)].into_iter().filter(|w| w.0).map(|w| Source::open(w.1)).collect::<Result<Vec<_>>>()?;
        Ok((!all.is_empty()).then_some(Ears { all, given: 0 }))
    }

    /// Everything heard up to a moment of the recording, mixed. The last call gives the rest.
    /// Answers where the samples start, in frames, and the samples.
    pub fn hear(&mut self, now: Duration, last: bool) -> (u64, Vec<[i16; 2]>) {
        let now = frames(now);
        for s in &mut self.all {
            // a headset that is pulled out ends its sound, not the recording
            match s.read() {
                Ok(new) => s.line.put(&new, now),
                Err(e) => tracing::debug!(error = %e, "a sound source stopped"),
            }
        }
        let start = self.given;
        let n = if last { now } else { now.saturating_sub(LAG) }.saturating_sub(start) as usize;
        self.given += n as u64;
        let mut out = vec![[0i16; 2]; n];
        for s in &mut self.all {
            for (o, v) in out.iter_mut().zip(s.line.take(n)) {
                *o = [o[0].saturating_add(v[0]), o[1].saturating_add(v[1])];
            }
        }
        (start, out)
    }

    /// Throws away what was heard while the recording rests.
    pub fn skip(&mut self) {
        for s in &self.all {
            let _ = s.read();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sound_after_silence_keeps_its_place() {
        let mut l = Line::default();
        // two silent seconds, then a sound that has just ended
        l.put(&[[7; 2]; 480], 96_000);
        let v = l.take(96_000);
        assert_eq!((v[95_519], v[95_520], v[95_999]), ([0; 2], [7; 2], [7; 2]));
        // silence that was already given counts as time that passed
        l.take(4800);
        l.put(&[[9; 2]; 480], 101_280);
        assert_eq!(l.take(481)[..], [&[[9; 2]; 480][..], &[[0; 2]][..]].concat());
    }

    #[test]
    fn small_delays_leave_no_gap_and_a_fast_clock_is_held_back() {
        let mut l = Line::default();
        for k in 1..=10u64 {
            l.put(&[[1; 2]; 480], k * 480 + 960);
        }
        assert_eq!((l.pos, l.q.len()), (4800, 4800));
        l.put(&[[1; 2]; 9600], 4800);
        assert_eq!(l.pos, 4800 + SLACK);
    }
}

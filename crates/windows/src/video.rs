//! Recording the screen to MP4, and cutting, shrinking and reading video files with the encoders in Windows.

use crate::{capture::Film, com, h, sound, wins::Rect, Error, Result};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::sync::Arc;
use std::time::{Duration, Instant};
use windows::Foundation::TimeSpan;
use windows::Graphics::Imaging::{
    BitmapAlphaMode, BitmapDecoder, BitmapPixelFormat, BitmapTransform, ColorManagementMode, ExifOrientationMode,
};
use windows::Media::Editing::{MediaClip, MediaComposition, VideoFramePrecision};
use windows::Media::MediaProperties::{AudioEncodingQuality, MediaEncodingProfile, VideoEncodingQuality};
use windows::Media::Transcoding::{MediaTranscoder, TranscodeFailureReason};
use windows::Storage::StorageFile;
use windows::Win32::Media::MediaFoundation::*;

fn two(a: u32, b: u32) -> u64 {
    (a as u64) << 32 | b as u64
}

/// What goes into a recording besides the picture.
#[derive(Clone, Copy, Default)]
pub struct With {
    pub fps: u32,
    /// What the PC plays.
    pub sound: bool,
    pub mic: bool,
    pub pointer: bool,
}

/// Hands bytes to the encoder without a copy of our own in between.
unsafe fn sample(size: usize, at: Duration, took: Duration, fill: impl FnOnce(&mut [u8]) -> Result<()>) -> Result<IMFSample> {
    let b = MFCreateMemoryBuffer(size as u32)?;
    let mut p = std::ptr::null_mut();
    b.Lock(&mut p, None, None)?;
    let done = fill(std::slice::from_raw_parts_mut(p, size));
    b.Unlock()?;
    done?;
    b.SetCurrentLength(size as u32)?;
    let one = MFCreateSample()?;
    one.AddBuffer(&b)?;
    one.SetSampleTime(at.as_nanos() as i64 / 100)?;
    one.SetSampleDuration(took.as_nanos() as i64 / 100)?;
    Ok(one)
}

/// Adds a sound track to the file. The encoder in Windows takes 16 bit samples.
unsafe fn sound_track(w: &IMFSinkWriter) -> Result<u32> {
    let kind = |sub| -> Result<IMFMediaType> {
        let t = MFCreateMediaType()?;
        t.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Audio)?;
        t.SetGUID(&MF_MT_SUBTYPE, &sub)?;
        t.SetUINT32(&MF_MT_AUDIO_BITS_PER_SAMPLE, 16)?;
        t.SetUINT32(&MF_MT_AUDIO_SAMPLES_PER_SECOND, sound::RATE)?;
        t.SetUINT32(&MF_MT_AUDIO_NUM_CHANNELS, 2)?;
        Ok(t)
    };
    let (out, input) = (kind(MFAudioFormat_AAC)?, kind(MFAudioFormat_PCM)?);
    out.SetUINT32(&MF_MT_AUDIO_AVG_BYTES_PER_SECOND, 24_000)?;
    input.SetUINT32(&MF_MT_AUDIO_BLOCK_ALIGNMENT, 4)?;
    input.SetUINT32(&MF_MT_AUDIO_AVG_BYTES_PER_SECOND, sound::RATE * 4)?;
    let s = w.AddStream(&out)?;
    w.SetInputMediaType(s, &input, None)?;
    Ok(s)
}
/// Writes what was heard up to this moment of the recording.
unsafe fn write_sound(w: &IMFSinkWriter, s: u32, ears: &mut sound::Ears, now: Duration, last: bool) -> Result<()> {
    let (start, heard) = ears.hear(now, last);
    let time = |frames: u64| Duration::from_micros(frames * 1_000_000 / sound::RATE as u64);
    for (n, part) in heard.chunks(sound::RATE as usize / 10).enumerate() {
        let at = time(start + n as u64 * sound::RATE as u64 / 10);
        let one = sample(part.len() * 4, at, time(part.len() as u64), |to| {
            for (o, v) in to.chunks_exact_mut(2).zip(part.iter().flatten()) {
                o.copy_from_slice(&v.to_le_bytes());
            }
            Ok(())
        })?;
        w.WriteSample(s, &one)?;
    }
    Ok(())
}

/// Records until the switch goes off. Blocks, so it needs its own thread.
pub fn record(r: Rect, to: &Path, with: With, on: Arc<AtomicBool>, paused: Arc<AtomicBool>) -> Result<Duration> {
    com();
    let fps = with.fps.clamp(5, 60);
    // the encoder needs even sizes
    let r = Rect { w: r.w & !1, h: r.h & !1, ..r };
    if r.w < 64 || r.h < 64 {
        return Err("Choose a larger area to record".into());
    }
    // asked first, so a missing microphone is said before a file exists
    let mut ears = sound::Ears::open(with.sound, with.mic)?;
    let film = Film::new(r)?;
    unsafe {
        MFStartup(MF_VERSION, MFSTARTUP_LITE)?;
        let out = MFCreateMediaType()?;
        out.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Video)?;
        out.SetGUID(&MF_MT_SUBTYPE, &MFVideoFormat_H264)?;
        // about a tenth of a bit for each pixel keeps text readable
        out.SetUINT32(&MF_MT_AVG_BITRATE, ((r.w * r.h) as u64 * fps as u64 / 10).clamp(1_000_000, 30_000_000) as u32)?;
        let input = MFCreateMediaType()?;
        input.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Video)?;
        input.SetGUID(&MF_MT_SUBTYPE, &MFVideoFormat_RGB32)?;
        input.SetUINT32(&MF_MT_DEFAULT_STRIDE, r.w as u32 * 4)?;
        for t in [&out, &input] {
            t.SetUINT32(&MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive.0 as u32)?;
            t.SetUINT64(&MF_MT_FRAME_SIZE, two(r.w as u32, r.h as u32))?;
            t.SetUINT64(&MF_MT_FRAME_RATE, two(fps, 1))?;
            t.SetUINT64(&MF_MT_PIXEL_ASPECT_RATIO, two(1, 1))?;
        }
        let open = |chip: bool| -> Result<(IMFSinkWriter, u32, Option<u32>)> {
            let mut how = None;
            MFCreateAttributes(&mut how, 1)?;
            if let Some(how) = &how {
                how.SetUINT32(&MF_READWRITE_ENABLE_HARDWARE_TRANSFORMS, chip as u32)?;
            }
            let w = MFCreateSinkWriterFromURL(&h(&to.to_string_lossy()), None, how.as_ref())?;
            let s = w.AddStream(&out)?;
            w.SetInputMediaType(s, &input, None)?;
            let track = ears.as_ref().map(|_| sound_track(&w)).transpose()?;
            w.BeginWriting()?;
            Ok((w, s, track))
        };
        // the graphics chip encodes when it can, which a slow processor needs most. Some refuse small sizes
        let (w, s, track) = open(true).or_else(|e| {
            tracing::info!(error = %e, "the processor encodes this recording");
            open(false)
        })?;
        let frame = Duration::from_secs(1) / fps;
        let (mut length, mut next) = (Duration::ZERO, Instant::now());
        if let Some(e) = &mut ears {
            e.skip(); // heard while the file was being made
        }
        let mut last = Instant::now();
        while on.load(Relaxed) {
            if paused.load(Relaxed) {
                std::thread::sleep(Duration::from_millis(50));
                if let Some(e) = &mut ears {
                    e.skip();
                }
                (last, next) = (Instant::now(), Instant::now());
                continue;
            }
            let one = sample((r.w * r.h * 4) as usize, length, frame, |to| film.take(with.pointer, to))?;
            next += frame;
            std::thread::sleep(next.saturating_duration_since(Instant::now()));
            next = next.max(Instant::now() - frame); // a slow PC records fewer frames, it does not fall behind
            let took = last.elapsed();
            last = Instant::now();
            one.SetSampleDuration(took.as_nanos() as i64 / 100)?;
            w.WriteSample(s, &one)?;
            length += took;
            if let (Some(e), Some(t)) = (&mut ears, track) {
                write_sound(&w, t, e, length, false)?;
            }
        }
        if let (Some(e), Some(t)) = (&mut ears, track) {
            write_sound(&w, t, e, length, true)?;
        }
        w.Finalize().map_err(|_| "The recording could not be finished. Is the disk full?")?;
        Ok(length)
    }
}

fn span(seconds: f64) -> TimeSpan {
    TimeSpan { Duration: (seconds.max(0.0) * 1e7) as i64 }
}
fn file(p: &Path) -> Result<StorageFile> {
    Ok(StorageFile::GetFileFromPathAsync(&h(&p.to_string_lossy()))?.join()?)
}
fn create(to: &Path) -> Result<StorageFile> {
    // fails when the name is taken, so nothing is overwritten
    std::fs::File::create_new(to).map_err(|_| "The new video could not be saved there")?;
    file(to)
}
fn clip(p: &Path) -> Result<MediaClip> {
    com();
    let e = |_| Error("Windows cannot read this video. MP4 works best".into());
    MediaClip::CreateFromFileAsync(&file(p)?)?.join().map_err(e)
}

/// Length in seconds.
pub fn length(p: &Path) -> Result<f64> {
    Ok(clip(p)?.OriginalDuration()?.Duration as f64 / 1e7)
}

fn quality(height: u32) -> VideoEncodingQuality {
    match height {
        0..=480 => VideoEncodingQuality::Wvga,
        481..=720 => VideoEncodingQuality::HD720p,
        _ => VideoEncodingQuality::HD1080p,
    }
}

/// The size with its short side at most `max`. Video coders need even numbers.
fn fit(w: u32, h: u32, max: u32) -> (u32, u32) {
    let k = (max as f64 / w.min(h).max(1) as f64).min(1.0);
    let even = |n: u32| (n as f64 * k / 2.0).round() as u32 * 2;
    (even(w), even(h))
}

#[derive(Clone, Copy, PartialEq)]
pub enum Keep {
    All,
    /// Saves an M4A file.
    Sound,
    Picture,
}

/// Keeps a part of a video, and makes it smaller when `height` is given. The progress function stops the job by returning false.
pub fn cut(
    from: &Path,
    to: &Path,
    start: f64,
    end: Option<f64>,
    height: Option<u32>,
    keep: Keep,
    mut go: impl FnMut(f32) -> bool,
) -> Result<PathBuf> {
    com();
    let t = MediaTranscoder::new()?;
    t.SetTrimStartTime(span(start))?;
    if let Some(e) = end {
        if e <= start {
            return Err("The end has to be after the start".into());
        }
        t.SetTrimStopTime(span(e))?;
    }
    t.SetAlwaysReencode(height.is_some())?;
    let src = file(from)?;
    let p = match height {
        _ if keep == Keep::Sound => MediaEncodingProfile::CreateM4a(AudioEncodingQuality::High)?,
        Some(h) => {
            let p = MediaEncodingProfile::CreateMp4(quality(h))?;
            // the ready-made sizes are all wide screens, so keep the clip's own shape and never enlarge it
            if let Ok(old) = MediaEncodingProfile::CreateFromFileAsync(&src)?.join().and_then(|o| o.Video()) {
                let v = p.Video()?;
                let (w, h) = fit(old.Width()?, old.Height()?, h);
                if w > 0 && h > 0 {
                    let part = (w * h) as f64 / (v.Width()? * v.Height()?).max(1) as f64;
                    v.SetBitrate((v.Bitrate()? as f64 * part.clamp(0.1, 1.0)) as u32)?;
                    v.SetWidth(w)?;
                    v.SetHeight(h)?;
                }
            }
            p
        }
        None => MediaEncodingProfile::CreateFromFileAsync(&src)?.join().map_err(|_| "Windows cannot read this video")?,
    };
    if keep == Keep::Picture {
        p.SetAudio(None)?;
    }
    let out = create(to)?;
    let ready = t.PrepareFileTranscodeAsync(&src, &out, &p)?.join()?;
    if !ready.CanTranscode()? {
        let _ = std::fs::remove_file(to);
        return Err(match ready.FailureReason()? {
            TranscodeFailureReason::CodecNotFound => "Windows has no decoder for this video. Try an MP4",
            _ => "Windows cannot change this video",
        }
        .into());
    }
    let job = ready.TranscodeAsync()?;
    let share = Arc::new(std::sync::atomic::AtomicU32::new(0));
    let s = share.clone();
    job.SetProgress(&windows_future::AsyncActionProgressHandler::new(move |_, p: windows::core::Ref<'_, f64>| {
        s.store(*p as u32, Relaxed);
        Ok(())
    }))?;
    while job.Status()? == windows_future::AsyncStatus::Started {
        if !go(share.load(Relaxed) as f32 / 100.0) {
            job.Cancel()?;
            while job.Status()? == windows_future::AsyncStatus::Started {
                std::thread::sleep(Duration::from_millis(20));
            }
            let _ = std::fs::remove_file(to);
            return Err("Cancelled".into());
        }
        std::thread::sleep(Duration::from_millis(80));
    }
    if let Err(e) = job.GetResults() {
        let _ = std::fs::remove_file(to);
        return Err(e.into());
    }
    Ok(to.into())
}

/// Puts videos after each other.
pub fn join(parts: &[PathBuf], to: &Path) -> Result<PathBuf> {
    com();
    let m = MediaComposition::new()?;
    for p in parts {
        m.Clips()?.Append(&clip(p)?)?;
    }
    if m.RenderToFileAsync(&create(to)?)?.join()? != TranscodeFailureReason::None {
        let _ = std::fs::remove_file(to);
        return Err("Windows cannot join these videos".into());
    }
    Ok(to.into())
}

/// Reads frames as RGBA pictures, for GIFs and previews.
pub fn frames(from: &Path, times: &[f64], width: i32, mut f: impl FnMut(usize, u32, u32, Vec<u8>) -> bool) -> Result<()> {
    let m = MediaComposition::new()?;
    m.Clips()?.Append(&clip(from)?)?;
    for (n, t) in times.iter().enumerate() {
        let s = m.GetThumbnailAsync(span(*t), width, 0, VideoFramePrecision::NearestFrame)?.join()?;
        let d = BitmapDecoder::CreateAsync(&s)?.join()?;
        let (w, h) = (d.PixelWidth()?, d.PixelHeight()?);
        let p = d.GetPixelDataTransformedAsync(
            BitmapPixelFormat::Rgba8,
            BitmapAlphaMode::Straight,
            &BitmapTransform::new()?,
            ExifOrientationMode::IgnoreExifOrientation,
            ColorManagementMode::DoNotColorManage,
        )?;
        if !f(n, w, h, p.join()?.DetachPixelData()?.to_vec()) {
            return Err("Cancelled".into());
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sizes_keep_their_shape() {
        assert_eq!(fit(1920, 1080, 720), (1280, 720));
        assert_eq!(fit(1080, 1920, 720), (720, 1280));
        assert_eq!(fit(640, 360, 720), (640, 360));
    }
    #[test]
    fn records_a_playable_video_and_cuts_it() {
        let dir = std::env::temp_dir().join(format!("sd-video-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let (a, b) = (dir.join("a.mp4"), dir.join("b.mp4"));
        let on = Arc::new(AtomicBool::new(true));
        let stop = on.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(4000));
            stop.store(false, Relaxed);
        });
        // a PC that builds this may have nothing to play sound on
        let sound = sound::Ears::open(true, false).is_ok();
        let with = With { fps: 15, sound, mic: false, pointer: true };
        let took = record(Rect { x: 0, y: 0, w: 321, h: 240 }, &a, with, on, Default::default()).unwrap().as_secs_f64();
        let p = MediaEncodingProfile::CreateFromFileAsync(&file(&a).unwrap()).unwrap().join().unwrap();
        assert_eq!(p.Audio().is_ok_and(|a| a.SampleRate().is_ok_and(|r| r == sound::RATE)), sound);
        let l = length(&a).unwrap();
        // starting the encoder and the sound takes a moment, which is not part of the recording
        assert!((1.6..4.1).contains(&took) && (l - took).abs() < 0.3, "{l} {took}");
        cut(&a, &b, 0.5, Some(1.5), Some(480), Keep::All, |_| true).unwrap();
        assert!((0.7..1.4).contains(&length(&b).unwrap()));
        let mut seen = 0;
        frames(&a, &[0.0, 1.0], 160, |_, w, h, p| {
            seen += 1;
            p.len() == (w * h * 4) as usize
        })
        .unwrap();
        assert_eq!(seen, 2);
        std::fs::remove_dir_all(&dir).unwrap();
    }
}

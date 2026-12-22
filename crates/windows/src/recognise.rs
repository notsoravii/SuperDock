//! Text from pictures, pictures from PDF pages, and dictation. All of it uses engines that are part of Windows and works offline.

use crate::{com, h, Error, Result};
use serde::Serialize;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::sync::Arc;
use windows::core::{Interface, PWSTR};
use windows::Data::Pdf::{PdfDocument, PdfPageRenderOptions};
use windows::Graphics::Imaging::{BitmapAlphaMode, BitmapPixelFormat, SoftwareBitmap};
use windows::Media::Ocr::OcrEngine;
use windows::Storage::Streams::{DataReader, DataWriter, InMemoryRandomAccessStream};
use windows::Storage::{FileAccessMode, StorageFile};
use windows::Win32::Media::Speech::*;
use windows::Win32::System::Com::*;

/// A word and where it is, as shares of the picture.
#[derive(Serialize, Clone, Debug)]
pub struct Word {
    pub t: String,
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
}
#[derive(Serialize, Default)]
pub struct Text {
    pub text: String,
    pub words: Vec<Word>,
}

/// Opens a picture with the codecs of Windows, for formats SuperDock cannot read itself, such as phone photos.
pub fn decode(path: &Path) -> Result<crate::apps::Pixels> {
    use windows::Graphics::Imaging::{BitmapDecoder, BitmapTransform, ColorManagementMode, ExifOrientationMode};
    com();
    let unknown = |_| "Windows cannot open that picture. It may need a free codec from the Microsoft Store";
    let f = StorageFile::GetFileFromPathAsync(&h(&path.to_string_lossy()))?.join()?;
    let d = BitmapDecoder::CreateAsync(&f.OpenAsync(FileAccessMode::Read)?.join()?)?.join().map_err(unknown)?;
    let (w, ht) = (d.OrientedPixelWidth()?, d.OrientedPixelHeight()?);
    if w as u64 * ht as u64 * 4 > 512 << 20 {
        return Err("That picture is too large".into());
    }
    let data = d
        .GetPixelDataTransformedAsync(
            BitmapPixelFormat::Rgba8,
            BitmapAlphaMode::Straight,
            &BitmapTransform::new()?,
            ExifOrientationMode::RespectExifOrientation,
            ColorManagementMode::ColorManageToSRgb,
        )?
        .join()
        .map_err(unknown)?;
    Ok(crate::apps::Pixels { w, h: ht, rgba: data.DetachPixelData()?.to_vec() })
}

/// The largest side the engine accepts.
pub fn largest() -> u32 {
    OcrEngine::MaxImageDimension().unwrap_or(2600)
}

pub fn text(rgba: &[u8], w: u32, ht: u32) -> Result<Text> {
    com();
    if rgba.len() != (w * ht * 4) as usize || w == 0 || ht == 0 {
        return Err("That is not a picture".into());
    }
    let e = OcrEngine::TryCreateFromUserProfileLanguages()
        .map_err(|_| "Windows has no text recognition for your language. Add it in Windows Settings, under Language")?;
    let d = DataWriter::new()?;
    d.WriteBytes(rgba)?;
    let fmt = BitmapPixelFormat::Rgba8;
    let b = SoftwareBitmap::CreateCopyWithAlphaFromBuffer(
        &d.DetachBuffer()?,
        fmt,
        w as i32,
        ht as i32,
        BitmapAlphaMode::Premultiplied,
    )?;
    let b = SoftwareBitmap::ConvertWithAlpha(&b, BitmapPixelFormat::Bgra8, BitmapAlphaMode::Premultiplied)?;
    let r = e.RecognizeAsync(&b)?.join()?;
    let mut out = Text::default();
    for l in r.Lines()? {
        out.text += &l.Text()?.to_string();
        out.text.push('\n');
        for o in l.Words()? {
            let r = o.BoundingRect()?;
            let (fw, fh) = (w as f32, ht as f32);
            out.words.push(Word { t: o.Text()?.to_string(), x: r.X / fw, y: r.Y / fh, w: r.Width / fw, h: r.Height / fh });
        }
    }
    out.text.truncate(out.text.trim_end().len());
    Ok(out)
}

/// Draws the pages of a PDF, one after another, as PNG files in memory. Stops when `f` returns false.
pub fn pdf_pages(
    path: &Path,
    password: Option<&str>,
    width: u32,
    mut f: impl FnMut(usize, usize, Vec<u8>) -> bool,
) -> Result<()> {
    com();
    let file = StorageFile::GetFileFromPathAsync(&h(&path.to_string_lossy()))?.join()?;
    let d = match password {
        Some(p) => PdfDocument::LoadFromFileWithPasswordAsync(&file, &h(p))?.join(),
        None => PdfDocument::LoadFromFileAsync(&file)?.join(),
    };
    let d = d.map_err(|_| "This PDF is damaged or needs its password")?;
    let n = d.PageCount()?;
    for i in 0..n {
        let p = d.GetPage(i)?;
        let s = InMemoryRandomAccessStream::new()?;
        let o = PdfPageRenderOptions::new()?;
        o.SetDestinationWidth(width.clamp(16, 6000))?;
        p.RenderWithOptionsToStreamAsync(&s, &o)?.join()?;
        let len = s.Size()? as u32;
        let r = DataReader::CreateDataReader(&s.GetInputStreamAt(0)?)?;
        r.LoadAsync(len)?.join()?;
        let mut b = vec![0; len as usize];
        r.ReadBytes(&mut b)?;
        if !f(i as usize, n as usize, b) {
            break;
        }
    }
    Ok(())
}

/// Listens until the switch goes off, and gives each finished sentence. With a WAV file it reads that to its end instead.
/// Blocks, so it needs its own thread.
pub fn dictate(on: Arc<AtomicBool>, wav: Option<&Path>, mut f: impl FnMut(String)) -> Result<()> {
    com();
    let no = |what: &'static str| move |_: windows::core::Error| Error(what.into());
    unsafe {
        let r: ISpRecognizer = CoCreateInstance(&SpInprocRecognizer, None, CLSCTX_ALL)
            .map_err(no("Windows has no speech recognition on this PC. Add it in Windows Settings, under Speech"))?;
        if let Some(p) = wav {
            let s: ISpStream = CoCreateInstance(&SpStream, None, CLSCTX_ALL)?;
            s.BindToFile(&h(&p.to_string_lossy()), SPFM_OPEN_READONLY, None, None, 0)
                .map_err(no("That sound could not be read"))?;
            r.SetInput(&s, true).map_err(no("That sound could not be read"))?;
        } else {
            let mic: windows::core::IUnknown = CoCreateInstance(&SpMMAudioIn, None, CLSCTX_ALL)?;
            r.SetInput(&mic, true).map_err(no("No microphone was found, or Windows does not allow apps to use it"))?;
        }
        let c = r.CreateRecoContext().map_err(no("Windows has no speech recognition for your language yet"))?;
        // the two high bits have to be set, or Windows refuses the list of events
        let want = 1u64 << SPEI_RECOGNITION.0 | 1 << SPEI_END_SR_STREAM.0 | 1 << 30 | 1 << 33;
        c.SetInterest(want, want)?;
        c.SetNotifyWin32Event()?;
        let g = c.CreateGrammar(1)?;
        g.LoadDictation(None, SPLO_STATIC).map_err(no("Windows has no dictation for your language yet"))?;
        g.SetDictationState(SPRS_ACTIVE).map_err(no("The microphone could not be started"))?;
        while on.load(Relaxed) {
            let _ = c.WaitForNotifyEvent(200);
            loop {
                let (mut e, mut n) = (SPEVENT::default(), 0);
                if c.GetEvents(1, &mut e, &mut n).is_err() || n == 0 {
                    break;
                }
                if e._bitfield & 0xffff == SPEI_END_SR_STREAM.0 {
                    on.store(false, Relaxed);
                }
                if e._bitfield & 0xffff == SPEI_RECOGNITION.0 && e.lParam.0 != 0 {
                    // the event owns one reference, which ends with this value
                    let r = ISpRecoResult::from_raw(e.lParam.0 as _);
                    // the whole sentence, a value the Windows headers define but the bindings leave out
                    const WHOLE: u32 = u32::MAX;
                    let mut t = PWSTR::null();
                    if r.GetText(WHOLE, WHOLE, true, &mut t, None).is_ok() {
                        let t = crate::taken(t);
                        if !t.trim().is_empty() {
                            f(t.trim().into());
                        }
                    }
                }
            }
        }
        let _ = g.SetDictationState(SPRS_INACTIVE);
    }
    Ok(())
}

//! PDF tools. Every function reads a file and returns a new document. The original is never changed.

use crate::{images, step, Error, Progress, Result};
use lopdf::encryption::crypt_filters::{Aes256CryptFilter, CryptFilter};
use lopdf::{dictionary, Dictionary, Document, EncryptionState, EncryptionVersion, Object, ObjectId, Permissions, Stream};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;

const INHERITED: [&[u8]; 4] = [b"Resources", b"MediaBox", b"CropBox", b"Rotate"];

pub fn open(path: &Path, password: Option<&str>) -> Result<Document> {
    let p = password.unwrap_or("");
    let why = if p.is_empty() { "This PDF needs its password" } else { "That password is not right" };
    let mut d = match Document::load_with_password(path, p) {
        Ok(d) => d,
        Err(lopdf::Error::InvalidPassword | lopdf::Error::Decryption(_)) => return Err(why.into()),
        Err(e) => return Err(e.into()),
    };
    // a locked file that came back without its pages must never be saved as if it were whole
    if d.get_pages().is_empty() {
        return Err(if d.is_encrypted() { why } else { "This PDF has no pages" }.into());
    }
    if let Ok(id) = d.trailer.get(b"Encrypt").and_then(Object::as_reference) {
        d.objects.remove(&id);
    }
    d.trailer.remove(b"Encrypt");
    flatten(&mut d)?;
    Ok(d)
}

pub fn save(mut d: Document, to: &Path) -> Result<PathBuf> {
    let mut b = Vec::new();
    d.save_to(&mut b)?;
    crate::files::write_whole(to, &b)?;
    Ok(to.into())
}

pub fn page_count(path: &Path) -> Result<usize> {
    Ok(Document::load(path)?.get_pages().len())
}

/// Copies what a page takes from its parents onto the page, so pages can be moved between trees.
fn flatten(d: &mut Document) -> Result<()> {
    for id in d.page_iter().collect::<Vec<_>>() {
        let mut add = Vec::new();
        for key in INHERITED {
            let mut at = d.get_dictionary(id)?;
            for _ in 0..64 {
                if let Ok(v) = at.get(key) {
                    add.push((key, v.clone()));
                    break;
                }
                match at.get(b"Parent").and_then(Object::as_reference).and_then(|p| d.get_dictionary(p)) {
                    Ok(p) => at = p,
                    Err(_) => break,
                }
            }
        }
        let page = d.get_dictionary_mut(id)?;
        for (k, v) in add {
            page.set(k, v);
        }
        if !page.has(b"Resources") {
            page.set("Resources", Dictionary::new());
        }
    }
    Ok(())
}

/// Replaces the page tree with exactly these pages, in this order.
fn set_pages(d: &mut Document, pages: &[ObjectId]) -> Result<()> {
    let tree = d.new_object_id();
    for &p in pages {
        d.get_dictionary_mut(p)?.set("Parent", tree);
    }
    let kids: Vec<Object> = pages.iter().map(|&p| p.into()).collect();
    d.objects.insert(tree, dictionary! {"Type" => "Pages", "Count" => pages.len() as i64, "Kids" => kids}.into());
    let c = d.catalog_mut()?;
    c.set("Pages", tree);
    for k in ["Outlines", "PageLabels", "Dests", "OpenAction", "StructTreeRoot"] {
        c.remove(k.as_bytes()); // these point at pages that may be gone
    }
    d.prune_objects();
    d.renumber_objects();
    d.compress();
    Ok(())
}

pub fn merge(paths: &[PathBuf], progress: Progress) -> Result<Document> {
    if paths.len() < 2 {
        return Err("Choose two or more PDFs to merge".into());
    }
    let mut out = Document::with_version("1.7");
    let root = out.add_object(dictionary! {"Type" => "Catalog"});
    out.trailer.set("Root", root);
    let mut pages = Vec::new();
    for (n, p) in paths.iter().enumerate() {
        step(progress, n, paths.len())?;
        let name = p.file_name().unwrap_or_default().to_string_lossy();
        let mut d = open(p, None).map_err(|e| Error(format!("{name}: {e}")))?;
        d.renumber_objects_with(out.max_id + 1);
        pages.extend(d.page_iter());
        out.max_id = d.max_id;
        out.objects.extend(d.objects);
    }
    set_pages(&mut out, &pages)?;
    Ok(out)
}

/// `1-3, 7, 5` as page numbers. Every number has to exist.
pub fn ranges(text: &str, count: usize) -> Result<Vec<u32>> {
    let mut out = Vec::new();
    for part in text.split([',', ';']).map(str::trim).filter(|p| !p.is_empty()) {
        let (a, b) = part.split_once('-').unwrap_or((part, part));
        let page = |s: &str| {
            let n = s.trim().parse::<u32>().ok().filter(|n| *n >= 1 && *n as usize <= count);
            n.ok_or_else(|| Error(format!("{part} is not a page. This PDF has {count}")))
        };
        let (a, b) = (page(a)?, page(b)?);
        if a <= b {
            out.extend(a..=b)
        } else {
            out.extend((b..=a).rev())
        }
        if out.len() > 20_000 {
            return Err("That is too many pages".into());
        }
    }
    if out.is_empty() {
        return Err("Type the pages, such as 1-3, 7".into());
    }
    Ok(out)
}

/// Keeps the given pages in the given order. A page may appear twice.
pub fn pick(mut d: Document, order: &[u32]) -> Result<Document> {
    let have = d.get_pages();
    let mut used = std::collections::HashSet::new();
    let mut pages = Vec::new();
    for n in order {
        let id = *have.get(n).ok_or("That page does not exist")?;
        if used.insert(id) {
            pages.push(id);
        } else {
            let copy = d.get_object(id)?.clone();
            pages.push(d.add_object(copy));
        }
    }
    set_pages(&mut d, &pages)?;
    Ok(d)
}

fn turn_of(d: &Document, page: ObjectId) -> i64 {
    let v = d.get_dictionary(page).and_then(|p| p.get(b"Rotate")).and_then(|r| d.dereference(r));
    v.and_then(|r| r.1.as_i64()).unwrap_or(0).rem_euclid(360)
}

pub fn rotate(mut d: Document, degrees: i64) -> Result<Document> {
    for id in d.page_iter().collect::<Vec<_>>() {
        let now = turn_of(&d, id);
        d.get_dictionary_mut(id)?.set("Rotate", (now + degrees).rem_euclid(360));
    }
    Ok(d)
}

/// The visible area as left, bottom, right, top.
fn page_box(d: &Document, page: ObjectId) -> Result<[f32; 4]> {
    let p = d.get_dictionary(page)?;
    let read = |k: &[u8]| -> Option<[f32; 4]> {
        let a = d.dereference(p.get(k).ok()?).ok()?.1.as_array().ok()?;
        let v: Vec<f32> = a.iter().filter_map(|x| d.dereference(x).ok()?.1.as_float().ok()).collect();
        let [a, b, c, e]: [f32; 4] = v.try_into().ok()?;
        Some([a.min(c), b.min(e), a.max(c), b.max(e)])
    };
    Ok(read(b"CropBox").or_else(|| read(b"MediaBox")).unwrap_or([0.0, 0.0, 612.0, 792.0]))
}

/// Trims every side by a share of the page. The hidden part stays in the file, as PDF cropping always works.
pub fn crop(mut d: Document, share: f32) -> Result<Document> {
    let s = share.clamp(0.0, 0.45);
    for id in d.page_iter().collect::<Vec<_>>() {
        let [a, b, c, e] = page_box(&d, id)?;
        let (x, y) = ((c - a) * s, (e - b) * s);
        let b: Vec<Object> = vec![(a + x).into(), (b + y).into(), (c - x).into(), (e - y).into()];
        d.get_dictionary_mut(id)?.set("CropBox", b);
    }
    Ok(d)
}

/* ---------- writing on pages ---------- */

fn put_resource(d: &mut Document, page: ObjectId, group: &[u8], name: &str, id: ObjectId) -> Result<()> {
    // work on a private copy, because pages often share one dictionary
    let sub = |from: &Dictionary, key: &[u8]| -> Dictionary {
        from.get(key).and_then(|r| d.dereference(r)).and_then(|r| r.1.as_dict()).cloned().unwrap_or_default()
    };
    let mut res = sub(d.get_dictionary(page)?, b"Resources");
    let mut g = sub(&res, group);
    g.set(name, id);
    res.set(group, g);
    d.get_dictionary_mut(page)?.set("Resources", res);
    Ok(())
}

/// Adds drawing on top of a page. The drawing gets the page size as it is seen, with 0,0 at the lower left, also on turned pages.
fn draw(d: &mut Document, page: ObjectId, f: impl FnOnce(f32, f32) -> String) -> Result<()> {
    let [a, b, c, e] = page_box(d, page)?;
    let (w, h) = (c - a, e - b);
    let (w, h, m) = match turn_of(d, page) {
        90 => (h, w, format!("0 1 -1 0 {c} {b}")),
        180 => (w, h, format!("-1 0 0 -1 {c} {e}")),
        270 => (h, w, format!("0 -1 1 0 {a} {e}")),
        _ => (w, h, format!("1 0 0 1 {a} {b}")),
    };
    let first = d.add_object(Stream::new(Dictionary::new(), b"q\n".to_vec()));
    let last = format!("\nQ\nq {m} cm\n{}\nQ\n", f(w, h)).into_bytes();
    let last = d.add_object(Stream::new(Dictionary::new(), last));
    let mut all: Vec<Object> = vec![first.into()];
    all.extend(d.get_page_contents(page).into_iter().map(Object::from));
    all.push(last.into());
    d.get_dictionary_mut(page)?.set("Contents", all);
    Ok(())
}

const WIDTHS: [u16; 95] = [
    278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556,
    556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778,
    722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222,
    500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
fn width(t: &[u8], size: f32) -> f32 {
    let one = |b: &u8| if (32..127).contains(b) { WIDTHS[*b as usize - 32] as f32 } else { 556.0 };
    t.iter().map(one).sum::<f32>() * size / 1000.0
}

/// Western European letters, which is what the built-in PDF fonts can show.
fn latin(text: &str) -> Result<Vec<u8>> {
    let one = |c: char| match c {
        '\u{20}'..='\u{7e}' | '\u{a0}'..='\u{ff}' => Ok(c as u8),
        '\t' => Ok(b' '),
        '€' => Ok(0x80),
        '…' => Ok(0x85),
        '‘' => Ok(0x91),
        '’' => Ok(0x92),
        '“' => Ok(0x93),
        '”' => Ok(0x94),
        '•' => Ok(0x95),
        '–' => Ok(0x96),
        '—' => Ok(0x97),
        '™' => Ok(0x99),
        _ => Err(Error(format!("PDF text here supports Western European letters only, not {c}"))),
    };
    text.chars().map(one).collect()
}
fn hex(b: &[u8]) -> String {
    b.iter().fold("<".to_string(), |s, x| s + &format!("{x:02X}")) + ">"
}
fn font(d: &mut Document, name: &str) -> ObjectId {
    d.add_object(dictionary! {"Type" => "Font", "Subtype" => "Type1", "BaseFont" => name, "Encoding" => "WinAnsiEncoding"})
}

/// Large see-through text across every page.
pub fn watermark(mut d: Document, text: &str) -> Result<Document> {
    let t = latin(text.trim())?;
    if t.is_empty() {
        return Err("Type the watermark text first".into());
    }
    let f = font(&mut d, "Helvetica-Bold");
    let see = d.add_object(dictionary! {"Type" => "ExtGState", "ca" => 0.16f32});
    for p in d.page_iter().collect::<Vec<_>>() {
        put_resource(&mut d, p, b"Font", "SDF", f)?;
        put_resource(&mut d, p, b"ExtGState", "SDG", see)?;
        draw(&mut d, p, |w, h| {
            let size = (w.hypot(h) * 0.7 / width(&t, 1.0).max(0.1)).min(h / 4.0);
            let (s, c) = h.atan2(w).sin_cos();
            let l = width(&t, size) / 2.0;
            let (x, y) = (w / 2.0 - l * c + size / 3.0 * s, h / 2.0 - l * s - size / 3.0 * c);
            let at = format!("{c:.4} {s:.4} {:.4} {c:.4} {x:.2} {y:.2}", -s);
            format!("/SDG gs 0.3 g BT /SDF {size:.2} Tf {at} Tm {} Tj ET", hex(&t))
        })?;
    }
    Ok(d)
}

pub fn page_numbers(mut d: Document) -> Result<Document> {
    let f = font(&mut d, "Helvetica");
    let pages: Vec<_> = d.page_iter().collect();
    for (n, &p) in pages.iter().enumerate() {
        let t = format!("{} / {}", n + 1, pages.len()).into_bytes();
        put_resource(&mut d, p, b"Font", "SDF", f)?;
        draw(&mut d, p, |w, _| format!("0.25 g BT /SDF 10 Tf {:.2} 20 Td {} Tj ET", (w - width(&t, 10.0)) / 2.0, hex(&t)))?;
    }
    Ok(d)
}

/// A framed word such as APPROVED at the top right of the first page.
pub fn stamp(mut d: Document, text: &str) -> Result<Document> {
    let t = latin(&text.trim().to_uppercase())?;
    if t.is_empty() {
        return Err("Type the stamp text first".into());
    }
    let f = font(&mut d, "Helvetica-Bold");
    let p = d.page_iter().next().ok_or("This PDF has no pages")?;
    put_resource(&mut d, p, b"Font", "SDF", f)?;
    draw(&mut d, p, |w, h| {
        let size = 20f32.min((w - 60.0) / width(&t, 1.0).max(0.1));
        let l = width(&t, size);
        let (x, y) = (w - l - 36.0, h - 30.0 - size);
        let frame = format!("{:.2} {:.2} {:.2} {:.2} re S", x - 10.0, y - size * 0.45, l + 20.0, size * 1.55);
        let word = format!("BT /SDF {size:.2} Tf {x:.2} {y:.2} Td {} Tj ET", hex(&t));
        format!("0.77 0.12 0.1 RG 0.77 0.12 0.1 rg 2 w {frame} {word}")
    })?;
    Ok(d)
}

fn picture(d: &mut Document, im: &image::DynamicImage, quality: u8, alpha: bool) -> Result<ObjectId> {
    let (w, h) = (im.width() as i64, im.height() as i64);
    let mut dict = dictionary! {
        "Type" => "XObject", "Subtype" => "Image", "Width" => w, "Height" => h,
        "ColorSpace" => "DeviceRGB", "BitsPerComponent" => 8, "Filter" => "DCTDecode"
    };
    if alpha {
        let a: Vec<u8> = im.to_rgba8().pixels().map(|p| p[3]).collect();
        let mask = dictionary! {
            "Type" => "XObject", "Subtype" => "Image", "Width" => w, "Height" => h,
            "ColorSpace" => "DeviceGray", "BitsPerComponent" => 8
        };
        let mut m = Stream::new(mask, a);
        m.compress()?;
        dict.set("SMask", d.add_object(m));
    }
    let jpg = images::encode(im, images::Format::Jpg, quality)?;
    Ok(d.add_object(Stream::new(dict, jpg).with_compression(false)))
}

/// Puts a picture of a signature at the lower right of the last page. This is a visible signature, not a certificate.
pub fn sign(mut d: Document, signature: &image::DynamicImage) -> Result<Document> {
    let p = d.page_iter().last().ok_or("This PDF has no pages")?;
    let x = picture(&mut d, signature, 92, true)?;
    put_resource(&mut d, p, b"XObject", "SDX", x)?;
    let k = signature.height() as f32 / signature.width().max(1) as f32;
    draw(&mut d, p, |w, _| {
        let sw = (w * 0.28).min(180.0);
        format!("{sw:.2} 0 0 {:.2} {:.2} 48 cm /SDX Do", sw * k, w - sw - 48.0)
    })?;
    Ok(d)
}

/* ---------- making PDFs ---------- */

struct Maker {
    d: Document,
    tree: ObjectId,
    kids: Vec<Object>,
}
impl Maker {
    fn new() -> Maker {
        let mut d = Document::with_version("1.7");
        let tree = d.new_object_id();
        let root = d.add_object(dictionary! {"Type" => "Catalog", "Pages" => tree});
        d.trailer.set("Root", root);
        Maker { d, tree, kids: Vec::new() }
    }
    fn page(&mut self, w: f32, h: f32, content: String, resources: Dictionary) {
        let c = self.d.add_object(Stream::new(Dictionary::new(), content.into_bytes()));
        let size: Vec<Object> = vec![0.into(), 0.into(), w.into(), h.into()];
        let p = dictionary! {
            "Type" => "Page", "Parent" => self.tree, "MediaBox" => size, "Contents" => c, "Resources" => resources
        };
        self.kids.push(self.d.add_object(p).into());
    }
    fn finish(mut self) -> Document {
        let t = dictionary! {"Type" => "Pages", "Count" => self.kids.len() as i64, "Kids" => self.kids};
        self.d.objects.insert(self.tree, t.into());
        self.d.compress();
        self.d
    }
}

/// One page for each picture, at most A4 in size and shaped like the picture.
pub fn from_images(paths: &[PathBuf], progress: Progress) -> Result<Document> {
    if paths.is_empty() {
        return Err("Choose a picture first".into());
    }
    let mut m = Maker::new();
    for (n, p) in paths.iter().enumerate() {
        step(progress, n, paths.len())?;
        let mut im = images::open(p)?;
        if im.width().max(im.height()) > 3000 {
            im = im.resize(3000, 3000, image::imageops::FilterType::Triangle);
        }
        let k = (842.0 / im.width().max(im.height()) as f32).min(0.75);
        let (w, h) = (im.width() as f32 * k, im.height() as f32 * k);
        let x = picture(&mut m.d, &im, 88, false)?;
        let res = dictionary! {"XObject" => dictionary! {"X" => x}};
        m.page(w, h, format!("{w:.2} 0 0 {h:.2} 0 0 cm /X Do"), res);
    }
    Ok(m.finish())
}

/// A paragraph. `h` is the heading level, 0 for normal text.
#[derive(serde::Deserialize, Debug, Clone)]
pub struct Para {
    #[serde(default)]
    pub h: u8,
    pub t: String,
}

/// Plain paragraphs on A4 pages.
pub fn from_text(paras: &[Para]) -> Result<Document> {
    let mut m = Maker::new();
    let fonts = [font(&mut m.d, "Helvetica"), font(&mut m.d, "Helvetica-Bold")];
    let (mut pages, mut now, mut y) = (Vec::new(), String::new(), 780.0f32);
    for p in paras {
        let size = [11.0, 20.0, 17.0, 14.0][p.h.min(3) as usize];
        let f = usize::from(p.h > 0);
        let (mut line, mut lines) = (Vec::new(), Vec::new());
        let bytes = latin(&p.t.replace(['\n', '\r'], " "))?;
        for word in bytes.split(|b| *b == b' ').filter(|w| !w.is_empty()).flat_map(|w| w.chunks(60)) {
            if !line.is_empty() && width(&line, size) + width(word, size) + size * 0.3 > 483.0 {
                lines.push(std::mem::take(&mut line));
            }
            if !line.is_empty() {
                line.push(b' ');
            }
            line.extend_from_slice(word);
        }
        lines.push(line);
        for l in lines {
            if y < 60.0 {
                pages.push(std::mem::take(&mut now));
                y = 780.0;
            }
            now += &format!("BT /F{f} {size} Tf 56 {y:.1} Td {} Tj ET\n", hex(&l));
            y -= size * 1.4;
        }
        y -= size * 0.6;
    }
    pages.push(now);
    for c in pages {
        m.page(595.0, 842.0, c, dictionary! {"Font" => dictionary! {"F0" => fonts[0], "F1" => fonts[1]}});
    }
    Ok(m.finish())
}

/// A word found by text recognition, as shares of the page measured from the top left.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct Word {
    pub t: String,
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
}

/// Lays invisible words over scanned pages, so the text can be searched and copied.
pub fn add_words(mut d: Document, pages: &[Vec<Word>]) -> Result<Document> {
    let f = font(&mut d, "Helvetica");
    for (p, words) in d.page_iter().collect::<Vec<_>>().into_iter().zip(pages) {
        put_resource(&mut d, p, b"Font", "SDF", f)?;
        draw(&mut d, p, |w, h| {
            let mut s = String::from("3 Tr\n");
            for (o, t) in words.iter().filter_map(|o| Some((o, latin(&o.t).ok()?))) {
                let size = (o.h * h).max(1.0);
                let z = o.w * w / width(&t, size).max(0.1) * 100.0;
                let (x, y) = (o.x * w, h - (o.y + o.h) * h);
                s += &format!("BT /SDF {size:.2} Tf {z:.1} Tz {x:.2} {y:.2} Td {} Tj ET\n", hex(&t));
            }
            s
        })?;
    }
    Ok(d)
}

/* ---------- reading, size and passwords ---------- */

pub fn text(d: &Document) -> Result<String> {
    let pages = d.get_pages();
    let all: Vec<String> = pages.keys().map(|n| d.extract_text(&[*n]).unwrap_or_default().trim().to_string()).collect();
    let out = all.join("\n\n").trim().to_string();
    if out.is_empty() {
        return Err("This PDF has no text in it. Use Searchable scan first".into());
    }
    Ok(out)
}

/// Makes photos smaller and packs everything else. Pictures it does not fully understand stay untouched.
pub fn compress(mut d: Document, progress: Progress) -> Result<Document> {
    let ids: Vec<ObjectId> = d.objects.keys().copied().collect();
    for (n, id) in ids.iter().enumerate() {
        if n % 16 == 0 {
            step(progress, n, ids.len())?;
        }
        let Ok(Object::Stream(s)) = d.get_object(*id) else { continue };
        let is = |k: &[u8], v: &[u8]| s.dict.get(k).and_then(Object::as_name).is_ok_and(|x| x == v);
        let gray = is(b"ColorSpace", b"DeviceGray");
        let photo = is(b"Subtype", b"Image") && is(b"Filter", b"DCTDecode") && !s.dict.has(b"Decode");
        if !photo || !(gray || is(b"ColorSpace", b"DeviceRGB")) {
            continue;
        }
        let Ok(mut im) = images::from_bytes(&s.content) else { continue };
        if im.width().max(im.height()) > 1600 {
            im = im.resize(1600, 1600, image::imageops::FilterType::Triangle);
        }
        let mut b = std::io::Cursor::new(Vec::new());
        let q = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut b, 60);
        if gray {
            im.to_luma8().write_with_encoder(q)?
        } else {
            im.to_rgb8().write_with_encoder(q)?
        }
        let b = b.into_inner();
        if b.len() < s.content.len() {
            if let Ok(Object::Stream(s)) = d.get_object_mut(*id) {
                s.dict.set("Width", im.width() as i64);
                s.dict.set("Height", im.height() as i64);
                s.set_content(b);
            }
        }
    }
    d.prune_objects();
    d.compress();
    Ok(d)
}

/// AES-256. The password is needed to open the file.
pub fn protect(mut d: Document, password: &str) -> Result<Document> {
    if password.chars().count() < 4 {
        return Err("Use a password of 4 letters or more".into());
    }
    let (mut key, mut id) = ([0u8; 32], [0u8; 16]);
    getrandom::fill(&mut key).and_then(|_| getrandom::fill(&mut id)).map_err(|_| "Windows gave no random numbers")?;
    let id = Object::String(id.to_vec(), lopdf::StringFormat::Hexadecimal);
    d.trailer.set("ID", vec![id.clone(), id]);
    d.version = "2.0".into();
    let filter: Arc<dyn CryptFilter> = Arc::new(Aes256CryptFilter);
    let state = EncryptionState::try_from(EncryptionVersion::V5 {
        encrypt_metadata: true,
        crypt_filters: BTreeMap::from([(b"StdCF".to_vec(), filter)]),
        file_encryption_key: &key,
        stream_filter: b"StdCF".to_vec(),
        string_filter: b"StdCF".to_vec(),
        owner_password: password,
        user_password: password,
        permissions: Permissions::all(),
    })?;
    d.encrypt(&state)?;
    Ok(d)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn yes(_: f32) -> bool {
        true
    }
    fn make(dir: &Path, name: &str, pages: usize) -> PathBuf {
        let p: Vec<Para> = (0..pages * 30).map(|n| Para { h: 0, t: format!("{name} line {n}") }).collect();
        save(from_text(&p).unwrap(), &dir.join(name)).unwrap()
    }

    #[test]
    fn merge_pick_and_rotate() {
        let d = tempfile::tempdir().unwrap();
        let (a, b) = (make(d.path(), "alpha", 2), make(d.path(), "beta", 1));
        let (na, nb) = (page_count(&a).unwrap(), page_count(&b).unwrap());
        let m = save(merge(&[a, b], &mut yes).unwrap(), &d.path().join("m.pdf")).unwrap();
        assert_eq!(page_count(&m).unwrap(), na + nb);
        let t = text(&open(&m, None).unwrap()).unwrap();
        assert!(t.contains("alpha line 0") && t.contains("beta line 0"));
        let last = (na + nb) as u32;
        let picked = pick(open(&m, None).unwrap(), &[last, 1, 1]).unwrap();
        let p = save(picked, &d.path().join("p.pdf")).unwrap();
        let o = open(&p, None).unwrap();
        assert_eq!(o.get_pages().len(), 3);
        assert!(o.extract_text(&[1]).unwrap().contains("beta"));
        assert!(o.extract_text(&[3]).unwrap().contains("alpha line 0"));
        let r = rotate(rotate(o, 90).unwrap(), 270).unwrap();
        assert!(r.page_iter().all(|p| turn_of(&r, p) == 0));
    }

    #[test]
    fn writing_on_pages_keeps_their_text() {
        let d = tempfile::tempdir().unwrap();
        let a = make(d.path(), "alpha", 1);
        let o = rotate(open(&a, None).unwrap(), 90).unwrap();
        let o = page_numbers(watermark(o, "Draft – 1").unwrap()).unwrap();
        let o = sign(stamp(o, "approved").unwrap(), &image::DynamicImage::new_rgba8(40, 20)).unwrap();
        let o = compress(crop(o, 0.05).unwrap(), &mut yes).unwrap();
        let p = save(o, &d.path().join("w.pdf")).unwrap();
        let t = text(&open(&p, None).unwrap()).unwrap();
        for want in ["alpha line 0", "APPROVED", "1 / "] {
            assert!(t.contains(want), "{want}");
        }
        assert!(watermark(open(&a, None).unwrap(), "日本").is_err());
    }

    #[test]
    fn passwords() {
        let d = tempfile::tempdir().unwrap();
        let a = make(d.path(), "alpha", 1);
        let p = protect(open(&a, None).unwrap(), "s3cret!").unwrap();
        let p = save(p, &d.path().join("p.pdf")).unwrap();
        assert!(open(&p, None).is_err() && open(&p, Some("nope")).is_err());
        let u = save(open(&p, Some("s3cret!")).unwrap(), &d.path().join("u.pdf")).unwrap();
        assert!(text(&open(&u, None).unwrap()).unwrap().contains("alpha line 0"));
    }

    #[test]
    fn pictures_and_words() {
        let d = tempfile::tempdir().unwrap();
        let im = d.path().join("a.png");
        image::RgbImage::from_fn(300, 100, |x, y| image::Rgb([x as u8, y as u8, 9])).save(&im).unwrap();
        let o = from_images(&[im.clone(), im], &mut yes).unwrap();
        let w = Word { t: "Hello".into(), x: 0.1, y: 0.1, w: 0.3, h: 0.1 };
        assert!(text(&add_words(o, &[vec![w], vec![]]).unwrap()).unwrap().contains("Hello"));
    }

    #[test]
    fn page_ranges() {
        assert_eq!(ranges("1-3, 5; 4-2", 5).unwrap(), [1, 2, 3, 5, 4, 3, 2]);
        for bad in ["0", "6", "", "a", "1-9"] {
            assert!(ranges(bad, 5).is_err());
        }
    }
}

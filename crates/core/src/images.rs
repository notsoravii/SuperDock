//! Picture tools. A saved picture never carries the original's location or camera details.

use crate::{Error, Result};
use image::{DynamicImage, GenericImageView, ImageDecoder, ImageReader, Rgba, RgbaImage};
use serde::Deserialize;
use std::io::Cursor;
use std::path::Path;

#[derive(Deserialize, Clone, Copy, PartialEq, Debug)]
pub enum Format {
    #[serde(rename = "JPG")]
    Jpg,
    WebP,
    #[serde(rename = "PNG")]
    Png,
}

impl Format {
    pub fn ext(self) -> &'static str {
        match self {
            Format::Jpg => "jpg",
            Format::WebP => "webp",
            Format::Png => "png",
        }
    }
}

#[derive(Deserialize, Clone, Debug)]
pub struct Convert {
    pub format: Format,
    /// 1 to 100. PNG keeps every detail, so it ignores this.
    pub quality: u8,
    /// 0 means any size.
    #[serde(default)]
    pub max_bytes: usize,
    #[serde(default = "one")]
    pub scale: f32,
    #[serde(default)]
    pub turn: bool,
}
fn one() -> f32 {
    1.0
}

/// Opens a picture upright. The size limit stops a small file from asking for gigabytes of memory.
pub fn open(path: &Path) -> Result<DynamicImage> {
    decode(ImageReader::open(path)?.with_guessed_format()?)
}
pub fn from_bytes(b: &[u8]) -> Result<DynamicImage> {
    decode(ImageReader::new(Cursor::new(b)).with_guessed_format()?)
}
fn decode<R: std::io::BufRead + std::io::Seek>(mut r: ImageReader<R>) -> Result<DynamicImage> {
    let mut l = image::Limits::default();
    l.max_alloc = Some(512 << 20);
    r.limits(l);
    let mut d = r.into_decoder()?;
    let turn = d.orientation()?;
    let mut im = DynamicImage::from_decoder(d)?;
    im.apply_orientation(turn);
    Ok(im)
}

pub fn encode(im: &DynamicImage, f: Format, quality: u8) -> Result<Vec<u8>> {
    let mut out = Cursor::new(Vec::new());
    match f {
        Format::Png => im.write_to(&mut out, image::ImageFormat::Png)?,
        Format::Jpg => {
            let q = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, quality.clamp(1, 100));
            on_white(im).write_with_encoder(q)?
        }
        Format::WebP => {
            let im = im.to_rgba8();
            if im.width() > 16383 || im.height() > 16383 {
                return Err("WebP pictures can be at most 16383 pixels wide or tall".into());
            }
            return Ok(webp::Encoder::from_rgba(&im, im.width(), im.height()).encode(quality.clamp(1, 100).into()).to_vec());
        }
    }
    Ok(out.into_inner())
}

fn on_white(im: &DynamicImage) -> DynamicImage {
    if !im.color().has_alpha() {
        return im.to_rgb8().into();
    }
    let mut out = image::RgbImage::new(im.width(), im.height());
    for (o, p) in out.pixels_mut().zip(im.to_rgba8().pixels()) {
        let a = p[3] as u32;
        for c in 0..3 {
            o[c] = ((p[c] as u32 * a + 255 * (255 - a)) / 255) as u8;
        }
    }
    out.into()
}

/// The best quality that fits the size. When even low quality is too big, the picture gets smaller.
pub fn convert(im: &DynamicImage, o: &Convert) -> Result<Vec<u8>> {
    let mut im = if o.turn { im.rotate90() } else { im.clone() };
    if (o.scale - 1.0).abs() > 0.001 {
        let s = o.scale.clamp(0.01, 8.0);
        im = resize(&im, s);
    }
    let first = encode(&im, o.format, o.quality)?;
    if o.max_bytes == 0 || first.len() <= o.max_bytes {
        return Ok(first);
    }
    for _ in 0..16 {
        if o.format != Format::Png {
            let (mut lo, mut hi, mut best) = (30u8, o.quality.max(35), None);
            while lo <= hi {
                let q = lo + (hi - lo) / 2;
                let t = encode(&im, o.format, q)?;
                if t.len() <= o.max_bytes {
                    best = Some(t);
                    lo = q + 1;
                } else {
                    hi = q - 1;
                }
            }
            if let Some(b) = best {
                return Ok(b);
            }
        }
        im = resize(&im, 0.75);
        if o.format == Format::Png {
            let t = encode(&im, o.format, 100)?;
            if t.len() <= o.max_bytes {
                return Ok(t);
            }
        }
    }
    Err("That picture cannot be made that small".into())
}

fn resize(im: &DynamicImage, s: f32) -> DynamicImage {
    let f = |n: u32| ((n as f32 * s).round() as u32).max(1);
    im.resize_exact(f(im.width()), f(im.height()), image::imageops::FilterType::CatmullRom)
}

/// Whether this is a drawing on one flat colour, such as a logo. The colour rule cuts those out more cleanly than the model.
pub fn is_flat(im: &DynamicImage) -> bool {
    let s = im.resize_exact(128, 128, image::imageops::FilterType::Nearest).to_rgb8();
    let key = |p: &image::Rgb<u8>| p.0.map(|c| c >> 4);
    let mut seen = std::collections::HashMap::new();
    for p in s.pixels() {
        *seen.entry(key(p)).or_insert(0usize) += 1;
    }
    let mut n: Vec<usize> = seen.into_values().collect();
    n.sort_unstable_by(|a, b| b.cmp(a));
    let corner = key(s.get_pixel(0, 0));
    let edge = (0..128).flat_map(|k| [(k, 0), (k, 127), (0, k), (127, k)]);
    let same = edge.filter(|&(x, y)| key(s.get_pixel(x, y)) == corner).count();
    same * 100 >= 512 * 95 && n.iter().take(8).sum::<usize>() * 100 >= 128 * 128 * 92
}

/// The size of the picture the cutout model looks at.
pub const CUT: usize = 1024;

/// The picture as the cutout model wants it: a square, one plane for each colour, values around zero.
pub fn cut_input(im: &DynamicImage) -> Vec<f32> {
    let s = on_white(&im.resize_exact(CUT as u32, CUT as u32, image::imageops::FilterType::Triangle)).to_rgb8();
    (0..3).flat_map(|c| s.pixels().map(move |p| p[c] as f32 / 255.0 - 0.5)).collect()
}

/// The average of the square around each value, in time that does not depend on its size.
fn blur(v: &[f32], w: usize, h: usize, r: usize) -> Vec<f32> {
    let pass = |v: &[f32], n: usize, lines: usize, step: usize, next: usize| {
        let mut out = vec![0.0; v.len()];
        for l in 0..lines {
            let at = |k: usize| l * next + k * step;
            let mut sum: f64 = (0..r.min(n)).map(|k| v[at(k)] as f64).sum();
            for k in 0..n {
                if k + r < n {
                    sum += v[at(k + r)] as f64;
                }
                if k > r {
                    sum -= v[at(k - r - 1)] as f64;
                }
                out[at(k)] = (sum / ((k + r).min(n - 1) + 1 - k.saturating_sub(r)) as f64) as f32;
            }
        }
        out
    };
    pass(&pass(v, w, h, 1, w), h, w, w, 1)
}

/// Uses the model's rough answer to cut the subject out at full size. Edges follow the picture itself (a guided filter),
/// and half-clear pixels such as hair lose the colour of the old background.
pub fn cut(im: &DynamicImage, mask: &[f32]) -> Result<RgbaImage> {
    let (lo, hi) = mask.iter().fold((f32::MAX, f32::MIN), |(a, b), v| (a.min(*v), b.max(*v)));
    if mask.len() != CUT * CUT || !hi.is_finite() || hi < 0.4 || hi - lo < 0.2 {
        return Err("SuperDock could not tell what the subject of this picture is".into());
    }
    let mask: Vec<f32> = mask.iter().map(|v| (v - lo) / (hi - lo)).collect();
    let small = im.thumbnail(CUT as u32, CUT as u32).to_rgb8();
    let (w, h) = (small.width() as usize, small.height() as usize);
    let sample = |v: &[f32], vw: usize, vh: usize, x: f32, y: f32| {
        let (x, y) = (x.clamp(0.0, vw as f32 - 1.0), y.clamp(0.0, vh as f32 - 1.0));
        let (x0, y0) = (x as usize, y as usize);
        let (x1, y1) = ((x0 + 1).min(vw - 1), (y0 + 1).min(vh - 1));
        let (fx, fy) = (x - x0 as f32, y - y0 as f32);
        let row = |y: usize| v[y * vw + x0] * (1.0 - fx) + v[y * vw + x1] * fx;
        row(y0) * (1.0 - fy) + row(y1) * fy
    };
    // the middle of a pixel in one picture, as a place in the other
    let to = |k: usize, from: usize, to: usize| (k as f32 + 0.5) * to as f32 / from as f32 - 0.5;
    let m: Vec<f32> = (0..w * h).map(|k| sample(&mask, CUT, CUT, to(k % w, w, CUT), to(k / w, h, CUT))).collect();
    let light = |p: &[u8]| (p[0] as f32 * 0.299 + p[1] as f32 * 0.587 + p[2] as f32 * 0.114) / 255.0;
    let g: Vec<f32> = small.pixels().map(|p| light(&p.0)).collect();
    let times = |a: &[f32], b: &[f32]| a.iter().zip(b).map(|(a, b)| a * b).collect::<Vec<f32>>();
    let near = |v: &[f32]| blur(v, w, h, 4);
    let (mg, mm, gg, gm) = (near(&g), near(&m), near(&times(&g, &g)), near(&times(&g, &m)));
    let a: Vec<f32> = (0..w * h).map(|k| (gm[k] - mg[k] * mm[k]) / (gg[k] - mg[k] * mg[k] + 1e-4)).collect();
    let b: Vec<f32> = (0..w * h).map(|k| mm[k] - a[k] * mg[k]).collect();
    let (a, b) = (near(&a), near(&b));
    // the colour of the background close to each pixel
    let clear: Vec<f32> = m.iter().map(|m| if *m < 0.05 { 1.0 } else { 0.0 }).collect();
    let share = blur(&clear, w, h, 12);
    let back: Vec<Vec<f32>> = (0..3)
        .map(|c| {
            let v: Vec<f32> = small.pixels().zip(&clear).map(|(p, k)| p[c] as f32 * k).collect();
            blur(&v, w, h, 12)
        })
        .collect();

    let mut px = im.to_rgba8();
    let (fw, fh) = (px.width() as usize, px.height() as usize);
    for (x, y, p) in px.enumerate_pixels_mut() {
        let (x, y) = (to(x as usize, fw, w), to(y as usize, fh, h));
        let at = |v: &[f32]| sample(v, w, h, x, y);
        let rough = at(&m);
        // only the edge is uncertain. Inside and outside the model is right, and detail there must not show through
        let fine = if (0.02..0.98).contains(&rough) { (at(&a) * light(&p.0) + at(&b)).clamp(0.0, 1.0) } else { rough };
        let k = ((fine - 0.05) / 0.9).clamp(0.0, 1.0);
        let s = at(&share);
        if k > 0.05 && k < 0.98 && s > 0.02 {
            for c in 0..3 {
                p[c] = ((p[c] as f32 - (1.0 - k) * at(&back[c]) / s) / k).clamp(0.0, 255.0) as u8;
            }
        }
        p[3] = (p[3] as f32 * k).round() as u8;
    }
    Ok(px)
}

/// Removes a plain background, without a model: starts at the edges and clears every connected pixel that is close to
/// the edge colour. A busy background is refused, because the result would be wrong.
pub fn remove_flat(im: &DynamicImage, tolerance: u8) -> Result<RgbaImage> {
    let mut px = im.to_rgba8();
    let (w, h) = px.dimensions();
    let edge: Vec<(u32, u32)> =
        (0..w).flat_map(|x| [(x, 0), (x, h - 1)]).chain((0..h).flat_map(|y| [(0, y), (w - 1, y)])).collect();
    let mid = |c: usize| {
        let mut v: Vec<u8> = edge.iter().map(|&(x, y)| px[(x, y)][c]).collect();
        v.sort_unstable();
        v[v.len() / 2]
    };
    let bg = [mid(0), mid(1), mid(2)];
    let far = |p: &Rgba<u8>| (0..3).map(|c| p[c].abs_diff(bg[c])).max().unwrap_or(0);
    let same = edge.iter().filter(|&&(x, y)| far(&px[(x, y)]) <= tolerance).count();
    if same * 10 < edge.len() * 6 {
        return Err("This picture has a busy background. Choose Photo instead of Flat colour".into());
    }
    let mut seen = vec![false; (w * h) as usize];
    let mut todo = edge;
    while let Some((x, y)) = todo.pop() {
        let k = (y * w + x) as usize;
        if seen[k] {
            continue;
        }
        let d = far(&px[(x, y)]);
        if d > tolerance.saturating_mul(2) {
            continue;
        }
        seen[k] = true;
        // between one and two times the tolerance the pixel is part background, which keeps edges soft
        let a = px[(x, y)][3] as u32;
        px[(x, y)][3] = if d <= tolerance { 0 } else { (a * (d - tolerance) as u32 / tolerance.max(1) as u32) as u8 };
        if d <= tolerance {
            if x > 0 {
                todo.push((x - 1, y))
            }
            if y > 0 {
                todo.push((x, y - 1))
            }
            if x + 1 < w {
                todo.push((x + 1, y))
            }
            if y + 1 < h {
                todo.push((x, y + 1))
            }
        }
    }
    Ok(px)
}

pub fn read_qr(im: &DynamicImage) -> Option<String> {
    for max in [1000u32, 2000, 500] {
        let (w, h) = im.dimensions();
        let g = if w.max(h) > max { im.thumbnail(max, max).to_luma8() } else { im.to_luma8() };
        let (w, h) = g.dimensions();
        let mut p =
            rqrr::PreparedImage::prepare_from_greyscale(w as usize, h as usize, |x, y| g.get_pixel(x as u32, y as u32)[0]);
        if let Some(t) = p.detect_grids().into_iter().find_map(|g| g.decode().ok()) {
            return Some(t.1);
        }
    }
    None
}

/// A QR code as an SVG picture.
pub fn qr_svg(text: &str) -> Result<String> {
    let c = qrcode::QrCode::new(text).map_err(|_| Error("That text is too long for a QR code".into()))?;
    let n = c.width();
    let mut d = String::new();
    for (k, m) in c.to_colors().iter().enumerate() {
        if *m == qrcode::Color::Dark {
            d += &format!("M{} {}h1v1h-1z", k % n + 2, k / n + 2);
        }
    }
    let s = n + 4;
    Ok(format!(
        r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {s} {s}" shape-rendering="crispEdges"><rect width="{s}" height="{s}" fill="#fff"/><path d="{d}" fill="#000"/></svg>"##
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn noisy(w: u32, h: u32) -> DynamicImage {
        let mut s = 7u32;
        RgbaImage::from_fn(w, h, |_, _| {
            s = s.wrapping_mul(1664525).wrapping_add(1013904223);
            Rgba([(s >> 24) as u8, (s >> 16) as u8, (s >> 8) as u8, 255])
        })
        .into()
    }

    #[test]
    fn size_limit_holds_for_every_format() {
        let im = noisy(500, 400);
        for format in [Format::Jpg, Format::WebP, Format::Png] {
            let b = convert(&im, &Convert { format, quality: 90, max_bytes: 40_000, scale: 1.0, turn: false }).unwrap();
            assert!(b.len() <= 40_000, "{format:?} {}", b.len());
            from_bytes(&b).unwrap();
        }
    }

    #[test]
    fn turn_and_scale() {
        let b =
            convert(&noisy(80, 40), &Convert { format: Format::Png, quality: 90, max_bytes: 0, scale: 0.5, turn: true }).unwrap();
        assert_eq!(from_bytes(&b).unwrap().dimensions(), (20, 40));
    }

    #[test]
    fn plain_background_goes_and_busy_is_refused() {
        let im = RgbaImage::from_fn(60, 60, |x, y| {
            if (20..40).contains(&x) && (20..40).contains(&y) {
                Rgba([200, 20, 20, 255])
            } else {
                Rgba([250, 250, 248, 255])
            }
        });
        let o = remove_flat(&im.into(), 24).unwrap();
        assert_eq!((o[(2, 2)][3], o[(30, 30)][3]), (0, 255));
        assert!(remove_flat(&noisy(60, 60), 24).is_err());
    }

    #[test]
    fn a_cut_follows_the_edge_of_the_picture_and_drops_the_old_background() {
        // a red square on busy blue, and a rough mask whose edge is soft
        let im = DynamicImage::from(RgbaImage::from_fn(300, 200, |x, y| {
            let on = (100..200).contains(&x) && (50..150).contains(&y);
            Rgba(if on { [220, 30, 30, 255] } else { [20, 40, 180 + (x * 7 + y * 13) as u8 % 60, 255] })
        }));
        let mask: Vec<f32> = (0..CUT * CUT)
            .map(|k| {
                let (x, y) = ((k % CUT) as f32 * 300.0 / CUT as f32, (k / CUT) as f32 * 200.0 / CUT as f32);
                let d = (x - 100.0).min(200.0 - x).min(y - 50.0).min(150.0 - y);
                (d / 6.0 + 0.5).clamp(0.0, 1.0)
            })
            .collect();
        let o = cut(&im, &mask).unwrap();
        assert_eq!((o.dimensions(), o[(5, 5)][3], o[(150, 100)].0), ((300, 200), 0, [220, 30, 30, 255]));
        assert!(o[(97, 100)][3] < 60 && o[(102, 100)][3] > 195, "{:?} {:?}", o[(97, 100)], o[(102, 100)]);
        assert!(cut(&im, &vec![0.01; CUT * CUT]).is_err() && cut(&im, &[1.0]).is_err());
        assert_eq!(cut_input(&im).len(), 3 * CUT * CUT);
    }

    #[test]
    fn logos_are_flat_and_photos_are_not() {
        let logo =
            RgbaImage::from_fn(90, 90, |x, _| if (30..60).contains(&x) { Rgba([0, 90, 200, 255]) } else { Rgba([255; 4]) });
        assert!(!is_flat(&logo.into()), "a stripe that touches the edge is not flat");
        let dot = RgbaImage::from_fn(90, 90, |x, y| {
            if x.abs_diff(45) + y.abs_diff(45) < 20 {
                Rgba([0, 90, 200, 255])
            } else {
                Rgba([255; 4])
            }
        });
        assert!(is_flat(&dot.into()) && !is_flat(&noisy(90, 90)));
    }

    #[test]
    fn qr_there_and_back() {
        let n = 8;
        let c = qrcode::QrCode::new("superdock://show?title=Hi").unwrap();
        let w = c.width() as u32;
        let m = c.to_colors();
        let im = image::GrayImage::from_fn((w + 8) * n, (w + 8) * n, |x, y| {
            let (x, y) = (x / n, y / n);
            let dark = x >= 4 && y >= 4 && x < w + 4 && y < w + 4 && m[((y - 4) * w + x - 4) as usize] == qrcode::Color::Dark;
            image::Luma([if dark { 0 } else { 255 }])
        });
        assert_eq!(read_qr(&im.into()).unwrap(), "superdock://show?title=Hi");
        assert!(qr_svg("x").unwrap().starts_with("<svg"));
    }
}

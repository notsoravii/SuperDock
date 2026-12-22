//! The file tools. Results go to Downloads under a free name, so no file is ever overwritten.

use crate::api::Area;
use crate::host::*;
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use superdock_core::{files, images, now_ms, pdf};
use superdock_windows::{apps::Pixels, cutout, drives, recognise, video};
use tauri::Manager;

pub type Picture = superdock_core::image::DynamicImage;

pub fn picture(p: Pixels) -> R<Picture> {
    let im = superdock_core::image::RgbaImage::from_raw(p.w, p.h, p.rgba).ok_or("Windows gave an incomplete picture")?;
    Ok(im.into())
}

/// Any picture this PC can show. Windows helps with formats SuperDock does not read itself.
fn any_picture(p: &Path) -> R<Picture> {
    images::open(p).or_else(|e| recognise::decode(p).map_err(|_| Fail::from(e)).and_then(picture))
}

fn stem(p: &Path) -> String {
    p.file_stem().unwrap_or_default().to_string_lossy().into_owned()
}
fn out(name: &str) -> R<PathBuf> {
    files::check_name(name)?;
    Ok(files::free_path(&drives::known("downloads")?, name))
}
fn saved(p: &Path) -> R {
    let h = host();
    let mut v = h.info(p)?;
    v["url"] = json!(h.serve_file(p));
    Ok(v)
}
fn write(name: &str, b: &[u8]) -> R {
    let to = out(name)?;
    files::write_whole(&to, b)?;
    saved(&to)
}

/// Bytes the page made itself, such as an edited picture or sound.
pub fn put(b: &[u8], name: &str, place: &str) -> R {
    files::check_name(name)?;
    let to = match place {
        "downloads" => out(name)?,
        // clips and work files get a time in front, so two with one name do not collide
        "clips" | "work" => folder(place)?.join(format!("{} {name}", now_ms())),
        _ => return Err("That is not a place SuperDock saves to".into()),
    };
    files::write_whole(&to, b)?;
    let mut v = saved(&to)?;
    v["name"] = json!(if place == "downloads" { v["name"].as_str().unwrap_or(name).to_string() } else { name.to_string() });
    Ok(v)
}

pub fn run(name: &str, a: &Args) -> R {
    let h = host();
    match name {
        "info" => Ok(h.infos(&a.paths("paths")?)),
        "serve" => saved(&a.path("path")?),

        /* ---------- pictures ---------- */
        "convert" => {
            let p = a.path("path")?;
            let mut o: images::Convert = a.get("how")?;
            let im = any_picture(&p)?;
            if let Ok(side) = a.int("longest") {
                // never larger than it was
                o.scale = (side.max(1) as f32 / im.width().max(im.height()) as f32).min(1.0);
            }
            let b = images::convert(&im, &o)?;
            let mut v = write(&format!("{}.{}", stem(&p), o.format.ext()), &b)?;
            v["from"] = json!(std::fs::metadata(&p)?.len());
            Ok(v)
        }
        "remove_background" => {
            let p = a.path("path")?;
            let from = any_picture(&p)?;
            let how = a.some("how").unwrap_or("Automatic");
            let im = if how == "Flat colour" || how == "Automatic" && images::is_flat(&from) {
                images::remove_flat(&from, a.int("tolerance").unwrap_or(24).clamp(4, 90) as u8)?
            } else {
                let model = h.app.path().resource_dir()?.join("models/cutout.onnx");
                images::cut(&from, &cutout::mask(&model, &images::cut_input(&from), images::CUT)?)?
            };
            write(&format!("{} cut out.png", stem(&p)), &images::encode(&im.into(), images::Format::Png, 100)?)
        }
        "read_qr" => Ok(json!(images::read_qr(&any_picture(&a.path("path")?)?))),
        "qr" => Ok(json!(images::qr_svg(a.text("text")?)?)),
        "crop_shot" => {
            let (p, r) = (a.path("path")?, a.get::<Area>("area")?);
            let r: superdock_windows::wins::Rect = r.into();
            let im = images::open(&p)?.crop_imm(r.x.max(0) as u32, r.y.max(0) as u32, r.w as u32, r.h as u32);
            put(&images::encode(&im, images::Format::Png, 100)?, "Screenshot.png", "clips")
        }

        /* ---------- archives and files ---------- */
        "zip" => {
            let items = a.paths("paths")?;
            let to = out(&format!("{}.zip", if items.len() > 1 { "Files".into() } else { stem(&items[0]) }))?;
            let mut j = a.job();
            saved(&files::zip(&items, &to, &mut |p| j.go(p))?)
        }
        "unzip" => {
            let p = a.path("path")?;
            let mut j = a.job();
            // no archive may fill the disk: it can use at most the free space, less 2 GB
            let to = drives::known("downloads")?;
            let free = drives::space(&to.to_string_lossy())?.0.saturating_sub(2 << 30);
            saved(&files::unzip(&p, &files::free_path(&to, &stem(&p)), free, &mut |p| j.go(p))?)
        }
        "duplicates" => {
            let mut j = a.job();
            Ok(files::duplicates(&a.paths("paths")?, &mut |p| j.go(p))?.iter().map(|g| h.infos(g)).collect())
        }
        "largest" => {
            let mut j = a.job();
            Ok(json!(files::largest(&a.path("path")?, 40, &mut |p| j.go(p))?))
        }
        "hash" => Ok(json!(superdock_core::signing::sha256_file(&a.path("path")?)?)),
        "recycle" => {
            let paths = a.paths("paths")?;
            drives::recycle(&paths)?;
            h.store.log("files", &json!({"did": "Recycled", "n": paths.len()}))?;
            Ok(Value::Null)
        }
        "rename_plan" => Ok(json!(files::rename_plan(&a.paths("paths")?, a.text("pattern")?)?)),
        "rename" => {
            let plan = files::rename_plan(&a.paths("paths")?, a.text("pattern")?)?;
            files::rename(&plan)?;
            keep_undo("Renamed", &plan)
        }
        "tidy_plan" => {
            let p = files::tidy_plan(&a.path("path")?)?;
            Ok(json!(p.into_iter().map(|(k, v)| (k, v.len())).collect::<Vec<_>>()))
        }
        "tidy" => {
            let mut j = a.job();
            let (moved, failed) = files::tidy(&a.path("path")?, &mut |p| j.go(p))?;
            let mut v = keep_undo("Tidied", &moved)?;
            v["failed"] = json!(failed);
            Ok(v)
        }
        "move" | "copy_to" => {
            let (from, to) = (a.paths("paths")?, a.path("to")?);
            if !to.is_dir() {
                return Err("Choose a folder".into());
            }
            let mut moves = Vec::new();
            for f in from {
                let t = files::free_path(&to, &f.file_name().unwrap_or_default().to_string_lossy());
                if name == "move" {
                    files::move_file(&f, &t)?;
                } else if f.is_dir() {
                    return Err("Copy the files inside that folder instead".into());
                } else {
                    std::fs::copy(&f, &t)?;
                }
                moves.push(files::Move { from: f, to: t });
            }
            if name == "copy_to" {
                return Ok(json!({"files": h.infos(&moves.into_iter().map(|m| m.to).collect::<Vec<_>>())}));
            }
            keep_undo("Moved", &moves)
        }
        "undo" => {
            let id = a.int("id")?;
            let row = h.store.logged("moves", 100)?.into_iter().find(|r| r.0 == id).ok_or("That can no longer be undone")?;
            let moves: Vec<files::Move> = serde_json::from_value(row.2["moves"].clone())?;
            let n = files::undo(&moves)?;
            h.store.unlog(id)?;
            Ok(json!({"n": n, "files": h.infos(&moves.into_iter().map(|m| m.from).collect::<Vec<_>>())}))
        }

        "pdf" => pdf_tool(a),
        "video" => video_tool(a),
        "video_length" => Ok(json!(video::length(&a.path("path")?)?)),
        "transcribe" => {
            let j = a.job();
            let p = a.path("path")?;
            let mut said = Vec::new();
            recognise::dictate(j.on.clone(), Some(&p), |t| {
                h.tell(json!({"t": "said", "text": t, "file": true}));
                said.push(t);
            })?;
            Ok(json!(said.join(". ")))
        }
        _ => Err(Fail(format!("SuperDock does not know {name}"))),
    }
}

/// Moves are written down, so they can be put back even after a restart.
fn keep_undo(did: &str, moves: &[files::Move]) -> R {
    let h = host();
    let id = if moves.is_empty() { 0 } else { h.store.log("moves", &json!({"did": did, "moves": moves}))? };
    Ok(json!({"undo": id, "n": moves.len(), "files": h.infos(&moves.iter().map(|m| m.to.clone()).collect::<Vec<_>>())}))
}

pub fn read_picture(p: &Path) -> R {
    read(any_picture(p)?)
}
/// The words in a picture, and what any QR code in it says.
pub fn read(im: Picture) -> R {
    let codes = images::read_qr(&im);
    let mut all = vec![recognised(im)?.text];
    all.extend(codes);
    all.retain(|t| !t.is_empty());
    Ok(json!(all.join("\n")))
}
fn recognised(im: Picture) -> R<recognise::Text> {
    let max = recognise::largest();
    let (w, h) = (im.width(), im.height());
    let im = if w.max(h) > max {
        im.thumbnail(max, max)
    } else if w.max(h) * 2 <= max && w * h <= 1_000_000 {
        // letters on a screen are small for the engine, and it reads them better at twice the size
        im.resize(w * 2, h * 2, superdock_core::image::imageops::FilterType::Triangle)
    } else {
        im
    }
    .to_rgba8();
    Ok(recognise::text(&im, im.width(), im.height())?)
}

fn pdf_tool(a: &Args) -> R {
    let paths = a.paths("paths")?;
    let p = &paths[0];
    let (did, text) = (a.text("do")?, a.some("text").unwrap_or(""));
    let mut j = a.job();
    let id = j.on.clone();
    let mut go = |x: f32| j.go(x);
    let open = |pw: Option<&str>| pdf::open(p, pw);
    let pw = a.some("password");
    let save = |d, end: &str| -> R {
        let to = out(&format!("{}{end}.pdf", if paths.len() > 1 { "Files".into() } else { stem(p) }))?;
        saved(&pdf::save(d, &to)?)
    };
    match did {
        "Merge" => {
            if paths.len() < 2 {
                return Err("Choose two PDFs or more".into());
            }
            save(pdf::merge(&paths, &mut go)?, " merged")
        }
        "Split" => {
            // each part of "1-3, 4, 5-" becomes a file of its own, and nothing typed means one file for each page
            let count = pdf::page_count(p)?;
            let parts: Vec<Vec<u32>> = if text.trim().is_empty() {
                (1..=count as u32).map(|n| vec![n]).collect()
            } else {
                text.split(',').map(|t| pdf::ranges(t, count)).collect::<Result<_, _>>()?
            };
            let mut made = Vec::new();
            for (n, part) in parts.iter().enumerate() {
                if !go(n as f32 / parts.len() as f32) {
                    break;
                }
                let to = out(&format!("{} part {}.pdf", stem(p), n + 1))?;
                made.push(pdf::save(pdf::pick(open(pw)?, part)?, &to)?);
            }
            Ok(host().infos(&made))
        }
        "Compress" => {
            let d = pdf::compress(open(pw)?, &mut go)?;
            let mut v = save(d, " small")?;
            v["from"] = json!(std::fs::metadata(p)?.len());
            Ok(v)
        }
        "Rotate" => save(pdf::rotate(open(pw)?, a.int("turn").unwrap_or(90))?, " turned"),
        "Reorder" => save(pdf::pick(open(pw)?, &pdf::ranges(text, pdf::page_count(p)?)?)?, " new order"),
        "Remove pages" => {
            let count = pdf::page_count(p)?;
            let gone = pdf::ranges(text, count)?;
            let stay: Vec<u32> = (1..=count as u32).filter(|n| !gone.contains(n)).collect();
            if stay.is_empty() {
                return Err("A PDF needs at least one page".into());
            }
            save(pdf::pick(open(pw)?, &stay)?, " shorter")
        }
        "Protect" => save(pdf::protect(open(None)?, text)?, " protected"),
        "Unlock" => save(open(Some(text))?, " unlocked"),
        "Sign" => {
            let sign = images::open(&a.path("sign")?)?;
            save(pdf::sign(open(pw)?, &sign)?, " signed")
        }
        "Watermark" => save(pdf::watermark(open(pw)?, text)?, " marked"),
        "Page numbers" => save(pdf::page_numbers(open(pw)?)?, " numbered"),
        "Stamp" => save(pdf::stamp(open(pw)?, text)?, " stamped"),
        "Crop" => save(pdf::crop(open(pw)?, a.num("share")?.clamp(0.0, 40.0) as f32 / 100.0)?, " cropped"),
        "Extract text" => Ok(json!({"text": pdf::text(&open(pw)?)?})),
        "Images to PDF" => save(pdf::from_images(&paths, &mut go)?, ""),
        "To PDF" => save(pdf::from_text(&a.get::<Vec<pdf::Para>>("paras")?)?, ""),
        "Pages to images" => {
            let mut made = Vec::new();
            let mut fail = None;
            recognise::pdf_pages(p, pw, 1600, |n, all, png| {
                let r = out(&format!("{} page {}.png", stem(p), n + 1))
                    .and_then(|to| Ok(files::write_whole(&to, &png).map(|_| made.push(to))?));
                fail = r.err();
                fail.is_none() && go((n + 1) as f32 / all as f32)
            })?;
            match fail {
                Some(e) => Err(e),
                None => Ok(host().infos(&made)),
            }
        }
        "Searchable scan" => {
            let mut pages = Vec::new();
            let mut fail = None;
            recognise::pdf_pages(p, pw, 2200, |n, all, png| {
                match images::from_bytes(&png).map_err(Fail::from).and_then(recognised) {
                    Ok(t) => {
                        pages.push(t.words.into_iter().map(|w| pdf::Word { t: w.t, x: w.x, y: w.y, w: w.w, h: w.h }).collect())
                    }
                    Err(e) => fail = Some(e),
                }
                fail.is_none() && go((n + 1) as f32 / all as f32)
            })?;
            if let Some(e) = fail {
                return Err(e);
            }
            if !id.load(std::sync::atomic::Ordering::Relaxed) {
                return Err("Cancelled".into());
            }
            save(pdf::add_words(open(pw)?, &pages)?, " searchable")
        }
        _ => Err("SuperDock does not know that PDF tool".into()),
    }
}

fn video_tool(a: &Args) -> R {
    use video::Keep;
    let paths = a.paths("paths")?;
    let (p, did) = (&paths[0], a.text("do")?);
    let start = a.num("start").unwrap_or(0.0).max(0.0);
    let end = a.num("end").ok().filter(|e| *e > 0.0);
    let mut j = a.job();
    let cut = |end_name: &str, ext: &str, height, keep, j: &mut Job| -> R<PathBuf> {
        let to = out(&format!("{}{end_name}.{ext}", stem(p)))?;
        Ok(video::cut(p, &to, start, end, height, keep, |x| j.go(x))?)
    };
    let made = match did {
        "MP4" => {
            cut(" cut", "mp4", if ["mp4", "m4v"].contains(&ext(p).as_str()) { None } else { Some(1080) }, Keep::All, &mut j)?
        }
        "1080p" => cut(" 1080p", "mp4", Some(1080), Keep::All, &mut j)?,
        "720p" => cut(" 720p", "mp4", Some(720), Keep::All, &mut j)?,
        "Audio only" => cut("", "m4a", None, Keep::Sound, &mut j)?,
        "Mute" => cut(" muted", "mp4", if ext(p) == "mp4" { None } else { Some(1080) }, Keep::Picture, &mut j)?,
        "Fit 25 MB" => {
            // Windows picks how many bits each size gets, so try smaller sizes until one fits
            let mut last = None;
            for height in [1080, 720, 480] {
                let made = cut(" small", "mp4", Some(height), Keep::All, &mut j)?;
                if std::fs::metadata(&made)?.len() <= 25_000_000 {
                    last = Some(made);
                    break;
                }
                std::fs::remove_file(&made)?;
            }
            last.ok_or("This clip is too long for 25 MB. Choose a shorter part")?
        }
        "Join" => {
            if paths.len() < 2 {
                return Err("Choose two videos or more".into());
            }
            video::join(&paths, &out("Joined.mp4")?)?
        }
        "GIF" => gif(p, start, end, &mut j)?,
        _ => return Err("SuperDock does not know that video tool".into()),
    };
    saved(&made)
}
fn ext(p: &Path) -> String {
    p.extension().unwrap_or_default().to_string_lossy().to_lowercase()
}

fn gif(p: &Path, start: f64, end: Option<f64>, j: &mut Job) -> R<PathBuf> {
    use superdock_core::image::{codecs::gif::*, Delay, Frame, RgbaImage};
    let long = video::length(p)?;
    let end = end.unwrap_or(long).min(long);
    // shortcut: 30 seconds at 10 frames each, because a longer GIF gets larger than the video itself
    if end - start > 30.0 {
        return Err("A GIF can be 30 seconds long. Choose a shorter part".into());
    }
    let n = ((end - start) * 10.0).max(1.0) as usize;
    let times: Vec<f64> = (0..n).map(|k| start + k as f64 / 10.0).collect();
    let to = out(&format!("{}.gif", stem(p)))?;
    let part = to.with_extension("gif-part");
    let mut fail = None;
    let work = (|| -> R<()> {
        let mut g = GifEncoder::new_with_speed(std::io::BufWriter::new(std::fs::File::create(&part)?), 20);
        g.set_repeat(Repeat::Infinite).map_err(|e| e.to_string())?;
        let r = video::frames(p, &times, 480, |k, w, h, rgba| {
            let Some(im) = RgbaImage::from_raw(w, h, rgba) else { return false };
            fail = g.encode_frame(Frame::from_parts(im, 0, 0, Delay::from_numer_denom_ms(100, 1))).err().map(|e| e.to_string());
            fail.is_none() && j.go((k + 1) as f32 / n as f32)
        });
        if let Some(e) = fail.take() {
            return Err(Fail(e));
        }
        Ok(r?)
    })();
    if let Err(e) = work {
        let _ = std::fs::remove_file(&part);
        return Err(e);
    }
    std::fs::rename(&part, &to)?;
    Ok(to)
}

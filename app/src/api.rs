//! Everything the page can ask Windows for. One place, so it is easy to see what the page can do.

use crate::host::*;
use crate::{agents, docky, share, shell, tools, upkeep, watch};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering::*;
use superdock_core::{images, license, notify, packages, signing};
use superdock_windows::{
    apps, audio, capture, clipboard, drives, input, media, network, overlay, procs, radio, registry, system, wins,
};

pub fn run(name: &str, a: &Args) -> R {
    let h = host();
    let done = Ok(Value::Null);
    match name {
        /* ---------- start and settings ---------- */
        "boot" => boot(),
        "save" => {
            let v: serde_json::Map<String, Value> = a.get("values")?;
            if v.keys().any(|k| k.starts_with("host.")) {
                return Err("That setting belongs to SuperDock".into());
            }
            h.store.set_many(v.iter().map(|(k, v)| (k.as_str(), v)))?;
            watch::settings(&v);
            done
        }
        "shape" => shell::shape(a),
        "screen" => shell::to_screen(a.some("to")),
        // where the pointer is, in real pixels from our window's top left
        "pointer" => {
            let ((x, y), w) = (capture::pointer(), wins::place(h.main));
            Ok(json!([x - w.x, y - w.y]))
        }
        "active" => {
            wins::bring(h.main)?;
            done
        }
        "back" => {
            let f = h.front.load(SeqCst);
            if wins::front() == h.main && wins::exists(f) {
                wins::bring(f)?;
            }
            done
        }
        "backdrop" => shell::backdrop(a),
        "want" => {
            let w = &input::WANT;
            w.keys.store(a.on("keys"), SeqCst);
            w.clicks.store(a.on("clicks"), SeqCst);
            w.moves.store(a.on("moves"), SeqCst);
            w.hold_close.store(a.on("hold"), SeqCst);
            w.double_ctrl.store(a.on("ctrl"), SeqCst);
            w.caps_popup.store(a.on("capsPopup"), SeqCst);
            w.shake.store(a.on("shake"), SeqCst);
            w.caps.store(a.int("caps").unwrap_or(0).clamp(0, 2) as u32, SeqCst);
            input::refresh();
            done
        }
        "effects" => shell::effects(a),
        "shortcuts" => {
            let list: Vec<(String, String)> = a.get("list")?;
            Ok(json!(input::set_shortcuts(&list)))
        }
        "codes" => {
            let c: Vec<String> = a.get("codes")?;
            input::set_codes(c.into_iter().filter(|c| c.chars().count() >= 2).collect());
            done
        }
        "cancel" => {
            h.cancel(a.0["job"].as_u64().unwrap_or(0));
            done
        }
        "autostart" => {
            system::set_starts_with_windows(a.on("on"))?;
            done
        }
        "desktop_shortcut" => {
            let me = std::env::current_exe()?;
            apps::shortcut(&drives::known("desktop")?.join("SuperDock.lnk"), &me, "SuperDock")?;
            done
        }
        "quit" => {
            h.app.exit(0);
            done
        }
        "restart" => crate::restart(),
        "log_page" => {
            tracing::error!(page = %superdock_core::private::redact(&a.text("text")?.chars().take(2000).collect::<String>()), "the page had a problem");
            done
        }

        /* ---------- clipboard ---------- */
        "copy" => {
            clipboard::write_text(a.text("text")?, a.on("private"))?;
            done
        }
        "copy_files" => {
            clipboard::write_files(&a.paths("paths")?)?;
            done
        }
        "copy_picture" => {
            let im = images::open(&a.path("path")?)?;
            let mut bmp = Vec::new();
            // Windows apps expect a plain bitmap, the others take the PNG
            image_bmp(&im, &mut bmp)?;
            clipboard::write_picture(&bmp, &images::encode(&im, images::Format::Png, 100)?)?;
            done
        }
        "paste" => {
            let f = h.front.load(SeqCst);
            if !wins::exists(f) {
                return Err("Click in the window you want to paste into first".into());
            }
            wins::bring(f)?;
            std::thread::sleep(std::time::Duration::from_millis(80));
            input::paste();
            done
        }
        // a short code was typed: take it away and put the full text in its place
        "expand" => {
            let n = a.int("erase")?.clamp(0, 40) as usize;
            clipboard::write_text(a.text("text")?, true)?;
            input::erase(n);
            input::paste();
            done
        }
        "press" => {
            input::press_combo(a.text("keys")?)?;
            done
        }
        "forget_clip" => {
            let p = a.path("path")?;
            if p.starts_with(folder("clips")?) && p.exists() {
                std::fs::remove_file(p)?;
            }
            done
        }

        /* ---------- the screen ---------- */
        "shot" => {
            let p = match a.text("what")? {
                "area" => capture::area(a.get::<Area>("area")?.into())?,
                "window" => capture::window(h.front.load(SeqCst))?,
                "screen" => capture::area(wins::screen_of(h.main).0)?,
                _ => return Err("Choose what to capture".into()),
            };
            save_pixels(p, "Screenshot")
        }
        "pick_colour" => {
            input::WANT.picking.store(true, SeqCst);
            input::refresh();
            done
        }
        "read_screen" => tools::read(tools::picture(capture::area(a.get::<Area>("area")?.into())?)?),
        "read_picture" => tools::read_picture(&a.path("path")?),
        "rest" => shell::rest(a.on("on")),
        "record" => shell::record(a),
        "record_pause" => shell::record_pause(a.on("on")),
        "record_stop" => shell::record_stop(),
        "magnify" => {
            overlay::magnify(a.0["zoom"].as_u64().map(|z| z as u32))?;
            done
        }
        "dim" => {
            watch::set_dim(a.0["percent"].as_u64().map(|p| p as u32));
            done
        }
        "peek" => {
            let p = capture::window(a.int("id")? as isize)?;
            let im = tools::picture(p)?.thumbnail(360, 240);
            Ok(json!(h.serve_bytes(images::encode(&im, images::Format::Jpg, 80)?, "image/jpeg")))
        }

        /* ---------- windows and Windows ---------- */
        "windows" => Ok(json!(wins::list())),
        "bring" => {
            wins::bring(a.int("id")? as isize)?;
            done
        }
        "close_window" => {
            wins::close(a.int("id")? as isize)?;
            done
        }
        "front" => Ok(json!(wins::about(h.front.load(SeqCst)))),
        "snap" => {
            let to: [f64; 4] = a.get("to")?;
            if to.iter().any(|v| !(0.0..=1.0).contains(v)) {
                return Err("That is not a layout".into());
            }
            let id = h.front.load(SeqCst);
            let old = wins::snap(id, to)?;
            Ok(json!({"id": id, "app": wins::about(id).app, "old": old}))
        }
        "selection" => watch::selection(),
        // where every open window is, so a saved layout can put them back
        "layout" => Ok(wins::list()
            .into_iter()
            .filter(|w| !w.minimized)
            .map(|w| {
                let p = wins::place(w.id);
                json!({"app": w.app, "title": w.title, "x": p.x, "y": p.y, "w": p.w, "h": p.h})
            })
            .collect()),
        "set_layout" => {
            let want: Vec<Spot> = a.get("windows")?;
            let mut open = wins::list();
            let mut n = 0;
            for s in &want {
                // the same title first, then any window of that app
                let at = open
                    .iter()
                    .position(|w| w.app == s.app && w.title == s.title)
                    .or_else(|| open.iter().position(|w| w.app == s.app));
                let Some(w) = at.map(|k| open.remove(k)) else { continue };
                match wins::restore_to(w.id, s.place.into()) {
                    Ok(()) => n += 1,
                    Err(e) => tracing::debug!(error = %e, "window not placed"),
                }
            }
            Ok(json!({"n": n, "of": want.len()}))
        }
        "unsnap" => {
            wins::move_to(a.int("id")? as isize, a.get::<Area>("old")?.into())?;
            done
        }
        "windows_do" => {
            match a.text("what")? {
                "dark" => system::set_dark(!system::is_dark())?,
                "desk" => system::show_desktop(),
                "wins" => system::all_windows(),
                "sleep" => system::sleep()?,
                "lockpc" => system::lock_pc()?,
                "cast" => system::cast(),
                "bar" => system::set_taskbar_hides(!system::taskbar_hides()),
                "files" => apps::reveal(&drives::known("downloads")?)?,
                "settings" => system::open_settings("")?,
                "emoji" => {
                    let f = h.front.load(SeqCst);
                    if wins::exists(f) {
                        wins::bring(f)?;
                    }
                    system::emoji();
                }
                _ => return Err("SuperDock does not know that control".into()),
            }
            Ok(windows_state())
        }
        "windows_state" => Ok(windows_state()),
        "open_settings" => {
            system::open_settings(a.text("page")?)?;
            done
        }
        "awake" => {
            // Windows forgets this when the thread that asked ends, so the main thread asks
            let on = a.on("on");
            h.app.run_on_main_thread(move || system::awake(on))?;
            done
        }
        "lock_keyboard" => {
            input::lock_keyboard(a.int("seconds")?.clamp(0, 120) as u64);
            done
        }
        "stats" => Ok(json!(system::stats()?)),
        "battery" => Ok(json!(system::battery())),
        "displays" => Ok(json!(system::displays())),
        "brightness" => {
            let v = a.int("v")?.clamp(0, 100) as u32;
            match a.some("id") {
                Some(id) => system::set_brightness(id, v)?,
                None => {
                    // one move for every screen that can be set
                    let set: Vec<_> = system::displays().into_iter().filter(|d| d.brightness.is_some()).collect();
                    if set.is_empty() {
                        return Err("No screen here lets Windows change its brightness".into());
                    }
                    for d in set {
                        system::set_brightness(&d.id, v)?;
                    }
                }
            }
            done
        }
        "tint" => {
            system::tint(a.text("id")?, a.int("warmth")?.clamp(0, 100) as u32, a.int("dim")?.clamp(0, 80) as u32)?;
            done
        }
        "refresh_rate" => {
            system::set_rate(a.text("id")?, a.int("hz")?.max(0) as u32)?;
            done
        }
        "desktops" => {
            let (names, at) = system::desktops();
            Ok(json!({"names": names, "at": at}))
        }
        "desktop" => {
            match a.text("do")? {
                "go" => system::next_desktop(a.int("by")?.clamp(-20, 20) as i32),
                "new" => system::new_desktop(),
                "close" => system::close_desktop(),
                "name" => system::name_desktop(a.int("n")?.max(0) as usize, a.text("name")?)?,
                _ => return Err("SuperDock does not know that".into()),
            }
            done
        }
        "guard" => Ok(json!(system::in_use().into_iter().map(|(k, app)| json!({"kind": k, "app": app})).collect::<Vec<_>>())),

        /* ---------- sound ---------- */
        "volume" => Ok(json!(audio::level(a.on("mic"))?)),
        "set_volume" => {
            audio::set_level(a.int("v")?.clamp(0, 100) as u32)?;
            done
        }
        "mute" => {
            audio::set_muted(a.on("mic"), a.on("on"))?;
            done
        }
        "outputs" => Ok(json!(audio::outputs()?)),
        "set_output" => {
            audio::set_output(a.text("id")?)?;
            done
        }
        "app_volumes" => Ok(json!(audio::apps()?)),
        "set_app_volume" => {
            audio::set_app(a.text("name")?, a.0["v"].as_u64().map(|v| v.min(100) as u32), a.0["muted"].as_bool())?;
            done
        }
        "playing" => Ok(watch::playing()),
        "media" => {
            media::act(match a.text("do")? {
                "toggle" => media::Do::Toggle,
                "next" => media::Do::Next,
                "back" => media::Do::Back,
                "seek" => media::Do::Seek(a.num("at")?.max(0.0)),
                _ => return Err("SuperDock does not know that".into()),
            })?;
            done
        }
        "lyrics" => lyrics(a.text("title")?, a.text("artist")?),
        "listen" => shell::listen(a.on("on")),

        /* ---------- apps ---------- */
        "find" => {
            let rows = h.store.find(a.text("text")?, a.int("limit").unwrap_or(12).clamp(1, 50) as u32)?;
            Ok(rows.into_iter().map(|(n, t, s)| json!({"name": n, "target": t, "source": s})).collect::<Vec<_>>().into())
        }
        "start" => {
            let t = a.text("target")?;
            if !h.store.is_indexed(t)? {
                return Err("That app or file is not in the list anymore".into());
            }
            let p = Path::new(t);
            if p.is_absolute() {
                apps::open(p)?;
            } else {
                apps::start(t)?;
            }
            h.store.mark_used(t)?;
            done
        }
        "icon" => {
            let t = a.text("target")?;
            let p = Path::new(t);
            if !h.store.is_indexed(t)? && !h.may_use(p) {
                return Err("That is not in the list".into());
            }
            icon(t, a.int("size").unwrap_or(48).clamp(16, 256) as i32, a.on("thumb"))
        }
        "reindex" => Ok(json!(upkeep::index()?)),
        "installed" => Ok(json!(apps::installed())),
        "uninstall" => {
            apps::uninstall(a.text("key")?)?;
            done
        }
        "leftovers" => {
            let all = apps::leftovers(a.text("name")?, a.text("folder")?);
            let job = a.job();
            Ok(all.iter().filter_map(|p| Some(json!({"path": p, "name": h.info(p).ok()?["name"], "size": superdock_core::files::folder_size(p, &|| job.on.load(Relaxed))}))).collect())
        }
        "open_link" => {
            apps::open_link(a.text("url")?)?;
            done
        }
        "open" => {
            apps::open(&a.path("path")?)?;
            done
        }
        "open_with" => {
            apps::open_with(&a.path("path")?)?;
            done
        }
        "reveal" => {
            apps::reveal(&a.path("path")?)?;
            done
        }
        "choose" => {
            let kinds: Option<(String, String)> = a.get("kinds").unwrap_or(None);
            let kinds = kinds.as_ref().map(|(a, b)| (a.as_str(), b.as_str()));
            Ok(h.infos(&apps::choose(h.main, a.on("folder"), a.on("many"), kinds)?))
        }
        "drag_out" => {
            let paths = a.paths("paths")?;
            let (tx, rx) = std::sync::mpsc::channel();
            h.app.run_on_main_thread(move || {
                let _ = tx.send(apps::drag(host().main, &paths));
            })?;
            Ok(json!(rx.recv().map_err(|_| Fail("The drag did not finish".into()))??))
        }
        "wallpaper" => Ok(json!(apps::wallpaper().map(|p| h.serve_file(&p)))),
        "set_wallpaper" => {
            apps::set_wallpaper(&a.path("path")?)?;
            done
        }

        /* ---------- network ---------- */
        "radios" => Ok(json!(radio::list()?)),
        "radio" => {
            radio::set(a.text("kind")?, a.on("on"))?;
            Ok(json!(radio::list()?))
        }
        "network" => Ok(json!(network::now())),
        "wifi_password" => {
            let (name, key) = network::wifi_password()?;
            Ok(json!({"name": name, "key": key}))
        }
        "ports" => Ok(json!(network::ports()?)),
        "free_port" => {
            network::free_port(a.int("port")?.clamp(1, 65535) as u16, a.int("pid")?.max(0) as u32)?;
            done
        }

        /* ---------- programs ---------- */
        "running" => Ok(json!(procs::running()?)),
        "end_app" => Ok(json!(procs::end_app(a.text("name")?)?)),
        "startup" => Ok(json!(procs::startup())),
        "set_startup" => {
            procs::set_startup(a.text("id")?, a.on("on"))?;
            done
        }
        "holders" => Ok(json!(procs::holders(&procs::files_of(&a.path("path")?))?)),
        "end_holder" => {
            procs::end_holder(&procs::files_of(&a.path("path")?), a.int("pid")?.max(0) as u32)?;
            done
        }
        "vpn" => vpn(a),
        "share" => share::start(&a.paths("paths")?),
        "share_stop" => {
            share::stop();
            done
        }

        /* ---------- notifications ---------- */
        "notes" => {
            let local = local_folder()?;
            let list = notify::read(&notify::default_file(&local), a.int("after").unwrap_or(0))?;
            Ok(list.into_iter().map(|n| json!({"id": n.id, "app": app_name(&n.app), "title": n.title, "text": n.text, "at": n.at, "code": notify::code(&n.text)})).collect())
        }

        /* ---------- kept secrets ---------- */
        "vault" => Ok(serde_json::from_str(&h.secret("vault")?.unwrap_or_else(|| "[]".into()))?),
        "set_vault" => {
            let v: Vec<Value> = a.get("list")?;
            h.set_secret("vault", &if v.is_empty() { String::new() } else { serde_json::to_string(&v)? })?;
            done
        }

        /* ---------- counted ---------- */
        "counted" => {
            let kind = a.text("kind")?;
            if !["app", "net"].contains(&kind) {
                return Err("That is not counted".into());
            }
            Ok(json!(h.store.counted(kind, a.text("since")?)?))
        }
        "log" => Ok(h
            .store
            .logged(a.text("kind")?, 100)?
            .into_iter()
            .map(|(id, at, d)| json!({"id": id, "at": at, "data": d}))
            .collect()),

        /* ---------- installed apps for SuperDock, updates and the licence ---------- */
        "packages" => {
            let all = packages::list(&h.store)?;
            Ok(all.into_iter().map(|p| json!({"m": p.manifest, "at": p.at})).collect())
        }
        "package_check" => {
            let p = a.path("path")?;
            let c = packages::check(&h.store, &p, signing::release_key())?;
            Ok(
                json!({"m": c.manifest, "trusted": c.trusted, "installed": c.installed, "bytes": c.bytes, "hash": signing::sha256_file(&p)?, "path": p}),
            )
        }
        "package_install" => {
            let agreed: Vec<packages::Permission> = a.get("agreed")?;
            let i = packages::install(
                &h.store,
                &folder("packages")?,
                &a.path("path")?,
                signing::release_key(),
                &agreed,
                a.text("hash")?,
            )?;
            Ok(json!(i.manifest))
        }
        "package_remove" => {
            packages::uninstall(&h.store, &folder("packages")?, a.text("id")?)?;
            done
        }
        "package_start" => {
            let (program, at) = packages::program(&h.store, a.text("id")?)?;
            std::process::Command::new(program).current_dir(at).spawn()?;
            done
        }
        "update_check" => {
            let u = superdock_core::update::check(&a.path("path")?, signing::release_key(), env!("CARGO_PKG_VERSION"))?;
            Ok(json!({"version": u.version, "notes": u.notes}))
        }
        "update_apply" => {
            let u = superdock_core::update::apply(
                &a.path("path")?,
                signing::release_key(),
                env!("CARGO_PKG_VERSION"),
                &std::env::current_exe()?,
            )?;
            h.store.log("update", &json!({"did": "Updated", "version": u.version}))?;
            crate::restart()
        }
        "update_back" => {
            superdock_core::update::rollback(&std::env::current_exe()?)?;
            h.store.log("update", &json!({"did": "Went back", "version": env!("CARGO_PKG_VERSION")}))?;
            crate::restart()
        }
        "licence" => {
            if let Some(t) = a.0["text"].as_str() {
                let now = superdock_core::now_ms();
                if let license::Status::Invalid { why } = license::check(signing::release_key(), Some(t), now) {
                    return Err(Fail(why));
                }
                h.set_secret("licence", t.trim())?;
            }
            Ok(json!(license::check(signing::release_key(), h.secret("licence")?.as_deref(), superdock_core::now_ms())))
        }

        /* ---------- upkeep ---------- */
        "drives" => Ok(json!(drives::list())),
        "eject" => {
            drives::eject(a.text("root")?)?;
            done
        }
        "storage" => upkeep::storage(a),
        "storage_clear" => upkeep::storage_clear(a.text("id")?),
        "app_updates" => upkeep::app_updates(),
        "app_update" => upkeep::app_update(a.text("id")?),
        "backup" => Ok(json!(h.store.backup()?)),
        "open_data" => {
            apps::open(&h.data)?;
            done
        }
        "watch" => watch::folders(&a.get::<Vec<String>>("folders")?),
        "terminal" => upkeep::terminal(a),

        /* ---------- agents and the assistant ---------- */
        n if n.starts_with("pass_") => crate::vault::run(n, a),
        n if n.starts_with("recent_") => watch::recent(n, a),
        n if n.starts_with("agent_") => agents::run(n, a),
        n if n.starts_with("docky_") => docky::run(n, a),
        n if n.starts_with("mcp_") => crate::mcp::run(n, a),
        n => tools::run(n, a),
    }
}

pub fn icon(target: &str, size: i32, thumbnail: bool) -> R {
    let im = tools::picture(apps::icon(target, size, thumbnail)?)?;
    Ok(json!(host().serve_bytes(images::encode(&im, images::Format::Png, 100)?, "image/png")))
}

/// A part of the screen, in real pixels.
#[derive(Clone, Copy, serde::Deserialize)]
pub struct Area {
    x: i32,
    y: i32,
    w: i32,
    h: i32,
}
impl From<Area> for wins::Rect {
    fn from(a: Area) -> Self {
        wins::Rect { x: a.x, y: a.y, w: a.w.clamp(1, 32_000), h: a.h.clamp(1, 32_000) }
    }
}

/// One window in a saved layout.
#[derive(serde::Deserialize)]
struct Spot {
    app: String,
    title: String,
    #[serde(flatten)]
    place: Area,
}

fn boot() -> R {
    let h = host();
    let places = ["Downloads", "Documents", "Desktop", "Pictures"];
    let places: serde_json::Map<String, Value> =
        places.iter().filter_map(|k| Some((k.to_string(), json!(drives::known(&k.to_lowercase()).ok()?)))).collect();
    let mut all = h.store.all()?;
    all.retain(|k, _| !k.starts_with("host."));
    let screen = wins::screen_of(h.main);
    Ok(json!({
        "settings": all,
        "version": env!("CARGO_PKG_VERSION"),
        "user": std::env::var("USERNAME").unwrap_or_default(),
        "pc": std::env::var("COMPUTERNAME").unwrap_or_default(),
        "places": places,
        "autostart": system::starts_with_windows(),
        "battery": system::battery(),
        "screen": screen.0,
        "crashed": crate::crashed_last_time(),
        "signed": signing::release_key().is_some(),
        "back": std::env::current_exe().is_ok_and(|p| superdock_core::update::can_roll_back(&p)),
        "data": h.data,
    }))
}

fn windows_state() -> Value {
    json!({"dark": system::is_dark(), "bar": system::taskbar_hides()})
}

pub fn local_folder() -> R<PathBuf> {
    std::env::var_os("LOCALAPPDATA").map(PathBuf::from).ok_or_else(|| "Windows gave no folder for app data".into())
}

fn image_bmp(im: &tools::Picture, out: &mut Vec<u8>) -> R<()> {
    // see-through parts turn white, because old programs show them as black
    let rgba = im.to_rgba8();
    let (w, ht) = rgba.dimensions();
    let row = (w as usize * 3).div_ceil(4) * 4;
    let size = row * ht as usize;
    out.extend(b"BM");
    for v in [54 + size as u32, 0, 54, 40, w, ht] {
        out.extend(v.to_le_bytes());
    }
    out.extend([1, 0, 24, 0]);
    for v in [0, size as u32, 3780, 3780, 0, 0] {
        out.extend((v as u32).to_le_bytes());
    }
    for y in (0..ht).rev() {
        let from = out.len();
        for x in 0..w {
            let [r, g, b, a] = rgba.get_pixel(x, y).0;
            let on = |c: u8| ((c as u32 * a as u32 + 255 * (255 - a as u32)) / 255) as u8;
            out.extend([on(b), on(g), on(r)]);
        }
        out.resize(from + row, 0);
    }
    Ok(())
}

fn save_pixels(p: apps::Pixels, name: &str) -> R {
    let im = tools::picture(p)?;
    let at = folder("clips")?.join(format!("{name} {}.png", superdock_core::now_ms()));
    std::fs::write(&at, images::encode(&im, images::Format::Png, 100)?)?;
    let mut v = host().info(&at)?;
    v["url"] = json!(host().serve_file(&at));
    v["w"] = json!(im.width());
    v["h"] = json!(im.height());
    Ok(v)
}

/// Looks for a lyrics file next to the person's music. Nothing is looked up online.
fn lyrics(title: &str, artist: &str) -> R {
    let low = |s: &str| s.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_lowercase).collect::<String>();
    let (title, artist) = (low(title), low(artist));
    if title.is_empty() {
        return Ok(Value::Null);
    }
    let mut dirs = vec![(folder("lyrics")?, 0)];
    dirs.extend(drives::known("music").ok().map(|d| (d, 0)));
    let (mut best, mut seen) = (None, 0);
    while let Some((d, depth)) = dirs.pop() {
        for e in std::fs::read_dir(d).into_iter().flatten().flatten() {
            seen += 1;
            if seen > 50_000 {
                break;
            }
            let p = e.path();
            if e.file_type().is_ok_and(|t| t.is_dir()) {
                if depth < 4 {
                    dirs.push((p, depth + 1));
                }
            } else if p.extension().is_some_and(|x| x.eq_ignore_ascii_case("lrc")) {
                let n = low(&p.file_stem().unwrap_or_default().to_string_lossy());
                if n.contains(&title) && (best.is_none() || n.contains(&artist)) {
                    best = Some(p);
                }
            }
        }
    }
    let Some(p) = best else { return Ok(Value::Null) };
    if std::fs::metadata(&p)?.len() > 1 << 20 {
        return Err("That lyrics file is too large".into());
    }
    Ok(json!(String::from_utf8_lossy(&std::fs::read(p)?)))
}

/// VPN connections set up in Windows. Windows' own program does the connecting, so no password passes through here.
fn vpn(a: &Args) -> R {
    let names: Vec<String> = [local_or("APPDATA")?, local_or("ProgramData")?]
        .iter()
        .filter_map(|d| std::fs::read(d.join(r"Microsoft\Network\Connections\Pbk\rasphone.pbk")).ok())
        .flat_map(|b| {
            String::from_utf8_lossy(&b)
                .lines()
                .filter_map(|l| Some(l.trim().strip_prefix('[')?.strip_suffix(']')?.to_string()))
                .collect::<Vec<_>>()
        })
        .collect();
    if let Some(n) = a.some("name") {
        if !names.iter().any(|x| x == n) {
            return Err("That VPN is not set up in Windows".into());
        }
        let mut c = superdock_windows::quiet("rasdial.exe");
        c.arg(n);
        if !a.on("on") {
            c.arg("/disconnect");
        }
        if !c.output()?.status.success() {
            system::open_settings("network-vpn")?;
            return Err("Windows needs you to finish this in its own settings".into());
        }
    }
    let up = String::from_utf8_lossy(&superdock_windows::quiet("rasdial.exe").output()?.stdout).into_owned();
    Ok(names.into_iter().map(|n| json!({"name": n, "on": up.lines().any(|l| l.trim() == n)})).collect())
}
fn local_or(k: &str) -> R<PathBuf> {
    std::env::var_os(k).map(PathBuf::from).ok_or_else(|| Fail(format!("Windows gave no {k} folder")))
}

/// Windows lists store apps by a long id. The readable name is in the registry, or in the id itself.
fn app_name(id: &str) -> String {
    let path = format!("Software\\Classes\\AppUserModelId\\{id}");
    if let Some(n) = registry::text(registry::USER, &path, "DisplayName").filter(|n| !n.starts_with('@') && !n.trim().is_empty())
    {
        return n;
    }
    let short = id
        .split('!')
        .next_back()
        .filter(|s| !s.eq_ignore_ascii_case("app"))
        .unwrap_or_else(|| id.split('_').next().unwrap_or(id));
    short.rsplit(['.', '\\']).find(|s| !s.eq_ignore_ascii_case("exe")).unwrap_or(short).to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bitmaps_can_be_read_back() {
        let mut im = tools::Picture::new_rgba8(3, 2);
        im.as_mut_rgba8().unwrap().put_pixel(2, 1, superdock_core::image::Rgba([10, 20, 30, 255]));
        let mut b = Vec::new();
        image_bmp(&im, &mut b).unwrap();
        let back = images::from_bytes(&b).unwrap().to_rgba8();
        assert_eq!(back.dimensions(), (3, 2));
        assert_eq!(back.get_pixel(2, 1).0, [10, 20, 30, 255]);
        assert_eq!(back.get_pixel(0, 0).0, [255, 255, 255, 255], "see-through becomes white");
    }

    #[test]
    fn app_names_are_readable() {
        assert_eq!(app_name("Vendor.Notes_8wekyb!App"), "Notes");
        assert_eq!(app_name("C:\\Tools\\Player.exe"), "Player");
    }
}

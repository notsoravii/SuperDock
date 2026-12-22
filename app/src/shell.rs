//! Our own windows and the tray. One see-through window covers a screen, and only the parts the page draws on exist for the mouse.

use crate::host::*;
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::*};
use std::sync::{Arc, Mutex};
use superdock_core::{files, images};
use superdock_windows::{capture, drives, recognise, video, wins, wins::Rect};
use tauri::{Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

/// The desktop behind the panel when it was last sent, as one number.
static BEHIND: AtomicU64 = AtomicU64::new(0);
static BEHIND_AT: Mutex<[u32; 2]> = Mutex::new([0; 2]);
static SHAPE: Mutex<Vec<Rect>> = Mutex::new(Vec::new());
/// True while the person wants SuperDock left out of screen sharing.
pub static UNSEEN: AtomicBool = AtomicBool::new(false);

pub fn handle(w: &WebviewWindow) -> isize {
    w.hwnd().map_or(0, |h| h.0 as isize)
}

const NO_NETWORK: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,OptimizationHints,Translate,AutofillServerCommunication \
    --disable-background-networking --disable-component-update --disable-sync --no-pings --autoplay-policy=no-user-gesture-required --renderer-process-limit=1";

fn window(app: &tauri::AppHandle, name: &str, page: &str) -> tauri::Result<WebviewWindow> {
    let mut w = WebviewWindowBuilder::new(app, name, WebviewUrl::App(page.into()))
        .title("SuperDock")
        .transparent(true)
        .decorations(false)
        .shadow(false)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(false)
        .visible(false)
        .disable_drag_drop_handler()
        .additional_browser_args(NO_NETWORK)
        // the page never leaves its own files, whatever a pasted link or a clip says
        .on_navigation(|u| u.host_str() == Some("tauri.localhost") || u.scheme() == "tauri");
    // a trial copy has its own data, and what the web view keeps is part of that
    if let Some(d) = std::env::var_os("SUPERDOCK_DATA") {
        w = w.data_directory(PathBuf::from(d).join("web"));
    }
    w.build()
}

pub fn make_main(app: &tauri::AppHandle) -> tauri::Result<WebviewWindow> {
    let w = window(app, "main", "index.html")?;
    listen_to_page(&w)?;
    Ok(w)
}

/// Dropped and chosen files arrive here with their real places on the disk, which a page alone cannot see.
fn listen_to_page(w: &WebviewWindow) -> tauri::Result<()> {
    use webview2_com::{
        Microsoft::Web::WebView2::Win32::*, PermissionRequestedEventHandler, ProcessFailedEventHandler,
        WebMessageReceivedEventHandler,
    };
    use windows_core::{Interface, PWSTR};
    let page = w.clone();
    w.with_webview(move |v| unsafe {
        let Ok(core) = v.controller().CoreWebView2() else { return };
        if let Ok(s) = core.Settings() {
            let _ = s.SetIsStatusBarEnabled(false);
            let _ = s.SetIsZoomControlEnabled(false);
            let _ = s.SetAreDefaultContextMenusEnabled(cfg!(debug_assertions));
        }
        let mut token = 0;
        let files = WebMessageReceivedEventHandler::create(Box::new(|_, e| {
            let Some(e) = e else { return Ok(()) };
            let mut text = PWSTR::null();
            e.WebMessageAsJson(&mut text)?;
            let json = text.to_string().unwrap_or_default();
            windows::Win32::System::Com::CoTaskMemFree(Some(text.0 as _));
            let Some(id) = serde_json::from_str::<Value>(&json).ok().and_then(|v| v["files"].as_u64()) else { return Ok(()) };
            let list = e.cast::<ICoreWebView2WebMessageReceivedEventArgs2>()?.AdditionalObjects()?;
            let mut n = 0;
            list.Count(&mut n)?;
            let mut found = Vec::new();
            for k in 0..n {
                let f: ICoreWebView2File = list.GetValueAtIndex(k)?.cast()?;
                let mut p = PWSTR::null();
                f.Path(&mut p)?;
                found.push(p.to_string().ok().filter(|p| !p.is_empty()).map(PathBuf::from));
                windows::Win32::System::Com::CoTaskMemFree(Some(p.0 as _));
            }
            if ready() {
                let info: Vec<Value> =
                    found.into_iter().map(|p| p.and_then(|p| host().info(&p).ok()).unwrap_or(Value::Null)).collect();
                host().tell(json!({"t": "files", "id": id, "files": info}));
            }
            Ok(())
        }));
        // Mirror and Dictation use the camera and microphone when the person opens them. The page needs nothing else
        let allow = PermissionRequestedEventHandler::create(Box::new(|_, e| {
            let Some(e) = e else { return Ok(()) };
            let mut kind = COREWEBVIEW2_PERMISSION_KIND::default();
            e.PermissionKind(&mut kind)?;
            let ours = matches!(kind, COREWEBVIEW2_PERMISSION_KIND_CAMERA | COREWEBVIEW2_PERMISSION_KIND_MICROPHONE);
            e.SetState(if ours { COREWEBVIEW2_PERMISSION_STATE_ALLOW } else { COREWEBVIEW2_PERMISSION_STATE_DENY })
        }));
        if let Err(e) = core.add_PermissionRequested(&allow, &mut token) {
            tracing::error!(error = %e, "the camera will not work");
        }
        if let Err(e) = core.add_WebMessageReceived(&files, &mut token) {
            tracing::error!(error = %e, "dropped files will not work");
        }
        // when the web runtime stops, the page starts again from what was saved
        let failed = ProcessFailedEventHandler::create(Box::new(move |_, e| {
            let mut kind = COREWEBVIEW2_PROCESS_FAILED_KIND::default();
            if let Some(e) = e {
                e.ProcessFailedKind(&mut kind)?;
            }
            tracing::error!(kind = kind.0, "the page stopped");
            if kind == COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED {
                if ready() {
                    let _ = crate::restart();
                }
            } else if kind == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED {
                let _ = page.eval("location.reload()");
            }
            Ok(())
        }));
        let _ = core.add_ProcessFailed(&failed, &mut token);
    })
}

/// The screen our window is on has changed, or another one was asked for: "main", "pointer", or nothing to check only.
pub fn to_screen(to: Option<&str>) -> R {
    let h = host();
    let all = superdock_windows::system::screens();
    let now = wins::screen_of(h.main).0;
    let fits = |x: i32, y: i32| all.iter().find(|(d, _)| x >= d.x && x < d.x + d.w && y >= d.y && y < d.y + d.h);
    let want = match to {
        Some("pointer") => fits(capture::pointer().0, capture::pointer().1),
        Some("main") => all.iter().find(|d| d.1),
        _ => fits(now.x, now.y),
    };
    let Some((d, _)) = want.or_else(|| all.iter().find(|d| d.1)).or(all.first()) else {
        return Err("Windows reports no screen".into());
    };
    // one line short of the full height, or Windows takes it for a full screen app and hides the taskbar
    let r = Rect { x: d.x, y: d.y, w: d.w, h: d.h - 1 };
    if wins::place(h.main) != r {
        wins::move_to(h.main, r)?;
        if let Some(e) = h.app.get_webview_window("effects") {
            wins::move_to(handle(&e), r)?;
        }
        h.tell(json!({"t": "screen", "screen": r}));
    }
    Ok(json!(r))
}

/// The parts of the window that exist, in real pixels from its top left.
pub fn shape(a: &Args) -> R {
    let v: Vec<[i32; 4]> = a.get("parts")?;
    let parts: Vec<Rect> = v.into_iter().take(200).map(|[x, y, w, h]| Rect { x, y, w: w.max(0), h: h.max(0) }).collect();
    let mut old = locked(&SHAPE);
    if *old != parts {
        wins::set_shape(host().main, &parts);
        *old = parts;
    }
    Ok(Value::Null)
}

/// Lets the web view give memory back while the panel has been closed for a while. It keeps running.
pub fn rest(on: bool) -> R {
    use webview2_com::Microsoft::Web::WebView2::Win32::*;
    use windows_core::Interface;
    let Some(w) = host().app.get_webview_window("main") else { return Ok(Value::Null) };
    w.with_webview(move |v| unsafe {
        let to = if on { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL };
        // older web views do not know this, and then nothing changes
        if let Ok(c) = v.controller().CoreWebView2().and_then(|c| c.cast::<ICoreWebView2_19>()) {
            let _ = c.SetMemoryUsageTargetLevel(to);
        }
    })?;
    Ok(Value::Null)
}

/// What is behind a part of our window, so the glass themes can blur the real desktop. Null when it still looks the same.
pub fn backdrop(a: &Args) -> R {
    let h = host();
    let r: Rect = a.get::<crate::api::Area>("area")?.into();
    let hidden = UNSEEN.load(Relaxed);
    if !hidden {
        wins::hide_from_capture(h.main, true)?;
    }
    let got = capture::area(r);
    if !hidden {
        wins::hide_from_capture(h.main, false)?;
    }
    let got = got?;
    let mut now = std::hash::DefaultHasher::new();
    std::hash::Hasher::write(&mut now, &got.rgba);
    let now = std::hash::Hasher::finish(&now);
    if BEHIND.swap(now, Relaxed) == now && a.on("again") {
        return Ok(Value::Null);
    }
    let im = crate::tools::picture(got)?;
    // it is only ever shown blurred, so half the size is enough
    let im = im.thumbnail(im.width() / 2, im.height() / 2);
    Ok(json!(h.serve_next(&BEHIND_AT, images::encode(&im, images::Format::Jpg, 85)?, "image/jpeg")))
}

/// Pointer effects and big keys need a second window that never takes a click. It only exists while one of them is on.
pub fn effects(a: &Args) -> R {
    let h = host();
    let there = h.app.get_webview_window("effects");
    if !a.on("on") {
        if let Some(w) = there {
            w.close()?;
        }
        return Ok(Value::Null);
    }
    let w = match there {
        Some(w) => w,
        None => window(&h.app, "effects", "effects.html")?,
    };
    let id = handle(&w);
    w.set_ignore_cursor_events(true)?;
    wins::make_tool(id, true);
    wins::move_to(id, wins::place(h.main))?;
    w.show()?;
    wins::make_tool(id, true); // showing it puts the title bar styles back
    wins::to_front_quietly(id);
    Ok(Value::Null)
}

/* ---------- recording ---------- */

struct Rec {
    on: Arc<AtomicBool>,
    paused: Arc<AtomicBool>,
}
static REC: Mutex<Option<Rec>> = Mutex::new(None);

pub fn record(a: &Args) -> R {
    let h = host();
    let mut rec = locked(&REC);
    if rec.is_some() {
        return Err("A recording is already running".into());
    }
    let r = match a.0["area"].is_object() {
        true => a.get::<crate::api::Area>("area")?.into(),
        false => match a.some("what") {
            Some("window") => wins::place(h.front.load(SeqCst)),
            _ => wins::screen_of(h.main).0,
        },
    };
    let to = files::free_path(&drives::known("videos")?, "SuperDock recording.mp4");
    let with = video::With {
        fps: a.int("fps").unwrap_or(30).clamp(5, 60) as u32,
        sound: a.on("sound"),
        mic: a.on("mic"),
        pointer: a.on("pointer"),
    };
    let (on, paused) = (Arc::new(AtomicBool::new(true)), Arc::new(AtomicBool::new(false)));
    *rec = Some(Rec { on: on.clone(), paused: paused.clone() });
    std::thread::Builder::new().name("record".into()).spawn(move || {
        superdock_windows::com();
        let r = video::record(r, &to, with, on, paused);
        *locked(&REC) = None;
        let h = host();
        h.tell(match r.map_err(Fail::from).and_then(|_| h.info(&to)) {
            Ok(f) => json!({"t": "recorded", "file": f}),
            Err(e) => json!({"t": "recorded", "error": e.0}),
        });
    })?;
    Ok(Value::Null)
}
pub fn record_pause(on: bool) -> R {
    if let Some(r) = &*locked(&REC) {
        r.paused.store(on, SeqCst);
    }
    Ok(Value::Null)
}
pub fn record_stop() -> R {
    if let Some(r) = &*locked(&REC) {
        r.on.store(false, SeqCst);
    }
    Ok(Value::Null)
}

/* ---------- dictation ---------- */

static MIC: Mutex<Option<Arc<AtomicBool>>> = Mutex::new(None);

pub fn listen(on: bool) -> R {
    let mut mic = locked(&MIC);
    if let Some(m) = mic.take() {
        m.store(false, SeqCst);
    }
    if on {
        let run = Arc::new(AtomicBool::new(true));
        *mic = Some(run.clone());
        std::thread::Builder::new().name("dictate".into()).spawn(move || {
            let h = host();
            let r = recognise::dictate(run, None, |t| h.tell(json!({"t": "said", "text": t})));
            h.tell(json!({"t": "said_end", "error": r.err().map(|e| e.0)}));
        })?;
    }
    Ok(Value::Null)
}

/* ---------- tray ---------- */

pub fn tray(app: &tauri::AppHandle) -> tauri::Result<()> {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
    let item = |id: &str, text: &str| MenuItem::with_id(app, id, text, true, None::<&str>);
    let line = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(
        app,
        &[
            &item("open", "Open SuperDock")?,
            &item("hide", "Hide or show")?,
            &item("settings", "Settings")?,
            &line,
            &item("quit", "Quit SuperDock")?,
        ],
    )?;
    let icon = app.default_window_icon().cloned().ok_or(tauri::Error::InvalidIcon(std::io::Error::other("no icon")))?;
    TrayIconBuilder::with_id("tray")
        .icon(icon)
        .tooltip("SuperDock")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, e| match e.id().as_ref() {
            "quit" => app.exit(0),
            id if ready() => host().tell(json!({"t": "tray", "do": id})),
            _ => {}
        })
        .on_tray_icon_event(|_, e| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                if ready() {
                    host().tell(json!({"t": "tray", "do": "open"}));
                }
            }
        })
        .build(app)?;
    Ok(())
}

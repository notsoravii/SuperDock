#![windows_subsystem = "windows"]
//! SuperDock: starts the window, the tray and the watchers, and passes the page's calls to Rust.

mod agents;
mod api;
mod host;
mod mcp;
mod share;
mod shell;
mod tools;
mod upkeep;
mod vault;
mod watch;

use host::*;
use serde_json::{json, Value};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering::*};
use std::time::Duration;
use superdock_core::{store::Store, update};
use superdock_windows::{system, wins};

const ID: &str = "app.superdock.desktop";
static CRASHED: AtomicBool = AtomicBool::new(false);
pub fn crashed_last_time() -> bool {
    CRASHED.load(SeqCst)
}

/// Starts SuperDock again. The new copy waits for this one to end, or it would find it running and close.
const AFTER: &str = "--after";
pub fn restart() -> R {
    std::process::Command::new(std::env::current_exe()?).args([AFTER, &std::process::id().to_string()]).spawn()?;
    host().app.exit(0);
    Ok(Value::Null)
}

/// Everything SuperDock keeps is here. The uninstaller offers to delete this folder.
fn data_folder() -> Option<PathBuf> {
    // tests and trials use a folder of their own
    let d = match std::env::var_os("SUPERDOCK_DATA") {
        Some(d) => PathBuf::from(d),
        None => PathBuf::from(std::env::var_os("APPDATA")?).join(ID),
    };
    std::fs::create_dir_all(&d).ok()?;
    Some(d)
}

fn main() {
    let Some(data) = data_folder() else { return };
    let args: Vec<String> = std::env::args().skip(1).collect();
    if let [mark, name] = args.as_slice() {
        if mark == superdock_core::agents::MARK {
            return agents::hook(&data, name);
        }
        if mark == superdock_core::mcp_clients::MARK {
            std::process::exit(mcp::server::bridge(&data, name));
        }
    }
    if let [mark, pid] = args.as_slice() {
        if mark == AFTER {
            let pid = pid.parse().unwrap_or(0);
            for _ in 0..100 {
                if wins::process_path(pid).is_none() {
                    break;
                }
                std::thread::sleep(Duration::from_millis(100));
            }
        }
    }
    let link = args.iter().find(|a| a.starts_with("superdock:")).cloned();
    if !wins::first_copy() {
        wins::forward(link.as_deref().unwrap_or("open"));
        return;
    }
    start_log(&data);
    let program = std::env::current_exe().unwrap_or_default();
    match update::recover(&program) {
        Ok(true) => {
            tracing::warn!("the last update did not start, so the version before it is back");
            // this process is still the version that failed
            match std::process::Command::new(&program).args([AFTER, &std::process::id().to_string()]).spawn() {
                Ok(_) => return,
                Err(e) => tracing::error!(error = %e, "the version before it could not be started"),
            }
        }
        Ok(false) => {}
        Err(e) => tracing::error!(error = %e, "update recovery failed"),
    }
    mark_running(&data);
    let marker = data.join("running");
    let app = tauri::Builder::default()
        .register_asynchronous_uri_scheme_protocol("sd", |_, r, answer| {
            tauri::async_runtime::spawn_blocking(move || answer.respond(host::answer(r)));
        })
        .invoke_handler(tauri::generate_handler![call, put])
        .setup(move |app| {
            let store = Store::open(&data.join("superdock.db"))?;
            let w = shell::make_main(app.handle())?;
            let id = shell::handle(&w);
            wins::make_tool(id, false);
            wins::set_shape(id, &[]);
            set(app.handle().clone(), store, data, id);
            shell::to_screen(None).map_err(|e| e.0)?;
            w.show()?;
            wins::make_tool(id, false); // showing it puts the title bar styles back
            shell::tray(app.handle())?;
            wins::listen(|text| host().tell(json!({"t": "link", "text": text})));
            watch::start();
            if let Err(e) = agents::start() {
                tracing::error!(error = e.0, "agents cannot connect");
            }
            // things that may take a moment, after the window is there
            std::thread::Builder::new().name("later".into()).spawn(move || {
                superdock_windows::com();
                if let Err(e) = system::register_links() {
                    tracing::warn!(error = %e, "links to SuperDock will not work");
                }
                mcp::apply(); // a client may be waiting for it
                std::thread::sleep(Duration::from_secs(4));
                if let Some(l) = link {
                    host().tell(json!({"t": "link", "text": l}));
                }
                match system::gently(upkeep::index) {
                    Ok(n) => tracing::info!(n, "search is ready"),
                    Err(e) => tracing::error!(error = e.0, "search is not ready"),
                }
                // it has run well for a while, so an update that brought this version is good
                std::thread::sleep(Duration::from_secs(16));
                update::confirm(&program);
            })?;
            Ok(())
        })
        .build(tauri::generate_context!());
    match app {
        Ok(app) => app.run(move |_, e| {
            if let tauri::RunEvent::Exit = e {
                share::stop();
                mcp::server::stop();
                let _ = std::fs::remove_file(&marker);
            }
        }),
        Err(e) => tracing::error!(error = %e, "SuperDock could not start"),
    }
}

/// The only two ways from the page into Rust. Other windows have no access.
#[tauri::command]
async fn call(window: tauri::WebviewWindow, name: String, args: Value) -> Result<Value, String> {
    if window.label() != "main" {
        return Err("Not allowed".into());
    }
    work(move || api::run(&name, &Args(args))).await
}
/// Saves something the page made, sent as plain bytes because pictures and sounds are large.
#[tauri::command]
async fn put(window: tauri::WebviewWindow, request: tauri::ipc::Request<'_>) -> Result<Value, String> {
    if window.label() != "main" {
        return Err("Not allowed".into());
    }
    let head = |k: &str| request.headers().get(k).and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
    let (name, place) = (unescape(&head("x-name")), head("x-place"));
    let tauri::ipc::InvokeBody::Raw(b) = request.body() else { return Err("That is not a file".into()) };
    let b = b.clone();
    work(move || tools::put(&b, &name, &place)).await
}
async fn work(f: impl FnOnce() -> R + Send + 'static) -> Result<Value, String> {
    let done = tauri::async_runtime::spawn_blocking(move || {
        superdock_windows::com();
        for _ in 0..200 {
            if ready() {
                return f();
            }
            // the page can be faster than the rest of the start
            std::thread::sleep(Duration::from_millis(50));
        }
        Err("SuperDock is still starting".into())
    });
    match done.await {
        Ok(r) => r.map_err(|e| e.0),
        // the panic itself is already in the log
        Err(_) => Err("Something went wrong inside SuperDock. The log has the details".into()),
    }
}

/// File names travel in a header, which only takes plain letters.
fn unescape(s: &str) -> String {
    let b = s.as_bytes();
    let (mut out, mut n) = (Vec::with_capacity(b.len()), 0);
    while n < b.len() {
        let hex = (b[n] == b'%').then(|| s.get(n + 1..n + 3)).flatten().and_then(|h| u8::from_str_radix(h, 16).ok());
        out.push(hex.unwrap_or(b[n]));
        n += if hex.is_some() { 3 } else { 1 };
    }
    String::from_utf8_lossy(&out).into_owned()
}

/* ---------- log and crashes ---------- */

fn start_log(data: &Path) {
    let dir = data.join("logs");
    let _ = std::fs::create_dir_all(&dir);
    let at = dir.join("superdock.log");
    if std::fs::metadata(&at).is_ok_and(|m| m.len() > 1 << 20) {
        let _ = std::fs::rename(&at, dir.join("superdock.old.log"));
    }
    if let Ok(f) = std::fs::OpenOptions::new().create(true).append(true).open(&at) {
        let _ = tracing_subscriber::fmt()
            .with_ansi(false)
            .with_target(false)
            .with_max_level(tracing::Level::INFO)
            .with_writer(std::sync::Mutex::new(f))
            .try_init();
    }
    tracing::info!(version = env!("CARGO_PKG_VERSION"), "SuperDock starts");
    std::panic::set_hook(Box::new(move |p| {
        // written directly as well, in case the log itself is what failed
        let thread = std::thread::current();
        let text = format!(
            "{} thread {:?}: {p}\n{}\n",
            superdock_core::now_ms(),
            thread.name(),
            std::backtrace::Backtrace::force_capture()
        );
        if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(dir.join("crash.log")) {
            let _ = f.write_all(text.as_bytes());
        }
        tracing::error!("{p}");
    }));
}

/// The marker holds when Windows started. A marker left over from the same Windows session means SuperDock was cut off,
/// and one from an earlier session only means the PC was turned off.
fn mark_running(data: &Path) {
    let at = data.join("running");
    let now = system::started_at();
    if let Some(old) = std::fs::read_to_string(&at).ok().and_then(|t| t.trim().parse::<i64>().ok()) {
        if (old - now).abs() < 60_000 {
            CRASHED.store(true, SeqCst);
            tracing::warn!("SuperDock did not close normally last time");
        }
    }
    let _ = std::fs::write(at, now.to_string());
}

#[cfg(test)]
mod tests {
    #[test]
    fn names_from_headers() {
        assert_eq!(super::unescape("a%20b%C3%A9.png"), "a bé.png");
        assert_eq!(super::unescape("100%"), "100%");
        assert_eq!(super::unescape("%é"), "%é");
    }
}

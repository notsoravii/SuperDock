//! Other programs' windows: listing, moving, bringing to the front, and what the person is busy with.

use crate::{from_wide, h, input, wide, Result};
use serde::{Deserialize, Serialize};
use windows::core::{w, BOOL, PCWSTR, PWSTR};
use windows::Win32::Foundation::*;
use windows::Win32::Graphics::Dwm::*;
use windows::Win32::Graphics::Gdi::*;
use windows::Win32::Storage::FileSystem::{GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW};
use windows::Win32::System::Threading::*;
use windows::Win32::UI::Input::KeyboardAndMouse::VK_MENU;
use windows::Win32::UI::Shell::{
    DefSubclassProc, SHQueryUserNotificationState, SetWindowSubclass, QUNS_ACCEPTS_NOTIFICATIONS, QUNS_BUSY,
    QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN,
};
use windows::Win32::UI::WindowsAndMessaging::*;

#[derive(Serialize, Clone, Debug)]
pub struct Window {
    pub id: isize,
    pub title: String,
    pub app: String,
    pub pid: u32,
    pub minimized: bool,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
}
impl From<RECT> for Rect {
    fn from(r: RECT) -> Self {
        Rect { x: r.left, y: r.top, w: r.right - r.left, h: r.bottom - r.top }
    }
}

pub(crate) fn hwnd(id: isize) -> HWND {
    HWND(id as _)
}
fn pid(w: HWND) -> u32 {
    let mut p = 0;
    unsafe { GetWindowThreadProcessId(w, Some(&mut p)) };
    p
}
pub fn title(id: isize) -> String {
    let mut b = [0u16; 512];
    let n = unsafe { GetWindowTextW(hwnd(id), &mut b) };
    String::from_utf16_lossy(&b[..n as usize])
}

pub fn process_path(pid: u32) -> Option<String> {
    unsafe {
        let p = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut b = [0u16; 1024];
        let mut n = b.len() as u32;
        let r = QueryFullProcessImageNameW(p, PROCESS_NAME_WIN32, PWSTR(b.as_mut_ptr()), &mut n);
        let _ = CloseHandle(p);
        r.ok()?;
        Some(from_wide(&b[..n as usize]))
    }
}

/// The name a program gives itself, or its file name.
pub fn process_label(pid: u32) -> String {
    process_path(pid).map(|p| path_label(&p)).unwrap_or_default()
}
pub fn path_label(path: &str) -> String {
    let stem = std::path::Path::new(path).file_stem().unwrap_or_default().to_string_lossy().into_owned();
    file_text(path, "FileDescription").filter(|t| !t.trim().is_empty() && t.len() < 60).unwrap_or(stem)
}
/// One line of the version details of a program file.
pub fn file_text(path: &str, name: &str) -> Option<String> {
    unsafe {
        let p = h(path);
        let n = GetFileVersionInfoSizeW(&p, None);
        if n == 0 {
            return None;
        }
        let mut b = vec![0u8; n as usize];
        GetFileVersionInfoW(&p, None, n, b.as_mut_ptr() as _).ok()?;
        let query = |q: &str| {
            let (mut at, mut len) = (std::ptr::null_mut(), 0);
            VerQueryValueW(b.as_ptr() as _, &h(q), &mut at, &mut len).as_bool().then_some((at, len as usize))
        };
        let (at, len) = query("\\VarFileInfo\\Translation")?;
        if len < 4 {
            return None;
        }
        let t = std::slice::from_raw_parts(at as *const u16, 2);
        let (at, len) = query(&format!("\\StringFileInfo\\{:04x}{:04x}\\{name}", t[0], t[1]))?;
        Some(from_wide(std::slice::from_raw_parts(at as *const u16, len)))
    }
}

fn is_app_window(w: HWND) -> bool {
    unsafe {
        if !IsWindowVisible(w).as_bool() || GetWindowTextLengthW(w) == 0 {
            return false;
        }
        let ex = GetWindowLongW(w, GWL_EXSTYLE) as u32;
        let owned = GetWindow(w, GW_OWNER).is_ok_and(|o| !o.is_invalid());
        if ex & WS_EX_TOOLWINDOW.0 != 0 || owned && ex & WS_EX_APPWINDOW.0 == 0 {
            return false;
        }
        // store apps that are not open keep a hidden window, and so do windows on another desktop
        let mut cloaked = 0u32;
        let _ = DwmGetWindowAttribute(w, DWMWA_CLOAKED, &mut cloaked as *mut _ as _, 4);
        cloaked == 0 && pid(w) != GetCurrentProcessId()
    }
}

/// Open windows, the last used one first.
pub fn list() -> Vec<Window> {
    unsafe extern "system" fn add(w: HWND, out: LPARAM) -> BOOL {
        if is_app_window(w) {
            (*(out.0 as *mut Vec<HWND>)).push(w);
        }
        true.into()
    }
    let mut v: Vec<HWND> = Vec::new();
    unsafe {
        let _ = EnumWindows(Some(add), LPARAM(&mut v as *mut _ as isize));
    }
    v.into_iter().map(|w| about(w.0 as isize)).filter(|w| w.app != "Program Manager").collect()
}
pub fn about(id: isize) -> Window {
    let p = pid(hwnd(id));
    Window { id, title: title(id), app: process_label(p), pid: p, minimized: unsafe { IsIconic(hwnd(id)).as_bool() } }
}
/// The program a window belongs to.
pub fn process(id: isize) -> Option<String> {
    process_path(pid(hwnd(id))).filter(|_| exists(id))
}
pub fn is_app(id: isize) -> bool {
    is_app_window(hwnd(id))
}
pub fn front() -> isize {
    unsafe { GetForegroundWindow().0 as isize }
}
pub fn exists(id: isize) -> bool {
    unsafe { IsWindow(Some(hwnd(id))).as_bool() }
}

pub fn bring(id: isize) -> Result<()> {
    if !exists(id) {
        return Err("That window is closed".into());
    }
    unsafe {
        let w = hwnd(id);
        if IsIconic(w).as_bool() {
            let _ = ShowWindow(w, SW_RESTORE);
        }
        if !SetForegroundWindow(w).as_bool() {
            input::press(&[VK_MENU]); // Windows only allows this right after a key press by this program
            let _ = SetForegroundWindow(w);
        }
    }
    Ok(())
}
/// Asks the window to close, so its app can still offer to save.
pub fn close(id: isize) -> Result<()> {
    Ok(unsafe { PostMessageW(Some(hwnd(id)), WM_CLOSE, WPARAM(0), LPARAM(0))? })
}
pub fn minimize(id: isize) {
    unsafe {
        let _ = ShowWindow(hwnd(id), SW_MINIMIZE);
    }
}
pub fn maximize(id: isize) {
    unsafe {
        let _ = ShowWindow(hwnd(id), SW_MAXIMIZE);
    }
}

fn frame(w: HWND) -> RECT {
    let (mut seen, mut all) = (RECT::default(), RECT::default());
    unsafe {
        let _ = GetWindowRect(w, &mut all);
        match DwmGetWindowAttribute(w, DWMWA_EXTENDED_FRAME_BOUNDS, &mut seen as *mut _ as _, size_of::<RECT>() as u32) {
            Ok(()) => seen,
            Err(_) => all,
        }
    }
}
/// Where a window is on the screen, without its invisible border.
pub fn place(id: isize) -> Rect {
    frame(hwnd(id)).into()
}
/// The whole display and its free area, for the display this window is on.
pub fn screen_of(id: isize) -> (Rect, Rect) {
    let mut i = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
    unsafe {
        let _ = GetMonitorInfoW(MonitorFromWindow(hwnd(id), MONITOR_DEFAULTTONEAREST), &mut i);
    }
    (i.rcMonitor.into(), i.rcWork.into())
}

/// Moves a window to a share of the free area of its display: left, top, width and height from 0 to 1.
pub fn snap(id: isize, to: [f64; 4]) -> Result<Rect> {
    if !exists(id) {
        return Err("Open a window first, then snap it".into());
    }
    if to.iter().any(|v| !(0.0..=1.0).contains(v)) || to[2] < 0.1 || to[3] < 0.1 {
        return Err("That size does not fit the screen".into());
    }
    let w = hwnd(id);
    let old = place(id);
    let (_, a) = screen_of(id);
    unsafe {
        if IsIconic(w).as_bool() || IsZoomed(w).as_bool() {
            let _ = ShowWindow(w, SW_RESTORE);
        }
    }
    let p = |from: i32, len: i32, k: f64| from + (len as f64 * k).round() as i32;
    let (x, y) = (p(a.x, a.w, to[0]), p(a.y, a.h, to[1]));
    move_to(id, Rect { x, y, w: p(a.x, a.w, to[0] + to[2]) - x, h: p(a.y, a.h, to[1] + to[3]) - y })?;
    Ok(old)
}
/// Opens a minimised or maximised window first, because Windows ignores a size for those.
pub fn restore_to(id: isize, r: Rect) -> Result<()> {
    unsafe {
        if IsIconic(hwnd(id)).as_bool() || IsZoomed(hwnd(id)).as_bool() {
            let _ = ShowWindow(hwnd(id), SW_SHOWNOACTIVATE);
        }
    }
    move_to(id, r)
}
/// Puts the visible part of a window exactly here.
pub fn move_to(id: isize, r: Rect) -> Result<()> {
    let w = hwnd(id);
    let mut all = RECT::default();
    unsafe {
        GetWindowRect(w, &mut all)?;
        let f = frame(w);
        let (l, t) = (f.left - all.left, f.top - all.top);
        let (gw, gh) = (l + all.right - f.right, t + all.bottom - f.bottom);
        SetWindowPos(w, None, r.x - l, r.y - t, r.w + gw, r.h + gh, SWP_NOZORDER | SWP_NOACTIVATE)
            .map_err(|_| "That window belongs to an app that runs as administrator, so it cannot be moved".into())
    }
}

/// Whether something fills the screen, such as a game, a video or a presentation.
pub fn full_screen() -> bool {
    let state = unsafe { SHQueryUserNotificationState() }.unwrap_or(QUNS_ACCEPTS_NOTIFICATIONS);
    if state == QUNS_RUNNING_D3D_FULL_SCREEN || state == QUNS_PRESENTATION_MODE {
        return true;
    }
    if state != QUNS_BUSY {
        return false;
    }
    let f = front();
    let mut b = [0u16; 64];
    let n = unsafe { GetClassNameW(hwnd(f), &mut b) } as usize;
    let class = String::from_utf16_lossy(&b[..n]);
    place(f) == screen_of(f).0 && !["WorkerW", "Progman"].contains(&class.as_str())
}

/// Hides one of our own windows from screenshots and screen sharing.
pub fn hide_from_capture(id: isize, on: bool) -> Result<()> {
    Ok(unsafe { SetWindowDisplayAffinity(hwnd(id), if on { WDA_EXCLUDEFROMCAPTURE } else { WDA_NONE })? })
}

/// Lets only these parts of one of our own windows show and take clicks.
pub fn set_shape(id: isize, parts: &[Rect]) {
    unsafe {
        let all = CreateRectRgn(0, 0, 0, 0);
        for r in parts {
            let one = CreateRectRgn(r.x, r.y, r.x + r.w, r.y + r.h);
            CombineRgn(Some(all), Some(all), Some(one), RGN_OR);
            let _ = DeleteObject(one.into());
        }
        SetWindowRgn(hwnd(id), Some(all), true); // Windows owns the shape from here
    }
}
/// A window with a shape of its own gets the old title bar painted on it. The window library sets the title bar styles
/// again each time it shows the window, so they are refused here, and so is the painting.
unsafe extern "system" fn no_frame(w: HWND, m: u32, a: WPARAM, b: LPARAM, _: usize, _: usize) -> LRESULT {
    const THEMED: [u32; 2] = [0xAE, 0xAF]; // title bar and frame, painted by the theme. Windows has no names for them
    match m {
        WM_STYLECHANGING if a.0 as i32 == GWL_STYLE.0 => {
            let frame = WS_CAPTION | WS_THICKFRAME | WS_SYSMENU | WS_MINIMIZEBOX | WS_MAXIMIZEBOX;
            let r = DefSubclassProc(w, m, a, b);
            let s = &mut *(b.0 as *mut STYLESTRUCT);
            s.styleNew = s.styleNew & !frame.0 | WS_POPUP.0;
            r
        }
        WM_NCPAINT => LRESULT(0),
        WM_NCACTIVATE => LRESULT(1),
        m if THEMED.contains(&m) => LRESULT(0),
        _ => DefSubclassProc(w, m, a, b),
    }
}
/// Keeps one of our own windows out of the task switcher, and makes a click on it leave the other app active.
pub fn make_tool(id: isize, passive: bool) {
    unsafe {
        let w = hwnd(id);
        let mut s = GetWindowLongPtrW(w, GWL_EXSTYLE) | WS_EX_TOOLWINDOW.0 as isize;
        s &= !(WS_EX_APPWINDOW.0 as isize);
        if passive {
            s |= WS_EX_NOACTIVATE.0 as isize;
        } else {
            s &= !(WS_EX_NOACTIVATE.0 as isize);
        }
        SetWindowLongPtrW(w, GWL_EXSTYLE, s);
        let _ = SetWindowSubclass(w, Some(no_frame), 1, 0);
        SetWindowLongPtrW(w, GWL_STYLE, GetWindowLongPtrW(w, GWL_STYLE)); // passes through no_frame
        let _ = SetWindowPos(w, None, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);
    }
}
pub fn to_front_quietly(id: isize) {
    unsafe {
        let _ = SetWindowPos(hwnd(id), Some(HWND_TOPMOST), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
    }
}
/// Puts one of our own windows directly under another window.
pub fn put_under(id: isize, above: isize) {
    unsafe {
        let _ = SetWindowPos(hwnd(id), Some(hwnd(above)), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
    }
}

/// Sends a line to the SuperDock that already runs. False when there is none.
pub fn forward(text: &str) -> bool {
    use windows::Win32::System::DataExchange::COPYDATASTRUCT;
    unsafe {
        let Ok(w) = FindWindowExW(Some(HWND_MESSAGE), None, w!("SuperDockInbox"), PCWSTR::null()) else { return false };
        let t = wide(text);
        let d = COPYDATASTRUCT { dwData: 1, cbData: t.len() as u32 * 2, lpData: t.as_ptr() as _ };
        let _ = AllowSetForegroundWindow(pid(w));
        SendMessageW(w, WM_COPYDATA, Some(WPARAM(0)), Some(LPARAM(&d as *const _ as isize)));
        true
    }
}
/// Receives lines from a second start of SuperDock.
pub fn listen(f: impl Fn(String) + Send + 'static) {
    use windows::Win32::System::DataExchange::COPYDATASTRUCT;
    type Take = Box<dyn Fn(String)>;
    thread_local!(static TAKE: std::cell::RefCell<Option<Take>> = const { std::cell::RefCell::new(None) });
    unsafe extern "system" fn proc(w: HWND, m: u32, a: WPARAM, b: LPARAM) -> LRESULT {
        if m == WM_COPYDATA {
            let d = &*(b.0 as *const COPYDATASTRUCT);
            if d.dwData == 1 && d.cbData <= 65_536 && !d.lpData.is_null() {
                let t = from_wide(std::slice::from_raw_parts(d.lpData as *const u16, d.cbData as usize / 2));
                TAKE.with_borrow(|f| f.as_ref().map(|f| f(t)));
            }
            return LRESULT(1);
        }
        DefWindowProcW(w, m, a, b)
    }
    std::thread::spawn(move || unsafe {
        TAKE.set(Some(Box::new(f)));
        let c = WNDCLASSW { lpfnWndProc: Some(proc), lpszClassName: w!("SuperDockInbox"), ..Default::default() };
        RegisterClassW(&c);
        let none = WINDOW_STYLE(0);
        let made =
            CreateWindowExW(WINDOW_EX_STYLE(0), c.lpszClassName, None, none, 0, 0, 0, 0, Some(HWND_MESSAGE), None, None, None);
        if let Err(e) = made {
            tracing::error!(error = %e, "inbox window");
            return;
        }
        let mut m = MSG::default();
        while GetMessageW(&mut m, None, 0, 0).as_bool() {
            DispatchMessageW(&m);
        }
    });
}
/// True for the first SuperDock that runs for this person. The lock lasts as long as the program.
pub fn first_copy() -> bool {
    // a test copy with its own data may run beside the installed one
    let own = std::env::var("SUPERDOCK_DATA").map(|d| d.replace(['\\', '/', ':'], "-")).unwrap_or_default();
    unsafe { CreateMutexW(None, true, &h(&format!("Local\\SuperDock{own}"))).is_ok() && GetLastError() != ERROR_ALREADY_EXISTS }
}

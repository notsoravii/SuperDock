//! Two plain windows that never take a click: the shade behind the window in use, and the magnifier.

use crate::{capture, wins, Result};
use std::sync::atomic::{AtomicIsize, AtomicU32, Ordering::*};
use std::sync::Once;
use windows::core::{w, PCWSTR};
use windows::Win32::Foundation::*;
use windows::Win32::Graphics::Gdi::*;
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::WindowsAndMessaging::*;

static SHADE: AtomicIsize = AtomicIsize::new(0);
static LENS: AtomicIsize = AtomicIsize::new(0);
static ZOOM: AtomicU32 = AtomicU32::new(2);
const WIDE: i32 = 220;

/// One thread owns both windows, because Windows only sends a window's messages to the thread that made it.
fn ready() {
    static ONCE: Once = Once::new();
    ONCE.call_once(|| {
        let (tx, rx) = std::sync::mpsc::channel();
        std::thread::spawn(move || unsafe {
            let made = (make(w!("SuperDockShade"), shade), make(w!("SuperDockLens"), lens));
            SHADE.store(made.0.unwrap_or_default().0 as _, SeqCst);
            LENS.store(made.1.unwrap_or_default().0 as _, SeqCst);
            let _ = tx.send(());
            let mut m = MSG::default();
            while GetMessageW(&mut m, None, 0, 0).as_bool() {
                DispatchMessageW(&m);
            }
        });
        let _ = rx.recv();
    });
}
unsafe fn make(class: PCWSTR, proc: unsafe extern "system" fn(HWND, u32, WPARAM, LPARAM) -> LRESULT) -> Result<HWND> {
    let i = GetModuleHandleW(None)?.into();
    let c = WNDCLASSW {
        lpfnWndProc: Some(proc),
        hInstance: i,
        lpszClassName: class,
        hbrBackground: CreateSolidBrush(COLORREF(0)),
        ..Default::default()
    };
    RegisterClassW(&c);
    let ex = WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE;
    Ok(CreateWindowExW(ex, class, class, WS_POPUP, 0, 0, 0, 0, None, None, Some(i), None)?)
}
fn window(at: &AtomicIsize) -> HWND {
    HWND(at.load(SeqCst) as _)
}

unsafe extern "system" fn shade(w: HWND, m: u32, a: WPARAM, b: LPARAM) -> LRESULT {
    DefWindowProcW(w, m, a, b)
}

/// Darkens everything behind `front`. Call again each time another window comes to the front. No strength takes the shade away.
pub fn dim(percent: Option<u32>, front: isize) {
    if percent.is_none() && SHADE.load(SeqCst) == 0 {
        return;
    }
    ready();
    let s = window(&SHADE);
    unsafe {
        let Some(p) = percent else {
            let _ = ShowWindow(s, SW_HIDE);
            return;
        };
        let _ = SetLayeredWindowAttributes(s, COLORREF(0), (p.min(90) * 255 / 100) as u8, LWA_ALPHA);
        let all = capture::desktop();
        // the desktop itself in front means there is nothing to stand out, so the shade goes to the very back
        let above = if wins::is_app(front) { HWND(front as _) } else { HWND_BOTTOM };
        let _ = SetWindowPos(s, Some(above), all.x, all.y, all.w, all.h, SWP_NOACTIVATE | SWP_SHOWWINDOW);
    }
}

unsafe extern "system" fn lens(w: HWND, m: u32, a: WPARAM, b: LPARAM) -> LRESULT {
    if m == WM_TIMER {
        let (x, y) = capture::pointer();
        let small = WIDE / ZOOM.load(SeqCst).clamp(2, 5) as i32;
        let (from, to) = (GetDC(None), GetDC(Some(w)));
        let _ = SetStretchBltMode(to, HALFTONE);
        let _ = StretchBlt(to, 0, 0, WIDE, WIDE, Some(from), x - small / 2, y - small / 2, small, small, SRCCOPY);
        let ring = CreatePen(PS_SOLID, 4, COLORREF(0x00F7F5F5));
        let (pen, brush) = (SelectObject(to, ring.into()), SelectObject(to, GetStockObject(NULL_BRUSH)));
        let _ = Ellipse(to, 1, 1, WIDE - 1, WIDE - 1);
        SelectObject(to, pen);
        SelectObject(to, brush);
        let _ = DeleteObject(ring.into());
        ReleaseDC(None, from);
        ReleaseDC(Some(w), to);
        let _ = SetWindowPos(w, Some(HWND_TOPMOST), x - WIDE / 2, y - WIDE / 2, WIDE, WIDE, SWP_NOACTIVATE);
        return LRESULT(0);
    }
    DefWindowProcW(w, m, a, b)
}

/// A round lens that follows the pointer, or nothing to put it away.
pub fn magnify(zoom: Option<u32>) -> Result<()> {
    if zoom.is_none() && LENS.load(SeqCst) == 0 {
        return Ok(());
    }
    ready();
    let l = window(&LENS);
    if l.is_invalid() {
        return Err("Windows did not allow the magnifier".into());
    }
    unsafe {
        let Some(z) = zoom else {
            let _ = KillTimer(Some(l), 1);
            let _ = ShowWindow(l, SW_HIDE);
            return Ok(());
        };
        ZOOM.store(z, SeqCst);
        wins::hide_from_capture(l.0 as _, true)?; // or it would enlarge itself
        SetLayeredWindowAttributes(l, COLORREF(0), 255, LWA_ALPHA)?;
        SetWindowRgn(l, Some(CreateEllipticRgn(0, 0, WIDE, WIDE)), false);
        let _ = SetWindowPos(l, Some(HWND_TOPMOST), 0, 0, WIDE, WIDE, SWP_NOACTIVATE | SWP_SHOWWINDOW);
        SetTimer(Some(l), 1, 16, None);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn overlays_come_and_go() {
        dim(Some(20), 0);
        assert!(unsafe { IsWindowVisible(window(&SHADE)) }.as_bool());
        dim(None, 0);
        assert!(!unsafe { IsWindowVisible(window(&SHADE)) }.as_bool());
        magnify(Some(3)).unwrap();
        magnify(None).unwrap();
        assert!(!unsafe { IsWindowVisible(window(&LENS)) }.as_bool());
    }
}

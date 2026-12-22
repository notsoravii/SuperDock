//! Pictures of the screen, of one window, and single colours.

use crate::{apps::Pixels, wins, wins::Rect, Result};
use windows::Win32::Foundation::POINT;
use windows::Win32::Graphics::Gdi::*;
use windows::Win32::Storage::Xps::{PrintWindow, PRINT_WINDOW_FLAGS};
use windows::Win32::UI::WindowsAndMessaging::*;

/// A drawing surface in memory that cleans up after itself.
struct Canvas {
    screen: HDC,
    dc: HDC,
    map: HBITMAP,
    old: HGDIOBJ,
}
impl Canvas {
    fn new(w: i32, h: i32) -> Result<Canvas> {
        if w < 1 || h < 1 || w > 32_000 || h > 32_000 {
            return Err("That area is empty".into());
        }
        unsafe {
            let screen = GetDC(None);
            let dc = CreateCompatibleDC(Some(screen));
            let map = CreateCompatibleBitmap(screen, w, h);
            Ok(Canvas { screen, dc, map, old: SelectObject(dc, map.into()) })
        }
    }
}
impl Drop for Canvas {
    fn drop(&mut self) {
        unsafe {
            SelectObject(self.dc, self.old);
            let _ = DeleteObject(self.map.into());
            let _ = DeleteDC(self.dc);
            ReleaseDC(None, self.screen);
        }
    }
}

/// All displays together. The left and top can be negative.
pub fn desktop() -> Rect {
    let m = |n| unsafe { GetSystemMetrics(n) };
    Rect { x: m(SM_XVIRTUALSCREEN), y: m(SM_YVIRTUALSCREEN), w: m(SM_CXVIRTUALSCREEN), h: m(SM_CYVIRTUALSCREEN) }
}

pub fn area(r: Rect) -> Result<Pixels> {
    let c = Canvas::new(r.w, r.h)?;
    unsafe {
        BitBlt(c.dc, 0, 0, r.w, r.h, Some(c.screen), r.x, r.y, SRCCOPY)?;
        crate::apps::pixels(c.map).map(solid)
    }
}

/// Takes one picture after another of the same area, for recordings. The surface is made once.
pub struct Film {
    c: Canvas,
    r: Rect,
}
impl Film {
    pub fn new(r: Rect) -> Result<Film> {
        Ok(Film { c: Canvas::new(r.w, r.h)?, r })
    }
    /// Fills `to` with blue, green, red and an unused byte for each pixel, the order the encoder wants.
    pub fn take(&self, pointer: bool, to: &mut [u8]) -> Result<()> {
        let (c, r) = (&self.c, self.r);
        if to.len() != (r.w * r.h * 4) as usize {
            return Err("Windows gave no room for the picture".into());
        }
        unsafe {
            BitBlt(c.dc, 0, 0, r.w, r.h, Some(c.screen), r.x, r.y, SRCCOPY)?;
            if pointer {
                draw_pointer(c.dc, r);
            }
            let mut head = BITMAPINFO::default();
            head.bmiHeader = BITMAPINFOHEADER {
                biSize: size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: r.w,
                biHeight: -r.h,
                biPlanes: 1,
                biBitCount: 32,
                ..Default::default()
            };
            let _ = GdiFlush();
            if GetDIBits(c.screen, c.map, 0, r.h as u32, Some(to.as_mut_ptr() as _), &mut head, DIB_RGB_COLORS) == 0 {
                return Err("Windows gave no picture".into());
            }
        }
        Ok(())
    }
}
/// Windows leaves the pointer out of every picture, so it is drawn on top.
unsafe fn draw_pointer(dc: HDC, r: Rect) {
    let mut p = CURSORINFO { cbSize: size_of::<CURSORINFO>() as u32, ..Default::default() };
    if GetCursorInfo(&mut p).is_err() || p.flags != CURSOR_SHOWING {
        return;
    }
    let mut i = ICONINFO::default();
    if GetIconInfo(p.hCursor.into(), &mut i).is_ok() {
        let (x, y) = (p.ptScreenPos.x - r.x - i.xHotspot as i32, p.ptScreenPos.y - r.y - i.yHotspot as i32);
        let _ = DrawIconEx(dc, x, y, p.hCursor.into(), 0, 0, 0, None, DI_NORMAL);
        let _ = DeleteObject(i.hbmMask.into());
        let _ = DeleteObject(i.hbmColor.into());
    }
}
/// Screen pixels have no transparency, but the unused byte is not always filled.
fn solid(mut p: Pixels) -> Pixels {
    p.rgba.chunks_exact_mut(4).for_each(|p| p[3] = 255);
    p
}

/// One window, also when others cover it.
pub fn window(id: isize) -> Result<Pixels> {
    if !wins::exists(id) {
        return Err("That window is closed".into());
    }
    let mut all = Default::default();
    unsafe { GetWindowRect(wins::hwnd(id), &mut all)? };
    let (all, seen): (Rect, Rect) = (all.into(), wins::place(id));
    let c = Canvas::new(all.w, all.h)?;
    let p = unsafe {
        // 2 also draws windows that Windows composes on the graphics card
        if !PrintWindow(wins::hwnd(id), c.dc, PRINT_WINDOW_FLAGS(2)).as_bool() {
            return Err("That window does not allow pictures".into());
        }
        solid(crate::apps::pixels(c.map)?)
    };
    Ok(cut(&p, seen.x - all.x, seen.y - all.y, seen.w, seen.h))
}
fn cut(p: &Pixels, x: i32, y: i32, w: i32, h: i32) -> Pixels {
    let (x, y) = (x.max(0) as u32, y.max(0) as u32);
    let (w, h) = ((w.max(1) as u32).min(p.w - x), (h.max(1) as u32).min(p.h - y));
    let row = |n: u32| {
        let at = (((y + n) * p.w + x) * 4) as usize;
        &p.rgba[at..at + (w * 4) as usize]
    };
    Pixels { w, h, rgba: (0..h).flat_map(row).copied().collect() }
}

pub fn colour(x: i32, y: i32) -> Result<String> {
    let p = area(Rect { x, y, w: 1, h: 1 })?;
    Ok(format!("#{:02X}{:02X}{:02X}", p.rgba[0], p.rgba[1], p.rgba[2]))
}
pub fn pointer() -> (i32, i32) {
    let mut p = POINT::default();
    unsafe {
        let _ = GetCursorPos(&mut p);
    }
    (p.x, p.y)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn the_screen_can_be_read() {
        let d = desktop();
        let p = area(Rect { x: 0, y: 0, w: 200, h: 100 }).unwrap();
        assert_eq!((p.w, p.h, p.rgba.len()), (200, 100, 80_000));
        assert!(d.w > 0 && area(Rect { x: 0, y: 0, w: 0, h: 5 }).is_err());
        let mut f = vec![0; 80_000];
        Film::new(Rect { x: 0, y: 0, w: 200, h: 100 }).unwrap().take(true, &mut f).unwrap();
        assert!(f.iter().any(|b| *b > 0) || p.rgba.chunks(4).all(|c| c[..3] == [0; 3]));
        let c = cut(&p, 10, 10, 20, 5);
        assert_eq!(c.rgba[..4], p.rgba[(10 * 200 + 10) * 4..][..4]);
    }
}

//! Global shortcuts, pressing keys for the person, and the listeners behind the keyboard and pointer tools.
//!
//! One thread owns every hook and shortcut. The listeners are only installed while a tool that needs them is on.

use crate::Result;
use std::sync::atomic::{AtomicBool, AtomicIsize, AtomicU32, AtomicU64, Ordering::Relaxed};
use std::sync::{mpsc, Mutex, OnceLock};
use windows::Win32::Foundation::*;
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::System::Threading::GetCurrentThreadId;
use windows::Win32::UI::Accessibility::{SetWinEventHook, HWINEVENTHOOK};
use windows::Win32::UI::Input::KeyboardAndMouse::*;
use windows::Win32::UI::WindowsAndMessaging::*;

/// Our own key presses carry this mark, so the listener lets them through.
const MINE: usize = 0x5344_4B31;

pub enum Event {
    Shortcut(String),
    /// Virtual key, the text it would type, and whether Ctrl, Alt, Shift and Win are down.
    Key {
        vk: u16,
        text: String,
        ctrl: bool,
        alt: bool,
        shift: bool,
        win: bool,
    },
    CapsLock(bool),
    DoubleCtrl,
    Click {
        x: i32,
        y: i32,
        right: bool,
    },
    Move {
        x: i32,
        y: i32,
    },
    /// Another window came to the front.
    Front(isize),
    /// The person typed one of the short codes.
    Snippet(String),
    /// The pick tool was used at this point.
    Picked {
        x: i32,
        y: i32,
        cancelled: bool,
    },
    /// The pointer went back and forth quickly with the left button held.
    Shake {
        x: i32,
        y: i32,
    },
    LockEnded,
}

/// Which listeners are wanted. Everything is off at first.
#[derive(Default)]
pub struct Want {
    pub keys: AtomicBool,
    pub clicks: AtomicBool,
    pub moves: AtomicBool,
    pub picking: AtomicBool,
    pub hold_close: AtomicBool,
    /// 0 is normal, 1 makes Caps Lock Escape, 2 makes it Ctrl Alt Shift.
    pub caps: AtomicU32,
    pub double_ctrl: AtomicBool,
    pub caps_popup: AtomicBool,
    pub locked: AtomicBool,
    pub shake: AtomicBool,
}
pub static WANT: Want = Want {
    keys: AtomicBool::new(false),
    clicks: AtomicBool::new(false),
    moves: AtomicBool::new(false),
    picking: AtomicBool::new(false),
    hold_close: AtomicBool::new(false),
    caps: AtomicU32::new(0),
    double_ctrl: AtomicBool::new(false),
    caps_popup: AtomicBool::new(false),
    locked: AtomicBool::new(false),
    shake: AtomicBool::new(false),
};
static SHAKE: Mutex<Option<Shake>> = Mutex::new(None);
static CODES: Mutex<Vec<String>> = Mutex::new(Vec::new());
static TYPED: Mutex<String> = Mutex::new(String::new());
static THREAD: AtomicU32 = AtomicU32::new(0);
static OUT: OnceLock<mpsc::Sender<Event>> = OnceLock::new();
static KEYS: Mutex<Vec<(String, u32, u32)>> = Mutex::new(Vec::new());
static KEY_HOOK: AtomicIsize = AtomicIsize::new(0);
static MOUSE_HOOK: AtomicIsize = AtomicIsize::new(0);
static LAST_MOVE: AtomicU64 = AtomicU64::new(0);
const RELOAD: u32 = WM_APP + 1;

fn send(e: Event) {
    if let Some(o) = OUT.get() {
        let _ = o.send(e);
    }
}

/// Starts the input thread. The receiver gets everything that happens.
pub fn start() -> mpsc::Receiver<Event> {
    let (tx, rx) = mpsc::channel();
    let _ = OUT.set(tx);
    let (ready, wait) = mpsc::channel();
    let run = move || unsafe {
        let mut m = MSG::default();
        let _ = PeekMessageW(&mut m, None, 0, 0, PM_NOREMOVE); // gives this thread its message queue
        THREAD.store(GetCurrentThreadId(), Relaxed);
        SetWinEventHook(
            EVENT_SYSTEM_FOREGROUND,
            EVENT_SYSTEM_FOREGROUND,
            None,
            Some(front),
            0,
            0,
            WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS,
        );
        let _ = ready.send(());
        while GetMessageW(&mut m, None, 0, 0).as_bool() {
            match m.message {
                WM_HOTKEY => {
                    let id = KEYS.lock().ok().and_then(|k| k.get(m.wParam.0).map(|k| k.0.clone()));
                    if let Some(id) = id {
                        send(Event::Shortcut(id));
                    }
                }
                RELOAD => reload(),
                _ => {
                    DispatchMessageW(&m);
                }
            }
        }
    };
    if std::thread::Builder::new().name("input".into()).spawn(run).is_ok() {
        let _ = wait.recv();
    }
    rx
}

/// Call after changing `WANT`, the codes or the shortcuts.
pub fn refresh() {
    unsafe {
        let _ = PostThreadMessageW(THREAD.load(Relaxed), RELOAD, WPARAM(0), LPARAM(0));
    }
}
pub fn set_codes(codes: Vec<String>) {
    if let Ok(mut c) = CODES.lock() {
        *c = codes;
    }
    refresh();
}

static FAILED: Mutex<Vec<String>> = Mutex::new(Vec::new());
static OLD_COUNT: AtomicU32 = AtomicU32::new(0);

unsafe fn reload() {
    for id in 0..OLD_COUNT.swap(0, Relaxed) {
        let _ = UnregisterHotKey(None, id as i32);
    }
    let keys = KEYS.lock().map(|k| k.clone()).unwrap_or_default();
    let mut failed = Vec::new();
    for (n, (id, mods, vk)) in keys.iter().enumerate() {
        if RegisterHotKey(None, n as i32, HOT_KEY_MODIFIERS(*mods) | MOD_NOREPEAT, *vk).is_err() {
            failed.push(id.clone());
        }
    }
    OLD_COUNT.store(keys.len() as u32, Relaxed);
    if let Ok(mut f) = FAILED.lock() {
        *f = failed;
    }
    let on = |a: &AtomicBool| a.load(Relaxed);
    let codes = CODES.lock().is_ok_and(|c| !c.is_empty());
    let w = &WANT;
    let key = on(&w.keys)
        || on(&w.hold_close)
        || on(&w.double_ctrl)
        || on(&w.caps_popup)
        || on(&w.locked)
        || on(&w.picking)
        || codes
        || w.caps.load(Relaxed) > 0;
    hook(&KEY_HOOK, key, WH_KEYBOARD_LL, key_event);
    hook(&MOUSE_HOOK, on(&w.clicks) || on(&w.moves) || on(&w.picking) || on(&w.shake), WH_MOUSE_LL, mouse_event);
}
unsafe fn hook(at: &AtomicIsize, on: bool, kind: WINDOWS_HOOK_ID, f: unsafe extern "system" fn(i32, WPARAM, LPARAM) -> LRESULT) {
    let now = at.load(Relaxed);
    if on && now == 0 {
        let m = GetModuleHandleW(None).map(HINSTANCE::from).ok();
        match SetWindowsHookExW(kind, Some(f), m, 0) {
            Ok(h) => at.store(h.0 as isize, Relaxed),
            Err(e) => tracing::warn!(error = %e, "listener not installed"),
        }
    } else if !on && now != 0 {
        let _ = UnhookWindowsHookEx(HHOOK(now as _));
        at.store(0, Relaxed);
    }
}

unsafe extern "system" fn front(_: HWINEVENTHOOK, _: u32, w: HWND, _: i32, _: i32, _: u32, _: u32) {
    if let Ok(mut t) = TYPED.lock() {
        t.clear();
    }
    send(Event::Front(w.0 as isize));
}

fn down(vk: VIRTUAL_KEY) -> bool {
    unsafe { GetAsyncKeyState(vk.0 as i32) < 0 }
}

unsafe extern "system" fn key_event(code: i32, w: WPARAM, l: LPARAM) -> LRESULT {
    let next = || CallNextHookEx(None, code, w, l);
    if code != HC_ACTION as i32 {
        return next();
    }
    let k = &*(l.0 as *const KBDLLHOOKSTRUCT);
    if k.dwExtraInfo == MINE {
        return next();
    }
    let want = &WANT;
    let press = w.0 as u32 == WM_KEYDOWN || w.0 as u32 == WM_SYSKEYDOWN;
    let vk = VIRTUAL_KEY(k.vkCode as u16);
    if want.locked.load(Relaxed) {
        return LRESULT(1);
    }
    if want.picking.load(Relaxed) && vk == VK_ESCAPE {
        if press {
            want.picking.store(false, Relaxed);
            send(Event::Picked { x: 0, y: 0, cancelled: true });
            refresh();
        }
        return LRESULT(1);
    }
    static F4_AT: AtomicU64 = AtomicU64::new(0);
    if want.hold_close.load(Relaxed) && vk == VK_F4 && k.flags.0 & LLKHF_ALTDOWN.0 != 0 {
        // a held key repeats, so the press is let through once it has lasted 0.6 seconds
        let now = k.time as u64;
        if !press {
            F4_AT.store(0, Relaxed);
            return next();
        }
        let from = F4_AT.load(Relaxed);
        if from == 0 {
            F4_AT.store(now.max(1), Relaxed);
        }
        if from == 0 || now.saturating_sub(from) < 600 {
            return LRESULT(1);
        }
        F4_AT.store(now + 3_600_000, Relaxed); // one window for each hold
        return next();
    }
    let caps = want.caps.load(Relaxed);
    if vk == VK_CAPITAL && caps > 0 {
        let keys: &[VIRTUAL_KEY] = if caps == 1 { &[VK_ESCAPE] } else { &[VK_LCONTROL, VK_LMENU, VK_LSHIFT] };
        inject(&keys.iter().map(|k| key(*k, !press)).collect::<Vec<_>>());
        return LRESULT(1);
    }
    static CTRL: AtomicU64 = AtomicU64::new(0);
    static CLEAN: AtomicBool = AtomicBool::new(false);
    if vk == VK_LCONTROL || vk == VK_RCONTROL {
        if press {
            if !CLEAN.swap(true, Relaxed) && CTRL.load(Relaxed) == 0 {
                CTRL.store(1, Relaxed);
            }
        } else if CLEAN.swap(false, Relaxed) {
            let last = CTRL.swap(k.time as u64, Relaxed);
            if want.double_ctrl.load(Relaxed) && last > 1 && k.time as u64 - last < 400 {
                CTRL.store(0, Relaxed);
                send(Event::DoubleCtrl);
            }
        }
    } else if press {
        CLEAN.store(false, Relaxed);
        CTRL.store(0, Relaxed);
    }
    if !press {
        if vk == VK_CAPITAL && want.caps_popup.load(Relaxed) {
            send(Event::CapsLock(GetKeyState(VK_CAPITAL.0 as i32) & 1 != 0));
        }
        return next();
    }
    let codes = CODES.lock().is_ok_and(|c| !c.is_empty());
    if want.keys.load(Relaxed) || codes {
        let (ctrl, alt, shift, win) = (down(VK_CONTROL), down(VK_MENU), down(VK_SHIFT), down(VK_LWIN) || down(VK_RWIN));
        let text = typed(k, shift, ctrl && alt);
        if codes && !win && (!(ctrl || alt) || ctrl && alt) {
            code_check(vk, &text);
        }
        if want.keys.load(Relaxed) {
            send(Event::Key { vk: vk.0, text, ctrl, alt, shift, win });
        }
    }
    next()
}

unsafe fn typed(k: &KBDLLHOOKSTRUCT, shift: bool, altgr: bool) -> String {
    let mut s = [0u8; 256];
    if shift {
        s[VK_SHIFT.0 as usize] = 128;
    }
    if altgr {
        s[VK_CONTROL.0 as usize] = 128;
        s[VK_MENU.0 as usize] = 128;
    }
    s[VK_CAPITAL.0 as usize] = (GetKeyState(VK_CAPITAL.0 as i32) & 1) as u8;
    let mut b = [0u16; 8];
    let layout = GetKeyboardLayout(GetWindowThreadProcessId(GetForegroundWindow(), None));
    // the flag 4 leaves the keyboard's state alone, so accents still work in the other app
    let n = ToUnicodeEx(k.vkCode, k.scanCode, &s, &mut b, 4, Some(layout));
    if n > 0 {
        String::from_utf16_lossy(&b[..n as usize]).chars().filter(|c| !c.is_control()).collect()
    } else {
        String::new()
    }
}

/// Remembers at most the last 20 characters, in memory only, to notice a short code.
fn code_check(vk: VIRTUAL_KEY, text: &str) {
    let (Ok(mut t), Ok(codes)) = (TYPED.lock(), CODES.lock()) else { return };
    if vk == VK_BACK {
        t.pop();
    } else if text.is_empty() {
        if ![VK_LSHIFT, VK_RSHIFT, VK_CAPITAL].contains(&vk) {
            t.clear();
        }
    } else {
        t.push_str(text);
        while t.chars().count() > 20 {
            t.remove(0);
        }
        if let Some(c) = codes.iter().find(|c| t.ends_with(c.as_str())).cloned() {
            t.clear();
            send(Event::Snippet(c));
        }
    }
}

unsafe extern "system" fn mouse_event(code: i32, w: WPARAM, l: LPARAM) -> LRESULT {
    if code == HC_ACTION as i32 {
        let m = &*(l.0 as *const MSLLHOOKSTRUCT);
        let (x, y) = (m.pt.x, m.pt.y);
        let kind = w.0 as u32;
        if WANT.picking.load(Relaxed) && [WM_LBUTTONDOWN, WM_LBUTTONUP, WM_RBUTTONDOWN, WM_RBUTTONUP].contains(&kind) {
            if kind == WM_LBUTTONUP || kind == WM_RBUTTONUP {
                WANT.picking.store(false, Relaxed);
                send(Event::Picked { x, y, cancelled: kind == WM_RBUTTONUP });
                refresh();
            }
            return LRESULT(1);
        }
        if (kind == WM_LBUTTONDOWN || kind == WM_RBUTTONDOWN) && WANT.clicks.load(Relaxed) {
            send(Event::Click { x, y, right: kind == WM_RBUTTONDOWN });
        }
        if WANT.shake.load(Relaxed) {
            if let Ok(mut s) = SHAKE.lock() {
                match kind {
                    WM_LBUTTONDOWN => *s = Some(Shake::new(x)),
                    WM_LBUTTONUP => *s = None,
                    WM_MOUSEMOVE if s.as_mut().is_some_and(|s| s.moved(x, m.time)) => {
                        *s = None; // once for each drag
                        send(Event::Shake { x, y });
                    }
                    _ => {}
                }
            }
        }
        if kind == WM_MOUSEMOVE && WANT.moves.load(Relaxed) && (m.time as u64).wrapping_sub(LAST_MOVE.load(Relaxed)) >= 16 {
            LAST_MOVE.store(m.time as u64, Relaxed);
            send(Event::Move { x, y });
        }
    }
    CallNextHookEx(None, code, w, l)
}

/// Notices five quick changes of direction, left and right, within 0.9 seconds.
struct Shake {
    /// Where the current stroke began, and which way it goes.
    from: i32,
    way: i32,
    turns: Vec<u32>,
}
impl Shake {
    const STROKE: i32 = 30;
    fn new(x: i32) -> Shake {
        Shake { from: x, way: 0, turns: Vec::new() }
    }
    fn moved(&mut self, x: i32, time: u32) -> bool {
        let d = x - self.from;
        if d.signum() == self.way || self.way == 0 && d.abs() < Self::STROKE {
            if self.way != 0 {
                self.from = x; // the stroke goes on, so the turn is measured from its far end
            }
            return false;
        }
        if d.abs() < Self::STROKE {
            return false;
        }
        self.way = d.signum();
        self.from = x;
        self.turns.push(time);
        self.turns.retain(|t| time.wrapping_sub(*t) < 900);
        self.turns.len() >= 5
    }
}

/* ---------- shortcuts ---------- */

/// `Ctrl+Shift+V` as Windows wants it.
pub fn parse(combo: &str) -> Result<(u32, u32)> {
    let (mut mods, mut vk) = (0, 0u32);
    for p in combo.split('+').map(str::trim) {
        match p {
            "Ctrl" => mods |= MOD_CONTROL.0,
            "Alt" => mods |= MOD_ALT.0,
            "Shift" => mods |= MOD_SHIFT.0,
            "Win" => mods |= MOD_WIN.0,
            _ if vk != 0 => return Err("Use one main key".into()),
            _ => {
                vk = match p {
                    "Space" => VK_SPACE.0 as u32,
                    "Enter" => VK_RETURN.0 as u32,
                    "Escape" => VK_ESCAPE.0 as u32,
                    "PrintScreen" => VK_SNAPSHOT.0 as u32,
                    "Pause" => VK_PAUSE.0 as u32,
                    "Insert" => VK_INSERT.0 as u32,
                    "Delete" => VK_DELETE.0 as u32,
                    "Home" => VK_HOME.0 as u32,
                    "End" => VK_END.0 as u32,
                    "PageUp" => VK_PRIOR.0 as u32,
                    "PageDown" => VK_NEXT.0 as u32,
                    "ArrowLeft" => VK_LEFT.0 as u32,
                    "ArrowRight" => VK_RIGHT.0 as u32,
                    "ArrowUp" => VK_UP.0 as u32,
                    "ArrowDown" => VK_DOWN.0 as u32,
                    _ if p.len() > 1 && p.starts_with('F') => {
                        let n: u32 = p[1..].parse().ok().filter(|n| (1..=24).contains(n)).ok_or("That key cannot be used")?;
                        VK_F1.0 as u32 + n - 1
                    }
                    _ => {
                        let c = p.encode_utf16().next().ok_or("That key cannot be used")?;
                        let k = unsafe { VkKeyScanW(c) };
                        if p.chars().count() != 1 || k == -1 {
                            return Err("That key cannot be used".into());
                        }
                        (k & 0xff) as u32
                    }
                }
            }
        }
    }
    // these type nothing, so they may stand alone
    let alone = [VK_SNAPSHOT, VK_PAUSE].iter().any(|k| k.0 as u32 == vk) || (VK_F13.0 as u32..=VK_F24.0 as u32).contains(&vk);
    if vk == 0 || !alone && mods & (MOD_CONTROL.0 | MOD_ALT.0 | MOD_WIN.0) == 0 {
        return Err("Include Ctrl or Alt, so it does not block normal typing".into());
    }
    Ok((mods, vk))
}

/// Replaces every shortcut. Returns the ones another program already uses.
pub fn set_shortcuts(list: &[(String, String)]) -> Vec<String> {
    let mut bad = Vec::new();
    let mut ok = Vec::new();
    for (id, combo) in list {
        match parse(combo) {
            Ok((m, v)) => ok.push((id.clone(), m, v)),
            Err(_) => bad.push(id.clone()),
        }
    }
    if let Ok(mut k) = KEYS.lock() {
        *k = ok;
    }
    refresh();
    std::thread::sleep(std::time::Duration::from_millis(60)); // the input thread answers within a few milliseconds
    bad.extend(FAILED.lock().map(|f| f.clone()).unwrap_or_default());
    bad
}

/* ---------- pressing keys ---------- */

fn key(vk: VIRTUAL_KEY, up: bool) -> INPUT {
    let extended =
        [VK_LEFT, VK_RIGHT, VK_UP, VK_DOWN, VK_LWIN, VK_RWIN, VK_INSERT, VK_DELETE, VK_HOME, VK_END, VK_PRIOR, VK_NEXT];
    let mut f = KEYBD_EVENT_FLAGS(0);
    if up {
        f |= KEYEVENTF_KEYUP;
    }
    if extended.contains(&vk) {
        f |= KEYEVENTF_EXTENDEDKEY;
    }
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: vk, wScan: 0, dwFlags: f, time: 0, dwExtraInfo: MINE } },
    }
}
fn inject(i: &[INPUT]) {
    unsafe { SendInput(i, size_of::<INPUT>() as i32) };
}
/// Holds the keys in order, then lets them go. Keys the person still holds are let go first.
pub fn press(keys: &[VIRTUAL_KEY]) {
    let held = [VK_LCONTROL, VK_RCONTROL, VK_LMENU, VK_RMENU, VK_LSHIFT, VK_RSHIFT, VK_LWIN, VK_RWIN];
    let mut i: Vec<INPUT> = held.into_iter().filter(|k| down(*k) && !keys.contains(k)).map(|k| key(k, true)).collect();
    i.extend(keys.iter().map(|k| key(*k, false)));
    i.extend(keys.iter().rev().map(|k| key(*k, true)));
    inject(&i);
}
pub fn press_combo(combo: &str) -> Result<()> {
    let (m, vk) = parse(combo)?;
    let mods = [(MOD_CONTROL, VK_LCONTROL), (MOD_ALT, VK_LMENU), (MOD_SHIFT, VK_LSHIFT), (MOD_WIN, VK_LWIN)];
    let mut k: Vec<_> = mods.iter().filter(|(f, _)| m & f.0 != 0).map(|(_, v)| *v).collect();
    k.push(VIRTUAL_KEY(vk as u16));
    press(&k);
    Ok(())
}
pub fn paste() {
    press(&[VK_LCONTROL, VK_V]);
}
pub fn copy() {
    press(&[VK_LCONTROL, VK_C]);
}
pub fn erase(n: usize) {
    for _ in 0..n {
        press(&[VK_BACK]);
    }
}

/// Ignores the keyboard for some seconds. Ctrl+Alt+Del always works, because Windows handles it first.
pub fn lock_keyboard(seconds: u64) {
    static ROUND: AtomicU64 = AtomicU64::new(0);
    let round = ROUND.fetch_add(1, Relaxed) + 1;
    WANT.locked.store(seconds > 0, Relaxed);
    refresh();
    if seconds > 0 {
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_secs(seconds.min(120)));
            if ROUND.load(Relaxed) == round {
                WANT.locked.store(false, Relaxed);
                refresh();
                send(Event::LockEnded);
            }
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_shake_is_quick_and_goes_both_ways() {
        let run = |path: &[(i32, u32)]| {
            let mut s = Shake::new(0);
            path.iter().any(|(x, t)| s.moved(*x, *t))
        };
        assert!(run(&[(60, 0), (0, 100), (60, 200), (0, 300), (60, 400)]));
        assert!(run(&[(20, 0), (40, 20), (80, 40), (50, 90), (10, 120), (70, 200), (0, 300), (60, 400)]));
        assert!(!run(&[(60, 0), (0, 400), (60, 800), (0, 1200), (60, 1600)]), "too slow");
        assert!(!run(&[(10, 0), (0, 50), (10, 100), (0, 150), (10, 200), (0, 250)]), "too small");
        assert!(!run(&[(100, 0), (200, 50), (300, 100), (400, 150), (500, 200), (600, 250)]), "one way");
    }
    #[test]
    fn combos() {
        assert_eq!(parse("Ctrl+Shift+V").unwrap(), (MOD_CONTROL.0 | MOD_SHIFT.0, b'V' as u32));
        assert_eq!(parse("Alt+F4").unwrap().1, VK_F4.0 as u32);
        assert_eq!(parse("PrintScreen").unwrap(), (0, VK_SNAPSHOT.0 as u32));
        assert_eq!(parse("Shift+F13").unwrap().1, VK_F13.0 as u32);
        for bad in ["V", "Shift+A", "Ctrl", "Ctrl+A+B", "Ctrl+F99", ""] {
            assert!(parse(bad).is_err(), "{bad}");
        }
    }
    #[test]
    fn short_codes_are_noticed_and_backspace_counts() {
        *CODES.lock().unwrap() = vec![";date".into()];
        let (tx, rx) = mpsc::channel();
        let _ = OUT.set(tx);
        for c in ";dax".chars() {
            code_check(VK_A, &c.to_string());
        }
        code_check(VK_BACK, "");
        code_check(VK_A, "t");
        assert!(rx.try_recv().is_err());
        code_check(VK_A, "e");
        assert!(matches!(rx.try_recv(), Ok(Event::Snippet(s)) if s == ";date"));
    }
}

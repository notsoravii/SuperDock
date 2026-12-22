//! Power, brightness, displays, appearance and the numbers behind System stats.

use crate::{com, from_wide, h, input, quiet, registry as reg, wide, Result};
use serde::Serialize;
use std::sync::Mutex;
use windows::core::{w, BSTR, PCWSTR};
use windows::Win32::Devices::Display::*;
use windows::Win32::Foundation::*;
use windows::Win32::Graphics::Gdi::*;
use windows::Win32::System::Com::*;
use windows::Win32::System::Performance::*;
use windows::Win32::System::Power::*;
use windows::Win32::System::Shutdown::LockWorkStation;
use windows::Win32::System::SystemInformation::*;
use windows::Win32::System::Threading::GetSystemTimes;
use windows::Win32::System::Variant::VARIANT;
use windows::Win32::System::Wmi::*;
use windows::Win32::UI::Input::KeyboardAndMouse::*;
use windows::Win32::UI::Shell::*;
use windows::Win32::UI::WindowsAndMessaging::*;

/// A date on this PC's clock such as 2026-01-31, some days back from today.
pub fn day(back: u32) -> String {
    let t = unsafe { windows::Win32::System::SystemInformation::GetLocalTime() };
    let (mut y, mut m, mut d) = (t.wYear as u32, t.wMonth as u32, t.wDay as u32);
    for _ in 0..back {
        d -= 1;
        if d == 0 {
            m = if m == 1 { 12 } else { m - 1 };
            y -= u32::from(m == 12);
            let leap = y % 4 == 0 && y % 100 != 0 || y % 400 == 0;
            d = match m {
                2 => 28 + u32::from(leap),
                4 | 6 | 9 | 11 => 30,
                _ => 31,
            };
        }
    }
    format!("{y:04}-{m:02}-{d:02}")
}
/// When Windows started, in milliseconds since 1970.
pub fn started_at() -> i64 {
    let up = unsafe { windows::Win32::System::SystemInformation::GetTickCount64() } as i64;
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64) - up
}
/// True when nobody has touched the keyboard or mouse for this long.
pub fn idle(seconds: u32) -> bool {
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
    let mut i = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
    unsafe {
        GetLastInputInfo(&mut i).as_bool()
            && windows::Win32::System::SystemInformation::GetTickCount().wrapping_sub(i.dwTime) > seconds * 1000
    }
}

/// True while the lock screen is up. Its desktop belongs to Windows, so it does not open for us.
pub fn locked() -> bool {
    use windows::Win32::System::StationsAndDesktops::*;
    unsafe {
        match OpenInputDesktop(DESKTOP_CONTROL_FLAGS(0), false, DESKTOP_SWITCHDESKTOP) {
            Ok(d) => {
                let _ = CloseDesktop(d);
                false
            }
            Err(_) => true,
        }
    }
}

/* ---------- power ---------- */

#[derive(Serialize, PartialEq, Clone, Copy)]
pub struct Battery {
    pub level: u8,
    pub plugged: bool,
}
/// Nothing on a PC without a battery.
pub fn battery() -> Option<Battery> {
    let mut s = SYSTEM_POWER_STATUS::default();
    unsafe { GetSystemPowerStatus(&mut s).ok()? };
    (s.BatteryLifePercent <= 100 && s.BatteryFlag & 128 == 0)
        .then_some(Battery { level: s.BatteryLifePercent, plugged: s.ACLineStatus == 1 })
}

/// Must be called on a thread that stays alive, because Windows ties the request to the thread.
pub fn awake(on: bool) {
    let f = if on { ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED } else { ES_CONTINUOUS };
    unsafe { SetThreadExecutionState(f) };
}

pub fn lock_pc() -> Result<()> {
    Ok(unsafe { LockWorkStation()? })
}
pub fn sleep() -> Result<()> {
    // the hidden argument order of rundll32 would hibernate, so this asks directly
    if unsafe { SetSuspendState(false, false, false) } {
        Ok(())
    } else {
        Err("Windows did not go to sleep. Another program may be keeping it awake".into())
    }
}

/* ---------- stats ---------- */

#[derive(Serialize)]
pub struct Stats {
    pub cpu: f64,
    pub memory: f64,
    pub graphics: Option<f64>,
    /// How full the drive of Windows is.
    pub disk: f64,
    /// How busy all drives are, and bytes each second.
    pub disk_busy: Option<f64>,
    pub disk_read: f64,
    pub disk_write: f64,
    pub down: f64,
    pub up: f64,
    pub wifi: Option<String>,
    pub signal: Option<u32>,
    pub memory_used: u64,
    pub memory_total: u64,
}

struct Meter {
    idle: u64,
    all: u64,
    query: PDH_HQUERY,
    gpu: PDH_HCOUNTER,
    disks: [PDH_HCOUNTER; 3],
    net: Option<(std::time::Instant, (u64, u64))>,
}
unsafe impl Send for Meter {}
static METER: Mutex<Option<Meter>> = Mutex::new(None);

pub fn stats() -> Result<Stats> {
    let mut m = METER.lock().unwrap_or_else(|e| e.into_inner());
    let m = m.get_or_insert_with(|| {
        let (mut query, mut gpu, mut disks) = (PDH_HQUERY::default(), PDH_HCOUNTER::default(), [PDH_HCOUNTER::default(); 3]);
        unsafe {
            PdhOpenQueryW(None, 0, &mut query);
            PdhAddEnglishCounterW(query, w!("\\GPU Engine(*engtype_3D)\\Utilization Percentage"), 0, &mut gpu);
            for (c, name) in disks.iter_mut().zip([
                w!("\\PhysicalDisk(_Total)\\% Idle Time"),
                w!("\\PhysicalDisk(_Total)\\Disk Read Bytes/sec"),
                w!("\\PhysicalDisk(_Total)\\Disk Write Bytes/sec"),
            ]) {
                PdhAddEnglishCounterW(query, name, 0, c);
            }
            PdhCollectQueryData(query);
        }
        Meter { idle: 0, all: 0, query, gpu, disks, net: None }
    });
    let n = |f: FILETIME| (f.dwHighDateTime as u64) << 32 | f.dwLowDateTime as u64;
    let (mut idle, mut kernel, mut user) = Default::default();
    unsafe { GetSystemTimes(Some(&mut idle), Some(&mut kernel), Some(&mut user))? };
    let (idle, all) = (n(idle), n(kernel) + n(user));
    let cpu = 1.0 - (idle - m.idle) as f64 / ((all - m.all).max(1)) as f64;
    (m.idle, m.all) = (idle, all);
    let mut mem = MEMORYSTATUSEX { dwLength: size_of::<MEMORYSTATUSEX>() as u32, ..Default::default() };
    unsafe { GlobalMemoryStatusEx(&mut mem)? };
    let (free, total) = crate::drives::space("C:\\")?;
    // counted since Windows started, so the speed is the difference to the last look
    let (at, now) = (std::time::Instant::now(), crate::network::traffic().unwrap_or_default());
    let (down, up) = m.net.replace((at, now)).map_or((0.0, 0.0), |(was, b)| {
        let s = at.duration_since(was).as_secs_f64().max(0.05);
        (now.0.saturating_sub(b.0) as f64 / s, now.1.saturating_sub(b.1) as f64 / s)
    });
    let (wifi, signal) = crate::network::wifi().map(|w| (w.1, w.2)).unzip();
    let graphics = gpu(m); // this also takes the new reading for the disks
    let [idle, read, write] = m.disks.map(reading);
    Ok(Stats {
        cpu: cpu.clamp(0.0, 1.0),
        memory: mem.dwMemoryLoad as f64 / 100.0,
        graphics,
        disk: 1.0 - free as f64 / total.max(1) as f64,
        disk_busy: idle.map(|i| (1.0 - i / 100.0).clamp(0.0, 1.0)),
        disk_read: read.unwrap_or(0.0),
        disk_write: write.unwrap_or(0.0),
        down,
        up,
        wifi,
        signal,
        memory_used: mem.ullTotalPhys - mem.ullAvailPhys,
        memory_total: mem.ullTotalPhys,
    })
}

/// Nothing until there are two readings, or when this PC does not count it.
fn reading(c: PDH_HCOUNTER) -> Option<f64> {
    let mut v = PDH_FMT_COUNTERVALUE::default();
    let bad = unsafe { PdhGetFormattedCounterValue(c, PDH_FMT_DOUBLE, None, &mut v) };
    (bad == 0).then(|| unsafe { v.Anonymous.doubleValue })
}

fn gpu(m: &Meter) -> Option<f64> {
    let (mut size, mut count) = (0, 0);
    unsafe {
        PdhCollectQueryData(m.query);
        PdhGetFormattedCounterArrayW(m.gpu, PDH_FMT_DOUBLE, &mut size, &mut count, None);
        if size == 0 {
            return None;
        }
        let mut b = vec![0u64; size as usize / 8 + 1];
        let p = b.as_mut_ptr() as *mut PDH_FMT_COUNTERVALUE_ITEM_W;
        if PdhGetFormattedCounterArrayW(m.gpu, PDH_FMT_DOUBLE, &mut size, &mut count, Some(p)) != 0 {
            return None;
        }
        let sum: f64 = std::slice::from_raw_parts(p, count as usize).iter().map(|i| i.FmtValue.Anonymous.doubleValue).sum();
        Some((sum / 100.0).clamp(0.0, 1.0))
    }
}

/* ---------- brightness and displays ---------- */

fn wmi(run: impl FnOnce(&IWbemServices) -> windows::core::Result<()>) -> Result<()> {
    com();
    unsafe {
        let l: IWbemLocator = CoCreateInstance(&WbemLocator, None, CLSCTX_INPROC_SERVER)?;
        let e = BSTR::new();
        let s = l.ConnectServer(&BSTR::from("ROOT\\WMI"), &e, &e, &e, 0, &e, None)?;
        CoSetProxyBlanket(&s, 10, 0, None, RPC_C_AUTHN_LEVEL_CALL, RPC_C_IMP_LEVEL_IMPERSONATE, None, EOAC_NONE)?;
        Ok(run(&s)?)
    }
}
fn first(s: &IWbemServices, query: &str) -> windows::core::Result<IWbemClassObject> {
    unsafe {
        let rows =
            s.ExecQuery(&BSTR::from("WQL"), &BSTR::from(query), WBEM_FLAG_FORWARD_ONLY | WBEM_FLAG_RETURN_IMMEDIATELY, None)?;
        let (mut o, mut n) = ([None], 0);
        rows.Next(4000, &mut o, &mut n).ok()?;
        o[0].take().ok_or_else(|| E_NOTIMPL.into())
    }
}
fn value(o: &IWbemClassObject, name: PCWSTR) -> windows::core::Result<VARIANT> {
    let mut v = VARIANT::default();
    unsafe { o.Get(name, 0, &mut v, None, None)? };
    Ok(v)
}

/// The brightness of the screen that is part of a laptop. Its keys change it without telling anyone.
pub fn laptop_brightness() -> Result<u32> {
    let mut out = 0;
    wmi(|s| {
        let o = first(s, "SELECT CurrentBrightness FROM WmiMonitorBrightness")?;
        out = i32::try_from(&value(&o, w!("CurrentBrightness"))?)? as u32;
        Ok(())
    })?;
    Ok(out)
}
fn set_laptop_brightness(v: u32) -> Result<()> {
    wmi(|s| unsafe {
        let o = first(s, "SELECT * FROM WmiMonitorBrightnessMethods")?;
        let path = BSTR::try_from(&value(&o, w!("__PATH"))?)?;
        let (mut class, mut sig) = (None, None);
        s.GetObject(&BSTR::from("WmiMonitorBrightnessMethods"), WBEM_GENERIC_FLAG_TYPE(0), None, Some(&mut class), None)?;
        let class = class.ok_or(windows::core::Error::from(E_NOTIMPL))?;
        class.GetMethod(w!("WmiSetBrightness"), 0, &mut sig, std::ptr::null_mut())?;
        let args = sig.ok_or(windows::core::Error::from(E_NOTIMPL))?.SpawnInstance(0)?;
        args.Put(w!("Timeout"), 0, &VARIANT::from(0i32), 0)?;
        args.Put(w!("Brightness"), 0, &VARIANT::from(v as i32), 0)?;
        s.ExecMethod(&path, &BSTR::from("WmiSetBrightness"), WBEM_GENERIC_FLAG_TYPE(0), None, &args, None, None)
    })
}

#[derive(Serialize, Clone)]
pub struct Display {
    pub id: String,
    pub name: String,
    pub main: bool,
    pub brightness: Option<u32>,
    pub hz: u32,
    pub rates: Vec<u32>,
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
}

fn monitors() -> Vec<(HMONITOR, MONITORINFOEXW)> {
    unsafe extern "system" fn add(m: HMONITOR, _: HDC, _: *mut RECT, out: LPARAM) -> windows::core::BOOL {
        let mut i = MONITORINFOEXW::default();
        i.monitorInfo.cbSize = size_of::<MONITORINFOEXW>() as u32;
        if GetMonitorInfoW(m, &mut i as *mut _ as _).as_bool() {
            (*(out.0 as *mut Vec<(HMONITOR, MONITORINFOEXW)>)).push((m, i));
        }
        true.into()
    }
    let mut v = Vec::new();
    unsafe {
        let _ = EnumDisplayMonitors(None, None, Some(add), LPARAM(&mut v as *mut _ as isize));
    }
    v
}

/// Runs something with the direct connection to an external monitor, which not every monitor has.
fn direct<T>(m: HMONITOR, f: impl FnOnce(HANDLE) -> Option<T>) -> Option<T> {
    unsafe {
        let mut n = 0;
        GetNumberOfPhysicalMonitorsFromHMONITOR(m, &mut n).ok()?;
        let mut p = vec![PHYSICAL_MONITOR::default(); n as usize];
        GetPhysicalMonitorsFromHMONITOR(m, &mut p).ok()?;
        let r = p.first().and_then(|p| f(p.hPhysicalMonitor));
        let _ = DestroyPhysicalMonitors(&p);
        r
    }
}

/// Runs long work so that Windows gives the disk and the processor to everything else first.
pub fn gently<T>(f: impl FnOnce() -> T) -> T {
    use windows::Win32::System::Threading::*;
    unsafe {
        let _ = SetThreadPriority(GetCurrentThread(), THREAD_MODE_BACKGROUND_BEGIN);
        let r = f();
        let _ = SetThreadPriority(GetCurrentThread(), THREAD_MODE_BACKGROUND_END);
        r
    }
}

/// Where the screens are, and which is the main one. Quick, because it asks nothing of the monitors themselves.
pub fn screens() -> Vec<(crate::wins::Rect, bool)> {
    let main = |i: &MONITORINFOEXW| i.monitorInfo.dwFlags & MONITORINFOF_PRIMARY != 0;
    monitors().iter().map(|(_, i)| (i.monitorInfo.rcMonitor.into(), main(i))).collect()
}

/// Asks every monitor for its brightness and rates, which takes a while. Only for pages that show them.
pub fn displays() -> Vec<Display> {
    let mut laptop = laptop_brightness().ok();
    monitors()
        .into_iter()
        .map(|(m, i)| unsafe {
            let id = from_wide(&i.szDevice);
            let mut d = DISPLAY_DEVICEW { cb: size_of::<DISPLAY_DEVICEW>() as u32, ..Default::default() };
            let _ = EnumDisplayDevicesW(&h(&id), 0, &mut d, 0);
            let mode = |n| {
                let mut v = DEVMODEW { dmSize: size_of::<DEVMODEW>() as u16, ..Default::default() };
                EnumDisplaySettingsW(&h(&id), n, &mut v).as_bool().then_some(v)
            };
            let now = mode(ENUM_CURRENT_SETTINGS).unwrap_or_default();
            let mut rates: Vec<u32> = (0..)
                .map_while(|n| mode(ENUM_DISPLAY_SETTINGS_MODE(n)))
                .filter(|v| v.dmPelsWidth == now.dmPelsWidth && v.dmPelsHeight == now.dmPelsHeight)
                .map(|v| v.dmDisplayFrequency)
                .collect();
            rates.sort_unstable();
            rates.dedup();
            let outside = direct(m, |p| {
                let (mut a, mut b, mut c) = (0, 0, 0);
                (GetMonitorBrightness(p, &mut a, &mut b, &mut c) != 0 && c > a).then(|| (b - a) * 100 / (c - a))
            });
            let r = i.monitorInfo.rcMonitor;
            Display {
                brightness: outside.or_else(|| laptop.take()),
                name: from_wide(&d.DeviceString),
                main: i.monitorInfo.dwFlags & MONITORINFOF_PRIMARY != 0,
                hz: now.dmDisplayFrequency,
                rates,
                id,
                x: r.left,
                y: r.top,
                w: r.right - r.left,
                h: r.bottom - r.top,
            }
        })
        .collect()
}

pub fn set_brightness(id: &str, v: u32) -> Result<()> {
    let v = v.clamp(1, 100);
    let (m, _) = monitors().into_iter().find(|(_, i)| from_wide(&i.szDevice) == id).ok_or("That display is gone")?;
    let done = direct(m, |p| unsafe {
        let (mut a, mut b, mut c) = (0, 0, 0);
        (GetMonitorBrightness(p, &mut a, &mut b, &mut c) != 0 && c > a && SetMonitorBrightness(p, a + (c - a) * v / 100) != 0)
            .then_some(())
    });
    match done {
        Some(()) => Ok(()),
        None => set_laptop_brightness(v).map_err(|_| "This display does not let apps change its brightness".into()),
    }
}

/// Warmth and extra dimming, both 0 to 100, through the display's colour table. 0 and 0 restores it.
pub fn tint(id: &str, warmth: u32, dim: u32) -> Result<()> {
    let (w, d) = (warmth.min(100) as f64 / 100.0, dim.min(80) as f64 / 100.0);
    let gain = [1.0, 1.0 - 0.25 * w, 1.0 - 0.55 * w].map(|g| g * (1.0 - d * 0.7));
    let mut ramp = [0u16; 768];
    for (c, g) in gain.iter().enumerate() {
        for n in 0..256 {
            ramp[c * 256 + n] = (n as f64 * 257.0 * g) as u16;
        }
    }
    unsafe {
        let dc = CreateDCW(None, &h(id), None, None);
        let ok = SetDeviceGammaRamp(dc, ramp.as_ptr()) != 0;
        let _ = DeleteDC(dc);
        if ok {
            Ok(())
        } else {
            Err("This display does not let apps change its colours".into())
        }
    }
}
#[link(name = "gdi32")]
extern "system" {
    fn SetDeviceGammaRamp(dc: HDC, ramp: *const u16) -> i32;
}

pub fn set_rate(id: &str, hz: u32) -> Result<()> {
    let d = displays().into_iter().find(|d| d.id == id).ok_or("That display is gone")?;
    if !d.rates.contains(&hz) {
        return Err("This display does not have that refresh rate".into());
    }
    let m = DEVMODEW {
        dmSize: size_of::<DEVMODEW>() as u16,
        dmFields: DM_DISPLAYFREQUENCY,
        dmDisplayFrequency: hz,
        ..Default::default()
    };
    match unsafe { ChangeDisplaySettingsExW(&h(id), Some(&m), None, CDS_UPDATEREGISTRY, None) } {
        DISP_CHANGE_SUCCESSFUL => Ok(()),
        _ => Err("Windows did not accept that refresh rate".into()),
    }
}

/* ---------- Windows itself ---------- */

const PERSONAL: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize";
pub fn is_dark() -> bool {
    reg::number(reg::USER, PERSONAL, "AppsUseLightTheme") == Some(0)
}
pub fn set_dark(on: bool) -> Result<()> {
    for n in ["AppsUseLightTheme", "SystemUsesLightTheme"] {
        reg::set_number(PERSONAL, n, u32::from(!on))?;
    }
    let s = wide("ImmersiveColorSet");
    unsafe {
        SendMessageTimeoutW(
            HWND_BROADCAST,
            WM_SETTINGCHANGE,
            WPARAM(0),
            LPARAM(s.as_ptr() as isize),
            SMTO_ABORTIFHUNG,
            1000,
            None,
        )
    };
    Ok(())
}

pub fn taskbar_hides() -> bool {
    let mut d = APPBARDATA { cbSize: size_of::<APPBARDATA>() as u32, ..Default::default() };
    unsafe { SHAppBarMessage(ABM_GETSTATE, &mut d) as u32 & ABS_AUTOHIDE != 0 }
}
pub fn set_taskbar_hides(on: bool) {
    unsafe {
        let mut d = APPBARDATA {
            cbSize: size_of::<APPBARDATA>() as u32,
            hWnd: FindWindowW(w!("Shell_TrayWnd"), None).unwrap_or_default(),
            lParam: LPARAM(if on { ABS_AUTOHIDE as isize } else { ABS_ALWAYSONTOP as isize }),
            ..Default::default()
        };
        SHAppBarMessage(ABM_SETSTATE, &mut d);
    }
}

pub fn show_desktop() {
    input::press(&[VK_LWIN, VK_D]);
}
pub fn all_windows() {
    input::press(&[VK_LWIN, VK_TAB]);
}
/// The panel of Windows that finds TVs and wireless screens.
pub fn cast() {
    input::press(&[VK_LWIN, VK_K]);
}
pub fn emoji() {
    input::press(&[VK_LWIN, VK_OEM_PERIOD]);
}
/// -1 is the desktop to the left, 1 to the right.
pub fn next_desktop(by: i32) {
    for _ in 0..by.unsigned_abs().min(20) {
        input::press(&[VK_LCONTROL, VK_LWIN, if by < 0 { VK_LEFT } else { VK_RIGHT }]);
        std::thread::sleep(std::time::Duration::from_millis(120));
    }
}
pub fn new_desktop() {
    input::press(&[VK_LCONTROL, VK_LWIN, VK_D]);
}
pub fn close_desktop() {
    input::press(&[VK_LCONTROL, VK_LWIN, VK_F4]);
}

const DESKTOPS: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\VirtualDesktops";
fn guid(b: &[u8]) -> String {
    format!(
        "{{{:08X}-{:04X}-{:04X}-{:02X}{:02X}-{}}}",
        u32::from_le_bytes([b[0], b[1], b[2], b[3]]),
        u16::from_le_bytes([b[4], b[5]]),
        u16::from_le_bytes([b[6], b[7]]),
        b[8],
        b[9],
        b[10..16].iter().map(|x| format!("{x:02X}")).collect::<String>()
    )
}
/// The names of the desktops, and which one is in front.
pub fn desktops() -> (Vec<String>, usize) {
    let ids: Vec<Vec<u8>> =
        reg::bytes(reg::USER, DESKTOPS, "VirtualDesktopIDs").unwrap_or_default().chunks_exact(16).map(<[u8]>::to_vec).collect();
    let now = reg::bytes(reg::USER, DESKTOPS, "CurrentVirtualDesktop").unwrap_or_default();
    let name = |(n, id): (usize, &Vec<u8>)| {
        let t = reg::text(reg::USER, &format!("{DESKTOPS}\\Desktops\\{}", guid(id)), "Name");
        t.filter(|t| !t.is_empty()).unwrap_or_else(|| format!("Desktop {}", n + 1))
    };
    if ids.is_empty() {
        return (vec!["Desktop 1".into()], 0);
    }
    (ids.iter().enumerate().map(name).collect(), ids.iter().position(|i| *i == now).unwrap_or(0))
}
pub fn name_desktop(n: usize, name: &str) -> Result<()> {
    let ids = reg::bytes(reg::USER, DESKTOPS, "VirtualDesktopIDs").unwrap_or_default();
    let id = ids.chunks_exact(16).nth(n).ok_or("Open a second desktop first")?;
    reg::set_text(&format!("{DESKTOPS}\\Desktops\\{}", guid(id)), "Name", name)
}

/* ---------- starting with Windows, and links ---------- */

const RUN: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\Run";
pub fn starts_with_windows() -> bool {
    reg::text(reg::USER, RUN, "SuperDock").is_some()
}
pub fn set_starts_with_windows(on: bool) -> Result<()> {
    if on {
        let me = std::env::current_exe()?;
        reg::set_text(RUN, "SuperDock", &format!("\"{}\" --quiet", me.display()))
    } else {
        reg::remove(RUN, "SuperDock");
        Ok(())
    }
}
/// Makes `superdock://` links open this program.
pub fn register_links() -> Result<()> {
    if std::env::var_os("SUPERDOCK_DATA").is_some() {
        return Ok(()); // a trial copy must not take the links from the installed one
    }
    let me = std::env::current_exe()?;
    reg::set_text("Software\\Classes\\superdock", "", "URL:SuperDock")?;
    reg::set_text("Software\\Classes\\superdock", "URL Protocol", "")?;
    reg::set_text("Software\\Classes\\superdock\\shell\\open\\command", "", &format!("\"{}\" \"%1\"", me.display()))
}

/// Opens a page of Windows Settings.
pub fn open_settings(page: &str) -> Result<()> {
    if !page.chars().all(|c| c.is_ascii_lowercase() || c == '-') {
        return Err("That is not a settings page".into());
    }
    quiet("explorer.exe").arg(format!("ms-settings:{page}")).spawn()?;
    Ok(())
}

/// Apps that use the camera, microphone or location right now, from the list Windows keeps for its own privacy page.
pub fn in_use() -> Vec<(&'static str, String)> {
    let mut out = Vec::new();
    for (kind, key) in [("camera", "webcam"), ("microphone", "microphone"), ("location", "location")] {
        let base = format!("Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\{key}");
        let active = |path: &str| {
            reg::long(reg::USER, path, "LastUsedTimeStart").unwrap_or(0) > 0
                && reg::long(reg::USER, path, "LastUsedTimeStop") == Some(0)
        };
        for k in reg::keys(reg::USER, &base) {
            if k == "NonPackaged" {
                // the list holds every program that ever asked, and a name is read from the program's file, so those come last
                for p in reg::keys(reg::USER, &format!("{base}\\NonPackaged")) {
                    if !active(&format!("{base}\\NonPackaged\\{p}")) {
                        continue;
                    }
                    let file = p.replace('#', "\\");
                    let name = crate::wins::file_text(&file, "FileDescription").filter(|t| !t.trim().is_empty());
                    let stem = std::path::Path::new(&file).file_stem().unwrap_or_default().to_string_lossy().into_owned();
                    out.push((kind, name.unwrap_or(stem)));
                }
            } else if active(&format!("{base}\\{k}")) {
                let name = k.split('_').next().unwrap_or(&k).rsplit('.').next().unwrap_or(&k).to_string();
                out.push((kind, name));
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn this_pc_answers() {
        assert!(day(0).len() == 10 && day(1) < day(0) && day(365)[..4] < day(0)[..4]);
        let s = stats().unwrap();
        assert!(s.memory > 0.0 && s.memory <= 1.0 && (0.0..=1.0).contains(&s.cpu));
        assert!(displays().iter().any(|d| d.main && d.w > 0 && d.hz > 0));
        assert!(!desktops().0.is_empty() && open_settings("a b").is_err());
        in_use();
        is_dark();
    }
    #[test]
    fn desktop_ids_are_written_like_windows_does() {
        assert_eq!(guid(&[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]), "{04030201-0605-0807-090A-0B0C0D0E0F10}");
    }
}

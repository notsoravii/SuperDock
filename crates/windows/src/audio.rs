//! Volume, microphone, sound devices and the volume of each app.

use crate::{com, taken, wins, Result};
use serde::Serialize;
use windows::core::{interface, Interface, GUID, HRESULT, PCWSTR};
use windows::Win32::Devices::Properties::DEVPKEY_Device_FriendlyName;
use windows::Win32::Foundation::PROPERTYKEY;
use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
use windows::Win32::Media::Audio::*;
use windows::Win32::System::Com::StructuredStorage::PropVariantToStringAlloc;
use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_ALL, STGM_READ};

#[derive(Serialize)]
pub struct Level {
    pub volume: u32,
    pub muted: bool,
}
#[derive(Serialize)]
pub struct Device {
    pub id: String,
    pub name: String,
    pub on: bool,
}
#[derive(Serialize)]
pub struct AppVolume {
    pub pid: u32,
    pub name: String,
    pub volume: u32,
    pub muted: bool,
}

fn devices() -> Result<IMMDeviceEnumerator> {
    com();
    Ok(unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)? })
}
fn endpoint(mic: bool) -> Result<IAudioEndpointVolume> {
    let flow = if mic { eCapture } else { eRender };
    unsafe {
        let d = devices()?.GetDefaultAudioEndpoint(flow, eConsole);
        let d = d.map_err(|_| if mic { "This PC has no microphone" } else { "This PC has no sound device" })?;
        Ok(d.Activate(CLSCTX_ALL, None)?)
    }
}

pub fn level(mic: bool) -> Result<Level> {
    let v = endpoint(mic)?;
    unsafe { Ok(Level { volume: (v.GetMasterVolumeLevelScalar()? * 100.0).round() as u32, muted: v.GetMute()?.as_bool() }) }
}
pub fn set_level(volume: u32) -> Result<()> {
    let v = endpoint(false)?;
    unsafe {
        v.SetMasterVolumeLevelScalar(volume.min(100) as f32 / 100.0, std::ptr::null())?;
        Ok(v.SetMute(volume == 0, std::ptr::null())?)
    }
}
pub fn set_muted(mic: bool, on: bool) -> Result<()> {
    Ok(unsafe { endpoint(mic)?.SetMute(on, std::ptr::null())? })
}

pub fn outputs() -> Result<Vec<Device>> {
    let e = devices()?;
    unsafe {
        let now = e.GetDefaultAudioEndpoint(eRender, eConsole).and_then(|d| d.GetId()).map(|p| taken(p)).unwrap_or_default();
        let list = e.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)?;
        let mut out = Vec::new();
        for n in 0..list.GetCount()? {
            let d = list.Item(n)?;
            let id = taken(d.GetId()?);
            let key = PROPERTYKEY { fmtid: DEVPKEY_Device_FriendlyName.fmtid, pid: DEVPKEY_Device_FriendlyName.pid };
            let name = d.OpenPropertyStore(STGM_READ)?.GetValue(&key)?;
            let name = PropVariantToStringAlloc(&name).map(|p| taken(p)).unwrap_or_default();
            out.push(Device { on: id == now, id, name });
        }
        Ok(out)
    }
}

// Windows has no public call for this. The interface has been the same since Windows 7, and a failure is reported.
#[interface("f8679f50-850a-41cf-9c72-430f290290c8")]
unsafe trait IPolicyConfig: windows::core::IUnknown {
    fn a(&self) -> HRESULT;
    fn b(&self) -> HRESULT;
    fn c(&self) -> HRESULT;
    fn d(&self) -> HRESULT;
    fn e(&self) -> HRESULT;
    fn f(&self) -> HRESULT;
    fn g(&self) -> HRESULT;
    fn h(&self) -> HRESULT;
    fn i(&self) -> HRESULT;
    fn j(&self) -> HRESULT;
    fn set_default(&self, id: PCWSTR, role: i32) -> HRESULT;
}

pub fn set_output(id: &str) -> Result<()> {
    if !outputs()?.iter().any(|d| d.id == id) {
        return Err("That sound device is gone".into());
    }
    let w = crate::wide(id);
    unsafe {
        let p: IPolicyConfig = CoCreateInstance(&GUID::from_u128(0x870af99c_171d_4f9e_af0d_e63df40c2bc9), None, CLSCTX_ALL)?;
        for role in 0..3 {
            p.set_default(PCWSTR(w.as_ptr()), role).ok()?;
        }
    }
    Ok(())
}

fn sessions(mut f: impl FnMut(u32, &ISimpleAudioVolume) -> Result<()>) -> Result<()> {
    unsafe {
        let d = devices()?.GetDefaultAudioEndpoint(eRender, eConsole).map_err(|_| "This PC has no sound device")?;
        let m: IAudioSessionManager2 = d.Activate(CLSCTX_ALL, None)?;
        let list = m.GetSessionEnumerator()?;
        for n in 0..list.GetCount()? {
            let c: IAudioSessionControl2 = list.GetSession(n)?.cast()?;
            if c.GetState()? != AudioSessionStateExpired {
                f(c.GetProcessId().unwrap_or(0), &c.cast()?)?;
            }
        }
    }
    Ok(())
}

/// One row for each program, also when it plays more than one sound.
pub fn apps() -> Result<Vec<AppVolume>> {
    let mut out: Vec<AppVolume> = Vec::new();
    sessions(|pid, v| {
        let name = if pid == 0 { "Windows sounds".into() } else { wins::process_label(pid) };
        if !name.is_empty() && !out.iter().any(|a| a.name == name) {
            let volume = unsafe { (v.GetMasterVolume()? * 100.0).round() as u32 };
            out.push(AppVolume { pid, name, volume, muted: unsafe { v.GetMute()?.as_bool() } });
        }
        Ok(())
    })?;
    out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(out)
}

pub fn set_app(name: &str, volume: Option<u32>, muted: Option<bool>) -> Result<()> {
    let mut hit = false;
    sessions(|pid, v| {
        let n = if pid == 0 { "Windows sounds".into() } else { wins::process_label(pid) };
        if n == name {
            hit = true;
            unsafe {
                if let Some(x) = volume {
                    v.SetMasterVolume(x.min(100) as f32 / 100.0, std::ptr::null())?;
                }
                if let Some(m) = muted {
                    v.SetMute(m, std::ptr::null())?;
                }
            }
        }
        Ok(())
    })?;
    if hit {
        Ok(())
    } else {
        Err(format!("{name} is not playing sound now").into())
    }
}

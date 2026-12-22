//! Paired Bluetooth devices and their battery. Reads only. It never scans, because a scan can make headphones stutter.

use crate::{com, h, Result};
use serde::Serialize;
use std::collections::HashMap;
use std::time::{Duration, Instant};
use windows::core::{IInspectable, Interface, GUID, HSTRING};
use windows::Devices::Bluetooth::{BluetoothDevice, BluetoothLEDevice};
use windows::Devices::Enumeration::{DeviceInformation, DeviceInformationCollection, DeviceInformationKind};
use windows::Foundation::IPropertyValue;

#[derive(Serialize, Clone, PartialEq, Debug)]
pub struct Device {
    pub id: String,
    pub name: String,
    pub on: bool,
    pub major: Option<u32>,
    pub minor: Option<u32>,
    pub look: Option<u32>,
    pub battery: Option<u32>,
}

const LEVEL: &str = "{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2";

fn find(query: &HSTRING, props: &[&str], kind: DeviceInformationKind) -> Result<DeviceInformationCollection> {
    let p: Vec<HSTRING> = props.iter().map(|p| h(p)).collect();
    let p: windows_collections::IIterable<HSTRING> = p.into();
    Ok(DeviceInformation::FindAllAsyncWithKindAqsFilterAndAdditionalProperties(query, &p, kind)?.join()?)
}
fn prop(d: &DeviceInformation, name: &str) -> Option<IPropertyValue> {
    let v: IInspectable = d.Properties().ok()?.Lookup(&h(name)).ok()?;
    v.cast().ok()
}
fn number(d: &DeviceInformation, name: &str) -> Option<u32> {
    let v = prop(d, name)?;
    v.GetUInt32().ok().or_else(|| v.GetUInt16().ok().map(u32::from)).or_else(|| v.GetUInt8().ok().map(u32::from))
}
fn yes(d: &DeviceInformation, name: &str) -> bool {
    prop(d, name).and_then(|v| v.GetBoolean().ok()).unwrap_or(false)
}

struct Level {
    since: Instant,
    asked: Option<Instant>,
    value: Option<u32>,
}
/// Remembers levels between calls, because asking for them is slow.
#[derive(Default)]
pub struct Devices(HashMap<String, Level>);

impl Devices {
    pub fn read(&mut self) -> Result<Vec<Device>> {
        com();
        let a = |n: &str| format!("System.Devices.Aep.{n}");
        let names =
            ["IsConnected", "IsPaired", "ContainerId", "Bluetooth.Cod.Major", "Bluetooth.Cod.Minor", "Bluetooth.Le.Appearance"]
                .map(a);
        let want: Vec<&str> = names.iter().map(String::as_str).collect();
        let mut out: Vec<Device> = Vec::new();
        for q in [
            BluetoothDevice::GetDeviceSelectorFromPairingState(true)?,
            BluetoothLEDevice::GetDeviceSelectorFromPairingState(true)?,
        ] {
            for d in find(&q, &want, DeviceInformationKind::AssociationEndpoint)? {
                let id = prop(&d, &names[2]).and_then(|v| v.GetGuid().ok()).filter(|g| *g != GUID::zeroed());
                let (Some(id), name, on) = (id, d.Name()?.to_string(), yes(&d, &names[0])) else { continue };
                if name.is_empty() || !yes(&d, &names[1]) {
                    continue;
                }
                let id = format!("{id:?}");
                if let Some(o) = out.iter_mut().find(|o| o.id == id) {
                    o.on |= on; // one device can be listed as both classic and low energy
                    continue;
                }
                let (major, minor, look) = (number(&d, &names[3]), number(&d, &names[4]), number(&d, &names[5]));
                out.push(Device { id, name, on, major, minor, look, battery: None });
            }
        }
        self.0.retain(|id, _| out.iter().any(|d| d.on && d.id == *id));
        for d in out.iter_mut().filter(|d| d.on) {
            let l = self.0.entry(d.id.clone()).or_insert_with(|| Level { since: Instant::now(), asked: None, value: None });
            // the level arrives a few seconds after connecting, so look often at first and then once a minute
            let wait = if l.since.elapsed() < Duration::from_secs(30) { 4 } else { 60 };
            if l.asked.is_none_or(|t| t.elapsed() > Duration::from_secs(wait)) {
                l.asked = Some(Instant::now());
                let q = h(&format!("System.Devices.ContainerId:=\"{{{}}}\"", d.id));
                if let Ok(all) = find(&q, &[LEVEL], DeviceInformationKind::Device) {
                    l.value = all.into_iter().find_map(|d| number(&d, LEVEL)).filter(|n| *n <= 100);
                }
            }
            d.battery = l.value;
        }
        Ok(out)
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn reading_devices_does_not_fail() {
        super::Devices::default().read().unwrap();
    }
}

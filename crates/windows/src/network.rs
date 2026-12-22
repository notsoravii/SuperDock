//! Wi-Fi details, data used, and which programs listen on a port. Nothing here connects to anything.

use crate::{from_wide, wins, Result};
use serde::Serialize;
use std::net::Ipv4Addr;
use windows::core::{GUID, PCWSTR, PWSTR};
use windows::Win32::Foundation::*;
use windows::Win32::NetworkManagement::IpHelper::*;
use windows::Win32::NetworkManagement::Ndis::IfOperStatusUp;
use windows::Win32::NetworkManagement::WiFi::*;

#[derive(Serialize, Default)]
pub struct Network {
    pub wifi: Option<String>,
    pub signal: u32,
    /// Megabits per second, as the adapter reports its link.
    pub speed: u32,
    pub address: String,
    pub adapter: String,
}

struct Wlan(HANDLE);
impl Drop for Wlan {
    fn drop(&mut self) {
        unsafe {
            WlanCloseHandle(self.0, None);
        }
    }
}
fn wlan() -> Option<(Wlan, GUID)> {
    unsafe {
        let (mut v, mut w, mut l) = (0, HANDLE::default(), std::ptr::null_mut());
        if WlanOpenHandle(2, None, &mut v, &mut w) != 0 {
            return None;
        }
        let w = Wlan(w);
        if WlanEnumInterfaces(w.0, None, &mut l) != 0 {
            return None;
        }
        let g = ((*l).dwNumberOfItems > 0).then(|| (*l).InterfaceInfo[0].InterfaceGuid);
        WlanFreeMemory(l as _);
        Some((w, g?))
    }
}
/// The profile, network name, signal and speed of the current Wi-Fi.
pub(crate) fn wifi() -> Option<(String, String, u32, u32)> {
    let (w, g) = wlan()?;
    unsafe {
        let (mut n, mut p) = (0, std::ptr::null_mut());
        if WlanQueryInterface(w.0, &g, wlan_intf_opcode_current_connection, None, &mut n, &mut p, None) != 0 {
            return None;
        }
        let c = &*(p as *const WLAN_CONNECTION_ATTRIBUTES);
        let a = &c.wlanAssociationAttributes;
        let len = (a.dot11Ssid.uSSIDLength as usize).min(32);
        let name = String::from_utf8_lossy(&a.dot11Ssid.ucSSID[..len]).into_owned();
        let r = (from_wide(&c.strProfileName), name, a.wlanSignalQuality, a.ulRxRate / 1000);
        WlanFreeMemory(p);
        Some(r)
    }
}

pub fn now() -> Network {
    let mut out = Network::default();
    if let Some((_, n, s, r)) = wifi() {
        (out.wifi, out.signal, out.speed) = (Some(n), s, r);
    }
    unsafe {
        let mut route = MIB_IPFORWARDROW::default();
        if GetBestRoute(u32::from_ne_bytes([1, 1, 1, 1]), None, &mut route) != 0 {
            return out; // looks only at this PC's own table, nothing is sent
        }
        let mut t = std::ptr::null_mut();
        if GetIfTable2(&mut t).is_ok() {
            if let Some(r) = rows(t).iter().find(|r| r.InterfaceIndex == route.dwForwardIfIndex) {
                out.adapter = from_wide(&r.Description);
                if out.wifi.is_none() {
                    out.speed = (r.ReceiveLinkSpeed / 1_000_000).min(u32::MAX as u64) as u32;
                }
            }
            FreeMibTable(t as _);
        }
        out.address = address(route.dwForwardIfIndex).map(|a| a.to_string()).unwrap_or_default();
    }
    out
}
unsafe fn rows<'a>(t: *const MIB_IF_TABLE2) -> &'a [MIB_IF_ROW2] {
    std::slice::from_raw_parts((*t).Table.as_ptr(), (*t).NumEntries as usize)
}
fn address(index: u32) -> Option<Ipv4Addr> {
    unsafe {
        let mut n = 0;
        GetIpAddrTable(None, &mut n, false);
        let mut b = vec![0u32; n as usize / 4 + 1];
        if GetIpAddrTable(Some(b.as_mut_ptr() as _), &mut n, false) != 0 {
            return None;
        }
        let t = &*(b.as_ptr() as *const MIB_IPADDRTABLE);
        let r = std::slice::from_raw_parts(t.table.as_ptr(), t.dwNumEntries as usize);
        r.iter().find(|r| r.dwIndex == index).map(|r| Ipv4Addr::from(r.dwAddr.to_ne_bytes()))
    }
}
/// This PC's address on the local network.
pub fn local_address() -> Result<Ipv4Addr> {
    now().address.parse().map_err(|_| "This PC is not on a network".into())
}

/// Bytes received and sent since Windows started, on real adapters only.
pub fn traffic() -> Result<(u64, u64)> {
    unsafe {
        let mut t = std::ptr::null_mut();
        GetIfTable2(&mut t).ok()?;
        let real = |r: &&MIB_IF_ROW2| r.OperStatus == IfOperStatusUp && r.InterfaceAndOperStatusFlags._bitfield & 1 == 1;
        let sum = rows(t).iter().filter(real).fold((0, 0), |a, r| (a.0 + r.InOctets, a.1 + r.OutOctets));
        FreeMibTable(t as _);
        Ok(sum)
    }
}

/// The saved password of the Wi-Fi in use. Windows only gives it to people who may see it.
pub fn wifi_password() -> Result<(String, String)> {
    let (profile, name, ..) = wifi().ok_or("This PC is not on Wi-Fi")?;
    let (w, g) = wlan().ok_or("This PC is not on Wi-Fi")?;
    let p = crate::wide(&profile);
    let xml = unsafe {
        let (mut x, mut flags) = (PWSTR::null(), WLAN_PROFILE_GET_PLAINTEXT_KEY);
        if WlanGetProfile(w.0, &g, PCWSTR(p.as_ptr()), None, &mut x, Some(&mut flags), None) != 0 {
            return Err("Windows did not share this password".into());
        }
        let s = x.to_string().unwrap_or_default();
        WlanFreeMemory(x.0 as _);
        s
    };
    let key = xml.split_once("<keyMaterial>").and_then(|(_, r)| r.split_once("</keyMaterial>")).map(|(k, _)| k);
    let key = key.ok_or("This Wi-Fi has no password that can be shared")?;
    let plain = [("&lt;", "<"), ("&gt;", ">"), ("&quot;", "\""), ("&apos;", "'"), ("&amp;", "&")];
    Ok((name, plain.iter().fold(key.to_string(), |s, (a, b)| s.replace(a, b))))
}

#[derive(Serialize)]
pub struct Port {
    pub port: u16,
    pub pid: u32,
    pub app: String,
    /// Other devices on the network can reach it.
    pub open: bool,
}

pub fn ports() -> Result<Vec<Port>> {
    let mut out: Vec<Port> = Vec::new();
    unsafe {
        let mut n = 0;
        GetExtendedTcpTable(None, &mut n, false, 2, TCP_TABLE_OWNER_PID_LISTENER, 0);
        let mut b = vec![0u32; n as usize / 4 + 64];
        n = b.len() as u32 * 4;
        if GetExtendedTcpTable(Some(b.as_mut_ptr() as _), &mut n, false, 2, TCP_TABLE_OWNER_PID_LISTENER, 0) != 0 {
            return Err("Windows did not list the ports".into());
        }
        let t = &*(b.as_ptr() as *const MIB_TCPTABLE_OWNER_PID);
        for r in std::slice::from_raw_parts(t.table.as_ptr(), t.dwNumEntries as usize) {
            let port = u16::from_be(r.dwLocalPort as u16);
            let open = !Ipv4Addr::from(r.dwLocalAddr.to_ne_bytes()).is_loopback();
            match out.iter_mut().find(|p| p.port == port && p.pid == r.dwOwningPid) {
                Some(p) => p.open |= open,
                None => out.push(Port { port, pid: r.dwOwningPid, app: wins::process_label(r.dwOwningPid), open }),
            }
        }
    }
    out.sort_by_key(|p| p.port);
    Ok(out)
}

/// Ends the program that listens on this port. Checks again first, because process numbers are used again.
pub fn free_port(port: u16, pid: u32) -> Result<()> {
    if !ports()?.iter().any(|p| p.port == port && p.pid == pid) {
        return Err("That program does not use this port anymore".into());
    }
    crate::procs::end(pid)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_new_port_is_listed_as_ours() {
        let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        let p = ports().unwrap().into_iter().find(|p| p.port == port).unwrap();
        assert!(p.pid == std::process::id() && !p.open);
        assert!(free_port(port, p.pid).is_err() && free_port(port, 4).is_err());
    }
    #[test]
    fn traffic_can_be_read() {
        assert!(traffic().is_ok());
        now();
    }
}

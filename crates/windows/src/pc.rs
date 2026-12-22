//! What this PC is made of and what runs on it.

use crate::{registry as reg, wins};
use serde::Serialize;
use std::collections::BTreeMap;
use windows::Win32::Foundation::CloseHandle;
use windows::Win32::System::ProcessStatus::{EnumProcesses, GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS};
use windows::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
use windows::Win32::System::Threading::*;

#[derive(Serialize, Clone, Debug)]
pub struct Running {
    pub name: String,
    pub path: String,
    pub pids: Vec<u32>,
    /// In bytes, for all of its processes together.
    pub memory: u64,
}

/// Programs that run for this person, the largest first. Those of Windows itself do not answer and are left out.
pub fn running() -> Vec<Running> {
    let mut ids = vec![0u32; 4096];
    let mut n = 0;
    if unsafe { EnumProcesses(ids.as_mut_ptr(), ids.len() as u32 * 4, &mut n) }.is_err() {
        return Vec::new();
    }
    let mut all: BTreeMap<String, Running> = BTreeMap::new();
    for &pid in &ids[..n as usize / 4] {
        let Some(path) = wins::process_path(pid) else { continue };
        let mut m = PROCESS_MEMORY_COUNTERS::default();
        unsafe {
            if let Ok(p) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
                let _ = GetProcessMemoryInfo(p, &mut m, size_of::<PROCESS_MEMORY_COUNTERS>() as u32);
                let _ = CloseHandle(p);
            }
        }
        let r = all.entry(path.to_lowercase()).or_insert_with(|| Running {
            name: wins::process_label(pid),
            path,
            pids: vec![],
            memory: 0,
        });
        r.pids.push(pid);
        r.memory += m.WorkingSetSize as u64;
    }
    let mut v: Vec<Running> = all.into_values().collect();
    v.sort_by_key(|r| std::cmp::Reverse(r.memory));
    v
}

#[derive(Serialize, Clone, Debug)]
pub struct Computer {
    pub windows: String,
    pub build: String,
    pub processor: String,
    pub cores: usize,
    pub graphics: Vec<String>,
    pub memory: u64,
    pub memory_free: u64,
    pub maker: String,
    pub model: String,
}

pub fn computer() -> Computer {
    let t = |path: &str, name: &str| reg::text(reg::MACHINE, path, name).unwrap_or_default().trim().to_string();
    let now = r"SOFTWARE\Microsoft\Windows NT\CurrentVersion";
    let build: u32 = t(now, "CurrentBuildNumber").parse().unwrap_or(0);
    let mut m = MEMORYSTATUSEX { dwLength: size_of::<MEMORYSTATUSEX>() as u32, ..Default::default() };
    let _ = unsafe { GlobalMemoryStatusEx(&mut m) };
    let cards = r"SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}";
    let mut graphics: Vec<String> = reg::keys(reg::MACHINE, cards)
        .iter()
        .map(|k| t(&format!("{cards}\\{k}"), "DriverDesc"))
        .filter(|n| !n.is_empty())
        .collect();
    graphics.dedup();
    Computer {
        // Windows still calls itself 10 in this place
        windows: t(now, "ProductName").replace("Windows 10", if build >= 22000 { "Windows 11" } else { "Windows 10" }),
        build: format!("{build} ({})", t(now, "DisplayVersion")),
        processor: t(r"HARDWARE\DESCRIPTION\System\CentralProcessor\0", "ProcessorNameString"),
        cores: std::thread::available_parallelism().map_or(1, |n| n.get()),
        graphics,
        memory: m.ullTotalPhys,
        memory_free: m.ullAvailPhys,
        maker: t(r"HARDWARE\DESCRIPTION\System\BIOS", "SystemManufacturer"),
        model: t(r"HARDWARE\DESCRIPTION\System\BIOS", "SystemProductName"),
    }
}

/// This thread works only when nothing else needs the processor or the disk.
pub fn work_quietly() {
    let _ = unsafe { SetThreadPriority(GetCurrentThread(), THREAD_MODE_BACKGROUND_BEGIN) };
}

#[cfg(test)]
mod tests {
    #[test]
    fn this_program_runs_on_a_real_pc() {
        let me = std::process::id();
        assert!(super::running().iter().any(|r| r.pids.contains(&me) && r.memory > 0));
        let c = super::computer();
        assert!(c.windows.starts_with("Windows") && c.memory > c.memory_free && !c.processor.is_empty(), "{c:?}");
    }
}

#[cfg(target_os = "linux")]
use std::fs;
use std::process::Command;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum GpuVendor {
    Nvidia,
    Amd,
    Intel,
    Unknown,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GpuInfo {
    pub name: String,
    pub vendor: GpuVendor,
    pub vram_mb: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct HardwareProfile {
    pub cpu_cores: usize,
    pub total_ram_mb: u64,
    pub available_ram_mb: u64,
    pub gpus: Vec<GpuInfo>,
}

impl HardwareProfile {
    pub fn has_gpu(&self) -> bool {
        !self.gpus.is_empty()
    }

    pub fn best_vram_mb(&self) -> u64 {
        self.gpus.iter().map(|g| g.vram_mb).max().unwrap_or(0)
    }

    pub fn summary(&self) -> String {
        let ram_gb = self.total_ram_mb as f64 / 1024.0;
        if let Some(gpu) = self.gpus.iter().max_by_key(|g| g.vram_mb) {
            format!(
                "{} cores • {:.1} GB RAM • {} ({:.1} GB VRAM)",
                self.cpu_cores,
                ram_gb,
                gpu.name,
                gpu.vram_mb as f64 / 1024.0
            )
        } else {
            format!("{} cores • {:.1} GB RAM • CPU-only", self.cpu_cores, ram_gb)
        }
    }
}

pub fn detect_hardware() -> HardwareProfile {
    let cpu_cores = std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(1);
    let (total_ram_mb, available_ram_mb) = read_system_memory_mb().unwrap_or((4096, 2048));
    let gpus = detect_gpus();

    HardwareProfile {
        cpu_cores,
        total_ram_mb,
        available_ram_mb,
        gpus,
    }
}

fn read_system_memory_mb() -> Option<(u64, u64)> {
    #[cfg(target_os = "linux")]
    {
        read_linux_meminfo()
    }
    #[cfg(target_os = "windows")]
    {
        read_windows_memory_mb()
    }
    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    {
        None
    }
}

pub fn parse_proc_meminfo(contents: &str) -> Option<(u64, u64)> {
    let mut total_kb: Option<u64> = None;
    let mut avail_kb: Option<u64> = None;
    for line in contents.lines() {
        if let Some(rest) = line.strip_prefix("MemTotal:") {
            total_kb = rest.split_whitespace().next().and_then(|v| v.parse::<u64>().ok());
        } else if let Some(rest) = line.strip_prefix("MemAvailable:") {
            avail_kb = rest.split_whitespace().next().and_then(|v| v.parse::<u64>().ok());
        }
    }
    let total = total_kb?;
    let avail = avail_kb.unwrap_or(total / 2);
    Some((total / 1024, avail / 1024))
}

#[cfg(target_os = "linux")]
fn read_linux_meminfo() -> Option<(u64, u64)> {
    let contents = fs::read_to_string("/proc/meminfo").ok()?;
    parse_proc_meminfo(&contents)
}

/// Parses JSON output from:
/// `Get-CimInstance Win32_OperatingSystem | Select-Object TotalVisibleMemorySize,FreePhysicalMemory | ConvertTo-Json -Compress`
/// where both values are reported in KiB.
pub fn parse_windows_memory_json(json: &str) -> Option<(u64, u64)> {
    let val: serde_json::Value = serde_json::from_str(json.trim()).ok()?;
    let obj = match &val {
        serde_json::Value::Object(map) => map,
        serde_json::Value::Array(arr) => arr.first()?.as_object()?,
        _ => return None,
    };
    let total_kb = obj.get("TotalVisibleMemorySize")?.as_u64()?;
    if total_kb == 0 {
        return None;
    }
    let free_kb = obj
        .get("FreePhysicalMemory")
        .and_then(|v| v.as_u64())
        .unwrap_or(total_kb / 2);
    Some((total_kb / 1024, free_kb / 1024))
}

#[cfg(target_os = "windows")]
fn read_windows_memory_mb() -> Option<(u64, u64)> {
    let out = Command::new("powershell")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "Get-CimInstance Win32_OperatingSystem | Select-Object TotalVisibleMemorySize,FreePhysicalMemory | ConvertTo-Json -Compress",
        ])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    parse_windows_memory_json(&text)
}

fn infer_gpu_vendor(name: &str) -> GpuVendor {
    let lower = name.to_lowercase();
    if lower.contains("nvidia")
        || lower.contains("geforce")
        || lower.contains("rtx")
        || lower.contains("quadro")
        || lower.contains("tesla")
    {
        GpuVendor::Nvidia
    } else if lower.contains("amd") || lower.contains("radeon") {
        GpuVendor::Amd
    } else if lower.contains("intel")
        || lower.contains("arc")
        || lower.contains("uhd")
        || lower.contains("iris")
    {
        GpuVendor::Intel
    } else {
        GpuVendor::Unknown
    }
}

pub fn parse_nvidia_smi_csv(text: &str) -> Vec<GpuInfo> {
    let mut gpus = Vec::new();
    for line in text.lines() {
        let mut parts = line.split(',').map(|s| s.trim());
        if let (Some(name), Some(vram_str)) = (parts.next(), parts.next()) {
            if let Ok(vram_mb) = vram_str.parse::<u64>() {
                gpus.push(GpuInfo {
                    name: name.to_string(),
                    vendor: GpuVendor::Nvidia,
                    vram_mb,
                });
            }
        }
    }
    gpus
}

/// Parses JSON output from:
/// `Get-CimInstance Win32_VideoController | Select-Object Name,AdapterRAM | ConvertTo-Json -Compress`
/// PowerShell returns a single JSON object when 1 GPU exists and an array when multiple exist.
pub fn parse_windows_gpu_json(json: &str) -> Vec<GpuInfo> {
    let Ok(val) = serde_json::from_str::<serde_json::Value>(json.trim()) else {
        return Vec::new();
    };
    let entries: Vec<&serde_json::Value> = match &val {
        serde_json::Value::Object(_) => vec![&val],
        serde_json::Value::Array(arr) => arr.iter().collect(),
        _ => return Vec::new(),
    };

    let mut gpus = Vec::new();
    for entry in entries {
        let Some(name) = entry.get("Name").and_then(|v| v.as_str()).map(str::trim) else {
            continue;
        };
        if name.is_empty() {
            continue;
        }
        let lower = name.to_lowercase();
        if lower.contains("microsoft basic display") || lower.contains("remote display") {
            continue;
        }
        let vram_bytes = entry.get("AdapterRAM").and_then(|v| v.as_u64()).unwrap_or(0);
        let vram_mb = vram_bytes / (1024 * 1024);
        if vram_mb == 0 {
            continue;
        }
        gpus.push(GpuInfo {
            name: name.to_string(),
            vendor: infer_gpu_vendor(name),
            vram_mb,
        });
    }
    gpus
}

fn detect_gpus() -> Vec<GpuInfo> {
    if let Some(nvidia) = probe_nvidia_smi() {
        if !nvidia.is_empty() {
            return nvidia;
        }
    }
    #[cfg(target_os = "linux")]
    {
        if let Some(amd) = probe_rocm_smi() {
            if !amd.is_empty() {
                return amd;
            }
        }
        probe_sysfs_drm()
    }
    #[cfg(target_os = "windows")]
    {
        probe_windows_cim_gpus()
    }
    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    {
        Vec::new()
    }
}

fn probe_nvidia_smi() -> Option<Vec<GpuInfo>> {
    let out = Command::new("nvidia-smi")
        .args(["--query-gpu=name,memory.total", "--format=csv,noheader,nounits"])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    Some(parse_nvidia_smi_csv(&text))
}

#[cfg(target_os = "linux")]
fn probe_rocm_smi() -> Option<Vec<GpuInfo>> {
    let out = Command::new("rocm-smi")
        .args(["--showmeminfo", "vram", "--csv"])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    let mut gpus = Vec::new();
    for (idx, line) in text.lines().skip(1).enumerate() {
        let cols: Vec<&str> = line.split(',').map(|s| s.trim()).collect();
        if cols.len() >= 2 {
            if let Ok(bytes) = cols[1].parse::<u64>() {
                gpus.push(GpuInfo {
                    name: format!("AMD ROCm GPU {}", idx),
                    vendor: GpuVendor::Amd,
                    vram_mb: bytes / (1024 * 1024),
                });
            }
        }
    }
    Some(gpus)
}

#[cfg(target_os = "linux")]
fn probe_sysfs_drm() -> Vec<GpuInfo> {
    let mut gpus = Vec::new();
    let Ok(entries) = fs::read_dir("/sys/class/drm") else {
        return gpus;
    };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if !name.starts_with("card") || name.contains('-') {
            continue;
        }
        let dev_dir = entry.path().join("device");
        let vendor_hex = fs::read_to_string(dev_dir.join("vendor")).unwrap_or_default();
        let vendor = match vendor_hex.trim() {
            "0x10de" => GpuVendor::Nvidia,
            "0x1002" => GpuVendor::Amd,
            "0x8086" => GpuVendor::Intel,
            _ => continue,
        };
        let vram_bytes = fs::read_to_string(dev_dir.join("mem_info_vram_total"))
            .ok()
            .and_then(|s| s.trim().parse::<u64>().ok())
            .unwrap_or(0);
        if vram_bytes > 0 {
            gpus.push(GpuInfo {
                name: format!("{:?} GPU ({})", vendor, name),
                vendor,
                vram_mb: vram_bytes / (1024 * 1024),
            });
        }
    }
    gpus
}

#[cfg(target_os = "windows")]
fn probe_windows_cim_gpus() -> Vec<GpuInfo> {
    let Ok(out) = Command::new("powershell")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "Get-CimInstance Win32_VideoController | Select-Object Name,AdapterRAM | ConvertTo-Json -Compress",
        ])
        .output()
    else {
        return Vec::new();
    };
    if !out.status.success() {
        return Vec::new();
    }
    let text = String::from_utf8_lossy(&out.stdout);
    parse_windows_gpu_json(&text)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_proc_meminfo_accurately() {
        let sample = "MemTotal:       16384000 kB
MemFree:         8000000 kB
MemAvailable:   12288000 kB
";
        let (total, avail) = parse_proc_meminfo(sample).expect("parse meminfo");
        assert_eq!(total, 16000);
        assert_eq!(avail, 12000);
    }

    #[test]
    fn parses_windows_memory_json_accurately() {
        let sample = r#"{"TotalVisibleMemorySize":33554432,"FreePhysicalMemory":16777216}"#;
        let (total, avail) = parse_windows_memory_json(sample).expect("parse windows memory json");
        assert_eq!(total, 32768);
        assert_eq!(avail, 16384);
    }

    #[test]
    fn parses_windows_gpu_json_single_and_array() {
        let single = r#"{"Name":"NVIDIA GeForce RTX 4080","AdapterRAM":4293918720}"#;
        let gpus = parse_windows_gpu_json(single);
        assert_eq!(gpus.len(), 1);
        assert_eq!(gpus[0].vendor, GpuVendor::Nvidia);
        assert_eq!(gpus[0].vram_mb, 4095);

        let multi = r#"[
            {"Name":"Microsoft Basic Display Adapter","AdapterRAM":0},
            {"Name":"AMD Radeon RX 7800 XT","AdapterRAM":4293918720},
            {"Name":"Intel(R) Arc(TM) A770 Graphics","AdapterRAM":4293918720}
        ]"#;
        let gpus_multi = parse_windows_gpu_json(multi);
        assert_eq!(gpus_multi.len(), 2);
        assert_eq!(gpus_multi[0].vendor, GpuVendor::Amd);
        assert_eq!(gpus_multi[1].vendor, GpuVendor::Intel);
    }

    #[test]
    fn parses_nvidia_smi_csv_accurately() {
        let csv = "NVIDIA GeForce RTX 4090, 24564\n";
        let gpus = parse_nvidia_smi_csv(csv);
        assert_eq!(gpus.len(), 1);
        assert_eq!(gpus[0].name, "NVIDIA GeForce RTX 4090");
        assert_eq!(gpus[0].vram_mb, 24564);
    }

    #[test]
    fn detects_real_vm_hardware_gracefully() {
        let hw = detect_hardware();
        assert!(hw.cpu_cores >= 1);
        assert!(hw.total_ram_mb >= 512);
        assert!(!hw.summary().is_empty());
    }
}

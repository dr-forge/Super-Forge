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
    let (total_ram_mb, available_ram_mb) = read_linux_meminfo().unwrap_or((4096, 2048));
    let gpus = detect_gpus();

    HardwareProfile {
        cpu_cores,
        total_ram_mb,
        available_ram_mb,
        gpus,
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

fn read_linux_meminfo() -> Option<(u64, u64)> {
    let contents = fs::read_to_string("/proc/meminfo").ok()?;
    parse_proc_meminfo(&contents)
}

fn detect_gpus() -> Vec<GpuInfo> {
    if let Some(nvidia) = probe_nvidia_smi() {
        if !nvidia.is_empty() {
            return nvidia;
        }
    }
    if let Some(amd) = probe_rocm_smi() {
        if !amd.is_empty() {
            return amd;
        }
    }
    probe_sysfs_drm()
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
    Some(gpus)
}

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
    fn detects_real_vm_hardware_gracefully() {
        let hw = detect_hardware();
        assert!(hw.cpu_cores >= 1);
        assert!(hw.total_ram_mb >= 512);
        assert!(!hw.summary().is_empty());
    }
}

use serde::{Deserialize, Serialize};

use crate::catalog::{CatalogEntry, CatalogSlot};
use crate::hardware::HardwareProfile;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PreferencePriority {
    Balanced,
    Speed,
    Quality,
    LowMemory,
}

impl Default for PreferencePriority {
    fn default() -> Self {
        Self::Balanced
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct UserPreferences {
    pub priority: PreferencePriority,
    pub max_disk_mb: Option<u64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Recommendation {
    pub entry: CatalogEntry,
    pub score: f32,
    pub fits_vram: bool,
    pub fits_ram: bool,
    pub reason: String,
}

pub fn recommend_for_slot(
    hw: &HardwareProfile,
    catalog: &[CatalogEntry],
    slot: CatalogSlot,
    prefs: &UserPreferences,
) -> Vec<Recommendation> {
    let best_vram = hw.best_vram_mb();
    let mut recs: Vec<Recommendation> = catalog
        .iter()
        .filter(|e| e.slot == slot)
        .filter(|e| prefs.max_disk_mb.map_or(true, |max| e.size_mb <= max))
        .map(|entry| {
            let fits_ram = hw.total_ram_mb >= entry.min_ram_mb;
            let fits_vram = entry.min_vram_mb == 0 || best_vram >= entry.min_vram_mb;

            let (w_quality, w_speed, w_mem) = match prefs.priority {
                PreferencePriority::Balanced => (0.50_f32, 0.40_f32, 0.10_f32),
                PreferencePriority::Speed => (0.25_f32, 0.65_f32, 0.10_f32),
                PreferencePriority::Quality => (0.88_f32, 0.10_f32, 0.02_f32),
                PreferencePriority::LowMemory => (0.25_f32, 0.35_f32, 0.40_f32),
            };

            // Smaller footprint scores higher on memory efficiency (0..100 scale)
            let mem_score = (100.0_f32 - (entry.size_mb as f32 / 120.0_f32)).clamp(10.0, 100.0);
            let mut score = entry.quality_score as f32 * w_quality
                + entry.speed_score as f32 * w_speed
                + mem_score * w_mem;

            let reason = if fits_vram && fits_ram {
                score += 15.0;
                if entry.min_vram_mb == 0 {
                    format!("Runs efficiently on CPU/RAM ({} MB download)", entry.size_mb)
                } else {
                    format!(
                        "Fits GPU VRAM ({} MB req <= {} MB detected)",
                        entry.min_vram_mb, best_vram
                    )
                }
            } else if fits_ram {
                score += 5.0;
                format!(
                    "Fits system RAM ({} MB req <= {} MB total); CPU/hybrid execution",
                    entry.min_ram_mb, hw.total_ram_mb
                )
            } else {
                score -= 40.0;
                format!(
                    "Exceeds detected RAM ({} MB req > {} MB total); expect heavy swapping",
                    entry.min_ram_mb, hw.total_ram_mb
                )
            };

            Recommendation {
                entry: entry.clone(),
                score: (score * 10.0).round() / 10.0,
                fits_vram,
                fits_ram,
                reason,
            }
        })
        .collect();

    recs.sort_by(|a, b| b.score.total_cmp(&a.score));
    recs
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog::curated_catalog;
    use crate::hardware::{GpuInfo, GpuVendor};

    #[test]
    fn cpu_only_low_ram_prefers_smaller_chat_model_over_14b() {
        let hw = HardwareProfile {
            cpu_cores: 4,
            total_ram_mb: 8192,
            available_ram_mb: 6144,
            gpus: vec![],
        };
        let recs = recommend_for_slot(
            &hw,
            &curated_catalog(),
            CatalogSlot::Chat,
            &UserPreferences {
                priority: PreferencePriority::Balanced,
                max_disk_mb: None,
            },
        );
        assert!(!recs.is_empty());
        assert_ne!(recs[0].entry.id, "qwen2.5-coder-14b-q4");
        assert!(recs[0].fits_ram);
        let heavy = recs.iter().find(|r| r.entry.id == "qwen2.5-coder-14b-q4").unwrap();
        assert!(!heavy.fits_ram);
    }

    #[test]
    fn high_vram_quality_preference_picks_14b_chat_model() {
        let hw = HardwareProfile {
            cpu_cores: 16,
            total_ram_mb: 65536,
            available_ram_mb: 48000,
            gpus: vec![GpuInfo {
                name: "RTX 4090".into(),
                vendor: GpuVendor::Nvidia,
                vram_mb: 24576,
            }],
        };
        let recs = recommend_for_slot(
            &hw,
            &curated_catalog(),
            CatalogSlot::Chat,
            &UserPreferences {
                priority: PreferencePriority::Quality,
                max_disk_mb: None,
            },
        );
        assert_eq!(recs[0].entry.id, "qwen2.5-coder-14b-q4");
        assert!(recs[0].fits_vram);
    }
}

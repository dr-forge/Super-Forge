#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::collections::HashMap;

use sf_core::{CapabilityGate, FeatureKind, GatingDecision, ModelSlotsConfig};
use sf_dictation::pass_a_deterministic;
use sf_models::{
    curated_catalog, detect_hardware, recommend_for_slot, CatalogEntry, CatalogSlot,
    HardwareProfile, PreferencePriority, Recommendation, UserPreferences,
};

#[tauri::command]
fn get_hardware_profile() -> HardwareProfile {
    detect_hardware()
}

#[tauri::command]
fn get_model_catalog() -> Vec<CatalogEntry> {
    curated_catalog()
}

#[tauri::command]
fn recommend_models(slot: CatalogSlot, priority: PreferencePriority) -> Vec<Recommendation> {
    let hw = detect_hardware();
    recommend_for_slot(
        &hw,
        &curated_catalog(),
        slot,
        &UserPreferences {
            priority,
            max_disk_mb: None,
        },
    )
}

#[tauri::command]
fn check_capability(config: ModelSlotsConfig, feature: FeatureKind) -> GatingDecision {
    CapabilityGate::check(&config, feature)
}

#[tauri::command]
fn clean_dictation_pass_a(raw: String, custom_dictionary: HashMap<String, String>) -> String {
    pass_a_deterministic(&raw, &custom_dictionary)
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            get_hardware_profile,
            get_model_catalog,
            recommend_models,
            check_capability,
            clean_dictation_pass_a
        ])
        .run(tauri::generate_context!())
        .expect("error while running Super Forge Tauri application");
}

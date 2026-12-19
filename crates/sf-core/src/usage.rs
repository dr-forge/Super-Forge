//! Transparent usage, token, cost, and local-savings ledger with daily budget alerts.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use thiserror::Error;

pub const DEFAULT_DAILY_BUDGET_USD: f64 = 5.0;
pub const DEFAULT_BUDGET_WARN_PERCENT: u8 = 80;
pub const MAX_LEDGER_EVENTS: usize = 500;
const RECENT_EVENTS_LIMIT: usize = 25;

// Standard frontier cloud rate used to estimate savings when running local models.
const REFERENCE_CLOUD_INPUT_PER_M: f64 = 3.0;
const REFERENCE_CLOUD_OUTPUT_PER_M: f64 = 15.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum UsageSource {
    Chat,
    Compare,
    SubAgent,
    Routine,
    DeepResearch,
    AudioOverview,
}

impl UsageSource {
    pub fn as_str(&self) -> &'static str {
        match self {
            UsageSource::Chat => "chat",
            UsageSource::Compare => "compare",
            UsageSource::SubAgent => "sub_agent",
            UsageSource::Routine => "routine",
            UsageSource::DeepResearch => "deep_research",
            UsageSource::AudioOverview => "audio_overview",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BudgetStatus {
    #[default]
    Healthy,
    Warning,
    Exceeded,
}

#[derive(Debug, Error, PartialEq)]
pub enum UsageError {
    #[error("daily budget must be a finite non-negative number, got {0}")]
    InvalidDailyBudget(f64),
    #[error("warn_at_percent must be between 0 and 100, got {0}")]
    InvalidWarnPercent(u8),
    #[error("session_id must not be empty")]
    EmptySessionId,
    #[error("model_id must not be empty")]
    EmptyModelId,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct ModelPricing {
    pub input_per_million_usd: f64,
    pub output_per_million_usd: f64,
    pub is_local: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct UsageBudgetConfig {
    pub daily_budget_usd: f64,
    pub warn_at_percent: u8,
    /// Optional per-workflow daily spend caps (USD) so one heavy workflow
    /// cannot silently exhaust the shared workspace allowance.
    #[serde(default)]
    pub workflow_caps_usd: BTreeMap<UsageSource, f64>,
}

impl Default for UsageBudgetConfig {
    fn default() -> Self {
        Self {
            daily_budget_usd: DEFAULT_DAILY_BUDGET_USD,
            warn_at_percent: DEFAULT_BUDGET_WARN_PERCENT,
            workflow_caps_usd: BTreeMap::new(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RecordUsageInput {
    pub session_id: String,
    pub model_id: String,
    #[serde(default = "default_usage_source")]
    pub source: UsageSource,
    pub prompt_tokens: usize,
    pub completion_tokens: usize,
    #[serde(default)]
    pub latency_ms: u64,
    #[serde(default)]
    pub timestamp_ms: u64,
}

fn default_usage_source() -> UsageSource {
    UsageSource::Chat
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct UsageEvent {
    pub id: String,
    pub session_id: String,
    pub model_id: String,
    pub source: UsageSource,
    pub prompt_tokens: usize,
    pub completion_tokens: usize,
    pub latency_ms: u64,
    pub estimated_cost_usd: f64,
    pub cloud_savings_usd: f64,
    pub is_local: bool,
    pub timestamp_ms: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ModelUsageBreakdown {
    pub model_id: String,
    pub is_local: bool,
    pub requests: usize,
    pub prompt_tokens: usize,
    pub completion_tokens: usize,
    pub total_tokens: usize,
    pub cost_usd: f64,
    pub savings_usd: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SourceUsageBreakdown {
    pub source: UsageSource,
    pub requests: usize,
    pub total_tokens: usize,
    pub cost_usd: f64,
    /// Calls in this workflow served by on-device models ($0) and by cloud models.
    #[serde(default)]
    pub local_requests: usize,
    #[serde(default)]
    pub cloud_requests: usize,
    /// Local $0 savings versus reference cloud pricing for this workflow.
    #[serde(default)]
    pub savings_usd: f64,
    /// Share of the overall daily budget consumed by this workflow (0..=100+).
    #[serde(default)]
    pub budget_share_percent: f64,
    /// Optional per-workflow daily spend cap (USD).
    #[serde(default)]
    pub cap_usd: Option<f64>,
    /// Percentage of the per-workflow cap used, when a cap is configured.
    #[serde(default)]
    pub cap_used_percent: Option<f64>,
    /// Cap health for this workflow (Healthy when no cap is set).
    #[serde(default)]
    pub cap_status: BudgetStatus,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct UsageSummary {
    pub scope_session_id: Option<String>,
    pub total_events: usize,
    pub total_prompt_tokens: usize,
    pub total_completion_tokens: usize,
    pub total_tokens: usize,
    pub total_cost_usd: f64,
    pub local_events: usize,
    pub cloud_events: usize,
    pub estimated_cloud_savings_usd: f64,
    pub daily_budget_usd: f64,
    pub warn_at_percent: u8,
    pub budget_used_percent: f64,
    pub budget_status: BudgetStatus,
    #[serde(default)]
    pub workflow_caps_usd: BTreeMap<UsageSource, f64>,
    pub by_model: Vec<ModelUsageBreakdown>,
    pub by_source: Vec<SourceUsageBreakdown>,
    pub recent_events: Vec<UsageEvent>,
}

fn round_usd(v: f64) -> f64 {
    (v * 1_000_000.0).round() / 1_000_000.0
}

fn round_tenth(v: f64) -> f64 {
    (v * 10.0).round() / 10.0
}

/// Deterministic pricing table for local (zero-cost) and cloud models.
pub fn pricing_for_model(model_id: &str) -> ModelPricing {
    let lower = model_id.trim().to_ascii_lowercase();

    // Local models run on-device at $0 API cost.
    let is_local = lower.contains("local")
        || lower.contains("ollama")
        || lower.contains("gguf")
        || lower.contains("-q4")
        || lower.contains("-q5")
        || lower.contains("-q8")
        || lower.contains("qwen")
        || lower.contains("llama")
        || lower.contains("mistral")
        || lower.contains("phi-")
        || lower.contains("gemma")
        || lower.contains("deepseek-r1-distill")
        || lower.contains("super-forge")
        || lower.contains("mock");

    if is_local {
        return ModelPricing {
            input_per_million_usd: 0.0,
            output_per_million_usd: 0.0,
            is_local: true,
        };
    }

    if lower.contains("claude-opus") || lower.contains("opus") {
        ModelPricing {
            input_per_million_usd: 15.0,
            output_per_million_usd: 75.0,
            is_local: false,
        }
    } else if lower.contains("claude-haiku") || lower.contains("haiku") {
        ModelPricing {
            input_per_million_usd: 0.80,
            output_per_million_usd: 4.0,
            is_local: false,
        }
    } else if lower.contains("claude") || lower.contains("sonnet") || lower.contains("grok") {
        ModelPricing {
            input_per_million_usd: 3.0,
            output_per_million_usd: 15.0,
            is_local: false,
        }
    } else if lower.contains("mini") || lower.contains("flash") {
        ModelPricing {
            input_per_million_usd: 0.15,
            output_per_million_usd: 0.60,
            is_local: false,
        }
    } else if lower.contains("gemini") {
        ModelPricing {
            input_per_million_usd: 1.25,
            output_per_million_usd: 5.0,
            is_local: false,
        }
    } else if lower.contains("gpt") || lower.contains("codex") || lower.contains("o3") || lower.contains("o4") {
        ModelPricing {
            input_per_million_usd: 2.50,
            output_per_million_usd: 10.0,
            is_local: false,
        }
    } else {
        ModelPricing {
            input_per_million_usd: 2.0,
            output_per_million_usd: 8.0,
            is_local: false,
        }
    }
}

pub fn estimate_cost_usd(
    prompt_tokens: usize,
    completion_tokens: usize,
    input_per_million_usd: f64,
    output_per_million_usd: f64,
) -> f64 {
    let input_cost = (prompt_tokens as f64 / 1_000_000.0) * input_per_million_usd;
    let output_cost = (completion_tokens as f64 / 1_000_000.0) * output_per_million_usd;
    round_usd(input_cost + output_cost)
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct UsageLedger {
    events: Vec<UsageEvent>,
    budget: UsageBudgetConfig,
    next_seq: u64,
}

impl UsageLedger {
    pub fn new() -> Self {
        Self {
            events: Vec::new(),
            budget: UsageBudgetConfig::default(),
            next_seq: 1,
        }
    }

    pub fn budget(&self) -> &UsageBudgetConfig {
        &self.budget
    }

    pub fn set_budget(
        &mut self,
        daily_budget_usd: f64,
        warn_at_percent: u8,
    ) -> Result<UsageBudgetConfig, UsageError> {
        if !daily_budget_usd.is_finite() || daily_budget_usd < 0.0 {
            return Err(UsageError::InvalidDailyBudget(daily_budget_usd));
        }
        if warn_at_percent > 100 {
            return Err(UsageError::InvalidWarnPercent(warn_at_percent));
        }
        self.budget.daily_budget_usd = round_usd(daily_budget_usd);
        self.budget.warn_at_percent = warn_at_percent;
        Ok(self.budget.clone())
    }

    /// Sets or clears an optional per-workflow daily spend cap (USD).
    pub fn set_workflow_cap(
        &mut self,
        source: UsageSource,
        cap_usd: Option<f64>,
    ) -> Result<UsageBudgetConfig, UsageError> {
        match cap_usd {
            Some(cap) => {
                if !cap.is_finite() || cap < 0.0 {
                    return Err(UsageError::InvalidDailyBudget(cap));
                }
                self.budget.workflow_caps_usd.insert(source, round_usd(cap));
            }
            None => {
                self.budget.workflow_caps_usd.remove(&source);
            }
        }
        Ok(self.budget.clone())
    }

    pub fn record(&mut self, input: RecordUsageInput) -> Result<UsageEvent, UsageError> {
        let session_id = input.session_id.trim();
        if session_id.is_empty() {
            return Err(UsageError::EmptySessionId);
        }
        let model_id = input.model_id.trim();
        if model_id.is_empty() {
            return Err(UsageError::EmptyModelId);
        }

        let pricing = pricing_for_model(model_id);
        let estimated_cost_usd = estimate_cost_usd(
            input.prompt_tokens,
            input.completion_tokens,
            pricing.input_per_million_usd,
            pricing.output_per_million_usd,
        );
        let cloud_savings_usd = if pricing.is_local {
            estimate_cost_usd(
                input.prompt_tokens,
                input.completion_tokens,
                REFERENCE_CLOUD_INPUT_PER_M,
                REFERENCE_CLOUD_OUTPUT_PER_M,
            )
        } else {
            0.0
        };

        let id = format!("u-{}", self.next_seq);
        self.next_seq += 1;

        let event = UsageEvent {
            id,
            session_id: session_id.to_string(),
            model_id: model_id.to_string(),
            source: input.source,
            prompt_tokens: input.prompt_tokens,
            completion_tokens: input.completion_tokens,
            latency_ms: input.latency_ms,
            estimated_cost_usd,
            cloud_savings_usd,
            is_local: pricing.is_local,
            timestamp_ms: input.timestamp_ms,
        };

        self.events.push(event.clone());
        if self.events.len() > MAX_LEDGER_EVENTS {
            let overflow = self.events.len() - MAX_LEDGER_EVENTS;
            self.events.drain(0..overflow);
        }
        Ok(event)
    }

    pub fn clear(&mut self, session_id: Option<&str>) -> usize {
        match session_id.map(str::trim).filter(|s| !s.is_empty()) {
            Some(sid) => {
                let before = self.events.len();
                self.events.retain(|e| e.session_id != sid);
                before - self.events.len()
            }
            None => {
                let count = self.events.len();
                self.events.clear();
                count
            }
        }
    }

    pub fn summarize(&self, session_id: Option<&str>) -> UsageSummary {
        let scope = session_id
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToString::to_string);

        let filtered: Vec<&UsageEvent> = self
            .events
            .iter()
            .filter(|e| match &scope {
                Some(sid) => e.session_id == *sid,
                None => true,
            })
            .collect();

        let mut total_prompt_tokens = 0usize;
        let mut total_completion_tokens = 0usize;
        let mut total_cost_usd = 0.0f64;
        let mut local_events = 0usize;
        let mut cloud_events = 0usize;
        let mut estimated_cloud_savings_usd = 0.0f64;

        let mut model_map: BTreeMap<String, ModelUsageBreakdown> = BTreeMap::new();
        let mut source_map: BTreeMap<UsageSource, SourceUsageBreakdown> = BTreeMap::new();

        for e in &filtered {
            total_prompt_tokens += e.prompt_tokens;
            total_completion_tokens += e.completion_tokens;
            total_cost_usd += e.estimated_cost_usd;
            estimated_cloud_savings_usd += e.cloud_savings_usd;
            if e.is_local {
                local_events += 1;
            } else {
                cloud_events += 1;
            }

            let entry = model_map
                .entry(e.model_id.clone())
                .or_insert_with(|| ModelUsageBreakdown {
                    model_id: e.model_id.clone(),
                    is_local: e.is_local,
                    requests: 0,
                    prompt_tokens: 0,
                    completion_tokens: 0,
                    total_tokens: 0,
                    cost_usd: 0.0,
                    savings_usd: 0.0,
                });
            entry.requests += 1;
            entry.prompt_tokens += e.prompt_tokens;
            entry.completion_tokens += e.completion_tokens;
            entry.total_tokens += e.prompt_tokens + e.completion_tokens;
            entry.cost_usd = round_usd(entry.cost_usd + e.estimated_cost_usd);
            entry.savings_usd = round_usd(entry.savings_usd + e.cloud_savings_usd);

            let src_entry = source_map
                .entry(e.source)
                .or_insert_with(|| SourceUsageBreakdown {
                    source: e.source,
                    requests: 0,
                    total_tokens: 0,
                    cost_usd: 0.0,
                    local_requests: 0,
                    cloud_requests: 0,
                    savings_usd: 0.0,
                    budget_share_percent: 0.0,
                    cap_usd: None,
                    cap_used_percent: None,
                    cap_status: BudgetStatus::Healthy,
                });
            src_entry.requests += 1;
            src_entry.total_tokens += e.prompt_tokens + e.completion_tokens;
            src_entry.cost_usd = round_usd(src_entry.cost_usd + e.estimated_cost_usd);
            src_entry.savings_usd = round_usd(src_entry.savings_usd + e.cloud_savings_usd);
            if e.is_local {
                src_entry.local_requests += 1;
            } else {
                src_entry.cloud_requests += 1;
            }
        }

        let total_cost_usd = round_usd(total_cost_usd);
        let estimated_cloud_savings_usd = round_usd(estimated_cloud_savings_usd);

        let (budget_used_percent, budget_status) = if self.budget.daily_budget_usd <= 0.0 {
            if total_cost_usd > 0.0 {
                (100.0, BudgetStatus::Exceeded)
            } else {
                (0.0, BudgetStatus::Healthy)
            }
        } else {
            let pct = round_tenth((total_cost_usd / self.budget.daily_budget_usd) * 100.0);
            let status = if total_cost_usd >= self.budget.daily_budget_usd {
                BudgetStatus::Exceeded
            } else if self.budget.warn_at_percent > 0 && pct >= self.budget.warn_at_percent as f64 {
                BudgetStatus::Warning
            } else {
                BudgetStatus::Healthy
            };
            (pct, status)
        };

        let mut by_model: Vec<ModelUsageBreakdown> = model_map.into_values().collect();
        by_model.sort_by(|a, b| {
            b.total_tokens
                .cmp(&a.total_tokens)
                .then_with(|| a.model_id.cmp(&b.model_id))
        });

        let mut by_source: Vec<SourceUsageBreakdown> = source_map
            .into_values()
            .map(|mut item| {
                item.budget_share_percent = if self.budget.daily_budget_usd > 0.0 {
                    round_tenth((item.cost_usd / self.budget.daily_budget_usd) * 100.0)
                } else if item.cost_usd > 0.0 {
                    100.0
                } else {
                    0.0
                };
                if let Some(&cap) = self.budget.workflow_caps_usd.get(&item.source) {
                    item.cap_usd = Some(cap);
                    let (pct, status) = if cap <= 0.0 {
                        if item.cost_usd > 0.0 {
                            (100.0, BudgetStatus::Exceeded)
                        } else {
                            (0.0, BudgetStatus::Healthy)
                        }
                    } else {
                        let p = round_tenth((item.cost_usd / cap) * 100.0);
                        let st = if item.cost_usd >= cap {
                            BudgetStatus::Exceeded
                        } else if self.budget.warn_at_percent > 0
                            && p >= self.budget.warn_at_percent as f64
                        {
                            BudgetStatus::Warning
                        } else {
                            BudgetStatus::Healthy
                        };
                        (p, st)
                    };
                    item.cap_used_percent = Some(pct);
                    item.cap_status = status;
                }
                item
            })
            .collect();
        by_source.sort_by(|a, b| b.total_tokens.cmp(&a.total_tokens));

        let recent_events: Vec<UsageEvent> = filtered
            .iter()
            .rev()
            .take(RECENT_EVENTS_LIMIT)
            .map(|e| (*e).clone())
            .collect();

        UsageSummary {
            scope_session_id: scope,
            total_events: filtered.len(),
            total_prompt_tokens,
            total_completion_tokens,
            total_tokens: total_prompt_tokens + total_completion_tokens,
            total_cost_usd,
            local_events,
            cloud_events,
            estimated_cloud_savings_usd,
            daily_budget_usd: self.budget.daily_budget_usd,
            warn_at_percent: self.budget.warn_at_percent,
            budget_used_percent,
            budget_status,
            workflow_caps_usd: self.budget.workflow_caps_usd.clone(),
            by_model,
            by_source,
            recent_events,
        }
    }

    pub fn export_csv(&self, session_id: Option<&str>) -> String {
        let scope = session_id.map(str::trim).filter(|s| !s.is_empty());
        let mut out = String::from(
            "id,session_id,model_id,source,is_local,prompt_tokens,completion_tokens,latency_ms,estimated_cost_usd,cloud_savings_usd,timestamp_ms
",
        );
        for e in &self.events {
            if let Some(sid) = scope {
                if e.session_id != sid {
                    continue;
                }
            }
            out.push_str(&format!(
                "{},{},{},{},{},{},{},{},{:.6},{:.6},{}
",
                csv_escape(&e.id),
                csv_escape(&e.session_id),
                csv_escape(&e.model_id),
                e.source.as_str(),
                e.is_local,
                e.prompt_tokens,
                e.completion_tokens,
                e.latency_ms,
                e.estimated_cost_usd,
                e.cloud_savings_usd,
                e.timestamp_ms,
            ));
        }
        out
    }
}

fn csv_escape(value: &str) -> String {
    if value.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", value.replace('"', "\"\""))
    } else {
        value.to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn local_models_cost_zero_and_track_cloud_savings() {
        let mut ledger = UsageLedger::new();
        let ev = ledger
            .record(RecordUsageInput {
                session_id: "s1".into(),
                model_id: "qwen2.5-coder-7b-q4".into(),
                source: UsageSource::Chat,
                prompt_tokens: 1000,
                completion_tokens: 500,
                latency_ms: 320,
                timestamp_ms: 1_700_000_000_000,
            })
            .unwrap();
        assert!(ev.is_local);
        assert_eq!(ev.estimated_cost_usd, 0.0);
        assert!(ev.cloud_savings_usd > 0.0);

        let summary = ledger.summarize(Some("s1"));
        assert_eq!(summary.total_events, 1);
        assert_eq!(summary.local_events, 1);
        assert_eq!(summary.cloud_events, 0);
        assert_eq!(summary.total_tokens, 1500);
        assert_eq!(summary.total_cost_usd, 0.0);
        assert_eq!(summary.budget_status, BudgetStatus::Healthy);
    }

    #[test]
    fn cloud_usage_triggers_warning_and_exceeded_budget_states() {
        let mut ledger = UsageLedger::new();
        ledger.set_budget(0.10, 80).unwrap();

        // claude-sonnet: $3/M input, $15/M output -> 5000 output tokens = $0.075 (75%, Healthy)
        ledger
            .record(RecordUsageInput {
                session_id: "s1".into(),
                model_id: "claude-sonnet-4".into(),
                source: UsageSource::Chat,
                prompt_tokens: 0,
                completion_tokens: 5_000,
                latency_ms: 800,
                timestamp_ms: 1,
            })
            .unwrap();
        let s1 = ledger.summarize(None);
        assert_eq!(s1.budget_status, BudgetStatus::Healthy);

        // +1000 output tokens = +$0.015 -> $0.090 (90% >= 80%, Warning)
        ledger
            .record(RecordUsageInput {
                session_id: "s1".into(),
                model_id: "claude-sonnet-4".into(),
                source: UsageSource::Compare,
                prompt_tokens: 0,
                completion_tokens: 1_000,
                latency_ms: 400,
                timestamp_ms: 2,
            })
            .unwrap();
        let s2 = ledger.summarize(None);
        assert_eq!(s2.budget_status, BudgetStatus::Warning);

        // +1000 output tokens = +$0.015 -> $0.105 (>= $0.10, Exceeded)
        ledger
            .record(RecordUsageInput {
                session_id: "s2".into(),
                model_id: "claude-sonnet-4".into(),
                source: UsageSource::SubAgent,
                prompt_tokens: 0,
                completion_tokens: 1_000,
                latency_ms: 500,
                timestamp_ms: 3,
            })
            .unwrap();
        let s3 = ledger.summarize(None);
        assert_eq!(s3.budget_status, BudgetStatus::Exceeded);
        assert_eq!(s3.by_source.len(), 3);
    }

    #[test]
    fn budget_and_record_validation_reject_invalid_inputs() {
        let mut ledger = UsageLedger::new();
        assert!(matches!(
            ledger.set_budget(-1.0, 80),
            Err(UsageError::InvalidDailyBudget(_))
        ));
        assert!(matches!(
            ledger.set_budget(f64::NAN, 80),
            Err(UsageError::InvalidDailyBudget(_))
        ));
        assert!(matches!(
            ledger.set_budget(5.0, 101),
            Err(UsageError::InvalidWarnPercent(101))
        ));
        assert!(matches!(
            ledger.record(RecordUsageInput {
                session_id: "  ".into(),
                model_id: "gpt-5".into(),
                source: UsageSource::Chat,
                prompt_tokens: 10,
                completion_tokens: 10,
                latency_ms: 10,
                timestamp_ms: 1,
            }),
            Err(UsageError::EmptySessionId)
        ));
        assert!(matches!(
            ledger.record(RecordUsageInput {
                session_id: "s1".into(),
                model_id: "".into(),
                source: UsageSource::Chat,
                prompt_tokens: 10,
                completion_tokens: 10,
                latency_ms: 10,
                timestamp_ms: 1,
            }),
            Err(UsageError::EmptyModelId)
        ));
    }

    #[test]
    fn per_session_scoping_clear_and_csv_export_work() {
        let mut ledger = UsageLedger::new();
        ledger
            .record(RecordUsageInput {
                session_id: "s1".into(),
                model_id: "gpt-5".into(),
                source: UsageSource::Chat,
                prompt_tokens: 200,
                completion_tokens: 100,
                latency_ms: 210,
                timestamp_ms: 10,
            })
            .unwrap();
        ledger
            .record(RecordUsageInput {
                session_id: "s2".into(),
                model_id: "qwen2.5-coder-7b-q4".into(),
                source: UsageSource::Routine,
                prompt_tokens: 500,
                completion_tokens: 300,
                latency_ms: 150,
                timestamp_ms: 20,
            })
            .unwrap();

        assert_eq!(ledger.summarize(Some("s1")).total_events, 1);
        assert_eq!(ledger.summarize(Some("s2")).total_events, 1);
        assert_eq!(ledger.summarize(None).total_events, 2);

        let csv = ledger.export_csv(Some("s1"));
        assert!(csv.contains("gpt-5"));
        assert!(!csv.contains("qwen2.5"));

        let removed = ledger.clear(Some("s1"));
        assert_eq!(removed, 1);
        assert_eq!(ledger.summarize(None).total_events, 1);
    }

    #[test]
    fn per_workflow_caps_and_budget_share_isolate_workflow_spend() {
        let mut ledger = UsageLedger::new();
        ledger.set_budget(1.00, 80).unwrap();
        ledger
            .set_workflow_cap(UsageSource::SubAgent, Some(0.10))
            .unwrap();

        // claude-sonnet: $15/M output -> 6,000 output tokens = $0.09 (90% of $0.10 SubAgent cap -> Warning, 9% of $1.00 daily budget)
        ledger
            .record(RecordUsageInput {
                session_id: "s1".into(),
                model_id: "claude-sonnet-4".into(),
                source: UsageSource::SubAgent,
                prompt_tokens: 0,
                completion_tokens: 6_000,
                latency_ms: 400,
                timestamp_ms: 10,
            })
            .unwrap();

        let summary = ledger.summarize(None);
        assert_eq!(summary.budget_status, BudgetStatus::Healthy);
        let sub = summary
            .by_source
            .iter()
            .find(|s| s.source == UsageSource::SubAgent)
            .unwrap();
        assert_eq!(sub.budget_share_percent, 9.0);
        assert_eq!(sub.cap_usd, Some(0.10));
        assert_eq!(sub.cap_used_percent, Some(90.0));
        assert_eq!(sub.cap_status, BudgetStatus::Warning);

        // Clearing the cap resets status to Healthy
        ledger
            .set_workflow_cap(UsageSource::SubAgent, None)
            .unwrap();
        let cleared = ledger.summarize(None);
        let sub2 = cleared
            .by_source
            .iter()
            .find(|s| s.source == UsageSource::SubAgent)
            .unwrap();
        assert_eq!(sub2.cap_usd, None);
        assert_eq!(sub2.cap_status, BudgetStatus::Healthy);
    }
}

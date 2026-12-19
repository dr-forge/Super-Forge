use serde::{Deserialize, Serialize};

pub const PLAN_MODE_SYSTEM_DIRECTIVE: &str = "You are in Read-Only Plan Mode. Do NOT execute shell commands or mutate workspace files. Produce a structured Markdown implementation plan with a clear title, numbered steps, and a Risks & Scope section for user approval before execution.";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PlanStatus {
    Draft,
    Approved,
    Executed,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlanStep {
    pub id: String,
    pub title: String,
    pub completed: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExecutionPlan {
    pub title: String,
    pub summary: String,
    pub steps: Vec<PlanStep>,
    pub risks: Vec<String>,
    pub read_only: bool,
    pub status: PlanStatus,
}

fn strip_numbered_prefix(line: &str) -> Option<&str> {
    let bytes = line.as_bytes();
    let mut idx = 0;
    while idx < bytes.len() && bytes[idx].is_ascii_digit() {
        idx += 1;
    }
    if idx == 0 || idx >= bytes.len() {
        return None;
    }
    if bytes[idx] == b'.' || bytes[idx] == b')' {
        let rest = line[idx + 1..].trim();
        if !rest.is_empty() {
            return Some(rest);
        }
    }
    None
}

fn strip_checkbox(text: &str) -> (&str, bool) {
    if let Some(rest) = text.strip_prefix("[x] ").or_else(|| text.strip_prefix("[X] ")) {
        (rest.trim(), true)
    } else if let Some(rest) = text.strip_prefix("[ ] ") {
        (rest.trim(), false)
    } else {
        (text, false)
    }
}

/// Parses a structured Markdown implementation plan returned in Read-Only Plan Mode.
pub fn parse_plan_markdown(markdown: &str, fallback_title: &str) -> ExecutionPlan {
    let mut title = String::new();
    let mut summary_lines: Vec<String> = Vec::new();
    let mut steps: Vec<PlanStep> = Vec::new();
    let mut risks: Vec<String> = Vec::new();

    #[derive(Clone, Copy, PartialEq, Eq)]
    enum Section {
        Intro,
        Steps,
        Risks,
    }
    let mut section = Section::Intro;

    for raw in markdown.lines() {
        let line = raw.trim();
        if line.is_empty() {
            continue;
        }
        if let Some(heading) = line.strip_prefix("# ") {
            if title.is_empty() {
                title = heading.trim().to_string();
            }
            section = Section::Intro;
            continue;
        }
        if let Some(heading) = line.strip_prefix("## ") {
            let h = heading.trim();
            let lower = h.to_lowercase();
            if lower.contains("risk") || lower.contains("scope") || lower.contains("guardrail") {
                section = Section::Risks;
            } else if lower.contains("step") || lower.contains("phase") || lower.contains("checklist") {
                section = Section::Steps;
            } else {
                if title.is_empty() {
                    title = h.to_string();
                }
                section = Section::Intro;
            }
            continue;
        }
        if let Some(heading) = line.strip_prefix("### ") {
            let lower = heading.trim().to_lowercase();
            if lower.contains("risk") || lower.contains("scope") || lower.contains("guardrail") {
                section = Section::Risks;
            } else if lower.contains("step") || lower.contains("phase") || lower.contains("checklist") {
                section = Section::Steps;
            } else {
                section = Section::Intro;
            }
            continue;
        }

        if let Some(numbered) = strip_numbered_prefix(line) {
            if section == Section::Risks {
                risks.push(numbered.to_string());
            } else {
                let (clean, completed) = strip_checkbox(numbered);
                let id = format!("step-{}", steps.len() + 1);
                steps.push(PlanStep {
                    id,
                    title: clean.to_string(),
                    completed,
                });
            }
            continue;
        }

        if let Some(bullet) = line
            .strip_prefix("- ")
            .or_else(|| line.strip_prefix("* "))
        {
            let bullet = bullet.trim();
            if section == Section::Risks {
                if !bullet.is_empty() {
                    risks.push(bullet.to_string());
                }
            } else if section == Section::Steps {
                let (clean, completed) = strip_checkbox(bullet);
                if !clean.is_empty() {
                    let id = format!("step-{}", steps.len() + 1);
                    steps.push(PlanStep {
                        id,
                        title: clean.to_string(),
                        completed,
                    });
                }
            } else if !bullet.is_empty() {
                summary_lines.push(bullet.to_string());
            }
            continue;
        }

        if section == Section::Intro && summary_lines.len() < 2 {
            summary_lines.push(line.to_string());
        }
    }

    if title.is_empty() {
        title = if fallback_title.trim().is_empty() {
            "Implementation Plan".to_string()
        } else {
            fallback_title.trim().to_string()
        };
    }

    if steps.is_empty() {
        steps.push(PlanStep {
            id: "step-1".into(),
            title: "Audit target modules and define exact data shapes".into(),
            completed: false,
        });
        steps.push(PlanStep {
            id: "step-2".into(),
            title: "Implement smallest clean change with regression tests".into(),
            completed: false,
        });
    }

    if risks.is_empty() {
        risks.push(
            "Read-only planning pass: no files were modified and no shell commands were executed."
                .into(),
        );
    }

    let summary = if summary_lines.is_empty() {
        format!("Read-only plan with {} steps ready for review.", steps.len())
    } else {
        summary_lines.join(" ")
    };

    ExecutionPlan {
        title,
        summary,
        steps,
        risks,
        read_only: true,
        status: PlanStatus::Draft,
    }
}

/// Builds a concise execution prompt from an approved ExecutionPlan.
pub fn format_plan_execution_prompt(plan: &ExecutionPlan) -> String {
    let pending: Vec<&PlanStep> = plan.steps.iter().filter(|s| !s.completed).collect();
    let active_steps: Vec<&PlanStep> = if pending.is_empty() {
        plan.steps.iter().collect()
    } else {
        pending
    };

    let mut out = format!("Execute approved plan: {}\n\nSteps:\n", plan.title);
    for (idx, step) in active_steps.iter().enumerate() {
        out.push_str(&format!("{}. {}\n", idx + 1, step.title));
    }
    out.push_str("\nVerify all tests and build checks pass before finishing.");
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_structured_plan_markdown_with_steps_and_risks() {
        let md = r#"## Implementation Plan: Local Plan Mode
Read-only architectural plan for adding Plan Mode.

### Steps
1. Define ExecutionPlan types in sf-core
2. [x] Add read-only directive in sf-decision
3. Wire Plan Card UI with Approve & Execute action

### Risks & Scope
- No filesystem writes occur during Plan Mode
- Auto effort floors at High unless explicitly overridden
"#;
        let plan = parse_plan_markdown(md, "Fallback");
        assert_eq!(plan.title, "Implementation Plan: Local Plan Mode");
        assert!(plan.read_only);
        assert_eq!(plan.status, PlanStatus::Draft);
        assert_eq!(plan.steps.len(), 3);
        assert!(!plan.steps[0].completed);
        assert!(plan.steps[1].completed);
        assert_eq!(plan.steps[1].title, "Add read-only directive in sf-decision");
        assert_eq!(plan.risks.len(), 2);
    }

    #[test]
    fn numbered_risks_stay_in_risks_not_executable_steps() {
        let md = r#"# Database Migration Plan
Zero-downtime schema update.

## Steps
1. Add nullable column in migration 004
2. Backfill existing rows in batches

## Risks & Scope
1. Long-running locks if batch size exceeds 5000 rows
2) Rollback requires dropping the new index first

## Notes
- Coordinate with release checklist
"#;
        let plan = parse_plan_markdown(md, "Fallback");
        assert_eq!(plan.steps.len(), 2);
        assert_eq!(plan.steps[0].title, "Add nullable column in migration 004");
        assert_eq!(plan.steps[1].title, "Backfill existing rows in batches");
        assert_eq!(plan.risks.len(), 2);
        assert_eq!(
            plan.risks[0],
            "Long-running locks if batch size exceeds 5000 rows"
        );
        assert_eq!(
            plan.risks[1],
            "Rollback requires dropping the new index first"
        );
        // Notes after Risks & Scope must not leak into risks
        assert!(!plan.risks.iter().any(|r| r.contains("release checklist")));
    }

    #[test]
    fn format_plan_execution_prompt_skips_completed_steps() {
        let plan = ExecutionPlan {
            title: "Ship Search".into(),
            summary: "Add keyboard search".into(),
            steps: vec![
                PlanStep { id: "step-1".into(), title: "Done step".into(), completed: true },
                PlanStep { id: "step-2".into(), title: "Add ArrowUp/ArrowDown".into(), completed: false },
            ],
            risks: vec![],
            read_only: true,
            status: PlanStatus::Approved,
        };
        let prompt = format_plan_execution_prompt(&plan);
        assert!(prompt.contains("Execute approved plan: Ship Search"));
        assert!(!prompt.contains("Done step"));
        assert!(prompt.contains("1. Add ArrowUp/ArrowDown"));
    }
}

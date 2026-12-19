use serde::{Deserialize, Serialize};
use thiserror::Error;
use uuid::Uuid;

pub const RESERVED_SLASH_COMMANDS: &[&str] = &[
    "/help",
    "/clear",
    "/compact",
    "/settings",
    "/plan",
    "/persistent",
    "/scheduled",
    "/checkpoint",
    "/rewind",
    "/branch",
    "/skills",
    "/compare",
    "/run",
    "/queue",
    "/usage",
    "/find",
    "/export",
    "/memory",
    "/critique",
    "/hooks",
    "/rag",
    "/research",
    "/git",
    "/live",
    "/3d",
    "/audio",
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SkillScope {
    Personal,
    Project,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SkillDefinition {
    pub id: String,
    pub command: String,
    pub name: String,
    pub description: String,
    pub scope: SkillScope,
    pub template: String,
    pub tags: Vec<String>,
    pub built_in: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SkillExpansion {
    pub skill_id: String,
    pub command: String,
    pub skill_name: String,
    pub scope: SkillScope,
    pub expanded_prompt: String,
    pub arguments_used: String,
}

#[derive(Debug, Error, PartialEq, Eq)]
pub enum SkillError {
    #[error("skill command must contain letters, numbers, hyphens, or underscores")]
    InvalidCommand,
    #[error("command '{0}' is reserved by a built-in slash command")]
    ReservedCommand(String),
    #[error("a skill with command '{0}' already exists")]
    DuplicateCommand(String),
    #[error("skill name cannot be empty")]
    EmptyName,
    #[error("skill prompt template cannot be empty")]
    EmptyTemplate,
    #[error("skill '{0}' not found")]
    NotFound(String),
}

/// Normalizes a slash command to lowercase `/<slug>` and validates characters & reserved names.
pub fn normalize_skill_command(raw: &str) -> Result<String, SkillError> {
    let trimmed = raw.trim();
    let without_slash = trimmed.strip_prefix('/').unwrap_or(trimmed).trim();
    if without_slash.is_empty() {
        return Err(SkillError::InvalidCommand);
    }

    let normalized_slug: String = without_slash
        .chars()
        .map(|c| c.to_ascii_lowercase())
        .collect();

    let valid = normalized_slug
        .chars()
        .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_')
        && normalized_slug
            .chars()
            .next()
            .is_some_and(|c| c.is_ascii_lowercase());

    if !valid {
        return Err(SkillError::InvalidCommand);
    }

    let cmd = format!("/{normalized_slug}");
    if RESERVED_SLASH_COMMANDS.contains(&cmd.as_str()) {
        return Err(SkillError::ReservedCommand(cmd));
    }

    Ok(cmd)
}

/// Expands a skill's prompt template using `$ARGUMENTS` substitution.
/// If the template does not contain `$ARGUMENTS` and arguments are provided, appends them cleanly.
pub fn expand_skill_template(skill: &SkillDefinition, raw_args: &str) -> SkillExpansion {
    let args = raw_args.trim();
    let expanded_prompt = if skill.template.contains("$ARGUMENTS") {
        if args.is_empty() {
            skill
                .template
                .replace("$ARGUMENTS", "the current workspace context")
                .trim()
                .to_string()
        } else {
            skill.template.replace("$ARGUMENTS", args).trim().to_string()
        }
    } else if args.is_empty() {
        skill.template.trim().to_string()
    } else {
        format!("{}\n\nAdditional context: {}", skill.template.trim(), args)
    };

    SkillExpansion {
        skill_id: skill.id.clone(),
        command: skill.command.clone(),
        skill_name: skill.name.clone(),
        scope: skill.scope,
        expanded_prompt,
        arguments_used: args.to_string(),
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct SkillRegistry {
    skills: Vec<SkillDefinition>,
}

impl SkillRegistry {
    pub fn new() -> Self {
        Self { skills: Vec::new() }
    }

    pub fn default_seeded() -> Self {
        Self {
            skills: vec![
                SkillDefinition {
                    id: "skill-review".into(),
                    command: "/review".into(),
                    name: "Code Review".into(),
                    description: "Audit changed code for bugs, edge cases, and missing tests.".into(),
                    scope: SkillScope::Project,
                    template: "Perform a strict code review of $ARGUMENTS. Identify correctness bugs, edge cases, security risks, and missing regression tests. Provide concise, actionable fixes.".into(),
                    tags: vec!["review".into(), "quality".into()],
                    built_in: true,
                },
                SkillDefinition {
                    id: "skill-tests".into(),
                    command: "/tests".into(),
                    name: "Write Regression Tests".into(),
                    description: "Design targeted behavior-first unit and integration tests.".into(),
                    scope: SkillScope::Project,
                    template: "Write focused, behavior-driven regression tests for $ARGUMENTS. Cover the happy path, boundary conditions, and failure modes without testing private implementation details.".into(),
                    tags: vec!["testing".into(), "qa".into()],
                    built_in: true,
                },
                SkillDefinition {
                    id: "skill-explain".into(),
                    command: "/explain".into(),
                    name: "Architecture Walkthrough".into(),
                    description: "Explain data flow, invariants, and trade-offs concisely.".into(),
                    scope: SkillScope::Personal,
                    template: "Walk through the architecture and data flow of $ARGUMENTS. Highlight core data structures, invariants, and key trade-offs in a crisp structured summary.".into(),
                    tags: vec!["docs".into(), "architecture".into()],
                    built_in: true,
                },
                SkillDefinition {
                    id: "skill-commit".into(),
                    command: "/commit".into(),
                    name: "Commit Summary".into(),
                    description: "Draft a clean conventional commit message and verification notes.".into(),
                    scope: SkillScope::Personal,
                    template: "Draft a concise Conventional Commit message (subject <= 72 chars + crisp bulleted body) summarizing $ARGUMENTS, including root cause and verification notes.".into(),
                    tags: vec!["git".into(), "workflow".into()],
                    built_in: true,
                },
            ],
        }
    }

    pub fn list(&self) -> &[SkillDefinition] {
        &self.skills
    }

    pub fn find_by_command(&self, command: &str) -> Option<&SkillDefinition> {
        let needle = command.trim().to_ascii_lowercase();
        self.skills
            .iter()
            .find(|s| s.command.eq_ignore_ascii_case(&needle))
    }

    pub fn create_skill(
        &mut self,
        command: impl Into<String>,
        name: impl Into<String>,
        description: impl Into<String>,
        scope: SkillScope,
        template: impl Into<String>,
        tags: Vec<String>,
    ) -> Result<SkillDefinition, SkillError> {
        let normalized = normalize_skill_command(&command.into())?;
        if self.find_by_command(&normalized).is_some() {
            return Err(SkillError::DuplicateCommand(normalized));
        }

        let name = name.into().trim().to_string();
        if name.is_empty() {
            return Err(SkillError::EmptyName);
        }

        let template = template.into().trim().to_string();
        if template.is_empty() {
            return Err(SkillError::EmptyTemplate);
        }

        let desc = description.into().trim().to_string();
        let clean_tags: Vec<String> = tags
            .into_iter()
            .map(|t| t.trim().to_ascii_lowercase())
            .filter(|t| !t.is_empty())
            .collect();

        let skill = SkillDefinition {
            id: format!("skill-{}", Uuid::new_v4().simple()),
            command: normalized,
            name,
            description: if desc.is_empty() {
                "Custom reusable prompt skill.".into()
            } else {
                desc
            },
            scope,
            template,
            tags: clean_tags,
            built_in: false,
        };
        self.skills.push(skill.clone());
        Ok(skill)
    }

    pub fn delete_skill(&mut self, id: &str) -> Result<SkillDefinition, SkillError> {
        let idx = self
            .skills
            .iter()
            .position(|s| s.id == id)
            .ok_or_else(|| SkillError::NotFound(id.to_string()))?;
        Ok(self.skills.remove(idx))
    }

    /// Matches a slash-command input like `/review crates/sf-core` against registered skills
    /// and returns its expanded prompt.
    pub fn expand_input(&self, input: &str) -> Option<SkillExpansion> {
        let trimmed = input.trim();
        if !trimmed.starts_with('/') {
            return None;
        }
        let mut split = trimmed.splitn(2, char::is_whitespace);
        let cmd = split.next()?;
        let args = split.next().unwrap_or("").trim();
        let skill = self.find_by_command(cmd)?;
        Some(expand_skill_template(skill, args))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_valid_commands_and_rejects_reserved_or_invalid() {
        assert_eq!(normalize_skill_command("Review-PR").unwrap(), "/review-pr");
        assert_eq!(normalize_skill_command(" /sec_audit ").unwrap(), "/sec_audit");
        assert_eq!(
            normalize_skill_command("/plan"),
            Err(SkillError::ReservedCommand("/plan".into()))
        );
        assert_eq!(
            normalize_skill_command("/123bad"),
            Err(SkillError::InvalidCommand)
        );
        assert_eq!(
            normalize_skill_command("/bad cmd"),
            Err(SkillError::InvalidCommand)
        );
    }

    #[test]
    fn expands_arguments_placeholder_and_fallback_context() {
        let registry = SkillRegistry::default_seeded();
        let exp = registry
            .expand_input("/review crates/sf-dictation/src/cleanup.rs")
            .expect("should match /review");
        assert_eq!(exp.command, "/review");
        assert!(exp
            .expanded_prompt
            .contains("crates/sf-dictation/src/cleanup.rs"));
        assert!(!exp.expanded_prompt.contains("$ARGUMENTS"));

        // Empty args fall back gracefully
        let default_exp = registry.expand_input("/review").expect("should match");
        assert!(default_exp
            .expanded_prompt
            .contains("the current workspace context"));

        // Template without $ARGUMENTS appends context cleanly
        let custom = SkillDefinition {
            id: "s1".into(),
            command: "/triage".into(),
            name: "Triage".into(),
            description: "Triage bug".into(),
            scope: SkillScope::Project,
            template: "Categorize severity and reproduction steps.".into(),
            tags: vec![],
            built_in: false,
        };
        let appended = expand_skill_template(&custom, "crash on empty input");
        assert_eq!(
            appended.expanded_prompt,
            "Categorize severity and reproduction steps.\n\nAdditional context: crash on empty input"
        );
    }

    #[test]
    fn registry_crud_enforces_uniqueness_and_deletes() {
        let mut reg = SkillRegistry::default_seeded();
        let initial_len = reg.list().len();
        assert!(initial_len >= 4);

        let created = reg
            .create_skill(
                "security",
                "Security Audit",
                "Check auth & injection surfaces",
                SkillScope::Project,
                "Audit $ARGUMENTS for OWASP top 10 vulnerabilities.",
                vec!["Security".into(), "Audit".into()],
            )
            .expect("create skill");
        assert_eq!(created.command, "/security");
        assert_eq!(created.tags, vec!["security", "audit"]);
        assert_eq!(reg.list().len(), initial_len + 1);

        // Duplicate rejected
        let dup = reg.create_skill(
            "/security",
            "Dup",
            "",
            SkillScope::Personal,
            "Dup $ARGUMENTS",
            vec![],
        );
        assert_eq!(dup, Err(SkillError::DuplicateCommand("/security".into())));

        // Delete works
        let removed = reg.delete_skill(&created.id).expect("delete");
        assert_eq!(removed.id, created.id);
        assert_eq!(reg.list().len(), initial_len);
        assert!(reg.expand_input("/security foo").is_none());
    }
}

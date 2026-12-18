use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WorkspaceRules {
    pub filename: String,
    pub content: String,
}

impl Default for WorkspaceRules {
    fn default() -> Self {
        Self {
            filename: "SUPERFORGE.md".into(),
            content: "# Super Forge Project Rules

- Prefer clean, minimal domain types.
- Run workspace tests before merging.
".into(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct McpPlugin {
    pub id: String,
    pub name: String,
    pub description: String,
    pub transport: String,
    pub enabled: bool,
}

pub fn default_mcp_plugins() -> Vec<McpPlugin> {
    vec![
        McpPlugin {
            id: "filesystem".into(),
            name: "Local Filesystem".into(),
            description: "Scoped read/write access inside the active workspace directory.".into(),
            transport: "stdio".into(),
            enabled: true,
        },
        McpPlugin {
            id: "git-workflows".into(),
            name: "Git & PR Workflows".into(),
            description: "Branch inspection, inline diff review, commit history, and PR helpers.".into(),
            transport: "stdio".into(),
            enabled: true,
        },
        McpPlugin {
            id: "local-rag".into(),
            name: "Local Codebase RAG".into(),
            description: "Incremental symbol & semantic index over local repositories.".into(),
            transport: "stdio".into(),
            enabled: false,
        },
        McpPlugin {
            id: "sandboxed-terminal".into(),
            name: "Sandboxed Terminal".into(),
            description: "Command execution with Decision Model safety review in auto-mode.".into(),
            transport: "stdio".into(),
            enabled: true,
        },
        McpPlugin {
            id: "web-research".into(),
            name: "Web Search & Docs".into(),
            description: "Fetch documentation and run deep research queries.".into(),
            transport: "http".into(),
            enabled: false,
        },
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_rules_and_mcp_plugins_are_populated() {
        let rules = WorkspaceRules::default();
        assert_eq!(rules.filename, "SUPERFORGE.md");
        assert!(rules.content.contains("Super Forge"));

        let plugins = default_mcp_plugins();
        assert!(plugins.len() >= 5);
        assert!(plugins.iter().any(|p| p.id == "filesystem" && p.enabled));
        assert!(plugins.iter().any(|p| p.id == "local-rag" && !p.enabled));
    }
}

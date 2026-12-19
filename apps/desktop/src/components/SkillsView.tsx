import { FormEvent, useState } from "react";
import { SkillDefinition, SkillScope } from "../types/domain";

interface SkillsViewProps {
  skills: SkillDefinition[];
  errorMsg: string | null;
  onCreateSkill: (input: {
    command: string;
    name: string;
    description: string;
    scope: SkillScope;
    template: string;
    tags: string[];
  }) => Promise<boolean>;
  onDeleteSkill: (id: string) => Promise<void>;
  onUseSkill: (command: string) => void;
}

export function SkillsView({
  skills,
  errorMsg,
  onCreateSkill,
  onDeleteSkill,
  onUseSkill,
}: SkillsViewProps) {
  const [scopeFilter, setScopeFilter] = useState<"all" | SkillScope>("all");
  const [command, setCommand] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [scope, setScope] = useState<SkillScope>("project");
  const [template, setTemplate] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const visibleSkills =
    scopeFilter === "all" ? skills : skills.filter((s) => s.scope === scopeFilter);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!command.trim() || !name.trim() || !template.trim() || submitting) return;
    setSubmitting(true);
    try {
      const ok = await onCreateSkill({
        command: command.trim(),
        name: name.trim(),
        description: description.trim(),
        scope,
        template: template.trim(),
        tags: tagsText
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      });
      if (ok) {
        setCommand("");
        setName("");
        setDescription("");
        setTemplate("");
        setTagsText("");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="workspace-view" data-testid="skills-view">
      <header className="workspace-view-header">
        <div>
          <h2 className="workspace-view-title">Custom Skills &amp; Slash Commands</h2>
          <p className="workspace-view-sub">
            Reusable prompt templates with <code>$ARGUMENTS</code> substitution — invoke any skill directly from the composer by typing its <code>/command</code>.
          </p>
        </div>
        <div className="skills-scope-tabs" role="tablist" aria-label="Filter skills by scope">
          {(["all", "project", "personal"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={scopeFilter === tab}
              className={"ghost-btn " + (scopeFilter === tab ? "active-tab" : "")}
              onClick={() => setScopeFilter(tab)}
              data-testid={"skills-filter-" + tab}
            >
              {tab === "all" ? "All (" + skills.length + ")" : tab === "project" ? "Project" : "Personal"}
            </button>
          ))}
        </div>
      </header>

      <form className="skill-create-form" onSubmit={handleSubmit} data-testid="skill-create-form">
        <div className="skill-form-row">
          <label className="skill-field">
            <span>Slash command</span>
            <input
              type="text"
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              placeholder="/sec-audit"
              data-testid="skill-command-input"
              required
            />
          </label>
          <label className="skill-field">
            <span>Skill name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Security Audit"
              data-testid="skill-name-input"
              required
            />
          </label>
          <label className="skill-field">
            <span>Scope</span>
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as SkillScope)}
              data-testid="skill-scope-select"
            >
              <option value="project">Project</option>
              <option value="personal">Personal</option>
            </select>
          </label>
        </div>

        <div className="skill-form-row">
          <label className="skill-field skill-field-wide">
            <span>Short description</span>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Audit auth and input handling for injection risks"
              data-testid="skill-desc-input"
            />
          </label>
          <label className="skill-field">
            <span>Tags (comma-separated)</span>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="security, review"
              data-testid="skill-tags-input"
            />
          </label>
        </div>

        <label className="skill-field">
          <span>Prompt template (use $ARGUMENTS for inline arguments)</span>
          <textarea
            rows={3}
            value={template}
            onChange={(e) => setTemplate(e.target.value)}
            placeholder="Audit $ARGUMENTS for edge cases, injection risks, and missing tests."
            data-testid="skill-template-input"
            required
          />
        </label>

        {errorMsg && (
          <div className="skill-form-error" role="alert" data-testid="skill-form-error">
            {errorMsg}
          </div>
        )}

        <div className="skill-form-actions">
          <button
            type="submit"
            className="primary-btn"
            disabled={submitting || !command.trim() || !name.trim() || !template.trim()}
            data-testid="create-skill-btn"
          >
            {submitting ? "Saving…" : "+ Save Skill"}
          </button>
        </div>
      </form>

      <div className="skills-grid" data-testid="skills-list">
        {visibleSkills.map((skill) => (
          <article
            key={skill.id}
            className="skill-card"
            data-testid={"skill-card-" + skill.command.slice(1)}
          >
            <div className="skill-card-head">
              <div className="skill-card-title-row">
                <code className="skill-cmd-pill">{skill.command}</code>
                <strong>{skill.name}</strong>
              </div>
              <span className={"skill-scope-pill scope-" + skill.scope}>
                {skill.scope}
              </span>
            </div>
            <p className="skill-card-desc">{skill.description}</p>
            <pre className="skill-template-preview">{skill.template}</pre>
            <div className="skill-card-footer">
              <div className="skill-tags">
                {skill.tags.map((tag) => (
                  <span key={tag} className="skill-tag">
                    #{tag}
                  </span>
                ))}
              </div>
              <div className="skill-card-actions">
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => onUseSkill(skill.command)}
                  data-testid={"use-skill-" + skill.command.slice(1)}
                >
                  Use in Chat
                </button>
                <button
                  type="button"
                  className="ghost-btn danger-ghost"
                  onClick={() => onDeleteSkill(skill.id)}
                  data-testid={"delete-skill-" + skill.command.slice(1)}
                >
                  Delete
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

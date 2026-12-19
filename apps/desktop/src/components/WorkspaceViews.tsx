import { useState } from "react";
import { ArtifactItem, McpPluginItem, ProjectActivitySummary, ProjectItem } from "../types/domain";

interface ArtifactsGalleryProps {
  artifacts: ArtifactItem[];
  onOpenArtifact: (artifact: ArtifactItem) => void;
}

export function ArtifactsGalleryView({
  artifacts,
  onOpenArtifact,
}: ArtifactsGalleryProps) {
  return (
    <section className="workspace-view" data-testid="artifacts-view">
      <header className="workspace-view-header">
        <div>
          <h2 className="workspace-view-title">Artifacts</h2>
          <p className="workspace-view-sub">
            Interactive code snippets, architecture notes, and local routine reports ready to inspect side-by-side.
          </p>
        </div>
      </header>

      <div className="artifacts-gallery-grid">
        {artifacts.map((art) => (
          <button
            key={art.id}
            type="button"
            className={`artifact-card accent-${art.accent}`}
            onClick={() => onOpenArtifact(art)}
            data-testid={`gallery-artifact-${art.id}`}
          >
            <div className="artifact-card-preview">
              <pre>{art.code.slice(0, 220)}</pre>
            </div>
            <div className="artifact-card-footer">
              <span className="artifact-card-title">{art.title}</span>
              <span className="artifact-card-meta">
                {art.source} · {art.updatedAt}
              </span>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}

interface ProjectsViewProps {
  projects: ProjectItem[];
  activeProjectId: string;
  projectActivity?: Record<string, ProjectActivitySummary>;
  onSelectProject: (id: string) => void;
  onTogglePinProject: (id: string) => void;
  onStartChatInProject: (id: string) => void;
}

export function ProjectsView({
  projects,
  activeProjectId,
  projectActivity,
  onSelectProject,
  onTogglePinProject,
  onStartChatInProject,
}: ProjectsViewProps) {
  return (
    <section className="workspace-view" data-testid="projects-view">
      <header className="workspace-view-header">
        <div>
          <h2 className="workspace-view-title">Projects</h2>
          <p className="workspace-view-sub">
            Local repositories and workspace folders scoped with SUPERFORGE.md rules and checkpoints.
          </p>
        </div>
      </header>

      <div className="projects-grid">
        {projects.map((p) => {
          const isActive = p.id === activeProjectId;
          const act = projectActivity?.[p.id];
          const statusLabel =
            (act?.runningThreads ?? 0) > 0
              ? `${act?.runningThreads} running`
              : (act?.pendingPlans ?? 0) > 0
                ? `${act?.pendingPlans} draft plan`
                : `${act?.totalThreads ?? 0} thread${(act?.totalThreads ?? 0) === 1 ? "" : "s"}`;
          const statusKind =
            (act?.runningThreads ?? 0) > 0
              ? "running"
              : (act?.pendingPlans ?? 0) > 0
                ? "pending"
                : "idle";
          return (
            <article key={p.id} className={`project-card ${isActive ? "active" : ""}`}>
              <div className="project-card-top">
                <div className="project-card-title-row">
                  <h3>{p.name}</h3>
                  <span
                    className={`project-status-pill ${statusKind}`}
                    data-testid={`project-card-status-${p.id}`}
                  >
                    {statusLabel}
                  </span>
                </div>
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => onTogglePinProject(p.id)}
                  title={p.pinned ? "Unpin project" : "Pin project"}
                >
                  {p.pinned ? "★ Pinned" : "☆ Pin"}
                </button>
              </div>
              <div className="project-path">{p.path}</div>
              <p className="project-desc">{p.description}</p>
              <div className="project-card-actions">
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => onSelectProject(p.id)}
                >
                  {isActive ? "Active workspace" : "Set active"}
                </button>
                <button
                  type="button"
                  className="primary-btn"
                  onClick={() => onStartChatInProject(p.id)}
                >
                  New chat
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

interface PluginsViewProps {
  plugins: McpPluginItem[];
  onTogglePlugin: (id: string) => void;
}

type PluginFilter = "all" | "enabled" | "disabled" | "stdio" | "http";

function pluginCapabilityBadges(plugin: McpPluginItem): string[] {
  const desc = plugin.description.toLowerCase();
  const badges: string[] = [];
  if (plugin.transport.toLowerCase().includes("stdio")) {
    badges.push("Local stdio");
  } else {
    badges.push("Local HTTP");
  }
  if (desc.includes("file") || desc.includes("git") || desc.includes("workspace")) {
    badges.push("Workspace read/write");
  } else if (desc.includes("search") || desc.includes("fetch") || desc.includes("web")) {
    badges.push("Network read");
  } else {
    badges.push("Scoped tools");
  }
  return badges;
}

export function PluginsView({ plugins, onTogglePlugin }: PluginsViewProps) {
  const [filter, setFilter] = useState<PluginFilter>("all");
  const enabledCount = plugins.filter((p) => p.enabled).length;

  const visiblePlugins = plugins.filter((p) => {
    if (filter === "enabled") return p.enabled;
    if (filter === "disabled") return !p.enabled;
    if (filter === "stdio") return p.transport.toLowerCase().includes("stdio");
    if (filter === "http") return p.transport.toLowerCase().includes("http");
    return true;
  });

  const filterOptions: { id: PluginFilter; label: string }[] = [
    { id: "all", label: `All (${plugins.length})` },
    { id: "enabled", label: `Enabled (${enabledCount})` },
    { id: "disabled", label: `Disabled (${plugins.length - enabledCount})` },
    { id: "stdio", label: "stdio" },
    { id: "http", label: "http" },
  ];

  return (
    <section className="workspace-view" data-testid="plugins-view">
      <header className="workspace-view-header">
        <div>
          <h2 className="workspace-view-title">MCP Plugins</h2>
          <p className="workspace-view-sub">
            One-click local Model Context Protocol servers with persisted state, transport filters, and capability badges.
          </p>
        </div>
        <span className="pill-tag" data-testid="plugins-enabled-count">
          {enabledCount} / {plugins.length} enabled
        </span>
      </header>

      <div className="plugins-filter-bar" role="tablist" aria-label="Filter MCP plugins">
        {filterOptions.map((opt) => (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={filter === opt.id}
            className={`plugins-filter-pill ${filter === opt.id ? "active" : ""}`}
            data-testid={`plugins-filter-${opt.id}`}
            onClick={() => setFilter(opt.id)}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <div className="plugins-list">
        {visiblePlugins.length === 0 ? (
          <div className="empty-workspace-note" data-testid="plugins-empty-filter">
            No MCP plugins match the selected filter.
          </div>
        ) : (
          visiblePlugins.map((p) => (
            <div key={p.id} className="plugin-row" data-testid={`plugin-row-${p.id}`}>
              <div>
                <div className="plugin-name">
                  {p.name} <span className="pill-tag subtle">{p.transport}</span>
                  <span
                    className={`plugin-status-badge ${p.enabled ? "connected" : "disabled"}`}
                    data-testid={`plugin-status-${p.id}`}
                  >
                    {p.enabled ? "Connected" : "Disabled"}
                  </span>
                </div>
                <div className="plugin-desc">{p.description}</div>
                <div className="plugin-badges-row">
                  {pluginCapabilityBadges(p).map((badge) => (
                    <span key={badge} className="pill-tag subtle">
                      {badge}
                    </span>
                  ))}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={p.enabled}
                aria-label={`Toggle ${p.name}`}
                className={`toggle-switch ${p.enabled ? "on" : ""}`}
                data-testid={`plugin-toggle-${p.id}`}
                onClick={() => onTogglePlugin(p.id)}
              />
            </div>
          ))
        )}
      </div>
    </section>
  );
}

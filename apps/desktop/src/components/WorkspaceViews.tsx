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

export function PluginsView({ plugins, onTogglePlugin }: PluginsViewProps) {
  return (
    <section className="workspace-view" data-testid="plugins-view">
      <header className="workspace-view-header">
        <div>
          <h2 className="workspace-view-title">MCP Plugins</h2>
          <p className="workspace-view-sub">
            One-click local Model Context Protocol servers connected directly to your workspace.
          </p>
        </div>
      </header>

      <div className="plugins-list">
        {plugins.map((p) => (
          <div key={p.id} className="plugin-row">
            <div>
              <div className="plugin-name">
                {p.name} <span className="pill-tag subtle">{p.transport}</span>
              </div>
              <div className="plugin-desc">{p.description}</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={p.enabled}
              className={`toggle-switch ${p.enabled ? "on" : ""}`}
              onClick={() => onTogglePlugin(p.id)}
            />
          </div>
        ))}
      </div>
    </section>
  );
}

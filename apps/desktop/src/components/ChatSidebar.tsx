import { useState } from "react";
import { ActiveView, ChatSessionItem, ProjectActivitySummary, ProjectItem, WorkspaceMode } from "../types/domain";

interface ChatSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  workspaceMode: WorkspaceMode;
  onChangeWorkspaceMode: (mode: WorkspaceMode) => void;
  activeView: ActiveView;
  onSelectView: (view: ActiveView) => void;
  sessions: ChatSessionItem[];
  projects: ProjectItem[];
  activeSessionId: string;
  activeProjectId: string;
  streamingSessionId?: string | null;
  projectActivity?: Record<string, ProjectActivitySummary>;
  routineCount: number;
  artifactCount: number;
  skillCount?: number;
  onNewChat: () => void;
  onSelectSession: (id: string) => void;
  onTogglePinSession: (id: string) => void;
  onDeleteSession: (id: string) => void;
  onSelectProject: (id: string) => void;
  onOpenSearch: () => void;
  onOpenSettings: () => void;
  onOpenGitWorkbench?: () => void;
}

function GearIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

function getSessionTypeMeta(session: ChatSessionItem): {
  kind: "plan" | "branch" | "artifact" | "chat";
  label: string;
} {
  if (session.messages.some((m) => m.planMode || Boolean(m.plan))) {
    return { kind: "plan", label: "Plan session" };
  }
  if (session.branchName !== "main") {
    return { kind: "branch", label: `Branched (${session.branchName})` };
  }
  if (session.messages.some((m) => Boolean(m.artifactCode))) {
    return { kind: "artifact", label: "Contains artifact" };
  }
  return { kind: "chat", label: "Chat session" };
}

export function ChatSidebar({
  collapsed,
  onToggleCollapse,
  workspaceMode,
  onChangeWorkspaceMode,
  activeView,
  onSelectView,
  sessions,
  projects,
  activeSessionId,
  activeProjectId,
  streamingSessionId,
  projectActivity,
  routineCount,
  artifactCount,
  skillCount = 0,
  onNewChat,
  onSelectSession,
  onTogglePinSession,
  onDeleteSession,
  onSelectProject,
  onOpenSearch,
  onOpenSettings,
  onOpenGitWorkbench,
}: ChatSidebarProps) {
  const [pinnedOpen, setPinnedOpen] = useState(true);
  const [recentsOpen, setRecentsOpen] = useState(true);
  const [filterQuery, setFilterQuery] = useState("");

  const normalizedFilter = filterQuery.trim().toLowerCase();

  const matchesProject = (p: ProjectItem) => {
    if (!normalizedFilter) return true;
    return (
      p.name.toLowerCase().includes(normalizedFilter) ||
      p.path.toLowerCase().includes(normalizedFilter) ||
      p.description.toLowerCase().includes(normalizedFilter)
    );
  };

  const matchesSession = (s: ChatSessionItem) => {
    if (!normalizedFilter) return true;
    return (
      s.title.toLowerCase().includes(normalizedFilter) ||
      s.branchName.toLowerCase().includes(normalizedFilter) ||
      s.messages.some((m) => m.content.toLowerCase().includes(normalizedFilter))
    );
  };

  const pinnedProjects = projects.filter((p) => p.pinned && matchesProject(p));
  const pinnedSessions = sessions.filter((s) => s.pinned && matchesSession(s));
  const recentSessions = sessions.filter((s) => !s.pinned && matchesSession(s));
  const totalFilteredMatches =
    pinnedProjects.length + pinnedSessions.length + recentSessions.length;

  if (collapsed) {
    return (
      <div className="sidebar-collapsed-controls">
        <button
          type="button"
          className="corner-icon-btn"
          onClick={onToggleCollapse}
          aria-label="Expand sidebar"
          title="Expand sidebar"
          data-testid="expand-sidebar-btn"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <line x1="9" y1="4" x2="9" y2="20" />
          </svg>
        </button>
        <button
          type="button"
          className="corner-icon-btn corner-gear-floating"
          onClick={onOpenSettings}
          aria-label="Settings"
          title="Settings"
          data-testid="settings-btn"
        >
          <GearIcon />
        </button>
      </div>
    );
  }

  return (
    <aside className="chat-sidebar" data-testid="chat-sidebar">
      {/* Top Row: Collapse left, Chat/Code segmented toggle right */}
      <div className="sidebar-top-row">
        <button
          type="button"
          className="sidebar-icon-btn"
          onClick={onToggleCollapse}
          aria-label="Collapse sidebar"
          title="Collapse sidebar"
          data-testid="collapse-sidebar-btn"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <line x1="9" y1="4" x2="9" y2="20" />
          </svg>
        </button>

        <div className="mode-pill" role="group" aria-label="Workspace mode" data-testid="mode-toggle">
          <button
            type="button"
            className={`mode-pill-btn ${workspaceMode === "chat" ? "active" : ""}`}
            onClick={() => onChangeWorkspaceMode("chat")}
            aria-label="Chat mode"
            title="Chat mode"
            data-testid="mode-chat-btn"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
            </svg>
          </button>
          <button
            type="button"
            className={`mode-pill-btn ${workspaceMode === "code" ? "active" : ""}`}
            onClick={() => onChangeWorkspaceMode("code")}
            aria-label="Code mode"
            title="Code mode"
            data-testid="mode-code-btn"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="16 18 22 12 16 6" />
              <polyline points="8 6 2 12 8 18" />
            </svg>
          </button>
        </div>
      </div>

      {/* Primary + New button */}
      <div className="sidebar-new-wrap">
        <button
          type="button"
          className="new-chat-btn"
          onClick={onNewChat}
          data-testid="new-chat-btn"
        >
          <span className="plus-glyph">+</span>
          <span>New</span>
        </button>
      </div>

      {/* Primary Navigation */}
      <nav className="sidebar-nav" aria-label="Workspace sections">
        <button
          type="button"
          className="sidebar-nav-item"
          onClick={onOpenSearch}
          data-testid="nav-search"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
            <circle cx="11" cy="11" r="7" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <span>Search</span>
        </button>

        <button
          type="button"
          className={`sidebar-nav-item ${activeView === "projects" ? "active" : ""}`}
          onClick={() => onSelectView("projects")}
          data-testid="nav-projects"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
          </svg>
          <span>Projects</span>
        </button>

        <button
          type="button"
          className={`sidebar-nav-item ${activeView === "artifacts" ? "active" : ""}`}
          onClick={() => onSelectView("artifacts")}
          data-testid="nav-artifacts"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
            <rect x="3" y="3" width="7" height="7" rx="1" />
            <rect x="14" y="3" width="7" height="7" rx="1" />
            <rect x="14" y="14" width="7" height="7" rx="1" />
            <rect x="3" y="14" width="7" height="7" rx="1" />
          </svg>
          <span>Artifacts</span>
          {artifactCount > 0 && <span className="nav-count">{artifactCount}</span>}
        </button>

        <button
          type="button"
          className={`sidebar-nav-item ${activeView === "scheduled" ? "active" : ""}`}
          onClick={() => onSelectView("scheduled")}
          data-testid="nav-scheduled"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
            <circle cx="12" cy="12" r="9" />
            <polyline points="12 7 12 12 15 14" />
          </svg>
          <span>Scheduled</span>
          {routineCount > 0 && <span className="nav-count">{routineCount}</span>}
        </button>

        <button
          type="button"
          className={`sidebar-nav-item ${activeView === "skills" ? "active" : ""}`}
          onClick={() => onSelectView("skills")}
          data-testid="nav-skills"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
            <polyline points="4 17 10 11 4 5" />
            <line x1="12" y1="19" x2="20" y2="19" />
          </svg>
          <span>Skills</span>
          {skillCount > 0 && <span className="nav-count">{skillCount}</span>}
        </button>

        <button
          type="button"
          className={`sidebar-nav-item ${activeView === "plugins" ? "active" : ""}`}
          onClick={() => onSelectView("plugins")}
          data-testid="nav-plugins"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
            <path d="M12 2v6M8 4v4M16 4v4M6 8h12v4a6 6 0 0 1-12 0V8zM12 18v4" />
          </svg>
          <span>Plugins</span>
        </button>

        {onOpenGitWorkbench && (
          <button
            type="button"
            className="sidebar-nav-item"
            onClick={onOpenGitWorkbench}
            data-testid="nav-git"
            title="Git & PR Workflow Workbench (/git)"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
              <circle cx="6" cy="6" r="2.5" />
              <circle cx="6" cy="18" r="2.5" />
              <circle cx="18" cy="8" r="2.5" />
              <path d="M6 8.5v7M18 10.5c0 4-6 2.5-6 6" />
            </svg>
            <span>Git &amp; PR</span>
          </button>
        )}
      </nav>

      {/* Inline zero-extra-click quick filter above Pinned/Recents */}
      <div className="sidebar-filter-wrap">
        <input
          type="text"
          className="sidebar-filter-input"
          value={filterQuery}
          onChange={(e) => setFilterQuery(e.target.value)}
          placeholder="Filter chats..."
          aria-label="Filter sidebar sessions"
          data-testid="sidebar-filter-input"
        />
        {filterQuery.length > 0 && (
          <button
            type="button"
            className="sidebar-filter-clear"
            onClick={() => setFilterQuery("")}
            aria-label="Clear sidebar filter"
            title="Clear filter"
            data-testid="sidebar-filter-clear"
          >
            ×
          </button>
        )}
      </div>

      {/* Scrollable Pinned + Recents */}
      <div className="sidebar-scroll">
        {normalizedFilter && totalFilteredMatches === 0 ? (
          <div className="sidebar-filter-empty" data-testid="sidebar-filter-empty">
            No matching chats for &ldquo;{filterQuery.trim()}&rdquo;
          </div>
        ) : (
          <>
            <div className="sidebar-group">
              <button
                type="button"
                className="sidebar-group-toggle"
                onClick={() => setPinnedOpen((v) => !v)}
                data-testid="pinned-section-toggle"
              >
                <span>Pinned</span>
                <span className="chevron">{pinnedOpen ? "⌄" : "›"}</span>
              </button>
              {pinnedOpen && (
                <div className="sidebar-group-list" data-testid="pinned-list">
                  {pinnedProjects.map((p) => {
                    const act = projectActivity?.[p.id];
                    const hasRunning = (act?.runningThreads ?? 0) > 0;
                    const hasDraftPlans = (act?.pendingPlans ?? 0) > 0;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        className={`sidebar-list-item ${activeProjectId === p.id && activeView === "projects" ? "active" : ""}`}
                        onClick={() => onSelectProject(p.id)}
                        data-testid={`sidebar-project-${p.id}`}
                      >
                        <span
                          className={`sidebar-type-dot ${hasRunning ? "dot-running" : "dot-project"}`}
                          aria-hidden="true"
                          title={hasRunning ? `${act?.runningThreads} running thread(s)` : "Pinned project"}
                          data-testid="project-type-dot"
                        />
                        <span className="item-title">{p.name}</span>
                        {hasRunning ? (
                          <span
                            className="sidebar-activity-pill running"
                            title={`${act?.runningThreads} active thread(s) running`}
                            data-testid={`project-activity-badge-${p.id}`}
                          >
                            {act?.runningThreads} live
                          </span>
                        ) : hasDraftPlans ? (
                          <span
                            className="sidebar-activity-pill pending"
                            title={`${act?.pendingPlans} plan(s) awaiting approval`}
                            data-testid={`project-activity-badge-${p.id}`}
                          >
                            {act?.pendingPlans} plan
                          </span>
                        ) : (
                          <span className="sidebar-type-badge" aria-hidden="true">DIR</span>
                        )}
                      </button>
                    );
                  })}
                  {pinnedSessions.map((s) => {
                    const typeMeta = getSessionTypeMeta(s);
                    return (
                      <div
                        key={s.id}
                        className={`chat-list-item ${activeView === "chat" && s.id === activeSessionId ? "active" : ""}`}
                        data-testid={`chat-item-${s.id}`}
                      >
                        <span
                          className={`sidebar-type-dot ${streamingSessionId === s.id ? "dot-running" : `dot-${typeMeta.kind}`}`}
                          aria-hidden="true"
                          title={streamingSessionId === s.id ? "Streaming response" : typeMeta.label}
                          data-testid={streamingSessionId === s.id ? `session-live-dot-${s.id}` : "session-type-dot"}
                        />
                        <button
                          type="button"
                          className="chat-list-select"
                          onClick={() => onSelectSession(s.id)}
                        >
                          <span className="chat-list-title">{s.title}</span>
                        </button>
                        <span
                          className={`chat-mode-badge mode-${s.mode ?? "chat"}`}
                          data-testid={`chat-mode-badge-${s.id}`}
                          title={s.mode === "code" ? "Code · Local Workspace session" : "Regular Chat session"}
                        >
                          {s.mode === "code" ? "Code" : "Chat"}
                        </span>
                        <span
                          className="chat-meta-pill"
                          data-testid={`chat-msg-count-${s.id}`}
                          title={`${s.messages.length} messages`}
                        >
                          {s.messages.length}
                        </span>
                        <button
                          type="button"
                          className="chat-list-action"
                          onClick={() => onTogglePinSession(s.id)}
                          title="Unpin"
                          aria-label={`Unpin ${s.title}`}
                        >
                          ★
                        </button>
                      </div>
                    );
                  })}
                  {pinnedProjects.length === 0 && pinnedSessions.length === 0 && !normalizedFilter && (
                    <div className="sidebar-empty-hint">Pin a chat or project</div>
                  )}
                </div>
              )}
            </div>

            <div className="sidebar-group">
              <button
                type="button"
                className="sidebar-group-toggle"
                onClick={() => setRecentsOpen((v) => !v)}
                data-testid="recents-section-toggle"
              >
                <span>Recents</span>
                <span className="chevron">{recentsOpen ? "⌄" : "›"}</span>
              </button>
              {recentsOpen && (
                <div className="sidebar-group-list" data-testid="chat-list">
                  {recentSessions.map((s) => {
                    const typeMeta = getSessionTypeMeta(s);
                    return (
                      <div
                        key={s.id}
                        className={`chat-list-item ${activeView === "chat" && s.id === activeSessionId ? "active" : ""}`}
                        data-testid={`chat-item-${s.id}`}
                      >
                        <span
                          className={`sidebar-type-dot ${streamingSessionId === s.id ? "dot-running" : `dot-${typeMeta.kind}`}`}
                          aria-hidden="true"
                          title={streamingSessionId === s.id ? "Streaming response" : typeMeta.label}
                          data-testid={streamingSessionId === s.id ? `session-live-dot-${s.id}` : "session-type-dot"}
                        />
                        <button
                          type="button"
                          className="chat-list-select"
                          onClick={() => onSelectSession(s.id)}
                        >
                          <span className="chat-list-title">{s.title}</span>
                          {s.branchName !== "main" && (
                            <span className="chat-branch-pill">{s.branchName}</span>
                          )}
                        </button>
                        <span
                          className={`chat-mode-badge mode-${s.mode ?? "chat"}`}
                          data-testid={`chat-mode-badge-${s.id}`}
                          title={s.mode === "code" ? "Code · Local Workspace session" : "Regular Chat session"}
                        >
                          {s.mode === "code" ? "Code" : "Chat"}
                        </span>
                        <span
                          className="chat-meta-pill"
                          data-testid={`chat-msg-count-${s.id}`}
                          title={`${s.messages.length} messages`}
                        >
                          {s.messages.length}
                        </span>
                        <button
                          type="button"
                          className="chat-list-action"
                          onClick={() => onTogglePinSession(s.id)}
                          title="Pin chat"
                          aria-label={`Pin ${s.title}`}
                        >
                          ☆
                        </button>
                        {sessions.length > 1 && (
                          <button
                            type="button"
                            className="chat-list-action"
                            onClick={() => onDeleteSession(s.id)}
                            aria-label={`Delete ${s.title}`}
                            title="Delete chat"
                          >
                            ×
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Bottom-left corner: Gear-only Settings icon */}
      <div className="sidebar-footer">
        <button
          type="button"
          className="settings-gear-btn"
          onClick={onOpenSettings}
          aria-label="Settings"
          title="Settings"
          data-testid="settings-btn"
        >
          <GearIcon />
        </button>
        <span className="sidebar-brand-mark">SUPER FORGE</span>
      </div>
    </aside>
  );
}

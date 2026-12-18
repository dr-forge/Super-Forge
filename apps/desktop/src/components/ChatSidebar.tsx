import React from "react";
import { ChatSessionItem } from "../types/domain";

interface ChatSidebarProps {
  sessions: ChatSessionItem[];
  activeSessionId: string;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSelectSession: (id: string) => void;
  onNewChat: () => void;
  onDeleteSession: (id: string) => void;
  onOpenSettings: () => void;
}

export const ChatSidebar: React.FC<ChatSidebarProps> = ({
  sessions,
  activeSessionId,
  collapsed,
  onToggleCollapse,
  onSelectSession,
  onNewChat,
  onDeleteSession,
  onOpenSettings,
}) => {
  if (collapsed) {
    return (
      <div className="sidebar-collapsed-controls" data-testid="sidebar-collapsed">
        <button
          type="button"
          className="icon-rail-btn"
          onClick={onToggleCollapse}
          aria-label="Expand sidebar"
          title="Expand sidebar"
          data-testid="expand-sidebar-btn"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
            <rect x="2" y="2.5" width="12" height="11" rx="2" />
            <line x1="6" y1="2.5" x2="6" y2="13.5" />
          </svg>
        </button>

        <button
          type="button"
          className="icon-rail-btn corner-settings-collapsed"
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
    <aside className="chat-sidebar" data-testid="chat-sidebar" aria-label="Chats">
      <div className="sidebar-top">
        <div className="sidebar-brand">
          <span className="brand-emblem" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none">
              <rect x="2.5" y="2.5" width="15" height="15" rx="4" stroke="currentColor" strokeWidth="1.6" />
              <path d="M6.5 11.5L10 6.5L13.5 11.5H10.8L10 13.5L9.2 11.5H6.5Z" fill="currentColor" />
            </svg>
          </span>
          <span className="brand-name">Super Forge</span>
        </div>

        <button
          type="button"
          className="icon-btn"
          onClick={onToggleCollapse}
          aria-label="Collapse sidebar"
          title="Collapse sidebar"
          data-testid="collapse-sidebar-btn"
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
            <rect x="2" y="2.5" width="12" height="11" rx="2" />
            <line x1="6" y1="2.5" x2="6" y2="13.5" />
          </svg>
        </button>
      </div>

      <div className="sidebar-new-chat-wrap">
        <button
          type="button"
          className="new-chat-btn"
          onClick={onNewChat}
          data-testid="new-chat-btn"
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7">
            <line x1="8" y1="3" x2="8" y2="13" />
            <line x1="3" y1="8" x2="13" y2="8" />
          </svg>
          <span>New chat</span>
        </button>
      </div>

      <div className="sidebar-section-label">Chats</div>

      <nav className="chat-list" data-testid="chat-list">
        {sessions.map((session) => {
          const isActive = session.id === activeSessionId;
          return (
            <div
              key={session.id}
              className={`chat-row ${isActive ? "active" : ""}`}
              data-testid={`chat-row-${session.id}`}
            >
              <button
                type="button"
                className="chat-row-btn"
                onClick={() => onSelectSession(session.id)}
              >
                <span className="chat-row-title">{session.title}</span>
                <span className="chat-row-meta">
                  {session.branchName !== "main" && (
                    <span className="chat-branch-pill">{session.branchName}</span>
                  )}
                  <span className="chat-row-time">{session.updatedAt}</span>
                </span>
              </button>

              {sessions.length > 1 && (
                <button
                  type="button"
                  className="chat-delete-btn"
                  aria-label={`Delete ${session.title}`}
                  title="Delete chat"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteSession(session.id);
                  }}
                >
                  ×
                </button>
              )}
            </div>
          );
        })}
      </nav>

      <div className="sidebar-footer">
        <button
          type="button"
          className="settings-corner-btn"
          onClick={onOpenSettings}
          data-testid="settings-btn"
        >
          <GearIcon />
          <span>Settings</span>
        </button>
      </div>
    </aside>
  );
};

const GearIcon: React.FC = () => (
  <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.45">
    <circle cx="8" cy="8" r="2.3" />
    <path d="M8 1.8V3.2M8 12.8V14.2M1.8 8H3.2M12.8 8H14.2M3.6 3.6L4.6 4.6M11.4 11.4L12.4 12.4M12.4 3.6L11.4 4.6M4.6 11.4L3.6 12.4" />
  </svg>
);

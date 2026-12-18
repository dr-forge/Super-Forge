import { McpPluginItem } from "../types/domain";

interface McpPluginsDrawerProps {
  open: boolean;
  plugins: McpPluginItem[];
  onTogglePlugin: (id: string) => void;
  onClose: () => void;
}

export function McpPluginsDrawer({
  open,
  plugins,
  onTogglePlugin,
  onClose,
}: McpPluginsDrawerProps) {
  if (!open) return null;

  const activeCount = plugins.filter((p) => p.enabled).length;

  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      data-testid="mcp-plugins-drawer"
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <strong>One-Click MCP Plugins</strong>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              {activeCount} of {plugins.length} local plugins active
            </div>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            data-testid="close-mcp-drawer"
          >
            Close
          </button>
        </div>

        <div className="modal-body">
          {plugins.map((plugin) => (
            <div
              key={plugin.id}
              className="rec-card"
              data-testid={`mcp-plugin-${plugin.id}`}
            >
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span className={`slot-dot ${plugin.enabled ? "on" : "off"}`} />
                  <strong>{plugin.name}</strong>
                  <span className="transport-badge">{plugin.transport}</span>
                </div>
                <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 4 }}>
                  {plugin.description}
                </div>
              </div>
              <button
                type="button"
                className={plugin.enabled ? "icon-btn active" : "send-btn"}
                data-testid={`mcp-toggle-${plugin.id}`}
                onClick={() => onTogglePlugin(plugin.id)}
              >
                {plugin.enabled ? "Enabled" : "Enable"}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

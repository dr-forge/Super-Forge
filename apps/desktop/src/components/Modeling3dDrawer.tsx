import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  buildModeling3dScene,
  exportModeling3dScene,
  listModeling3dPresets,
  loadModeling3dPreset,
} from "../lib/api";
import {
  BuiltModelResponse,
  ModelExportFormat,
  ModelPart,
  ModelPresetSummary,
  ModelScene,
  PrimitiveKind,
  TriangleMesh,
} from "../types/domain";

interface Modeling3dDrawerProps {
  open: boolean;
  onClose: () => void;
  onOpenInCanvas: (title: string, content: string) => void;
}

type RenderMode = "shaded" | "wireframe" | "both";

const PART_COLORS = ["#d97757", "#4f7cac", "#14b8a6", "#f59e0b", "#6b7280", "#8b5cf6"];

function defaultPartFor(primitive: PrimitiveKind, index: number): ModelPart {
  const id = `part-${Date.now()}-${index}`;
  const labels: Record<PrimitiveKind, string> = {
    cube: "Cube",
    cylinder: "Cylinder",
    sphere: "Sphere",
    torus: "Torus",
    gear: "Spur Gear",
    bracket: "L-Bracket",
  };
  return {
    id,
    name: `${labels[primitive]} ${index + 1}`,
    primitive,
    position: { x: (index % 3) * 14 - 14, y: 0, z: 0 },
    rotation_deg: { x: 0, y: 0, z: 0 },
    color: PART_COLORS[index % PART_COLORS.length],
    params: {
      width: 24,
      height: 20,
      depth: 24,
      radius: 14,
      tube_radius: 4.5,
      segments: 20,
      teeth: 12,
      thickness: 5,
    },
  };
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  if (clean.length === 6) {
    const n = parseInt(clean, 16);
    if (!Number.isNaN(n)) {
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
  }
  return [217, 119, 87];
}

function renderMeshToCanvas(
  canvas: HTMLCanvasElement,
  mesh: TriangleMesh | null,
  yaw: number,
  pitch: number,
  zoom: number,
  renderMode: RenderMode
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Subtle dark CAD backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#14161a");
  bg.addColorStop(1, "#0d0f12");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  const fov = 340 * zoom;
  const camDist = 115;
  const cx = w * 0.5;
  const cy = h * 0.52;

  const project = (x: number, y: number, z: number): [number, number, number] => {
    // Rotate around Y (yaw)
    const x1 = x * cosY + z * sinY;
    const z1 = -x * sinY + z * cosY;
    // Rotate around X (pitch)
    const y2 = y * cosP - z1 * sinP;
    const z2 = y * sinP + z1 * cosP;
    const depth = Math.max(8, camDist - z2);
    const scale = fov / depth;
    return [cx + x1 * scale, cy - y2 * scale, z2];
  };

  // Reference ground grid at y = -26
  ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
  ctx.lineWidth = 1;
  const gridY = -26;
  const gridHalf = 45;
  const gridStep = 15;
  ctx.beginPath();
  for (let g = -gridHalf; g <= gridHalf; g += gridStep) {
    const [ax, ay] = project(g, gridY, -gridHalf);
    const [bx, by] = project(g, gridY, gridHalf);
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    const [cx0, cy0] = project(-gridHalf, gridY, g);
    const [dx0, dy0] = project(gridHalf, gridY, g);
    ctx.moveTo(cx0, cy0);
    ctx.lineTo(dx0, dy0);
  }
  ctx.stroke();

  if (mesh && mesh.vertices.length > 0 && mesh.triangles.length > 0) {
    const projected: [number, number, number][] = mesh.vertices.map((v) =>
      project(v[0], v[1], v[2])
    );

    // Light direction (normalized)
    const lx = 0.45;
    const ly = 0.72;
    const lz = 0.52;

    const drawList: {
      depth: number;
      p0: [number, number, number];
      p1: [number, number, number];
      p2: [number, number, number];
      fill: string;
    }[] = [];

    for (let i = 0; i < mesh.triangles.length; i++) {
      const [i0, i1, i2] = mesh.triangles[i];
      const p0 = projected[i0];
      const p1 = projected[i1];
      const p2 = projected[i2];

      // 2D screen-space normal for flat shading & backface cue
      const v0 = mesh.vertices[i0];
      const v1 = mesh.vertices[i1];
      const v2 = mesh.vertices[i2];
      const ux = v1[0] - v0[0];
      const uy = v1[1] - v0[1];
      const uz = v1[2] - v0[2];
      const vx = v2[0] - v0[0];
      const vy = v2[1] - v0[1];
      const vz = v2[2] - v0[2];
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen;
      ny /= nLen;
      nz /= nLen;

      // Rotate normal into view space for consistent lighting while orbiting
      const rnx = nx * cosY + nz * sinY;
      const rnz0 = -nx * sinY + nz * cosY;
      const rny = ny * cosP - rnz0 * sinP;
      const rnz = ny * sinP + rnz0 * cosP;

      const ndotl = Math.abs(rnx * lx + rny * ly + rnz * lz);
      const shade = 0.34 + 0.66 * Math.min(1, ndotl);

      const colorHex = mesh.palette[mesh.triangle_colors[i] ?? 0] ?? "#d97757";
      const [r, g, b] = hexToRgb(colorHex);
      const fill = `rgb(${Math.round(r * shade)}, ${Math.round(g * shade)}, ${Math.round(
        b * shade
      )})`;

      drawList.push({
        depth: (p0[2] + p1[2] + p2[2]) / 3,
        p0,
        p1,
        p2,
        fill,
      });
    }

    // Painter's algorithm: back-to-front
    drawList.sort((a, b) => a.depth - b.depth);

    for (const tri of drawList) {
      ctx.beginPath();
      ctx.moveTo(tri.p0[0], tri.p0[1]);
      ctx.lineTo(tri.p1[0], tri.p1[1]);
      ctx.lineTo(tri.p2[0], tri.p2[1]);
      ctx.closePath();

      if (renderMode !== "wireframe") {
        ctx.fillStyle = tri.fill;
        ctx.fill();
      }
      if (renderMode === "wireframe") {
        ctx.strokeStyle = "rgba(217, 119, 87, 0.82)";
        ctx.lineWidth = 0.9;
        ctx.stroke();
      } else if (renderMode === "both") {
        ctx.strokeStyle = "rgba(15, 23, 42, 0.38)";
        ctx.lineWidth = 0.65;
        ctx.stroke();
      }
    }
  }

  // Axis Gizmo (bottom-left corner)
  const gx = 36;
  const gy = h - 34;
  const axisLen = 20;
  const drawAxis = (ax: number, ay: number, az: number, color: string, label: string) => {
    const x1 = ax * cosY + az * sinY;
    const z1 = -ax * sinY + az * cosY;
    const y2 = ay * cosP - z1 * sinP;
    const ex = gx + x1 * axisLen;
    const ey = gy - y2 * axisLen;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.font = "600 10px ui-monospace, SFMono-Regular, monospace";
    ctx.fillText(label, ex + 3, ey + 3);
  };
  drawAxis(1, 0, 0, "#ef4444", "X");
  drawAxis(0, 1, 0, "#22c55e", "Y");
  drawAxis(0, 0, 1, "#3b82f6", "Z");
}

export const Modeling3dDrawer: React.FC<Modeling3dDrawerProps> = ({
  open,
  onClose,
  onOpenInCanvas,
}) => {
  const [presets, setPresets] = useState<ModelPresetSummary[]>([]);
  const [activePresetId, setActivePresetId] = useState<string>("precision-gear");
  const [built, setBuilt] = useState<BuiltModelResponse | null>(null);
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [renderMode, setRenderMode] = useState<RenderMode>("both");
  const [yaw, setYaw] = useState<number>(0.65);
  const [pitch, setPitch] = useState<number>(0.42);
  const [zoom, setZoom] = useState<number>(1.0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 });

  const loadPreset = useCallback(async (presetId: string) => {
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await loadModeling3dPreset(presetId);
      setBuilt(res);
      setActivePresetId(presetId);
      setSelectedPartId(res.scene.parts[0]?.id ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load 3D preset");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      try {
        const list = await listModeling3dPresets();
        if (cancelled) return;
        setPresets(list);
        if (!built && list.length > 0) {
          await loadPreset(list[0].id);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load 3D presets");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, built, loadPreset]);

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    renderMeshToCanvas(canvasRef.current, built?.mesh ?? null, yaw, pitch, zoom, renderMode);
  }, [open, built, yaw, pitch, zoom, renderMode]);

  if (!open) return null;

  const scene = built?.scene ?? null;
  const selectedPart = scene?.parts.find((p) => p.id === selectedPartId) ?? scene?.parts[0] ?? null;

  const rebuildScene = async (nextScene: ModelScene) => {
    setLoading(true);
    setError(null);
    try {
      const res = await buildModeling3dScene(nextScene);
      setBuilt(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to rebuild 3D mesh");
    } finally {
      setLoading(false);
    }
  };

  const updateSelectedPart = (updater: (part: ModelPart) => ModelPart) => {
    if (!scene || !selectedPart) return;
    const nextParts = scene.parts.map((p) => (p.id === selectedPart.id ? updater(p) : p));
    void rebuildScene({ ...scene, parts: nextParts });
  };

  const handleAddPart = (primitive: PrimitiveKind) => {
    if (!scene) return;
    const part = defaultPartFor(primitive, scene.parts.length);
    setSelectedPartId(part.id);
    setNotice(`Added ${part.name}`);
    void rebuildScene({ ...scene, parts: [...scene.parts, part] });
  };

  const handleRemovePart = (partId: string) => {
    if (!scene || scene.parts.length <= 1) return;
    const nextParts = scene.parts.filter((p) => p.id !== partId);
    if (selectedPartId === partId) {
      setSelectedPartId(nextParts[0]?.id ?? null);
    }
    setNotice("Removed part from scene");
    void rebuildScene({ ...scene, parts: nextParts });
  };

  const handleExport = async (format: ModelExportFormat) => {
    if (!scene) return;
    setError(null);
    try {
      const res = await exportModeling3dScene(scene, format);
      const blob = new Blob([res.content], { type: res.mime_type });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = res.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice(
        `Exported ${res.filename} (${res.triangle_count.toLocaleString()} tris, ${(
          res.byte_size / 1024
        ).toFixed(1)} KB)`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to export 3D model");
    }
  };

  const handleSendToCanvas = async () => {
    if (!scene || !built) return;
    setError(null);
    try {
      const exported = await exportModeling3dScene(scene, "obj");
      const previewLines = exported.content.split("\n").slice(0, 48).join("\n");
      const t = built.telemetry;
      const summary = [
        `# 3D Model: ${scene.name}`,
        "",
        `- **Parts**: ${t.part_count} (${scene.parts.map((p) => p.name).join(", ")})`,
        `- **Geometry**: ${t.vertex_count.toLocaleString()} vertices · ${t.triangle_count.toLocaleString()} triangles`,
        `- **Bounding Box (${scene.units})**: ${t.bounding_box.size.x.toFixed(1)} × ${t.bounding_box.size.y.toFixed(1)} × ${t.bounding_box.size.z.toFixed(1)}`,
        `- **Surface Area**: ${t.surface_area.toFixed(1)} ${scene.units}² · **Volume**: ${t.volume_estimate.toFixed(1)} ${scene.units}³`,
        `- **Manifold Sanity**: ${t.is_watertight ? "Watertight (0 open edges)" : `${t.open_boundary_edges} open edge(s)`}`,
        "",
        `## Wavefront OBJ Preview (${exported.filename})`,
        "\`\`\`obj",
        previewLines,
        "\`\`\`",
      ].join("\n");
      onOpenInCanvas(`${scene.name} (3D)`, summary);
      setNotice("Sent 3D model spec & OBJ preview to Artifact Canvas");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to hand off to Artifact Canvas");
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="3D Modeling Workbench"
      data-testid="modeling3d-drawer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card modeling3d-modal">
        <div className="modal-header">
          <div>
            <h2>3D Modeling Workbench</h2>
            <p className="modal-subtitle">
              Local-first parametric CAD &amp; mesh generator · Zero cloud or external CDN
            </p>
          </div>
          <div className="modeling3d-header-actions">
            <span className="status-pill status-ok">Local-First · STL / OBJ</span>
            <button
              type="button"
              className="icon-btn"
              onClick={onClose}
              aria-label="Close 3D Modeling Workbench"
              data-testid="modeling3d-close-btn"
            >
              ×
            </button>
          </div>
        </div>

        {/* Preset bar */}
        <div className="modeling3d-preset-bar" data-testid="modeling3d-preset-bar">
          {presets.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`subtle-btn ${activePresetId === p.id ? "active" : ""}`}
              data-testid={`modeling3d-preset-${p.id}`}
              onClick={() => void loadPreset(p.id)}
              disabled={loading}
            >
              {p.name}
            </button>
          ))}
        </div>

        {error && (
          <div className="banner-error" role="alert">
            {error}
          </div>
        )}
        {notice && (
          <div className="artifact-diff-notice" data-testid="modeling3d-notice">
            {notice}
          </div>
        )}

        <div className="modeling3d-body">
          {/* Left: Interactive 3D Viewport + Telemetry */}
          <div className="modeling3d-viewport-col">
            <div className="modeling3d-viewport-toolbar">
              <div className="modeling3d-mode-group">
                {(["shaded", "both", "wireframe"] as RenderMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`subtle-btn ${renderMode === m ? "active" : ""}`}
                    onClick={() => setRenderMode(m)}
                    data-testid={`modeling3d-mode-${m}`}
                  >
                    {m === "both" ? "Solid + Wire" : m === "shaded" ? "Shaded" : "Wireframe"}
                  </button>
                ))}
              </div>
              <div className="modeling3d-mode-group">
                <label className="modeling3d-zoom-label">
                  Zoom
                  <input
                    type="range"
                    min={0.5}
                    max={2.2}
                    step={0.1}
                    value={zoom}
                    onChange={(e) => setZoom(parseFloat(e.target.value))}
                    aria-label="Viewport zoom"
                  />
                </label>
                <button
                  type="button"
                  className="subtle-btn"
                  onClick={() => {
                    setYaw(0.65);
                    setPitch(0.42);
                    setZoom(1.0);
                  }}
                >
                  Reset View
                </button>
              </div>
            </div>

            <canvas
              ref={canvasRef}
              width={560}
              height={340}
              className="modeling3d-canvas"
              data-testid="modeling3d-canvas"
              onMouseDown={(e) => {
                dragRef.current = { active: true, x: e.clientX, y: e.clientY };
              }}
              onMouseMove={(e) => {
                if (!dragRef.current.active) return;
                const dx = e.clientX - dragRef.current.x;
                const dy = e.clientY - dragRef.current.y;
                dragRef.current = { active: true, x: e.clientX, y: e.clientY };
                setYaw((prev) => prev + dx * 0.01);
                setPitch((prev) => Math.max(-1.45, Math.min(1.45, prev + dy * 0.01)));
              }}
              onMouseUp={() => {
                dragRef.current.active = false;
              }}
              onMouseLeave={() => {
                dragRef.current.active = false;
              }}
              onWheel={(e) => {
                e.preventDefault();
                setZoom((prev) =>
                  Math.max(0.5, Math.min(2.2, prev + (e.deltaY < 0 ? 0.08 : -0.08)))
                );
              }}
            />

            {built && (
              <div className="modeling3d-telemetry" data-testid="modeling3d-telemetry">
                <div className="modeling3d-stat">
                  <span>Parts</span>
                  <strong>{built.telemetry.part_count}</strong>
                </div>
                <div className="modeling3d-stat">
                  <span>Vertices</span>
                  <strong>{built.telemetry.vertex_count.toLocaleString()}</strong>
                </div>
                <div className="modeling3d-stat">
                  <span>Triangles</span>
                  <strong data-testid="modeling3d-tri-count">
                    {built.telemetry.triangle_count.toLocaleString()}
                  </strong>
                </div>
                <div className="modeling3d-stat">
                  <span>BBox ({built.scene.units})</span>
                  <strong>
                    {built.telemetry.bounding_box.size.x.toFixed(0)}×
                    {built.telemetry.bounding_box.size.y.toFixed(0)}×
                    {built.telemetry.bounding_box.size.z.toFixed(0)}
                  </strong>
                </div>
                <div className="modeling3d-stat">
                  <span>Manifold</span>
                  <strong
                    className={built.telemetry.is_watertight ? "text-ok" : "text-warn"}
                    data-testid="modeling3d-watertight"
                  >
                    {built.telemetry.is_watertight ? "Watertight" : "Open Edges"}
                  </strong>
                </div>
              </div>
            )}

            <div className="modeling3d-export-bar">
              <button
                type="button"
                className="subtle-btn"
                onClick={() => void handleExport("stl_ascii")}
                disabled={!scene || loading}
                data-testid="modeling3d-export-stl"
              >
                Export STL
              </button>
              <button
                type="button"
                className="subtle-btn"
                onClick={() => void handleExport("obj")}
                disabled={!scene || loading}
                data-testid="modeling3d-export-obj"
              >
                Export OBJ
              </button>
              <button
                type="button"
                className="primary-btn"
                onClick={() => void handleSendToCanvas()}
                disabled={!scene || loading}
                data-testid="modeling3d-send-canvas"
              >
                Send to Artifact Canvas
              </button>
            </div>
          </div>

          {/* Right: Scene Parts + Parametric Sliders */}
          <div className="modeling3d-inspector-col">
            <div className="modeling3d-section">
              <div className="modeling3d-section-header">
                <strong>Scene Parts</strong>
                <div className="modeling3d-add-row">
                  {(["cube", "cylinder", "sphere", "torus", "gear", "bracket"] as PrimitiveKind[]).map(
                    (prim) => (
                      <button
                        key={prim}
                        type="button"
                        className="subtle-btn modeling3d-add-btn"
                        onClick={() => handleAddPart(prim)}
                        disabled={!scene || loading}
                        data-testid={`modeling3d-add-${prim}`}
                      >
                        + {prim}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div className="modeling3d-parts-list" data-testid="modeling3d-parts-list">
                {scene?.parts.map((part) => (
                  <div
                    key={part.id}
                    className={`modeling3d-part-row ${selectedPart?.id === part.id ? "selected" : ""}`}
                  >
                    <button
                      type="button"
                      className="modeling3d-part-select"
                      onClick={() => setSelectedPartId(part.id)}
                    >
                      <span
                        className="modeling3d-swatch"
                        style={{ backgroundColor: part.color }}
                      />
                      <span>{part.name}</span>
                      <span className="muted-tag">{part.primitive}</span>
                    </button>
                    {scene.parts.length > 1 && (
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Remove ${part.name}`}
                        onClick={() => handleRemovePart(part.id)}
                      >
                        ×
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {selectedPart && (
              <div className="modeling3d-section" data-testid="modeling3d-params">
                <strong>Parameters — {selectedPart.name}</strong>

                {(selectedPart.primitive === "cube" || selectedPart.primitive === "bracket") && (
                  <>
                    <label className="modeling3d-slider">
                      <span>Width ({selectedPart.params.width.toFixed(0)} mm)</span>
                      <input
                        type="range"
                        min={6}
                        max={80}
                        step={2}
                        value={selectedPart.params.width}
                        onChange={(e) =>
                          updateSelectedPart((p) => ({
                            ...p,
                            params: { ...p.params, width: Number(e.target.value) },
                          }))
                        }
                      />
                    </label>
                    <label className="modeling3d-slider">
                      <span>Height ({selectedPart.params.height.toFixed(0)} mm)</span>
                      <input
                        type="range"
                        min={6}
                        max={80}
                        step={2}
                        value={selectedPart.params.height}
                        onChange={(e) =>
                          updateSelectedPart((p) => ({
                            ...p,
                            params: { ...p.params, height: Number(e.target.value) },
                          }))
                        }
                      />
                    </label>
                    <label className="modeling3d-slider">
                      <span>Depth ({selectedPart.params.depth.toFixed(0)} mm)</span>
                      <input
                        type="range"
                        min={6}
                        max={80}
                        step={2}
                        value={selectedPart.params.depth}
                        onChange={(e) =>
                          updateSelectedPart((p) => ({
                            ...p,
                            params: { ...p.params, depth: Number(e.target.value) },
                          }))
                        }
                      />
                    </label>
                  </>
                )}

                {(selectedPart.primitive === "cylinder" ||
                  selectedPart.primitive === "sphere" ||
                  selectedPart.primitive === "torus" ||
                  selectedPart.primitive === "gear") && (
                  <label className="modeling3d-slider">
                    <span>Radius ({selectedPart.params.radius.toFixed(1)} mm)</span>
                    <input
                      type="range"
                      min={4}
                      max={45}
                      step={1}
                      value={selectedPart.params.radius}
                      data-testid="modeling3d-radius-slider"
                      onChange={(e) =>
                        updateSelectedPart((p) => ({
                          ...p,
                          params: { ...p.params, radius: Number(e.target.value) },
                        }))
                      }
                    />
                  </label>
                )}

                {(selectedPart.primitive === "cylinder" || selectedPart.primitive === "gear") && (
                  <label className="modeling3d-slider">
                    <span>Height ({selectedPart.params.height.toFixed(0)} mm)</span>
                    <input
                      type="range"
                      min={4}
                      max={60}
                      step={2}
                      value={selectedPart.params.height}
                      onChange={(e) =>
                        updateSelectedPart((p) => ({
                          ...p,
                          params: { ...p.params, height: Number(e.target.value) },
                        }))
                      }
                    />
                  </label>
                )}

                {selectedPart.primitive === "gear" && (
                  <label className="modeling3d-slider">
                    <span>Teeth ({selectedPart.params.teeth})</span>
                    <input
                      type="range"
                      min={6}
                      max={32}
                      step={1}
                      value={selectedPart.params.teeth}
                      data-testid="modeling3d-teeth-slider"
                      onChange={(e) =>
                        updateSelectedPart((p) => ({
                          ...p,
                          params: { ...p.params, teeth: Number(e.target.value) },
                        }))
                      }
                    />
                  </label>
                )}

                {selectedPart.primitive === "torus" && (
                  <label className="modeling3d-slider">
                    <span>Tube Radius ({selectedPart.params.tube_radius.toFixed(1)} mm)</span>
                    <input
                      type="range"
                      min={1.5}
                      max={14}
                      step={0.5}
                      value={selectedPart.params.tube_radius}
                      onChange={(e) =>
                        updateSelectedPart((p) => ({
                          ...p,
                          params: { ...p.params, tube_radius: Number(e.target.value) },
                        }))
                      }
                    />
                  </label>
                )}

                {(selectedPart.primitive === "cylinder" ||
                  selectedPart.primitive === "sphere" ||
                  selectedPart.primitive === "torus") && (
                  <label className="modeling3d-slider">
                    <span>Segments ({selectedPart.params.segments})</span>
                    <input
                      type="range"
                      min={8}
                      max={40}
                      step={2}
                      value={selectedPart.params.segments}
                      onChange={(e) =>
                        updateSelectedPart((p) => ({
                          ...p,
                          params: { ...p.params, segments: Number(e.target.value) },
                        }))
                      }
                    />
                  </label>
                )}

                <label className="modeling3d-slider">
                  <span>Position X ({selectedPart.position.x.toFixed(0)} mm)</span>
                  <input
                    type="range"
                    min={-40}
                    max={40}
                    step={2}
                    value={selectedPart.position.x}
                    onChange={(e) =>
                      updateSelectedPart((p) => ({
                        ...p,
                        position: { ...p.position, x: Number(e.target.value) },
                      }))
                    }
                  />
                </label>

                <label className="modeling3d-slider">
                  <span>Rotation Y ({selectedPart.rotation_deg.y.toFixed(0)}°)</span>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={5}
                    value={selectedPart.rotation_deg.y}
                    onChange={(e) =>
                      updateSelectedPart((p) => ({
                        ...p,
                        rotation_deg: { ...p.rotation_deg, y: Number(e.target.value) },
                      }))
                    }
                  />
                </label>

                <div className="modeling3d-color-row">
                  <span>Color</span>
                  <div className="modeling3d-swatches">
                    {PART_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        className={`modeling3d-color-dot ${
                          selectedPart.color.toLowerCase() === hex ? "active" : ""
                        }`}
                        style={{ backgroundColor: hex }}
                        aria-label={`Set color ${hex}`}
                        onClick={() => updateSelectedPart((p) => ({ ...p, color: hex }))}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

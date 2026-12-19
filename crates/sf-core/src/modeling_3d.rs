//! Local-First 3D Modeling Workbench (/3d).
//!
//! Deterministic parametric procedural mesh generator, manifold/geometry telemetry validator,
//! multi-part scene builder with built-in presets, and real ASCII STL + Wavefront OBJ exporters.
//! Zero external dependencies or cloud services required.

use std::collections::HashMap;
use std::f32::consts::{PI, TAU};

use serde::{Deserialize, Serialize};
use thiserror::Error;

pub const MAX_SCENE_PARTS: usize = 32;
pub const MAX_SEGMENTS: u32 = 64;
pub const MIN_SEGMENTS: u32 = 6;
pub const MAX_GEAR_TEETH: u32 = 48;
pub const MIN_GEAR_TEETH: u32 = 6;

#[derive(Debug, Error, PartialEq, Eq)]
pub enum Modeling3dError {
    #[error("preset '{0}' not found")]
    PresetNotFound(String),
    #[error("scene must contain at least one part")]
    EmptyScene,
    #[error("scene exceeds maximum of {MAX_SCENE_PARTS} parts")]
    TooManyParts,
    #[error("part '{0}' has invalid non-positive dimensions")]
    InvalidDimensions(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PrimitiveKind {
    Cube,
    Cylinder,
    Sphere,
    Torus,
    Gear,
    Bracket,
}

impl PrimitiveKind {
    pub fn label(self) -> &'static str {
        match self {
            Self::Cube => "Cube",
            Self::Cylinder => "Cylinder",
            Self::Sphere => "Sphere",
            Self::Torus => "Torus",
            Self::Gear => "Spur Gear",
            Self::Bracket => "L-Bracket",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, Default)]
pub struct Vec3 {
    pub x: f32,
    pub y: f32,
    pub z: f32,
}

impl Vec3 {
    pub const fn new(x: f32, y: f32, z: f32) -> Self {
        Self { x, y, z }
    }
}

fn default_width() -> f32 { 30.0 }
fn default_height() -> f32 { 30.0 }
fn default_depth() -> f32 { 30.0 }
fn default_radius() -> f32 { 16.0 }
fn default_tube_radius() -> f32 { 5.0 }
fn default_segments() -> u32 { 20 }
fn default_teeth() -> u32 { 12 }
fn default_thickness() -> f32 { 6.0 }

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct ModelPartParams {
    #[serde(default = "default_width")]
    pub width: f32,
    #[serde(default = "default_height")]
    pub height: f32,
    #[serde(default = "default_depth")]
    pub depth: f32,
    #[serde(default = "default_radius")]
    pub radius: f32,
    #[serde(default = "default_tube_radius")]
    pub tube_radius: f32,
    #[serde(default = "default_segments")]
    pub segments: u32,
    #[serde(default = "default_teeth")]
    pub teeth: u32,
    #[serde(default = "default_thickness")]
    pub thickness: f32,
}

impl Default for ModelPartParams {
    fn default() -> Self {
        Self {
            width: default_width(),
            height: default_height(),
            depth: default_depth(),
            radius: default_radius(),
            tube_radius: default_tube_radius(),
            segments: default_segments(),
            teeth: default_teeth(),
            thickness: default_thickness(),
        }
    }
}

fn default_color() -> String {
    "#d97757".to_string()
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ModelPart {
    pub id: String,
    pub name: String,
    pub primitive: PrimitiveKind,
    #[serde(default)]
    pub position: Vec3,
    #[serde(default)]
    pub rotation_deg: Vec3,
    #[serde(default = "default_color")]
    pub color: String,
    #[serde(default)]
    pub params: ModelPartParams,
}

fn default_units() -> String {
    "mm".to_string()
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ModelScene {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default = "default_units")]
    pub units: String,
    pub parts: Vec<ModelPart>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ModelPresetSummary {
    pub id: String,
    pub name: String,
    pub description: String,
    pub part_count: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct TriangleMesh {
    pub vertices: Vec<[f32; 3]>,
    pub triangles: Vec<[u32; 3]>,
    pub palette: Vec<String>,
    pub triangle_colors: Vec<u16>,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct BoundingBox {
    pub min: Vec3,
    pub max: Vec3,
    pub size: Vec3,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MeshTelemetry {
    pub part_count: usize,
    pub vertex_count: usize,
    pub triangle_count: usize,
    pub bounding_box: BoundingBox,
    pub surface_area: f64,
    pub volume_estimate: f64,
    pub degenerate_triangles: usize,
    pub open_boundary_edges: usize,
    pub is_watertight: bool,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct BuiltModelResponse {
    pub scene: ModelScene,
    pub mesh: TriangleMesh,
    pub telemetry: MeshTelemetry,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ModelExportFormat {
    StlAscii,
    Obj,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ModelExportResult {
    pub filename: String,
    pub mime_type: String,
    pub format: ModelExportFormat,
    pub byte_size: usize,
    pub triangle_count: usize,
    pub content: String,
}

/// Built-in parametric presets covering mechanical, structural, and sculptural forms.
pub fn builtin_presets() -> Vec<ModelScene> {
    vec![
        ModelScene {
            id: "precision-gear".into(),
            name: "Spur Gear Assembly".into(),
            description: "12-tooth parametric spur gear with central shaft hub.".into(),
            units: "mm".into(),
            parts: vec![
                ModelPart {
                    id: "gear-body".into(),
                    name: "Spur Gear".into(),
                    primitive: PrimitiveKind::Gear,
                    position: Vec3::new(0.0, 0.0, 0.0),
                    rotation_deg: Vec3::new(0.0, 0.0, 0.0),
                    color: "#d97757".into(),
                    params: ModelPartParams {
                        radius: 26.0,
                        height: 10.0,
                        teeth: 12,
                        thickness: 5.0,
                        ..Default::default()
                    },
                },
                ModelPart {
                    id: "gear-hub".into(),
                    name: "Central Axle".into(),
                    primitive: PrimitiveKind::Cylinder,
                    position: Vec3::new(0.0, 0.0, 0.0),
                    rotation_deg: Vec3::new(0.0, 0.0, 0.0),
                    color: "#6b7280".into(),
                    params: ModelPartParams {
                        radius: 7.5,
                        height: 22.0,
                        segments: 20,
                        ..Default::default()
                    },
                },
            ],
        },
        ModelScene {
            id: "l-bracket".into(),
            name: "Mounting L-Bracket".into(),
            description: "Structural 90-degree L-bracket with mounting boss.".into(),
            units: "mm".into(),
            parts: vec![
                ModelPart {
                    id: "bracket-main".into(),
                    name: "L-Bracket Frame".into(),
                    primitive: PrimitiveKind::Bracket,
                    position: Vec3::new(0.0, 0.0, 0.0),
                    rotation_deg: Vec3::new(0.0, 0.0, 0.0),
                    color: "#4f7cac".into(),
                    params: ModelPartParams {
                        width: 44.0,
                        height: 38.0,
                        depth: 24.0,
                        thickness: 7.0,
                        ..Default::default()
                    },
                },
                ModelPart {
                    id: "bracket-boss".into(),
                    name: "Locator Pin".into(),
                    primitive: PrimitiveKind::Cylinder,
                    position: Vec3::new(10.0, -10.0, 0.0),
                    rotation_deg: Vec3::new(0.0, 0.0, 0.0),
                    color: "#d97757".into(),
                    params: ModelPartParams {
                        radius: 4.5,
                        height: 14.0,
                        segments: 18,
                        ..Default::default()
                    },
                },
            ],
        },
        ModelScene {
            id: "desk-lamp".into(),
            name: "Minimalist Desk Lamp".into(),
            description: "Multi-part architectural lamp with weighted base, stem, and shade.".into(),
            units: "mm".into(),
            parts: vec![
                ModelPart {
                    id: "lamp-base".into(),
                    name: "Weighted Base".into(),
                    primitive: PrimitiveKind::Cylinder,
                    position: Vec3::new(0.0, -24.0, 0.0),
                    rotation_deg: Vec3::new(0.0, 0.0, 0.0),
                    color: "#3f3f46".into(),
                    params: ModelPartParams {
                        radius: 18.0,
                        height: 6.0,
                        segments: 24,
                        ..Default::default()
                    },
                },
                ModelPart {
                    id: "lamp-stem".into(),
                    name: "Vertical Stem".into(),
                    primitive: PrimitiveKind::Cylinder,
                    position: Vec3::new(-4.0, 0.0, 0.0),
                    rotation_deg: Vec3::new(0.0, 0.0, -10.0),
                    color: "#a1a1aa".into(),
                    params: ModelPartParams {
                        radius: 2.6,
                        height: 44.0,
                        segments: 14,
                        ..Default::default()
                    },
                },
                ModelPart {
                    id: "lamp-shade".into(),
                    name: "Lamp Shade".into(),
                    primitive: PrimitiveKind::Cylinder,
                    position: Vec3::new(6.0, 20.0, 0.0),
                    rotation_deg: Vec3::new(0.0, 0.0, 25.0),
                    color: "#d97757".into(),
                    params: ModelPartParams {
                        radius: 13.0,
                        height: 14.0,
                        segments: 20,
                        ..Default::default()
                    },
                },
                ModelPart {
                    id: "lamp-bulb".into(),
                    name: "Diffuser Bulb".into(),
                    primitive: PrimitiveKind::Sphere,
                    position: Vec3::new(8.0, 14.0, 0.0),
                    rotation_deg: Vec3::new(0.0, 0.0, 0.0),
                    color: "#f59e0b".into(),
                    params: ModelPartParams {
                        radius: 6.0,
                        segments: 14,
                        ..Default::default()
                    },
                },
            ],
        },
        ModelScene {
            id: "torus-pedestal".into(),
            name: "Torus Sculpture".into(),
            description: "Parametric torus ring mounted above a beveled cubic pedestal.".into(),
            units: "mm".into(),
            parts: vec![
                ModelPart {
                    id: "pedestal-block".into(),
                    name: "Pedestal Base".into(),
                    primitive: PrimitiveKind::Cube,
                    position: Vec3::new(0.0, -20.0, 0.0),
                    rotation_deg: Vec3::new(0.0, 0.0, 0.0),
                    color: "#52525b".into(),
                    params: ModelPartParams {
                        width: 34.0,
                        height: 10.0,
                        depth: 34.0,
                        ..Default::default()
                    },
                },
                ModelPart {
                    id: "torus-ring".into(),
                    name: "Torus Ring".into(),
                    primitive: PrimitiveKind::Torus,
                    position: Vec3::new(0.0, 5.0, 0.0),
                    rotation_deg: Vec3::new(75.0, 15.0, 0.0),
                    color: "#14b8a6".into(),
                    params: ModelPartParams {
                        radius: 17.0,
                        tube_radius: 5.5,
                        segments: 22,
                        ..Default::default()
                    },
                },
            ],
        },
    ]
}

pub fn list_preset_summaries() -> Vec<ModelPresetSummary> {
    builtin_presets()
        .into_iter()
        .map(|s| ModelPresetSummary {
            id: s.id,
            name: s.name,
            description: s.description,
            part_count: s.parts.len(),
        })
        .collect()
}

pub fn load_preset_scene(preset_id: &str) -> Result<ModelScene, Modeling3dError> {
    let trimmed = preset_id.trim();
    builtin_presets()
        .into_iter()
        .find(|p| p.id == trimmed)
        .ok_or_else(|| Modeling3dError::PresetNotFound(trimmed.to_string()))
}

struct PartGeometry {
    vertices: Vec<[f32; 3]>,
    triangles: Vec<[u32; 3]>,
}

fn transform_point(p: [f32; 3], rot_deg: Vec3, pos: Vec3) -> [f32; 3] {
    let rx = rot_deg.x.to_radians();
    let ry = rot_deg.y.to_radians();
    let rz = rot_deg.z.to_radians();

    // Rotate X
    let (sx, cx) = rx.sin_cos();
    let y1 = p[1] * cx - p[2] * sx;
    let z1 = p[1] * sx + p[2] * cx;
    let x1 = p[0];

    // Rotate Y
    let (sy, cy) = ry.sin_cos();
    let x2 = x1 * cy + z1 * sy;
    let z2 = -x1 * sy + z1 * cy;
    let y2 = y1;

    // Rotate Z
    let (sz, cz) = rz.sin_cos();
    let x3 = x2 * cz - y2 * sz;
    let y3 = x2 * sz + y2 * cz;
    let z3 = z2;

    [x3 + pos.x, y3 + pos.y, z3 + pos.z]
}

fn append_box(
    verts: &mut Vec<[f32; 3]>,
    tris: &mut Vec<[u32; 3]>,
    cx: f32,
    cy: f32,
    cz: f32,
    w: f32,
    h: f32,
    d: f32,
) {
    let base = verts.len() as u32;
    let hx = w * 0.5;
    let hy = h * 0.5;
    let hz = d * 0.5;

    let corners = [
        [cx - hx, cy - hy, cz - hz], // 0: L B Back
        [cx + hx, cy - hy, cz - hz], // 1: R B Back
        [cx + hx, cy + hy, cz - hz], // 2: R T Back
        [cx - hx, cy + hy, cz - hz], // 3: L T Back
        [cx - hx, cy - hy, cz + hz], // 4: L B Front
        [cx + hx, cy - hy, cz + hz], // 5: R B Front
        [cx + hx, cy + hy, cz + hz], // 6: R T Front
        [cx - hx, cy + hy, cz + hz], // 7: L T Front
    ];
    verts.extend_from_slice(&corners);

    // Outward CCW faces
    let faces: [[u32; 3]; 12] = [
        // Front (+Z)
        [4, 5, 6], [4, 6, 7],
        // Back (-Z)
        [1, 0, 3], [1, 3, 2],
        // Right (+X)
        [5, 1, 2], [5, 2, 6],
        // Left (-X)
        [0, 4, 7], [0, 7, 3],
        // Top (+Y)
        [7, 6, 2], [7, 2, 3],
        // Bottom (-Y)
        [0, 1, 5], [0, 5, 4],
    ];
    for f in faces {
        tris.push([base + f[0], base + f[1], base + f[2]]);
    }
}

fn gen_cube(params: ModelPartParams) -> PartGeometry {
    let mut vertices = Vec::with_capacity(8);
    let mut triangles = Vec::with_capacity(12);
    append_box(
        &mut vertices,
        &mut triangles,
        0.0,
        0.0,
        0.0,
        params.width,
        params.height,
        params.depth,
    );
    PartGeometry { vertices, triangles }
}

fn gen_cylinder(params: ModelPartParams) -> PartGeometry {
    let segs = params.segments.clamp(MIN_SEGMENTS, MAX_SEGMENTS);
    let r = params.radius;
    let hy = params.height * 0.5;

    let mut vertices = Vec::with_capacity((segs * 2 + 2) as usize);
    let mut triangles = Vec::with_capacity((segs * 4) as usize);

    let top_center = 0u32;
    let bot_center = 1u32;
    vertices.push([0.0, hy, 0.0]);
    vertices.push([0.0, -hy, 0.0]);

    for i in 0..segs {
        let angle = (i as f32 / segs as f32) * TAU;
        let x = r * angle.cos();
        let z = r * angle.sin();
        vertices.push([x, hy, z]);  // top ring: 2 + 2*i
        vertices.push([x, -hy, z]); // bot ring: 2 + 2*i + 1
    }

    for i in 0..segs {
        let next = (i + 1) % segs;
        let t0 = 2 + 2 * i;
        let b0 = t0 + 1;
        let t1 = 2 + 2 * next;
        let b1 = t1 + 1;

        // Top cap (+Y outward)
        triangles.push([top_center, t1, t0]);
        // Bottom cap (-Y outward)
        triangles.push([bot_center, b0, b1]);
        // Side quad (outward)
        triangles.push([t0, t1, b1]);
        triangles.push([t0, b1, b0]);
    }

    PartGeometry { vertices, triangles }
}

fn gen_sphere(params: ModelPartParams) -> PartGeometry {
    let segs = params.segments.clamp(MIN_SEGMENTS, MAX_SEGMENTS);
    let rings = (segs / 2).max(4);
    let r = params.radius;

    let mut vertices = Vec::new();
    let mut triangles = Vec::new();

    let north = 0u32;
    vertices.push([0.0, r, 0.0]);

    for ring in 1..rings {
        let phi = (ring as f32 / rings as f32) * PI;
        let y = r * phi.cos();
        let ring_r = r * phi.sin();
        for seg in 0..segs {
            let theta = (seg as f32 / segs as f32) * TAU;
            vertices.push([ring_r * theta.cos(), y, ring_r * theta.sin()]);
        }
    }

    let south = vertices.len() as u32;
    vertices.push([0.0, -r, 0.0]);

    // North cap
    for seg in 0..segs {
        let next = (seg + 1) % segs;
        triangles.push([north, 1 + next, 1 + seg]);
    }

    // Middle bands
    for ring in 0..(rings - 2) {
        let row0 = 1 + ring * segs;
        let row1 = 1 + (ring + 1) * segs;
        for seg in 0..segs {
            let next = (seg + 1) % segs;
            let a = row0 + seg;
            let b = row0 + next;
            let c = row1 + next;
            let d = row1 + seg;
            triangles.push([a, b, c]);
            triangles.push([a, c, d]);
        }
    }

    // South cap
    let last_row = 1 + (rings - 2) * segs;
    for seg in 0..segs {
        let next = (seg + 1) % segs;
        triangles.push([south, last_row + seg, last_row + next]);
    }

    PartGeometry { vertices, triangles }
}

fn gen_torus(params: ModelPartParams) -> PartGeometry {
    let major_segs = params.segments.clamp(MIN_SEGMENTS, MAX_SEGMENTS);
    let minor_segs = (major_segs * 2 / 3).clamp(MIN_SEGMENTS, 32);
    let major_r = params.radius;
    let minor_r = params.tube_radius.min(major_r * 0.85).max(0.5);

    let mut vertices = Vec::with_capacity((major_segs * minor_segs) as usize);
    let mut triangles = Vec::with_capacity((major_segs * minor_segs * 2) as usize);

    for i in 0..major_segs {
        let u = (i as f32 / major_segs as f32) * TAU;
        let (su, cu) = u.sin_cos();
        for j in 0..minor_segs {
            let v = (j as f32 / minor_segs as f32) * TAU;
            let (sv, cv) = v.sin_cos();
            let ring_r = major_r + minor_r * cv;
            vertices.push([ring_r * cu, minor_r * sv, ring_r * su]);
        }
    }

    for i in 0..major_segs {
        let i_next = (i + 1) % major_segs;
        for j in 0..minor_segs {
            let j_next = (j + 1) % minor_segs;
            let a = i * minor_segs + j;
            let b = i_next * minor_segs + j;
            let c = i_next * minor_segs + j_next;
            let d = i * minor_segs + j_next;
            triangles.push([a, c, b]);
            triangles.push([a, d, c]);
        }
    }

    PartGeometry { vertices, triangles }
}

/// Generates a closed watertight extruded spur gear by constructing an alternating
/// root/tip radial profile around Y and capping both faces.
fn gen_gear(params: ModelPartParams) -> PartGeometry {
    let teeth = params.teeth.clamp(MIN_GEAR_TEETH, MAX_GEAR_TEETH);
    let outer_r = params.radius;
    let tooth_depth = params.thickness.min(outer_r * 0.45).max(1.0);
    let inner_r = (outer_r - tooth_depth).max(2.0);
    let hy = params.height * 0.5;

    // 4 profile points per tooth: root_start, tip_start, tip_end, root_end
    let n = teeth * 4;
    let mut vertices = Vec::with_capacity((n * 2 + 2) as usize);
    let mut triangles = Vec::with_capacity((n * 4) as usize);

    let top_center = 0u32;
    let bot_center = 1u32;
    vertices.push([0.0, hy, 0.0]);
    vertices.push([0.0, -hy, 0.0]);

    for t in 0..teeth {
        let base_angle = (t as f32 / teeth as f32) * TAU;
        let step = TAU / teeth as f32;
        let profile = [
            (base_angle + step * 0.00, inner_r),
            (base_angle + step * 0.15, outer_r),
            (base_angle + step * 0.50, outer_r),
            (base_angle + step * 0.65, inner_r),
        ];
        for (ang, rad) in profile {
            let x = rad * ang.cos();
            let z = rad * ang.sin();
            vertices.push([x, hy, z]);
            vertices.push([x, -hy, z]);
        }
    }

    for i in 0..n {
        let next = (i + 1) % n;
        let t0 = 2 + 2 * i;
        let b0 = t0 + 1;
        let t1 = 2 + 2 * next;
        let b1 = t1 + 1;

        triangles.push([top_center, t1, t0]);
        triangles.push([bot_center, b0, b1]);
        triangles.push([t0, t1, b1]);
        triangles.push([t0, b1, b0]);
    }

    PartGeometry { vertices, triangles }
}

/// Generates a closed watertight extruded 90-degree L-bracket (6-vertex L-polygon extruded along Z).
fn gen_bracket(params: ModelPartParams) -> PartGeometry {
    let w = params.width;
    let h = params.height;
    let d = params.depth;
    let t = params.thickness.min(w * 0.6).min(h * 0.6).max(1.0);
    let hx = w * 0.5;
    let hy = h * 0.5;
    let hz = d * 0.5;

    // 6-vertex CCW L-profile in XY plane:
    // 0: (-hx, -hy) bottom-left
    // 1: (+hx, -hy) bottom-right
    // 2: (+hx, -hy + t) lower-arm top-right
    // 3: (-hx + t, -hy + t) inner corner
    // 4: (-hx + t, +hy) vertical-arm top-right
    // 5: (-hx, +hy) top-left
    let poly = [
        [-hx, -hy],
        [hx, -hy],
        [hx, -hy + t],
        [-hx + t, -hy + t],
        [-hx + t, hy],
        [-hx, hy],
    ];

    let mut vertices = Vec::with_capacity(12);
    // Front (+hz): 0..6
    for &[x, y] in &poly {
        vertices.push([x, y, hz]);
    }
    // Back (-hz): 6..12
    for &[x, y] in &poly {
        vertices.push([x, y, -hz]);
    }

    let mut triangles = Vec::with_capacity(20);

    // Front face (+Z outward CCW) split cleanly into 4 non-overlapping triangles:
    // Vertical leg: (0, 3, 4), (0, 4, 5)
    // Horizontal leg: (0, 1, 2), (0, 2, 3)
    triangles.push([0, 3, 4]);
    triangles.push([0, 4, 5]);
    triangles.push([0, 1, 2]);
    triangles.push([0, 2, 3]);

    // Back face (-Z outward CW in XY -> reverse winding)
    triangles.push([6, 10, 9]);
    triangles.push([6, 11, 10]);
    triangles.push([6, 8, 7]);
    triangles.push([6, 9, 8]);

    // 6 perimeter side walls
    for i in 0..6u32 {
        let next = (i + 1) % 6;
        let f0 = i;
        let f1 = next;
        let b0 = 6 + i;
        let b1 = 6 + next;
        triangles.push([f0, b0, b1]);
        triangles.push([f0, b1, f1]);
    }

    PartGeometry { vertices, triangles }
}

fn validate_part_dimensions(part: &ModelPart) -> Result<(), Modeling3dError> {
    let p = part.params;
    let ok = match part.primitive {
        PrimitiveKind::Cube => p.width > 0.0 && p.height > 0.0 && p.depth > 0.0,
        PrimitiveKind::Cylinder => p.radius > 0.0 && p.height > 0.0,
        PrimitiveKind::Sphere => p.radius > 0.0,
        PrimitiveKind::Torus => p.radius > 0.0 && p.tube_radius > 0.0,
        PrimitiveKind::Gear => p.radius > 0.0 && p.height > 0.0 && p.thickness > 0.0,
        PrimitiveKind::Bracket => p.width > 0.0 && p.height > 0.0 && p.depth > 0.0 && p.thickness > 0.0,
    };
    if !ok {
        return Err(Modeling3dError::InvalidDimensions(part.name.clone()));
    }
    Ok(())
}

fn sub3(a: [f32; 3], b: [f32; 3]) -> [f64; 3] {
    [(a[0] - b[0]) as f64, (a[1] - b[1]) as f64, (a[2] - b[2]) as f64]
}

fn cross3(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn dot3(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

/// Builds a combined multi-part triangle mesh and computes deterministic geometry telemetry.
pub fn build_scene_mesh(scene: &ModelScene) -> Result<BuiltModelResponse, Modeling3dError> {
    if scene.parts.is_empty() {
        return Err(Modeling3dError::EmptyScene);
    }
    if scene.parts.len() > MAX_SCENE_PARTS {
        return Err(Modeling3dError::TooManyParts);
    }

    let mut vertices: Vec<[f32; 3]> = Vec::new();
    let mut triangles: Vec<[u32; 3]> = Vec::new();
    let mut palette: Vec<String> = Vec::new();
    let mut triangle_colors: Vec<u16> = Vec::new();

    for part in &scene.parts {
        validate_part_dimensions(part)?;
        let geom = match part.primitive {
            PrimitiveKind::Cube => gen_cube(part.params),
            PrimitiveKind::Cylinder => gen_cylinder(part.params),
            PrimitiveKind::Sphere => gen_sphere(part.params),
            PrimitiveKind::Torus => gen_torus(part.params),
            PrimitiveKind::Gear => gen_gear(part.params),
            PrimitiveKind::Bracket => gen_bracket(part.params),
        };

        let color_hex = if part.color.trim().is_empty() {
            default_color()
        } else {
            part.color.trim().to_string()
        };
        let color_idx = match palette.iter().position(|c| c == &color_hex) {
            Some(i) => i as u16,
            None => {
                palette.push(color_hex);
                (palette.len() - 1) as u16
            }
        };

        let offset = vertices.len() as u32;
        for v in geom.vertices {
            vertices.push(transform_point(v, part.rotation_deg, part.position));
        }
        for t in geom.triangles {
            triangles.push([t[0] + offset, t[1] + offset, t[2] + offset]);
            triangle_colors.push(color_idx);
        }
    }

    // Telemetry: bounding box, surface area, signed volume, degenerate triangles, edge manifold check
    let mut min_v = [f32::INFINITY; 3];
    let mut max_v = [f32::NEG_INFINITY; 3];
    for v in &vertices {
        for axis in 0..3 {
            if v[axis] < min_v[axis] {
                min_v[axis] = v[axis];
            }
            if v[axis] > max_v[axis] {
                max_v[axis] = v[axis];
            }
        }
    }
    let bbox = BoundingBox {
        min: Vec3::new(min_v[0], min_v[1], min_v[2]),
        max: Vec3::new(max_v[0], max_v[1], max_v[2]),
        size: Vec3::new(
            (max_v[0] - min_v[0]).max(0.0),
            (max_v[1] - min_v[1]).max(0.0),
            (max_v[2] - min_v[2]).max(0.0),
        ),
    };

    let mut surface_area = 0.0f64;
    let mut signed_volume_6 = 0.0f64;
    let mut degenerate_triangles = 0usize;
    let mut undirected_edges: HashMap<(u32, u32), usize> = HashMap::new();

    for &[i0, i1, i2] in &triangles {
        let v0 = vertices[i0 as usize];
        let v1 = vertices[i1 as usize];
        let v2 = vertices[i2 as usize];

        let e1 = sub3(v1, v0);
        let e2 = sub3(v2, v0);
        let cr = cross3(e1, e2);
        let area = 0.5 * (cr[0] * cr[0] + cr[1] * cr[1] + cr[2] * cr[2]).sqrt();
        if area < 1e-6 {
            degenerate_triangles += 1;
        }
        surface_area += area;

        let p0 = [v0[0] as f64, v0[1] as f64, v0[2] as f64];
        let p1 = [v1[0] as f64, v1[1] as f64, v1[2] as f64];
        let p2 = [v2[0] as f64, v2[1] as f64, v2[2] as f64];
        signed_volume_6 += dot3(p0, cross3(p1, p2));

        for (a, b) in [(i0, i1), (i1, i2), (i2, i0)] {
            let key = if a < b { (a, b) } else { (b, a) };
            *undirected_edges.entry(key).or_insert(0) += 1;
        }
    }

    let open_boundary_edges = undirected_edges.values().filter(|&&c| c != 2).count();
    let is_watertight = open_boundary_edges == 0 && degenerate_triangles == 0;
    let mut warnings = Vec::new();
    if open_boundary_edges > 0 {
        warnings.push(format!(
            "{open_boundary_edges} non-manifold or open boundary edge(s) detected."
        ));
    }
    if degenerate_triangles > 0 {
        warnings.push(format!(
            "{degenerate_triangles} degenerate zero-area triangle(s) detected."
        ));
    }

    let telemetry = MeshTelemetry {
        part_count: scene.parts.len(),
        vertex_count: vertices.len(),
        triangle_count: triangles.len(),
        bounding_box: bbox,
        surface_area: (surface_area * 100.0).round() / 100.0,
        volume_estimate: ((signed_volume_6.abs() / 6.0) * 100.0).round() / 100.0,
        degenerate_triangles,
        open_boundary_edges,
        is_watertight,
        warnings,
    };

    Ok(BuiltModelResponse {
        scene: scene.clone(),
        mesh: TriangleMesh {
            vertices,
            triangles,
            palette,
            triangle_colors,
        },
        telemetry,
    })
}

fn slugify_filename(name: &str) -> String {
    let mut out = String::new();
    let mut last_dash = false;
    for ch in name.chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_lowercase());
            last_dash = false;
        } else if !last_dash && !out.is_empty() {
            out.push('-');
            last_dash = true;
        }
    }
    let trimmed = out.trim_matches('-');
    if trimmed.is_empty() {
        "super-forge-model".to_string()
    } else {
        trimmed.to_string()
    }
}

/// Exports the built scene mesh to real ASCII STL or Wavefront OBJ text.
pub fn export_scene_model(
    scene: &ModelScene,
    format: ModelExportFormat,
) -> Result<ModelExportResult, Modeling3dError> {
    let built = build_scene_mesh(scene)?;
    let slug = slugify_filename(&scene.name);

    match format {
        ModelExportFormat::StlAscii => {
            let mut out = String::with_capacity(built.mesh.triangles.len() * 180 + 64);
            out.push_str(&format!("solid {slug}
"));
            for &[i0, i1, i2] in &built.mesh.triangles {
                let v0 = built.mesh.vertices[i0 as usize];
                let v1 = built.mesh.vertices[i1 as usize];
                let v2 = built.mesh.vertices[i2 as usize];
                let cr = cross3(sub3(v1, v0), sub3(v2, v0));
                let len = (cr[0] * cr[0] + cr[1] * cr[1] + cr[2] * cr[2]).sqrt();
                let (nx, ny, nz) = if len > 1e-12 {
                    (cr[0] / len, cr[1] / len, cr[2] / len)
                } else {
                    (0.0, 0.0, 1.0)
                };
                out.push_str(&format!(
                    "  facet normal {nx:.6} {ny:.6} {nz:.6}
    outer loop
      vertex {:.4} {:.4} {:.4}
      vertex {:.4} {:.4} {:.4}
      vertex {:.4} {:.4} {:.4}
    endloop
  endfacet
",
                    v0[0], v0[1], v0[2],
                    v1[0], v1[1], v1[2],
                    v2[0], v2[1], v2[2],
                ));
            }
            out.push_str(&format!("endsolid {slug}
"));
            let byte_size = out.len();
            Ok(ModelExportResult {
                filename: format!("{slug}.stl"),
                mime_type: "model/stl".into(),
                format,
                byte_size,
                triangle_count: built.mesh.triangles.len(),
                content: out,
            })
        }
        ModelExportFormat::Obj => {
            let mut out = String::with_capacity(built.mesh.vertices.len() * 32 + built.mesh.triangles.len() * 24 + 128);
            out.push_str(&format!(
                "# Super Forge 3D Workbench — Wavefront OBJ
# Scene: {} ({} parts, {} triangles, units: {})
o {slug}
",
                scene.name,
                built.telemetry.part_count,
                built.telemetry.triangle_count,
                scene.units,
            ));
            for v in &built.mesh.vertices {
                out.push_str(&format!("v {:.4} {:.4} {:.4}
", v[0], v[1], v[2]));
            }
            for &[i0, i1, i2] in &built.mesh.triangles {
                out.push_str(&format!("f {} {} {}
", i0 + 1, i1 + 1, i2 + 1));
            }
            let byte_size = out.len();
            Ok(ModelExportResult {
                filename: format!("{slug}.obj"),
                mime_type: "text/plain".into(),
                format,
                byte_size,
                triangle_count: built.mesh.triangles.len(),
                content: out,
            })
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn all_builtin_presets_build_watertight_meshes() {
        for preset in builtin_presets() {
            let built = build_scene_mesh(&preset).expect("preset should build");
            assert!(built.telemetry.vertex_count > 0, "preset {}", preset.id);
            assert!(built.telemetry.triangle_count > 0, "preset {}", preset.id);
            assert!(
                built.telemetry.is_watertight,
                "preset {} should be watertight (open_edges={}, degenerate={})",
                preset.id,
                built.telemetry.open_boundary_edges,
                built.telemetry.degenerate_triangles
            );
            assert!(built.telemetry.surface_area > 0.0);
            assert!(built.telemetry.volume_estimate > 0.0);
        }
    }

    #[test]
    fn cube_volume_and_surface_area_are_exact() {
        let scene = ModelScene {
            id: "unit-cube".into(),
            name: "10mm Cube".into(),
            description: "".into(),
            units: "mm".into(),
            parts: vec![ModelPart {
                id: "c1".into(),
                name: "Cube".into(),
                primitive: PrimitiveKind::Cube,
                position: Vec3::default(),
                rotation_deg: Vec3::default(),
                color: "#d97757".into(),
                params: ModelPartParams {
                    width: 10.0,
                    height: 10.0,
                    depth: 10.0,
                    ..Default::default()
                },
            }],
        };
        let built = build_scene_mesh(&scene).unwrap();
        assert_eq!(built.telemetry.vertex_count, 8);
        assert_eq!(built.telemetry.triangle_count, 12);
        assert!(built.telemetry.is_watertight);
        assert!((built.telemetry.surface_area - 600.0).abs() < 0.01);
        assert!((built.telemetry.volume_estimate - 1000.0).abs() < 0.01);
        assert!((built.telemetry.bounding_box.size.x - 10.0).abs() < 0.001);
    }

    #[test]
    fn exports_valid_stl_and_obj() {
        let scene = load_preset_scene("precision-gear").unwrap();
        let stl = export_scene_model(&scene, ModelExportFormat::StlAscii).unwrap();
        assert_eq!(stl.filename, "spur-gear-assembly.stl");
        assert!(stl.content.starts_with("solid spur-gear-assembly
"));
        assert!(stl.content.trim_end().ends_with("endsolid spur-gear-assembly"));
        assert!(stl.content.contains("facet normal "));
        assert!(stl.triangle_count > 100);

        let obj = export_scene_model(&scene, ModelExportFormat::Obj).unwrap();
        assert_eq!(obj.filename, "spur-gear-assembly.obj");
        assert!(obj.content.contains("o spur-gear-assembly
"));
        assert!(obj.content.contains("
v "));
        assert!(obj.content.contains("
f "));
    }

    #[test]
    fn rejects_empty_scene_and_invalid_dimensions() {
        let empty = ModelScene {
            id: "empty".into(),
            name: "Empty".into(),
            description: "".into(),
            units: "mm".into(),
            parts: vec![],
        };
        assert_eq!(build_scene_mesh(&empty), Err(Modeling3dError::EmptyScene));

        let bad = ModelScene {
            id: "bad".into(),
            name: "Bad".into(),
            description: "".into(),
            units: "mm".into(),
            parts: vec![ModelPart {
                id: "p1".into(),
                name: "ZeroCube".into(),
                primitive: PrimitiveKind::Cube,
                position: Vec3::default(),
                rotation_deg: Vec3::default(),
                color: "#fff".into(),
                params: ModelPartParams {
                    width: 0.0,
                    ..Default::default()
                },
            }],
        };
        assert_eq!(
            build_scene_mesh(&bad),
            Err(Modeling3dError::InvalidDimensions("ZeroCube".into()))
        );
    }
}

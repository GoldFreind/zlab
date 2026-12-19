"""Modular pure-bmesh Blender 5.3.1 procedural electronics library."""

import math
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Sequence, Tuple

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

from lab_shared_props import (
    create_bmesh_object,
    get_or_create_collection,
    ground_root_flush,
    link_to_collection,
    make_empty_pivot,
    make_pbr_material,
    pack_rgba_numpy_image,
)

# Color resistor bands (4-band code)
BAND_COLORS: Dict[str, Tuple[float, float, float]] = {
    "black": (0.04, 0.04, 0.05),
    "brown": (0.32, 0.14, 0.05),
    "red": (0.78, 0.07, 0.07),
    "orange": (0.88, 0.36, 0.04),
    "yellow": (0.90, 0.78, 0.08),
    "green": (0.08, 0.56, 0.18),
    "blue": (0.08, 0.28, 0.76),
    "violet": (0.48, 0.12, 0.68),
    "gray": (0.42, 0.44, 0.47),
    "white": (0.90, 0.91, 0.93),
    "gold": (0.82, 0.64, 0.20),
    "silver": (0.72, 0.75, 0.78),
}

# 7-segment bitmask: a, b, c, d, e, f, g
SEG7_MAP: Dict[str, Tuple[int, ...]] = {
    "0": (1, 1, 1, 1, 1, 1, 0),
    "1": (0, 1, 1, 0, 0, 0, 0),
    "2": (1, 1, 0, 1, 1, 0, 1),
    "3": (1, 1, 1, 1, 0, 0, 1),
    "4": (0, 1, 1, 0, 0, 1, 1),
    "5": (1, 0, 1, 1, 0, 1, 1),
    "6": (1, 0, 1, 1, 1, 1, 1),
    "7": (1, 1, 1, 0, 0, 0, 0),
    "8": (1, 1, 1, 1, 1, 1, 1),
    "9": (1, 1, 1, 1, 0, 1, 1),
    "-": (0, 0, 0, 0, 0, 0, 1),
    " ": (0, 0, 0, 0, 0, 0, 0),
}


@dataclass
class ComponentRig:
    """Returned handle for every modular electronics assembly."""

    root: bpy.types.Object
    terminals: Dict[str, Tuple[float, float, float]] = field(default_factory=dict)
    interactive_nodes: List[Dict] = field(default_factory=list)
    emissive_materials: List[str] = field(default_factory=list)


def blender_to_three_vec(pt: Sequence[float]) -> List[float]:
    """Convert Blender (X, Y, Z) meter coordinates into exported Y-up glTF/Three.js (X, Z, -Y)."""
    return [round(float(pt[0]), 5), round(float(pt[2]), 5), round(float(-pt[1]), 5)]


def catmull_rom_chain(
    points: Sequence[Sequence[float]],
    samples_per_span: int = 10,
    min_z: Optional[float] = None,
) -> List[Vector]:
    """Evaluate a smooth Catmull-Rom curve passing through control points with optional min Z clamp."""
    pts = [Vector(p) for p in points]
    if len(pts) < 2:
        return pts
    out: List[Vector] = []
    padded = [pts[0]] + pts + [pts[-1]]
    for i in range(1, len(padded) - 2):
        p0, p1, p2, p3 = padded[i - 1], padded[i], padded[i + 1], padded[i + 2]
        for s in range(samples_per_span):
            t = s / samples_per_span
            t2 = t * t
            t3 = t2 * t
            v = 0.5 * (
                (2.0 * p1)
                + (-p0 + p2) * t
                + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
                + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
            )
            if min_z is not None and v.z < min_z:
                v.z = min_z
            out.append(v)
    last = pts[-1].copy()
    if min_z is not None and last.z < min_z:
        last.z = min_z
    out.append(last)
    return out


def _bm_add_box(bm: bmesh.types.BMesh, sx: float, sy: float, sz: float, center=(0.0, 0.0, 0.0), rot=(0.0, 0.0, 0.0), bevel: float = 0.0) -> None:
    sub = bmesh.new()
    bmesh.ops.create_cube(sub, size=1.0)
    bmesh.ops.scale(sub, vec=(sx, sy, sz), verts=sub.verts)
    if bevel > 0.0:
        bmesh.ops.bevel(sub, geom=list(sub.edges), offset=bevel, segments=2, affect="EDGES")
    mat = Matrix.Translation(Vector(center)) @ Euler(rot, "XYZ").to_matrix().to_4x4()
    bmesh.ops.transform(sub, matrix=mat, verts=sub.verts)
    _merge_bmesh(bm, sub)


def _bm_add_cyl(bm: bmesh.types.BMesh, r1: float, r2: float, depth: float, center=(0.0, 0.0, 0.0), rot=(0.0, 0.0, 0.0), segs: int = 24) -> None:
    sub = bmesh.new()
    bmesh.ops.create_cone(sub, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth)
    mat = Matrix.Translation(Vector(center)) @ Euler(rot, "XYZ").to_matrix().to_4x4()
    bmesh.ops.transform(sub, matrix=mat, verts=sub.verts)
    _merge_bmesh(bm, sub)


def _bm_add_lathe(bm: bmesh.types.BMesh, profile: Sequence[Tuple[float, float]], center=(0.0, 0.0, 0.0), rot=(0.0, 0.0, 0.0), segs: int = 24) -> None:
    sub = bmesh.new()
    verts = [sub.verts.new((r, 0.0, z)) for r, z in profile]
    for i in range(len(verts) - 1):
        sub.edges.new((verts[i], verts[i + 1]))
    bmesh.ops.spin(sub, geom=sub.verts[:] + sub.edges[:], cent=(0.0, 0.0, 0.0), axis=(0.0, 0.0, 1.0), angle=math.pi * 2.0, steps=segs)
    bmesh.ops.remove_doubles(sub, verts=sub.verts, dist=1e-5)
    mat = Matrix.Translation(Vector(center)) @ Euler(rot, "XYZ").to_matrix().to_4x4()
    bmesh.ops.transform(sub, matrix=mat, verts=sub.verts)
    _merge_bmesh(bm, sub)


def _bm_add_tube(bm: bmesh.types.BMesh, points: Sequence[Vector], radius: float, segs: int = 8, closed: bool = False) -> None:
    """Pure-bmesh swept circular tube along polyline `points`."""
    n = len(points)
    if n < 2:
        return
    rings: List[List[bmesh.types.BMVert]] = []
    prev_n: Optional[Vector] = None
    for i, p in enumerate(points):
        if closed:
            tangent = (points[(i + 1) % n] - points[(i - 1) % n]).normalized()
        elif i == 0:
            tangent = (points[1] - points[0]).normalized()
        elif i == n - 1:
            tangent = (points[-1] - points[-2]).normalized()
        else:
            tangent = (points[i + 1] - points[i - 1]).normalized()

        if tangent.length < 1e-6:
            tangent = Vector((0.0, 0.0, 1.0))

        if prev_n is None:
            up = Vector((0.0, 0.0, 1.0)) if abs(tangent.z) < 0.92 else Vector((1.0, 0.0, 0.0))
            n_vec = tangent.cross(up).normalized()
        else:
            n_vec = (prev_n - tangent * prev_n.dot(tangent))
            if n_vec.length < 1e-5:
                up = Vector((0.0, 0.0, 1.0)) if abs(tangent.z) < 0.92 else Vector((1.0, 0.0, 0.0))
                n_vec = tangent.cross(up).normalized()
            else:
                n_vec.normalize()
        prev_n = n_vec
        b_vec = tangent.cross(n_vec).normalized()

        ring = []
        for k in range(segs):
            ang = (k / segs) * math.pi * 2.0
            vpos = p + (n_vec * math.cos(ang) + b_vec * math.sin(ang)) * radius
            ring.append(bm.verts.new(vpos))
        rings.append(ring)

    ring_count = len(rings)
    limit = ring_count if closed else ring_count - 1
    for i in range(limit):
        rA = rings[i]
        rB = rings[(i + 1) % ring_count]
        for k in range(segs):
            nk = (k + 1) % segs
            bm.faces.new((rA[k], rA[nk], rB[nk], rB[k]))
    if not closed:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])


def _merge_bmesh(dst: bmesh.types.BMesh, src: bmesh.types.BMesh) -> None:
    tmp_mesh = bpy.data.meshes.new("_tmp_merge")
    src.to_mesh(tmp_mesh)
    src.free()
    dst.from_mesh(tmp_mesh)
    bpy.data.meshes.remove(tmp_mesh)


def _add_banana_post(bm_collar: bmesh.types.BMesh, bm_socket: bmesh.types.BMesh, x: float, y: float, z_base: float, rot=(0.0, 0.0, 0.0)) -> Vector:
    """Create 4 mm knurled banana binding post + inner brass socket; return socket entry point."""
    mat = Matrix.Translation(Vector((x, y, z_base))) @ Euler(rot, "XYZ").to_matrix().to_4x4()
    _bm_add_cyl(bm_collar, 0.0068, 0.0062, 0.014, center=tuple(mat @ Vector((0, 0, 0.007))), rot=rot, segs=16)
    _bm_add_cyl(bm_socket, 0.0034, 0.0034, 0.016, center=tuple(mat @ Vector((0, 0, 0.009))), rot=rot, segs=14)
    return mat @ Vector((0, 0, 0.016))


def _make_7seg_texture(name: str, text: str) -> bpy.types.Image:
    """Pure-numpy 7-segment red LED display image packed cleanly into GLB."""
    w, h = 256, 96
    rgba = np.zeros((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = (0.04, 0.02, 0.02)
    rgba[:, :, 3] = 1.0

    # Faint bezel inner border
    rgba[4:h-4, 4:8, :3] = (0.12, 0.03, 0.03)
    rgba[4:h-4, w-8:w-4, :3] = (0.12, 0.03, 0.03)
    rgba[4:8, 4:w-4, :3] = (0.12, 0.03, 0.03)
    rgba[h-8:h-4, 4:w-4, :3] = (0.12, 0.03, 0.03)

    # Render up to 4 characters + decimal point
    clean_chars = []
    dot_after = set()
    for ch in text:
        if ch == "." and clean_chars:
            dot_after.add(len(clean_chars) - 1)
        elif ch in SEG7_MAP:
            clean_chars.append(ch)
    clean_chars = clean_chars[:4]

    lit = np.array([1.0, 0.14, 0.10], dtype=np.float32)
    dim = np.array([0.14, 0.03, 0.03], dtype=np.float32)
    dx_step = 52
    x0 = 26
    for idx, ch in enumerate(clean_chars):
        ox = x0 + idx * dx_step
        oy = 18
        sw, sh = 30, 60
        segs = SEG7_MAP[ch]
        rects = [
            (ox + 4, oy, ox + sw - 4, oy + 6),             # a
            (ox + sw - 6, oy + 4, ox + sw, oy + sh // 2),  # b
            (ox + sw - 6, oy + sh // 2, ox + sw, oy + sh - 4),  # c
            (ox + 4, oy + sh - 6, ox + sw - 4, oy + sh),   # d
            (ox, oy + sh // 2, ox + 6, oy + sh - 4),       # e
            (ox, oy + 4, ox + 6, oy + sh // 2),            # f
            (ox + 4, oy + sh // 2 - 3, ox + sw - 4, oy + sh // 2 + 3),  # g
        ]
        for s_on, (x1, y1, x2, y2) in zip(segs, rects):
            rgba[y1:y2, x1:x2, :3] = lit if s_on else dim
        if idx in dot_after:
            rgba[oy + sh - 7:oy + sh, ox + sw + 4:ox + sw + 11, :3] = lit

    return pack_rgba_numpy_image(name, rgba)


def _make_meter_dial_texture(name: str, unit_lbl: str, max_val: float, center_zero: bool, accent: Tuple[float, float, float]) -> bpy.types.Image:
    """Pure-numpy warm-white anti-parallax dual-tier meter scale texture."""
    w, h = 512, 320
    rgba = np.zeros((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = (0.95, 0.94, 0.89)
    rgba[:, :, 3] = 1.0

    yy, xx = np.mgrid[0:h, 0:w]
    cx, cy = w * 0.5, h * 0.92
    dx = xx - cx
    dy = cy - yy
    dist = np.hypot(dx, dy)
    ang = np.arctan2(dy, dx)  # pi/2 straight up; sweep ~ 40 deg .. 140 deg
    ang_deg = np.degrees(ang)

    # Anti-parallax silver mirror arc band
    mirror_mask = (dist >= 145) & (dist <= 165) & (ang_deg >= 38) & (ang_deg <= 142)
    rgba[mirror_mask, :3] = (0.76, 0.79, 0.82)

    # Main scale arc ring
    arc_mask = (dist >= 205) & (dist <= 210) & (ang_deg >= 40) & (ang_deg <= 140)
    rgba[arc_mask, :3] = (0.10, 0.12, 0.15)

    # Dual-tier radial ticks (major every 10 deg, minor every 2 deg)
    in_sweep = (ang_deg >= 40) & (ang_deg <= 140)
    for t_idx in range(51):
        a_deg = 40.0 + t_idx * 2.0
        a_rad = math.radians(a_deg)
        is_major = (t_idx % 5) == 0
        r_in = 188.0 if is_major else 198.0
        r_out = 216.0 if is_major else 210.0
        thick = 2.0 if is_major else 1.0
        px_v = np.abs((xx - cx) * math.sin(a_rad) - (cy - yy) * math.cos(a_rad))
        pr_v = (xx - cx) * math.cos(a_rad) + (cy - yy) * math.sin(a_rad)
        tick = (px_v <= thick) & (pr_v >= r_in) & (pr_v <= r_out)
        rgba[tick, :3] = accent if (center_zero and t_idx == 25) else (0.12, 0.14, 0.18)

    # Center jewel badge and lower accent banner
    jewel = dist <= 16
    rgba[jewel, :3] = (0.16, 0.18, 0.22)
    banner = (yy >= h - 42) & (xx >= 30) & (xx <= w - 30)
    rgba[banner, :3] = accent

    return pack_rgba_numpy_image(name, rgba)


def _make_scope_idle_texture(name: str = "Tex_Scope_Idle") -> bpy.types.Image:
    """Default 8x10 graticule texture baked as fallback before Three.js CanvasTexture attaches."""
    w, h = 512, 384
    rgba = np.zeros((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = (0.02, 0.08, 0.09)
    rgba[:, :, 3] = 1.0
    for i in range(11):
        x = min(w - 1, int(i * (w - 1) / 10))
        rgba[:, max(0, x - 1):min(w, x + 1), :3] = (0.08, 0.26, 0.24)
    for j in range(9):
        y = min(h - 1, int(j * (h - 1) / 8))
        rgba[max(0, y - 1):min(h, y + 1), :, :3] = (0.08, 0.26, 0.24)
    return pack_rgba_numpy_image(name, rgba)


def _shared_electronics_mats():
    return {
        "slate": make_pbr_material("Elec_SlateBase", (0.12, 0.15, 0.20), metallic=0.10, roughness=0.58),
        "matte_black": make_pbr_material("Elec_MatteBlack", (0.08, 0.09, 0.12), metallic=0.12, roughness=0.52),
        "gloss_black": make_pbr_material("Elec_GlossBlack", (0.04, 0.05, 0.07), metallic=0.10, roughness=0.16),
        "rubber": make_pbr_material("Elec_RubberFoot", (0.06, 0.06, 0.07), metallic=0.0, roughness=0.88),
        "alum": make_pbr_material("Elec_BrushedAlum", (0.72, 0.76, 0.80), metallic=0.88, roughness=0.26),
        "steel": make_pbr_material("Elec_Steel", (0.80, 0.83, 0.86), metallic=0.92, roughness=0.18),
        "brass": make_pbr_material("Elec_Brass", (0.84, 0.64, 0.22), metallic=0.90, roughness=0.22),
        "copper": make_pbr_material("Elec_Copper", (0.78, 0.42, 0.18), metallic=0.90, roughness=0.24),
        "red_plastic": make_pbr_material("Elec_RedPost", (0.82, 0.10, 0.12), metallic=0.05, roughness=0.34),
        "black_plastic": make_pbr_material("Elec_BlackPost", (0.10, 0.11, 0.13), metallic=0.05, roughness=0.36),
        "blue_accent": make_pbr_material("Elec_BlueAccent", (0.06, 0.34, 0.78), metallic=0.10, roughness=0.32),
        "green_accent": make_pbr_material("Elec_EmeraldAccent", (0.05, 0.56, 0.34), metallic=0.10, roughness=0.32),
        "needle_red": make_pbr_material("Elec_NeedleRed", (0.90, 0.12, 0.10), metallic=0.0, roughness=0.28),
        "glass": make_pbr_material("Glass_Clear_Elec", (0.84, 0.94, 0.99), metallic=0.0, roughness=0.05, alpha=0.24, ior=1.48),
        "tan_ceramic": make_pbr_material("Elec_ResTan", (0.78, 0.66, 0.46), metallic=0.0, roughness=0.45),
        "silver_band": make_pbr_material("Elec_Silver", (0.76, 0.79, 0.82), metallic=0.86, roughness=0.22),
    }


def build_polarity_symbol(
    name: str,
    symbol: str,
    location: Tuple[float, float, float],
    col: Optional[bpy.types.Collection] = None,
    parent: Optional[bpy.types.Object] = None,
) -> bpy.types.Object:
    """Create crisp font-independent geometric `+`, `-`, or `ground` symbol."""
    mats = _shared_electronics_mats()
    bm = bmesh.new()
    if symbol == "+":
        _bm_add_box(bm, 0.011, 0.0024, 0.0014)
        _bm_add_box(bm, 0.0024, 0.011, 0.0014)
        mat = mats["red_plastic"]
    elif symbol == "-":
        _bm_add_box(bm, 0.011, 0.0024, 0.0014)
        mat = mats["black_plastic"]
    else:
        _bm_add_box(bm, 0.0018, 0.008, 0.0014, center=(0, 0.004, 0))
        _bm_add_box(bm, 0.013, 0.0018, 0.0014, center=(0, 0.0, 0))
        _bm_add_box(bm, 0.0085, 0.0018, 0.0014, center=(0, -0.0035, 0))
        _bm_add_box(bm, 0.0045, 0.0018, 0.0014, center=(0, -0.007, 0))
        mat = mats["steel"]
    return create_bmesh_object(name, bm, mat=mat, location=location, col=col, parent=parent)


def build_battery(name: str = "Battery", location=(0.0, 0.0, 0.0), rot_z: float = 0.0, col=None) -> ComponentRig:
    """1. Cylindrical battery (copper-bronze + cap, glossy black cell) on low slate cradle with 4 mm terminals."""
    mats = _shared_electronics_mats()
    root = make_empty_pivot(name, location, col)
    root.rotation_euler.z = rot_z

    bm_base = bmesh.new()
    _bm_add_box(bm_base, 0.098, 0.056, 0.010, center=(0, 0, 0.005), bevel=0.0018)
    create_bmesh_object(f"{name}_Cradle", bm_base, mats["slate"], col=col, parent=root)

    # Cell along X: positive cap at +X
    bm_body = bmesh.new()
    _bm_add_cyl(bm_body, 0.017, 0.017, 0.044, center=(-0.010, 0, 0.028), rot=(0, math.pi / 2, 0), segs=28)
    create_bmesh_object(f"{name}_CellBlack", bm_body, mats["gloss_black"], col=col, parent=root)

    bm_cap = bmesh.new()
    _bm_add_cyl(bm_cap, 0.0172, 0.0172, 0.016, center=(0.020, 0, 0.028), rot=(0, math.pi / 2, 0), segs=28)
    _bm_add_cyl(bm_cap, 0.006, 0.006, 0.005, center=(0.030, 0, 0.028), rot=(0, math.pi / 2, 0), segs=18)
    create_bmesh_object(f"{name}_CopperCap", bm_cap, mats["copper"], col=col, parent=root)

    bm_tabs = bmesh.new()
    bm_sock = bmesh.new()
    _bm_add_box(bm_tabs, 0.003, 0.014, 0.024, center=(-0.034, 0, 0.020))
    _bm_add_box(bm_tabs, 0.003, 0.014, 0.024, center=(0.034, 0, 0.020))
    bm_red, bm_blk = bmesh.new(), bmesh.new()
    p_pos = _add_banana_post(bm_red, bm_sock, 0.039, 0.018, 0.010)
    p_neg = _add_banana_post(bm_blk, bm_sock, -0.039, 0.018, 0.010)
    create_bmesh_object(f"{name}_Tabs", bm_tabs, mats["brass"], col=col, parent=root)
    create_bmesh_object(f"{name}_PostPos", bm_red, mats["red_plastic"], col=col, parent=root)
    create_bmesh_object(f"{name}_PostNeg", bm_blk, mats["black_plastic"], col=col, parent=root)
    create_bmesh_object(f"{name}_Sockets", bm_sock, mats["brass"], col=col, parent=root)
    build_polarity_symbol(f"{name}_PlusSign", "+", (0.039, -0.016, 0.011), col=col, parent=root)
    build_polarity_symbol(f"{name}_MinusSign", "-", (-0.039, -0.016, 0.011), col=col, parent=root)

    ground_root_flush(root, 0.0)
    mw = root.matrix_world
    return ComponentRig(
        root=root,
        terminals={"pos": tuple(mw @ p_pos), "neg": tuple(mw @ p_neg)},
    )


def build_dc_power_supply(name: str = "DC_Supply", voltage_text: str = "6.0", location=(0.0, 0.0, 0.0), rot_z: float = 0.0, col=None) -> ComponentRig:
    """2. Benchtop DC supply on 4 rubber feet, numpy 7-seg LED texture, rotating knob & 4 mm terminals."""
    mats = _shared_electronics_mats()
    root = make_empty_pivot(name, location, col)
    root.rotation_euler.z = rot_z

    bm_feet = bmesh.new()
    for fx in (-0.072, 0.072):
        for fy in (-0.052, 0.052):
            _bm_add_cyl(bm_feet, 0.008, 0.009, 0.008, center=(fx, fy, 0.004), segs=16)
    create_bmesh_object(f"{name}_Feet", bm_feet, mats["rubber"], col=col, parent=root)

    bm_case = bmesh.new()
    _bm_add_box(bm_case, 0.175, 0.130, 0.105, center=(0, 0.005, 0.060), bevel=0.004)
    create_bmesh_object(f"{name}_Chassis", bm_case, mats["slate"], col=col, parent=root)

    bm_panel = bmesh.new()
    _bm_add_box(bm_panel, 0.165, 0.010, 0.092, center=(0, -0.058, 0.060), rot=(-0.18, 0, 0), bevel=0.002)
    create_bmesh_object(f"{name}_Panel", bm_panel, mats["matte_black"], col=col, parent=root)

    # LED Display quad facing -Y
    led_img = _make_7seg_texture(f"Tex_7Seg_{name}_{voltage_text}", voltage_text)
    led_mat = make_pbr_material(
        f"Mat_7Seg_{name}",
        (1.0, 1.0, 1.0),
        roughness=0.2,
        emission=(0.95, 0.16, 0.12),
        emission_strength=0.45,
        packed_image=led_img,
    )
    bm_led = bmesh.new()
    lw, lh = 0.064, 0.026
    verts = [
        bm_led.verts.new((-lw / 2, 0, -lh / 2)),
        bm_led.verts.new((lw / 2, 0, -lh / 2)),
        bm_led.verts.new((lw / 2, 0, lh / 2)),
        bm_led.verts.new((-lw / 2, 0, lh / 2)),
    ]
    face = bm_led.faces.new(verts)
    uv_layer = bm_led.loops.layers.uv.new("UVMap")
    uvs = [(0, 0), (1, 0), (1, 1), (0, 1)]
    for loop, uv in zip(face.loops, uvs):
        loop[uv_layer].uv = uv
    create_bmesh_object(
        f"{name}_LEDDisplay",
        bm_led,
        led_mat,
        location=(-0.032, -0.066, 0.078),
        rotation=(-0.18, 0, 0),
        col=col,
        parent=root,
        split_angle_deg=None,
    )

    # Rotating Voltage Knob (origin centered at shaft)
    knob_piv = make_empty_pivot("PowerSupply_G_Knob", (0.042, -0.063, 0.076), col)
    knob_piv.parent = root
    bm_knob = bmesh.new()
    _bm_add_cyl(bm_knob, 0.014, 0.012, 0.016, center=(0, -0.008, 0), rot=(math.pi / 2, 0, 0), segs=24)
    _bm_add_box(bm_knob, 0.003, 0.017, 0.006, center=(0, -0.009, 0.007))
    create_bmesh_object("PowerSupply_G_Knob_Mesh", bm_knob, mats["alum"], col=col, parent=knob_piv)

    # Red rocker switch
    bm_sw = bmesh.new()
    _bm_add_box(bm_sw, 0.014, 0.010, 0.020, center=(-0.058, -0.064, 0.035), rot=(-0.18, 0, 0))
    create_bmesh_object(f"{name}_PowerSwitch", bm_sw, mats["red_plastic"], col=col, parent=root)

    # Banana terminals (- black left, + red right)
    bm_blk, bm_red, bm_sock = bmesh.new(), bmesh.new(), bmesh.new()
    p_neg = _add_banana_post(bm_blk, bm_sock, -0.018, -0.064, 0.032, rot=(math.pi / 2 - 0.18, 0, 0))
    p_pos = _add_banana_post(bm_red, bm_sock, 0.038, -0.064, 0.032, rot=(math.pi / 2 - 0.18, 0, 0))
    create_bmesh_object(f"{name}_PostNeg", bm_blk, mats["black_plastic"], col=col, parent=root)
    create_bmesh_object(f"{name}_PostPos", bm_red, mats["red_plastic"], col=col, parent=root)
    create_bmesh_object(f"{name}_Sockets", bm_sock, mats["brass"], col=col, parent=root)

    ground_root_flush(root, 0.0)
    mw = root.matrix_world
    return ComponentRig(
        root=root,
        terminals={"pos": tuple(mw @ p_pos), "neg": tuple(mw @ p_neg)},
        interactive_nodes=[{"name": "PowerSupply_G_Knob", "axis": "z", "min": -2.2, "max": 2.2}],
    )


def build_resistor(
    name: str = "Resistor_R",
    bands: Tuple[str, str, str, str] = ("brown", "black", "red", "gold"),
    location=(0.0, 0.0, 0.0),
    rot_z: float = 0.0,
    col=None,
) -> ComponentRig:
    """3. Dog-bone axial resistor with crisp color bands and 4 mm brass standoff sockets."""
    mats = _shared_electronics_mats()
    root = make_empty_pivot(name, location, col)
    root.rotation_euler.z = rot_z

    bm_base = bmesh.new()
    _bm_add_box(bm_base, 0.104, 0.044, 0.009, center=(0, 0, 0.0045), bevel=0.0015)
    create_bmesh_object(f"{name}_Base", bm_base, mats["slate"], col=col, parent=root)

    bm_body = bmesh.new()
    _bm_add_cyl(bm_body, 0.011, 0.011, 0.036, center=(0, 0, 0.030), rot=(0, math.pi / 2, 0), segs=24)
    _bm_add_cyl(bm_body, 0.013, 0.013, 0.008, center=(-0.015, 0, 0.030), rot=(0, math.pi / 2, 0), segs=24)
    _bm_add_cyl(bm_body, 0.013, 0.013, 0.008, center=(0.015, 0, 0.030), rot=(0, math.pi / 2, 0), segs=24)
    create_bmesh_object(f"{name}_Body", bm_body, mats["tan_ceramic"], col=col, parent=root)

    for bi, bx in enumerate((-0.010, -0.004, 0.002, 0.010)):
        b_key = bands[bi] if bi < len(bands) else "gold"
        b_mat = make_pbr_material(f"Elec_Band_{b_key}", BAND_COLORS.get(b_key, (0.8, 0.6, 0.2)), roughness=0.32)
        bm_band = bmesh.new()
        _bm_add_cyl(bm_band, 0.0114, 0.0114, 0.0034, center=(bx, 0, 0.030), rot=(0, math.pi / 2, 0), segs=24)
        create_bmesh_object(f"{name}_Band_{bi}", bm_band, b_mat, col=col, parent=root, split_angle_deg=None)

    bm_leads = bmesh.new()
    _bm_add_cyl(bm_leads, 0.0022, 0.0022, 0.082, center=(0, 0, 0.030), rot=(0, math.pi / 2, 0), segs=12)
    _bm_add_cyl(bm_leads, 0.0022, 0.0022, 0.020, center=(-0.039, 0, 0.020), segs=12)
    _bm_add_cyl(bm_leads, 0.0022, 0.0022, 0.020, center=(0.039, 0, 0.020), segs=12)
    create_bmesh_object(f"{name}_Leads", bm_leads, mats["steel"], col=col, parent=root)

    bm_post, bm_sock = bmesh.new(), bmesh.new()
    p_a = _add_banana_post(bm_post, bm_sock, -0.039, 0, 0.009)
    p_b = _add_banana_post(bm_post, bm_sock, 0.039, 0, 0.009)
    create_bmesh_object(f"{name}_Posts", bm_post, mats["blue_accent"], col=col, parent=root)
    create_bmesh_object(f"{name}_Sockets", bm_sock, mats["brass"], col=col, parent=root)

    ground_root_flush(root, 0.0)
    mw = root.matrix_world
    return ComponentRig(root=root, terminals={"a": tuple(mw @ p_a), "b": tuple(mw @ p_b)})


def build_inductor(name: str = "Inductor_L", with_core: bool = True, location=(0.0, 0.0, 0.0), rot_z: float = 0.0, col=None) -> ComponentRig:
    """4. Ferrite spool coil (10 enameled copper turns) + separate sliding laminated steel Inductor_IronCore."""
    mats = _shared_electronics_mats()
    root = make_empty_pivot(name, location, col)
    root.rotation_euler.z = rot_z

    bm_base = bmesh.new()
    _bm_add_box(bm_base, 0.135, 0.072, 0.010, center=(0, 0, 0.005), bevel=0.002)
    create_bmesh_object(f"{name}_Base", bm_base, mats["slate"], col=col, parent=root)

    bm_spool = bmesh.new()
    _bm_add_cyl(bm_spool, 0.024, 0.024, 0.006, center=(-0.034, 0, 0.036), rot=(0, math.pi / 2, 0), segs=28)
    _bm_add_cyl(bm_spool, 0.024, 0.024, 0.006, center=(0.034, 0, 0.036), rot=(0, math.pi / 2, 0), segs=28)
    _bm_add_lathe(bm_spool, [(0.013, -0.033), (0.016, -0.033), (0.016, 0.033), (0.013, 0.033)], center=(0, 0, 0.036), rot=(0, math.pi / 2, 0), segs=24)
    create_bmesh_object(f"{name}_Spool", bm_spool, mats["matte_black"], col=col, parent=root)

    # 10 clean visible helical copper turns
    bm_coil = bmesh.new()
    coil_pts = []
    steps = 120
    for i in range(steps + 1):
        t = i / steps
        ang = t * 10.0 * math.pi * 2.0
        coil_pts.append(Vector((-0.028 + t * 0.056, 0.019 * math.cos(ang), 0.036 + 0.019 * math.sin(ang))))
    _bm_add_tube(bm_coil, coil_pts, radius=0.0024, segs=8, closed=False)
    create_bmesh_object(f"{name}_CopperWinding", bm_coil, mats["copper"], col=col, parent=root, split_angle_deg=None)

    bm_post, bm_sock = bmesh.new(), bmesh.new()
    p_a = _add_banana_post(bm_post, bm_sock, -0.052, -0.020, 0.010)
    p_b = _add_banana_post(bm_post, bm_sock, 0.052, -0.020, 0.010)
    create_bmesh_object(f"{name}_Posts", bm_post, mats["black_plastic"], col=col, parent=root)
    create_bmesh_object(f"{name}_Sockets", bm_sock, mats["brass"], col=col, parent=root)

    if with_core:
        core_piv = make_empty_pivot("Inductor_Core_Pivot", (0.0, 0.0, 0.036), col)
        core_piv.parent = root
        bm_core = bmesh.new()
        _bm_add_box(bm_core, 0.072, 0.019, 0.019, center=(0, 0, 0), bevel=0.001)
        create_bmesh_object("Inductor_IronCore", bm_core, mats["steel"], col=col, parent=core_piv)
        bm_hdl = bmesh.new()
        _bm_add_box(bm_hdl, 0.026, 0.024, 0.024, center=(0.048, 0, 0), bevel=0.003)
        create_bmesh_object("Inductor_IronCore_Handle", bm_hdl, mats["gloss_black"], col=col, parent=core_piv)

    ground_root_flush(root, 0.0)
    mw = root.matrix_world
    return ComponentRig(
        root=root,
        terminals={"a": tuple(mw @ p_a), "b": tuple(mw @ p_b)},
        interactive_nodes=[{"name": "Inductor_Core_Pivot", "axis": "x", "min": 0.0, "max": 0.08}],
    )


def build_capacitor(name: str = "Capacitor_C", location=(0.0, 0.0, 0.0), rot_z: float = 0.0, col=None) -> ComponentRig:
    """5. Horizontal glossy black electrolytic capacitor with crimped groove, gray negative stripe & 4 mm terminals."""
    mats = _shared_electronics_mats()
    root = make_empty_pivot(name, location, col)
    root.rotation_euler.z = rot_z

    bm_base = bmesh.new()
    _bm_add_box(bm_base, 0.118, 0.062, 0.010, center=(0, 0, 0.005), bevel=0.002)
    create_bmesh_object(f"{name}_Base", bm_base, mats["slate"], col=col, parent=root)

    # Lathe horizontal cylinder with crimped groove near negative (-X) end
    bm_can = bmesh.new()
    _bm_add_lathe(
        bm_can,
        [
            (0.0, -0.028),
            (0.018, -0.028),
            (0.018, -0.018),
            (0.0155, -0.015),
            (0.018, -0.012),
            (0.018, 0.028),
            (0.0, 0.028),
        ],
        center=(0, 0, 0.032),
        rot=(0, math.pi / 2, 0),
        segs=28,
    )
    create_bmesh_object(f"{name}_Body", bm_can, mats["gloss_black"], col=col, parent=root)

    bm_ends = bmesh.new()
    _bm_add_cyl(bm_ends, 0.0172, 0.0172, 0.002, center=(-0.0285, 0, 0.032), rot=(0, math.pi / 2, 0), segs=24)
    _bm_add_cyl(bm_ends, 0.0172, 0.0172, 0.002, center=(0.0285, 0, 0.032), rot=(0, math.pi / 2, 0), segs=24)
    _bm_add_box(bm_ends, 0.042, 0.006, 0.002, center=(0.0, -0.0175, 0.032), bevel=0.0006)  # silver polarity stripe + blank pill
    create_bmesh_object(f"{name}_EndDiscs", bm_ends, mats["silver_band"], col=col, parent=root)

    bm_leads = bmesh.new()
    _bm_add_cyl(bm_leads, 0.002, 0.002, 0.016, center=(-0.036, 0, 0.032), rot=(0, math.pi / 2, 0), segs=10)
    _bm_add_cyl(bm_leads, 0.002, 0.002, 0.016, center=(0.036, 0, 0.032), rot=(0, math.pi / 2, 0), segs=10)
    create_bmesh_object(f"{name}_Leads", bm_leads, mats["steel"], col=col, parent=root)

    bm_red, bm_blk, bm_sock = bmesh.new(), bmesh.new(), bmesh.new()
    p_pos = _add_banana_post(bm_red, bm_sock, 0.044, -0.018, 0.010)
    p_neg = _add_banana_post(bm_blk, bm_sock, -0.044, -0.018, 0.010)
    create_bmesh_object(f"{name}_PostPos", bm_red, mats["red_plastic"], col=col, parent=root)
    create_bmesh_object(f"{name}_PostNeg", bm_blk, mats["black_plastic"], col=col, parent=root)
    create_bmesh_object(f"{name}_Sockets", bm_sock, mats["brass"], col=col, parent=root)
    build_polarity_symbol(f"{name}_Plus", "+", (0.044, -0.029, 0.011), col=col, parent=root)
    build_polarity_symbol(f"{name}_Minus", "-", (-0.044, -0.029, 0.011), col=col, parent=root)

    ground_root_flush(root, 0.0)
    mw = root.matrix_world
    return ComponentRig(root=root, terminals={"pos": tuple(mw @ p_pos), "neg": tuple(mw @ p_neg)})


def build_cutaway_capacitor(name: str = "Cutaway_Capacitor", location=(0.0, 0.0, 0.0), rot_z: float = 0.0, col=None) -> ComponentRig:
    """6. Open cross-section parallel-plate capacitor with Cap_Plate_A, Cap_Plate_B, and transparent Cap_Dielectric."""
    mats = _shared_electronics_mats()
    root = make_empty_pivot(name, location, col)
    root.rotation_euler.z = rot_z

    bm_frame = bmesh.new()
    _bm_add_box(bm_frame, 0.140, 0.088, 0.010, center=(0, 0, 0.005), bevel=0.002)
    create_bmesh_object(f"{name}_Base", bm_frame, mats["slate"], col=col, parent=root)

    bm_a, bm_b = bmesh.new(), bmesh.new()
    _bm_add_box(bm_a, 0.007, 0.068, 0.064, center=(-0.032, 0, 0.042), bevel=0.001)
    _bm_add_box(bm_b, 0.007, 0.068, 0.064, center=(0.032, 0, 0.042), bevel=0.001)
    create_bmesh_object("Cap_Plate_A", bm_a, mats["copper"], col=col, parent=root)
    create_bmesh_object("Cap_Plate_B", bm_b, mats["alum"], col=col, parent=root)

    bm_diel = bmesh.new()
    _bm_add_box(bm_diel, 0.048, 0.064, 0.058, center=(0, 0, 0.042), bevel=0.001)
    create_bmesh_object("Cap_Dielectric", bm_diel, mats["glass"], col=col, parent=root, is_transparent=True)

    bm_red, bm_blk, bm_sock = bmesh.new(), bmesh.new(), bmesh.new()
    p_a = _add_banana_post(bm_red, bm_sock, -0.054, -0.026, 0.010)
    p_b = _add_banana_post(bm_blk, bm_sock, 0.054, -0.026, 0.010)
    create_bmesh_object(f"{name}_PostA", bm_red, mats["red_plastic"], col=col, parent=root)
    create_bmesh_object(f"{name}_PostB", bm_blk, mats["black_plastic"], col=col, parent=root)
    create_bmesh_object(f"{name}_Sockets", bm_sock, mats["brass"], col=col, parent=root)

    ground_root_flush(root, 0.0)
    mw = root.matrix_world
    return ComponentRig(root=root, terminals={"a": tuple(mw @ p_a), "b": tuple(mw @ p_b)})


def build_fuse(name: str = "Fuse", location=(0.0, 0.0, 0.0), rot_z: float = 0.0, col=None) -> ComponentRig:
    """7. Glass cartridge fuse (visible_shadow=False) with nickel end-cap clearance > glass radius."""
    mats = _shared_electronics_mats()
    root = make_empty_pivot(name, location, col)
    root.rotation_euler.z = rot_z

    bm_base = bmesh.new()
    _bm_add_box(bm_base, 0.095, 0.042, 0.009, center=(0, 0, 0.0045), bevel=0.0015)
    create_bmesh_object(f"{name}_Base", bm_base, mats["slate"], col=col, parent=root)

    # Thick glass sleeve radius=0.008; brushed nickel end-cap radius=0.0094 (>0.008, zero clipping)
    bm_glass = bmesh.new()
    _bm_add_cyl(bm_glass, 0.0080, 0.0080, 0.038, center=(0, 0, 0.026), rot=(0, math.pi / 2, 0), segs=24)
    create_bmesh_object(f"{name}_GlassTube", bm_glass, mats["glass"], col=col, parent=root, is_transparent=True, split_angle_deg=None)

    bm_wire = bmesh.new()
    _bm_add_cyl(bm_wire, 0.0009, 0.0009, 0.034, center=(0, 0, 0.026), rot=(0, math.pi / 2, 0), segs=8)
    create_bmesh_object(f"{name}_Filament", bm_wire, mats["copper"], col=col, parent=root)

    bm_caps = bmesh.new()
    _bm_add_cyl(bm_caps, 0.0094, 0.0094, 0.009, center=(-0.019, 0, 0.026), rot=(0, math.pi / 2, 0), segs=24)
    _bm_add_cyl(bm_caps, 0.0094, 0.0094, 0.009, center=(0.019, 0, 0.026), rot=(0, math.pi / 2, 0), segs=24)
    create_bmesh_object(f"{name}_NickelCaps", bm_caps, mats["steel"], col=col, parent=root)

    bm_clips, bm_post, bm_sock = bmesh.new(), bmesh.new(), bmesh.new()
    _bm_add_box(bm_clips, 0.005, 0.018, 0.020, center=(-0.020, 0, 0.018))
    _bm_add_box(bm_clips, 0.005, 0.018, 0.020, center=(0.020, 0, 0.018))
    p_a = _add_banana_post(bm_post, bm_sock, -0.035, 0, 0.009)
    p_b = _add_banana_post(bm_post, bm_sock, 0.035, 0, 0.009)
    create_bmesh_object(f"{name}_Clips", bm_clips, mats["brass"], col=col, parent=root)
    create_bmesh_object(f"{name}_Posts", bm_post, mats["black_plastic"], col=col, parent=root)
    create_bmesh_object(f"{name}_Sockets", bm_sock, mats["brass"], col=col, parent=root)

    ground_root_flush(root, 0.0)
    mw = root.matrix_world
    return ComponentRig(root=root, terminals={"a": tuple(mw @ p_a), "b": tuple(mw @ p_b)})


def build_toggle_switch(name: str = "Toggle_Switch", location=(0.0, 0.0, 0.0), rot_z: float = 0.0, col=None) -> ComponentRig:
    """8. Single-pole toggle switch K with separate pivoting Switch_ChromeLever."""
    mats = _shared_electronics_mats()
    root = make_empty_pivot(name, location, col)
    root.rotation_euler.z = rot_z

    bm_base = bmesh.new()
    _bm_add_box(bm_base, 0.088, 0.056, 0.012, center=(0, 0, 0.006), bevel=0.002)
    create_bmesh_object(f"{name}_Base", bm_base, mats["slate"], col=col, parent=root)

    bm_flange = bmesh.new()
    _bm_add_box(bm_flange, 0.034, 0.034, 0.003, center=(0, 0, 0.0135), bevel=0.0005)
    _bm_add_cyl(bm_flange, 0.009, 0.009, 0.005, center=(0, 0, 0.017), segs=6)  # hex nut
    _bm_add_cyl(bm_flange, 0.0065, 0.0065, 0.008, center=(0, 0, 0.022), segs=18)
    create_bmesh_object(f"{name}_Flange", bm_flange, mats["steel"], col=col, parent=root)

    # Pivoting chrome lever centered at socket pivot (0, 0, 0.024)
    sw_piv = make_empty_pivot("Switch_Pivot", (0.0, 0.0, 0.024), col)
    sw_piv.parent = root
    bm_lever = bmesh.new()
    _bm_add_cyl(bm_lever, 0.0032, 0.0052, 0.028, center=(0, 0, 0.014), segs=16)
    create_bmesh_object("Switch_ChromeLever", bm_lever, mats["steel"], col=col, parent=sw_piv)

    bm_post, bm_sock = bmesh.new(), bmesh.new()
    p_a = _add_banana_post(bm_post, bm_sock, -0.031, -0.016, 0.012)
    p_b = _add_banana_post(bm_post, bm_sock, 0.031, -0.016, 0.012)
    create_bmesh_object(f"{name}_Posts", bm_post, mats["red_plastic"], col=col, parent=root)
    create_bmesh_object(f"{name}_Sockets", bm_sock, mats["brass"], col=col, parent=root)

    ground_root_flush(root, 0.0)
    mw = root.matrix_world
    return ComponentRig(
        root=root,
        terminals={"a": tuple(mw @ p_a), "b": tuple(mw @ p_b)},
        interactive_nodes=[{"name": "Switch_Pivot", "axis": "y", "min": -0.45, "max": 0.45}],
    )


def build_spdt_switch(name: str = "SPDT_Switch", location=(0.0, 0.0, 0.0), rot_z: float = 0.0, col=None) -> ComponentRig:
    """9. 2-way commutator switch K (terminals 1 charge, 0 open, 2 discharge, common C)."""
    mats = _shared_electronics_mats()
    root = make_empty_pivot(name, location, col)
    root.rotation_euler.z = rot_z

    bm_base = bmesh.new()
    _bm_add_box(bm_base, 0.110, 0.072, 0.012, center=(0, 0, 0.006), bevel=0.002)
    create_bmesh_object(f"{name}_Base", bm_base, mats["slate"], col=col, parent=root)

    bm_pin = bmesh.new()
    _bm_add_cyl(bm_pin, 0.007, 0.007, 0.014, center=(0, -0.012, 0.018), segs=16)
    create_bmesh_object(f"{name}_HingeHub", bm_pin, mats["brass"], col=col, parent=root)

    sw_piv = make_empty_pivot("Switch_SPDT_Pivot", (0.0, -0.012, 0.025), col)
    sw_piv.parent = root
    bm_lever = bmesh.new()
    _bm_add_box(bm_lever, 0.006, 0.036, 0.004, center=(0, 0.018, 0.002))
    _bm_add_cyl(bm_lever, 0.006, 0.005, 0.016, center=(0, 0.036, 0.008), segs=16)
    create_bmesh_object("Switch_SPDT_Lever", bm_lever, mats["red_plastic"], col=col, parent=sw_piv)

    bm_r, bm_b, bm_sock = bmesh.new(), bmesh.new(), bmesh.new()
    p_1 = _add_banana_post(bm_r, bm_sock, -0.036, 0.022, 0.012)
    p_2 = _add_banana_post(bm_b, bm_sock, 0.036, 0.022, 0.012)
    p_c = _add_banana_post(bm_r, bm_sock, 0.0, -0.024, 0.012)
    create_bmesh_object(f"{name}_Post1C", bm_r, mats["red_plastic"], col=col, parent=root)
    create_bmesh_object(f"{name}_Post2", bm_b, mats["black_plastic"], col=col, parent=root)
    create_bmesh_object(f"{name}_Sockets", bm_sock, mats["brass"], col=col, parent=root)

    ground_root_flush(root, 0.0)
    mw = root.matrix_world
    return ComponentRig(
        root=root,
        terminals={"t1": tuple(mw @ p_1), "t2": tuple(mw @ p_2), "c": tuple(mw @ p_c)},
        interactive_nodes=[{"name": "Switch_SPDT_Pivot", "axis": "z", "min": -0.65, "max": 0.65}],
    )


def build_diode(name: str = "Diode_Module", location=(0.0, 0.0, 0.0), rot_z: float = 0.0, col=None) -> ComponentRig:
    """10. Axial freewheeling diode with crisp silver-gray cathode band (A -> K clarity)."""
    mats = _shared_electronics_mats()
    root = make_empty_pivot(name, location, col)
    root.rotation_euler.z = rot_z

    bm_base = bmesh.new()
    _bm_add_box(bm_base, 0.094, 0.042, 0.009, center=(0, 0, 0.0045), bevel=0.0015)
    create_bmesh_object(f"{name}_Base", bm_base, mats["slate"], col=col, parent=root)

    bm_body = bmesh.new()
    _bm_add_cyl(bm_body, 0.010, 0.010, 0.030, center=(0, 0, 0.028), rot=(0, math.pi / 2, 0), segs=24)
    create_bmesh_object(f"{name}_Epoxy", bm_body, mats["gloss_black"], col=col, parent=root)

    bm_band = bmesh.new()
    _bm_add_cyl(bm_band, 0.0103, 0.0103, 0.006, center=(0.009, 0, 0.028), rot=(0, math.pi / 2, 0), segs=24)
    create_bmesh_object(f"{name}_CathodeBand", bm_band, mats["silver_band"], col=col, parent=root, split_angle_deg=None)

    bm_leads = bmesh.new()
    _bm_add_cyl(bm_leads, 0.002, 0.002, 0.078, center=(0, 0, 0.028), rot=(0, math.pi / 2, 0), segs=12)
    create_bmesh_object(f"{name}_Leads", bm_leads, mats["steel"], col=col, parent=root)

    bm_b, bm_r, bm_sock = bmesh.new(), bmesh.new(), bmesh.new()
    p_a = _add_banana_post(bm_b, bm_sock, -0.036, 0, 0.009)
    p_k = _add_banana_post(bm_r, bm_sock, 0.036, 0, 0.009)
    create_bmesh_object(f"{name}_PostAnode", bm_b, mats["black_plastic"], col=col, parent=root)
    create_bmesh_object(f"{name}_PostCathode", bm_r, mats["red_plastic"], col=col, parent=root)
    create_bmesh_object(f"{name}_Sockets", bm_sock, mats["brass"], col=col, parent=root)

    ground_root_flush(root, 0.0)
    mw = root.matrix_world
    return ComponentRig(root=root, terminals={"anode": tuple(mw @ p_a), "cathode": tuple(mw @ p_k)})


def build_lamp(name: str = "Lamp_L1", label: str = "L1", location=(0.0, 0.0, 0.0), rot_z: float = 0.0, col=None) -> ComponentRig:
    """11. E10 incandescent bulb on slate cradle with dedicated emissive `{label}_Filament` & transparent globe."""
    mats = _shared_electronics_mats()
    root = make_empty_pivot(name, location, col)
    root.rotation_euler.z = rot_z

    bm_base = bmesh.new()
    _bm_add_box(bm_base, 0.088, 0.062, 0.011, center=(0, 0, 0.0055), bevel=0.002)
    create_bmesh_object(f"{label}_Base", bm_base, mats["slate"], col=col, parent=root)

    bm_sock_e10 = bmesh.new()
    _bm_add_cyl(bm_sock_e10, 0.014, 0.014, 0.018, center=(0, 0, 0.020), segs=24)
    create_bmesh_object(f"{label}_E10Holder", bm_sock_e10, mats["brass"], col=col, parent=root)

    # Coiled tungsten filament with dedicated emissive material `Mat_Filament_{label}`
    fil_mat_name = f"Mat_Filament_{label}"
    fil_mat = make_pbr_material(
        fil_mat_name,
        (0.32, 0.25, 0.14),
        metallic=0.7,
        roughness=0.25,
        emission=(1.0, 0.72, 0.24),
        emission_strength=0.15,
    )
    bm_fil = bmesh.new()
    f_pts = []
    for i in range(41):
        t = i / 40.0
        ang = t * 5.0 * math.pi * 2.0
        f_pts.append(Vector((-0.005 + t * 0.010, 0.0022 * math.cos(ang), 0.044 + 0.006 * math.sin(t * math.pi) + 0.0018 * math.sin(ang))))
    _bm_add_tube(bm_fil, f_pts, radius=0.0007, segs=6, closed=False)
    create_bmesh_object(f"{label}_Filament", bm_fil, fil_mat, col=col, parent=root, split_angle_deg=None)

    bm_globe = bmesh.new()
    _bm_add_lathe(
        bm_globe,
        [(0.011, 0.0), (0.012, 0.006), (0.021, 0.020), (0.020, 0.033), (0.011, 0.043), (0.0, 0.045)],
        center=(0, 0, 0.027),
        segs=28,
    )
    create_bmesh_object(f"{label}_GlassGlobe", bm_globe, mats["glass"], col=col, parent=root, is_transparent=True, split_angle_deg=None)

    bm_post, bm_sock = bmesh.new(), bmesh.new()
    p_a = _add_banana_post(bm_post, bm_sock, -0.031, -0.016, 0.011)
    p_b = _add_banana_post(bm_post, bm_sock, 0.031, -0.016, 0.011)
    create_bmesh_object(f"{label}_Posts", bm_post, mats["steel"], col=col, parent=root)
    create_bmesh_object(f"{label}_Sockets", bm_sock, mats["brass"], col=col, parent=root)

    ground_root_flush(root, 0.0)
    mw = root.matrix_world
    return ComponentRig(
        root=root,
        terminals={"a": tuple(mw @ p_a), "b": tuple(mw @ p_b)},
        emissive_materials=[fil_mat_name],
    )


def _build_benchtop_meter(
    name: str,
    accent: Tuple[float, float, float],
    unit_lbl: str,
    max_val: float,
    center_zero: bool,
    location=(0.0, 0.0, 0.0),
    rot_z: float = 0.0,
    col=None,
) -> ComponentRig:
    """Shared generator for sloped 18 deg Ammeter (Deep Blue) and Voltmeter (Emerald Green)."""
    mats = _shared_electronics_mats()
    root = make_empty_pivot(name, location, col)
    root.rotation_euler.z = rot_z

    bm_feet = bmesh.new()
    for fx in (-0.056, 0.056):
        for fy in (-0.045, 0.045):
            _bm_add_cyl(bm_feet, 0.007, 0.008, 0.007, center=(fx, fy, 0.0035), segs=16)
    create_bmesh_object(f"{name}_Feet", bm_feet, mats["rubber"], col=col, parent=root)

    # Main wedge housing (~18 deg sloped front)
    bm_case = bmesh.new()
    _bm_add_box(bm_case, 0.142, 0.112, 0.088, center=(0, 0.006, 0.050), rot=(-0.314, 0, 0), bevel=0.004)
    create_bmesh_object(f"{name}_Chassis", bm_case, mats["matte_black"], col=col, parent=root)

    # Front lip accent bar
    lip_mat = mats["blue_accent"] if accent[2] > accent[1] else mats["green_accent"]
    bm_lip = bmesh.new()
    _bm_add_box(bm_lip, 0.140, 0.016, 0.014, center=(0, -0.048, 0.018), bevel=0.002)
    create_bmesh_object(f"{name}_AccentLip", bm_lip, lip_mat, col=col, parent=root)

    # Dial face + Needle pivot + Clear front glass inside sloped frame (-0.314 rad around X)
    face_piv = make_empty_pivot(f"{name}_FaceFrame", (0, -0.048, 0.068), col)
    face_piv.parent = root
    face_piv.rotation_euler.x = -0.314

    dial_img = _make_meter_dial_texture(f"Tex_Dial_{name}", unit_lbl, max_val, center_zero, accent)
    dial_mat = make_pbr_material(f"Mat_Dial_{name}", (1.0, 1.0, 1.0), roughness=0.45, packed_image=dial_img)
    bm_dial = bmesh.new()
    dw, dh = 0.112, 0.068
    dverts = [
        bm_dial.verts.new((-dw / 2, 0, -dh / 2)),
        bm_dial.verts.new((dw / 2, 0, -dh / 2)),
        bm_dial.verts.new((dw / 2, 0, dh / 2)),
        bm_dial.verts.new((-dw / 2, 0, dh / 2)),
    ]
    dface = bm_dial.faces.new(dverts)
    uv_l = bm_dial.loops.layers.uv.new("UVMap")
    for lp, uv in zip(dface.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
        lp[uv_l].uv = uv
    create_bmesh_object(f"{name}_DialFace", bm_dial, dial_mat, col=col, parent=face_piv, split_angle_deg=None)

    # Crisp red lancet needle pivoted cleanly around local Y at jewel hub
    needle_piv = make_empty_pivot(f"{name}_Needle_Pivot", (0.0, -0.004, -dh * 0.36), col)
    needle_piv.parent = face_piv
    bm_needle = bmesh.new()
    _bm_add_box(bm_needle, 0.0022, 0.0014, 0.044, center=(0, 0, 0.022))
    create_bmesh_object(f"{name}_RedNeedle", bm_needle, mats["needle_red"], col=col, parent=needle_piv)

    # Slotted zero-adjust screw
    bm_scr = bmesh.new()
    _bm_add_cyl(bm_scr, 0.005, 0.005, 0.004, center=(0, -0.003, -dh * 0.44), rot=(math.pi / 2, 0, 0), segs=16)
    create_bmesh_object(f"{name}_ZeroScrew", bm_scr, mats["brass"], col=col, parent=face_piv)

    # Crystal-clear front glass (visible_shadow=False)
    bm_glass = bmesh.new()
    _bm_add_box(bm_glass, 0.116, 0.002, 0.072, center=(0, -0.008, 0))
    create_bmesh_object(f"{name}_Glass", bm_glass, mats["glass"], col=col, parent=face_piv, is_transparent=True)

    # Black - left / Red + right banana posts on front base skirt
    bm_blk, bm_red, bm_sock = bmesh.new(), bmesh.new(), bmesh.new()
    p_neg = _add_banana_post(bm_blk, bm_sock, -0.044, -0.056, 0.014, rot=(math.pi / 2, 0, 0))
    p_pos = _add_banana_post(bm_red, bm_sock, 0.044, -0.056, 0.014, rot=(math.pi / 2, 0, 0))
    create_bmesh_object(f"{name}_PostNeg", bm_blk, mats["black_plastic"], col=col, parent=root)
    create_bmesh_object(f"{name}_PostPos", bm_red, mats["red_plastic"], col=col, parent=root)
    create_bmesh_object(f"{name}_Sockets", bm_sock, mats["brass"], col=col, parent=root)

    ground_root_flush(root, 0.0)
    mw = root.matrix_world
    return ComponentRig(
        root=root,
        terminals={"pos": tuple(mw @ p_pos), "neg": tuple(mw @ p_neg)},
        interactive_nodes=[{"name": f"{name}_Needle_Pivot", "axis": "y", "min": -0.85, "max": 0.85}],
    )


def build_ammeter(name: str = "Ammeter", center_zero: bool = False, location=(0.0, 0.0, 0.0), rot_z: float = 0.0, col=None) -> ComponentRig:
    """12a. Deep-Blue benchtop Ammeter (0-1.0 A or center-zero -1.0..0..+1.0 A)."""
    return _build_benchtop_meter(
        name=name,
        accent=(0.06, 0.34, 0.78),
        unit_lbl="A",
        max_val=1.0,
        center_zero=center_zero,
        location=location,
        rot_z=rot_z,
        col=col,
    )


def build_voltmeter(name: str = "Voltmeter", location=(0.0, 0.0, 0.0), rot_z: float = 0.0, col=None) -> ComponentRig:
    """12b. Emerald-Green benchtop Voltmeter (0-10 V)."""
    return _build_benchtop_meter(
        name=name,
        accent=(0.05, 0.56, 0.34),
        unit_lbl="V",
        max_val=10.0,
        center_zero=False,
        location=location,
        rot_z=rot_z,
        col=col,
    )


def build_oscilloscope(name: str = "Oscilloscope", location=(0.0, 0.0, 0.0), rot_z: float = 0.0, col=None) -> ComponentRig:
    """13. Benchtop CRO with UV [0..1] Scope_Screen facing -Y, shaft-centered rotary knobs, buttons & BNC jacks."""
    mats = _shared_electronics_mats()
    root = make_empty_pivot(name, location, col)
    root.rotation_euler.z = rot_z

    bm_feet = bmesh.new()
    for fx in (-0.115, 0.115):
        for fy in (-0.088, 0.088):
            _bm_add_cyl(bm_feet, 0.010, 0.011, 0.010, center=(fx, fy, 0.005), segs=16)
    create_bmesh_object(f"{name}_Feet", bm_feet, mats["rubber"], col=col, parent=root)

    bm_case = bmesh.new()
    _bm_add_box(bm_case, 0.285, 0.210, 0.165, center=(0, 0.005, 0.092), bevel=0.006)
    create_bmesh_object(f"{name}_Chassis", bm_case, mats["slate"], col=col, parent=root)

    bm_bezel = bmesh.new()
    _bm_add_box(bm_bezel, 0.272, 0.012, 0.150, center=(0, -0.102, 0.092), bevel=0.003)
    create_bmesh_object(f"{name}_FrontPanel", bm_bezel, mats["matte_black"], col=col, parent=root)

    # Flat UV [0..1] Scope_Screen facing -Y (visible_shadow=False)
    scr_img = _make_scope_idle_texture()
    scr_mat = make_pbr_material("Mat_Scope_Screen", (1.0, 1.0, 1.0), roughness=0.14, packed_image=scr_img)
    bm_scr = bmesh.new()
    sw, sh = 0.128, 0.096
    sverts = [
        bm_scr.verts.new((-sw / 2, 0, -sh / 2)),
        bm_scr.verts.new((sw / 2, 0, -sh / 2)),
        bm_scr.verts.new((sw / 2, 0, sh / 2)),
        bm_scr.verts.new((-sw / 2, 0, sh / 2)),
    ]
    sface = bm_scr.faces.new(sverts)
    uv_l = bm_scr.loops.layers.uv.new("UVMap")
    for lp, uv in zip(sface.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
        lp[uv_l].uv = uv
    create_bmesh_object(
        "Scope_Screen",
        bm_scr,
        scr_mat,
        location=(-0.056, -0.110, 0.102),
        col=col,
        parent=root,
        split_angle_deg=None,
        is_transparent=True,
    )

    # Shaft-centered Rotary Knobs
    interactive = []
    knob_specs = [
        ("Knob_VDiv_CH1", (0.036, -0.110, 0.132), mats["blue_accent"]),
        ("Knob_VDiv_CH2", (0.096, -0.110, 0.132), mats["red_plastic"]),
        ("Knob_Timebase", (0.066, -0.110, 0.088), mats["alum"]),
        ("Knob_Pos_Y1", (0.036, -0.110, 0.054), mats["steel"]),
        ("Knob_Pos_Y2", (0.096, -0.110, 0.054), mats["steel"]),
    ]
    for kname, kloc, kmat in knob_specs:
        kpiv = make_empty_pivot(kname, kloc, col)
        kpiv.parent = root
        bmk = bmesh.new()
        _bm_add_cyl(bmk, 0.013, 0.011, 0.016, center=(0, -0.008, 0), rot=(math.pi / 2, 0, 0), segs=20)
        _bm_add_box(bmk, 0.0028, 0.017, 0.006, center=(0, -0.009, 0.006))
        create_bmesh_object(f"{kname}_Mesh", bmk, kmat, col=col, parent=kpiv)
        interactive.append({"name": kname, "axis": "z", "min": -2.4, "max": 2.4})

    # Push buttons (INV_CH2, HOLD_RUN, DUAL)
    btn_specs = [
        ("Btn_INV_CH2", (-0.098, -0.110, 0.038), mats["red_plastic"]),
        ("Btn_HOLD_RUN", (-0.056, -0.110, 0.038), mats["green_accent"]),
        ("Btn_DUAL", (-0.014, -0.110, 0.038), mats["blue_accent"]),
    ]
    for bname, bloc, bmat in btn_specs:
        bmb = bmesh.new()
        _bm_add_box(bmb, 0.022, 0.012, 0.011, center=(0, -0.004, 0), bevel=0.001)
        create_bmesh_object(bname, bmb, bmat, location=bloc, col=col, parent=root)
        interactive.append({"name": bname, "axis": "y", "min": 0.0, "max": 0.004})

    # Metallic CH1 & CH2 BNC Jacks
    bm_bnc = bmesh.new()
    _bm_add_cyl(bm_bnc, 0.0085, 0.0085, 0.018, center=(0.036, -0.114, 0.028), rot=(math.pi / 2, 0, 0), segs=16)
    _bm_add_cyl(bm_bnc, 0.0085, 0.0085, 0.018, center=(0.096, -0.114, 0.028), rot=(math.pi / 2, 0, 0), segs=16)
    create_bmesh_object(f"{name}_BNC_Jacks", bm_bnc, mats["steel"], col=col, parent=root)

    ground_root_flush(root, 0.0)
    mw = root.matrix_world
    return ComponentRig(
        root=root,
        terminals={
            "ch1_bnc": tuple(mw @ Vector((0.036, -0.123, 0.028))),
            "ch2_bnc": tuple(mw @ Vector((0.096, -0.123, 0.028))),
        },
        interactive_nodes=interactive,
        emissive_materials=["Mat_Scope_Screen"],
    )


def build_jumper_wire(
    name: str,
    waypoints: Sequence[Sequence[float]],
    color_rgb: Tuple[float, float, float] = (0.85, 0.14, 0.12),
    wire_radius: float = 0.0032,
    samples_per_span: int = 9,
    col: Optional[bpy.types.Collection] = None,
) -> List[List[float]]:
    """Create 4 mm stackable piggyback plugs + clamped Catmull-Rom jumper cable; return Three.js spline."""
    mats = _shared_electronics_mats()
    clamped = catmull_rom_chain(waypoints, samples_per_span=samples_per_span, min_z=wire_radius + 0.006)

    wire_mat = make_pbr_material(
        f"Mat_Wire_{int(color_rgb[0]*255)}_{int(color_rgb[1]*255)}_{int(color_rgb[2]*255)}",
        color_rgb,
        metallic=0.05,
        roughness=0.45,
    )
    bm_wire = bmesh.new()
    _bm_add_tube(bm_wire, clamped, radius=wire_radius, segs=8, closed=False)
    create_bmesh_object(name, bm_wire, wire_mat, col=col, split_angle_deg=None)

    # Piggyback plugs at both ends
    bm_plugs = bmesh.new()
    for pt in (clamped[0], clamped[-1]):
        _bm_add_cyl(bm_plugs, 0.0052, 0.0048, 0.012, center=(pt.x, pt.y, pt.z - 0.004), segs=12)
    create_bmesh_object(f"{name}_Plugs", bm_plugs, mats["brass"], col=col)

    return [blender_to_three_vec((v.x, v.y, v.z)) for v in clamped]


def build_instancing_templates(col: Optional[bpy.types.Collection] = None) -> Dict[str, str]:
    """Export lean single-template objects for Three.js InstancedMesh electrons, + ions, and field arrows."""
    mats = _shared_electronics_mats()
    tcol = get_or_create_collection("Templates", col)

    # Electron_Template (cyan glowing sphere)
    m_elec = make_pbr_material("Mat_Electron_Template", (0.14, 0.85, 1.0), roughness=0.2, emission=(0.14, 0.85, 1.0), emission_strength=1.4)
    bm_e = bmesh.new()
    bmesh.ops.create_uvsphere(bm_e, u_segments=12, v_segments=8, radius=0.0055)
    create_bmesh_object("Electron_Template", bm_e, m_elec, location=(0, 0, -2.0), col=tcol, split_angle_deg=None)

    # Plus_Ion_Template (warm coral `+` ion)
    m_ion = make_pbr_material("Mat_PlusIon_Template", (1.0, 0.34, 0.24), roughness=0.3, emission=(1.0, 0.34, 0.24), emission_strength=0.9)
    bm_i = bmesh.new()
    _bm_add_box(bm_i, 0.011, 0.0028, 0.0028)
    _bm_add_box(bm_i, 0.0028, 0.0028, 0.011)
    create_bmesh_object("Plus_Ion_Template", bm_i, m_ion, location=(0.05, 0, -2.0), col=tcol)

    # EField_Arrow_Template (amber electric field vector pointing +X in local frame)
    m_ef = make_pbr_material("Mat_EField_Arrow", (0.98, 0.72, 0.14), roughness=0.25, emission=(0.98, 0.72, 0.14), emission_strength=0.9)
    bm_ef = bmesh.new()
    _bm_add_cyl(bm_ef, 0.0018, 0.0018, 0.024, center=(-0.004, 0, 0), rot=(0, math.pi / 2, 0), segs=10)
    _bm_add_cyl(bm_ef, 0.0045, 0.0002, 0.010, center=(0.013, 0, 0), rot=(0, math.pi / 2, 0), segs=12)
    create_bmesh_object("EField_Arrow_Template", bm_ef, m_ef, location=(0.10, 0, -2.0), col=tcol)

    # BField_Arrow_Template (teal magnetic flux vector pointing +X in local frame)
    m_bf = make_pbr_material("Mat_BField_Arrow", (0.12, 0.92, 0.72), roughness=0.25, emission=(0.12, 0.92, 0.72), emission_strength=0.95)
    bm_bf = bmesh.new()
    _bm_add_cyl(bm_bf, 0.0018, 0.0018, 0.022, center=(-0.004, 0, 0), rot=(0, math.pi / 2, 0), segs=10)
    _bm_add_cyl(bm_bf, 0.0045, 0.0002, 0.010, center=(0.012, 0, 0), rot=(0, math.pi / 2, 0), segs=12)
    create_bmesh_object("BField_Arrow_Template", bm_bf, m_bf, location=(0.15, 0, -2.0), col=tcol)

    return {
        "electron": "Electron_Template",
        "plus_ion": "Plus_Ion_Template",
        "efield_arrow": "EField_Arrow_Template",
        "bfield_arrow": "BField_Arrow_Template",
    }


def build_compass(name: str = "Compass_1", needle_name: str = "Compass_Needle_1", location=(0.0, 0.0, 0.0), col=None) -> bpy.types.Object:
    """Laboratory magnetic compass with pivoting North(red)/South(white) needle."""
    mats = _shared_electronics_mats()
    root = make_empty_pivot(name, location, col)

    bm_case = bmesh.new()
    _bm_add_cyl(bm_case, 0.028, 0.030, 0.010, center=(0, 0, 0.005), segs=28)
    create_bmesh_object(f"{name}_Case", bm_case, mats["brass"], col=col, parent=root)

    bm_dial = bmesh.new()
    _bm_add_cyl(bm_dial, 0.024, 0.024, 0.002, center=(0, 0, 0.0095), segs=24)
    create_bmesh_object(f"{name}_Dial", bm_dial, mats["slate"], col=col, parent=root)

    npiv = make_empty_pivot(needle_name, (0.0, 0.0, 0.013), col)
    npiv.parent = root
    bm_n = bmesh.new()
    _bm_add_cyl(bm_n, 0.004, 0.0003, 0.020, center=(0.010, 0, 0), rot=(0, math.pi / 2, 0), segs=8)
    create_bmesh_object(f"{needle_name}_North", bm_n, mats["red_plastic"], col=col, parent=npiv)
    bm_s = bmesh.new()
    _bm_add_cyl(bm_s, 0.004, 0.0003, 0.020, center=(-0.010, 0, 0), rot=(0, -math.pi / 2, 0), segs=8)
    create_bmesh_object(f"{needle_name}_South", bm_s, mats["silver_band"], col=col, parent=npiv)

    ground_root_flush(root, 0.0)
    return root


def build_uv_bfield_loop(
    name: str,
    pts: Sequence[Sequence[float]],
    tube_radius: float = 0.0022,
    col: Optional[bpy.types.Collection] = None,
) -> List[List[float]]:
    """Build closed UV-unwrapped magnetic field loop (U along loop, V around circumference) returning spline."""
    vec_pts = [Vector(p) for p in pts]
    n = len(vec_pts)
    segs = 8
    bm = bmesh.new()
    rings: List[List[bmesh.types.BMVert]] = []
    prev_n: Optional[Vector] = None

    for i in range(n):
        tangent = (vec_pts[(i + 1) % n] - vec_pts[(i - 1) % n]).normalized()
        if tangent.length < 1e-6:
            tangent = Vector((1, 0, 0))
        if prev_n is None:
            up = Vector((0, 0, 1)) if abs(tangent.z) < 0.92 else Vector((1, 0, 0))
            nv = tangent.cross(up).normalized()
        else:
            nv = prev_n - tangent * prev_n.dot(tangent)
            nv = nv.normalized() if nv.length > 1e-5 else tangent.cross(Vector((0, 0, 1))).normalized()
        prev_n = nv
        bv = tangent.cross(nv).normalized()
        rings.append([
            bm.verts.new(vec_pts[i] + (nv * math.cos(k / segs * math.pi * 2.0) + bv * math.sin(k / segs * math.pi * 2.0)) * tube_radius)
            for k in range(segs)
        ])

    uv_layer = bm.loops.layers.uv.new("UVMap")
    for i in range(n):
        rA = rings[i]
        rB = rings[(i + 1) % n]
        u0 = i / n
        u1 = (i + 1) / n
        for k in range(segs):
            nk = (k + 1) % segs
            f = bm.faces.new((rA[k], rA[nk], rB[nk], rB[k]))
            v0 = k / segs
            v1 = (k + 1) / segs
            for lp, uv in zip(f.loops, [(u0, v0), (u0, v1), (u1, v1), (u1, v0)]):
                lp[uv_layer].uv = uv

    bmat = make_pbr_material(
        "Mat_BField_Loop",
        (0.10, 0.88, 0.78),
        roughness=0.25,
        alpha=0.72,
        emission=(0.10, 0.88, 0.78),
        emission_strength=0.95,
    )
    create_bmesh_object(name, bm, bmat, col=col, split_angle_deg=None, is_transparent=True)
    return [blender_to_three_vec((p.x, p.y, p.z)) for p in vec_pts]


__all__ = [
    "BAND_COLORS",
    "ComponentRig",
    "blender_to_three_vec",
    "build_ammeter",
    "build_battery",
    "build_capacitor",
    "build_compass",
    "build_cutaway_capacitor",
    "build_dc_power_supply",
    "build_diode",
    "build_fuse",
    "build_inductor",
    "build_instancing_templates",
    "build_jumper_wire",
    "build_lamp",
    "build_oscilloscope",
    "build_polarity_symbol",
    "build_resistor",
    "build_spdt_switch",
    "build_toggle_switch",
    "build_uv_bfield_loop",
    "catmull_rom_chain",
]

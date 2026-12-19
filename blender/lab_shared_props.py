"""Shared Blender 5.3.1 utilities for the modular virtual laboratory."""

from __future__ import annotations

import json
import math
import os
import re
import shutil
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

try:
    import bmesh
    import bpy
    import numpy as np
    from mathutils import Euler, Matrix, Vector
except ImportError:  # Outside Blender CLI (e.g. build_all.py dispatcher or AST import checks)
    bmesh = None  # type: ignore
    bpy = None  # type: ignore
    np = None  # type: ignore
    Euler = Matrix = Vector = None  # type: ignore

DEFAULT_OUT_DIR = Path(__file__).resolve().parent.parent / "src" / "assets" / "electricity"


def discover_blender_executable(explicit_path: Optional[str] = None) -> Optional[str]:
    """Locate a Blender executable cross-platform, preferring explicit CLI or PATH, then Windows Program Files."""
    if explicit_path:
        p = Path(explicit_path)
        if p.is_file():
            return str(p)

    which_bl = shutil.which("blender")
    if which_bl:
        return which_bl

    base_win = Path(r"C:\Program Files\Blender Foundation")
    if base_win.is_dir():
        preferred = base_win / "Blender 5.3" / "blender.exe"
        if preferred.is_file():
            return str(preferred)
        candidates = sorted(base_win.glob("Blender */blender.exe"), reverse=True)
        for cand in candidates:
            if cand.is_file():
                return str(cand)
    return None


def reset_clean_scene() -> None:
    """Reset Blender to a clean empty scene and purge orphan datablocks."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for col in (bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.cameras, bpy.data.lights):
        for item in list(col):
            if item.users == 0:
                col.remove(item)


def get_or_create_collection(name: str, parent: Optional[bpy.types.Collection] = None) -> bpy.types.Collection:
    """Fetch or create a named collection linked under parent (or Scene collection)."""
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
        target_parent = parent or bpy.context.scene.collection
        target_parent.children.link(col)
    return col


def link_to_collection(obj: bpy.types.Object, col: Optional[bpy.types.Collection] = None) -> bpy.types.Object:
    """Link object exclusively to the chosen collection (or Scene root collection)."""
    target = col or bpy.context.scene.collection
    for existing in list(obj.users_collection):
        existing.objects.unlink(obj)
    target.objects.link(obj)
    return obj


def make_empty_pivot(
    name: str,
    location: Tuple[float, float, float] = (0.0, 0.0, 0.0),
    col: Optional[bpy.types.Collection] = None,
) -> bpy.types.Object:
    """Create an Empty object used as a strict animation pivot."""
    emp = bpy.data.objects.new(name, None)
    emp.empty_display_type = "PLAIN_AXES"
    emp.empty_display_size = 0.025
    emp.location = Vector(location)
    link_to_collection(emp, col)
    return emp


def find_node_by_type(node_tree: bpy.types.NodeTree, node_type: str) -> Optional[bpy.types.Node]:
    """Locate a shader node by its stable internal `node.type` (locale-independent)."""
    for node in node_tree.nodes:
        if node.type == node_type:
            return node
    return None


def make_pbr_material(
    name: str,
    base_color: Tuple[float, float, float] = (0.5, 0.5, 0.5),
    metallic: float = 0.0,
    roughness: float = 0.45,
    alpha: float = 1.0,
    ior: float = 1.45,
    emission: Optional[Tuple[float, float, float]] = None,
    emission_strength: float = 0.0,
    packed_image: Optional[bpy.types.Image] = None,
    for_cycles_only: bool = False,
) -> bpy.types.Material:
    """Create a glTF-clean PBR Principled BSDF material compatible with Blender 5.3.1."""
    existing = bpy.data.materials.get(name)
    if existing is not None:
        return existing

    mat = bpy.data.materials.new(name=name)
    if bpy.app.version < (5, 0, 0):
        mat.use_nodes = True

    nt = mat.node_tree
    bsdf = find_node_by_type(nt, "BSDF_PRINCIPLED")
    out_node = find_node_by_type(nt, "OUTPUT_MATERIAL")
    if bsdf is None or out_node is None:
        nt.nodes.clear()
        out_node = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        nt.links.new(bsdf.outputs["BSDF"], out_node.inputs["Surface"])

    # Clean away any stale nodes other than Principled + Output
    for n in list(nt.nodes):
        if n not in (bsdf, out_node):
            nt.nodes.remove(n)

    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Metallic"].default_value = float(metallic)
    bsdf.inputs["Roughness"].default_value = float(roughness)
    if "IOR" in bsdf.inputs:
        bsdf.inputs["IOR"].default_value = float(ior)
    if "Alpha" in bsdf.inputs:
        bsdf.inputs["Alpha"].default_value = float(alpha)

    if alpha < 0.99 and hasattr(mat, "blend_method"):
        mat.blend_method = "BLEND"

    if packed_image is not None:
        tex_node = nt.nodes.new("ShaderNodeTexImage")
        tex_node.image = packed_image
        nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])

    if emission is not None and emission_strength > 0.0:
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = float(emission_strength)

    # Note: procedural ShaderNodeTexNoise / Bump is omitted cleanly for glTF exports (GLB purity rule)
    if for_cycles_only and packed_image is None:
        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 40.0
        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.03
        nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def apply_sharp_smooth(obj: bpy.types.Object, angle_deg: float = 38.0) -> None:
    """Apply smooth shading + `split_edges` at `angle_deg` on bmesh for crisp glTF shading parity."""
    if obj.type != "MESH" or obj.data is None:
        return
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.normal_update()
    angle_rad = math.radians(angle_deg)
    sharp_edges = []
    for edge in bm.edges:
        if len(edge.link_faces) == 2:
            if edge.calc_face_angle(0.0) >= angle_rad:
                sharp_edges.append(edge)
    if sharp_edges:
        bmesh.ops.split_edges(bm, edges=sharp_edges)
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(me)
    bm.free()
    me.update()


def create_bmesh_object(
    name: str,
    bm: bmesh.types.BMesh,
    mat: Optional[bpy.types.Material] = None,
    location: Tuple[float, float, float] = (0.0, 0.0, 0.0),
    rotation: Tuple[float, float, float] = (0.0, 0.0, 0.0),
    col: Optional[bpy.types.Collection] = None,
    split_angle_deg: Optional[float] = 38.0,
    is_transparent: bool = False,
    parent: Optional[bpy.types.Object] = None,
) -> bpy.types.Object:
    """Finalize a BMesh with outward normals, create Object, smooth/split edges, and configure shadows."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(location)
    obj.rotation_euler = Euler(rotation, "XYZ")
    if mat is not None:
        obj.data.materials.append(mat)
    link_to_collection(obj, col)
    if parent is not None:
        obj.parent = parent
    if split_angle_deg is not None:
        apply_sharp_smooth(obj, split_angle_deg)
    if is_transparent:
        obj.visible_shadow = False
    return obj


def world_bbox_z_bounds(objs: Sequence[bpy.types.Object]) -> Tuple[float, float]:
    """Return exact (min_z, max_z) across given objects using current world matrices."""
    bpy.context.view_layer.update()
    min_z = float("inf")
    max_z = float("-inf")
    for obj in objs:
        if obj.type != "MESH":
            continue
        mw = obj.matrix_world
        for corner in obj.bound_box:
            wc = mw @ Vector(corner)
            min_z = min(min_z, wc.z)
            max_z = max(max_z, wc.z)
    if min_z == float("inf"):
        return (0.0, 0.0)
    return (min_z, max_z)


def ground_root_flush(root: bpy.types.Object, target_z: float = 0.0) -> float:
    """Translate a hierarchy root along Z so its lowest mesh vertex rests flush at target_z."""
    descendants = [root] + list(root.children_recursive)
    min_z, _ = world_bbox_z_bounds(descendants)
    dz = target_z - min_z
    root.location.z += dz
    bpy.context.view_layer.update()
    return dz


def pack_rgba_numpy_image(name: str, rgba: np.ndarray) -> bpy.types.Image:
    """Create a Blender Image directly from a float32/uint8 numpy (H, W, 4) array and pack it into `.blend`/GLB."""
    arr = np.asarray(rgba)
    if arr.dtype != np.float32:
        arr = arr.astype(np.float32)
        if arr.max() > 1.5:
            arr = arr / 255.0
    arr = np.clip(arr, 0.0, 1.0)
    h, w, _ = arr.shape
    img = bpy.data.images.new(name, width=w, height=h, alpha=True)
    # Blender image pixels are bottom-up RGBA flat float32
    flipped = np.flipud(arr).reshape(-1)
    img.pixels.foreach_set(flipped.tolist())
    img.pack()
    return img


def setup_neutral_studio_world(brightness: float = 0.72) -> None:
    """Configure a clean studio environment lighting World (locale-independent Background lookup)."""
    scene = bpy.context.scene
    if scene.world is None:
        scene.world = bpy.data.worlds.new("Lab_World")
    world = scene.world
    if bpy.app.version < (5, 0, 0):
        world.use_nodes = True
    bg = find_node_by_type(world.node_tree, "BACKGROUND")
    if bg is not None:
        bg.inputs["Color"].default_value = (0.14, 0.18, 0.24, 1.0)
        bg.inputs["Strength"].default_value = brightness


def export_clean_glb(filepath: Path, compression_level: int = 6) -> Path:
    """Export current scene cleanly as binary GLB with modifiers applied."""
    filepath.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(filepath),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_cameras=False,
        export_lights=False,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=compression_level,
    )
    return filepath


def render_cycles_preview(filepath: Path, cam_pos: Tuple[float, float, float], cam_target: Tuple[float, float, float], samples: int = 128) -> Path:
    """Optional Cycles GPU (with CPU fallback) 128-sample preview render."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    try:
        scene.cycles.device = "GPU"
    except Exception:
        scene.cycles.device = "CPU"
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.filepath = str(filepath)

    cam_data = bpy.data.cameras.new("Render_Cam")
    cam_data.lens = 42.0
    cam_obj = bpy.data.objects.new("Render_Cam", cam_data)
    cam_obj.location = Vector(cam_pos)
    direction = Vector(cam_target) - cam_obj.location
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    bpy.ops.render.render(write_still=True)
    return filepath


def write_experiment_meta_json(filepath: Path, meta: Dict) -> Path:
    """Serialize experiment metadata contract neatly alongside GLB."""
    filepath.parent.mkdir(parents=True, exist_ok=True)
    filepath.write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    return filepath


__all__ = [
    "DEFAULT_OUT_DIR",
    "apply_sharp_smooth",
    "create_bmesh_object",
    "discover_blender_executable",
    "export_clean_glb",
    "find_node_by_type",
    "get_or_create_collection",
    "ground_root_flush",
    "link_to_collection",
    "make_empty_pivot",
    "make_pbr_material",
    "pack_rgba_numpy_image",
    "render_cycles_preview",
    "reset_clean_scene",
    "setup_neutral_studio_world",
    "world_bbox_z_bounds",
    "write_experiment_meta_json",
]

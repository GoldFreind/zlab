"""Experiment 4: Current Build-up/Decay in an Inductor, Freewheeling Diode & 3D Magnetic Field (exp_rl_magnetic)."""

import math
from pathlib import Path
from typing import Dict

import bmesh

from lab_electronics_props import (
    blender_to_three_vec,
    build_compass,
    build_dc_power_supply,
    build_diode,
    build_inductor,
    build_instancing_templates,
    build_jumper_wire,
    build_resistor,
    build_toggle_switch,
    build_uv_bfield_loop,
)
from lab_shared_props import (
    DEFAULT_OUT_DIR,
    create_bmesh_object,
    export_clean_glb,
    get_or_create_collection,
    make_pbr_material,
    render_cycles_preview,
    reset_clean_scene,
    setup_neutral_studio_world,
    write_experiment_meta_json,
)

EXP_ID = "exp_rl_magnetic"


def build_scene(out_dir: Path = DEFAULT_OUT_DIR, export_glb: bool = True, render: bool = False) -> Dict:
    reset_clean_scene()
    setup_neutral_studio_world()
    col = get_or_create_collection("Exp_RL_Magnetic")

    ps = build_dc_power_supply("01_DC_Supply", voltage_text="12.0", location=(-0.30, -0.16, 0.0), col=col)
    sw = build_toggle_switch("02_Toggle_Switch", location=(-0.06, -0.16, 0.0), col=col)
    res = build_resistor("03_Resistor_R", bands=("brown", "black", "brown", "gold"), location=(0.24, -0.16, 0.0), col=col)

    # Freewheeling diode parallel to Inductor: Cathode faces high-potential left side (ind.terminals["a"])!
    diode = build_diode("Diode_Module", location=(0.0, -0.02, 0.0), rot_z=math.pi, col=col)
    # Note: after rot_z=pi, diode.terminals["cathode"] is on the -X side (high-potential Ind_A), anode on +X side (Ind_B)!
    ind = build_inductor("Inductor_L", with_core=True, location=(0.0, 0.14, 0.0), col=col)

    # Switch_Spark arc mesh between switch contacts when opened without diode
    spark_mat = make_pbr_material("Mat_Switch_Spark", (0.65, 0.90, 1.0), roughness=0.1, emission=(0.55, 0.88, 1.0), emission_strength=2.5)
    bm_sp = bmesh.new()
    bmesh.ops.create_icosphere(bm_sp, subdivisions=1, radius=0.011)
    create_bmesh_object("Switch_Spark", bm_sp, spark_mat, location=(-0.06, -0.16, 0.042), col=col, split_angle_deg=None)

    # Two laboratory compasses placed at coil ends
    build_compass("Compass_1", "Compass_Needle_1", location=(-0.14, 0.14, 0.0), col=col)
    build_compass("Compass_2", "Compass_Needle_2", location=(0.14, 0.14, 0.0), col=col)
    templates = build_instancing_templates(col)

    # 8 closed UV-unwrapped magnetic field loops passing through coil center (0.0, 0.14, 0.036)
    bfield_col = get_or_create_collection("Magnetic_Field_Loops", col)
    bfield_splines = {}
    for li in range(8):
        phi = (li / 8.0) * math.pi * 2.0
        cy_off = math.cos(phi)
        cz_off = math.sin(phi)
        loop_pts = []
        n_pts = 36
        # Elliptical solenoid loop: passes inside core axis (-0.045..+0.045), arches N -> S outside radius ~0.075
        for pi in range(n_pts):
            t = (pi / n_pts) * math.pi * 2.0
            # Cosine parametric loop shaped to bundle cleanly inside spool and flare cleanly outside
            s = math.sin(t)
            x = 0.076 * math.cos(t)
            r_rad = 0.008 + 0.062 * (0.5 - 0.5 * math.cos(t)) if s < 0 else 0.008 + 0.062 * (0.5 + 0.5 * s)
            # Smooth solenoid flux loop
            if pi < n_pts // 2:
                # Forward through coil bore (-X to +X)
                u = pi / (n_pts // 2)
                x = -0.056 + u * 0.112
                r_rad = 0.006 + 0.005 * math.sin(u * math.pi)
            else:
                # Return outside coil (+X back to -X)
                u = (pi - n_pts // 2) / (n_pts // 2)
                ang = u * math.pi
                x = 0.056 * math.cos(ang)
                r_rad = 0.011 + 0.072 * math.sin(ang)
            y = 0.14 + cy_off * r_rad
            z = max(0.012, 0.036 + cz_off * r_rad)
            loop_pts.append((x, y, z))

        sp = build_uv_bfield_loop(f"BField_Loop_{li + 1}", loop_pts, tube_radius=0.0018, col=bfield_col)
        bfield_splines[f"BField_Loop_{li + 1}"] = sp

    wires = get_or_create_collection("Wires", col)
    w_ps_sw = build_jumper_wire("Wire_PSPos_Sw", [ps.terminals["pos"], (-0.18, -0.22, 0.028), sw.terminals["a"]], (0.85, 0.12, 0.10), col=wires)
    w_sw_ind = build_jumper_wire("Wire_Sw_IndA", [sw.terminals["b"], (-0.10, -0.05, 0.032), ind.terminals["a"]], (0.85, 0.12, 0.10), col=wires)
    w_ind_res = build_jumper_wire("Wire_IndB_ResA", [ind.terminals["b"], (0.12, -0.04, 0.030), res.terminals["a"]], (0.12, 0.45, 0.88), col=wires)
    w_res_ps = build_jumper_wire("Wire_ResB_PSNeg", [res.terminals["b"], (0.30, -0.26, 0.022), (-0.34, -0.26, 0.022), ps.terminals["neg"]], (0.10, 0.12, 0.16), col=wires)

    # Freewheeling Diode parallel across coil: Ind_A <-> Diode_Cathode, Ind_B <-> Diode_Anode
    w_d_k = build_jumper_wire("Wire_DiodeK_IndA", [diode.terminals["cathode"], (-0.06, 0.05, 0.024), ind.terminals["a"]], (0.92, 0.56, 0.08), col=wires)
    w_d_a = build_jumper_wire("Wire_DiodeA_IndB", [diode.terminals["anode"], (0.06, 0.05, 0.024), ind.terminals["b"]], (0.10, 0.68, 0.38), col=wires)

    meta = {
        "experiment_id": EXP_ID,
        "title_ar": "ظهور وانقطاع التيار في الوشيعة مع إظهار تغيّر الحقل المغناطيسي",
        "unit_ar": "الظواهر الكهربائية",
        "glb_file": f"{EXP_ID}.glb",
        "templates": templates,
        "interactive_nodes": ps.interactive_nodes + sw.interactive_nodes + ind.interactive_nodes + [
            {"name": "Compass_Needle_1", "axis": "z", "min": -3.14, "max": 3.14},
            {"name": "Compass_Needle_2", "axis": "z", "min": -3.14, "max": 3.14},
        ],
        "emissive_materials": ["Mat_Switch_Spark", "Mat_BField_Loop"],
        "sockets_world": {
            "ind_a": blender_to_three_vec(ind.terminals["a"]),
            "ind_b": blender_to_three_vec(ind.terminals["b"]),
        },
        "wire_splines": {
            "turn_on_loop": w_ps_sw + w_sw_ind + w_ind_res + w_res_ps,
            "freewheel_loop": w_ind_res[:4] + list(reversed(w_d_a)) + w_d_k,
            **bfield_splines,
        },
        "default_params": {
            "E": 12.0,
            "L_H": 1.2,
            "r": 10.0,
            "R": 100.0,
            "switch_closed": 1,
            "diode_connected": 1,
            "iron_core_inserted": 1,
        },
        "camera_presets": [
            {"id": "default", "label": "المنظر الرئيسي", "pos": [0.02, 0.48, 0.72], "target": [0.0, 0.04, 0.0]},
            {"id": "focus", "label": "الوشيعة والمجال المغناطيسي", "pos": [0.0, 0.24, 0.34], "target": [0.0, 0.04, -0.14]},
            {"id": "top", "label": "منظر علوي", "pos": [0.0, 0.86, 0.10], "target": [0.0, 0.0, 0.0]},
            {"id": "instrument", "label": "القاطعة والصمام", "pos": [-0.04, 0.22, 0.36], "target": [-0.04, 0.03, 0.12]},
        ],
    }

    if export_glb:
        export_clean_glb(out_dir / f"{EXP_ID}.glb")
    write_experiment_meta_json(out_dir / f"{EXP_ID}_meta.json", meta)
    if render:
        render_cycles_preview(out_dir / f"{EXP_ID}_preview.png", (0.04, -0.78, 0.54), (0.0, 0.0, 0.04), samples=128)
    return meta


if __name__ == "__main__":
    build_scene(export_glb=True, render=False)

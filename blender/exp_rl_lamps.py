"""Experiment 3: Role of the Inductor Coil (L, r) in a Two-Lamp Circuit (exp_rl_lamps)."""

from pathlib import Path
from typing import Dict

from lab_electronics_props import (
    blender_to_three_vec,
    build_ammeter,
    build_battery,
    build_fuse,
    build_inductor,
    build_instancing_templates,
    build_jumper_wire,
    build_lamp,
    build_resistor,
    build_toggle_switch,
    build_voltmeter,
)
from lab_shared_props import (
    DEFAULT_OUT_DIR,
    export_clean_glb,
    get_or_create_collection,
    render_cycles_preview,
    reset_clean_scene,
    setup_neutral_studio_world,
    write_experiment_meta_json,
)

EXP_ID = "exp_rl_lamps"


def build_scene(out_dir: Path = DEFAULT_OUT_DIR, export_glb: bool = True, render: bool = False) -> Dict:
    reset_clean_scene()
    setup_neutral_studio_world()
    col = get_or_create_collection("Exp_RL_Lamps")

    bat = build_battery("07_Battery", location=(-0.30, -0.18, 0.0), col=col)
    fuse = build_fuse("06_Fuse", location=(-0.12, -0.18, 0.0), col=col)
    sw = build_toggle_switch("05_Toggle_Switch", location=(0.06, -0.18, 0.0), col=col)

    # Branch 1: Resistor R = r (10 Ohm: brown-black-black-gold) in series with L1
    res_r = build_resistor("Resistor_R_eq_r", bands=("brown", "black", "black", "gold"), location=(-0.28, 0.01, 0.0), col=col)
    l1 = build_lamp("Lamp_L1", label="L1", location=(-0.10, 0.01, 0.0), col=col)

    # Branch 2: Inductor (L, r) with removable laminated Inductor_IronCore in series with L2
    ind = build_inductor("Inductor_L", with_core=True, location=(0.12, 0.01, 0.0), col=col)
    l2 = build_lamp("Lamp_L2", label="L2", location=(0.32, 0.01, 0.0), col=col)

    amm = build_ammeter("04_Ammeter", center_zero=False, location=(-0.12, 0.22, 0.0), col=col)
    volt = build_voltmeter("05_Voltmeter", location=(0.16, 0.22, 0.0), col=col)
    templates = build_instancing_templates(col)

    wires = get_or_create_collection("Wires", col)
    w_bat_fuse = build_jumper_wire("Wire_BatPos_Fuse", [bat.terminals["pos"], fuse.terminals["a"]], (0.85, 0.12, 0.10), col=wires)
    w_fuse_sw = build_jumper_wire("Wire_Fuse_Switch", [fuse.terminals["b"], sw.terminals["a"]], (0.85, 0.12, 0.10), col=wires)

    p_swb = sw.terminals["b"]
    # Branch 1: Sw(b) -> R(a) -> R(b) -> L1(a) -> L1(b) -> Bat(-)
    w_sw_res = build_jumper_wire("Wire_Sw_ResA", [p_swb, (-0.18, -0.08, 0.030), res_r.terminals["a"]], (0.92, 0.56, 0.08), col=wires)
    w_res_l1 = build_jumper_wire("Wire_ResB_L1A", [res_r.terminals["b"], l1.terminals["a"]], (0.92, 0.56, 0.08), col=wires)
    w_l1_bat = build_jumper_wire("Wire_L1B_BatNeg", [l1.terminals["b"], (-0.06, -0.09, 0.022), (-0.36, -0.09, 0.022), bat.terminals["neg"]], (0.10, 0.12, 0.16), col=wires)

    # Branch 2: Sw(b) -> Ammeter(+) -> Ammeter(-) -> Inductor(a) -> Inductor(b) -> L2(a) -> L2(b) -> Bat(-)
    w_sw_amm = build_jumper_wire("Wire_Sw_AmmPos", [p_swb, (0.14, -0.09, 0.042), (-0.02, 0.11, 0.048), amm.terminals["pos"]], (0.85, 0.12, 0.10), col=wires)
    w_amm_ind = build_jumper_wire("Wire_AmmNeg_IndA", [amm.terminals["neg"], (-0.14, 0.12, 0.032), (0.04, 0.11, 0.032), ind.terminals["a"]], (0.12, 0.45, 0.88), col=wires)
    w_ind_l2 = build_jumper_wire("Wire_IndB_L2A", [ind.terminals["b"], (0.22, -0.05, 0.024), l2.terminals["a"]], (0.12, 0.45, 0.88), col=wires)
    w_l2_bat = build_jumper_wire("Wire_L2B_BatNeg", [l2.terminals["b"], (0.36, -0.26, 0.020), (-0.34, -0.26, 0.020), bat.terminals["neg"]], (0.10, 0.12, 0.16), col=wires)

    # Parallel Voltmeter across Inductor
    w_v_pos = build_jumper_wire("Wire_VPos_IndA", [volt.terminals["pos"], (0.10, 0.14, 0.038), ind.terminals["a"]], (0.10, 0.68, 0.38), col=wires)
    w_v_neg = build_jumper_wire("Wire_VNeg_IndB", [volt.terminals["neg"], (0.20, 0.12, 0.030), ind.terminals["b"]], (0.18, 0.22, 0.26), col=wires)

    meta = {
        "experiment_id": EXP_ID,
        "title_ar": "إبراز دور الوشيعة بتجربة المصباحين",
        "unit_ar": "الظواهر الكهربائية",
        "glb_file": f"{EXP_ID}.glb",
        "templates": templates,
        "interactive_nodes": sw.interactive_nodes + ind.interactive_nodes + amm.interactive_nodes + volt.interactive_nodes,
        "emissive_materials": l1.emissive_materials + l2.emissive_materials,
        "sockets_world": {
            **{f"ind_{k}": blender_to_three_vec(v) for k, v in ind.terminals.items()},
            **{f"l1_{k}": blender_to_three_vec(v) for k, v in l1.terminals.items()},
            **{f"l2_{k}": blender_to_three_vec(v) for k, v in l2.terminals.items()},
        },
        "wire_splines": {
            "branch1": w_bat_fuse + w_fuse_sw + w_sw_res + w_res_l1 + w_l1_bat,
            "branch2": w_bat_fuse + w_fuse_sw + w_sw_amm + w_amm_ind + w_ind_l2 + w_l2_bat,
            "voltmeter": w_v_pos + w_v_neg,
        },
        "default_params": {
            "E": 6.0,
            "L_air": 0.5,
            "L_iron": 2.0,
            "r": 10.0,
            "R": 10.0,
            "R_L1": 12.0,
            "R_L2": 12.0,
            "iron_core_inserted": 1,
        },
        "camera_presets": [
            {"id": "default", "label": "المنظر الرئيسي", "pos": [0.04, 0.52, 0.72], "target": [0.0, 0.04, 0.0]},
            {"id": "focus", "label": "الوشيعة والنواة الحديدية", "pos": [0.12, 0.24, 0.34], "target": [0.12, 0.04, -0.01]},
            {"id": "top", "label": "منظر علوي", "pos": [0.0, 0.86, 0.14], "target": [0.0, 0.0, 0.0]},
            {"id": "instrument", "label": "أجهزة القياس", "pos": [0.02, 0.28, 0.22], "target": [0.02, 0.08, -0.22]},
        ],
    }

    if export_glb:
        export_clean_glb(out_dir / f"{EXP_ID}.glb")
    write_experiment_meta_json(out_dir / f"{EXP_ID}_meta.json", meta)
    if render:
        render_cycles_preview(out_dir / f"{EXP_ID}_preview.png", (0.04, -0.78, 0.54), (0.0, 0.02, 0.05), samples=128)
    return meta


if __name__ == "__main__":
    build_scene(export_glb=True, render=False)

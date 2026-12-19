"""Experiment 1: Role of the Capacitor in a Two-Lamp Circuit (exp_rc_lamps)."""

import math
from pathlib import Path
from typing import Dict

from lab_electronics_props import (
    blender_to_three_vec,
    build_ammeter,
    build_battery,
    build_capacitor,
    build_fuse,
    build_instancing_templates,
    build_jumper_wire,
    build_lamp,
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

EXP_ID = "exp_rc_lamps"


def build_scene(out_dir: Path = DEFAULT_OUT_DIR, export_glb: bool = True, render: bool = False) -> Dict:
    reset_clean_scene()
    setup_neutral_studio_world()
    col = get_or_create_collection("Exp_RC_Lamps")

    # Non-overlapping ergonomic benchtop layout (meters on Z=0)
    bat = build_battery("07_Battery", location=(-0.28, -0.17, 0.0), col=col)
    fuse = build_fuse("06_Fuse", location=(-0.10, -0.17, 0.0), col=col)
    sw = build_toggle_switch("05_Toggle_Switch", location=(0.08, -0.17, 0.0), col=col)

    l1 = build_lamp("Lamp_L1", label="L1", location=(-0.22, 0.02, 0.0), col=col)
    cap = build_capacitor("03_Capacitor", location=(0.06, 0.02, 0.0), col=col)
    l2 = build_lamp("Lamp_L2", label="L2", location=(0.28, 0.02, 0.0), col=col)

    amm = build_ammeter("04_Ammeter", center_zero=False, location=(-0.12, 0.22, 0.0), col=col)
    volt = build_voltmeter("05_Voltmeter", location=(0.16, 0.22, 0.0), col=col)
    templates = build_instancing_templates(col)

    # Zero-crossing color-coded jumper wires obeying strict DC polarity
    wires = get_or_create_collection("Wires", col)
    w_bat_fuse = build_jumper_wire("Wire_BatPos_Fuse", [bat.terminals["pos"], fuse.terminals["a"]], (0.85, 0.12, 0.10), col=wires)
    w_fuse_sw = build_jumper_wire("Wire_Fuse_Switch", [fuse.terminals["b"], sw.terminals["a"]], (0.85, 0.12, 0.10), col=wires)

    # Branch 1 (steady): Sw(b) -> L1(a) -> L1(b) -> Bat(-)
    p_swb = sw.terminals["b"]
    w_sw_l1 = build_jumper_wire(
        "Wire_Sw_L1",
        [p_swb, (-0.02, -0.08, 0.032), (-0.16, -0.05, 0.026), l1.terminals["a"]],
        (0.92, 0.56, 0.08),
        col=wires,
    )
    w_l1_bat = build_jumper_wire(
        "Wire_L1_BatNeg",
        [l1.terminals["b"], (-0.34, -0.06, 0.022), bat.terminals["neg"]],
        (0.10, 0.12, 0.16),
        col=wires,
    )

    # Branch 2 (capacitive): Sw(b) -> Ammeter(+) -> Ammeter(-) -> Cap(+) -> Cap(-) -> L2(a) -> L2(b) -> Bat(-)
    w_sw_amm = build_jumper_wire(
        "Wire_Sw_AmmeterPos",
        [p_swb, (0.14, -0.10, 0.044), (-0.04, 0.11, 0.048), amm.terminals["pos"]],
        (0.85, 0.12, 0.10),
        col=wires,
    )
    w_amm_cap = build_jumper_wire(
        "Wire_AmmeterNeg_CapPos",
        [amm.terminals["neg"], (-0.16, 0.11, 0.034), (0.04, 0.09, 0.030), cap.terminals["pos"]],
        (0.12, 0.45, 0.88),
        col=wires,
    )
    w_cap_l2 = build_jumper_wire(
        "Wire_CapNeg_L2",
        [cap.terminals["neg"], (0.04, -0.06, 0.024), (0.18, -0.05, 0.024), l2.terminals["a"]],
        (0.12, 0.45, 0.88),
        col=wires,
    )
    w_l2_bat = build_jumper_wire(
        "Wire_L2_BatNeg",
        [l2.terminals["b"], (0.34, -0.25, 0.020), (-0.32, -0.26, 0.020), bat.terminals["neg"]],
        (0.10, 0.12, 0.16),
        col=wires,
    )

    # Parallel Voltmeter across C: V(+) -> C(+), V(-) -> C(-)
    w_v_pos = build_jumper_wire(
        "Wire_VoltPos_CapPos",
        [volt.terminals["pos"], (0.19, 0.11, 0.028), cap.terminals["pos"]],
        (0.10, 0.68, 0.38),
        col=wires,
    )
    w_v_neg = build_jumper_wire(
        "Wire_VoltNeg_CapNeg",
        [volt.terminals["neg"], (0.02, 0.13, 0.040), cap.terminals["neg"]],
        (0.18, 0.22, 0.26),
        col=wires,
    )

    meta = {
        "experiment_id": EXP_ID,
        "title_ar": "إبراز دور المكثفة بتجربة المصباحين",
        "unit_ar": "الظواهر الكهربائية",
        "glb_file": f"{EXP_ID}.glb",
        "templates": templates,
        "interactive_nodes": sw.interactive_nodes + amm.interactive_nodes + volt.interactive_nodes,
        "emissive_materials": l1.emissive_materials + l2.emissive_materials,
        "sockets_world": {
            **{f"bat_{k}": blender_to_three_vec(v) for k, v in bat.terminals.items()},
            **{f"cap_{k}": blender_to_three_vec(v) for k, v in cap.terminals.items()},
            **{f"l1_{k}": blender_to_three_vec(v) for k, v in l1.terminals.items()},
            **{f"l2_{k}": blender_to_three_vec(v) for k, v in l2.terminals.items()},
        },
        "wire_splines": {
            "branch1": w_bat_fuse + w_fuse_sw + w_sw_l1 + w_l1_bat,
            "branch2": w_bat_fuse + w_fuse_sw + w_sw_amm + w_amm_cap + w_cap_l2 + w_l2_bat,
            "voltmeter": w_v_pos + w_v_neg,
        },
        "default_params": {
            "E": 6.0,
            "C_uF": 4700.0,
            "R_L1": 12.0,
            "R_L2": 12.0,
        },
        "camera_presets": [
            {"id": "default", "label": "المنظر الرئيسي", "pos": [0.05, 0.52, 0.72], "target": [0.0, 0.04, 0.0]},
            {"id": "top", "label": "منظر علوي", "pos": [0.0, 0.85, 0.14], "target": [0.0, 0.0, 0.0]},
            {"id": "focus", "label": "تقريب على المصباحين", "pos": [0.04, 0.24, 0.36], "target": [0.03, 0.04, -0.02]},
            {"id": "instrument", "label": "أجهزة القياس", "pos": [0.02, 0.28, 0.22], "target": [0.02, 0.08, -0.22]},
        ],
    }

    if export_glb:
        export_clean_glb(out_dir / f"{EXP_ID}.glb")
    write_experiment_meta_json(out_dir / f"{EXP_ID}_meta.json", meta)
    if render:
        render_cycles_preview(out_dir / f"{EXP_ID}_preview.png", (0.05, -0.78, 0.54), (0.0, 0.02, 0.05), samples=128)
    return meta


if __name__ == "__main__":
    build_scene(export_glb=True, render=False)

"""Experiment 2: RC Charge/Discharge & Microscopic Electron/Ion Flow (exp_rc_micro)."""

from pathlib import Path
from typing import Dict

from lab_electronics_props import (
    blender_to_three_vec,
    build_ammeter,
    build_capacitor,
    build_cutaway_capacitor,
    build_dc_power_supply,
    build_instancing_templates,
    build_jumper_wire,
    build_resistor,
    build_spdt_switch,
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

EXP_ID = "exp_rc_micro"


def build_scene(out_dir: Path = DEFAULT_OUT_DIR, export_glb: bool = True, render: bool = False) -> Dict:
    reset_clean_scene()
    setup_neutral_studio_world()
    col = get_or_create_collection("Exp_RC_Micro")

    ps = build_dc_power_supply("01_DC_Supply", voltage_text="12.0", location=(-0.30, 0.16, 0.0), col=col)
    spdt = build_spdt_switch("02_SPDT_Switch", location=(0.0, 0.16, 0.0), col=col)
    res = build_resistor("03_Resistor_R", bands=("red", "black", "brown", "gold"), location=(0.24, 0.16, 0.0), col=col)

    cut_cap = build_cutaway_capacitor("Cutaway_Capacitor", location=(0.0, -0.14, 0.0), col=col)
    cap_solid = build_capacitor("04_Electrolytic_Cap", location=(0.28, -0.14, 0.0), col=col)

    amm = build_ammeter("05_Ammeter_Signed", center_zero=True, location=(0.30, 0.01, 0.0), col=col)
    volt = build_voltmeter("06_Voltmeter", location=(-0.30, -0.14, 0.0), col=col)
    templates = build_instancing_templates(col)

    wires = get_or_create_collection("Wires", col)
    # Charging supply leg: PS(+) -> SPDT(t1)
    w_ps_sw1 = build_jumper_wire("Wire_PSPos_SPDT1", [ps.terminals["pos"], (-0.14, 0.22, 0.032), spdt.terminals["t1"]], (0.85, 0.12, 0.10), col=wires)
    # SPDT(C) -> Resistor(a)
    w_swc_res = build_jumper_wire("Wire_SPDTC_ResA", [spdt.terminals["c"], (0.12, 0.10, 0.028), res.terminals["a"]], (0.92, 0.56, 0.08), col=wires)
    # Resistor(b) -> Ammeter(+) -> Ammeter(-) -> Cutaway Cap Plate A
    w_res_amm = build_jumper_wire("Wire_ResB_AmmPos", [res.terminals["b"], (0.36, 0.10, 0.032), amm.terminals["pos"]], (0.12, 0.45, 0.88), col=wires)
    w_amm_capa = build_jumper_wire("Wire_AmmNeg_PlateA", [amm.terminals["neg"], (0.16, -0.04, 0.028), (-0.08, -0.08, 0.028), cut_cap.terminals["a"]], (0.12, 0.45, 0.88), col=wires)
    # Plate B return leg: Cutaway Cap(b) -> PS(-) & SPDT(t2)
    w_capb_psneg = build_jumper_wire(
        "Wire_PlateB_PSNeg",
        [cut_cap.terminals["b"], (0.08, -0.25, 0.024), (-0.38, -0.24, 0.024), (-0.38, 0.08, 0.028), ps.terminals["neg"]],
        (0.10, 0.12, 0.16),
        col=wires,
    )
    w_capb_sw2 = build_jumper_wire(
        "Wire_PlateB_SPDT2",
        [cut_cap.terminals["b"], (0.10, -0.02, 0.044), spdt.terminals["t2"]],
        (0.10, 0.68, 0.38),
        col=wires,
    )
    # Parallel Voltmeter across Cutaway Capacitor (Plate A / Plate B)
    w_v_pos = build_jumper_wire("Wire_VPos_PlateA", [volt.terminals["pos"], (-0.18, -0.18, 0.028), cut_cap.terminals["a"]], (0.10, 0.68, 0.38), col=wires)
    w_v_neg = build_jumper_wire("Wire_VNeg_PlateB", [volt.terminals["neg"], (-0.22, -0.28, 0.022), (0.10, -0.28, 0.022), cut_cap.terminals["b"]], (0.18, 0.22, 0.26), col=wires)
    # Companion bench capacitor parallel tap (mirrors main cutaway capacitor cleanly)
    w_cpar_a = build_jumper_wire("Wire_CapParA", [cut_cap.terminals["a"], (0.16, -0.22, 0.018), cap_solid.terminals["pos"]], (0.85, 0.12, 0.10), col=wires)
    w_cpar_b = build_jumper_wire("Wire_CapParB", [cut_cap.terminals["b"], (0.20, -0.20, 0.016), cap_solid.terminals["neg"]], (0.10, 0.12, 0.16), col=wires)

    # Ordered conventional-current spline arrays (Three.js drives electrons OPPOSITE conventional current I!)
    meta = {
        "experiment_id": EXP_ID,
        "title_ar": "شحن وتفريغ المكثفة مع الشرح المجهري لانتقال الإلكترونات",
        "unit_ar": "الظواهر الكهربائية",
        "glb_file": f"{EXP_ID}.glb",
        "templates": templates,
        "interactive_nodes": ps.interactive_nodes + spdt.interactive_nodes + amm.interactive_nodes + volt.interactive_nodes,
        "emissive_materials": [],
        "sockets_world": {
            "cut_cap_a": blender_to_three_vec(cut_cap.terminals["a"]),
            "cut_cap_b": blender_to_three_vec(cut_cap.terminals["b"]),
        },
        "cutaway_plates": {
            "plate_a_three": blender_to_three_vec((-0.032, -0.14, 0.042)),
            "plate_b_three": blender_to_three_vec((0.032, -0.14, 0.042)),
            "gap_direction_three": [1.0, 0.0, 0.0],
        },
        "wire_splines": {
            "charge_leg_a": w_ps_sw1 + w_swc_res + w_res_amm + w_amm_capa,
            "charge_leg_b": w_capb_psneg,
            "discharge_loop": list(reversed(w_capb_sw2)) + w_swc_res + w_res_amm + w_amm_capa,
            "voltmeter": w_v_pos + w_v_neg,
            "solid_cap_tap": w_cpar_a + w_cpar_b,
        },
        "default_params": {
            "E": 12.0,
            "R": 200.0,
            "C_uF": 100.0,
            "switch_pos": 1,
        },
        "camera_presets": [
            {"id": "default", "label": "المنظر الرئيسي", "pos": [0.02, 0.50, 0.72], "target": [0.0, 0.04, 0.0]},
            {"id": "focus", "label": "المكثفة المجهرية", "pos": [0.0, 0.22, 0.36], "target": [0.0, 0.04, 0.14]},
            {"id": "top", "label": "منظر علوي", "pos": [0.0, 0.86, 0.10], "target": [0.0, 0.0, 0.0]},
            {"id": "instrument", "label": "أجهزة القياس", "pos": [0.02, 0.32, 0.34], "target": [0.02, 0.06, -0.10]},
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

"""Experiment 5: Cathode Ray Oscilloscope (CRO) with Dual BNC Common-Ground Probes on RC/RL (exp_oscilloscope)."""

from pathlib import Path
from typing import Dict

from lab_electronics_props import (
    blender_to_three_vec,
    build_capacitor,
    build_dc_power_supply,
    build_inductor,
    build_instancing_templates,
    build_jumper_wire,
    build_oscilloscope,
    build_polarity_symbol,
    build_resistor,
    build_spdt_switch,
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

EXP_ID = "exp_oscilloscope"


def build_scene(out_dir: Path = DEFAULT_OUT_DIR, export_glb: bool = True, render: bool = False) -> Dict:
    reset_clean_scene()
    setup_neutral_studio_world()
    col = get_or_create_collection("Exp_Oscilloscope")

    # Oscilloscope centered rear-right, DC Supply rear-left, RC/RL test circuit in foreground
    cro = build_oscilloscope("Oscilloscope", location=(0.14, 0.16, 0.0), col=col)
    ps = build_dc_power_supply("01_DC_Supply", voltage_text="12.0", location=(-0.26, 0.16, 0.0), col=col)
    spdt = build_spdt_switch("02_SPDT_Switch", location=(-0.28, -0.10, 0.0), col=col)
    res = build_resistor("03_Resistor_R", bands=("red", "black", "brown", "gold"), location=(-0.06, -0.14, 0.0), col=col)
    cap = build_capacitor("04_Capacitor_C", location=(0.14, -0.14, 0.0), col=col)
    ind = build_inductor("05_Inductor_L", with_core=True, location=(0.34, -0.14, 0.0), col=col)
    templates = build_instancing_templates(col)

    wires = get_or_create_collection("Wires", col)
    # Test Circuit: PS(+) -> SPDT(1), SPDT(C) -> Cap(+), Cap(-) == Junction M <-> R(a), R(b) -> PS(-) & SPDT(2)
    w_ps_sw1 = build_jumper_wire("Wire_PSPos_SPDT1", [ps.terminals["pos"], (-0.22, 0.04, 0.032), spdt.terminals["t1"]], (0.85, 0.12, 0.10), col=wires)
    w_swc_cap = build_jumper_wire("Wire_SPDTC_CapPos", [spdt.terminals["c"], (-0.12, -0.02, 0.040), (0.16, -0.02, 0.040), cap.terminals["pos"]], (0.85, 0.12, 0.10), col=wires)

    # Shared common-ground junction node M cleanly positioned between Resistor and Capacitor/Inductor
    common_m = (0.04, -0.16, 0.028)
    build_polarity_symbol("Common_Ground_Symbol", "ground", (0.04, -0.22, 0.012), col=col)
    w_cap_res = build_jumper_wire("Wire_CapNeg_M_ResA", [cap.terminals["neg"], common_m, res.terminals["a"]], (0.10, 0.12, 0.16), col=wires)
    w_res_psneg = build_jumper_wire("Wire_ResB_PSNeg", [res.terminals["b"], (-0.02, -0.26, 0.022), (-0.38, -0.24, 0.022), (-0.38, 0.08, 0.028), ps.terminals["neg"]], (0.10, 0.12, 0.16), col=wires)
    w_res_sw2 = build_jumper_wire("Wire_ResB_SPDT2", [res.terminals["b"], (-0.14, -0.18, 0.026), spdt.terminals["t2"]], (0.92, 0.56, 0.08), col=wires)
    # Companion RL link lines
    w_rl_tap = build_jumper_wire("Wire_Ind_Tap", [cap.terminals["pos"], (0.24, -0.06, 0.022), ind.terminals["a"]], (0.92, 0.56, 0.08), col=wires)

    # Dual Coaxial BNC Probes:
    # BOTH Black Ground Clips share `common_m` (pedagogical common-ground rule — zero short circuit!)
    # CH1 Red measures u_C across Cap(+) relative to M; CH2 Red measures -u_R at R(b) relative to M (Btn_INV_CH2 flips sign)
    w_ch1_sig = build_jumper_wire(
        "Probe_CH1_Signal",
        [cro.terminals["ch1_bnc"], (0.17, 0.00, 0.056), cap.terminals["pos"]],
        (0.08, 0.44, 0.90),
        col=wires,
    )
    w_ch1_gnd = build_jumper_wire(
        "Probe_CH1_Ground",
        [cro.terminals["ch1_bnc"], (0.10, -0.04, 0.048), common_m],
        (0.09, 0.10, 0.13),
        col=wires,
    )
    w_ch2_sig = build_jumper_wire(
        "Probe_CH2_Signal",
        [cro.terminals["ch2_bnc"], (0.22, -0.02, 0.062), (-0.02, -0.06, 0.052), res.terminals["b"]],
        (0.86, 0.14, 0.14),
        col=wires,
    )
    w_ch2_gnd = build_jumper_wire(
        "Probe_CH2_Ground",
        [cro.terminals["ch2_bnc"], (0.14, -0.06, 0.046), common_m],
        (0.09, 0.10, 0.13),
        col=wires,
    )

    meta = {
        "experiment_id": EXP_ID,
        "title_ar": "استعمال راسم الاهتزاز المهبطي",
        "unit_ar": "الظواهر الكهربائية",
        "glb_file": f"{EXP_ID}.glb",
        "templates": templates,
        "interactive_nodes": cro.interactive_nodes + ps.interactive_nodes + spdt.interactive_nodes + ind.interactive_nodes,
        "emissive_materials": cro.emissive_materials,
        "sockets_world": {
            "common_ground": blender_to_three_vec(common_m),
            "ch1_bnc": blender_to_three_vec(cro.terminals["ch1_bnc"]),
            "ch2_bnc": blender_to_three_vec(cro.terminals["ch2_bnc"]),
        },
        "wire_splines": {
            "rc_loop": w_ps_sw1 + w_swc_cap + w_cap_res + w_res_psneg,
            "ch1_probe": w_ch1_sig,
            "ch2_probe": w_ch2_sig,
            "ground_leads": w_ch1_gnd + w_ch2_gnd,
            "rl_tap": w_rl_tap,
            "discharge": w_res_sw2,
        },
        "default_params": {
            "E": 12.0,
            "R": 200.0,
            "C_uF": 100.0,
            "L_H": 0.8,
            "r": 10.0,
            "circuit_mode": "rc",
            "switch_pos": 1,
            "inv_ch2": 1,
            "dual_mode": 1,
            "hold_run": 1,
        },
        "camera_presets": [
            {"id": "default", "label": "المنظر الرئيسي", "pos": [0.02, 0.44, 0.70], "target": [0.02, 0.06, 0.0]},
            {"id": "instrument", "label": "شاشة راسم الاهتزاز", "pos": [0.10, 0.22, 0.34], "target": [0.10, 0.10, -0.10]},
            {"id": "focus", "label": "الدارة والتوصيل المشترك", "pos": [0.0, 0.28, 0.44], "target": [0.0, 0.02, 0.14]},
            {"id": "top", "label": "منظر علوي", "pos": [0.02, 0.84, 0.14], "target": [0.02, 0.0, 0.0]},
        ],
    }

    if export_glb:
        export_clean_glb(out_dir / f"{EXP_ID}.glb")
    write_experiment_meta_json(out_dir / f"{EXP_ID}_meta.json", meta)
    if render:
        render_cycles_preview(out_dir / f"{EXP_ID}_preview.png", (0.04, -0.78, 0.52), (0.02, 0.02, 0.06), samples=128)
    return meta


if __name__ == "__main__":
    build_scene(export_glb=True, render=False)

"""Unified runner for the 5 Blender 5.3.1 Electrical Phenomena experiments."""

import argparse
import os
import subprocess
import sys
from pathlib import Path
from typing import Dict, List

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from lab_shared_props import DEFAULT_OUT_DIR, discover_blender_executable


EXPERIMENTS = [
    "exp_rc_lamps",
    "exp_rc_micro",
    "exp_rl_lamps",
    "exp_rl_magnetic",
    "exp_oscilloscope",
]


def _inside_blender() -> bool:
    try:
        import bpy  # noqa: F401
        return True
    except ImportError:
        return False


def _run_in_blender(selected: List[str], out_dir: Path, do_export: bool, do_render: bool) -> None:
    import importlib

    results: List[Dict] = []
    for mod_name in selected:
        mod = importlib.import_module(mod_name)
        meta = mod.build_scene(out_dir=out_dir, export_glb=do_export, render=do_render)
        glb_path = out_dir / f"{mod_name}.glb"
        meta_path = out_dir / f"{mod_name}_meta.json"
        glb_kb = (glb_path.stat().st_size / 1024.0) if glb_path.is_file() else 0.0
        print(
            f"[OK] {mod_name}: GLB={glb_path.name} ({glb_kb:.1f} KB), "
            f"Meta={meta_path.name}, Interactive={len(meta.get('interactive_nodes', []))}"
        )
        results.append(meta)


def main(argv: List[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build 5 Electrical Phenomena GLBs & metadata")
    parser.add_argument("--only", nargs="*", choices=EXPERIMENTS, help="Build only specific experiment(s)")
    parser.add_argument("--export-glb", action="store_true", default=True, help="Export binary GLB files (default True)")
    parser.add_argument("--no-export-glb", dest="export_glb", action="store_false", help="Skip GLB export")
    parser.add_argument("--render", action="store_true", default=False, help="Run 128-sample Cycles preview renders")
    parser.add_argument("--skip-render", action="store_true", default=True, help="Skip slow Cycles renders")
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR, help="Output directory for GLB & meta JSON")
    parser.add_argument("--blender-path", type=str, default=None, help="Explicit path to Blender executable")
    args, _unknown = parser.parse_known_args(argv)

    selected = args.only if args.only else list(EXPERIMENTS)
    do_render = bool(args.render) and not bool(args.skip_render and not args.render)

    if _inside_blender():
        _run_in_blender(selected, args.out_dir, args.export_glb, do_render)
        return 0

    blender_exe = discover_blender_executable(args.blender_path)
    if not blender_exe:
        print("ERROR: Could not find Blender 5.3+ executable. Pass --blender-path.", file=sys.stderr)
        return 2

    cmd = [
        blender_exe,
        "--background",
        "--python",
        str(Path(__file__).resolve()),
        "--",
        "--out-dir",
        str(args.out_dir),
    ]
    if args.only:
        cmd.extend(["--only", *args.only])
    if not args.export_glb:
        cmd.append("--no-export-glb")
    if args.render:
        cmd.append("--render")

    print(f"Launching Blender: {blender_exe}")
    proc = subprocess.run(cmd, check=False)
    return int(proc.returncode)


if __name__ == "__main__":
    # When invoked by Blender, CLI args follow "--"
    cli_args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    raise SystemExit(main(cli_args))

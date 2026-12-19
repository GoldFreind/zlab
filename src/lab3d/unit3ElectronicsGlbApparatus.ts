import * as THREE from 'three';
import expRcLampsUrl from '../assets/electricity/exp_rc_lamps.glb?url';
import expRcMicroUrl from '../assets/electricity/exp_rc_micro.glb?url';
import expRlLampsUrl from '../assets/electricity/exp_rl_lamps.glb?url';
import expRlMagneticUrl from '../assets/electricity/exp_rl_magnetic.glb?url';
import expOscilloscopeUrl from '../assets/electricity/exp_oscilloscope.glb?url';
import expRcLampsMeta from '../assets/electricity/exp_rc_lamps_meta.json';
import expRcMicroMeta from '../assets/electricity/exp_rc_micro_meta.json';
import expRlLampsMeta from '../assets/electricity/exp_rl_lamps_meta.json';
import expRlMagneticMeta from '../assets/electricity/exp_rl_magnetic_meta.json';
import expOscilloscopeMeta from '../assets/electricity/exp_oscilloscope_meta.json';
import { createConfiguredGltfLoader, disposeGlbScene, tuneGlbGlassAndLiquidMaterial } from './glbLoader';
import { LabMaterialLibrary, makeContactShadow } from './materials';
import { ApparatusHandle } from './apparatusFactory';
import {
  ElectricalExpId,
  ElectricalSolverOutput,
  computeElectricalExperimentState,
} from '../physics/useElectricalSolver';

export const ELEC_GLB_SCALE = 3.8;
const ELEC_GLB_OFFSET_Y = 0.01;
const ELEC_GLB_OFFSET_Z = 0.14;

export interface ElectronicsExpMeta {
  experiment_id: string;
  title_ar: string;
  unit_ar: string;
  glb_file: string;
  templates?: Record<string, string>;
  interactive_nodes: { name: string; axis: string; min: number; max: number }[];
  emissive_materials: string[];
  sockets_world: Record<string, number[]>;
  cutaway_plates?: {
    plate_a_three: number[];
    plate_b_three: number[];
    gap_direction_three: number[];
  };
  wire_splines: Record<string, number[][]>;
  default_params: Record<string, number | string>;
  camera_presets: { id: string; label: string; pos: number[]; target: number[] }[];
}

const GLB_URLS: Record<ElectricalExpId, string> = {
  exp_rc_lamps: expRcLampsUrl,
  exp_rc_micro: expRcMicroUrl,
  exp_rl_lamps: expRlLampsUrl,
  exp_rl_magnetic: expRlMagneticUrl,
  exp_oscilloscope: expOscilloscopeUrl,
};

const GLB_METAS: Record<ElectricalExpId, ElectronicsExpMeta> = {
  exp_rc_lamps: expRcLampsMeta as unknown as ElectronicsExpMeta,
  exp_rc_micro: expRcMicroMeta as unknown as ElectronicsExpMeta,
  exp_rl_lamps: expRlLampsMeta as unknown as ElectronicsExpMeta,
  exp_rl_magnetic: expRlMagneticMeta as unknown as ElectronicsExpMeta,
  exp_oscilloscope: expOscilloscopeMeta as unknown as ElectronicsExpMeta,
};

export function getElectronicsCameraPresetsForExp(expId: ElectricalExpId) {
  const meta = GLB_METAS[expId];
  const mapPreset = (id: string, fallbackPos: [number, number, number], fallbackTarget: [number, number, number], fallbackLabel: string) => {
    const p = meta.camera_presets.find((c) => c.id === id) ?? meta.camera_presets[0];
    if (!p) return { label: fallbackLabel, pos: fallbackPos, target: fallbackTarget };
    return {
      label: p.label,
      pos: [
        p.pos[0] * ELEC_GLB_SCALE,
        p.pos[1] * ELEC_GLB_SCALE + ELEC_GLB_OFFSET_Y,
        p.pos[2] * ELEC_GLB_SCALE + ELEC_GLB_OFFSET_Z,
      ] as [number, number, number],
      target: [
        p.target[0] * ELEC_GLB_SCALE,
        p.target[1] * ELEC_GLB_SCALE + ELEC_GLB_OFFSET_Y,
        p.target[2] * ELEC_GLB_SCALE + ELEC_GLB_OFFSET_Z,
      ] as [number, number, number],
    };
  };
  return {
    defaultPreset: mapPreset('default', [0.05, 1.95, 2.85], [0, 0.15, 0.14], 'المنظر الرئيسي'),
    top: mapPreset('top', [0.0, 3.25, 0.65], [0, 0.05, 0.14], 'منظر علوي'),
    instrument: mapPreset('instrument', [0.35, 1.15, 1.45], [0.25, 0.32, -0.35], 'أجهزة القياس'),
    focus: mapPreset('focus', [0.0, 0.95, 1.55], [0.0, 0.15, 0.14], 'تقريب على الدارة'),
  };
}

function sampleSpline(pts: THREE.Vector3[], uRaw: number, outPos: THREE.Vector3, outTan?: THREE.Vector3) {
  if (pts.length === 0) return;
  if (pts.length === 1) {
    outPos.copy(pts[0]);
    if (outTan) outTan.set(1, 0, 0);
    return;
  }
  const u = ((uRaw % 1) + 1) % 1;
  const scaled = u * (pts.length - 1);
  const i0 = Math.min(pts.length - 2, Math.floor(scaled));
  const frac = scaled - i0;
  outPos.lerpVectors(pts[i0], pts[i0 + 1], frac);
  if (outTan) {
    outTan.subVectors(pts[i0 + 1], pts[i0]);
    if (outTan.lengthSq() < 1e-9) outTan.set(1, 0, 0);
    else outTan.normalize();
  }
}

function createDashedFieldCanvasTexture(): { tex: THREE.CanvasTexture; drawScroll: (offset: number, alpha: number) => void } {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(4, 1);

  ctx.clearRect(0, 0, 256, 32);
  ctx.fillStyle = '#06b6d4';
  for (let x = 0; x < 256; x += 32) {
    ctx.fillRect(x, 0, 20, 32);
  }
  tex.needsUpdate = true;

  const drawScroll = (offset: number, alpha: number) => {
    tex.offset.x = -offset;
    if (alpha < 0.05) {
      tex.repeat.set(4, 1);
    }
  };
  return { tex, drawScroll };
}

function createLiveCroCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  let lastSig = '';

  const draw = (
    out: ElectricalSolverOutput,
    vDiv1: number,
    vDiv2: number,
    msDiv: number,
    posY1: number,
    posY2: number,
    invCh2: boolean,
    dualMode: boolean,
    holdRun: boolean,
    circuitMode: 'rc' | 'rl',
  ) => {
    const sig = `${out.tSec.toFixed(3)}|${out.tauSec.toFixed(4)}|${vDiv1}|${vDiv2}|${msDiv}|${posY1.toFixed(1)}|${posY2.toFixed(1)}|${invCh2 ? 1 : 0}|${dualMode ? 1 : 0}|${holdRun ? 1 : 0}|${circuitMode}|${out.ch1Samples[10]?.toFixed(2)}`;
    if (sig === lastSig) return;
    lastSig = sig;

    // Deep P31 phosphor screen dark slate-emerald background
    ctx.fillStyle = '#031214';
    ctx.fillRect(0, 0, 512, 384);

    const padX = 26;
    const padY = 44;
    const w = 460;
    const h = 296;

    // 10 x 8 graticule divisions
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.22)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 10; i++) {
      const gx = padX + (i / 10) * w;
      ctx.beginPath();
      ctx.moveTo(gx, padY);
      ctx.lineTo(gx, padY + h);
      ctx.stroke();
    }
    for (let j = 0; j <= 8; j++) {
      const gy = padY + (j / 8) * h;
      ctx.beginPath();
      ctx.moveTo(padX, gy);
      ctx.lineTo(padX + w, gy);
      ctx.stroke();
    }

    // Center crosshairs with tick marks
    const midX = padX + w * 0.5;
    const midY = padY + h * 0.5;
    ctx.strokeStyle = 'rgba(94, 234, 212, 0.42)';
    ctx.beginPath();
    ctx.moveTo(padX, midY);
    ctx.lineTo(padX + w, midY);
    ctx.moveTo(midX, padY);
    ctx.lineTo(midX, padY + h);
    ctx.stroke();

    const pxPerDivX = w / 10;
    const pxPerDivY = h / 8;

    const plotTrace = (samples: number[], vDiv: number, posYDiv: number, strokeCol: string) => {
      if (samples.length < 2) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(padX, padY, w, h);
      ctx.clip();
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 2.8;
      ctx.shadowColor = strokeCol;
      ctx.shadowBlur = 7;
      ctx.beginPath();
      for (let i = 0; i < samples.length; i++) {
        const px = padX + (i / (samples.length - 1)) * w;
        const divY = samples[i] / Math.max(0.2, vDiv) + posYDiv;
        const py = midY - divY * pxPerDivY;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
    };

    plotTrace(out.ch1Samples, vDiv1, posY1, '#facc15');
    if (dualMode) {
      plotTrace(out.ch2Samples, vDiv2, posY2, '#38bdf8');
    }

    // Playhead beam dot on CH1
    const sweepRatio = Math.min(1, out.tSec / Math.max(1e-5, out.maxDisplayTimeSec));
    const beamX = padX + sweepRatio * w;
    const beamY = midY - (out.uMainV / Math.max(0.2, vDiv1) + posY1) * pxPerDivY;
    if (beamY >= padY && beamY <= padY + h) {
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(beamX, beamY, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Header telemetry bar
    ctx.fillStyle = '#facc15';
    ctx.font = 'bold 14px monospace';
    ctx.fillText(`CH1 ${circuitMode === 'rc' ? 'uC' : 'uL'}: ${vDiv1.toFixed(1)}V/d`, 26, 26);

    ctx.fillStyle = dualMode ? '#38bdf8' : '#64748b';
    ctx.fillText(`CH2 uR${invCh2 ? ' (INV)' : ' (-)'}: ${vDiv2.toFixed(1)}V/d`, 196, 26);

    ctx.fillStyle = holdRun ? '#4ade80' : '#fb7185';
    ctx.textAlign = 'right';
    ctx.fillText(`${msDiv.toFixed(0)}ms/d | ${holdRun ? 'RUN' : 'HOLD'}`, 486, 26);
    ctx.textAlign = 'left';

    // Footer measurements
    ctx.fillStyle = '#99f6e4';
    ctx.font = 'bold 13px monospace';
    const tauMs = out.tauSec * 1000.0;
    ctx.fillText(`tau = ${tauMs.toFixed(2)} ms   t = ${(out.tSec * 1000).toFixed(1)} ms`, 26, 366);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(`E_peak=${Math.max(...out.ch1Samples.map(Math.abs), 0).toFixed(1)}V`, 486, 366);
    ctx.textAlign = 'left';

    // Tiny helper variable keeps pxPerDivX semantically meaningful
    void pxPerDivX;
    tex.needsUpdate = true;
  };

  return { tex, draw };
}

export function createUnit3ElectronicsGlbApparatus(
  expId: ElectricalExpId,
  mats: LabMaterialLibrary,
  onLoaded?: () => void,
): ApparatusHandle {
  const group = new THREE.Group();
  const rootPivot = new THREE.Group();
  rootPivot.scale.setScalar(ELEC_GLB_SCALE);
  rootPivot.position.set(0, ELEC_GLB_OFFSET_Y, ELEC_GLB_OFFSET_Z);
  group.add(rootPivot);

  group.add(makeContactShadow(mats.contactShadowTexture, 2.25, 0, ELEC_GLB_OFFSET_Z));

  const meta = GLB_METAS[expId];
  const presetBundle = getElectronicsCameraPresetsForExp(expId);
  const disposables: { dispose: () => void }[] = [];
  let disposed = false;
  let glbRoot: THREE.Group | null = null;

  const croCanvas = expId === 'exp_oscilloscope' ? createLiveCroCanvas() : null;
  if (croCanvas) disposables.push(croCanvas.tex);

  const bfieldTexHandle = expId === 'exp_rl_magnetic' ? createDashedFieldCanvasTexture() : null;
  if (bfieldTexHandle) disposables.push(bfieldTexHandle.tex);

  // Dynamic runtime handles bound once GLB resolves
  const nodeMap = new Map<string, THREE.Object3D>();
  const matMap = new Map<string, THREE.Material>();

  interface SplineInstancedStream {
    pts: THREE.Vector3[];
    mesh: THREE.InstancedMesh;
    count: number;
    phase: number;
  }
  const electronStreams: SplineInstancedStream[] = [];
  let cutawayStaticPlus: THREE.InstancedMesh | null = null;
  let cutawayStaticMinus: THREE.InstancedMesh | null = null;
  let cutawayEArrows: THREE.InstancedMesh | null = null;
  let bfieldArrowStream: { loops: THREE.Vector3[][]; mesh: THREE.InstancedMesh; phase: number } | null = null;

  const buildSplineVecs = (raw: number[][] | undefined): THREE.Vector3[] =>
    (raw ?? []).map((p) => new THREE.Vector3(p[0], p[1], p[2]));

  const loader = createConfiguredGltfLoader();
  loader.load(
    GLB_URLS[expId],
    (gltf) => {
      if (disposed) {
        disposeGlbScene(gltf.scene);
        return;
      }
      glbRoot = gltf.scene;
      rootPivot.add(glbRoot);

      glbRoot.traverse((obj) => {
        if (obj.name) nodeMap.set(obj.name, obj);
        if (!(obj instanceof THREE.Mesh)) return;
        const mList = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mList) {
          if (!m) continue;
          if (m.name) matMap.set(m.name, m);
          if (m.name === 'Glass_Clear_Elec' || m.name === 'Glass_Clear') {
            tuneGlbGlassAndLiquidMaterial(m, mats.isSoftwareGl, 'glass');
            obj.renderOrder = 10;
          } else if (m.name === 'Mat_Scope_Screen' && croCanvas && m instanceof THREE.MeshStandardMaterial) {
            m.map = croCanvas.tex;
            m.emissiveMap = croCanvas.tex;
            m.emissive = new THREE.Color(0xffffff);
            m.emissiveIntensity = 0.85;
            m.roughness = 0.14;
            m.needsUpdate = true;
          } else if (m.name === 'Mat_BField_Loop' && bfieldTexHandle && m instanceof THREE.MeshStandardMaterial) {
            m.alphaMap = bfieldTexHandle.tex;
            m.transparent = true;
            m.depthWrite = false;
            m.needsUpdate = true;
          }
        }

        // Tag interactive click/drag objects cleanly
        if (obj.name.startsWith('Switch_ChromeLever') || obj.name === 'Switch_Pivot') {
          obj.userData = { action: 'toggleSwitchPos', hint: 'النقر على القاطعة K' };
        } else if (obj.name.startsWith('Switch_SPDT_Lever') || obj.name === 'Switch_SPDT_Pivot') {
          obj.userData = { action: 'toggleSwitchPos', hint: 'تبديل موضع البادلة K' };
        } else if (obj.name.startsWith('Inductor_IronCore')) {
          obj.userData = { action: 'toggleIronCore', hint: 'تحريك النواة الحديدية' };
        } else if (obj.name === 'Btn_INV_CH2') {
          obj.userData = { action: 'toggleInvCh2', hint: 'عكس القناة CH2' };
        } else if (obj.name === 'Btn_HOLD_RUN') {
          obj.userData = { action: 'toggleHoldRun', hint: 'إيقاف/تشغيل المسح HOLD/RUN' };
        } else if (obj.name === 'Btn_DUAL') {
          obj.userData = { action: 'toggleDualMode', hint: 'تفعيل وضع DUAL' };
        }
      });

      // Setup single-template InstancedMesh drivers inside glbRoot (zero churn!)
      const elecMesh = nodeMap.get('Electron_Template') as THREE.Mesh | undefined;
      const ionMesh = nodeMap.get('Plus_Ion_Template') as THREE.Mesh | undefined;
      const eArrowMesh = nodeMap.get('EField_Arrow_Template') as THREE.Mesh | undefined;
      const bArrowMesh = nodeMap.get('BField_Arrow_Template') as THREE.Mesh | undefined;

      // Hide parked template geometry underground while keeping geometry/material shared
      [elecMesh, ionMesh, eArrowMesh, bArrowMesh].forEach((tpl) => {
        if (tpl) tpl.visible = false;
      });

      if (elecMesh) {
        const branchKeys =
          expId === 'exp_rc_lamps' || expId === 'exp_rl_lamps'
            ? ['branch1', 'branch2']
            : expId === 'exp_rc_micro'
              ? ['charge_leg_a', 'charge_leg_b', 'discharge_loop']
              : expId === 'exp_rl_magnetic'
                ? ['turn_on_loop', 'freewheel_loop']
                : ['rc_loop'];

        for (const bk of branchKeys) {
          const pts = buildSplineVecs(meta.wire_splines[bk]);
          if (pts.length < 2) continue;
          const cnt = bk === 'branch1' || bk === 'branch2' ? 24 : 32;
          const inst = new THREE.InstancedMesh(elecMesh.geometry, elecMesh.material, cnt);
          inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          inst.frustumCulled = false;
          glbRoot.add(inst);
          disposables.push(inst);
          electronStreams.push({ pts, mesh: inst, count: cnt, phase: 0 });
        }

        // Static + ions & - electrons on Cutaway_Capacitor plates (Exp 2)
        if (expId === 'exp_rc_micro' && meta.cutaway_plates) {
          const [ax, ay, az] = meta.cutaway_plates.plate_a_three;
          const [bx, by, bz] = meta.cutaway_plates.plate_b_three;
          if (ionMesh) {
            cutawayStaticPlus = new THREE.InstancedMesh(ionMesh.geometry, ionMesh.material, 12);
            cutawayStaticPlus.frustumCulled = false;
            glbRoot.add(cutawayStaticPlus);
            disposables.push(cutawayStaticPlus);
            const m4 = new THREE.Matrix4();
            for (let k = 0; k < 12; k++) {
              const r = Math.floor(k / 3);
              const c = k % 3;
              m4.makeTranslation(ax - 0.004, ay - 0.018 + r * 0.012, az - 0.018 + c * 0.018);
              cutawayStaticPlus.setMatrixAt(k, m4);
            }
            cutawayStaticPlus.instanceMatrix.needsUpdate = true;
          }
          cutawayStaticMinus = new THREE.InstancedMesh(elecMesh.geometry, elecMesh.material, 12);
          cutawayStaticMinus.frustumCulled = false;
          glbRoot.add(cutawayStaticMinus);
          disposables.push(cutawayStaticMinus);
          const m4m = new THREE.Matrix4();
          for (let k = 0; k < 12; k++) {
            const r = Math.floor(k / 3);
            const c = k % 3;
            m4m.makeTranslation(bx + 0.004, by - 0.018 + r * 0.012, bz - 0.018 + c * 0.018);
            cutawayStaticMinus.setMatrixAt(k, m4m);
          }
          cutawayStaticMinus.instanceMatrix.needsUpdate = true;

          if (eArrowMesh) {
            cutawayEArrows = new THREE.InstancedMesh(eArrowMesh.geometry, eArrowMesh.material, 9);
            cutawayEArrows.frustumCulled = false;
            glbRoot.add(cutawayEArrows);
            disposables.push(cutawayEArrows);
          }
        }
      }

      if (expId === 'exp_rl_magnetic' && bArrowMesh) {
        const loops: THREE.Vector3[][] = [];
        for (let i = 1; i <= 8; i++) {
          const pts = buildSplineVecs(meta.wire_splines[`BField_Loop_${i}`]);
          if (pts.length > 2) loops.push(pts);
        }
        if (loops.length > 0) {
          const inst = new THREE.InstancedMesh(bArrowMesh.geometry, bArrowMesh.material, loops.length * 3);
          inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          inst.frustumCulled = false;
          glbRoot.add(inst);
          disposables.push(inst);
          bfieldArrowStream = { loops, mesh: inst, phase: 0 };
        }
      }

      onLoaded?.();
    },
    undefined,
    (err) => {
      console.error(`Failed loading ${expId}.glb:`, err);
    },
  );

  const tmpPos = new THREE.Vector3();
  const tmpTan = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  const tmpMat = new THREE.Matrix4();
  const xAxis = new THREE.Vector3(1, 0, 0);
  let prevElapsed = 0;

  return {
    group,
    defaultCameraPos: new THREE.Vector3(...presetBundle.defaultPreset.pos),
    defaultCameraTarget: new THREE.Vector3(...presetBundle.defaultPreset.target),
    loupePos: new THREE.Vector3(...presetBundle.instrument.pos),
    loupeTarget: new THREE.Vector3(...presetBundle.instrument.target),
    getInteractiveCursor: (hitObj) => {
      if (hitObj.userData?.action) return 'pointer';
      return null;
    },
    handleInteractiveClick: (hitObj) => {
      const act = hitObj.userData?.action;
      if (act === 'toggleSwitchPos') return { action: 'toggleSwitchPos' };
      // Other local interactions update directly or notify App via SceneDragAction if desired
      return null;
    },
    update: (vs, elapsed) => {
      const dt = Math.max(0, Math.min(0.08, elapsed - prevElapsed));
      prevElapsed = elapsed;

      const swPos = Math.round(vs.switchPos ?? 1) as 0 | 1 | 2;
      const out = computeElectricalExperimentState({
        expId,
        simTimeSec: vs.simTimeSec ?? 0,
        switchPos: swPos,
        emf: vs.emf ?? (Number(meta.default_params.E) || 12),
        R: vs.rVal ?? (Number(meta.default_params.R) || 200),
        rCoil: vs.rIntVal ?? (Number(meta.default_params.r) || 10),
        C_uF: vs.cVal ?? (Number(meta.default_params.C_uF) || 100),
        L_H: vs.lVal ?? (Number(meta.default_params.L_H ?? meta.default_params.L_iron) || 1.2),
        R_L1: 12,
        R_L2: 12,
        ironCoreInserted: (vs.ironCoreInserted ?? 1) >= 0.5,
        diodeConnected: (vs.diodeConnected ?? 1) >= 0.5,
        scopeCircuitMode: (vs.isRL ?? 0) >= 0.5 ? 'rl' : 'rc',
        vDivCh1: vs.vDivCh1 ?? 5,
        vDivCh2: vs.vDivCh2 ?? 5,
        msDiv: vs.msDiv ?? 20,
        posY1: vs.posY1 ?? -1.5,
        posY2: vs.posY2 ?? 1.5,
        invCh2: (vs.invCh2 ?? 1) >= 0.5,
        dualMode: (vs.dualMode ?? 1) >= 0.5,
        holdRun: (vs.holdRun ?? 1) >= 0.5,
      });

      // 1. Interactive Switches & Iron Core & Freewheeling Diode
      const swPiv = nodeMap.get('Switch_Pivot');
      if (swPiv) {
        swPiv.rotation.y = swPos === 0 ? 0.38 : -0.34;
      }
      const spdtPiv = nodeMap.get('Switch_SPDT_Pivot');
      if (spdtPiv) {
        spdtPiv.rotation.y = swPos === 1 ? -0.46 : swPos === 2 ? 0.46 : 0.0;
      }
      const corePiv = nodeMap.get('Inductor_Core_Pivot');
      if (corePiv) {
        const targetX = (vs.ironCoreInserted ?? 1) >= 0.5 ? 0.0 : 0.068;
        corePiv.position.x += (targetX - corePiv.position.x) * Math.min(1, 10 * dt || 1);
      }
      const diodeRoot = nodeMap.get('Diode_Module');
      if (diodeRoot) {
        diodeRoot.visible = (vs.diodeConnected ?? 1) >= 0.5;
      }

      // 2. Incandescent Lamp Emissives (L1 / L2)
      const matL1 = matMap.get('Mat_Filament_L1');
      if (matL1 instanceof THREE.MeshStandardMaterial) {
        matL1.emissiveIntensity = 0.08 + out.l1Brightness * 4.5;
        matL1.emissive.setHex(out.l1Brightness > 0.1 ? 0xffb84d : 0x553311);
      }
      const matL2 = matMap.get('Mat_Filament_L2');
      if (matL2 instanceof THREE.MeshStandardMaterial) {
        matL2.emissiveIntensity = 0.08 + out.l2Brightness * 4.5;
        matL2.emissive.setHex(out.l2Brightness > 0.1 ? 0xffb84d : 0x553311);
      }

      // 3. Benchtop Analog Meter Needles (Ammeter & Voltmeter rotate around Z inside face frame = local Y in Blender Y-up swap!)
      for (const n of ['04_Ammeter_Needle_Pivot', '05_Ammeter_Signed_Needle_Pivot']) {
        const piv = nodeMap.get(n);
        if (piv) {
          const isSigned = n.includes('Signed');
          piv.rotation.y = isSigned ? out.ammeterNorm * 0.78 : (out.ammeterNorm - 0.5) * -1.45;
        }
      }
      for (const n of ['05_Voltmeter_Needle_Pivot', '06_Voltmeter_Needle_Pivot']) {
        const piv = nodeMap.get(n);
        if (piv) {
          piv.rotation.y = (0.5 - out.voltmeterNorm) * 1.45;
        }
      }

      // 4. InstancedMesh Electron Flow along circuit splines
      if (electronStreams.length > 0) {
        for (let sIdx = 0; sIdx < electronStreams.length; sIdx++) {
          const st = electronStreams[sIdx];
          let speed = out.electronSpeedNorm;
          let visible = Math.abs(speed) > 0.015;
          if (expId === 'exp_rc_lamps' || expId === 'exp_rl_lamps') {
            speed = sIdx === 0 ? (swPos !== 0 ? -1.0 : 0) : out.electronSpeedNorm;
            visible = Math.abs(speed) > 0.015;
          } else if (expId === 'exp_rc_micro') {
            const isChargeLeg = sIdx < 2;
            visible = isChargeLeg ? swPos === 1 && Math.abs(speed) > 0.015 : swPos === 2 && Math.abs(speed) > 0.015;
          } else if (expId === 'exp_rl_magnetic') {
            visible = sIdx === 0 ? swPos === 1 && Math.abs(speed) > 0.015 : swPos !== 1 && (vs.diodeConnected ?? 1) >= 0.5 && Math.abs(speed) > 0.015;
          }

          st.mesh.visible = visible;
          if (visible) {
            st.phase = (st.phase + speed * dt * 0.65) % 1;
            const sc = 0.8 + 0.35 * Math.min(1, Math.abs(speed));
            tmpScale.setScalar(sc);
            for (let i = 0; i < st.count; i++) {
              sampleSpline(st.pts, st.phase + i / st.count, tmpPos);
              tmpMat.compose(tmpPos, tmpQuat.identity(), tmpScale);
              st.mesh.setMatrixAt(i, tmpMat);
            }
            st.mesh.instanceMatrix.needsUpdate = true;
          }
        }
      }

      // 5. Cutaway Capacitor Plates (+ ions / - electrons) and E-field arrows (Exp 2)
      if (expId === 'exp_rc_micro' && meta.cutaway_plates) {
        const q = out.plateChargeRatio;
        const activeCharges = Math.round(q * 12);
        if (cutawayStaticPlus) {
          cutawayStaticPlus.visible = activeCharges > 0;
          cutawayStaticPlus.count = activeCharges;
        }
        if (cutawayStaticMinus) {
          cutawayStaticMinus.visible = activeCharges > 0;
          cutawayStaticMinus.count = activeCharges;
        }
        if (cutawayEArrows) {
          cutawayEArrows.visible = q > 0.05;
          if (q > 0.05) {
            const [ax, ay, az] = meta.cutaway_plates.plate_a_three;
            const [bx] = meta.cutaway_plates.plate_b_three;
            const midX = (ax + bx) * 0.5;
            tmpScale.set(0.5 + 0.75 * q, 0.7 + 0.4 * q, 0.7 + 0.4 * q);
            tmpQuat.identity();
            for (let i = 0; i < 9; i++) {
              const r = Math.floor(i / 3);
              const c = i % 3;
              tmpPos.set(midX, ay - 0.015 + r * 0.015, az - 0.015 + c * 0.015);
              tmpMat.compose(tmpPos, tmpQuat, tmpScale);
              cutawayEArrows.setMatrixAt(i, tmpMat);
            }
            cutawayEArrows.instanceMatrix.needsUpdate = true;
          }
        }
      }

      // 6. Magnetic Field Loops + Compasses + Switch Spark (Exp 4)
      if (expId === 'exp_rl_magnetic') {
        const sparkNode = nodeMap.get('Switch_Spark');
        const sparkMat = matMap.get('Mat_Switch_Spark');
        if (sparkNode) sparkNode.visible = out.sparkIntensity > 0.04;
        if (sparkMat instanceof THREE.MeshStandardMaterial) {
          sparkMat.emissiveIntensity = out.sparkIntensity * 5.0;
        }

        const loopMat = matMap.get('Mat_BField_Loop');
        if (loopMat instanceof THREE.MeshStandardMaterial) {
          loopMat.opacity = 0.06 + out.bFieldNorm * 0.84;
          loopMat.emissiveIntensity = 0.1 + out.bFieldNorm * 1.4;
        }
        if (bfieldTexHandle) {
          bfieldTexHandle.drawScroll((elapsed * 0.85 * Math.max(0.1, out.bFieldNorm)) % 1, out.bFieldNorm);
        }

        for (const cn of ['Compass_Needle_1', 'Compass_Needle_2']) {
          const piv = nodeMap.get(cn);
          if (piv) {
            piv.rotation.y = out.compassDeflectionRad;
          }
        }

        if (bfieldArrowStream) {
          bfieldArrowStream.mesh.visible = out.bFieldNorm > 0.04;
          if (out.bFieldNorm > 0.04) {
            bfieldArrowStream.phase = (bfieldArrowStream.phase + dt * 0.45 * out.bFieldNorm) % 1;
            tmpScale.setScalar(0.55 + 0.55 * out.bFieldNorm);
            let idx = 0;
            for (const lp of bfieldArrowStream.loops) {
              for (let s = 0; s < 3; s++) {
                sampleSpline(lp, bfieldArrowStream.phase + s / 3, tmpPos, tmpTan);
                tmpQuat.setFromUnitVectors(xAxis, tmpTan);
                tmpMat.compose(tmpPos, tmpQuat, tmpScale);
                bfieldArrowStream.mesh.setMatrixAt(idx++, tmpMat);
              }
            }
            bfieldArrowStream.mesh.instanceMatrix.needsUpdate = true;
          }
        }
      }

      // 7. Live Oscilloscope CRT CanvasTexture & Rotary Knobs (Exp 5)
      if (expId === 'exp_oscilloscope' && croCanvas) {
        const vDiv1 = vs.vDivCh1 ?? 5;
        const vDiv2 = vs.vDivCh2 ?? 5;
        const msDiv = vs.msDiv ?? 20;
        const posY1 = vs.posY1 ?? -1.5;
        const posY2 = vs.posY2 ?? 1.5;
        const invCh2 = (vs.invCh2 ?? 1) >= 0.5;
        const dualMode = (vs.dualMode ?? 1) >= 0.5;
        const holdRun = (vs.holdRun ?? 1) >= 0.5;
        const isRL = (vs.isRL ?? 0) >= 0.5;

        croCanvas.draw(out, vDiv1, vDiv2, msDiv, posY1, posY2, invCh2, dualMode, holdRun, isRL ? 'rl' : 'rc');

        const setKnob = (name: string, val: number) => {
          const kn = nodeMap.get(name);
          if (kn) kn.rotation.z = val;
        };
        setKnob('Knob_VDiv_CH1', (vDiv1 - 5) * 0.28);
        setKnob('Knob_VDiv_CH2', (vDiv2 - 5) * 0.28);
        setKnob('Knob_Timebase', (msDiv - 20) * 0.04);
        setKnob('Knob_Pos_Y1', posY1 * 0.45);
        setKnob('Knob_Pos_Y2', posY2 * 0.45);
      }
    },
    dispose: () => {
      disposed = true;
      for (const d of disposables) d.dispose();
      if (glbRoot) disposeGlbScene(glbRoot);
    },
  };
}

import * as THREE from 'three';
import oscilloscopeGlbUrl from '../../oscilloscope.glb?url';
import ampervoltGlbUrl from '../../ampervoltmeter.glb?url';
import componentsGlbUrl from '../../electriccomponents.glb?url';
import { createConfiguredGltfLoader, disposeGlbScene, tuneGlbGlassAndLiquidMaterial } from './glbLoader';
import { LabMaterialLibrary, makeContactShadow } from './materials';
import { ApparatusHandle } from './apparatusFactory';
import {
  ElectricalExpId,
  ElectricalSolverOutput,
  computeElectricalExperimentState,
} from '../physics/useElectricalSolver';

/**
 * Extracts a clean child sub-tree from a studio GLB, hides any internal Studio_Floor,
 * centers X/Z around local (0, 0), and rests bottom flush at Y = 0 at the requested scale.
 */
function extractNormalizedPart(
  sourceScene: THREE.Object3D,
  nodeName: string,
  targetScale: number,
  rotY = 0,
): THREE.Group | null {
  const src = sourceScene.getObjectByName(nodeName);
  if (!src) return null;

  const clone = src.clone(true);
  clone.position.set(0, 0, 0);
  clone.rotation.set(0, 0, 0);
  clone.scale.setScalar(1);
  clone.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(clone);
  const center = box.getCenter(new THREE.Vector3());

  const innerPivot = new THREE.Group();
  clone.position.set(-center.x, -box.min.y, -center.z);
  innerPivot.add(clone);
  innerPivot.scale.setScalar(targetScale);

  const wrapper = new THREE.Group();
  wrapper.rotation.y = rotY;
  wrapper.add(innerPivot);
  wrapper.updateMatrixWorld(true);
  return wrapper;
}

/**
 * Clones materials on selected meshes so independent lamp brightness or screen textures
 * never leak across clones on the same bench.
 */
function isolatePartMaterials(root: THREE.Object3D) {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (Array.isArray(obj.material)) {
      obj.material = obj.material.map((m) => m.clone());
    } else if (obj.material) {
      obj.material = obj.material.clone();
    }
  });
}

function addPlateLabel(
  parent: THREE.Group,
  text: string,
  accentHex: string,
  x: number,
  z: number,
  disposables: { dispose: () => void }[],
  width = 0.085,
  height = 0.026,
) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 80;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 256, 80);
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 5;
    ctx.strokeRect(3, 3, 250, 74);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 28px "Cairo", "Tajawal", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 42);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex });
  const geo = new THREE.PlaneGeometry(width, height);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2.6;
  mesh.position.set(x, 0.011, z);
  parent.add(mesh);
  disposables.push(tex, mat, geo);
}

/**
 * Wraps Ammeter or Voltmeter needle around its brass jewel hub (0, -0.22, 0.052) in FrontPanel
 * space so rotation.z sweeps accurately across scale markings 0..5.
 */
interface BoundMeter {
  pivot: THREE.Group;
  centerZero: boolean;
}

function bindStudioMeterNeedle(meterRoot: THREE.Object3D, prefix: string, centerZero = false): BoundMeter | null {
  const panel = meterRoot.getObjectByName(`${prefix}_FrontPanel`);
  const needle = meterRoot.getObjectByName(`${prefix}_RedNeedle`);
  if (!panel || !needle) return null;

  const pivot = new THREE.Group();
  pivot.position.set(0, -0.22, 0.052);
  panel.add(pivot);
  panel.updateMatrixWorld(true);
  pivot.attach(needle);

  // Baked needle sits tilted right by ~0.215 rad; +0.215 brings it vertical
  const zeroAngle = 0.215 + 0.768;
  pivot.rotation.z = zeroAngle;
  return { pivot, centerZero };
}

function updateBoundMeter(meter: BoundMeter | null, normVal: number) {
  if (!meter) return;
  const zeroAngle = 0.215 + 0.768;
  const sweep = 1.536;
  const frac = meter.centerZero
    ? Math.max(0, Math.min(1, 0.5 + normVal * 0.5))
    : Math.max(0, Math.min(1, Math.abs(normVal)));
  meter.pivot.rotation.z = zeroAngle - frac * sweep;
}

/**
 * Creates crisp benchtop jumper wires along waypoints seated above y = 0.005 on the granite top.
 */
function buildJumperWire(
  pts: [number, number, number][],
  colorHex: number,
  radius: number,
  parent: THREE.Group,
  disposables: { dispose: () => void }[],
): THREE.Vector3[] {
  const vecs = pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  const curve = new THREE.CatmullRomCurve3(vecs);
  const geo = new THREE.TubeGeometry(curve, Math.max(14, pts.length * 6), radius, 8, false);
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.42,
    metalness: 0.12,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  parent.add(mesh);
  disposables.push(geo, mat);

  // Add banana plug boots at endpoints
  const plugGeo = new THREE.CylinderGeometry(radius * 1.9, radius * 1.9, 0.014, 10);
  const plugMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.35,
    metalness: 0.25,
  });
  const startPlug = new THREE.Mesh(plugGeo, plugMat);
  startPlug.position.copy(vecs[0]);
  const endPlug = new THREE.Mesh(plugGeo, plugMat);
  endPlug.position.copy(vecs[vecs.length - 1]);
  parent.add(startPlug, endPlug);
  disposables.push(plugGeo, plugMat);

  return curve.getPoints(36);
}

function createDashedFieldTexture(): { tex: THREE.CanvasTexture; scroll: (u: number) => void } {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 32);
  ctx.fillStyle = '#06b6d4';
  for (let x = 0; x < 256; x += 32) {
    ctx.fillRect(x, 0, 20, 32);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(5, 1);
  return {
    tex,
    scroll: (u: number) => {
      tex.offset.x = -u;
    },
  };
}

function createLiveDsoScreenCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  // Critical: GLTF UV v=0 is top of canvas, v=1 is bottom
  tex.flipY = false;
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

    ctx.fillStyle = '#041217';
    ctx.fillRect(0, 0, 512, 384);

    const padX = 24;
    const padY = 44;
    const w = 464;
    const h = 296;

    // 10 x 8 graticule divisions
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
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

    const midX = padX + w * 0.5;
    const midY = padY + h * 0.5;
    ctx.strokeStyle = 'rgba(94, 234, 212, 0.45)';
    ctx.beginPath();
    ctx.moveTo(padX, midY);
    ctx.lineTo(padX + w, midY);
    ctx.moveTo(midX, padY);
    ctx.lineTo(midX, padY + h);
    ctx.stroke();

    const pxPerDivY = h / 8;
    const plotTrace = (samples: number[], vDiv: number, posYDiv: number, color: string) => {
      if (samples.length < 2) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(padX, padY, w, h);
      ctx.clip();
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.shadowColor = color;
      ctx.shadowBlur = 8;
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

    const sweepRatio = Math.min(1, out.tSec / Math.max(1e-5, out.maxDisplayTimeSec));
    const beamX = padX + sweepRatio * w;
    const beamY = midY - (out.uMainV / Math.max(0.2, vDiv1) + posY1) * pxPerDivY;
    if (beamY >= padY && beamY <= padY + h) {
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(beamX, beamY, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#facc15';
    ctx.font = 'bold 14px monospace';
    ctx.fillText(`CH1 ${circuitMode === 'rc' ? 'uC' : 'uL'}: ${vDiv1.toFixed(1)}V/d`, 24, 26);

    ctx.fillStyle = dualMode ? '#38bdf8' : '#64748b';
    ctx.fillText(`CH2 uR${invCh2 ? '(INV)' : '(-)'}: ${vDiv2.toFixed(1)}V/d`, 196, 26);

    ctx.fillStyle = holdRun ? '#4ade80' : '#fb7185';
    ctx.textAlign = 'right';
    ctx.fillText(`${msDiv.toFixed(0)}ms/d | ${holdRun ? 'RUN' : 'HOLD'}`, 488, 26);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#99f6e4';
    ctx.font = 'bold 13px monospace';
    ctx.fillText(`tau = ${(out.tauSec * 1000).toFixed(2)} ms   t = ${(out.tSec * 1000).toFixed(1)} ms`, 24, 366);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(`E_peak=${Math.max(...out.ch1Samples.map(Math.abs), 0).toFixed(1)}V`, 488, 366);
    ctx.textAlign = 'left';

    tex.needsUpdate = true;
  };

  return { tex, draw };
}

export function getStudioElectronicsCameraPresets(expId: ElectricalExpId) {
  const defaultPreset = {
    label: 'المنظر الرئيسي',
    pos: [0.0, 0.44, 0.98] as [number, number, number],
    target: [0.0, 0.055, -0.02] as [number, number, number],
  };
  const top = {
    label: 'منظر علوي',
    pos: [0.0, 0.72, 0.24] as [number, number, number],
    target: [0.0, 0.02, -0.02] as [number, number, number],
  };
  const instrument =
    expId === 'exp_oscilloscope'
      ? {
          label: 'شاشة راسم الاهتزاز',
          pos: [0.22, 0.21, 0.28] as [number, number, number],
          target: [0.22, 0.1, -0.08] as [number, number, number],
        }
      : {
          label: 'أجهزة القياس',
          pos: [0.0, 0.25, 0.42] as [number, number, number],
          target: [0.0, 0.06, -0.08] as [number, number, number],
        };
  const focus =
    expId === 'exp_rc_micro'
      ? {
          label: 'المكثفة والشحنات',
          pos: [0.04, 0.19, 0.42] as [number, number, number],
          target: [0.04, 0.05, 0.03] as [number, number, number],
        }
      : expId === 'exp_rl_magnetic' || expId === 'exp_rl_lamps'
        ? {
            label: 'الوشيعة والنواة',
            pos: [0.04, 0.2, 0.42] as [number, number, number],
            target: [0.02, 0.05, 0.03] as [number, number, number],
          }
        : {
            label: 'تقريب على الدارة',
            pos: [-0.02, 0.2, 0.45] as [number, number, number],
            target: [0.0, 0.04, 0.02] as [number, number, number],
          };

  return { defaultPreset, top, instrument, focus };
}

export function createUnit3StudioGlbApparatus(
  expId: ElectricalExpId,
  mats: LabMaterialLibrary,
  onLoaded?: () => void,
): ApparatusHandle {
  const group = new THREE.Group();
  const benchWorkspace = new THREE.Group();
  group.add(benchWorkspace);
  benchWorkspace.add(makeContactShadow(mats.contactShadowTexture, 1.35, 0, -0.02));

  const presets = getStudioElectronicsCameraPresets(expId);
  const disposables: { dispose: () => void }[] = [];
  let disposed = false;

  const dsoScreen = expId === 'exp_oscilloscope' ? createLiveDsoScreenCanvas() : null;
  if (dsoScreen) disposables.push(dsoScreen.tex);

  const bfieldTex = expId === 'exp_rl_magnetic' ? createDashedFieldTexture() : null;
  if (bfieldTex) disposables.push(bfieldTex.tex);

  // Runtime handles updated every frame
  let ammeterBound: BoundMeter | null = null;
  let voltmeterBound: BoundMeter | null = null;
  let switchLeverPivot: THREE.Object3D | null = null;
  let inductorCoreNode: THREE.Object3D | null = null;
  let diodeNode: THREE.Object3D | null = null;
  let sparkMesh: THREE.Mesh | null = null;
  let sparkMat: THREE.MeshStandardMaterial | null = null;
  const lampEmissiveMats: THREE.MeshStandardMaterial[] = [];
  const lampHalos: { mat: THREE.MeshBasicMaterial; light: THREE.PointLight }[] = [];
  const bfieldLoopMats: THREE.MeshStandardMaterial[] = [];
  const compassPivots: THREE.Group[] = [];
  const dsoKnobNodes = new Map<string, THREE.Object3D>();
  const wireStreams: { pts: THREE.Vector3[]; mesh: THREE.InstancedMesh; count: number; branch: 'main' | 'sec' }[] = [];
  let cutawayPlus: THREE.InstancedMesh | null = null;
  let cutawayMinus: THREE.InstancedMesh | null = null;
  let cutawayEArrows: THREE.InstancedMesh | null = null;
  let cutawayCapCenter: THREE.Vector3 | null = null;

  let loadedCount = 0;
  let compScene: THREE.Group | null = null;
  let meterScene: THREE.Group | null = null;
  let scopeScene: THREE.Group | null = null;
  const needScope = expId === 'exp_oscilloscope';
  const totalNeeded = needScope ? 3 : 2;

  const tuneStudioMaterials = (root: THREE.Object3D) => {
    root.traverse((obj) => {
      if (obj.name === 'Studio_Floor') obj.visible = false;
      if (!(obj instanceof THREE.Mesh)) return;
      obj.castShadow = true;
      obj.receiveShadow = true;
      const ms = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of ms) {
        if (!m) continue;
        if (
          m.name === 'Mat_Clear_Glass' ||
          m.name === 'Mat_Meter_Glass' ||
          m.name === 'Mat_Scope_ScreenGlass'
        ) {
          tuneGlbGlassAndLiquidMaterial(m, mats.isSoftwareGl, 'glass');
          obj.renderOrder = 10;
          obj.castShadow = false;
        }
      }
    });
  };

  const makeLampPod = (srcComp: THREE.Object3D, x: number, z: number, label: string, colorHex: number) => {
    const ledPart = extractNormalizedPart(srcComp, '09_LED_Root', 0.062, Math.PI / 2);
    if (!ledPart) return;
    isolatePartMaterials(ledPart);
    ledPart.position.set(x, 0.008, z);

    // Slate base pad under lamp/LED for visual contrast on granite
    const baseGeo = new THREE.CylinderGeometry(0.036, 0.04, 0.012, 24);
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.25 });
    const base = new THREE.Mesh(baseGeo, baseMat);
    base.position.set(x, 0.006, z);
    benchWorkspace.add(base, ledPart);
    disposables.push(baseGeo, baseMat);

    // Soft additive halo & local light
    const haloGeo = new THREE.SphereGeometry(0.032, 16, 12);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.position.set(x, 0.042, z);
    const ptLight = new THREE.PointLight(0xfde047, 0.0, 0.45, 1.5);
    ptLight.position.set(x, 0.06, z);
    benchWorkspace.add(halo, ptLight);
    disposables.push(haloGeo, haloMat);
    lampHalos.push({ mat: haloMat, light: ptLight });

    ledPart.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) {
        if (o.material.name === 'Mat_LED_Red_Resin') {
          o.material.color.setHex(colorHex);
          o.material.emissive.setHex(0xfde047);
          o.material.emissiveIntensity = 0.05;
          lampEmissiveMats.push(o.material);
        }
      }
    });
    addPlateLabel(benchWorkspace, label, '#f59e0b', x, z + 0.056, disposables, 0.055, 0.022);
  };

  const makeSwitchPod = (srcComp: THREE.Object3D, x: number, z: number) => {
    const sw = extractNormalizedPart(srcComp, '05_Toggle_Switch_Root', 0.05, 0);
    if (!sw) return;
    sw.position.set(x, 0, z);
    sw.traverse((o) => {
      o.userData = { action: 'toggleSwitchPos', hint: 'النقر لتبديل القاطعة K' };
    });
    benchWorkspace.add(sw);
    switchLeverPivot = sw.getObjectByName('Switch_ChromeLever') ?? null;
    addPlateLabel(benchWorkspace, 'قاطعة K', '#38bdf8', x, z + 0.058, disposables, 0.064, 0.022);
  };

  const createElectronStream = (pts: THREE.Vector3[], count: number, branch: 'main' | 'sec') => {
    const geo = new THREE.SphereGeometry(0.0042, 8, 6);
    const mat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const inst = new THREE.InstancedMesh(geo, mat, count);
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    inst.frustumCulled = false;
    benchWorkspace.add(inst);
    disposables.push(geo, mat, inst);
    wireStreams.push({ pts, mesh: inst, count, branch });
  };

  const composeBenchExperiment = () => {
    if (!compScene || !meterScene || (needScope && !scopeScene)) return;

    // -----------------------------------------------------------------------
    // EXP 1: RC Deux Lampes (Battery, Fuse, Switch K, Ammeter, Voltmeter, Cap C, L1, L2)
    // -----------------------------------------------------------------------
    if (expId === 'exp_rc_lamps') {
      const bat = extractNormalizedPart(compScene, '07_Battery_Root', 0.058, Math.PI / 2);
      if (bat) {
        bat.position.set(-0.31, 0, -0.05);
        benchWorkspace.add(bat);
        addPlateLabel(benchWorkspace, 'مولد E', '#ef4444', -0.31, 0.038, disposables, 0.062);
      }
      const fuse = extractNormalizedPart(compScene, '06_Fuse_Root', 0.052, 0);
      if (fuse) {
        fuse.position.set(-0.22, 0, -0.14);
        benchWorkspace.add(fuse);
        addPlateLabel(benchWorkspace, 'منصهرة', '#94a3b8', -0.22, -0.105, disposables, 0.06);
      }
      makeSwitchPod(compScene, -0.19, 0.06);

      const am = extractNormalizedPart(meterScene, '04_Ammeter_Root', 0.054, 0.06);
      if (am) {
        am.position.set(-0.04, 0, -0.11);
        benchWorkspace.add(am);
        ammeterBound = bindStudioMeterNeedle(am, '04_Ammeter', false);
        addPlateLabel(benchWorkspace, 'أمبيرمتر A', '#0284c7', -0.09, -0.04, disposables, 0.068);
      }
      const vm = extractNormalizedPart(meterScene, '05_Voltmeter_Root', 0.054, -0.06);
      if (vm) {
        vm.position.set(0.21, 0, -0.11);
        benchWorkspace.add(vm);
        voltmeterBound = bindStudioMeterNeedle(vm, '05_Voltmeter', false);
        addPlateLabel(benchWorkspace, 'فولطمتر V', '#10b981', 0.25, -0.04, disposables, 0.068);
      }

      const cap = extractNormalizedPart(compScene, '03_Capacitor_Root', 0.054, 0);
      if (cap) {
        cap.position.set(0.12, 0, 0.05);
        benchWorkspace.add(cap);
        addPlateLabel(benchWorkspace, 'مكثفة C', '#a855f7', 0.12, 0.115, disposables, 0.064);
      }

      makeLampPod(compScene, -0.02, 0.08, 'مصباح L1', 0xfef3c7);
      makeLampPod(compScene, 0.28, 0.06, 'مصباح L2', 0xfef3c7);

      const pBat = buildJumperWire([[-0.31, 0.015, -0.1], [-0.27, 0.015, -0.14], [-0.23, 0.015, -0.14]], 0xef4444, 0.0032, benchWorkspace, disposables);
      const pL1 = buildJumperWire([[-0.19, 0.015, 0.06], [-0.11, 0.015, 0.08], [-0.02, 0.015, 0.08], [-0.2, 0.015, -0.02], [-0.31, 0.015, 0.0]], 0xf59e0b, 0.0032, benchWorkspace, disposables);
      const pCap = buildJumperWire([[-0.16, 0.015, 0.06], [-0.07, 0.02, -0.05], [0.05, 0.02, 0.05], [0.18, 0.015, 0.05], [0.28, 0.015, 0.06], [0.24, 0.015, 0.135], [-0.29, 0.015, 0.11], [-0.31, 0.015, 0.0]], 0x3b82f6, 0.0032, benchWorkspace, disposables);
      buildJumperWire([[0.07, 0.015, 0.04], [0.17, 0.02, -0.07]], 0x10b981, 0.0026, benchWorkspace, disposables);
      buildJumperWire([[0.17, 0.015, 0.04], [0.25, 0.02, -0.07]], 0x1e293b, 0.0026, benchWorkspace, disposables);

      createElectronStream(pBat.concat(pL1), 16, 'main');
      createElectronStream(pCap, 18, 'sec');
    }

    // -----------------------------------------------------------------------
    // EXP 2: RC Microscopic Charge/Discharge (Resistor, Cap + Parallel Plate Cutaway, Center-Zero Ammeter & Voltmeter)
    // -----------------------------------------------------------------------
    else if (expId === 'exp_rc_micro') {
      const bat = extractNormalizedPart(compScene, '07_Battery_Root', 0.062, Math.PI / 2);
      if (bat) {
        bat.position.set(-0.37, 0, -0.04);
        benchWorkspace.add(bat);
        addPlateLabel(benchWorkspace, 'مولد E', '#ef4444', -0.37, 0.04, disposables, 0.064);
      }
      makeSwitchPod(compScene, -0.22, 0.05);

      const res = extractNormalizedPart(compScene, '01_Resistor_Root', 0.052, 0);
      if (res) {
        res.position.set(-0.07, 0, 0.05);
        benchWorkspace.add(res);
        addPlateLabel(benchWorkspace, 'ناقل أومي R', '#d97706', -0.07, 0.095, disposables, 0.072);
      }

      const cap = extractNormalizedPart(compScene, '03_Capacitor_Root', 0.054, 0);
      if (cap) {
        cap.position.set(0.32, 0, 0.06);
        benchWorkspace.add(cap);
        addPlateLabel(benchWorkspace, 'مكثفة C', '#a855f7', 0.32, 0.11, disposables, 0.066);
      }

      const am = extractNormalizedPart(meterScene, '04_Ammeter_Root', 0.056, 0.05);
      if (am) {
        am.position.set(-0.1, 0, -0.11);
        benchWorkspace.add(am);
        ammeterBound = bindStudioMeterNeedle(am, '04_Ammeter', true);
        addPlateLabel(benchWorkspace, 'أمبيرمتر (±)', '#0284c7', -0.1, -0.03, disposables, 0.078);
      }
      const vm = extractNormalizedPart(meterScene, '05_Voltmeter_Root', 0.056, -0.05);
      if (vm) {
        vm.position.set(0.24, 0, -0.11);
        benchWorkspace.add(vm);
        voltmeterBound = bindStudioMeterNeedle(vm, '05_Voltmeter', false);
        addPlateLabel(benchWorkspace, 'فولطمتر uC', '#10b981', 0.24, -0.03, disposables, 0.076);
      }

      // Open parallel-plate Cutaway Capacitor Chamber for live + / - ions and E-field arrows
      const cx = 0.12;
      const cz = 0.05;
      cutawayCapCenter = new THREE.Vector3(cx, 0.045, cz);
      const baseGeo = new THREE.BoxGeometry(0.14, 0.01, 0.09);
      const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4 });
      const base = new THREE.Mesh(baseGeo, baseMat);
      base.position.set(cx, 0.005, cz);
      benchWorkspace.add(base);
      disposables.push(baseGeo, baseMat);

      const plateGeo = new THREE.BoxGeometry(0.008, 0.072, 0.066);
      const plateMatA = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.3, metalness: 0.7 });
      const plateMatB = new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.3, metalness: 0.7 });
      const plateA = new THREE.Mesh(plateGeo, plateMatA);
      plateA.position.set(cx - 0.042, 0.046, cz);
      const plateB = new THREE.Mesh(plateGeo, plateMatB);
      plateB.position.set(cx + 0.042, 0.046, cz);
      const dielGeo = new THREE.BoxGeometry(0.068, 0.066, 0.06);
      const dielMat = new THREE.MeshPhysicalMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.22,
        roughness: 0.1,
        depthWrite: false,
      });
      const diel = new THREE.Mesh(dielGeo, dielMat);
      diel.position.set(cx, 0.044, cz);
      diel.renderOrder = 8;
      benchWorkspace.add(plateA, plateB, diel);
      disposables.push(plateGeo, plateMatA, plateMatB, dielGeo, dielMat);
      addPlateLabel(benchWorkspace, 'حجرة الشحنات', '#38bdf8', cx, cz + 0.065, disposables, 0.088);

      const ionGeo = new THREE.SphereGeometry(0.0042, 8, 6);
      const plusMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      const minusMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      cutawayPlus = new THREE.InstancedMesh(ionGeo, plusMat, 9);
      cutawayMinus = new THREE.InstancedMesh(ionGeo, minusMat, 9);
      cutawayPlus.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      cutawayMinus.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      benchWorkspace.add(cutawayPlus, cutawayMinus);

      const arrowGeo = new THREE.ConeGeometry(0.0045, 0.022, 8);
      arrowGeo.rotateZ(-Math.PI / 2);
      const arrowMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
      cutawayEArrows = new THREE.InstancedMesh(arrowGeo, arrowMat, 9);
      cutawayEArrows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      benchWorkspace.add(cutawayEArrows);
      disposables.push(ionGeo, plusMat, minusMat, cutawayPlus, cutawayMinus, arrowGeo, arrowMat, cutawayEArrows);

      const loop1 = buildJumperWire([[-0.37, 0.015, -0.09], [-0.25, 0.015, 0.04], [-0.14, 0.015, 0.05], [0.0, 0.015, 0.05], [cx - 0.046, 0.025, cz]], 0xef4444, 0.0032, benchWorkspace, disposables);
      const loop2 = buildJumperWire([[cx + 0.046, 0.025, cz], [0.32, 0.015, 0.06], [0.22, 0.015, 0.13], [-0.36, 0.015, 0.12], [-0.37, 0.015, 0.01]], 0x3b82f6, 0.0032, benchWorkspace, disposables);
      createElectronStream(loop1.concat(loop2), 28, 'main');
    }

    // -----------------------------------------------------------------------
    // EXP 3: RL Deux Lampes (Battery, Switch K, Resistor R=r, Inductor + Sliding Core, Ammeter, Voltmeter, L1, L2)
    // -----------------------------------------------------------------------
    else if (expId === 'exp_rl_lamps') {
      const bat = extractNormalizedPart(compScene, '07_Battery_Root', 0.062, Math.PI / 2);
      if (bat) {
        bat.position.set(-0.36, 0, -0.05);
        benchWorkspace.add(bat);
        addPlateLabel(benchWorkspace, 'مولد E', '#ef4444', -0.36, 0.045, disposables, 0.064);
      }
      makeSwitchPod(compScene, -0.23, 0.06);

      const res = extractNormalizedPart(compScene, '01_Resistor_Root', 0.046, 0);
      if (res) {
        res.position.set(-0.1, 0, 0.09);
        benchWorkspace.add(res);
        addPlateLabel(benchWorkspace, 'مقاومة R=r', '#d97706', -0.1, 0.135, disposables, 0.072);
      }

      const ind = extractNormalizedPart(compScene, '02_Inductor_Root', 0.075, 0);
      if (ind) {
        ind.position.set(0.14, 0, 0.04);
        benchWorkspace.add(ind);
        inductorCoreNode = ind.getObjectByName('Inductor_Ferrite_Core') ?? null;
        if (inductorCoreNode) {
          inductorCoreNode.userData = { action: 'toggleIronCore', hint: 'النقر لسحب/إدخال النواة الحديدية' };
        }
        addPlateLabel(benchWorkspace, 'وشيعة (L, r)', '#0ea5e9', 0.14, 0.1, disposables, 0.076);
      }

      const am = extractNormalizedPart(meterScene, '04_Ammeter_Root', 0.056, 0.05);
      if (am) {
        am.position.set(-0.04, 0, -0.11);
        benchWorkspace.add(am);
        ammeterBound = bindStudioMeterNeedle(am, '04_Ammeter', false);
        addPlateLabel(benchWorkspace, 'أمبيرمتر A', '#0284c7', -0.04, -0.03, disposables, 0.072);
      }
      const vm = extractNormalizedPart(meterScene, '05_Voltmeter_Root', 0.056, -0.05);
      if (vm) {
        vm.position.set(0.24, 0, -0.11);
        benchWorkspace.add(vm);
        voltmeterBound = bindStudioMeterNeedle(vm, '05_Voltmeter', false);
        addPlateLabel(benchWorkspace, 'فولطمتر uL', '#10b981', 0.24, -0.03, disposables, 0.074);
      }

      makeLampPod(compScene, 0.02, 0.09, 'مصباح L1', 0xfef3c7);
      makeLampPod(compScene, 0.34, 0.05, 'مصباح L2', 0xfef3c7);

      const p1 = buildJumperWire([[-0.23, 0.015, 0.06], [-0.15, 0.015, 0.09], [0.02, 0.015, 0.09], [-0.28, 0.015, 0.13], [-0.36, 0.015, 0.02]], 0xf59e0b, 0.0032, benchWorkspace, disposables);
      const p2 = buildJumperWire([[-0.21, 0.015, 0.04], [-0.08, 0.02, -0.06], [0.08, 0.02, 0.04], [0.21, 0.02, 0.04], [0.34, 0.015, 0.05], [0.28, 0.015, 0.13], [-0.35, 0.015, 0.11], [-0.36, 0.015, -0.01]], 0x3b82f6, 0.0032, benchWorkspace, disposables);
      createElectronStream(p1, 16, 'main');
      createElectronStream(p2, 20, 'sec');
    }

    // -----------------------------------------------------------------------
    // EXP 4: RL Appearance/Interruption + Freewheeling Diode + Spark + Compasses + B-Field
    // -----------------------------------------------------------------------
    else if (expId === 'exp_rl_magnetic') {
      const bat = extractNormalizedPart(compScene, '07_Battery_Root', 0.062, Math.PI / 2);
      if (bat) {
        bat.position.set(-0.36, 0, -0.05);
        benchWorkspace.add(bat);
        addPlateLabel(benchWorkspace, 'مولد E', '#ef4444', -0.36, 0.04, disposables, 0.064);
      }
      makeSwitchPod(compScene, -0.22, 0.06);

      // Opening Spark Sphere at switch
      const sGeo = new THREE.SphereGeometry(0.016, 12, 10);
      sparkMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x7dd3fc,
        emissiveIntensity: 0,
        transparent: true,
        opacity: 0.9,
      });
      sparkMesh = new THREE.Mesh(sGeo, sparkMat);
      sparkMesh.position.set(-0.22, 0.055, 0.06);
      sparkMesh.visible = false;
      benchWorkspace.add(sparkMesh);
      disposables.push(sGeo, sparkMat);

      const res = extractNormalizedPart(compScene, '01_Resistor_Root', 0.048, 0);
      if (res) {
        res.position.set(-0.07, 0, 0.06);
        benchWorkspace.add(res);
        addPlateLabel(benchWorkspace, 'ناقل R', '#d97706', -0.07, 0.1, disposables, 0.064);
      }

      const indX = 0.14;
      const indZ = 0.05;
      const ind = extractNormalizedPart(compScene, '02_Inductor_Root', 0.082, 0);
      if (ind) {
        ind.position.set(indX, 0, indZ);
        benchWorkspace.add(ind);
        inductorCoreNode = ind.getObjectByName('Inductor_Ferrite_Core') ?? null;
        if (inductorCoreNode) {
          inductorCoreNode.userData = { action: 'toggleIronCore', hint: 'النقر على النواة الحديدية' };
        }
        addPlateLabel(benchWorkspace, 'وشيعة (L, r)', '#0ea5e9', indX, indZ + 0.068, disposables, 0.076);
      }

      // Freewheeling Diode in parallel across the coil
      const diode = extractNormalizedPart(compScene, '08_Diode_Root', 0.052, Math.PI);
      if (diode) {
        diode.position.set(indX, 0, -0.045);
        benchWorkspace.add(diode);
        diodeNode = diode;
        addPlateLabel(benchWorkspace, 'صمام التفريغ', '#e11d48', indX, -0.015, disposables, 0.076);
      }

      const am = extractNormalizedPart(meterScene, '04_Ammeter_Root', 0.056, 0.05);
      if (am) {
        am.position.set(-0.08, 0, -0.11);
        benchWorkspace.add(am);
        ammeterBound = bindStudioMeterNeedle(am, '04_Ammeter', false);
      }
      const vm = extractNormalizedPart(meterScene, '05_Voltmeter_Root', 0.056, -0.05);
      if (vm) {
        vm.position.set(0.28, 0, -0.11);
        benchWorkspace.add(vm);
        voltmeterBound = bindStudioMeterNeedle(vm, '05_Voltmeter', false);
      }

      // 2 Glass Magnetic Compasses near coil ends
      for (const cx of [indX - 0.11, indX + 0.11]) {
        const cGeo = new THREE.CylinderGeometry(0.024, 0.026, 0.008, 20);
        const cMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.6 });
        const caseMesh = new THREE.Mesh(cGeo, cMat);
        caseMesh.position.set(cx, 0.004, indZ);
        const needlePivot = new THREE.Group();
        needlePivot.position.set(cx, 0.012, indZ);
        const nGeo = new THREE.ConeGeometry(0.004, 0.032, 6);
        nGeo.rotateZ(-Math.PI / 2);
        const nMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.35 });
        const nMesh = new THREE.Mesh(nGeo, nMat);
        needlePivot.add(nMesh);
        benchWorkspace.add(caseMesh, needlePivot);
        compassPivots.push(needlePivot);
        disposables.push(cGeo, cMat, nGeo, nMat);
      }

      // 4 animated dashed B-field loops passing through the coil core
      const loopCurvePts: [number, number, number][][] = [
        [[indX - 0.08, 0.045, indZ], [indX, 0.045, indZ], [indX + 0.08, 0.045, indZ], [indX + 0.09, 0.095, indZ], [indX, 0.115, indZ], [indX - 0.09, 0.095, indZ], [indX - 0.08, 0.045, indZ]],
        [[indX - 0.08, 0.045, indZ], [indX, 0.045, indZ], [indX + 0.08, 0.045, indZ], [indX + 0.09, 0.045, indZ + 0.06], [indX, 0.045, indZ + 0.08], [indX - 0.09, 0.045, indZ + 0.06], [indX - 0.08, 0.045, indZ]],
        [[indX - 0.08, 0.045, indZ], [indX, 0.045, indZ], [indX + 0.08, 0.045, indZ], [indX + 0.09, 0.045, indZ - 0.055], [indX, 0.045, indZ - 0.075], [indX - 0.09, 0.045, indZ - 0.055], [indX - 0.08, 0.045, indZ]],
      ];
      for (const lp of loopCurvePts) {
        const curve = new THREE.CatmullRomCurve3(lp.map((p) => new THREE.Vector3(p[0], p[1], p[2])), true);
        const geo = new THREE.TubeGeometry(curve, 36, 0.0022, 6, true);
        const mat = new THREE.MeshStandardMaterial({
          color: 0x06b6d4,
          emissive: 0x06b6d4,
          emissiveIntensity: 0.9,
          alphaMap: bfieldTex?.tex ?? null,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
        });
        const m = new THREE.Mesh(geo, mat);
        benchWorkspace.add(m);
        bfieldLoopMats.push(mat);
        disposables.push(geo, mat);
      }

      const mainLoop = buildJumperWire([[-0.36, 0.015, -0.1], [-0.22, 0.015, 0.06], [-0.07, 0.015, 0.06], [indX - 0.06, 0.02, indZ], [indX + 0.06, 0.02, indZ], [0.22, 0.015, 0.11], [-0.35, 0.015, 0.1], [-0.36, 0.015, 0.0]], 0xef4444, 0.0032, benchWorkspace, disposables);
      const fwLoop = buildJumperWire([[indX + 0.06, 0.02, indZ], [indX + 0.06, 0.015, -0.045], [indX - 0.06, 0.015, -0.045], [indX - 0.06, 0.02, indZ]], 0xe11d48, 0.0028, benchWorkspace, disposables);
      createElectronStream(mainLoop, 22, 'main');
      createElectronStream(fwLoop, 14, 'sec');
    }

    // -----------------------------------------------------------------------
    // EXP 5: Live DSO Oscilloscope + Test Circuit Board + Common-Ground Coaxial Probes
    // -----------------------------------------------------------------------
    else if (expId === 'exp_oscilloscope' && scopeScene) {
      const dso = extractNormalizedPart(scopeScene, '01_Oscilloscope_DSO_Root', 0.088, -0.14);
      if (dso) {
        isolatePartMaterials(dso);
        dso.position.set(0.18, 0, -0.07);
        benchWorkspace.add(dso);

        const screenNode = dso.getObjectByName('Scope_Screen');
        if (screenNode instanceof THREE.Mesh && dsoScreen && screenNode.material instanceof THREE.MeshStandardMaterial) {
          screenNode.material.map = dsoScreen.tex;
          screenNode.material.emissiveMap = dsoScreen.tex;
          screenNode.material.emissive = new THREE.Color(0xffffff);
          screenNode.material.emissiveIntensity = 0.95;
          screenNode.material.roughness = 0.16;
          screenNode.material.needsUpdate = true;
        }

        // Bind physical DSO buttons & knobs to our interactive cursor + clicks
        const bindDsoControl = (name: string, action: string, hint: string) => {
          const obj = dso.getObjectByName(name);
          if (obj) {
            dsoKnobNodes.set(name, obj);
            obj.traverse((c) => {
              c.userData = { action, hint };
            });
          }
        };
        bindDsoControl('Btn_CH2_Menu', 'toggleInvCh2', 'عكس القناة CH2 (INV)');
        bindDsoControl('Btn_Math_Green', 'toggleInvCh2', 'عكس القناة CH2 (INV)');
        bindDsoControl('Btn_Trig_Force', 'toggleHoldRun', 'تشغيل/إيقاف المسح HOLD/RUN');
        bindDsoControl('Btn_CH1_Menu', 'toggleDualMode', 'تبديل الوضع المزدوج DUAL');
        bindDsoControl('Knob_VDiv_CH1', 'toggleDualMode', 'حساسية CH1');
        bindDsoControl('Knob_VDiv_CH2', 'toggleInvCh2', 'حساسية CH2');
        bindDsoControl('Knob_Timebase', 'toggleHoldRun', 'القاعدة الزمنية ms/div');
      }

      // RC/RL Circuit Board on Left Side of the Granite Bay
      const bat = extractNormalizedPart(compScene, '07_Battery_Root', 0.056, Math.PI / 2);
      if (bat) {
        bat.position.set(-0.29, 0, -0.06);
        benchWorkspace.add(bat);
        addPlateLabel(benchWorkspace, 'مولد GBF/DC', '#ef4444', -0.29, 0.025, disposables, 0.074);
      }
      makeSwitchPod(compScene, -0.17, -0.06);

      const res = extractNormalizedPart(compScene, '01_Resistor_Root', 0.048, 0);
      if (res) {
        res.position.set(-0.23, 0, 0.065);
        benchWorkspace.add(res);
        addPlateLabel(benchWorkspace, 'مقاومة R', '#d97706', -0.23, 0.115, disposables, 0.064);
      }
      const cap = extractNormalizedPart(compScene, '03_Capacitor_Root', 0.05, 0);
      if (cap) {
        cap.position.set(-0.07, 0, 0.065);
        benchWorkspace.add(cap);
        addPlateLabel(benchWorkspace, 'مكثفة C', '#a855f7', -0.06, 0.115, disposables, 0.064);
      }

      // Circuit wires + Coaxial Probes from DSO BNC_CH1 & BNC_CH2 (common ground node at x=-0.15, z=0.065!)
      const loopPts = buildJumperWire(
        [[-0.29, 0.015, -0.1], [-0.17, 0.015, -0.06], [-0.07, 0.015, 0.065], [-0.15, 0.015, 0.065], [-0.23, 0.015, 0.065], [-0.29, 0.015, -0.01]],
        0xf59e0b,
        0.003,
        benchWorkspace,
        disposables,
      );
      // Yellow CH1 signal probe -> across Capacitor
      buildJumperWire([[0.21, 0.05, 0.0], [0.1, 0.03, 0.06], [-0.02, 0.018, 0.065]], 0xfacc15, 0.0028, benchWorkspace, disposables);
      // Blue CH2 signal probe -> resistor other side
      buildJumperWire([[0.25, 0.05, 0.0], [0.05, 0.04, 0.1], [-0.29, 0.018, 0.065]], 0x38bdf8, 0.0028, benchWorkspace, disposables);
      // Shared Common Ground black lead -> junction between R & C
      buildJumperWire([[0.23, 0.045, 0.0], [0.08, 0.022, 0.08], [-0.15, 0.018, 0.065]], 0x0f172a, 0.0026, benchWorkspace, disposables);
      addPlateLabel(benchWorkspace, 'هيكل مشترك (Masse)', '#64748b', -0.15, 0.155, disposables, 0.092, 0.02);

      createElectronStream(loopPts, 24, 'main');
    }

    onLoaded?.();
  };

  const loader = createConfiguredGltfLoader();
  const trackLoad = () => {
    loadedCount += 1;
    if (loadedCount >= totalNeeded) composeBenchExperiment();
  };

  loader.load(
    componentsGlbUrl,
    (gltf) => {
      if (disposed) {
        disposeGlbScene(gltf.scene);
        return;
      }
      compScene = gltf.scene;
      tuneStudioMaterials(compScene);
      trackLoad();
    },
    undefined,
    trackLoad,
  );

  loader.load(
    ampervoltGlbUrl,
    (gltf) => {
      if (disposed) {
        disposeGlbScene(gltf.scene);
        return;
      }
      meterScene = gltf.scene;
      tuneStudioMaterials(meterScene);
      trackLoad();
    },
    undefined,
    trackLoad,
  );

  if (needScope) {
    loader.load(
      oscilloscopeGlbUrl,
      (gltf) => {
        if (disposed) {
          disposeGlbScene(gltf.scene);
          return;
        }
        scopeScene = gltf.scene;
        tuneStudioMaterials(scopeScene);
        trackLoad();
      },
      undefined,
      trackLoad,
    );
  }

  let prevElapsed = 0;
  let streamPhase = 0;
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3(1, 1, 1);
  const tmpMat = new THREE.Matrix4();

  const samplePath = (pts: THREE.Vector3[], uRaw: number, out: THREE.Vector3) => {
    if (pts.length === 0) return;
    const u = ((uRaw % 1) + 1) % 1;
    const scaled = u * (pts.length - 1);
    const i0 = Math.min(pts.length - 2, Math.floor(scaled));
    out.lerpVectors(pts[i0], pts[i0 + 1], scaled - i0);
  };

  return {
    group,
    defaultCameraPos: presets.defaultPreset.pos ? new THREE.Vector3(...presets.defaultPreset.pos) : new THREE.Vector3(0, 0.36, 0.78),
    defaultCameraTarget: presets.defaultPreset.target ? new THREE.Vector3(...presets.defaultPreset.target) : new THREE.Vector3(0, 0.06, -0.02),
    loupePos: new THREE.Vector3(0.18, 0.19, 0.25),
    loupeTarget: new THREE.Vector3(0.18, 0.08, -0.05),
    getInteractiveCursor: (hitObj) => (hitObj.userData?.action ? 'pointer' : null),
    handleInteractiveClick: (hitObj) => {
      const act = hitObj.userData?.action as string | undefined;
      if (act === 'toggleSwitchPos') return { action: 'toggleSwitchPos' };
      return null;
    },
    update: (vs, elapsed) => {
      const dt = Math.max(0.001, Math.min(0.1, elapsed - prevElapsed));
      prevElapsed = elapsed;

      const swPos = Math.round(vs.switchPos ?? 1) as 0 | 1 | 2;
      const out = computeElectricalExperimentState({
        expId,
        simTimeSec: vs.simTimeSec ?? 0,
        switchPos: swPos,
        emf: vs.emf ?? 6,
        R: vs.rVal ?? (expId === 'exp_rl_lamps' || expId === 'exp_rl_magnetic' ? 10 : expId === 'exp_rc_lamps' ? 12 : 200),
        rCoil: vs.rIntVal ?? 10,
        C_uF: vs.cVal ?? 4700,
        L_H: vs.lVal ?? 0.5,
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

      // 1. Needles on studio Ammeter & Voltmeter
      updateBoundMeter(ammeterBound, out.ammeterNorm);
      updateBoundMeter(voltmeterBound, out.voltmeterNorm);

      // 2. Toggle Switch lever tilt
      if (switchLeverPivot) {
        switchLeverPivot.rotation.z = swPos === 1 ? -0.45 : swPos === 2 ? 0.45 : 0;
      }

      // 3. Inductor Iron Core slide
      if (inductorCoreNode) {
        const coreIn = (vs.ironCoreInserted ?? 1) >= 0.5;
        inductorCoreNode.position.x = coreIn ? 0.0 : 0.85;
      }

      // 4. Diode visibility (Exp 4)
      if (diodeNode) {
        diodeNode.visible = (vs.diodeConnected ?? 1) >= 0.5;
      }

      // 5. Lamps (L1, L2) brightness
      [out.l1Brightness, out.l2Brightness].forEach((p, idx) => {
        const mat = lampEmissiveMats[idx];
        const halo = lampHalos[idx];
        if (mat) mat.emissiveIntensity = 0.05 + p * 3.8;
        if (halo) {
          halo.mat.opacity = p * 0.52;
          halo.light.intensity = p * 0.9;
        }
      });

      // 6. Electron Streams along jumpers (negative charges flow opposite conventional I!)
      const activeSwitch = swPos !== 0;
      const flowSpeed = Math.abs(out.electronSpeedNorm) * 0.38;
      streamPhase = (streamPhase + dt * flowSpeed) % 1;
      for (const s of wireStreams) {
        const amp =
          s.branch === 'main' && (expId === 'exp_rc_lamps' || expId === 'exp_rl_lamps')
            ? Math.max(0.05, out.l1Brightness)
            : Math.abs(out.electronSpeedNorm);
        const visible = activeSwitch && amp > 0.02;
        s.mesh.visible = visible;
        if (!visible) continue;
        const dir = Math.sign(out.electronSpeedNorm || -1);
        for (let i = 0; i < s.count; i++) {
          samplePath(s.pts, i / s.count + dir * streamPhase, tmpPos);
          tmpMat.compose(tmpPos, tmpQuat, tmpScale);
          s.mesh.setMatrixAt(i, tmpMat);
        }
        s.mesh.instanceMatrix.needsUpdate = true;
      }

      // 7. Cutaway plates + E arrows (Exp 2)
      if (expId === 'exp_rc_micro' && cutawayCapCenter && cutawayPlus && cutawayMinus && cutawayEArrows) {
        const q = out.plateChargeRatio;
        const activeCharges = Math.round(q * 9);
        const { x: cx, y: cy, z: cz } = cutawayCapCenter;
        for (let i = 0; i < 9; i++) {
          const r = Math.floor(i / 3) - 1;
          const c = (i % 3) - 1;
          tmpPos.set(cx - 0.034, cy + r * 0.016, cz + c * 0.016);
          tmpMat.compose(tmpPos, tmpQuat, tmpScale);
          cutawayPlus.setMatrixAt(i, tmpMat);

          tmpPos.set(cx + 0.034, cy + r * 0.016, cz + c * 0.016);
          tmpMat.compose(tmpPos, tmpQuat, tmpScale);
          cutawayMinus.setMatrixAt(i, tmpMat);

          tmpPos.set(cx, cy + r * 0.016, cz + c * 0.016);
          tmpScale.set(0.4 + 0.75 * q, 0.7, 0.7);
          tmpMat.compose(tmpPos, tmpQuat, tmpScale);
          cutawayEArrows.setMatrixAt(i, tmpMat);
        }
        tmpScale.setScalar(1);
        cutawayPlus.count = activeCharges;
        cutawayPlus.visible = activeCharges > 0;
        cutawayPlus.instanceMatrix.needsUpdate = true;
        cutawayMinus.count = activeCharges;
        cutawayMinus.visible = activeCharges > 0;
        cutawayMinus.instanceMatrix.needsUpdate = true;
        cutawayEArrows.visible = q > 0.05;
        cutawayEArrows.instanceMatrix.needsUpdate = true;
      }

      // 8. Spark, Compasses & B-Field Loops (Exp 4)
      if (expId === 'exp_rl_magnetic') {
        if (sparkMesh && sparkMat) {
          sparkMesh.visible = out.sparkIntensity > 0.05;
          sparkMat.emissiveIntensity = out.sparkIntensity * 4.5;
        }
        for (const m of bfieldLoopMats) {
          m.opacity = 0.06 + out.bFieldNorm * 0.85;
          m.emissiveIntensity = 0.1 + out.bFieldNorm * 1.4;
        }
        bfieldTex?.scroll((elapsed * 0.9 * Math.max(0.1, out.bFieldNorm)) % 1);
        for (const cp of compassPivots) {
          cp.rotation.y = out.compassDeflectionRad;
        }
      }

      // 9. Live DSO Screen Canvas + Physical Knobs (Exp 5)
      if (expId === 'exp_oscilloscope' && dsoScreen) {
        const vDiv1 = vs.vDivCh1 ?? 5;
        const vDiv2 = vs.vDivCh2 ?? 5;
        const msDiv = vs.msDiv ?? 20;
        const posY1 = vs.posY1 ?? -1.5;
        const posY2 = vs.posY2 ?? 1.5;
        const invCh2 = (vs.invCh2 ?? 1) >= 0.5;
        const dualMode = (vs.dualMode ?? 1) >= 0.5;
        const holdRun = (vs.holdRun ?? 1) >= 0.5;
        const isRL = (vs.isRL ?? 0) >= 0.5;
        dsoScreen.draw(out, vDiv1, vDiv2, msDiv, posY1, posY2, invCh2, dualMode, holdRun, isRL ? 'rl' : 'rc');

        const rotZ = (nm: string, rad: number) => {
          const kn = dsoKnobNodes.get(nm);
          if (kn) kn.rotation.z = rad;
        };
        rotZ('Knob_VDiv_CH1', (vDiv1 - 5) * 0.25);
        rotZ('Knob_VDiv_CH2', (vDiv2 - 5) * 0.25);
        rotZ('Knob_Timebase', (msDiv - 20) * 0.04);
      }
    },
    dispose: () => {
      disposed = true;
      for (const d of disposables) d.dispose();
      if (compScene) disposeGlbScene(compScene);
      if (meterScene) disposeGlbScene(meterScene);
      if (scopeScene) disposeGlbScene(scopeScene);
    },
  };
}

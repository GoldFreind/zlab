import * as THREE from 'three';
import electricityLabUrl from '../../electricity_lab.glb?url';
import {
  createConfiguredGltfLoader,
  disposeGlbScene,
  tuneGlbGlassAndLiquidMaterial,
} from './glbLoader';
import {
  LabMaterialLibrary,
  disposeApparatusTree,
  makeContactShadow,
} from './materials';
import {
  createDialScaleTexture,
  createRoundedBoxGeo,
} from './detailedModels';
import { ApparatusHandle } from './apparatusFactory';
import { createUnit1BenchGlb } from './unit1BenchGlb';
import {
  createUnit3StudioGlbApparatus,
  getStudioElectronicsCameraPresets,
} from './unit3StudioGlbApparatus';
import { ElectricalExpId } from '../physics/useElectricalSolver';

const EXP_ORDER: ElectricalExpId[] = [
  'exp_rc_lamps',
  'exp_rc_micro',
  'exp_rl_lamps',
  'exp_rl_magnetic',
  'exp_oscilloscope',
];

/**
 * Creates a live 3D Digital Oscilloscope screen that draws an authentic waveform trace
 * (uC(t), uR(t), i(t), or E(t)) + grid + live time cursor + tangent at t=0 for tau.
 */
function createOscilloscopeScreen(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 200;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  let lastSig = '';

  const draw = (
    channelLabel: string,
    mainReadout: string,
    tauLabel: string,
    scaleLabel: string,
    isRL: boolean,
    switchPos: number,
    activeCurveIdx: number,
    tProgress: number,
    tauMs: number,
    emf: number,
    rVal: number,
    rIntVal: number,
  ) => {
    const tProgQ = Math.round(tProgress * 1000);
    const sig = `${channelLabel}|${mainReadout}|${tauLabel}|${scaleLabel}|${isRL ? 1 : 0}|${switchPos}|${activeCurveIdx}|${tProgQ}|${tauMs.toFixed(2)}|${emf.toFixed(1)}|${rVal}|${rIntVal}`;
    if (sig === lastSig) return;
    lastSig = sig;
    // Deep CRT/LCD dark teal-slate background
    ctx.fillStyle = '#041016';
    ctx.fillRect(0, 0, 320, 200);

    // Oscilloscope graticule (8x4 divisions)
    const padX = 16;
    const padY = 38;
    const plotW = 288;
    const plotH = 114;

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.18)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 8; i++) {
      const gx = padX + (i / 8) * plotW;
      ctx.beginPath();
      ctx.moveTo(gx, padY);
      ctx.lineTo(gx, padY + plotH);
      ctx.stroke();
    }
    for (let j = 0; j <= 4; j++) {
      const gy = padY + (j / 4) * plotH;
      ctx.beginPath();
      ctx.moveTo(padX, gy);
      ctx.lineTo(padX + plotW, gy);
      ctx.stroke();
    }

    // Top telemetry strip
    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 15px monospace';
    ctx.fillText(channelLabel, 16, 24);

    ctx.fillStyle = '#fde047';
    ctx.font = '700 15px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(mainReadout, 304, 24);
    ctx.textAlign = 'left';

    // Fixed timebase window per circuit so changing R, C, L, r visibly stretches/compresses tau
    const safeTau = Math.max(0.2, tauMs);
    const windowMs = !isRL
      ? safeTau > 110
        ? 320
        : 120
      : safeTau > 22
        ? 64
        : 24;
    const ampRatio = Math.max(0.15, Math.min(1, emf / 24));
    const rTot = Math.max(1, rVal + rIntVal);
    const iPeakMa = (emf / rTot) * 1000;
    const iAmpRatio = Math.max(0.15, Math.min(1, iPeakMa / (isRL ? 500 : 250)));
    const uBSteadyRatio = isRL ? (rIntVal / rTot) * ampRatio : 0;

    // Evaluate physical normalized Y in [0.06, 0.94] at normalized screen x u in [0, 1]
    const evalScreenY = (u: number): number => {
      const tMs = u * windowMs;
      const expTerm = Math.exp(-tMs / safeTau);
      const base = 0.08;
      const span = 0.84;

      if (switchPos === 0) {
        if (!isRL && activeCurveIdx === 0) return base + span * ampRatio;
        if (!isRL && activeCurveIdx === 3) return base + span * ampRatio * ampRatio;
        return base;
      }

      if (!isRL) {
        if (activeCurveIdx === 0) {
          // u_C(t)
          const f = switchPos === 1 ? 1 - expTerm : expTerm;
          return base + span * ampRatio * f;
        }
        if (activeCurveIdx === 3) {
          // E_c(t) ~ u_C^2
          const f = switchPos === 1 ? 1 - expTerm : expTerm;
          return base + span * ampRatio * ampRatio * f * f;
        }
        // u_R or i
        return switchPos === 1
          ? base + span * (activeCurveIdx === 2 ? iAmpRatio : ampRatio) * expTerm
          : base + span * (activeCurveIdx === 2 ? iAmpRatio : ampRatio) * (1 - expTerm);
      }

      // RL dipole
      if (activeCurveIdx === 0) {
        // u_b(t) = r*I0 + (E - r*I0)*exp(-t/tau) on K=1
        if (switchPos === 1) {
          return base + span * (uBSteadyRatio + (ampRatio - uBSteadyRatio) * expTerm);
        }
        return base + span * (ampRatio - ampRatio * expTerm);
      }
      if (activeCurveIdx === 3) {
        const f = switchPos === 1 ? 1 - expTerm : expTerm;
        return base + span * iAmpRatio * iAmpRatio * f * f;
      }
      // i(t) or u_R(t)
      const scale = activeCurveIdx === 2 ? iAmpRatio : ampRatio * (rVal / rTot);
      return switchPos === 1
        ? base + span * scale * (1 - expTerm)
        : base + span * scale * expTerm;
    };

    // Draw tangent at t=0 hitting asymptote at t=tau (uTau = safeTau / windowMs)
    if (switchPos !== 0 && activeCurveIdx !== 3) {
      const y0 = evalScreenY(0);
      const tInf = Math.exp(-5.2);
      const expZero = 1 - tInf;
      const uTau = safeTau / windowMs;
      // Asymptote height
      const yAsym = evalScreenY(Math.min(1, (5.2 * safeTau) / windowMs));
      const yTarget = yAsym + (yAsym - y0) * (1 - expZero) * 0.0;
      const uClamp = Math.min(1, uTau);
      const yEnd = y0 + (yTarget - y0) * (uClamp / uTau);

      ctx.strokeStyle = 'rgba(245, 158, 11, 0.78)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(padX, padY + plotH * (1 - y0));
      ctx.lineTo(padX + uClamp * plotW, padY + plotH * (1 - yEnd));
      ctx.stroke();

      if (uTau <= 1) {
        ctx.beginPath();
        ctx.moveTo(padX + uTau * plotW, padY + plotH * (1 - yAsym));
        ctx.lineTo(padX + uTau * plotW, padY + plotH);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    // Draw full luminous trace
    ctx.strokeStyle = isRL ? '#34d399' : '#22d3ee';
    ctx.lineWidth = 3;
    ctx.beginPath();
    const nPts = 72;
    for (let i = 0; i <= nPts; i++) {
      const u = i / nPts;
      const px = padX + u * plotW;
      const py = padY + plotH * (1 - evalScreenY(u));
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Live beam spot mapped from simTimeMs = tProgress * 5.2 * tauMs onto windowMs
    const curTimeMs = Math.max(0, Math.min(1, tProgress)) * 5.2 * safeTau;
    const uSpot = Math.max(0, Math.min(1, curTimeMs / windowMs));
    const curX = padX + uSpot * plotW;
    const curY = padY + plotH * (1 - evalScreenY(uSpot));
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(curX, curY, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Bottom readout bar
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 13px monospace';
    ctx.fillText(tauLabel, 16, 178);
    ctx.fillStyle = '#34d399';
    ctx.textAlign = 'right';
    ctx.fillText(`${(windowMs / 8).toFixed(0)}ms/div ${scaleLabel}`, 304, 178);
    ctx.textAlign = 'left';

    tex.needsUpdate = true;
  };

  return {
    mesh,
    draw,
    dispose: () => {
      tex.dispose();
      mat.dispose();
    },
  };
}

/**
 * Creates a detailed 3D RC & RL Electrical Lab Bench:
 * - Ideal DC Voltage Generator E
 * - Adjustable Ohmic Resistor R
 * - Transparent Capacitor C with glowing +/- accumulating plate charges
 * - Copper Solenoid Coil (L, r) with dynamic 3D magnetic field loops & flux arrows
 * - 3-Position Knife Switch K (1: Charge/Build-up, 0: Neutral Open, 2: Discharge/Decay)
 * - Animated Charge Carriers moving along the copper circuit rails
 * - 3D Digital Oscilloscope displaying live waveforms and tau projection
 */
export function createUnit3Apparatus(
  mats: LabMaterialLibrary,
  maxAnisotropy: number,
  onLoaded?: () => void,
): ApparatusHandle {
  const outerGroup = new THREE.Group();
  // Exact same shared dark-slate granite island workbench & wall room as Time Monitoring (`bench.glb`)
  const benchGlb = createUnit1BenchGlb(mats, maxAnisotropy, onLoaded);
  outerGroup.add(benchGlb.group);

  const group = new THREE.Group();
  group.scale.setScalar(0.19);
  group.position.set(0.0, 0.014, -0.02);
  outerGroup.add(group);

  const subHandles = new Map<ElectricalExpId, ApparatusHandle>();
  let activeSubExp: ElectricalExpId | null = null;
  const legacyCameraPos = new THREE.Vector3(0.0, 0.44, 0.98);
  const legacyCameraTarget = new THREE.Vector3(0.0, 0.055, -0.02);
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  // Main insulated dark phenolic breadboard base (beveled)
  const board = new THREE.Mesh(
    createRoundedBoxGeo(3.9, 0.14, 2.4, 0.12, 0.025),
    mats.matteBlack,
  );
  board.position.set(-0.35, 0.0, 0.2);
  board.castShadow = true;
  board.receiveShadow = true;
  group.add(board);
  group.add(makeContactShadow(mats.contactShadowTexture, 2.65, -0.35, 0.2));

  // --- 1. Detailed Ideal DC Voltage Generator E (left) ---
  const genGroup = new THREE.Group();
  genGroup.position.set(-1.68, 0.14, 0.25);
  const genBody = new THREE.Mesh(
    createRoundedBoxGeo(0.96, 0.88, 0.96, 0.1, 0.022),
    mats.darkSteel,
  );
  genBody.castShadow = true;
  genBody.receiveShadow = true;
  genGroup.add(genBody);

  // Colored accent front bezel & rotary voltage adjustment dial
  const genBezel = new THREE.Mesh(
    createRoundedBoxGeo(0.84, 0.74, 0.06, 0.06, 0.014),
    mats.standBlue,
  );
  genBezel.position.set(0, 0.07, 0.465);
  genGroup.add(genBezel);

  const dialTex = track(createDialScaleTexture(4));
  const dialMat = track(new THREE.MeshBasicMaterial({ map: dialTex }));
  const genDial = new THREE.Mesh(new THREE.CircleGeometry(0.11, 20), dialMat);
  genDial.position.set(-0.18, 0.24, 0.502);
  const genKnob = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.072, 0.075, 16),
    mats.brushedSteel,
  );
  genKnob.rotation.x = Math.PI / 2;
  genKnob.position.set(-0.18, 0.24, 0.535);
  const genLed = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 12), mats.ledGreen);
  genLed.position.set(0.24, 0.24, 0.502);
  genGroup.add(genDial, genKnob, genLed);

  // Red (+) & Black (-) binding posts
  const redPostMat = track(new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.38 }));
  const blkPostMat = track(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45 }));

  const postPos = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.14, 14), redPostMat);
  postPos.rotation.z = Math.PI / 2;
  postPos.position.set(0.51, 0.62, -0.22);
  genGroup.add(postPos);

  const postNeg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.14, 14), blkPostMat);
  postNeg.rotation.z = Math.PI / 2;
  postNeg.position.set(0.51, 0.26, 0.22);
  genGroup.add(postNeg);

  // Generator front voltage LCD
  const genCanvas = document.createElement('canvas');
  genCanvas.width = 160;
  genCanvas.height = 80;
  const genCtx = genCanvas.getContext('2d')!;
  const genTex = track(new THREE.CanvasTexture(genCanvas));
  genTex.colorSpace = THREE.SRGBColorSpace;
  const genScreenMat = track(new THREE.MeshBasicMaterial({ map: genTex }));
  const genScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.34), genScreenMat);
  genScreen.position.set(0, 0.58, 0.505);
  genGroup.add(genScreen);
  group.add(genGroup);

  // --- 2. 3-Position Knife Switch K (Position 1, 0, 2) ---
  const switchGroup = new THREE.Group();
  switchGroup.position.set(-0.55, 0.14, -0.52);
  const switchBase = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.1, 0.62),
    mats.darkSteel,
  );
  switchBase.position.y = 0.05;
  switchGroup.add(switchBase);

  // 3 Contact Posts (Left = Pos 1 Charge, Center = Pos 0 Open, Right = Pos 2 Discharge)
  const ledMats: THREE.MeshStandardMaterial[] = [];
  const ledColors = [0x10b981, 0xf59e0b, 0xf43f5e]; // 1: green, 0: amber, 2: rose
  const contactXs = [-0.32, 0.0, 0.32];
  for (let i = 0; i < 3; i++) {
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 0.14, 12),
      mats.brass,
    );
    post.position.set(contactXs[i], 0.15, -0.14);
    switchGroup.add(post);

    const lm = new THREE.MeshStandardMaterial({
      color: ledColors[i],
      emissive: ledColors[i],
      emissiveIntensity: 0.2,
    });
    track(lm);
    ledMats.push(lm);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 12), lm);
    led.position.set(contactXs[i], 0.12, 0.18);
    switchGroup.add(led);
  }

  // Pivoting brass knife blade lever
  const leverPivot = new THREE.Group();
  leverPivot.position.set(0, 0.16, 0.08);
  const leverBlade = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.06, 0.36),
    mats.brass,
  );
  leverBlade.position.set(0, 0.04, -0.14);
  const leverHandle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.05, 0.16, 12),
    redPostMat,
  );
  leverHandle.rotation.x = Math.PI / 2;
  leverHandle.position.set(0, 0.06, -0.34);
  leverPivot.add(leverBlade, leverHandle);
  leverPivot.traverse((c) => {
    c.userData = { isElecSwitch: true };
  });
  switchGroup.add(leverPivot);
  group.add(switchGroup);

  // --- 3. Adjustable Ohmic Resistor R (front-center) ---
  const resGroup = new THREE.Group();
  resGroup.position.set(-0.42, 0.14, 0.92);
  const resHolder = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 0.12, 0.42),
    mats.darkSteel,
  );
  resHolder.position.y = 0.06;
  resGroup.add(resHolder);

  const resBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.14, 0.82, 20),
    mats.ceramicWhite,
  );
  resBody.rotation.z = Math.PI / 2;
  resBody.position.y = 0.28;
  resBody.castShadow = true;
  resGroup.add(resBody);

  const bandColors = [0xb45309, 0x1d4ed8, 0xb91c1c, 0xc49a45];
  for (let i = 0; i < 4; i++) {
    const bm = new THREE.MeshStandardMaterial({ color: bandColors[i], roughness: 0.42 });
    track(bm);
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.145, 0.145, 0.048, 20),
      bm,
    );
    band.rotation.z = Math.PI / 2;
    band.position.set(-0.24 + i * 0.15, 0.28, 0);
    resGroup.add(band);
  }
  group.add(resGroup);

  // --- 4. Transparent Capacitor C with Accumulating (+) and (-) Plate Charges ---
  const capGroup = new THREE.Group();
  capGroup.position.set(0.82, 0.14, 0.42);

  // Translucent borosilicate housing with crisp top/bottom edge rims
  const capGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.42, 1.05, 28, 1, true),
    mats.glass,
  );
  capGlass.position.y = 0.55;
  capGlass.renderOrder = 10;
  capGroup.add(capGlass);

  for (const ry of [0.03, 1.07]) {
    const cRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.012, 8, 28),
      mats.glassRim,
    );
    cRim.rotation.x = Math.PI / 2;
    cRim.position.y = ry;
    capGroup.add(cRim);
  }

  // Top (+) and Bottom (-) Parallel Metallic Plates
  const plateGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.045, 24);
  const topPlate = new THREE.Mesh(plateGeo, mats.brushedSteel);
  topPlate.position.y = 0.78;
  const botPlate = new THREE.Mesh(plateGeo, mats.brushedSteel);
  botPlate.position.y = 0.32;
  capGroup.add(topPlate, botPlate);

  // Subtle electric field indicator between plates
  const capFieldMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    emissive: 0x1d4ed8,
    emissiveIntensity: 0.12,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
  });
  track(capFieldMat);
  const capField = new THREE.Mesh(
    new THREE.CylinderGeometry(0.3, 0.3, 0.42, 20),
    capFieldMat,
  );
  capField.position.y = 0.55;
  capGroup.add(capField);

  // 10 (+) Crimson Charge Spheres on Top Plate & 10 (-) Cobalt Charge Spheres on Bottom Plate
  const posChargeMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    emissive: 0x991b1b,
    emissiveIntensity: 0.38,
    roughness: 0.28,
  });
  const negChargeMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    emissive: 0x1e40af,
    emissiveIntensity: 0.38,
    roughness: 0.28,
  });
  track(posChargeMat);
  track(negChargeMat);

  const chargeGeo = new THREE.SphereGeometry(0.036, 10, 10);
  const posCharges: THREE.Mesh[] = [];
  const negCharges: THREE.Mesh[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const rad = i < 2 ? 0.08 : 0.22;
    const cx = Math.cos(a) * rad;
    const cz = Math.sin(a) * rad;

    const pMesh = new THREE.Mesh(chargeGeo, posChargeMat);
    pMesh.position.set(cx, 0.83, cz);
    capGroup.add(pMesh);
    posCharges.push(pMesh);

    const nMesh = new THREE.Mesh(chargeGeo, negChargeMat);
    nMesh.position.set(cx, 0.27, cz);
    capGroup.add(nMesh);
    negCharges.push(nMesh);
  }
  group.add(capGroup);

  // --- 5. Copper Solenoid Coil (L, r) with 3D Magnetic Field Lines ---
  const coilGroup = new THREE.Group();
  coilGroup.position.set(0.82, 0.62, 0.15);

  const helixPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 160; i++) {
    const a = (i / 160) * Math.PI * 2 * 11;
    const x = -0.58 + (i / 160) * 1.16;
    helixPts.push(new THREE.Vector3(x, Math.cos(a) * 0.28, Math.sin(a) * 0.28));
  }
  const coilMesh = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(helixPts), 140, 0.032, 8, false),
    mats.copper,
  );
  coilGroup.add(coilMesh);

  // Translucent magnetic flux core + 3D magnetic field loops (natural emerald)
  const magLineMat = new THREE.MeshStandardMaterial({
    color: 0x059669,
    emissive: 0x047857,
    emissiveIntensity: 0.25,
    transparent: true,
    opacity: 0.68,
    roughness: 0.32,
  });
  track(magLineMat);

  const magArrows: THREE.ArrowHelper[] = [];
  for (const [fy, fz] of [
    [0, 0],
    [0.11, 0],
    [-0.11, 0],
    [0, 0.11],
  ]) {
    const arr = new THREE.ArrowHelper(
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(-0.78, fy, fz),
      1.56,
      0x059669,
      0.18,
      0.09,
    );
    coilGroup.add(arr);
    magArrows.push(arr);
  }

  // Outer return magnetic field torus loops
  const magLoops: THREE.Mesh[] = [];
  for (const ang of [0, Math.PI / 2]) {
    const loop = new THREE.Mesh(
      new THREE.TorusGeometry(0.62, 0.014, 8, 36),
      magLineMat,
    );
    loop.scale.set(1.25, 0.72, 1);
    loop.rotation.x = ang;
    coilGroup.add(loop);
    magLoops.push(loop);
  }
  group.add(coilGroup);

  // --- 6. Copper Connecting Circuit Loop + Animated Current Carrier Beads ---
  const loopPts = [
    new THREE.Vector3(-1.18, 0.22, -0.52),
    new THREE.Vector3(0.82, 0.22, -0.52),
    new THREE.Vector3(0.82, 0.22, 0.92),
    new THREE.Vector3(-1.18, 0.22, 0.92),
  ];
  const circuitCurve = new THREE.CatmullRomCurve3(loopPts, true, 'catmullrom', 0.08);
  const wireMesh = new THREE.Mesh(
    new THREE.TubeGeometry(circuitCurve, 64, 0.024, 8, true),
    mats.copper,
  );
  group.add(wireMesh);

  const carrierMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    emissive: 0xb45309,
    emissiveIntensity: 0.38,
    roughness: 0.25,
  });
  track(carrierMat);
  const carrierGeo = new THREE.SphereGeometry(0.044, 10, 10);
  const carriers: THREE.Mesh[] = [];
  for (let i = 0; i < 16; i++) {
    const c = new THREE.Mesh(carrierGeo, carrierMat);
    group.add(c);
    carriers.push(c);
  }

  // --- 7. Benchtop High-Detail 3D Digital Oscilloscope (back-right) ---
  const scopeGroup = new THREE.Group();
  scopeGroup.position.set(1.88, 0, -0.62);
  scopeGroup.rotation.y = -0.4;
  const scopeBody = new THREE.Mesh(
    createRoundedBoxGeo(1.78, 1.18, 0.98, 0.1, 0.024),
    mats.darkSteel,
  );
  scopeBody.castShadow = true;
  scopeBody.receiveShadow = true;
  scopeGroup.add(scopeBody);
  scopeGroup.add(makeContactShadow(mats.contactShadowTexture, 1.32, 0, 0));

  // Teal oscilloscope faceplate bezel + recessed screen frame
  const scopeBezel = new THREE.Mesh(
    createRoundedBoxGeo(1.66, 1.04, 0.05, 0.07, 0.014),
    mats.stirrerTeal,
  );
  scopeBezel.position.set(0, 0.08, 0.48);
  scopeGroup.add(scopeBezel);

  // Oscilloscope calibrated rotary sensitivity dials (V/div, ms/div, Trigger) beside screen
  for (let k = 0; k < 3; k++) {
    const ky = 0.92 - k * 0.27;
    const dialPlate = new THREE.Mesh(new THREE.CircleGeometry(0.095, 20), dialMat);
    dialPlate.position.set(0.66, ky, 0.512);
    scopeGroup.add(dialPlate);

    const knob = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.062, 0.068, 16),
      mats.brushedSteel,
    );
    knob.rotation.x = Math.PI / 2;
    knob.position.set(0.66, ky, 0.542);
    knob.castShadow = true;
    scopeGroup.add(knob);
  }

  // BNC input connector + curved shielded probe cable to circuit board
  const bncPlug = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.042, 0.1, 14),
    mats.brushedSteel,
  );
  bncPlug.rotation.x = Math.PI / 2;
  bncPlug.position.set(0.66, 0.18, 0.53);
  scopeGroup.add(bncPlug);

  const scopeScreen = createOscilloscopeScreen(1.2, 0.8);
  scopeScreen.mesh.position.set(-0.14, 0.62, 0.565);
  scopeGroup.add(scopeScreen.mesh);
  track(scopeScreen);
  group.add(scopeGroup);

  const bncWorld = new THREE.Vector3(0.66, 0.18, 0.55)
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), -0.4)
    .add(scopeGroup.position);
  const scopeProbeCurve = new THREE.CatmullRomCurve3([
    bncWorld,
    new THREE.Vector3(1.65, 0.16, 0.45),
    new THREE.Vector3(1.15, 0.22, 0.85),
    new THREE.Vector3(0.82, 0.22, 0.85),
  ]);
  const scopeProbeCable = new THREE.Mesh(
    new THREE.TubeGeometry(scopeProbeCurve, 30, 0.02, 8, false),
    mats.matteBlack,
  );
  group.add(scopeProbeCable);

  let elecGlbRoot: THREE.Group | null = null;
  let isDisposedElec = false;
  const elecLoader = createConfiguredGltfLoader();
  elecLoader.load(
    electricityLabUrl,
    (gltf) => {
      if (isDisposedElec) {
        disposeGlbScene(gltf.scene);
        return;
      }
      elecGlbRoot = gltf.scene;
      // Mount sculpted Blender 4mm Banana Jack sockets cleanly onto our breadboard coordinates
      const jackGroup = new THREE.Group();
      jackGroup.position.set(-0.32, -0.02, 0.25);
      jackGroup.scale.set(1.06, 1.0, 1.06);
      elecGlbRoot.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const mat = obj.material as THREE.Material;
          if (mat && mat.name === 'Borosilicate_Glass') {
            tuneGlbGlassAndLiquidMaterial(mat, mats.isSoftwareGl, 'glass');
          }
          if (!obj.name.startsWith('Jack_') && obj.name !== 'Breadboard_Trace_Frame') {
            obj.visible = false;
          }
        }
      });
      jackGroup.add(elecGlbRoot);
      group.add(jackGroup);
      onLoaded?.();
    },
    undefined,
    () => {
      // ignore load issues cleanly
    },
  );

  // Interactive 4-Link Pin-to-Pin Snap Banana Jumper Wires on Breadboard
  interface PinLinkSpec {
    idx: number;
    labelAr: string;
    colorHex: number;
    from: THREE.Vector3;
    to: THREE.Vector3;
  }
  const pinSpecs: PinLinkSpec[] = [
    {
      idx: 0,
      labelAr: 'سلك المولد + ↔ البادلة K',
      colorHex: 0xef4444,
      from: new THREE.Vector3(-1.42, 0.24, 0.65),
      to: new THREE.Vector3(-1.18, 0.24, -0.25),
    },
    {
      idx: 1,
      labelAr: 'سلك البادلة K ↔ المقاومة R',
      colorHex: 0x2563eb,
      from: new THREE.Vector3(-0.98, 0.24, -0.45),
      to: new THREE.Vector3(-0.92, 0.24, 0.92),
    },
    {
      idx: 2,
      labelAr: 'سلك المقاومة R ↔ المكثفة/الوشيعة',
      colorHex: 0xf59e0b,
      from: new THREE.Vector3(0.12, 0.24, 0.92),
      to: new THREE.Vector3(0.82, 0.24, 0.85),
    },
    {
      idx: 3,
      labelAr: 'سلك الإغلاق ↔ القطب السالب E⁻',
      colorHex: 0x10b981,
      from: new THREE.Vector3(0.82, 0.24, -0.05),
      to: new THREE.Vector3(-1.35, 0.24, -0.15),
    },
  ];

  interface PinLinkVisual {
    spec: PinLinkSpec;
    wireMesh: THREE.Mesh;
    plugMesh: THREE.Mesh;
    socketRing: THREE.Mesh;
    socketMat: THREE.MeshBasicMaterial;
    plugBasePos: THREE.Vector3;
  }

  const pinVisuals: PinLinkVisual[] = [];
  for (const ps of pinSpecs) {
    const wMat = track(
      new THREE.MeshStandardMaterial({
        color: ps.colorHex,
        roughness: 0.38,
        metalness: 0.1,
      }),
    );
    const mid = ps.from.clone().lerp(ps.to, 0.5);
    mid.y += 0.34;
    const wGeo = track(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3([ps.from, mid, ps.to]), 18, 0.024, 8, false),
    );
    const wireMesh = new THREE.Mesh(wGeo, wMat);
    wireMesh.userData = { pinLinkIdx: ps.idx };
    group.add(wireMesh);

    const plugGeo = track(new THREE.CylinderGeometry(0.055, 0.048, 0.18, 14));
    const plugMesh = new THREE.Mesh(plugGeo, wMat);
    const plugBasePos = ps.from.clone().add(new THREE.Vector3(0, 0.06, 0.18));
    plugMesh.position.copy(plugBasePos);
    plugMesh.userData = { isPinPlug: true, pinLinkIdx: ps.idx };
    group.add(plugMesh);

    const socketMat = track(
      new THREE.MeshBasicMaterial({
        color: ps.colorHex,
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
      }),
    );
    const socketRing = new THREE.Mesh(
      track(new THREE.RingGeometry(0.075, 0.125, 22)),
      socketMat,
    );
    socketRing.rotation.x = -Math.PI / 2;
    socketRing.position.set(ps.to.x, 0.16, ps.to.z);
    group.add(socketRing);

    pinVisuals.push({ spec: ps, wireMesh, plugMesh, socketRing, socketMat, plugBasePos });
  }

  // Dynamic live elastic jumper cord shown during Pin-to-Pin drag
  const dragWireMat = track(
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.3, emissive: 0x0284c7, emissiveIntensity: 0.3 }),
  );
  const dragWireMesh = new THREE.Mesh(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.2, 0),
        new THREE.Vector3(0, 0.4, 0),
        new THREE.Vector3(0.5, 0.2, 0),
      ]),
      14,
      0.025,
      8,
      false,
    ),
    dragWireMat,
  );
  dragWireMesh.visible = false;
  group.add(dragWireMesh);
  let activeDraggingPinIdx = -1;

  let chargePhase = 0;
  let lastGenEmfText = '';
  const tmpCarrierPt = new THREE.Vector3();

  const handleObj: ApparatusHandle = {
    group: outerGroup,
    defaultCameraPos: legacyCameraPos.clone(),
    defaultCameraTarget: legacyCameraTarget.clone(),
    loupePos: new THREE.Vector3(0.82, 0.95, 1.85),
    loupeTarget: new THREE.Vector3(0.82, 0.62, 0.25),
    getInteractiveCursor: (hitObj, vs) => {
      const idx = Math.round(vs.unit3ExpIdx ?? 0);
      if (idx >= 1 && idx <= EXP_ORDER.length) {
        const sh = subHandles.get(EXP_ORDER[idx - 1]);
        return sh?.getInteractiveCursor?.(hitObj, vs) ?? null;
      }
      if (hitObj.userData?.isElecSwitch) return 'pointer';
      if (hitObj.userData?.isPinPlug) {
        const pinIdx = hitObj.userData.pinLinkIdx as number;
        const mask = Math.round(vs.wireMask ?? 15);
        if ((mask & (1 << pinIdx)) === 0) return 'grab';
      }
      return null;
    },
    beginDrag: (hitObj, vs) => {
      if (!hitObj.userData?.isPinPlug) return null;
      const idx = hitObj.userData.pinLinkIdx as number;
      const pv = pinVisuals[idx];
      if (!pv) return null;
      const mask = Math.round(vs.wireMask ?? 15);
      if ((mask & (1 << idx)) !== 0) return null;

      activeDraggingPinIdx = idx;
      dragWireMat.color.setHex(pv.spec.colorHex);
      dragWireMesh.visible = true;
      return {
        kind: 'wireCircuitLink',
        sampleIndex: idx,
        planeMode: 'horizontal',
        targetPos: [pv.spec.to.x, pv.spec.to.y, pv.spec.to.z],
        dropRadius: 0.36,
        dropIndicatorScale: 4.0,
        hintAr: `اسحب القابس الملوّن وأفلته في المقبس المقابل (${pv.spec.labelAr})`,
        dropHintAr: `✓ أفلت الآن لتوصيل ${pv.spec.labelAr}`,
        onMove: (pt) => {
          const clampedX = Math.max(-2.1, Math.min(1.6, pt.x));
          const clampedZ = Math.max(-1.1, Math.min(1.3, pt.z));
          pv.plugMesh.position.set(clampedX, 0.34, clampedZ);
          const mid = pv.spec.from.clone().lerp(pv.plugMesh.position, 0.5);
          mid.y += 0.36;
          dragWireMesh.geometry.dispose();
          dragWireMesh.geometry = new THREE.TubeGeometry(
            new THREE.CatmullRomCurve3([pv.spec.from, mid, pv.plugMesh.position.clone()]),
            14,
            0.024,
            8,
            false,
          );
        },
        onEnd: () => {
          activeDraggingPinIdx = -1;
          dragWireMesh.visible = false;
          pv.plugMesh.position.copy(pv.plugBasePos);
        },
      };
    },
    handleInteractiveClick: (hitObj, vs) => {
      const idx = Math.round(vs.unit3ExpIdx ?? 0);
      if (idx >= 1 && idx <= EXP_ORDER.length) {
        const sh = subHandles.get(EXP_ORDER[idx - 1]);
        return sh?.handleInteractiveClick?.(hitObj, vs) ?? null;
      }
      if (hitObj.userData?.isElecSwitch) {
        return { action: 'toggleSwitchPos' };
      }
      if (hitObj.userData?.isPinPlug) {
        const pinIdx = hitObj.userData.pinLinkIdx as number;
        const mask = Math.round(vs.wireMask ?? 15);
        if ((mask & (1 << pinIdx)) === 0) {
          return { action: 'wireCircuitLink', index: pinIdx };
        }
      }
      return null;
    },
    update: (vs, elapsed) => {
      const idx = Math.round(vs.unit3ExpIdx ?? 0);
      const nextExp = idx >= 1 && idx <= EXP_ORDER.length ? EXP_ORDER[idx - 1] : null;
      if (nextExp !== activeSubExp) {
        activeSubExp = nextExp;
        group.visible = nextExp === null;
        if (nextExp) {
          let sh = subHandles.get(nextExp);
          if (!sh) {
            sh = createUnit3StudioGlbApparatus(nextExp, mats, onLoaded);
            subHandles.set(nextExp, sh);
            outerGroup.add(sh.group);
          }
          for (const [k, h] of subHandles) {
            h.group.visible = k === nextExp;
          }
          const cp = getStudioElectronicsCameraPresets(nextExp).defaultPreset;
          handleObj.defaultCameraPos.set(...cp.pos);
          handleObj.defaultCameraTarget.set(...cp.target);
        } else {
          for (const [, h] of subHandles) h.group.visible = false;
          handleObj.defaultCameraPos.copy(legacyCameraPos);
          handleObj.defaultCameraTarget.copy(legacyCameraTarget);
        }
      }
      if (nextExp) {
        const sh = subHandles.get(nextExp);
        sh?.update(vs, elapsed);
        return;
      }
      const wireMask = Math.round(vs.wireMask ?? 15);
      const allWired = (wireMask & 15) === 15;
      for (const pv of pinVisuals) {
        const connected = (wireMask & (1 << pv.spec.idx)) !== 0;
        pv.wireMesh.visible = connected;
        pv.plugMesh.visible = !connected;
        pv.socketRing.visible = !connected;
        if (!connected && activeDraggingPinIdx !== pv.spec.idx) {
          pv.plugMesh.position.copy(pv.plugBasePos);
          pv.socketMat.opacity = 0.55 + 0.35 * Math.sin(elapsed * 5 + pv.spec.idx);
        }
      }

      const isRL = (vs.isRL ?? 0) > 0.5;
      const switchPos = Math.round(vs.switchPos ?? 1); // 1, 0, 2
      const chargeRatio = allWired ? Math.max(0, Math.min(1, vs.chargeRatio ?? 0)) : 0;
      const currentNorm = allWired ? (vs.currentNorm ?? 0) : 0;
      const tProgress = allWired ? (vs.tProgress ?? 0) : 0;
      const emf = vs.emf ?? 12;
      const tauMs = vs.tauMs ?? 20;
      const energyMj = allWired ? (vs.energyMj ?? 0) : 0;
      const activeCurveIdx = Math.round(vs.activeCurveIdx ?? 0);

      // Update Generator LCD only when displayed voltage changes
      const genEmfText = `${emf.toFixed(1)} V`;
      if (genEmfText !== lastGenEmfText) {
        lastGenEmfText = genEmfText;
        genCtx.fillStyle = '#06111c';
        genCtx.fillRect(0, 0, 160, 80);
        genCtx.fillStyle = '#94a3b8';
        genCtx.font = '600 16px monospace';
        genCtx.fillText('DC SOURCE E', 10, 24);
        genCtx.fillStyle = '#38bdf8';
        genCtx.font = '700 32px monospace';
        genCtx.fillText(genEmfText, 10, 62);
        genTex.needsUpdate = true;
      }

      // Show Capacitor in RC mode, Solenoid Coil in RL mode
      capGroup.visible = !isRL;
      coilGroup.visible = isRL;

      // 3-Position Switch Lever Angle & Active Position LED
      // Pos 1 (left, charge/build-up) = +0.52 rad, Pos 0 (center, open) = 0 rad, Pos 2 (right, discharge) = -0.52 rad
      leverPivot.rotation.y =
        switchPos === 1 ? 0.52 : switchPos === 2 ? -0.52 : 0;
      leverPivot.rotation.x = switchPos === 0 ? 0.35 : 0;
      ledMats[0].emissiveIntensity = switchPos === 1 ? 2.4 : 0.1;
      ledMats[1].emissiveIntensity = switchPos === 0 ? 2.4 : 0.1;
      ledMats[2].emissiveIntensity = switchPos === 2 ? 2.4 : 0.1;

      if (!isRL) {
        // Capacitor Plate Charges proportional to chargeRatio
        const visibleCharges = Math.round(chargeRatio * posCharges.length);
        for (let i = 0; i < posCharges.length; i++) {
          const show = i < visibleCharges;
          posCharges[i].visible = show;
          negCharges[i].visible = show;
        }
        capFieldMat.opacity = 0.04 + chargeRatio * 0.22;
        capFieldMat.emissiveIntensity = 0.08 + chargeRatio * 0.35;
      } else {
        // Magnetic Field Arrows & Torus Loops inside/around Solenoid
        const showFlux = chargeRatio > 0.04;
        for (const arr of magArrows) {
          arr.visible = showFlux;
          arr.setLength(0.6 + chargeRatio * 1.05, 0.18, 0.09);
        }
        for (const loop of magLoops) {
          loop.visible = showFlux;
        }
        magLineMat.opacity = 0.1 + chargeRatio * 0.65;
        magLineMat.emissiveIntensity = 0.1 + chargeRatio * 0.4;
      }

      // Animate Charge Carrier Beads along circuit rails
      const absI = Math.abs(currentNorm);
      const showFlow = absI > 0.03 && switchPos !== 0;
      chargePhase = (elapsed * 0.38 * (currentNorm >= 0 ? 1 : -1) + tProgress * 0.4) % 1;
      for (let i = 0; i < carriers.length; i++) {
        carriers[i].visible = showFlow;
        if (showFlow) {
          let u = (i / carriers.length + chargePhase) % 1;
          if (u < 0) u += 1;
          circuitCurve.getPointAt(u, tmpCarrierPt);
          carriers[i].position.copy(tmpCarrierPt);
        }
      }

      // Draw Live 3D Oscilloscope Trace
      const chNames = isRL
        ? ['CH1: u_b(t)', 'CH1: u_R(t)', 'CH1: i(t)', 'CH1: E_L(t)']
        : ['CH1: u_C(t)', 'CH1: u_R(t)', 'CH1: i(t)', 'CH1: E_c(t)'];
      const mainVal =
        activeCurveIdx === 2
          ? `${(vs.iCurMa ?? 0).toFixed(1)} mA`
          : activeCurveIdx === 1
            ? `${(vs.uRCur ?? 0).toFixed(2)} V`
            : activeCurveIdx === 3
              ? `${energyMj.toFixed(2)} mJ`
              : `${(vs.uCCur ?? 0).toFixed(2)} V`;

      scopeScreen.draw(
        chNames[activeCurveIdx] ?? 'CH1',
        mainVal,
        `tau=${tauMs.toFixed(1)}ms K=${switchPos}`,
        `E=${energyMj.toFixed(1)}mJ`,
        isRL,
        switchPos,
        activeCurveIdx,
        tProgress,
        tauMs,
        emf,
        vs.R ?? (isRL ? 100 : 200),
        isRL ? (vs.rInt ?? 20) : 0,
      );
    },
    dispose: () => {
      isDisposedElec = true;
      for (const [, sh] of subHandles) sh.dispose();
      subHandles.clear();
      benchGlb.dispose();
      if (elecGlbRoot) disposeGlbScene(elecGlbRoot);
      dragWireMesh.geometry.dispose();
      disposeApparatusTree(group, disposables);
    },
  };
  return handleObj;
}

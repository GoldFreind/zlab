import * as THREE from 'three';
import mechanicsLabUrl from '../../mechanics_lab.glb?url';
import {
  createConfiguredGltfLoader,
  disposeGlbScene,
  tuneGlbGlassAndLiquidMaterial,
} from './glbLoader';
import {
  LabMaterialLibrary,
  createGraduationTexture,
  disposeApparatusTree,
  makeContactShadow,
} from './materials';
import {
  buildDetailedDigitalConsole,
  createRoundedBoxGeo,
} from './detailedModels';
import { ApparatusHandle } from './apparatusFactory';

interface VectorArrow3D {
  group: THREE.Group;
  shaft: THREE.Mesh;
  head: THREE.Mesh;
  label: THREE.Sprite;
  setVector: (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    length: number,
    badgeOffset?: THREE.Vector3,
  ) => void;
  setVisible: (v: boolean) => void;
  dispose: () => void;
}

/**
 * Builds a high-contrast floating 3D vector label sprite color-matched to its arrow.
 */
function createBadgeSprite(
  symbol: string,
  accentColor: string,
  bgHex: string = accentColor,
): { sprite: THREE.Sprite; dispose: () => void } {
  const canvas = document.createElement('canvas');
  canvas.width = 144;
  canvas.height = 144;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 144, 144);
  ctx.beginPath();
  ctx.arc(72, 72, 54, 0, Math.PI * 2);
  ctx.fillStyle = bgHex;
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  // Crisp white vector arrow accent line above symbol
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(46, 36);
  ctx.lineTo(96, 36);
  ctx.lineTo(86, 28);
  ctx.moveTo(96, 36);
  ctx.lineTo(86, 44);
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 48px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(symbol, 72, 86);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    depthTest: false,
    transparent: true,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.38, 0.38, 1);
  sprite.renderOrder = 30;

  return {
    sprite,
    dispose: () => {
      tex.dispose();
      mat.dispose();
    },
  };
}

/**
 * Builds a thick, museum-grade 3D vector arrow (Cylinder shaft + Cone head + floating symbol badge).
 */
function createSolidVectorArrow(
  symbol: string,
  colorHex: number,
  accentCss: string,
  radius = 0.026,
): VectorArrow3D {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 0.12,
    roughness: 0.32,
    metalness: 0.12,
  });

  // Unit-length shaft along +Y starting at y=0
  const shaftGeo = new THREE.CylinderGeometry(radius, radius, 1, 14);
  shaftGeo.translate(0, 0.5, 0);
  const shaft = new THREE.Mesh(shaftGeo, mat);
  shaft.renderOrder = 22;

  const headGeo = new THREE.ConeGeometry(radius * 2.5, 0.16, 16);
  headGeo.translate(0, 0.08, 0);
  const head = new THREE.Mesh(headGeo, mat);
  head.renderOrder = 22;

  const badge = createBadgeSprite(symbol, accentCss);
  group.add(shaft, head, badge.sprite);

  const up = new THREE.Vector3(0, 1, 0);
  const tmpDir = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();

  const setVector = (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    length: number,
    badgeOffset?: THREE.Vector3,
  ) => {
    const safeLen = Math.max(0.001, length);
    group.position.copy(origin);
    tmpDir.copy(dir);
    if (tmpDir.lengthSq() < 1e-8) {
      group.visible = false;
      return;
    }
    tmpDir.normalize();
    tmpQuat.setFromUnitVectors(up, tmpDir);

    const headLen = Math.min(0.19, Math.max(0.1, safeLen * 0.28));
    const shaftLen = Math.max(0.01, safeLen - headLen);

    shaft.quaternion.copy(tmpQuat);
    shaft.scale.set(1, shaftLen, 1);

    head.quaternion.copy(tmpQuat);
    head.position.copy(tmpDir).multiplyScalar(shaftLen);
    head.scale.setScalar(headLen / 0.16);

    // Position badge cleanly past the arrowhead
    badge.sprite.position.copy(tmpDir).multiplyScalar(safeLen + 0.24);
    if (badgeOffset) {
      badge.sprite.position.add(badgeOffset);
    }
  };

  const setVisible = (v: boolean) => {
    group.visible = v;
  };

  return {
    group,
    shaft,
    head,
    label: badge.sprite,
    setVector,
    setVisible,
    dispose: () => {
      shaftGeo.dispose();
      headGeo.dispose();
      mat.dispose();
      badge.dispose();
    },
  };
}

/**
 * Creates a crisp 3D benchtop digital instrument readout display with Arabic header support and enlarged telemetry.
 */
function createLabMonitor(width: number, height: number, accentHex: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 240;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  let lastSig = '';

  const draw = (
    header: string,
    mainText: string,
    subText: string,
    footer: string,
    barRatio: number,
  ) => {
    const barQ = Math.round(Math.max(0, Math.min(1, barRatio)) * 500);
    const sig = `${header}|${mainText}|${subText}|${footer}|${barQ}`;
    if (sig === lastSig) return;
    lastSig = sig;
    ctx.fillStyle = '#07111e';
    ctx.fillRect(0, 0, 384, 240);

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.15)';
    ctx.lineWidth = 1;
    for (let x = 32; x < 384; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 240);
      ctx.stroke();
    }
    for (let y = 32; y < 240; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(384, y);
      ctx.stroke();
    }

    // Header bar (supports Arabic RTL labels cleanly)
    ctx.fillStyle = 'rgba(14, 165, 233, 0.16)';
    ctx.fillRect(14, 12, 356, 36);
    ctx.fillStyle = '#bae6fd';
    ctx.font = '700 21px "Cairo", "Segoe UI", Tahoma, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(header, 192, 31);

    // Enlarged primary velocity / measurement readout (centered to prevent right-edge clipping)
    ctx.fillStyle = accentHex;
    ctx.font = '700 40px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(mainText, 192, 106);

    // Enlarged secondary acceleration readout
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 24px "IBM Plex Mono", monospace';
    ctx.fillText(subText, 192, 148);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 17px "IBM Plex Mono", monospace';
    ctx.fillText(footer, 192, 186);

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(20, 206, 344, 14);
    ctx.fillStyle = accentHex;
    ctx.fillRect(20, 206, 344 * Math.max(0, Math.min(1, barRatio)), 14);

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
 * Creates a calibrated linear bench ruler texture (meters/cm scale).
 */
function createBenchScaleTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#2b333d';
  ctx.fillRect(0, 0, 1024, 128);
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.32)';
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, 1020, 124);

  for (let i = 0; i <= 40; i++) {
    const x = 32 + (i / 40) * 960;
    const major = i % 5 === 0;
    ctx.strokeStyle = major ? '#e2e8f0' : 'rgba(203, 213, 225, 0.45)';
    ctx.lineWidth = major ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, major ? 44 : 22);
    ctx.stroke();

    if (major) {
      ctx.fillStyle = '#f1f5f9';
      ctx.font = '600 20px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${(i / 40 * 100).toFixed(0)}%`, x, 78);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

/**
 * Creates a crisp vertical meter ruler texture (0.0 m at top release down to 3.0 m at pad).
 */
function createVerticalMeterRulerTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 192, 1024);

  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 188, 1020);

  // Oz axis arrow along left edge
  ctx.strokeStyle = '#0284c7';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(26, 40);
  ctx.lineTo(26, 985);
  ctx.lineTo(18, 968);
  ctx.moveTo(26, 985);
  ctx.lineTo(34, 968);
  ctx.stroke();

  ctx.fillStyle = '#0369a1';
  ctx.font = '700 22px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('Oz', 26, 26);

  const topPx = 56;
  const botPx = 972;
  const spanPx = botPx - topPx;

  // 30 subdivisions = 3.0 m (each 0.1 m)
  for (let i = 0; i <= 30; i++) {
    const y = topPx + (i / 30) * spanPx;
    const isMajor = i % 5 === 0;
    ctx.strokeStyle = isMajor ? '#0f172a' : '#64748b';
    ctx.lineWidth = isMajor ? 3.5 : 1.5;
    ctx.beginPath();
    ctx.moveTo(188, y);
    ctx.lineTo(isMajor ? 128 : 154, y);
    ctx.stroke();

    if (isMajor) {
      const meters = (i * 0.1).toFixed(1);
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 24px "IBM Plex Mono", monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${meters}m`, 120, y);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

/**
 * Creates all 3 interactive 3D Mechanics Apparatuses for 3AS Unit 2:
 *  - subSimIndex 0: Vertical Fall of a Solid Body in Air (graduated meter stand + motion sensor + EM clamp + 3 bodies + stroboscopy + P, Π, f)
 *  - subSimIndex 1: Projectile Motion (lab cannon + luminous 3D parabola + live vx, vy, v vectors + apex/range beacons)
 *  - subSimIndex 2: Inclined & Horizontal Plane (adjustable track + moving 4-wheel cart + live P, Rn, f vectors)
 */
export function createUnit2Apparatus(
  mats: LabMaterialLibrary,
  maxAnisotropy: number,
  onLoaded?: () => void,
): ApparatusHandle {
  const root = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  // =========================================================================
  // SUB-SCENE 0: VERTICAL FALL OF A SOLID BODY IN AIR
  // =========================================================================
  const fallScene = new THREE.Group();
  root.add(fallScene);

  // Heavy beveled indigo-blue stand base plate + 4 rubber leveling feet + cushioned landing target mat
  const standBase = new THREE.Mesh(
    createRoundedBoxGeo(0.96, 0.1, 0.94, 0.1, 0.02),
    mats.standBlue,
  );
  standBase.position.set(-0.78, 0.02, -0.06);
  standBase.castShadow = true;
  standBase.receiveShadow = true;
  fallScene.add(standBase);
  const standFootGeo = new THREE.CylinderGeometry(0.06, 0.07, 0.025, 12);
  for (const [fx, fz] of [
    [-0.36, -0.36],
    [0.36, -0.36],
    [-0.36, 0.36],
    [0.36, 0.36],
  ]) {
    const f = new THREE.Mesh(standFootGeo, mats.matteBlack);
    f.position.set(-0.78 + fx, 0.012, -0.06 + fz);
    fallScene.add(f);
  }
  fallScene.add(makeContactShadow(mats.contactShadowTexture, 0.92, -0.78, -0.06));

  const landingMat = new THREE.Mesh(
    new THREE.CylinderGeometry(0.56, 0.62, 0.06, 32),
    mats.matteBlack,
  );
  landingMat.position.set(0, 0.03, 0);
  landingMat.receiveShadow = true;
  fallScene.add(landingMat);

  const landingRing = new THREE.Mesh(
    new THREE.RingGeometry(0.38, 0.44, 32),
    mats.anodizedBlue,
  );
  landingRing.rotation.x = -Math.PI / 2;
  landingRing.position.set(0, 0.062, 0);
  fallScene.add(landingRing);
  fallScene.add(makeContactShadow(mats.contactShadowTexture, 0.85, 0, 0));

  // Tall vertical brushed-steel support column + calibrated meter ruler (0.0 m -> 3.0 m)
  const columnH = 3.78;
  const standColumn = new THREE.Mesh(
    new THREE.CylinderGeometry(0.052, 0.06, columnH, 20),
    mats.brushedSteel,
  );
  standColumn.position.set(-0.78, 0.12 + columnH / 2, -0.06);
  standColumn.castShadow = true;
  fallScene.add(standColumn);

  const rulerTex = createVerticalMeterRulerTexture(maxAnisotropy);
  track(rulerTex);
  const rulerFaceMat = new THREE.MeshStandardMaterial({
    map: rulerTex,
    roughness: 0.45,
    metalness: 0.05,
  });
  track(rulerFaceMat);
  const rulerBoard = new THREE.Mesh(
    new THREE.BoxGeometry(0.34, 3.34, 0.045),
    [
      mats.brushedSteel,
      mats.brushedSteel,
      mats.brushedSteel,
      mats.brushedSteel,
      rulerFaceMat,
      mats.darkSteel,
    ],
  );
  rulerBoard.position.set(-0.56, 1.88, -0.04);
  rulerBoard.castShadow = true;
  fallScene.add(rulerBoard);

  // Explicit 3D vertical Oz downward axis shaft + 3D cone arrowhead at 3.0 m mark
  const ozAxisMat = new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    emissive: 0x0369a1,
    emissiveIntensity: 0.16,
    roughness: 0.35,
  });
  track(ozAxisMat);
  const ozShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.015, 3.02, 10),
    ozAxisMat,
  );
  ozShaft.position.set(-0.695, 1.94, -0.008);
  const ozConeHead = new THREE.Mesh(
    new THREE.ConeGeometry(0.058, 0.16, 16),
    ozAxisMat,
  );
  ozConeHead.rotation.x = Math.PI; // Downward pointing Oz arrow at 3.0 m bottom
  ozConeHead.position.set(-0.695, 0.37, -0.008);
  fallScene.add(ozShaft, ozConeHead);

  // Horizontal top cantilever boom at y = 3.74
  const topBoom = new THREE.Mesh(
    new THREE.BoxGeometry(1.32, 0.09, 0.14),
    mats.darkSteel,
  );
  topBoom.position.set(-0.22, 3.76, -0.02);
  topBoom.castShadow = true;
  fallScene.add(topBoom);

  const boomCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.095, 0.095, 0.16, 18),
    mats.standBlue,
  );
  boomCollar.position.set(-0.78, 3.76, -0.02);
  boomCollar.castShadow = true;
  fallScene.add(boomCollar);

  const boomScrew = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.028, 0.12, 12),
    mats.brass,
  );
  boomScrew.rotation.z = Math.PI / 2;
  boomScrew.position.set(-0.9, 3.76, -0.02);
  fallScene.add(boomScrew);

  // Dual-Transducer Ultrasonic Motion Sensor (لاقط الحركة العلوي) mounted on boom facing downward
  const sensorGroup = new THREE.Group();
  sensorGroup.position.set(0.32, 3.66, 0.0);
  const sensorHousing = new THREE.Mesh(
    createRoundedBoxGeo(0.32, 0.14, 0.22, 0.04, 0.015),
    mats.standBlue,
  );
  sensorHousing.position.y = -0.07;
  sensorHousing.castShadow = true;
  sensorGroup.add(sensorHousing);

  for (const gx of [-0.075, 0.075]) {
    const transRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.052, 0.036, 18),
      mats.brushedSteel,
    );
    transRing.position.set(gx, -0.082, 0);
    const transCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.036, 0.042, 16),
      mats.matteBlack,
    );
    transCore.position.set(gx, -0.085, 0);
    sensorGroup.add(transRing, transCore);
  }

  const sensorLedMat = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    emissive: 0x059669,
    emissiveIntensity: 0.65,
    roughness: 0.25,
  });
  track(sensorLedMat);
  const sensorLed = new THREE.Mesh(
    new THREE.SphereGeometry(0.022, 12, 12),
    sensorLedMat,
  );
  sensorLed.position.set(0.09, 0.0, 0.112);
  sensorGroup.add(sensorLed);
  fallScene.add(sensorGroup);

  // Electromagnetic Release Clamp (ملقط كهرومغناطيسي) at (0, 3.60, 0)
  const clampGroup = new THREE.Group();
  clampGroup.position.set(0, 3.6, 0);
  const solenoidCoil = new THREE.Mesh(
    new THREE.CylinderGeometry(0.098, 0.098, 0.16, 20),
    mats.copper,
  );
  solenoidCoil.castShadow = true;
  const solenoidCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.12, 0.045, 20),
    mats.darkSteel,
  );
  solenoidCap.position.y = 0.08;
  clampGroup.add(solenoidCoil, solenoidCap);

  const jawGeo = createRoundedBoxGeo(0.034, 0.18, 0.068, 0.008, 0.005);
  const leftJawPivot = new THREE.Group();
  leftJawPivot.position.set(-0.065, -0.07, 0);
  const leftJaw = new THREE.Mesh(jawGeo, mats.brushedSteel);
  leftJaw.position.set(0.02, -0.17, 0);
  leftJaw.castShadow = true;
  leftJawPivot.add(leftJaw);

  const rightJawPivot = new THREE.Group();
  rightJawPivot.position.set(0.065, -0.07, 0);
  const rightJaw = new THREE.Mesh(jawGeo, mats.brushedSteel);
  rightJaw.position.set(-0.02, -0.17, 0);
  rightJaw.castShadow = true;
  rightJawPivot.add(rightJaw);

  clampGroup.add(leftJawPivot, rightJawPivot);
  fallScene.add(clampGroup);

  // 10 Stroboscopy Ghost Snapshots (التصوير المتعاقب) + ruler alignment tick lines
  const strobeGhosts: {
    root: THREE.Group;
    balloon: THREE.Mesh;
    cone: THREE.Mesh;
    steel: THREE.Mesh;
    tickLine: THREE.Line;
    mat: THREE.MeshStandardMaterial;
  }[] = [];

  const ghostBalloonGeo = new THREE.SphereGeometry(0.19, 18, 16);
  const ghostConeGeo = new THREE.ConeGeometry(0.21, 0.34, 20, 1, true);
  const ghostSteelGeo = new THREE.SphereGeometry(0.125, 18, 16);

  const strobeLineMat = new THREE.LineDashedMaterial({
    color: 0x0284c7,
    dashSize: 0.05,
    gapSize: 0.04,
    transparent: true,
    opacity: 0.5,
  });
  track(strobeLineMat);

  for (let i = 0; i < 10; i++) {
    const gRoot = new THREE.Group();
    gRoot.visible = false;
    const gMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.16 + (i / 10) * 0.18,
      roughness: 0.45,
      metalness: 0.05,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    track(gMat);

    const gBalloon = new THREE.Mesh(ghostBalloonGeo, gMat);
    const gCone = new THREE.Mesh(ghostConeGeo, gMat);
    gCone.rotation.x = Math.PI; // pointed apex downward
    const gSteel = new THREE.Mesh(ghostSteelGeo, gMat);
    gRoot.add(gBalloon, gCone, gSteel);
    fallScene.add(gRoot);

    const tickGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.38, 0, 0),
      new THREE.Vector3(-0.05, 0, 0),
    ]);
    track(tickGeo);
    const tickLine = new THREE.Line(tickGeo, strobeLineMat);
    tickLine.computeLineDistances();
    tickLine.visible = false;
    fallScene.add(tickLine);

    strobeGhosts.push({
      root: gRoot,
      balloon: gBalloon,
      cone: gCone,
      steel: gSteel,
      tickLine,
      mat: gMat,
    });
  }

  // Active Falling Solid Body Group + 3 distinct composite 3D body models
  const fallBallGroup = new THREE.Group();

  // Body 0: Light Air-Filled Balloon (بالون خفيف مملوء بالهواء)
  const balloonGroup = new THREE.Group();
  const balloonMat = new THREE.MeshStandardMaterial({
    color: 0xe06d3b,
    roughness: 0.46,
    metalness: 0.02,
  });
  track(balloonMat);
  const balloonBody = new THREE.Mesh(
    new THREE.SphereGeometry(0.19, 26, 22),
    balloonMat,
  );
  balloonBody.scale.set(1, 1.08, 1);
  balloonBody.castShadow = true;
  const balloonKnot = new THREE.Mesh(
    new THREE.ConeGeometry(0.036, 0.06, 12),
    balloonMat,
  );
  balloonKnot.position.y = -0.21;
  const balloonTab = new THREE.Mesh(
    new THREE.TorusGeometry(0.03, 0.008, 8, 16),
    mats.teflonWhite,
  );
  balloonTab.position.y = 0.215;
  balloonGroup.add(balloonBody, balloonKnot, balloonTab);

  // Body 1: Paper Cone / Miniature Parachute (قمع ورقي / مظلة صغيرة)
  const coneGroup = new THREE.Group();
  const paperMat = new THREE.MeshStandardMaterial({
    color: 0xf4ead2,
    roughness: 0.85,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  track(paperMat);
  const coneMesh = new THREE.Mesh(
    new THREE.ConeGeometry(0.22, 0.36, 26, 1, true),
    paperMat,
  );
  coneMesh.rotation.x = Math.PI; // Apex downward for aerodynamic fall
  coneMesh.castShadow = true;
  const coneRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.22, 0.012, 10, 28),
    mats.anodizedBlue,
  );
  coneRim.rotation.x = Math.PI / 2;
  coneRim.position.y = 0.18;
  const coneStrut1 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.006, 0.006, 0.44, 8),
    mats.darkSteel,
  );
  coneStrut1.rotation.z = Math.PI / 2;
  coneStrut1.position.y = 0.18;
  const coneCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.032, 12, 12),
    mats.brass,
  );
  coneCap.position.y = -0.18;
  coneGroup.add(coneMesh, coneRim, coneStrut1, coneCap);

  // Body 2: Heavy Steel Sphere (كرية فولاذية ثقيلة)
  const steelGroup = new THREE.Group();
  const steelSphereMat = new THREE.MeshStandardMaterial({
    color: 0xc2c8d0,
    roughness: 0.18,
    metalness: 0.88,
  });
  track(steelSphereMat);
  const steelSphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.125, 24, 24),
    steelSphereMat,
  );
  steelSphere.castShadow = true;
  const steelGroove = new THREE.Mesh(
    new THREE.TorusGeometry(0.126, 0.009, 8, 28),
    mats.darkSteel,
  );
  steelGroove.rotation.x = Math.PI / 2;
  const steelEyelet = new THREE.Mesh(
    new THREE.TorusGeometry(0.025, 0.007, 8, 14),
    mats.brass,
  );
  steelEyelet.position.y = 0.135;
  steelGroup.add(steelSphere, steelGroove, steelEyelet);

  fallBallGroup.add(balloonGroup, coneGroup, steelGroup);

  const vecP = createSolidVectorArrow('P', 0xdc2626, '#dc2626', 0.026);
  const vecPi = createSolidVectorArrow('Π', 0x1d4ed8, '#2563eb', 0.023);
  const vecF = createSolidVectorArrow('f', 0x047857, '#059669', 0.023);
  track(vecP);
  track(vecPi);
  track(vecF);
  fallBallGroup.add(vecP.group, vecPi.group, vecF.group);
  fallBallGroup.position.set(0, 3.35, 0);
  fallScene.add(fallBallGroup);

  // Benchtop High-Detail Slanted Digital Motion Analyzer Display (elevated pedestal)
  const fallMeterGroup = new THREE.Group();
  fallMeterGroup.position.set(1.65, 0, -0.15);
  fallMeterGroup.rotation.y = -0.36;
  const fallMeterPedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.42, 0.34, 20),
    mats.brushedSteel,
  );
  fallMeterPedestal.position.y = 0.17;
  fallMeterGroup.add(fallMeterPedestal);
  const fallConsole = buildDetailedDigitalConsole(mats, track, {
    width: 1.4,
    height: 0.96,
    depth: 0.8,
    accentMaterial: mats.standBlue,
  });
  fallConsole.group.position.y = 0.34;
  const fallMonitor = track(createLabMonitor(1.12, 0.62, '#38bdf8'));
  fallMonitor.mesh.position.set(0, 0, 0.005);
  fallConsole.screenMount.add(fallMonitor.mesh);
  fallMeterGroup.add(fallConsole.group);
  fallScene.add(fallMeterGroup);

  // Coaxial signal cable from top ultrasonic sensor down to motion analyzer console
  const fallSocketWorld = fallConsole.leftSocketLocal
    .clone()
    .add(new THREE.Vector3(0, 0.34, 0))
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), -0.36)
    .add(fallMeterGroup.position);
  const sensorCableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.45, 3.66, 0.0),
    new THREE.Vector3(0.95, 3.25, -0.1),
    new THREE.Vector3(1.12, 1.85, -0.15),
    fallSocketWorld,
  ]);
  const sensorCable = new THREE.Mesh(
    new THREE.TubeGeometry(sensorCableCurve, 36, 0.02, 8, false),
    mats.matteBlack,
  );
  fallScene.add(sensorCable);

  // =========================================================================
  // SUB-SCENE 1: PROJECTILE MOTION IN GRAVITY FIELD
  // =========================================================================
  const projScene = new THREE.Group();
  projScene.visible = false;
  root.add(projScene);

  // Calibrated bench range mat
  const scaleTex = createBenchScaleTexture(maxAnisotropy);
  track(scaleTex);
  const rangeMat = new THREE.MeshStandardMaterial({
    map: scaleTex,
    roughness: 0.6,
    metalness: 0.15,
  });
  track(rangeMat);
  const rangePad = new THREE.Mesh(
    new THREE.BoxGeometry(5.3, 0.08, 1.35),
    [
      mats.darkSteel,
      mats.darkSteel,
      rangeMat,
      mats.darkSteel,
      mats.darkSteel,
      mats.darkSteel,
    ],
  );
  rangePad.position.set(0.15, 0.04, 0);
  rangePad.receiveShadow = true;
  projScene.add(rangePad);
  projScene.add(makeContactShadow(mats.contactShadowTexture, 2.8, 0.15, 0));

  // Adjustable Laboratory Cannon Assembly (at x = -2.25)
  const cannonX = -2.25;
  const cannonBasePlate = new THREE.Mesh(
    new THREE.BoxGeometry(0.66, 0.12, 0.7),
    mats.darkSteel,
  );
  cannonBasePlate.position.set(cannonX, 0.14, 0);
  cannonBasePlate.castShadow = true;
  projScene.add(cannonBasePlate);

  // Telescoping elevation column (scales vertically with h0)
  const cannonColumn = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.11, 1.0, 20),
    mats.brushedSteel,
  );
  cannonColumn.position.set(cannonX, 0.65, 0);
  cannonColumn.castShadow = true;
  projScene.add(cannonColumn);

  // Cannon mount pivot head + brass angle protractor arc
  const cannonMount = new THREE.Group();
  cannonMount.position.set(cannonX, 0.9, 0);
  projScene.add(cannonMount);

  const protractorArc = new THREE.Mesh(
    new THREE.TorusGeometry(0.38, 0.022, 10, 28, Math.PI / 2),
    mats.brass,
  );
  protractorArc.position.z = 0.16;
  cannonMount.add(protractorArc);

  const cannonBarrelPivot = new THREE.Group();
  cannonMount.add(cannonBarrelPivot);

  const barrelTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.11, 0.72, 20),
    mats.anodizedBlue,
  );
  barrelTube.rotation.z = -Math.PI / 2;
  barrelTube.position.x = 0.28;
  barrelTube.castShadow = true;
  cannonBarrelPivot.add(barrelTube);

  const muzzleRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.09, 0.022, 10, 20),
    mats.brass,
  );
  muzzleRing.rotation.y = Math.PI / 2;
  muzzleRing.position.x = 0.64;
  cannonBarrelPivot.add(muzzleRing);

  const breechCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.115, 16, 16),
    mats.darkSteel,
  );
  breechCap.position.x = -0.06;
  cannonBarrelPivot.add(breechCap);

  // Clean 3D Parabolic Trajectory Tube (rebuilt only when launch parameters change)
  const fullPathMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    emissive: 0x1e40af,
    emissiveIntensity: 0.15,
    transparent: true,
    opacity: 0.46,
    roughness: 0.35,
  });
  track(fullPathMat);
  let fullPathMesh: THREE.Mesh | null = null;
  let lastPathSignature = '';

  // Active traced trail spheres (36 pooled nodes along trajectory up to tCur)
  const trailMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    emissive: 0xb45309,
    emissiveIntensity: 0.22,
    roughness: 0.25,
  });
  track(trailMat);
  const trailNodes: THREE.Mesh[] = [];
  const trailNodeGeo = new THREE.SphereGeometry(0.036, 10, 10);
  for (let i = 0; i < 36; i++) {
    const n = new THREE.Mesh(trailNodeGeo, trailMat);
    n.visible = false;
    projScene.add(n);
    trailNodes.push(n);
  }

  // Apex Beacon S(x_S, y_S) + vertical drop line
  const apexMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    emissive: 0xb45309,
    emissiveIntensity: 0.25,
    roughness: 0.28,
  });
  track(apexMat);
  const apexBeacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.095, 0), apexMat);
  projScene.add(apexBeacon);

  const apexDropLineGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 1, 0),
  ]);
  const apexDropLineMat = new THREE.LineDashedMaterial({
    color: 0xd97706,
    dashSize: 0.08,
    gapSize: 0.06,
  });
  track(apexDropLineGeo);
  track(apexDropLineMat);
  const apexDropLine = new THREE.Line(apexDropLineGeo, apexDropLineMat);
  projScene.add(apexDropLine);

  const apexSprite = createBadgeSprite('S', '#d97706');
  track(apexSprite);
  projScene.add(apexSprite.sprite);

  // Horizontal Range Target Ring x_P on bench
  const rangeRingMat = new THREE.MeshStandardMaterial({
    color: 0x059669,
    emissive: 0x047857,
    emissiveIntensity: 0.22,
    roughness: 0.3,
  });
  track(rangeRingMat);
  const rangeTargetRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.16, 0.025, 10, 28),
    rangeRingMat,
  );
  rangeTargetRing.rotation.x = Math.PI / 2;
  rangeTargetRing.position.set(1.8, 0.1, 0);
  projScene.add(rangeTargetRing);

  const rangeSprite = createBadgeSprite('xP', '#059669');
  track(rangeSprite);
  projScene.add(rangeSprite.sprite);

  // Active Projectile Sphere + 3 live 3D velocity vectors (v, vx, vy) + dashed rectangle projection
  const projBallGroup = new THREE.Group();
  const projBall = new THREE.Mesh(
    new THREE.SphereGeometry(0.105, 22, 22),
    mats.brass,
  );
  projBall.castShadow = true;
  projBallGroup.add(projBall);

  const vecV = createSolidVectorArrow('v', 0x1d4ed8, '#2563eb', 0.026);
  const vecVx = createSolidVectorArrow('vx', 0xb45309, '#d97706', 0.021);
  const vecVy = createSolidVectorArrow('vy', 0x047857, '#059669', 0.021);
  track(vecV);
  track(vecVx);
  track(vecVy);
  projBallGroup.add(vecV.group, vecVx.group, vecVy.group);

  // Dashed vector decomposition lines connecting vx & vy tips to v tip
  const decompLineGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
  ]);
  const decompLineMat = new THREE.LineDashedMaterial({
    color: 0x94a3b8,
    dashSize: 0.06,
    gapSize: 0.04,
  });
  track(decompLineGeo);
  track(decompLineMat);
  const decompLines = new THREE.Line(decompLineGeo, decompLineMat);
  projBallGroup.add(decompLines);
  projScene.add(projBallGroup);

  // Digital Ballistics Telemetry Display (back-right)
  const projConsole = buildDetailedDigitalConsole(mats, track, {
    width: 1.36,
    height: 0.92,
    depth: 0.76,
    accentMaterial: mats.valveOrange,
  });
  projConsole.group.position.set(2.05, 0, -1.25);
  projConsole.group.rotation.y = -0.35;
  const projMonitor = track(createLabMonitor(1.08, 0.6, '#f59e0b'));
  projMonitor.mesh.position.set(0, 0, 0.005);
  projConsole.screenMount.add(projMonitor.mesh);
  projScene.add(projConsole.group);

  // =========================================================================
  // SUB-SCENE 2: INCLINED & HORIZONTAL PLANE LAB TRACK + CART + 3D FORCES
  // =========================================================================
  const incScene = new THREE.Group();
  incScene.visible = false;
  root.add(incScene);

  const hingeX = -0.15;
  const hingeY = 0.18;
  const inclineTrackLen = 2.6;
  const horizTrackLen = 2.55;

  // Horizontal Track Section (from hingeX to hingeX + horizTrackLen)
  const horizTrack = new THREE.Mesh(
    new THREE.BoxGeometry(horizTrackLen, 0.1, 0.74),
    mats.brushedSteel,
  );
  horizTrack.position.set(hingeX + horizTrackLen / 2, hingeY - 0.05, 0);
  horizTrack.castShadow = true;
  horizTrack.receiveShadow = true;
  incScene.add(horizTrack);

  // Anodized blue guide rails along horizontal track
  for (const rz of [-0.34, 0.34]) {
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(horizTrackLen, 0.045, 0.04),
      mats.anodizedBlue,
    );
    rail.position.set(hingeX + horizTrackLen / 2, hingeY + 0.02, rz);
    incScene.add(rail);
  }

  // Horizontal track end-stop bumper
  const endBumper = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.38, 0.74),
    mats.darkSteel,
  );
  endBumper.position.set(hingeX + horizTrackLen - 0.05, hingeY + 0.19, 0);
  incScene.add(endBumper);

  // Support feet under horizontal section
  for (const fx of [hingeX + 0.1, hingeX + horizTrackLen - 0.25]) {
    const foot = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, hingeY - 0.09, 0.78),
      mats.darkSteel,
    );
    foot.position.set(fx, (hingeY - 0.09) / 2, 0);
    incScene.add(foot);
  }
  incScene.add(makeContactShadow(mats.contactShadowTexture, 2.8, 0.0, 0));

  // Hinged Inclined Track Assembly (pivots around hingeX, hingeY, extending to -X)
  const inclinePivot = new THREE.Group();
  inclinePivot.position.set(hingeX, hingeY, 0);
  incScene.add(inclinePivot);

  const inclineDeck = new THREE.Mesh(
    new THREE.BoxGeometry(inclineTrackLen, 0.1, 0.74),
    mats.brushedSteel,
  );
  inclineDeck.position.set(-inclineTrackLen / 2, -0.05, 0);
  inclineDeck.castShadow = true;
  inclineDeck.receiveShadow = true;
  inclinePivot.add(inclineDeck);

  for (const rz of [-0.34, 0.34]) {
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(inclineTrackLen, 0.045, 0.04),
      mats.anodizedBlue,
    );
    rail.position.set(-inclineTrackLen / 2, 0.02, rz);
    inclinePivot.add(rail);
  }

  // Top release stopper on incline
  const startStop = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, 0.34, 0.74),
    mats.darkSteel,
  );
  startStop.position.set(-inclineTrackLen + 0.045, 0.17, 0);
  inclinePivot.add(startStop);

  // Photogate arches (Start A on incline, Transition B at hinge)
  const gateA = new THREE.Mesh(
    new THREE.TorusGeometry(0.42, 0.028, 10, 24, Math.PI),
    mats.anodizedBlue,
  );
  gateA.rotation.y = Math.PI / 2;
  gateA.position.set(-inclineTrackLen + 0.42, 0.04, 0);
  inclinePivot.add(gateA);

  const gateB = new THREE.Mesh(
    new THREE.TorusGeometry(0.44, 0.03, 10, 24, Math.PI),
    mats.brass,
  );
  gateB.rotation.y = Math.PI / 2;
  gateB.position.set(hingeX, hingeY + 0.02, 0);
  incScene.add(gateB);

  // Brass Protractor Arc at hinge B showing inclination angle alpha
  const incProtractor = new THREE.Mesh(
    new THREE.TorusGeometry(0.55, 0.022, 10, 28, Math.PI / 2),
    mats.brass,
  );
  incProtractor.rotation.z = Math.PI / 2;
  incProtractor.position.set(hingeX, hingeY, 0.41);
  incScene.add(incProtractor);

  // Telescoping support jack under upper end of incline
  const jackPost = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.08, 1.0, 16),
    mats.darkSteel,
  );
  jackPost.castShadow = true;
  incScene.add(jackPost);

  const jackFoot = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.08, 0.8),
    mats.matteBlack,
  );
  jackFoot.position.y = 0.04;
  incScene.add(jackFoot);

  // Detailed 4-Wheel Laboratory Cart
  const cartGroup = new THREE.Group();
  const cartBodyGroup = new THREE.Group();
  cartGroup.add(cartBodyGroup);

  const cartChassis = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 0.16, 0.42),
    mats.anodizedBlue,
  );
  cartChassis.position.y = 0.16;
  cartChassis.castShadow = true;
  cartBodyGroup.add(cartChassis);

  const cartMassBlock = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.14, 0.28),
    mats.brass,
  );
  cartMassBlock.position.y = 0.31;
  cartMassBlock.castShadow = true;
  cartBodyGroup.add(cartMassBlock);

  const wheelGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.055, 18);
  const wheelHubGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.062, 10);
  const cartWheels: THREE.Group[] = [];
  for (const wx of [-0.18, 0.18]) {
    for (const wz of [-0.22, 0.22]) {
      const wg = new THREE.Group();
      wg.position.set(wx, 0.08, wz);
      const tire = new THREE.Mesh(wheelGeo, mats.matteBlack);
      tire.rotation.x = Math.PI / 2;
      const hub = new THREE.Mesh(wheelHubGeo, mats.brushedSteel);
      hub.rotation.x = Math.PI / 2;
      wg.add(tire, hub);
      cartBodyGroup.add(wg);
      cartWheels.push(wg);
    }
  }
  incScene.add(cartGroup);

  // 3 Real-Time 3D Force Vectors in World Space anchored to Cart Center of Mass
  const incVecP = createSolidVectorArrow('P', 0xdc2626, '#dc2626', 0.027);
  const incVecRn = createSolidVectorArrow('Rn', 0x1d4ed8, '#2563eb', 0.025);
  const incVecF = createSolidVectorArrow('f', 0x047857, '#059669', 0.024);
  track(incVecP);
  track(incVecRn);
  track(incVecF);
  incScene.add(incVecP.group, incVecRn.group, incVecF.group);

  // Digital Motion Analyzer Display (back-right)
  // Vacuum vs Air Dual Newton Tube Group (loaded from mechanics_lab.glb beside main drop column)
  const newtonDualGroup = new THREE.Group();
  newtonDualGroup.position.set(-2.15, 0, -0.32);
  newtonDualGroup.scale.setScalar(1.05);
  fallScene.add(newtonDualGroup);

  let mechGlbRoot: THREE.Group | null = null;
  let isDisposedMech = false;
  let vacHeavyNode: THREE.Object3D | null = null;
  let vacLightNode: THREE.Object3D | null = null;
  let airHeavyNode: THREE.Object3D | null = null;
  let airLightNode: THREE.Object3D | null = null;

  let gate1LedMat: THREE.MeshStandardMaterial | null = null;
  let gate2LedMat: THREE.MeshStandardMaterial | null = null;
  let airGliderGroup: THREE.Group | null = null;

  const incConsole = buildDetailedDigitalConsole(mats, track, {
    width: 1.36,
    height: 0.92,
    depth: 0.76,
    accentMaterial: mats.stirrerTeal,
  });
  incConsole.group.position.set(1.85, 0, -1.2);
  incConsole.group.rotation.y = -0.35;
  const incMonitor = track(createLabMonitor(1.08, 0.6, '#10b981'));
  incMonitor.mesh.position.set(0, 0, 0.005);
  incConsole.screenMount.add(incMonitor.mesh);
  incScene.add(incConsole.group);

  const mechLoader = createConfiguredGltfLoader();
  mechLoader.load(
    mechanicsLabUrl,
    (gltf) => {
      if (isDisposedMech) {
        disposeGlbScene(gltf.scene);
        return;
      }
      mechGlbRoot = gltf.scene;
      const newtonParts: THREE.Object3D[] = [];
      const airTrackParts: THREE.Object3D[] = [];
      const gliderParts: THREE.Object3D[] = [];

      mechGlbRoot.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const mat = obj.material as THREE.Material;
          if (mat && mat.name === 'Borosilicate_Glass') {
            tuneGlbGlassAndLiquidMaterial(mat, mats.isSoftwareGl, 'glass');
            obj.renderOrder = 10;
          }
        }
        const n = obj.name;
        if (!n) return;
        if (n.startsWith('Newton_')) {
          newtonParts.push(obj);
        } else if (n.startsWith('AirTrack_') || n.startsWith('Photogate')) {
          airTrackParts.push(obj);
        } else if (n.startsWith('Glider_')) {
          gliderParts.push(obj);
        }
      });

      for (const np of newtonParts) {
        newtonDualGroup.add(np);
        if (np.name === 'Newton_Vac_Heavy') vacHeavyNode = np;
        else if (np.name === 'Newton_Vac_Light') vacLightNode = np;
        else if (np.name === 'Newton_Air_Heavy') airHeavyNode = np;
        else if (np.name === 'Newton_Air_Light') airLightNode = np;
      }

      if (airTrackParts.length > 0) {
        const trackAttach = new THREE.Group();
        trackAttach.position.set(-inclineTrackLen, 0.02, 0);
        trackAttach.scale.set(inclineTrackLen / 3.65, 1.0, 1.15);
        for (const ap of airTrackParts) {
          trackAttach.add(ap);
          if (ap.name === 'Photogate1_Led' && ap instanceof THREE.Mesh) {
            gate1LedMat = ap.material as THREE.MeshStandardMaterial;
          } else if (ap.name === 'Photogate2_Led' && ap instanceof THREE.Mesh) {
            gate2LedMat = ap.material as THREE.MeshStandardMaterial;
          }
        }
        inclinePivot.add(trackAttach);
      }

      if (gliderParts.length > 0) {
        airGliderGroup = new THREE.Group();
        for (const gp of gliderParts) {
          airGliderGroup.add(gp);
        }
        cartBodyGroup.add(airGliderGroup);
      }

      onLoaded?.();
    },
    undefined,
    () => {
      // clean fallback if GLB fails
    },
  );

  const defaultCameraPos = new THREE.Vector3(2.1, 2.55, 5.15);
  const defaultCameraTarget = new THREE.Vector3(0.15, 1.85, 0);
  const loupePos = new THREE.Vector3(0.35, 2.2, 1.85);
  const loupeTarget = new THREE.Vector3(0, 2.1, 0);

  const originZero = new THREE.Vector3(0, 0, 0);
  const vecDown = new THREE.Vector3(0, -1, 0);
  const vecUp = new THREE.Vector3(0, 1, 0);
  const vecRight = new THREE.Vector3(1, 0, 0);
  const tmpVecA = new THREE.Vector3();
  const tmpVecB = new THREE.Vector3();
  const tmpOrigin = new THREE.Vector3();
  const tmpNormalDir = new THREE.Vector3();
  const tmpComPos = new THREE.Vector3();
  const tmpFricDir = new THREE.Vector3();

  const update = (vs: Record<string, number>) => {
    const subIdx = Math.round(vs.subSimIndex ?? 0);
    fallScene.visible = subIdx === 0;
    projScene.visible = subIdx === 1;
    incScene.visible = subIdx === 2;

    if (subIdx === 0) {
      // --- SUB-SIM 0: VERTICAL FALL OF SOLID BODY IN AIR ---
      defaultCameraPos.set(2.05, 2.45, 6.25);
      defaultCameraTarget.set(0.15, 1.88, 0);

      const bodyType = Math.max(0, Math.min(2, Math.round(vs.bodyType ?? 0)));
      const isFreeFall = (vs.isFreeFall ?? 0) > 0.5;
      const archimedesOn = (vs.archimedesOn ?? 1) > 0.5;
      const isReleased = (vs.isReleased ?? 0) > 0.5;
      const fallProg = Math.max(0, Math.min(1, vs.fallProgress ?? 0));
      const volumeNorm = Math.max(0, Math.min(1, vs.volumeNorm ?? 0.6));

      // Electromagnetic jaws open cleanly upon release (t > 0)
      const jawOpenRad = isReleased ? 0.44 : 0.0;
      leftJawPivot.rotation.z = -jawOpenRad;
      rightJawPivot.rotation.z = jawOpenRad;
      sensorLedMat.color.setHex(isReleased ? 0x10b981 : 0xf59e0b);
      sensorLedMat.emissive.setHex(isReleased ? 0x059669 : 0xd97706);

      // Show only the selected solid body
      balloonGroup.visible = bodyType === 0;
      coneGroup.visible = bodyType === 1;
      steelGroup.visible = bodyType === 2;

      const bodyScale =
        bodyType === 0
          ? 0.85 + volumeNorm * 0.35
          : bodyType === 1
            ? 0.92 + volumeNorm * 0.25
            : 0.95 + Math.min(1, vs.massNorm ?? 0.5) * 0.22;
      balloonGroup.scale.setScalar(bodyScale);
      coneGroup.scale.setScalar(bodyScale);
      steelGroup.scale.setScalar(bodyScale);

      const yTop = 3.35;
      const ySpan = 2.95;
      const yBall = yTop - fallProg * ySpan;
      fallBallGroup.position.set(0, yBall, 0);
      loupeTarget.set(0, yBall, 0);
      loupePos.set(0.35, yBall + 0.1, 1.85);

      // Update Vacuum vs Air Dual Newton Tube comparison bodies
      const vacY = 2.90 - Math.min(1, fallProg * 1.12) * 2.58;
      const airHeavyY = 2.90 - Math.min(1, fallProg * 1.04) * 2.58;
      const airLightY = 2.90 - Math.min(1, fallProg * 0.48) * 2.58;
      if (vacHeavyNode) vacHeavyNode.position.y = vacY;
      if (vacLightNode) vacLightNode.position.y = vacY;
      if (airHeavyNode) airHeavyNode.position.y = airHeavyY;
      if (airLightNode) airLightNode.position.y = airLightY;

      // Update 10 stroboscopy ghostly snapshots + horizontal tick lines to ruler
      for (let i = 0; i < strobeGhosts.length; i++) {
        const sg = strobeGhosts[i];
        const sProg = vs[`strobe${i + 1}`] ?? -1;
        if (sProg >= 0 && Math.abs(sProg - fallProg) > 0.015) {
          const gy = yTop - Math.max(0, Math.min(1, sProg)) * ySpan;
          sg.root.visible = true;
          sg.root.position.set(0, gy, 0);
          sg.balloon.visible = bodyType === 0;
          sg.cone.visible = bodyType === 1;
          sg.steel.visible = bodyType === 2;
          sg.root.scale.setScalar(bodyScale * 0.94);
          sg.mat.color.setHex(
            bodyType === 0 ? 0xf97316 : bodyType === 1 ? 0x0284c7 : 0x475569,
          );
          sg.tickLine.visible = true;
          sg.tickLine.position.set(0, gy, 0);
        } else {
          sg.root.visible = false;
          sg.tickLine.visible = false;
        }
      }

      // Live 3D Force Vectors originating directly from body center G (0, 0, 0)
      const pLen = 1.05;
      const piRatio = Math.max(0, Math.min(0.9, vs.buoyancyRatio ?? 0));
      const fRatio = Math.max(0, Math.min(1.0, vs.dragRatio ?? 0));
      const bodyRadius =
        (bodyType === 0 ? 0.19 : bodyType === 1 ? 0.21 : 0.125) * bodyScale;

      vecP.setVisible(true);
      vecP.setVector(originZero, vecDown, pLen);

      const showPi = archimedesOn && !isFreeFall && piRatio > 0.004;
      vecPi.setVisible(showPi);
      if (showPi) {
        tmpOrigin.set(-0.042, 0, 0.03);
        const piLen = Math.max(bodyRadius + 0.25, pLen * piRatio);
        tmpVecA.set(-0.22, 0, 0);
        vecPi.setVector(tmpOrigin, vecUp, piLen, tmpVecA);
      }

      const showF = !isFreeFall && fRatio > 0.015;
      vecF.setVisible(showF);
      if (showF) {
        tmpOrigin.set(0.042, 0, 0.03);
        const fLen = Math.max(bodyRadius + 0.25, pLen * fRatio);
        tmpVecB.set(0.22, 0, 0);
        vecF.setVector(tmpOrigin, vecUp, fLen, tmpVecB);
      }

      const vCur = vs.vCur ?? 0;
      const vLim = Math.max(vs.vLim ?? 1, 1e-4);
      const aCur = vs.aCur ?? 0;
      const a0 = vs.a0 ?? 9.81;
      const tau = vs.tau ?? 0;
      fallMonitor.draw(
        isFreeFall ? 'لاقط الحركة والسرعة (سقوط حر)' : 'لاقط الحركة والسرعة',
        `v = ${vCur.toFixed(2)} m/s`,
        `a = ${aCur.toFixed(2)} m/s²`,
        isFreeFall
          ? `z=${(vs.zCurM ?? 0).toFixed(2)}m | a0=${a0.toFixed(2)}`
          : `vlim=${vLim.toFixed(2)} | tau=${tau.toFixed(2)}s`,
        isFreeFall ? Math.min(1, vCur / 8.0) : vCur / vLim,
      );
      return;
    }

    if (subIdx === 1) {
      // --- SUB-SIM 1: PROJECTILE MOTION ---
      defaultCameraPos.set(0.25, 2.25, 5.95);
      defaultCameraTarget.set(0.15, 1.25, 0);

      const angleDeg = vs.angleDeg ?? 45;
      const angleRad = (angleDeg * Math.PI) / 180;
      const v0 = vs.v0 ?? 12;
      const h0 = vs.h0 ?? 1.2;
      const g = vs.g ?? 9.81;
      const tCur = vs.tCur ?? 0;
      const tFlight = Math.max(vs.tFlight ?? 1, 1e-4);
      const xCur = vs.xCur ?? 0;
      const yCur = vs.yCur ?? h0;
      const vxCur = vs.vxCur ?? v0 * Math.cos(angleRad);
      const vyCur = vs.vyCur ?? v0 * Math.sin(angleRad);
      const xApex = vs.xApex ?? 0;
      const yApex = vs.yApex ?? h0;
      const xRange = vs.xRange ?? 1;

      // Map real-world meters onto laboratory bench coordinates cleanly
      const spanWorldX = 4.45;
      const maxWorldY = 2.45;
      const scaleX = spanWorldX / Math.max(xRange, 2.0);
      const scaleY = Math.min(scaleX, maxWorldY / Math.max(yApex, 1.5));
      const worldX = (xm: number) => cannonX + 0.35 + xm * scaleX;
      const worldY = (ym: number) => 0.14 + ym * scaleY;

      // Update cannon elevation stand and launch barrel angle
      const launchY = worldY(h0);
      const colH = Math.max(0.14, launchY - 0.14);
      cannonColumn.scale.y = colH;
      cannonColumn.position.y = 0.14 + colH / 2;
      cannonMount.position.set(cannonX, launchY, 0);
      cannonBarrelPivot.rotation.z = angleRad;

      // Rebuild glowing full 3D trajectory tube only when launch parameters change
      const sig = `${angleDeg.toFixed(1)}_${v0.toFixed(2)}_${h0.toFixed(2)}_${g.toFixed(2)}`;
      if (sig !== lastPathSignature) {
        lastPathSignature = sig;
        if (fullPathMesh) {
          projScene.remove(fullPathMesh);
          fullPathMesh.geometry.dispose();
          fullPathMesh = null;
        }
        const curvePts: THREE.Vector3[] = [];
        const vx0 = v0 * Math.cos(angleRad);
        const vy0 = v0 * Math.sin(angleRad);
        for (let i = 0; i <= 48; i++) {
          const ti = (i / 48) * tFlight;
          const xm = vx0 * ti;
          const ym = Math.max(0, h0 + vy0 * ti - 0.5 * g * ti * ti);
          curvePts.push(new THREE.Vector3(worldX(xm), worldY(ym), 0));
        }
        const tubeGeo = new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3(curvePts),
          60,
          0.024,
          8,
          false,
        );
        fullPathMesh = new THREE.Mesh(tubeGeo, fullPathMat);
        projScene.add(fullPathMesh);
      }

      // Update glowing traced nodes along trajectory up to tCur
      const vx0 = v0 * Math.cos(angleRad);
      const vy0 = v0 * Math.sin(angleRad);
      const progressFrac = Math.min(1, tCur / tFlight);
      for (let i = 0; i < trailNodes.length; i++) {
        const u = i / (trailNodes.length - 1);
        if (u <= progressFrac + 0.005) {
          const ti = u * tFlight;
          const xm = vx0 * ti;
          const ym = Math.max(0, h0 + vy0 * ti - 0.5 * g * ti * ti);
          trailNodes[i].visible = true;
          trailNodes[i].position.set(worldX(xm), worldY(ym), 0);
        } else {
          trailNodes[i].visible = false;
        }
      }

      // Apex S beacon & drop line
      const ax = worldX(xApex);
      const ay = worldY(yApex);
      apexBeacon.position.set(ax, ay, 0);
      apexSprite.sprite.position.set(ax, ay + 0.3, 0);
      const apexPosAttr = apexDropLineGeo.getAttribute('position') as THREE.BufferAttribute;
      apexPosAttr.setXYZ(0, ax, 0.1, 0);
      apexPosAttr.setXYZ(1, ax, ay, 0);
      apexPosAttr.needsUpdate = true;
      apexDropLine.computeLineDistances();

      // Range target ring x_P
      const rx = worldX(xRange);
      rangeTargetRing.position.set(rx, 0.1, 0);
      rangeSprite.sprite.position.set(rx, 0.36, 0.15);

      // Projectile ball + 3D velocity vector decomposition (v = vx + vy)
      const bx = worldX(xCur);
      const by = worldY(yCur);
      projBallGroup.position.set(bx, by, 0);
      loupeTarget.set(bx, by, 0);
      loupePos.set(bx + 0.25, by + 0.18, 2.05);

      const vScale = 0.85 / Math.max(v0, 4);
      const vxLen = Math.abs(vxCur) * vScale;
      const vyLen = Math.abs(vyCur) * vScale;
      const vLen = Math.hypot(vxCur, vyCur) * vScale;

      vecV.setVisible(vLen > 0.05);
      tmpVecA.set(vxCur, vyCur, 0);
      vecV.setVector(originZero, tmpVecA, Math.max(0.15, vLen));

      vecVx.setVisible(vxLen > 0.04);
      vecVx.setVector(originZero, vecRight, Math.max(0.12, vxLen));

      vecVy.setVisible(vyLen > 0.04);
      tmpVecB.set(0, vyCur >= 0 ? 1 : -1, 0);
      vecVy.setVector(originZero, tmpVecB, Math.max(0.1, vyLen));

      // Dashed vector rectangle connecting vx tip -> v tip -> vy tip
      const vxTipX = vxCur * vScale;
      const vyTipY = vyCur * vScale;
      const decompPosAttr = decompLineGeo.getAttribute('position') as THREE.BufferAttribute;
      decompPosAttr.setXYZ(0, vxTipX, 0, 0);
      decompPosAttr.setXYZ(1, vxTipX, vyTipY, 0);
      decompPosAttr.setXYZ(2, 0, vyTipY, 0);
      decompPosAttr.needsUpdate = true;
      decompLines.computeLineDistances();

      projMonitor.draw(
        'BALLISTIC TRACKER',
        `xP=${xRange.toFixed(1)}m`,
        `S(${xApex.toFixed(1)}, ${yApex.toFixed(1)})m`,
        `vx=${vxCur.toFixed(1)} vy=${vyCur.toFixed(1)} m/s`,
        progressFrac,
      );
      return;
    }

    // --- SUB-SIM 2: INCLINED & HORIZONTAL PLANE ---
    defaultCameraPos.set(0.35, 2.25, 5.75);
    defaultCameraTarget.set(0.05, 0.95, 0);

    const angleDeg = vs.angleDeg ?? 25;
    const angleRad = (angleDeg * Math.PI) / 180;
    const incProg = Math.max(0, Math.min(1, vs.inclineProgress ?? 0));
    const horProg = Math.max(0, Math.min(1, vs.horizProgress ?? 0));
    const onIncline = (vs.onIncline ?? 1) > 0.5;
    const isStopped = (vs.isStopped ?? 0) > 0.5;
    const weightN = Math.max(vs.weightN ?? 5, 0.5);
    const normalN = vs.normalCurN ?? weightN;
    const activeFricN = vs.activeFrictionN ?? 0;
    const sCur = vs.sCur ?? 0;

    // Tilt inclined deck upward toward -X by rotating around Z by -angleRad
    inclinePivot.rotation.z = -angleRad;

    // Update telescoping jack support beneath the upper end of the incline
    const highEndLocal = -inclineTrackLen + 0.25;
    const jackX = hingeX + highEndLocal * Math.cos(angleRad);
    const jackTopY = hingeY - highEndLocal * Math.sin(angleRad) - 0.08;
    const jackH = Math.max(0.1, jackTopY - 0.08);
    jackPost.scale.y = jackH;
    jackPost.position.set(jackX, 0.08 + jackH / 2, 0);
    jackFoot.position.set(jackX, 0.04, 0);

    // Position & orient cart seamlessly across incline and horizontal plane
    let cartWorldX: number;
    let cartWorldY: number;
    let cartPitch: number;

    if (onIncline) {
      // Distance measured down incline from upper start (-inclineTrackLen + 0.42) to hinge (0)
      const localS = (-inclineTrackLen + 0.42) * (1 - incProg);
      cartWorldX = hingeX + localS * Math.cos(angleRad);
      cartWorldY = hingeY - localS * Math.sin(angleRad);
      cartPitch = -angleRad;
    } else {
      cartWorldX = hingeX + horProg * (horizTrackLen - 0.55);
      cartWorldY = hingeY;
      cartPitch = 0;
    }

    cartGroup.position.set(cartWorldX, cartWorldY, 0);
    cartBodyGroup.rotation.z = cartPitch;

    // Spin 4 wheels proportionally to traveled distance sCur
    for (const wg of cartWheels) {
      wg.rotation.z = -sCur * 6.5;
    }

    // Light up Photoelectric Gate 1 & Gate 2 LEDs as glider passes through
    if (gate1LedMat) {
      const g1Active = onIncline && Math.abs(incProg - 0.30) < 0.10;
      gate1LedMat.emissiveIntensity = g1Active ? 3.5 : 0.4;
      gate1LedMat.color.setHex(g1Active ? 0x34d399 : 0x059669);
    }
    if (gate2LedMat) {
      const g2Active = onIncline && Math.abs(incProg - 0.68) < 0.10;
      gate2LedMat.emissiveIntensity = g2Active ? 3.5 : 0.4;
      gate2LedMat.color.setHex(g2Active ? 0x34d399 : 0x059669);
    }

    // Center of mass of cart in world space (0.22 along surface normal)
    if (onIncline) {
      tmpNormalDir.set(Math.sin(angleRad), Math.cos(angleRad), 0);
    } else {
      tmpNormalDir.set(0, 1, 0);
    }
    tmpComPos.set(
      cartWorldX + tmpNormalDir.x * 0.22,
      cartWorldY + tmpNormalDir.y * 0.22,
      0,
    );

    loupeTarget.copy(tmpComPos);
    loupePos.set(tmpComPos.x + 0.25, tmpComPos.y + 0.25, 1.95);

    // Scale 3D force vectors relative to Weight P (0.95 world units)
    const pVecLen = 0.95;
    const rnVecLen = Math.max(0.25, (normalN / weightN) * pVecLen);
    const fVecLen = (activeFricN / weightN) * pVecLen;

    incVecP.setVisible(true);
    incVecP.setVector(tmpComPos, vecDown, pVecLen);

    incVecRn.setVisible(true);
    incVecRn.setVector(tmpComPos, tmpNormalDir, rnVecLen);

    // Friction points opposite to velocity (up-incline in Phase 1, -X in Phase 2)
    if (onIncline) {
      tmpFricDir.set(-Math.cos(angleRad), Math.sin(angleRad), 0);
    } else {
      tmpFricDir.set(-1, 0, 0);
    }
    incVecF.setVisible(fVecLen > 0.04 && !isStopped);
    incVecF.setVector(tmpComPos, tmpFricDir, Math.max(0.14, fVecLen));

    const vCur = vs.vCur ?? 0;
    const aCur = vs.aCur ?? 0;
    incMonitor.draw(
      onIncline ? 'PHASE 1: INCLINE' : 'PHASE 2: HORIZ',
      `${vCur.toFixed(2)} m/s`,
      `a=${aCur >= 0 ? '+' : ''}${aCur.toFixed(2)} m/s2`,
      `alpha=${angleDeg.toFixed(0)}deg  s=${sCur.toFixed(2)}m`,
      Math.min(1, vCur / 5.0),
    );
  };

  return {
    group: root,
    defaultCameraPos,
    defaultCameraTarget,
    loupePos,
    loupeTarget,
    update,
    dispose: () => {
      isDisposedMech = true;
      if (mechGlbRoot) disposeGlbScene(mechGlbRoot);
      if (fullPathMesh) {
        projScene.remove(fullPathMesh);
        fullPathMesh.geometry.dispose();
        fullPathMesh = null;
      }
      disposeApparatusTree(root, disposables);
    },
  };
}

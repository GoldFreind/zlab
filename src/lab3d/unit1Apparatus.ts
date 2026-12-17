import * as THREE from 'three';
import {
  LabMaterialLibrary,
  createGraduationTexture,
  disposeApparatusTree,
  makeContactShadow,
} from './materials';
import {
  buildDetailedBuretteClamp,
  buildDetailedDigitalConsole,
  buildDetailedMagneticStirrer,
  buildDetailedRetortStand,
  createRoundedBoxGeo,
} from './detailedModels';
import { ApparatusHandle } from './apparatusFactory';
import { createUnit1TitrationGlbScene } from './unit1TitrationGlbScene';

function createInstrumentScreen(width: number, height: number, accentHex: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 280;
  canvas.height = 176;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  let lastSig = '';

  const draw = (
    header: string,
    primaryValue: string,
    secondaryValue: string,
    footer: string,
    barRatio: number,
  ) => {
    const barQ = Math.round(Math.max(0, Math.min(1, barRatio)) * 500);
    const sig = `${header}|${primaryValue}|${secondaryValue}|${footer}|${barQ}`;
    if (sig === lastSig) return;
    lastSig = sig;
    ctx.fillStyle = '#060e18';
    ctx.fillRect(0, 0, 280, 176);

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.lineWidth = 1;
    for (let x = 28; x < 280; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 176);
      ctx.stroke();
    }
    for (let y = 28; y < 176; y += 28) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(280, y);
      ctx.stroke();
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 17px monospace';
    ctx.fillText(header, 14, 28);

    ctx.fillStyle = accentHex;
    ctx.font = '700 38px monospace';
    ctx.fillText(primaryValue, 14, 84);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 20px monospace';
    ctx.fillText(secondaryValue, 14, 118);

    ctx.fillStyle = '#64748b';
    ctx.font = '500 15px monospace';
    ctx.fillText(footer, 14, 144);

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(14, 154, 252, 10);
    ctx.fillStyle = accentHex;
    ctx.fillRect(14, 154, 252 * Math.max(0, Math.min(1, barRatio)), 10);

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
 * Downward-reading 0 to 200 mL graduated cylinder texture for the inverted gas collection eudiometer.
 */
function createGasCylinder200GradTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 512);

  ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
  ctx.font = '700 17px monospace';
  ctx.fillText('H₂ · mL', 142, 26);

  ctx.font = '700 18px monospace';
  const totalTicks = 20; // 0..200 mL step 10 mL; every 40 mL major
  for (let i = 0; i <= totalTicks; i++) {
    const y = 48 + (i / totalTicks) * 412;
    const isMajor = i % 4 === 0;
    const xEnd = isMajor ? 150 : 124;

    ctx.strokeStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.lineWidth = isMajor ? 2.8 : 1.5;
    ctx.beginPath();
    ctx.moveTo(88, y);
    ctx.lineTo(xEnd, y);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(88, y - 1);
    ctx.lineTo(xEnd, y - 1);
    ctx.stroke();

    if (isMajor) {
      const mlVal = i * 10;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.fillText(`${mlVal}`, 157, y + 7);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
      ctx.fillText(`${mlVal}`, 156, y + 6);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Builds the complete 4-method Unit 1 3D Laboratory Apparatus:
 * - Method 0: Colorimetric Titration (Blender `labtitsuivi.glb` bench + glassware + 10 sample beakers + ice bath)
 * - Method 1: Conductimetry (beaker + detailed stirrer + platinum cell + coax cable + slanted conductimeter)
 * - Method 2: Gas Pressure (sealed Erlenmeyer on stirrer + Mg ribbon + rising H2 bubbles + hose + digital manometer)
 * - Method 3: Gas Volume (sealed Erlenmeyer on stirrer + delivery tube + pneumatic water trough + inverted 200mL
 *             graduated cylinder displacing water downward + digital stopwatch/volume analyzer)
 */
export function createUnit1Apparatus(
  mats: LabMaterialLibrary,
  maxAnisotropy: number,
  onAssetLoaded?: () => void,
): ApparatusHandle {
  const root = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  // ===========================================================================
  // SUB-SCENE 0: COLORIMETRIC TITRATION BENCH (Blender labtitsuivi.glb)
  // ===========================================================================
  const titrationGlbScene = createUnit1TitrationGlbScene(
    mats,
    maxAnisotropy,
    onAssetLoaded,
  );
  const titrationScene = titrationGlbScene.group;
  root.add(titrationScene);

  // ===========================================================================
  // SUB-SCENE 1: CONDUCTIMETRY MONITORING BENCH
  // ===========================================================================
  const conductScene = new THREE.Group();
  conductScene.visible = false;
  root.add(conductScene);

  const stirrer1 = buildDetailedMagneticStirrer(mats, maxAnisotropy, track, 1.0);
  stirrer1.position.set(-0.55, 0, 0.2);
  conductScene.add(stirrer1);

  // Borosilicate Beaker
  const condBeakerPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.5, 0.0),
    new THREE.Vector2(0.54, 0.06),
    new THREE.Vector2(0.54, 1.12),
    new THREE.Vector2(0.59, 1.18),
  ];
  const condBeakerGlass = new THREE.Mesh(
    new THREE.LatheGeometry(condBeakerPts, 32),
    mats.glass,
  );
  condBeakerGlass.position.set(-0.55, 0.36, 0.2);
  condBeakerGlass.renderOrder = 10;
  condBeakerGlass.castShadow = true;
  conductScene.add(condBeakerGlass);

  const condBeakerRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.585, 0.018, 12, 32),
    mats.glassRim,
  );
  condBeakerRim.rotation.x = Math.PI / 2;
  condBeakerRim.position.set(-0.55, 1.54, 0.2);
  condBeakerRim.renderOrder = 12;
  conductScene.add(condBeakerRim);

  const condBeakerBaseRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.515, 0.015, 10, 32),
    mats.glassRim,
  );
  condBeakerBaseRim.rotation.x = Math.PI / 2;
  condBeakerBaseRim.position.set(-0.55, 0.375, 0.2);
  conductScene.add(condBeakerBaseRim);

  const condGradTex = track(createGraduationTexture(maxAnisotropy, 250));
  const condGradMat = track(
    new THREE.MeshBasicMaterial({
      map: condGradTex,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const condGradSleeve = new THREE.Mesh(
    new THREE.CylinderGeometry(0.546, 0.546, 0.96, 24, 1, true),
    condGradMat,
  );
  condGradSleeve.position.set(-0.55, 0.94, 0.2);
  condGradSleeve.renderOrder = 11;
  conductScene.add(condGradSleeve);

  const condLiqMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.92,
      roughness: 0.08,
      clearcoat: 0.9,
      clearcoatRoughness: 0.04,
      ior: 1.333,
      reflectivity: 1.0,
    }),
  );
  const condLiquid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.49, 0.49, 0.72, 24),
    condLiqMat,
  );
  condLiquid.position.set(-0.55, 0.74, 0.2);
  condLiquid.renderOrder = 5;
  conductScene.add(condLiquid);

  const condStirBar = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.04, 0.21, 6, 12),
    mats.teflonWhite,
  );
  condStirBar.rotation.z = Math.PI / 2;
  condStirBar.position.set(-0.55, 0.44, 0.2);
  conductScene.add(condStirBar);

  // Conductimetry Cell (glass body + dual parallel platinum plates + articulated immersion height)
  const cellGroup = new THREE.Group();
  cellGroup.position.set(-0.48, 0.82, 0.2);
  const cellStem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.065, 1.35, 18),
    mats.matteBlack,
  );
  cellStem.position.y = 0.65;
  cellGroup.add(cellStem);

  const cellCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.075, 0.14, 16),
    mats.standBlue,
  );
  cellCap.position.y = 1.32;
  cellGroup.add(cellCap);

  const cellShroud = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, 0.42, 18, 1, true),
    mats.glass,
  );
  cellShroud.position.y = -0.1;
  cellShroud.renderOrder = 9;
  cellShroud.castShadow = true;
  cellGroup.add(cellShroud);

  for (const px of [-0.045, 0.045]) {
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.014, 0.26, 0.12),
      mats.brushedSteel,
    );
    plate.position.set(px, -0.1, 0);
    cellGroup.add(plate);
  }
  conductScene.add(cellGroup);

  // High-Detail Retort stand + clamp holding the conductimetry cell
  const stand1 = buildDetailedRetortStand(mats, track, {
    rodHeight: 2.85,
    xOffset: -1.65,
    zOffset: -0.15,
    baseWidth: 0.96,
    baseDepth: 1.32,
    rodX: -0.2,
    rodZ: -0.2,
  });
  conductScene.add(stand1);

  const clamp1 = buildDetailedBuretteClamp(
    mats,
    track,
    new THREE.Vector3(-1.85, 1.92, -0.35),
    new THREE.Vector3(-0.48, 1.92, 0.2),
  );
  conductScene.add(clamp1);

  // High-Detail Slanted 3D Digital Conductimeter Console
  const condConsole = buildDetailedDigitalConsole(mats, track, {
    width: 1.48,
    height: 1.0,
    depth: 0.88,
    accentMaterial: mats.stirrerTeal,
  });
  condConsole.group.position.set(1.45, 0, 0.1);
  condConsole.group.rotation.y = -0.32;
  const condScreen = track(createInstrumentScreen(1.18, 0.65, '#38bdf8'));
  condScreen.mesh.position.set(0, 0, 0.005);
  condConsole.screenMount.add(condScreen.mesh);
  conductScene.add(condConsole.group);

  // Curved Coaxial Cable connecting cell top to conductimeter left BNC socket
  const condSocketWorld = condConsole.leftSocketLocal
    .clone()
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), -0.32)
    .add(condConsole.group.position);
  const cableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.48, 2.18, 0.2),
    new THREE.Vector3(-0.15, 2.58, 0.15),
    new THREE.Vector3(0.45, 1.75, 0.05),
    condSocketWorld,
  ]);
  const cableMesh = new THREE.Mesh(
    new THREE.TubeGeometry(cableCurve, 36, 0.024, 8, false),
    mats.matteBlack,
  );
  conductScene.add(cableMesh);

  // ===========================================================================
  // SUB-SCENE 2: GAS PRESSURE MONITORING BENCH (Mg + HCl -> H2 + Manometer)
  // ===========================================================================
  const pressureScene = new THREE.Group();
  pressureScene.visible = false;
  root.add(pressureScene);

  // Detailed Magnetic Stirrer under sealed reaction flask
  const stirrer2 = buildDetailedMagneticStirrer(mats, maxAnisotropy, track, 1.0);
  stirrer2.position.set(-0.65, 0, 0.2);
  pressureScene.add(stirrer2);

  const sealedFlaskPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.55, 0.0),
    new THREE.Vector2(0.59, 0.1),
    new THREE.Vector2(0.21, 0.96),
    new THREE.Vector2(0.21, 1.32),
    new THREE.Vector2(0.25, 1.38),
  ];
  const sealedGlass = new THREE.Mesh(
    new THREE.LatheGeometry(sealedFlaskPts, 32),
    mats.glass,
  );
  sealedGlass.position.set(-0.65, 0.36, 0.2);
  sealedGlass.renderOrder = 10;
  sealedGlass.castShadow = true;
  pressureScene.add(sealedGlass);

  const sealedBaseRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.565, 0.015, 10, 32),
    mats.glassRim,
  );
  sealedBaseRim.rotation.x = Math.PI / 2;
  sealedBaseRim.position.set(-0.65, 0.376, 0.2);
  pressureScene.add(sealedBaseRim);

  const sealedNeckRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.214, 0.012, 10, 28),
    mats.glassRim,
  );
  sealedNeckRim.rotation.x = Math.PI / 2;
  sealedNeckRim.position.set(-0.65, 1.34, 0.2);
  pressureScene.add(sealedNeckRim);

  const sealedMouthRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.246, 0.015, 10, 28),
    mats.glassRim,
  );
  sealedMouthRim.rotation.x = Math.PI / 2;
  sealedMouthRim.position.set(-0.65, 1.74, 0.2);
  sealedMouthRim.renderOrder = 12;
  pressureScene.add(sealedMouthRim);

  const acidMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.92,
      roughness: 0.08,
      clearcoat: 0.9,
      clearcoatRoughness: 0.04,
      ior: 1.333,
      reflectivity: 1.0,
    }),
  );
  const acidPts = [
    new THREE.Vector2(0.0, 0.025),
    new THREE.Vector2(0.52, 0.025),
    new THREE.Vector2(0.54, 0.1),
    new THREE.Vector2(0.39, 0.5),
    new THREE.Vector2(0.0, 0.5),
  ];
  const acidLiquid = new THREE.Mesh(new THREE.LatheGeometry(acidPts, 28), acidMat);
  acidLiquid.position.set(-0.65, 0.36, 0.2);
  acidLiquid.renderOrder = 5;
  pressureScene.add(acidLiquid);

  const pressStirBar = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.036, 0.19, 6, 12),
    mats.teflonWhite,
  );
  pressStirBar.rotation.z = Math.PI / 2;
  pressStirBar.position.set(-0.65, 0.435, 0.2);
  pressureScene.add(pressStirBar);

  // Metallic Magnesium Ribbon
  const mgRibbon = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, 0.024, 0.11),
    mats.brushedSteel,
  );
  mgRibbon.position.set(-0.65, 0.48, 0.2);
  mgRibbon.rotation.set(0.08, 0.4, 0.12);
  pressureScene.add(mgRibbon);

  // Rubber Hermetic Stopper + Brass Fitting (grouped so it can lift cleanly before sealing)
  const pressStopperGroup = new THREE.Group();
  pressStopperGroup.position.set(-0.65, 1.69, 0.2);
  const stopperMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.23, 0.18, 0.26, 22),
    mats.matteBlack,
  );
  const fittingMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.055, 0.16, 14),
    mats.brass,
  );
  fittingMesh.position.y = 0.17;
  pressStopperGroup.add(stopperMesh, fittingMesh);
  pressureScene.add(pressStopperGroup);

  // Rising H2 Gas Bubbles inside HCl liquid
  const bubbleMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xf8fafc,
      roughness: 0.06,
      metalness: 0.0,
      transparent: true,
      opacity: 0.82,
      clearcoat: 1.0,
    }),
  );
  const h2Bubbles: THREE.Mesh[] = [];
  for (let i = 0; i < 24; i++) {
    const b = new THREE.Mesh(
      new THREE.SphereGeometry(0.022 + (i % 3) * 0.009, 10, 10),
      bubbleMat,
    );
    b.position.set(-0.65, 0.46, 0.2);
    b.renderOrder = 8;
    pressureScene.add(b);
    h2Bubbles.push(b);
  }

  // High-Detail Slanted 3D Digital Manometer Console
  const manoConsole = buildDetailedDigitalConsole(mats, track, {
    width: 1.48,
    height: 1.02,
    depth: 0.88,
    accentMaterial: mats.valveOrange,
  });
  manoConsole.group.position.set(1.45, 0, 0.15);
  manoConsole.group.rotation.y = -0.32;

  const manoPort = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.055, 0.16, 14),
    mats.brass,
  );
  manoPort.position.set(-0.42, 1.08, -0.04);
  manoConsole.group.add(manoPort);

  const manoScreen = track(createInstrumentScreen(1.18, 0.66, '#f59e0b'));
  manoScreen.mesh.position.set(0, 0, 0.005);
  manoConsole.screenMount.add(manoScreen.mesh);
  pressureScene.add(manoConsole.group);

  const manoPortWorld = new THREE.Vector3(-0.42, 1.15, -0.04)
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), -0.32)
    .add(manoConsole.group.position);

  const tubeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.65, 1.92, 0.2),
    new THREE.Vector3(-0.55, 2.52, 0.2),
    new THREE.Vector3(0.45, 2.38, 0.18),
    manoPortWorld,
  ]);
  const pressureTube = new THREE.Mesh(
    new THREE.TubeGeometry(tubeCurve, 44, 0.032, 10, false),
    mats.glass,
  );
  pressureTube.renderOrder = 9;
  pressureScene.add(pressureTube);

  // ===========================================================================
  // SUB-SCENE 3: GAS VOLUME BY WATER DISPLACEMENT (قياس حجم الغاز المنطلق)
  // ===========================================================================
  const gasVolScene = new THREE.Group();
  gasVolScene.visible = false;
  root.add(gasVolScene);

  // 1. Magnetic Stirrer + Sealed Erlenmeyer Flask on Left (-1.28, 0, 0.2)
  const stirrer3 = buildDetailedMagneticStirrer(mats, maxAnisotropy, track, 0.94);
  stirrer3.position.set(-1.28, 0, 0.2);
  gasVolScene.add(stirrer3);

  const gasFlask = new THREE.Mesh(
    new THREE.LatheGeometry(sealedFlaskPts, 32),
    mats.glass,
  );
  gasFlask.scale.setScalar(0.92);
  gasFlask.position.set(-1.28, 0.34, 0.2);
  gasFlask.renderOrder = 10;
  gasFlask.castShadow = true;
  gasVolScene.add(gasFlask);

  const gasFlaskMouthRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.246 * 0.92, 0.014, 10, 28),
    mats.glassRim,
  );
  gasFlaskMouthRim.rotation.x = Math.PI / 2;
  gasFlaskMouthRim.position.set(-1.28, 0.34 + 1.38 * 0.92, 0.2);
  gasFlaskMouthRim.renderOrder = 12;
  gasVolScene.add(gasFlaskMouthRim);

  const gasFlaskBaseRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.565 * 0.92, 0.014, 10, 28),
    mats.glassRim,
  );
  gasFlaskBaseRim.rotation.x = Math.PI / 2;
  gasFlaskBaseRim.position.set(-1.28, 0.356, 0.2);
  gasVolScene.add(gasFlaskBaseRim);

  const gasFlaskAcid = new THREE.Mesh(
    new THREE.LatheGeometry(acidPts, 28),
    acidMat,
  );
  gasFlaskAcid.scale.setScalar(0.92);
  gasFlaskAcid.position.set(-1.28, 0.34, 0.2);
  gasFlaskAcid.renderOrder = 5;
  gasVolScene.add(gasFlaskAcid);

  const gasStirBar = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.034, 0.17, 6, 12),
    mats.teflonWhite,
  );
  gasStirBar.rotation.z = Math.PI / 2;
  gasStirBar.position.set(-1.28, 0.41, 0.2);
  gasVolScene.add(gasStirBar);

  const mgRibbonGas = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.022, 0.1),
    mats.brushedSteel,
  );
  mgRibbonGas.position.set(-1.28, 0.45, 0.2);
  mgRibbonGas.rotation.set(0.08, 0.45, 0.1);
  gasVolScene.add(mgRibbonGas);

  const gasStopperGroup = new THREE.Group();
  gasStopperGroup.position.set(-1.28, 1.56, 0.2);
  const gasStopperMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.21, 0.165, 0.24, 22),
    mats.matteBlack,
  );
  const gasElbow = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.045, 0.15, 14),
    mats.brass,
  );
  gasElbow.position.y = 0.16;
  gasStopperGroup.add(gasStopperMesh, gasElbow);
  gasVolScene.add(gasStopperGroup);

  // Rising H2 bubbles inside reaction flask
  const gasFlaskBubbles: THREE.Mesh[] = [];
  for (let i = 0; i < 18; i++) {
    const b = new THREE.Mesh(
      new THREE.SphereGeometry(0.02 + (i % 3) * 0.008, 10, 10),
      bubbleMat,
    );
    b.renderOrder = 8;
    gasVolScene.add(b);
    gasFlaskBubbles.push(b);
  }

  // 2. Pneumatic Glass Water Trough (حوض مائي زجاجي شفاف) at (0.35, 0, 0.2)
  const troughGroup = new THREE.Group();
  troughGroup.position.set(0.35, 0, 0.2);
  gasVolScene.add(troughGroup);

  const troughW = 1.48;
  const troughH = 0.72;
  const troughD = 1.12;
  const troughGlass = new THREE.Mesh(
    createRoundedBoxGeo(troughW, troughH, troughD, 0.06, 0.015),
    mats.glass,
  );
  troughGlass.renderOrder = 10;
  troughGlass.castShadow = true;
  troughGroup.add(troughGlass);

  const troughWaterMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.48,
      roughness: 0.08,
      clearcoat: 0.9,
      clearcoatRoughness: 0.04,
      ior: 1.333,
      reflectivity: 1.0,
      depthWrite: false,
    }),
  );
  const troughWater = new THREE.Mesh(
    new THREE.BoxGeometry(troughW - 0.08, troughH * 0.72, troughD - 0.08),
    troughWaterMat,
  );
  troughWater.position.y = troughH * 0.37;
  troughWater.renderOrder = 4;
  troughGroup.add(troughWater);
  troughGroup.add(makeContactShadow(mats.contactShadowTexture, 1.3, 0, 0));

  // 3. Retort Stand + Clamp Holding Inverted Graduated Cylinder in Trough
  const stand3 = buildDetailedRetortStand(mats, track, {
    rodHeight: 3.15,
    xOffset: 1.32,
    zOffset: -0.45,
    baseWidth: 0.94,
    baseDepth: 1.24,
    rodX: 0.16,
    rodZ: -0.15,
  });
  gasVolScene.add(stand3);

  const clamp3 = buildDetailedBuretteClamp(
    mats,
    track,
    new THREE.Vector3(1.48, 2.05, -0.6),
    new THREE.Vector3(0.35, 2.05, 0.2),
  );
  gasVolScene.add(clamp3);

  // Inverted Graduated Gas Cylinder (مخبار مدرج منكوس 200 mL)
  // Bottom open mouth submerged at y = 0.26, closed dome top at y = 2.48
  const cylGroup = new THREE.Group();
  cylGroup.position.set(0.35, 0, 0.2);
  gasVolScene.add(cylGroup);

  const cylGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.22, 2.18, 26, 1, true),
    mats.glass,
  );
  cylGlass.position.y = 1.37;
  cylGlass.renderOrder = 10;
  cylGlass.castShadow = true;
  cylGroup.add(cylGlass);

  const cylTopCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    mats.glass,
  );
  cylTopCap.position.y = 2.46;
  cylTopCap.renderOrder = 10;
  cylGroup.add(cylTopCap);

  const cylMouthRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.222, 0.015, 12, 28),
    mats.glassRim,
  );
  cylMouthRim.rotation.x = Math.PI / 2;
  cylMouthRim.position.y = 0.28;
  cylGroup.add(cylMouthRim);

  const gasGradTex = track(createGasCylinder200GradTexture(maxAnisotropy));
  const gasGradMat = track(
    new THREE.MeshBasicMaterial({
      map: gasGradTex,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const gasGradSleeve = new THREE.Mesh(
    new THREE.CylinderGeometry(0.226, 0.226, 2.04, 24, 1, true),
    gasGradMat,
  );
  gasGradSleeve.position.y = 1.38;
  gasGradSleeve.renderOrder = 11;
  cylGroup.add(gasGradSleeve);

  // Dynamic Water Column inside inverted cylinder (displaced downward as gas collects!)
  // Full column height from y=0.28 to y=2.36 = 2.08 units
  const cylWaterMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x0ea5e9,
      transparent: true,
      opacity: 0.72,
      roughness: 0.08,
      clearcoat: 0.9,
      clearcoatRoughness: 0.04,
      ior: 1.333,
      reflectivity: 1.0,
    }),
  );
  const cylWaterMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.195, 0.195, 2.08, 24),
    cylWaterMat,
  );
  cylWaterMesh.position.y = 1.32;
  cylWaterMesh.renderOrder = 5;
  cylGroup.add(cylWaterMesh);

  // Crisp meniscus ring at the gas/water boundary inside the cylinder
  const cylMeniscusMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x0369a1,
      emissive: 0x0369a1,
      emissiveIntensity: 0.28,
      roughness: 0.08,
      clearcoat: 0.9,
      clearcoatRoughness: 0.03,
      reflectivity: 1.0,
      metalness: 0.08,
    }),
  );
  const cylMeniscus = new THREE.Mesh(
    new THREE.TorusGeometry(0.196, 0.016, 10, 28),
    cylMeniscusMat,
  );
  cylMeniscus.rotation.x = Math.PI / 2;
  cylMeniscus.position.y = 2.36;
  cylMeniscus.renderOrder = 12;
  cylGroup.add(cylMeniscus);

  // 4. Curved Flexible Gas Delivery Tube from Erlenmeyer stopper into inverted cylinder mouth
  const deliveryCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.28, 1.76, 0.2),
    new THREE.Vector3(-1.15, 2.35, 0.2),
    new THREE.Vector3(-0.52, 2.28, 0.22),
    new THREE.Vector3(-0.32, 0.88, 0.28),
    new THREE.Vector3(0.02, 0.18, 0.22),
    new THREE.Vector3(0.35, 0.22, 0.2),
  ]);
  const deliveryTube = new THREE.Mesh(
    new THREE.TubeGeometry(deliveryCurve, 52, 0.028, 10, false),
    mats.glass,
  );
  deliveryTube.renderOrder = 9;
  deliveryTube.castShadow = true;
  gasVolScene.add(deliveryTube);

  // H2 Gas Bubbles rising inside the inverted cylinder water column
  const cylBubbles: THREE.Mesh[] = [];
  for (let i = 0; i < 16; i++) {
    const b = new THREE.Mesh(
      new THREE.SphereGeometry(0.024 + (i % 3) * 0.009, 10, 10),
      bubbleMat,
    );
    b.renderOrder = 8;
    gasVolScene.add(b);
    cylBubbles.push(b);
  }

  // 5. Benchtop Digital Chronometer & Gas Volume Analyzer (Right side)
  const gasConsole = buildDetailedDigitalConsole(mats, track, {
    width: 1.32,
    height: 0.92,
    depth: 0.82,
    accentMaterial: mats.standBlue,
  });
  gasConsole.group.position.set(1.98, 0, 0.35);
  gasConsole.group.rotation.y = -0.38;
  const gasScreen = track(createInstrumentScreen(1.06, 0.6, '#38bdf8'));
  gasScreen.mesh.position.set(0, 0, 0.005);
  gasConsole.screenMount.add(gasScreen.mesh);
  gasVolScene.add(gasConsole.group);

  // Shared camera/loupe vectors updated per active sub-method
  const defaultCameraPos = new THREE.Vector3(0.0, 4.0, 7.8);
  const defaultCameraTarget = new THREE.Vector3(0.0, 1.15, 0.0);
  const loupePos = new THREE.Vector3(0.38, 0.98, 1.55);
  const loupeTarget = new THREE.Vector3(0.0, 0.65, 0.25);

  let prevUpdateElapsed = 0;

  return {
    group: root,
    defaultCameraPos,
    defaultCameraTarget,
    loupePos,
    loupeTarget,
    update: (vs, elapsed) => {
      const dtFrame = Math.max(0.001, Math.min(0.1, elapsed - prevUpdateElapsed));
      prevUpdateElapsed = elapsed;

      const m = Math.round(vs.unit1Method ?? 0);
      titrationScene.visible = m === 0;
      conductScene.visible = m === 1;
      pressureScene.visible = m === 2;
      gasVolScene.visible = m === 3;

      if (m === 0) {
        // --- Method 0: Colorimetric Titration (Blender labtitsuivi.glb) ---
        loupePos.set(0.38, 0.98, 1.55);
        loupeTarget.set(0.0, 0.65, 0.25);
        titrationGlbScene.update(vs, elapsed, dtFrame);
      } else if (m === 1) {
        // --- Method 1: Conductimetry ---
        loupePos.set(-0.22, 0.96, 1.45);
        loupeTarget.set(-0.48, 0.76, 0.2);

        const stirSpd = vs.stirSpeed ?? 2.2;
        condStirBar.rotation.y = elapsed * stirSpd * 3.8;

        // Probe height responds to immersion protocol step (rinsed/un-immersed stays raised slightly if guided)
        const probeImmersed = (vs.probeImmersed ?? 1) > 0.5 || (vs.progressRatio ?? 0) > 0.005;
        cellGroup.position.y = probeImmersed ? 0.82 : 1.52;

        const sigma = vs.sigmaVal ?? 0;
        const gVal = vs.gVal ?? 0;
        const tempC = vs.tempC ?? 25;
        const prog = vs.progressRatio ?? 0;
        condScreen.draw(
          'CONDUCTIMETER 3D',
          `${sigma.toFixed(2)} mS/cm`,
          `G = ${gVal.toFixed(2)} mS`,
          `T = ${tempC.toFixed(0)} C  |  K = 1.0 cm`,
          prog,
        );
      } else if (m === 2) {
        // --- Method 2: Gas Pressure (Mg + HCl -> H2) ---
        loupePos.set(-0.35, 0.82, 1.55);
        loupeTarget.set(-0.65, 0.65, 0.2);

        const stirSpd = vs.stirSpeed ?? 2.0;
        pressStirBar.rotation.y = elapsed * stirSpd * 3.5;

        const sealed = (vs.pressureSealed ?? 1) > 0.5 || (vs.progressRatio ?? 0) > 0.005;
        pressStopperGroup.position.y = sealed ? 1.69 : 1.98;

        const mgRem = Math.max(0.04, vs.mgRemainingRatio ?? 1);
        mgRibbon.scale.set(mgRem, 1, Math.max(0.35, mgRem));
        mgRibbon.visible = mgRem > 0.05;

        const intensity = vs.bubbleIntensity ?? 0.3;
        const activeBubbles = Math.round(intensity * h2Bubbles.length);
        for (let i = 0; i < h2Bubbles.length; i++) {
          const b = h2Bubbles[i];
          b.visible = i < activeBubbles;
          if (b.visible) {
            const phase = (elapsed * (0.85 + intensity * 1.1) + i / h2Bubbles.length) % 1;
            const spread = 0.16 * (0.4 + phase);
            b.position.set(
              -0.65 + Math.sin(i * 3.1 + elapsed * 3.5) * spread,
              0.44 + phase * 0.42,
              0.2 + Math.cos(i * 2.7 + elapsed * 2.8) * spread,
            );
          }
        }

        const pHpa = vs.pressureHpa ?? 1013;
        const dpHpa = vs.dpHpa ?? 0;
        const prog = vs.progressRatio ?? 0;
        manoScreen.draw(
          'MANOMETER H2 (3D)',
          `${pHpa.toFixed(0)} hPa`,
          `dP = +${dpHpa.toFixed(1)} hPa`,
          'Mg + 2H3O+ -> Mg2+ + H2',
          prog,
        );
      } else {
        // --- Method 3: Gas Volume by Water Displacement ---
        loupePos.set(0.35, 1.85, 1.95);
        loupeTarget.set(0.35, 1.75, 0.2);

        const stirSpd = vs.stirSpeed ?? 2.0;
        gasStirBar.rotation.y = elapsed * stirSpd * 3.5;

        const sealed = (vs.gasSealed ?? 1) > 0.5 || (vs.progressRatio ?? 0) > 0.005;
        gasStopperGroup.position.y = sealed ? 1.56 : 1.85;

        const mgRem = Math.max(0.04, vs.mgRemainingRatio ?? 1);
        mgRibbonGas.scale.set(mgRem, 1, Math.max(0.35, mgRem));
        mgRibbonGas.visible = mgRem > 0.05;

        // Displaced water column in inverted graduated cylinder (0 mL -> full y=2.36; 200 mL -> lowered to y=0.56)
        const gasNorm = Math.max(0, Math.min(0.92, vs.gasVolumeNorm ?? 0));
        const waterFillFrac = 1 - gasNorm * 0.85; // stays well above trough water level
        const fullH = 2.08;
        const curH = fullH * waterFillFrac;
        cylWaterMesh.scale.y = waterFillFrac;
        cylWaterMesh.position.y = 0.28 + curH / 2;
        const meniscusY = 0.28 + curH;
        cylMeniscus.position.y = meniscusY;

        const intensity = vs.bubbleIntensity ?? 0.2;
        const activeF = Math.round(intensity * gasFlaskBubbles.length);
        for (let i = 0; i < gasFlaskBubbles.length; i++) {
          const b = gasFlaskBubbles[i];
          b.visible = i < activeF;
          if (b.visible) {
            const phase = (elapsed * (0.85 + intensity * 1.1) + i / gasFlaskBubbles.length) % 1;
            const spread = 0.14 * (0.4 + phase);
            b.position.set(
              -1.28 + Math.sin(i * 3.1 + elapsed * 3.5) * spread,
              0.42 + phase * 0.38,
              0.2 + Math.cos(i * 2.7 + elapsed * 2.8) * spread,
            );
          }
        }

        // H2 gas bubbles rising up from delivery nozzle inside inverted cylinder water column
        const activeC = Math.round(intensity * cylBubbles.length);
        for (let i = 0; i < cylBubbles.length; i++) {
          const b = cylBubbles[i];
          b.visible = i < activeC;
          if (b.visible) {
            const phase = (elapsed * (0.95 + intensity * 1.2) + i / cylBubbles.length) % 1;
            const yTop = Math.max(0.45, meniscusY - 0.04);
            b.position.set(
              0.35 + Math.sin(i * 2.3 + elapsed * 4.0) * 0.075,
              0.26 + phase * (yTop - 0.26),
              0.2 + Math.cos(i * 1.9 + elapsed * 3.2) * 0.075,
            );
          }
        }

        const vGazMl = vs.gasVolumeMl ?? 0;
        const secTotal = Math.round(vs.stopwatchSec ?? 0);
        const mins = Math.floor(secTotal / 60);
        const secs = secTotal % 60;
        const prog = vs.progressRatio ?? 0;
        gasScreen.draw(
          'CHRONO · V_gaz H2',
          `${vGazMl.toFixed(1)} mL`,
          `t = ${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`,
          `V(H2) = x · V_M`,
          prog,
        );
      }
    },
    dispose: () => {
      titrationGlbScene.dispose();
      disposeApparatusTree(root, disposables);
    },
  };
}

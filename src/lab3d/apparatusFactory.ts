import * as THREE from 'three';
import { UnitId } from '../data/curriculum';
import mechanicsLabUrl from '../../mechanics_lab.glb?url';
import opticsLabUrl from '../../optics_lab.glb?url';
import {
  createConfiguredGltfLoader,
  disposeGlbScene,
  tuneGlbGlassAndLiquidMaterial,
} from './glbLoader';
import {
  LabMaterialLibrary,
  createGraduationTexture,
  createProtractorTexture,
  disposeApparatusTree,
  makeContactShadow,
} from './materials';
import {
  buildDetailedBuretteClamp,
  buildDetailedDigitalConsole,
  buildDetailedMagneticStirrer,
  buildDetailedRetortStand,
  buildDetailedStopcock,
  createBurette50GradTexture,
} from './detailedModels';
import { createUnit1Apparatus } from './unit1Apparatus';
import { createUnit2Apparatus } from './unit2Apparatus';
import { createUnit3Apparatus } from './unit3Apparatus';
import { createUnit4Apparatus } from './unit4Apparatus';
import { createUnit5Apparatus } from './unit5Apparatus';

export type SceneDragAction =
  | 'mixTitrationR1'
  | 'mixTitrationR2'
  | 'sampleToIce'
  | 'iceToFlask'
  | 'addStarch'
  | 'toggleDrip'
  | 'mixConductSolvent'
  | 'mixConductReactant'
  | 'immerseProbe'
  | 'addPressureAcid'
  | 'addPressureMg'
  | 'sealPressure'
  | 'addGasAcid'
  | 'addGasMg'
  | 'sealGas'
  | 'setSpringCompression'
  | 'releaseFallBody'
  | 'wireCircuitLink'
  | 'toggleSwitchPos'
  | 'calProbePh7'
  | 'calProbePh4'
  | 'immersePhProbe'
  | 'applyPhIndicator'
  | 'togglePhDrip'
  | 'setLaserAngle';

export interface ApparatusDragSession {
  kind: SceneDragAction;
  sampleIndex?: number;
  planeMode: 'horizontal' | 'vertical';
  targetPos: [number, number, number];
  dropRadius: number;
  dropIndicatorScale?: number;
  continuous?: boolean;
  hintAr: string;
  dropHintAr: string;
  onMove: (worldPt: THREE.Vector3, isInsideTarget: boolean) => void;
  onLiveDragValue?: (worldPt: THREE.Vector3) => number;
  onEnd: (didDropOnTarget: boolean) => void;
}

export interface ApparatusHandle {
  group: THREE.Group;
  defaultCameraPos: THREE.Vector3;
  defaultCameraTarget: THREE.Vector3;
  loupePos: THREE.Vector3;
  loupeTarget: THREE.Vector3;
  update: (visualState: Record<string, number>, elapsed: number) => void;
  beginDrag?: (
    hitObject: THREE.Object3D,
    visualState: Record<string, number>,
  ) => ApparatusDragSession | null;
  getBlockedDragHint?: (
    hitObject: THREE.Object3D,
    visualState: Record<string, number>,
  ) => string | null;
  getInteractiveCursor?: (
    hitObject: THREE.Object3D,
    visualState: Record<string, number>,
  ) => 'grab' | 'pointer' | null;
  handleInteractiveClick?: (
    hitObject: THREE.Object3D,
    visualState: Record<string, number>,
  ) => { action: SceneDragAction; index?: number } | null;
  dispose: () => void;
}

/**
 * Creates a rounded borosilicate beaker (LatheGeometry + glass IOR 1.48) with liquid inside.
 */
function buildBeakerGroup(
  mats: LabMaterialLibrary,
  maxAnisotropy: number,
  liquidColorHex: number,
  radius = 0.55,
  height = 1.1,
) {
  const container = new THREE.Group();

  // Lathe glass profile with thickened base & flared rim
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(radius * 0.96, 0.0),
    new THREE.Vector2(radius, 0.06),
    new THREE.Vector2(radius, height * 0.95),
    new THREE.Vector2(radius * 1.07, height),
  ];
  const glassGeo = new THREE.LatheGeometry(pts, 32);
  const glassMesh = new THREE.Mesh(glassGeo, mats.glass);
  glassMesh.renderOrder = 10;
  glassMesh.castShadow = true;
  container.add(glassMesh);

  const lipRim = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 1.065, 0.017, 12, 32),
    mats.glassRim,
  );
  lipRim.rotation.x = Math.PI / 2;
  lipRim.position.y = height;
  lipRim.renderOrder = 12;
  container.add(lipRim);

  const baseRim = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.97, 0.014, 10, 32),
    mats.glassRim,
  );
  baseRim.rotation.x = Math.PI / 2;
  baseRim.position.y = 0.014;
  container.add(baseRim);

  // Graduated markings sleeve slightly inset
  const gradTex = createGraduationTexture(maxAnisotropy, 250);
  const gradMat = new THREE.MeshBasicMaterial({
    map: gradTex,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const gradCyl = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.005, radius * 1.005, height * 0.85, 24, 1, true),
    gradMat,
  );
  gradCyl.position.y = height * 0.48;
  gradCyl.renderOrder = 11;
  container.add(gradCyl);

  // Saturated liquid body (roughness 0.08, clearcoat 0.9)
  const liquidMat = new THREE.MeshPhysicalMaterial({
    color: liquidColorHex,
    roughness: 0.08,
    metalness: 0.0,
    reflectivity: 1.0,
    ior: 1.333,
    transparent: true,
    opacity: 0.92,
    clearcoat: 0.9,
    clearcoatRoughness: 0.04,
  });
  const liquidGeo = new THREE.CylinderGeometry(
    radius * 0.92,
    radius * 0.92,
    height * 0.62,
    28,
  );
  const liquidMesh = new THREE.Mesh(liquidGeo, liquidMat);
  liquidMesh.position.y = height * 0.34;
  liquidMesh.renderOrder = 5;
  container.add(liquidMesh);

  // White PTFE magnetic stir bar at bottom
  const stirBar = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.045, 0.22, 6, 12),
    mats.teflonWhite,
  );
  stirBar.rotation.z = Math.PI / 2;
  stirBar.position.y = 0.09;
  container.add(stirBar);

  return { container, liquidMat, liquidMesh, stirBar, gradTex, gradMat };
}

/**
 * Creates a composite magnetic stirrer / hotplate base using detailed procedural models.
 */
function buildMagneticStirrer(
  mats: LabMaterialLibrary,
  maxAnisotropy: number,
  trackDispose: <T extends { dispose: () => void }>(obj: T) => T,
): THREE.Group {
  return buildDetailedMagneticStirrer(mats, maxAnisotropy, trackDispose, 1.11);
}

/**
 * Creates a lab retort stand (heavy beveled indigo base + chrome steel rod).
 */
function buildRetortStand(
  mats: LabMaterialLibrary,
  trackDispose: <T extends { dispose: () => void }>(obj: T) => T,
  rodHeight = 3.6,
  xOffset = -1.25,
): THREE.Group {
  return buildDetailedRetortStand(mats, trackDispose, {
    rodHeight,
    xOffset,
    zOffset: -0.35,
    baseWidth: 1.1,
    baseDepth: 1.48,
    rodX: -0.22,
    rodZ: -0.22,
  });
}

/**
 * Creates a dynamic CanvasTexture screen for digital lab instruments (pH, Oscilloscope, Geiger, Conductimeter).
 */
function createDigitalDisplay(
  width: number,
  height: number,
  accentHex: string,
) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  const mat = new THREE.MeshBasicMaterial({ map: tex });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  let lastSig = '';

  const draw = (title: string, mainText: string, subText: string, barRatio = 0.5) => {
    const barQ = Math.round(Math.max(0, Math.min(1, barRatio)) * 500);
    const sig = `${title}|${mainText}|${subText}|${barQ}`;
    if (sig === lastSig) return;
    lastSig = sig;
    ctx.fillStyle = '#071019';
    ctx.fillRect(0, 0, 256, 160);

    // Subtle oscilloscope grid
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.15)';
    ctx.lineWidth = 1;
    for (let x = 32; x < 256; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 160);
      ctx.stroke();
    }
    for (let y = 32; y < 160; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 18px monospace';
    ctx.fillText(title, 16, 30);

    ctx.fillStyle = accentHex;
    ctx.font = '700 42px monospace';
    ctx.fillText(mainText, 16, 92);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '500 18px monospace';
    ctx.fillText(subText, 16, 126);

    // Progress meter bar
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(16, 138, 224, 10);
    ctx.fillStyle = accentHex;
    ctx.fillRect(16, 138, 224 * Math.max(0, Math.min(1, barRatio)), 10);

    tex.needsUpdate = true;
  };

  return { mesh, draw, dispose: () => { tex.dispose(); mat.dispose(); } };
}

/**
 * Builds the 3D apparatus for any of the 11 Algerian curriculum units.
 */
export function createApparatusForUnit(
  unitId: UnitId,
  mats: LabMaterialLibrary,
  maxAnisotropy: number,
  onAssetLoaded?: () => void,
): ApparatusHandle {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  const trackDispose = <T extends { dispose: () => void }>(obj: T): T => {
    disposables.push(obj);
    return obj;
  };

  // Helper to cleanly dispose local geometries, lines, arrows, and tracked materials
  const disposeGroupGeometries = () => {
    disposeApparatusTree(group, disposables);
  };

  if (unitId === '3as-u1-kinetics') {
    return createUnit1Apparatus(mats, maxAnisotropy, onAssetLoaded);
  }

  if (unitId === '3as-u2-mechanics') {
    return createUnit2Apparatus(mats, maxAnisotropy, onAssetLoaded);
  }

  if (unitId === '3as-u3-rc-rl') {
    return createUnit3Apparatus(mats, maxAnisotropy, onAssetLoaded);
  }

  if (unitId === '3as-u4-acids-bases') {
    return createUnit4Apparatus(mats, maxAnisotropy, onAssetLoaded);
  }

  if (unitId === '3as-u5-nuclear') {
    return createUnit5Apparatus(mats);
  }

  // ===========================================================================
  // 2AS UNIT 2: Conductimetric Titration Lab (Burette + Conductimetry Cell)
  // ===========================================================================
  if (unitId === '2as-u2-conductimetry') {
    const stirrer = buildMagneticStirrer(mats, maxAnisotropy, trackDispose);
    group.add(stirrer);

    const initialColor = 0xeef5f8;

    const beaker = buildBeakerGroup(mats, maxAnisotropy, initialColor, 0.56, 1.15);
    beaker.container.position.set(0, 0.4, 0);
    group.add(beaker.container);
    trackDispose(beaker.liquidMat);
    trackDispose(beaker.gradTex);
    trackDispose(beaker.gradMat);

    const stand = buildRetortStand(mats, trackDispose, 3.8, -1.2);
    group.add(stand);

    const clamp2 = buildDetailedBuretteClamp(
      mats,
      trackDispose,
      new THREE.Vector3(-1.42, 2.75, -0.57),
      new THREE.Vector3(0, 2.75, 0),
    );
    group.add(clamp2);

    // Graduated Glass Burette
    const buretteGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.085, 2.1, 20, 1, true),
      mats.glass,
    );
    buretteGlass.position.set(0, 2.95, 0);
    buretteGlass.renderOrder = 10;
    group.add(buretteGlass);

    const buretteRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.088, 0.015, 12, 24),
      mats.glassRim,
    );
    buretteRim.rotation.x = Math.PI / 2;
    buretteRim.position.set(0, 4.0, 0);
    buretteRim.renderOrder = 12;
    group.add(buretteRim);

    const buretteBotRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.086, 0.012, 10, 24),
      mats.glassRim,
    );
    buretteBotRim.rotation.x = Math.PI / 2;
    buretteBotRim.position.set(0, 1.9, 0);
    buretteBotRim.renderOrder = 12;
    group.add(buretteBotRim);

    const buretteGradTex = createBurette50GradTexture(maxAnisotropy);
    const buretteGradMat = new THREE.MeshBasicMaterial({
      map: buretteGradTex,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    trackDispose(buretteGradTex);
    trackDispose(buretteGradMat);
    const buretteGrad = new THREE.Mesh(
      new THREE.CylinderGeometry(0.089, 0.089, 1.9, 18, 1, true),
      buretteGradMat,
    );
    buretteGrad.position.set(0, 2.95, 0);
    buretteGrad.renderOrder = 11;
    group.add(buretteGrad);

    // Tapered nozzle tip
    const nozzle = new THREE.Mesh(
      new THREE.ConeGeometry(0.085, 0.32, 16, 1, true),
      mats.glass,
    );
    nozzle.rotation.x = Math.PI;
    nozzle.position.set(0, 1.74, 0);
    nozzle.renderOrder = 10;
    group.add(nozzle);

    // Detailed Blue Teflon Stopcock valve
    const stopcock = buildDetailedStopcock(mats, trackDispose, 'blue');
    stopcock.position.set(0, 1.88, 0);
    group.add(stopcock);

    // Clear aqueous liquid column inside burette (roughness 0.08, clearcoat 0.9)
    const buretteLiquidMat = new THREE.MeshPhysicalMaterial({
      color: 0xeef5f8,
      transparent: true,
      opacity: 0.65,
      roughness: 0.08,
      clearcoat: 0.9,
      clearcoatRoughness: 0.04,
      ior: 1.333,
      reflectivity: 1.0,
    });
    trackDispose(buretteLiquidMat);
    const buretteLiquid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068, 0.068, 1.9, 16),
      buretteLiquidMat,
    );
    buretteLiquid.position.set(0, 2.9, 0);
    group.add(buretteLiquid);

    const meniscusMat = new THREE.MeshPhysicalMaterial({
      color: 0x0369a1,
      emissive: 0x0369a1,
      emissiveIntensity: 0.28,
      roughness: 0.08,
      clearcoat: 0.9,
      clearcoatRoughness: 0.03,
      reflectivity: 1.0,
      metalness: 0.08,
    });
    trackDispose(meniscusMat);
    const meniscusGroup = new THREE.Group();
    const meniscusTorus = new THREE.Mesh(
      new THREE.TorusGeometry(0.068, 0.014, 12, 28),
      meniscusMat,
    );
    meniscusTorus.rotation.x = Math.PI / 2;
    const meniscusCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.067, 0.067, 0.02, 24),
      meniscusMat,
    );
    meniscusCap.position.y = -0.005;
    meniscusGroup.add(meniscusTorus, meniscusCap);
    meniscusGroup.position.set(0, 3.85, 0);
    meniscusGroup.renderOrder = 12;
    group.add(meniscusGroup);

    // Falling droplet
    const droplet = new THREE.Mesh(
      new THREE.SphereGeometry(0.036, 12, 12),
      buretteLiquidMat,
    );
    droplet.position.set(0, 1.45, 0);
    droplet.visible = false;
    group.add(droplet);

    // Probe dipping into beaker (pH electrode or Platinum conductimetry cell or thermometer)
    const probeHolder = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 1.1, 10),
      mats.darkSteel,
    );
    probeHolder.rotation.z = Math.PI / 2;
    probeHolder.position.set(0.72, 1.75, 0);
    group.add(probeHolder);

    const probeBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.042, 1.25, 16),
      unitId === '2as-u2-conductimetry' ? mats.brushedSteel : mats.matteBlack,
    );
    probeBody.position.set(0.26, 1.28, 0.08);
    group.add(probeBody);

    const probeTip = new THREE.Mesh(
      new THREE.SphereGeometry(0.048, 14, 14),
      mats.brass,
    );
    probeTip.position.set(0.26, 0.65, 0.08);
    group.add(probeTip);

    // High-Detail Slanted Digital Lab Meter beside the stirrer
    const meterConsole = buildDetailedDigitalConsole(mats, trackDispose, {
      width: 1.25,
      height: 0.88,
      depth: 0.78,
      accentMaterial: mats.stirrerTeal,
    });
    meterConsole.group.position.set(1.75, 0, 0.15);
    meterConsole.group.rotation.y = -0.35;

    const accent = '#38BDF8';
    const display = trackDispose(createDigitalDisplay(0.96, 0.56, accent));
    display.mesh.position.set(0, 0, 0.005);
    meterConsole.screenMount.add(display.mesh);
    group.add(meterConsole.group);

    return {
      group,
      defaultCameraPos: new THREE.Vector3(2.4, 2.8, 4.9),
      defaultCameraTarget: new THREE.Vector3(0.25, 1.35, 0),
      loupePos: new THREE.Vector3(0.45, 1.38, 1.85),
      loupeTarget: new THREE.Vector3(0.05, 1.18, 0.0),
      update: (vs, elapsed) => {
        const stirSpd = vs.stirSpeed ?? 2.5;
        beaker.stirBar.rotation.y = elapsed * stirSpd * 3.5;

        const vbRatio = vs.vbRatio ?? 0;
        const gVal = vs.gVal ?? 0;
        const sigmaNorm = vs.sigmaNorm ?? 0.5;
        const colScale = Math.max(0.08, 1 - vbRatio * 0.88);
        buretteLiquid.scale.y = colScale;
        buretteLiquid.position.y = 1.95 + colScale * 0.95;
        meniscusGroup.position.y = 1.95 + colScale * 1.9;

        const dripping = (vs.isDripping ?? 0) > 0.5;
        droplet.visible = dripping;
        stopcock.rotation.z = dripping ? Math.PI / 2 : 0;
        if (dripping) {
          const cycle = (elapsed * 2.4) % 1;
          droplet.position.y = 1.56 - cycle * 0.56;
        }
        display.draw(
          'CONDUCTIMETER',
          `${gVal.toFixed(2)} mS`,
          'CELL K=1.0 cm-1',
          sigmaNorm,
        );
      },
      dispose: disposeGroupGeometries,
    };
  }

  // ===========================================================================
  // 3AS UNIT 6: Esterification Reflux Apparatus (Heating Mantle + Flask + Liebig Condenser)
  // ===========================================================================
  if (unitId === '3as-u6-esterification') {
    const stand = buildRetortStand(mats, trackDispose, 4.2, -1.05);
    group.add(stand);

    // Electric heating mantle
    const mantle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.72, 0.55, 28),
      mats.darkSteel,
    );
    mantle.position.y = 0.275;
    mantle.castShadow = true;
    group.add(mantle);
    group.add(makeContactShadow(mats.contactShadowTexture, 1.05, 0, 0));

    const heaterGlowMat = new THREE.MeshStandardMaterial({
      color: 0xc2410c,
      emissive: 0xb91c1c,
      emissiveIntensity: 0.35,
      roughness: 0.45,
    });
    trackDispose(heaterGlowMat);
    const heaterRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.52, 0.04, 10, 28),
      heaterGlowMat,
    );
    heaterRing.rotation.x = Math.PI / 2;
    heaterRing.position.y = 0.56;
    group.add(heaterRing);

    // Round-bottom borosilicate flask
    const flaskGlass = new THREE.Mesh(
      new THREE.SphereGeometry(0.54, 28, 24),
      mats.glass,
    );
    flaskGlass.position.y = 0.92;
    flaskGlass.renderOrder = 10;
    group.add(flaskGlass);

    const flaskLiquidMat = new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.92,
      roughness: 0.08,
      clearcoat: 0.9,
      clearcoatRoughness: 0.04,
      ior: 1.333,
      reflectivity: 1.0,
    });
    trackDispose(flaskLiquidMat);
    const flaskLiquid = new THREE.Mesh(
      new THREE.SphereGeometry(0.49, 24, 16, 0, Math.PI * 2, Math.PI * 0.42, Math.PI * 0.58),
      flaskLiquidMat,
    );
    flaskLiquid.position.y = 0.92;
    flaskLiquid.renderOrder = 5;
    group.add(flaskLiquid);

    // Vertical Liebig water-jacket condenser (double glass wall with crisp glass rims)
    const innerTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 2.25, 18, 1, true),
      mats.glass,
    );
    innerTube.position.y = 2.55;
    innerTube.renderOrder = 9;
    innerTube.castShadow = true;
    group.add(innerTube);

    const outerJacket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.2, 1.75, 22, 1, true),
      mats.glass,
    );
    outerJacket.position.y = 2.6;
    outerJacket.renderOrder = 11;
    outerJacket.castShadow = true;
    group.add(outerJacket);

    for (const cy of [1.73, 3.47]) {
      const cRim = new THREE.Mesh(
        new THREE.TorusGeometry(0.2, 0.015, 12, 28),
        mats.glassRim,
      );
      cRim.rotation.x = Math.PI / 2;
      cRim.position.y = cy;
      cRim.renderOrder = 12;
      group.add(cRim);
    }

    const coolingWaterMat = new THREE.MeshPhysicalMaterial({
      color: 0xdcebf2,
      transparent: true,
      opacity: 0.28,
      roughness: 0.08,
      clearcoat: 0.9,
      clearcoatRoughness: 0.04,
      ior: 1.333,
      depthWrite: false,
    });
    trackDispose(coolingWaterMat);
    const coolingWater = new THREE.Mesh(
      new THREE.CylinderGeometry(0.185, 0.185, 1.7, 20),
      coolingWaterMat,
    );
    coolingWater.position.y = 2.6;
    coolingWater.renderOrder = 6;
    group.add(coolingWater);

    // Cooling water inlet (bottom) & outlet (top) translucent silicone hoses
    const hoseMat = new THREE.MeshStandardMaterial({
      color: 0x4a7396,
      transparent: true,
      opacity: 0.78,
      roughness: 0.42,
    });
    trackDispose(hoseMat);
    const inletCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.95, 0.25, 0.35),
      new THREE.Vector3(-0.62, 1.25, 0.22),
      new THREE.Vector3(-0.2, 1.85, 0),
    ]);
    const outletCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.2, 3.32, 0),
      new THREE.Vector3(-0.68, 3.1, -0.25),
      new THREE.Vector3(-0.98, 0.25, -0.45),
    ]);
    group.add(
      new THREE.Mesh(new THREE.TubeGeometry(inletCurve, 22, 0.026, 8, false), hoseMat),
      new THREE.Mesh(new THREE.TubeGeometry(outletCurve, 22, 0.026, 8, false), hoseMat),
    );

    const waterFlowRingMat = new THREE.MeshBasicMaterial({
      color: 0xeef5f8,
      transparent: true,
      opacity: 0.65,
    });
    trackDispose(waterFlowRingMat);
    const waterRings: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const r = new THREE.Mesh(
        new THREE.TorusGeometry(0.145, 0.014, 8, 20),
        waterFlowRingMat,
      );
      r.rotation.x = Math.PI / 2;
      group.add(r);
      waterRings.push(r);
    }

    // Dean-Stark side trap (visible/highlighted when water removal is active)
    const trap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.09, 0.75, 16),
      mats.glass,
    );
    trap.position.set(0.58, 1.85, 0);
    trap.renderOrder = 10;
    group.add(trap);

    const trapBridge = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 0.55, 10),
      mats.glass,
    );
    trapBridge.rotation.z = Math.PI / 2;
    trapBridge.position.set(0.3, 2.1, 0);
    group.add(trapBridge);

    // Rising vapor/reflux bubbles
    const bubbles: THREE.Mesh[] = [];
    for (let i = 0; i < 8; i++) {
      const b = new THREE.Mesh(
        new THREE.SphereGeometry(0.035, 8, 8),
        mats.teflonWhite,
      );
      group.add(b);
      bubbles.push(b);
    }

    const colReactant = new THREE.Color(0xeef5f8);
    const colEster = new THREE.Color(0xd9a032);

    return {
      group,
      defaultCameraPos: new THREE.Vector3(2.55, 2.85, 6.05),
      defaultCameraTarget: new THREE.Vector3(0, 1.85, 0),
      loupePos: new THREE.Vector3(0.45, 1.45, 1.85),
      loupeTarget: new THREE.Vector3(0, 1.25, 0),
      update: (vs, elapsed) => {
        const ester = vs.esterRatio ?? 0;
        const heating = vs.heatingOn ?? 0.6;
        const trapOn = (vs.waterRemoval ?? 0) > 0.5;

        flaskLiquidMat.color.copy(colReactant).lerp(colEster, ester);
        heaterGlowMat.emissiveIntensity = 0.15 + heating * 0.65 + Math.sin(elapsed * 4) * 0.08;
        trap.visible = trapOn;
        trapBridge.visible = trapOn;

        // Animate cooling water rising upward inside the Liebig condenser jacket
        for (let i = 0; i < waterRings.length; i++) {
          const ph = (elapsed * 0.65 + i / waterRings.length) % 1;
          waterRings[i].position.y = 1.82 + ph * 1.56;
        }

        for (let i = 0; i < bubbles.length; i++) {
          const phase = (elapsed * (0.45 + heating * 0.65) + i / bubbles.length) % 1;
          bubbles[i].position.set(
            Math.sin(i * 2.3 + elapsed * 2) * 0.12,
            0.78 + phase * 1.7,
            Math.cos(i * 1.9) * 0.08,
          );
          bubbles[i].scale.setScalar(0.6 + (1 - phase) * 0.6);
        }
      },
      dispose: disposeGroupGeometries,
    };
  }

  // ===========================================================================
  // 2AS UNIT 1: Inclined Track + Blender Helical Spring GLB + Sliding Block
  // ===========================================================================
  if (unitId === '2as-u1-work-energy') {
    const pivotBase = new THREE.Mesh(
      new THREE.BoxGeometry(0.85, 0.18, 0.95),
      mats.darkSteel,
    );
    pivotBase.position.set(-1.6, 0.09, 0);
    group.add(pivotBase);
    group.add(makeContactShadow(mats.contactShadowTexture, 2.2, 0, 0));

    // Tilting rail assembly pivoted at (-1.6, 0.22, 0)
    const inclinePivot = new THREE.Group();
    inclinePivot.position.set(-1.6, 0.22, 0);
    group.add(inclinePivot);

    const trackLen = 3.85;
    const procTrack = new THREE.Mesh(
      new THREE.BoxGeometry(trackLen, 0.1, 0.68),
      mats.brushedSteel,
    );
    procTrack.position.set(trackLen / 2, 0, 0);
    procTrack.castShadow = true;
    procTrack.receiveShadow = true;
    inclinePivot.add(procTrack);

    const procStop = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.52, 0.68),
      mats.darkSteel,
    );
    procStop.position.set(0.06, 0.26, 0);
    inclinePivot.add(procStop);

    const springPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 120; i++) {
      const a = (i / 120) * Math.PI * 2 * 9;
      springPts.push(
        new THREE.Vector3((i / 120) * 0.95, Math.cos(a) * 0.125, Math.sin(a) * 0.125),
      );
    }
    const procSpring = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(springPts), 100, 0.022, 8, false),
      mats.brushedSteel,
    );
    procSpring.position.set(0.12, 0.25, 0);
    inclinePivot.add(procSpring);

    const procBlock = new THREE.Mesh(
      new THREE.BoxGeometry(0.44, 0.32, 0.42),
      mats.brass,
    );
    procBlock.position.set(1.28, 0.21, 0);
    procBlock.castShadow = true;
    procBlock.userData = { isSpringBlock: true };
    inclinePivot.add(procBlock);

    // Optical photogate sensor arch along the track with live LED
    const gate = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.03, 10, 24, Math.PI),
      mats.anodizedBlue,
    );
    gate.rotation.y = Math.PI / 2;
    gate.position.set(2.15, 0.05, 0);
    inclinePivot.add(gate);

    const gateLedMat = trackDispose(
      new THREE.MeshStandardMaterial({
        color: 0x334155,
        emissive: 0x10b981,
        emissiveIntensity: 0.1,
      }),
    );
    const gateLed = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 12), gateLedMat);
    gateLed.position.set(2.15, 0.49, 0);
    inclinePivot.add(gateLed);

    let glbRoot: THREE.Group | null = null;
    let glbSpring: THREE.Object3D | null = null;
    let glbBlock: THREE.Object3D | null = null;
    let glbGrip: THREE.Object3D | null = null;
    let isDisposedSpring = false;
    let draggingBlock = false;
    let dragCompressRatio = 0;

    const loader = createConfiguredGltfLoader();
    loader.load(
      mechanicsLabUrl,
      (gltf) => {
        if (isDisposedSpring) {
          disposeGlbScene(gltf.scene);
          return;
        }
        glbRoot = gltf.scene;
        const springParts: THREE.Object3D[] = [];
        glbRoot.traverse((obj) => {
          const n = obj.name;
          if (!n) return;
          if (n.startsWith('SpringRig_')) {
            springParts.push(obj);
          } else if (obj instanceof THREE.Mesh) {
            obj.visible = false;
          }
        });
        for (const p of springParts) {
          inclinePivot.add(p);
          if (p.name.startsWith('SpringRig_Helix_Coil')) {
            glbSpring = p;
          } else if (p.name === 'SpringRig_Slider_Block') {
            glbBlock = p;
            p.traverse((c) => {
              c.userData = { isSpringBlock: true };
            });
          } else if (p.name === 'SpringRig_Block_Grip') {
            glbGrip = p;
            p.traverse((c) => {
              c.userData = { isSpringBlock: true };
            });
          }
        }
        if (glbSpring && glbBlock) {
          procTrack.visible = false;
          procStop.visible = false;
          procSpring.visible = false;
          procBlock.visible = false;
        }
        onAssetLoaded?.();
      },
      undefined,
      () => {
        // fallback cleanly keeps procedural spring active
      },
    );

    return {
      group,
      defaultCameraPos: new THREE.Vector3(0.4, 2.2, 4.9),
      defaultCameraTarget: new THREE.Vector3(0.1, 0.85, 0),
      loupePos: new THREE.Vector3(-0.9, 0.8, 1.8),
      loupeTarget: new THREE.Vector3(-1.0, 0.5, 0),
      getInteractiveCursor: (hitObj) =>
        hitObj.userData?.isSpringBlock ? 'grab' : null,
      beginDrag: (hitObj) => {
        if (!hitObj.userData?.isSpringBlock) return null;
        draggingBlock = true;
        return {
          kind: 'setSpringCompression',
          planeMode: 'horizontal',
          targetPos: [-0.95, 0.3, 0],
          dropRadius: 3.5,
          continuous: true,
          hintAr: 'اسحب الكتلة يميناً أو يساراً لضغط النابض يدوياً',
          dropHintAr: 'اسحب الكتلة لضغط النابض',
          onMove: (pt) => {
            const localX = Math.max(0.55, Math.min(1.45, pt.x + 1.6));
            dragCompressRatio = Math.max(0, Math.min(1, (1.3 - localX) / 0.72));
            const sScale = Math.max(0.35, 1 - dragCompressRatio * 0.58);
            const bX = 0.12 + sScale * 0.95 + 0.22;
            if (glbSpring) glbSpring.scale.x = sScale;
            if (glbBlock) glbBlock.position.x = bX;
            if (glbGrip) glbGrip.position.x = bX;
            procSpring.scale.x = sScale;
            procBlock.position.x = bX;
          },
          onLiveDragValue: () => +(0.04 + dragCompressRatio * 0.36).toFixed(2),
          onEnd: () => {
            draggingBlock = false;
          },
        };
      },
      update: (vs) => {
        const angleRad = ((vs.angleDeg ?? 15) * Math.PI) / 180;
        inclinePivot.rotation.z = angleRad;
        if (draggingBlock) return;

        const comp = vs.springCompressionRatio ?? 0;
        const sNorm = vs.sNorm ?? 0;
        const springScale = Math.max(0.35, 1 - comp * 0.58);
        const blockX = Math.min(
          trackLen - 0.25,
          0.12 + springScale * 0.95 + 0.22 + sNorm * 2.15,
        );

        procSpring.scale.x = springScale;
        procBlock.position.x = blockX;
        if (glbSpring) glbSpring.scale.x = springScale;
        if (glbBlock) glbBlock.position.x = blockX;
        if (glbGrip) glbGrip.position.x = blockX;

        const gateHit = Math.abs(blockX - 2.15) < 0.26;
        gateLedMat.color.setHex(gateHit ? 0x10b981 : 0x334155);
        gateLedMat.emissiveIntensity = gateHit ? 2.4 : 0.1;
      },
      dispose: () => {
        isDisposedSpring = true;
        if (glbRoot) disposeGlbScene(glbRoot);
        disposeGroupGeometries();
      },
    };
  }

  // ===========================================================================
  // 2AS UNIT 3: Magnetic Field (Straight Wire / Flat Coil / Long Solenoid + 3D Compass)
  // ===========================================================================
  if (unitId === '2as-u3-magnetic-field') {
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 0.14, 1.9),
      mats.matteBlack,
    );
    base.position.y = 0.07;
    base.receiveShadow = true;
    group.add(base);
    group.add(makeContactShadow(mats.contactShadowTexture, 2.2, 0, 0));

    // --- Group A: Long Solenoid (sourceType === 2) ---
    const solenoidGroup = new THREE.Group();
    const former = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, 2.1, 28, 1, true),
      mats.glass,
    );
    former.rotation.z = Math.PI / 2;
    former.position.y = 0.72;
    former.renderOrder = 10;
    solenoidGroup.add(former);

    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 220; i++) {
      const a = (i / 220) * Math.PI * 2 * 16;
      const x = -1.0 + (i / 220) * 2.0;
      pts.push(new THREE.Vector3(x, 0.72 + Math.cos(a) * 0.45, Math.sin(a) * 0.45));
    }
    const coil = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 180, 0.025, 8, false),
      mats.copper,
    );
    solenoidGroup.add(coil);

    for (const sx of [-0.95, 0.95]) {
      const support = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.45, 0.5),
        mats.darkSteel,
      );
      support.position.set(sx, 0.34, 0);
      solenoidGroup.add(support);
    }

    const fluxArrows: THREE.ArrowHelper[] = [];
    for (const fy of [-0.14, 0, 0.14]) {
      const arr = new THREE.ArrowHelper(
        new THREE.Vector3(1, 0, 0),
        new THREE.Vector3(-1.35, 0.72 + fy, 0),
        2.7,
        0x2563eb,
        0.24,
        0.12,
      );
      solenoidGroup.add(arr);
      fluxArrows.push(arr);
    }
    group.add(solenoidGroup);

    // --- Group B: Straight Vertical Conductor Wire + Concentric Circular Field Rings (sourceType === 0) ---
    const wireGroup = new THREE.Group();
    wireGroup.visible = false;
    const acrylicPlate = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.06, 1.6),
      mats.glass,
    );
    acrylicPlate.position.y = 0.72;
    acrylicPlate.renderOrder = 9;
    wireGroup.add(acrylicPlate);

    const verticalWire = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 2.2, 16),
      mats.copper,
    );
    verticalWire.position.y = 1.15;
    wireGroup.add(verticalWire);

    const wireFieldMat = new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      emissive: 0x1e40af,
      emissiveIntensity: 0.22,
      transparent: true,
      opacity: 0.72,
    });
    trackDispose(wireFieldMat);
    for (const rad of [0.35, 0.62, 0.9]) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(rad, 0.018, 10, 36),
        wireFieldMat,
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.78;
      wireGroup.add(ring);
    }
    group.add(wireGroup);

    // --- Group C: Flat Circular Coil + Dipole Field Loops (sourceType === 1) ---
    const flatCoilGroup = new THREE.Group();
    flatCoilGroup.visible = false;
    const flatRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.065, 16, 40),
      mats.copper,
    );
    flatRing.position.y = 0.88;
    flatRing.rotation.y = Math.PI / 2;
    flatCoilGroup.add(flatRing);

    const flatFluxArrow = new THREE.ArrowHelper(
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(-0.95, 0.88, 0),
      1.9,
      0x2563eb,
      0.24,
      0.12,
    );
    flatCoilGroup.add(flatFluxArrow);
    for (const fy of [-0.36, 0.36]) {
      const loop = new THREE.Mesh(
        new THREE.TorusGeometry(0.42, 0.015, 8, 28),
        wireFieldMat,
      );
      loop.position.set(0, 0.88 + fy, 0);
      loop.rotation.x = Math.PI / 2;
      flatCoilGroup.add(loop);
    }
    group.add(flatCoilGroup);

    // Brass Magnetic Compass Needle (rotates freely in 3D space)
    const compassGroup = new THREE.Group();
    compassGroup.position.set(1.5, 0.22, 0.55);
    const compassCase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.34, 0.12, 24),
      mats.brass,
    );
    compassGroup.add(compassCase);

    const needleGroup = new THREE.Group();
    needleGroup.position.y = 0.09;
    const northMat = new THREE.MeshStandardMaterial({ color: 0xc53030, roughness: 0.35 });
    trackDispose(northMat);
    const northHalf = new THREE.Mesh(
      new THREE.ConeGeometry(0.048, 0.26, 8),
      northMat,
    );
    northHalf.rotation.z = -Math.PI / 2;
    northHalf.position.x = 0.13;
    const southHalf = new THREE.Mesh(
      new THREE.ConeGeometry(0.048, 0.26, 8),
      mats.ceramicWhite,
    );
    southHalf.rotation.z = Math.PI / 2;
    southHalf.position.x = -0.13;
    needleGroup.add(northHalf, southHalf);
    compassGroup.add(needleGroup);
    group.add(compassGroup);

    const tmpMagDir = new THREE.Vector3(1, 0, 0);

    return {
      group,
      defaultCameraPos: new THREE.Vector3(1.9, 2.35, 4.45),
      defaultCameraTarget: new THREE.Vector3(0.15, 0.72, 0.1),
      loupePos: new THREE.Vector3(1.5, 1.35, 1.35),
      loupeTarget: new THREE.Vector3(1.5, 0.28, 0.55),
      update: (vs) => {
        const strength = vs.fieldStrengthNorm ?? 0.5;
        const polarity = (vs.polarity ?? 1) >= 0 ? 1 : -1;
        const defl = vs.deflectionRad ?? 0;
        const sourceType = Math.round(vs.sourceType ?? 2);

        wireGroup.visible = sourceType === 0;
        flatCoilGroup.visible = sourceType === 1;
        solenoidGroup.visible = sourceType === 2;
        tmpMagDir.set(polarity, 0, 0);

        if (sourceType === 0) {
          compassGroup.position.set(0.62, 0.81, 0);
          needleGroup.rotation.y = polarity > 0 ? Math.PI / 2 : -Math.PI / 2;
        } else if (sourceType === 1) {
          compassGroup.position.set(0, 0.82, 0);
          needleGroup.rotation.y = defl;
          flatFluxArrow.setDirection(tmpMagDir);
          flatFluxArrow.position.x = polarity > 0 ? -0.95 : 0.95;
        } else {
          compassGroup.position.set(1.5, 0.22, 0.55);
          needleGroup.rotation.y = defl;
        }

        wireFieldMat.opacity = 0.18 + strength * 0.75;
        for (const arr of fluxArrows) {
          arr.visible = strength > 0.03;
          arr.setDirection(tmpMagDir);
          arr.position.x = polarity > 0 ? -1.35 : 1.35;
          arr.setLength(1.6 + strength * 1.2, 0.22, 0.11);
        }
      },
      dispose: disposeGroupGeometries,
    };
  }

  // ===========================================================================
  // 1AS UNIT 1: Curved Motion (Stroboscopic Projectile OR Uniform Circular Motion + v & Δv)
  // ===========================================================================
  if (unitId === '1as-u1-curved-motion') {
    const benchBar = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 0.1, 2.5),
      mats.matteBlack,
    );
    benchBar.position.set(0.1, 0.05, 0);
    benchBar.receiveShadow = true;
    group.add(benchBar);
    group.add(makeContactShadow(mats.contactShadowTexture, 2.5, 0.1, 0));

    // --- Mode 0: Projectile Cannon & Parabolic Ghosts ---
    const projGroup = new THREE.Group();
    const cannonBase = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.6, 0.55),
      mats.darkSteel,
    );
    cannonBase.position.set(-1.85, 0.35, 0);
    projGroup.add(cannonBase);

    const barrelGroup = new THREE.Group();
    barrelGroup.position.set(-1.85, 0.68, 0);
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.1, 0.65, 16),
      mats.anodizedBlue,
    );
    barrel.rotation.z = -Math.PI / 2;
    barrel.position.x = 0.25;
    barrelGroup.add(barrel);
    projGroup.add(barrelGroup);

    const ghostMat = new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      emissive: 0x1e40af,
      emissiveIntensity: 0.15,
      transparent: true,
      opacity: 0.55,
      roughness: 0.35,
    });
    trackDispose(ghostMat);
    const ghosts: THREE.Mesh[] = [];
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 12), ghostMat);
      projGroup.add(m);
      ghosts.push(m);
    }
    group.add(projGroup);

    // --- Mode 1: Circular Motion Table (Orbit ring + center pivot + 12 stroboscopic markers) ---
    const circGroup = new THREE.Group();
    circGroup.visible = false;
    const circRadius = 1.15;
    const orbitRing = new THREE.Mesh(
      new THREE.TorusGeometry(circRadius, 0.02, 10, 48),
      ghostMat,
    );
    orbitRing.rotation.x = Math.PI / 2;
    orbitRing.position.set(0.1, 0.16, 0);
    circGroup.add(orbitRing);

    const centerPivot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.09, 0.22, 16),
      mats.brass,
    );
    centerPivot.position.set(0.1, 0.18, 0);
    circGroup.add(centerPivot);

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const mk = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 10), ghostMat);
      mk.position.set(
        0.1 + Math.cos(a) * circRadius,
        0.18,
        Math.sin(a) * circRadius,
      );
      circGroup.add(mk);
    }

    const tetherGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0.1, 0.22, 0),
      new THREE.Vector3(0.1 + circRadius, 0.22, 0),
    ]);
    const tetherMat = new THREE.LineBasicMaterial({ color: 0xb45309 });
    trackDispose(tetherGeo);
    trackDispose(tetherMat);
    const tetherLine = new THREE.Line(tetherGeo, tetherMat);
    circGroup.add(tetherLine);
    group.add(circGroup);

    // Active sphere + velocity vector v + delta-v vector
    const ballGroup = new THREE.Group();
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 18, 18),
      mats.brass,
    );
    ball.castShadow = true;
    ballGroup.add(ball);

    const velArrow = new THREE.ArrowHelper(
      new THREE.Vector3(1, 0.6, 0).normalize(),
      new THREE.Vector3(0, 0, 0),
      0.7,
      0x1d4ed8,
      0.16,
      0.09,
    );
    const dvArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, -1, 0),
      new THREE.Vector3(0, 0, 0),
      0.55,
      0xc53030,
      0.14,
      0.08,
    );
    ballGroup.add(velArrow, dvArrow);
    group.add(ballGroup);

    const loupePos = new THREE.Vector3(0.2, 1.8, 2.3);
    const loupeTarget = new THREE.Vector3(0.2, 1.4, 0);
    const tmpTanDir = new THREE.Vector3();
    const tmpCenDir = new THREE.Vector3();
    const tmpVVec = new THREE.Vector3();
    const vecDownAxis = new THREE.Vector3(0, -1, 0);

    return {
      group,
      defaultCameraPos: new THREE.Vector3(0.3, 2.55, 5.15),
      defaultCameraTarget: new THREE.Vector3(0.1, 0.85, 0),
      loupePos,
      loupeTarget,
      update: (vs) => {
        const isCircular = Math.round(vs.motionType ?? 0) === 1;
        projGroup.visible = !isCircular;
        circGroup.visible = isCircular;

        if (isCircular) {
          const theta = vs.thetaRad ?? 0;
          const bx = 0.1 + Math.cos(theta) * circRadius;
          const bz = Math.sin(theta) * circRadius;
          const by = 0.22;
          ballGroup.position.set(bx, by, bz);
          loupeTarget.set(bx, by, bz);
          loupePos.set(bx + 0.3, by + 1.35, bz + 1.35);

          const posAttr = tetherGeo.getAttribute('position') as THREE.BufferAttribute;
          posAttr.setXYZ(0, 0.1, 0.22, 0);
          posAttr.setXYZ(1, bx, 0.22, bz);
          posAttr.needsUpdate = true;

          // Tangent velocity vector v
          tmpTanDir.set(-Math.sin(theta), 0, Math.cos(theta)).normalize();
          velArrow.setDirection(tmpTanDir);
          velArrow.setLength(0.75 + (vs.vNorm ?? 0.5) * 0.35, 0.16, 0.09);

          // Centripetal Delta-v arrow pointing strictly toward center (0.1, 0.22, 0)
          tmpCenDir.set(0.1 - bx, 0, -bz).normalize();
          dvArrow.setDirection(tmpCenDir);
          dvArrow.setLength(0.62, 0.15, 0.085);
          return;
        }

        const angleRad = ((vs.angleDeg ?? 45) * Math.PI) / 180;
        const h0Norm = vs.h0Norm ?? 0.2;
        const xNorm = vs.xNorm ?? 0;
        const yNorm = vs.yNorm ?? 0;

        const yStart = 0.2 + h0Norm * 0.85;
        cannonBase.scale.y = Math.max(0.4, yStart / 0.55);
        cannonBase.position.y = yStart * 0.5;
        barrelGroup.position.y = yStart;
        barrelGroup.rotation.z = angleRad;

        const spanX = 3.7;
        const maxH = 1.95;

        const bx = -1.65 + xNorm * spanX;
        const by = 0.16 + yNorm * maxH;
        ballGroup.position.set(bx, by, 0);
        loupeTarget.set(bx, by, 0);
        loupePos.set(bx + 0.15, by + 0.2, 1.9);

        const vx = Math.max(0.15, vs.vxNorm ?? 0.6);
        const vy = vs.vyNorm ?? 0;
        tmpVVec.set(vx, vy, 0);
        const vLen = Math.min(1.05, Math.max(0.35, tmpVVec.length() * 0.95));
        velArrow.setDirection(tmpVVec.normalize());
        velArrow.setLength(vLen, 0.16, 0.09);

        dvArrow.setDirection(vecDownAxis);
        dvArrow.setLength(0.55, 0.14, 0.08);

        for (let i = 0; i < ghosts.length; i++) {
          const u = i / (ghosts.length - 1);
          const gx = -1.65 + u * spanX;
          const gy =
            (1 - u) * yStart +
            4 * u * (1 - u) * (maxH * 0.72) +
            0.16 * u;
          ghosts[i].position.set(gx, gy, 0);
        }
      },
      dispose: disposeGroupGeometries,
    };
  }

  // ===========================================================================
  // 1AS UNIT 2: Snell-Descartes Optical Bench (Blender GLB + Fresnel Glass + Drag-to-Rotate Laser)
  // ===========================================================================
  const discTex = createProtractorTexture(maxAnisotropy);
  const discMat = new THREE.MeshStandardMaterial({
    map: discTex,
    roughness: 0.45,
    metalness: 0.12,
  });
  trackDispose(discTex);
  trackDispose(discMat);

  const protractorDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(1.75, 1.80, 0.11, 48),
    [mats.darkSteel, discMat, mats.darkSteel],
  );
  protractorDisc.position.y = 0.06;
  // CylinderGeometry top-cap UV places canvas +Y along +Z; keep 0° normal strictly along Z-axis
  protractorDisc.rotation.y = Math.PI / 2;
  protractorDisc.receiveShadow = true;
  group.add(protractorDisc);
  group.add(makeContactShadow(mats.contactShadowTexture, 2.05, 0, 0));

  // Glass / Plexiglas Hemicylinder (Fresnel Optical Glass occupying z >= 0)
  const hemiShape = new THREE.Shape();
  hemiShape.absarc(0, 0, 0.92, 0, Math.PI, false);
  hemiShape.closePath();
  const hemiGeo = new THREE.ExtrudeGeometry(hemiShape, {
    depth: 0.42,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 3,
    curveSegments: 36,
  });
  const hemiMat = mats.opticalGlass.clone();
  trackDispose(hemiMat);
  const hemiMesh = new THREE.Mesh(hemiGeo, hemiMat);
  hemiMesh.rotation.x = Math.PI / 2;
  hemiMesh.position.set(0, 0.56, 0);
  hemiMesh.renderOrder = 10;
  group.add(hemiMesh);

  // Articulated Laser Diode Emitter Pivot (origin at (0, 0, 0) so rotating Y orbits laser on r=1.48)
  const laserPivot = new THREE.Group();
  const procLaserGroup = new THREE.Group();
  procLaserGroup.position.set(0, 0.34, 0);
  const laserBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.09, 0.52, 16),
    mats.anodizedBlue,
  );
  laserBody.rotation.x = Math.PI / 2;
  laserBody.position.set(0, 0, -1.52);
  laserBody.userData = { isOpticsLaser: true };
  procLaserGroup.add(laserBody);

  const laserTip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.06, 0.1, 14),
    mats.brass,
  );
  laserTip.rotation.x = Math.PI / 2;
  laserTip.position.set(0, 0, -1.24);
  laserTip.userData = { isOpticsLaser: true };
  procLaserGroup.add(laserTip);
  laserPivot.add(procLaserGroup);
  group.add(laserPivot);

  let opticsGlbRoot: THREE.Group | null = null;
  let isDisposedOptics = false;
  let isDraggingLaser = false;
  let draggedAngleDeg = 35;

  const opticsLoader = createConfiguredGltfLoader();
  opticsLoader.load(
    opticsLabUrl,
    (gltf) => {
      if (isDisposedOptics) {
        disposeGlbScene(gltf.scene);
        return;
      }
      opticsGlbRoot = gltf.scene;
      const laserParts: THREE.Object3D[] = [];
      opticsGlbRoot.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const mat = obj.material as THREE.Material;
          if (mat && (mat.name === 'Optical_Glass' || mat.name === 'Borosilicate_Glass')) {
            tuneGlbGlassAndLiquidMaterial(mat, mats.isSoftwareGl, 'glass');
          }
        }
        if (obj.name.startsWith('Laser_')) {
          laserParts.push(obj);
        }
      });
      group.add(opticsGlbRoot);
      if (laserParts.length > 0) {
        procLaserGroup.visible = false;
        for (const lp of laserParts) {
          lp.traverse((c) => {
            c.userData = { isOpticsLaser: true };
          });
          laserPivot.add(lp);
        }
      }
      onAssetLoaded?.();
    },
    undefined,
    () => {
      // keep fallback procedural laser active if load skipped
    },
  );

  // Coherent laser beams (incident, refracted, reflected)
  const makeBeam = (hex: number, opacity = 0.95) => {
    const mat = new THREE.MeshBasicMaterial({
      color: hex,
      transparent: true,
      opacity,
    });
    trackDispose(mat);
    const geo = new THREE.CylinderGeometry(0.02, 0.02, 1.55, 10);
    geo.translate(0, 0.775, 0);
    geo.rotateX(Math.PI / 2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, 0.34, 0);
    mesh.renderOrder = 12;
    return { mesh, mat };
  };

  const incidentBeam = makeBeam(0xef4444, 0.98);
  const refractedBeam = makeBeam(0xef4444, 0.92);
  const reflectedBeam = makeBeam(0xf97316, 0.38);
  group.add(incidentBeam.mesh, refractedBeam.mesh, reflectedBeam.mesh);

  // Incidence point glowing spot
  const spotMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  trackDispose(spotMat);
  const hitSpot = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 12), spotMat);
  hitSpot.position.set(0, 0.34, 0);
  group.add(hitSpot);

  const applyLaserVisual = (i1: number, i2: number, isTIR: boolean) => {
    laserPivot.rotation.y = i1;
    incidentBeam.mesh.rotation.y = Math.PI + i1;
    refractedBeam.mesh.visible = !isTIR;
    refractedBeam.mesh.rotation.y = i2;
    reflectedBeam.mesh.rotation.y = Math.PI - i1;
    reflectedBeam.mat.opacity = isTIR ? 0.98 : 0.32;
    reflectedBeam.mat.color.setHex(isTIR ? 0xdc2626 : 0xea580c);
  };

  return {
    group,
    defaultCameraPos: new THREE.Vector3(0.0, 3.6, 3.3),
    defaultCameraTarget: new THREE.Vector3(0, 0.25, 0.1),
    loupePos: new THREE.Vector3(0.0, 1.9, 0.85),
    loupeTarget: new THREE.Vector3(0, 0.34, 0),
    getInteractiveCursor: (hitObj) =>
      hitObj.userData?.isOpticsLaser ? 'grab' : null,
    beginDrag: (hitObj) => {
      if (!hitObj.userData?.isOpticsLaser) return null;
      isDraggingLaser = true;
      return {
        kind: 'setLaserAngle',
        planeMode: 'horizontal',
        targetPos: [0, 0.34, 0],
        dropRadius: 4.0,
        continuous: true,
        hintAr: 'اسحب الليزر حول القرص المدرّج لتغيير زاوية الورود i₁',
        dropHintAr: 'حرّك الليزر لضبط زاوية الورود',
        onMove: (pt) => {
          const rad = Math.max(0, Math.min((85 * Math.PI) / 180, Math.atan2(-pt.x, -pt.z)));
          draggedAngleDeg = Math.round((rad * 180) / Math.PI);
          laserPivot.rotation.y = rad;
          incidentBeam.mesh.rotation.y = Math.PI + rad;
          reflectedBeam.mesh.rotation.y = Math.PI - rad;
        },
        onLiveDragValue: () => draggedAngleDeg,
        onEnd: () => {
          isDraggingLaser = false;
        },
      };
    },
    update: (vs) => {
      const i1 = vs.i1Rad ?? 0.6;
      const i2 = vs.i2Rad ?? 0.38;
      const isTIR = (vs.isTIR ?? 0) > 0.5;
      const n1 = vs.n1 ?? 1.0;
      const n2 = vs.n2 ?? 1.48;

      const isWater = (n2 > 1.2 && n2 <= 1.38) || (n1 > 1.2 && n1 <= 1.38);
      hemiMat.color.setHex(isWater ? 0xdcebf2 : 0xffffff);
      hemiMat.opacity = mats.isSoftwareGl ? (isWater ? 0.36 : 0.42) : 1.0;

      if (!isDraggingLaser) {
        applyLaserVisual(i1, i2, isTIR);
      }
    },
    dispose: () => {
      isDisposedOptics = true;
      if (opticsGlbRoot) disposeGlbScene(opticsGlbRoot);
      disposeGroupGeometries();
    },
  };
}

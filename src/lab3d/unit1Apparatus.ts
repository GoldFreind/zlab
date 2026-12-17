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
  buildDetailedReagentBottle,
  buildDetailedRetortStand,
  buildDetailedStopcock,
  createBurette50GradTexture,
  createRoundedBoxGeo,
} from './detailedModels';
import { ApparatusHandle } from './apparatusFactory';
import {
  PIPETTE_STAND_POS,
  computeBuretteZeroingState,
  computeCupToFlaskState,
  computeCupToIceState,
  computePipetteDistributionState,
} from '../physics/titrationAnimation';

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
 * Creates a conical Erlenmeyer flask (LatheGeometry, IOR 1.48 glass) with liquid,
 * spinning magnetic stir bar, flared rim, and animated liquid vortex funnel.
 */
function buildErlenmeyerWithVortex(
  mats: LabMaterialLibrary,
  initialHex: number,
  scale = 1.0,
) {
  const group = new THREE.Group();

  // Authentic Erlenmeyer flask glass profile with smooth lower shoulder and flared lip
  const flaskPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.49 * scale, 0.0),
    new THREE.Vector2(0.54 * scale, 0.09 * scale),
    new THREE.Vector2(0.51 * scale, 0.2 * scale),
    new THREE.Vector2(0.19 * scale, 0.78 * scale),
    new THREE.Vector2(0.175 * scale, 0.88 * scale),
    new THREE.Vector2(0.175 * scale, 1.13 * scale),
    new THREE.Vector2(0.23 * scale, 1.19 * scale),
  ];
  const glassMesh = new THREE.Mesh(
    new THREE.LatheGeometry(flaskPts, 32),
    mats.glass,
  );
  glassMesh.renderOrder = 10;
  glassMesh.castShadow = true;
  group.add(glassMesh);

  // Crisp high-gloss glass lip, shoulder, and base edge rings
  const neckRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.224 * scale, 0.017 * scale, 12, 32),
    mats.glassRim,
  );
  neckRim.rotation.x = Math.PI / 2;
  neckRim.position.y = 1.19 * scale;
  neckRim.renderOrder = 12;
  group.add(neckRim);

  const shoulderRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.184 * scale, 0.011 * scale, 10, 28),
    mats.glassRim,
  );
  shoulderRim.rotation.x = Math.PI / 2;
  shoulderRim.position.y = 0.84 * scale;
  group.add(shoulderRim);

  const baseRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.505 * scale, 0.016 * scale, 12, 32),
    mats.glassRim,
  );
  baseRim.rotation.x = Math.PI / 2;
  baseRim.position.y = 0.016 * scale;
  group.add(baseRim);

  // Conical liquid body matching the lower Erlenmeyer geometry
  const liquidMat = new THREE.MeshPhysicalMaterial({
    color: initialHex,
    roughness: 0.08,
    metalness: 0.0,
    reflectivity: 1.0,
    ior: 1.333,
    transparent: true,
    opacity: 0.92,
    clearcoat: 0.9,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.35,
  });
  const liqPts = [
    new THREE.Vector2(0.0, 0.025 * scale),
    new THREE.Vector2(0.46 * scale, 0.025 * scale),
    new THREE.Vector2(0.49 * scale, 0.09 * scale),
    new THREE.Vector2(0.325 * scale, 0.44 * scale),
    new THREE.Vector2(0.0, 0.44 * scale),
  ];
  const liquidMesh = new THREE.Mesh(
    new THREE.LatheGeometry(liqPts, 28),
    liquidMat,
  );
  liquidMesh.renderOrder = 5;
  group.add(liquidMesh);

  // Glossy liquid meniscus rim highlight at top of Erlenmeyer solution
  const erlenMeniscusRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.322 * scale, 0.012 * scale, 10, 28),
    mats.glassRim,
  );
  erlenMeniscusRim.rotation.x = Math.PI / 2;
  erlenMeniscusRim.position.y = 0.44 * scale;
  erlenMeniscusRim.renderOrder = 7;
  group.add(erlenMeniscusRim);

  // Animated spinning liquid vortex funnel at the meniscus
  const vortexGroup = new THREE.Group();
  vortexGroup.position.y = 0.44 * scale;
  const vortexMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.34,
    roughness: 0.05,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const vortexCone = new THREE.Mesh(
    new THREE.ConeGeometry(0.15 * scale, 0.24 * scale, 20, 1, true),
    vortexMat,
  );
  vortexCone.rotation.x = Math.PI;
  vortexCone.position.y = -0.11 * scale;
  vortexCone.renderOrder = 7;
  vortexGroup.add(vortexCone);

  const swirlRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.22 * scale, 0.012 * scale, 8, 28, Math.PI * 1.45),
    vortexMat,
  );
  swirlRing.rotation.x = Math.PI / 2;
  swirlRing.position.y = 0.005 * scale;
  swirlRing.renderOrder = 8;
  vortexGroup.add(swirlRing);
  group.add(vortexGroup);

  // Spinning white PTFE stir bar
  const stirBar = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.036 * scale, 0.19 * scale, 6, 12),
    mats.teflonWhite,
  );
  stirBar.rotation.z = Math.PI / 2;
  stirBar.position.y = 0.075 * scale;
  group.add(stirBar);

  return { group, liquidMat, vortexGroup, stirBar, vortexMat };
}

/**
 * Builds the complete 4-method Unit 1 3D Laboratory Apparatus:
 * - Method 0: Colorimetric Titration (detailed stirrer, 50mL burette + blue Teflon stopcock + waste beaker +
 *             Erlenmeyer with vortex + ice bath with thermometer + Main Beaker pouring into 10 numbered
 *             sample beakers (#1..#10 in 2 rows of 5) + amber starch dropper)
 * - Method 1: Conductimetry (beaker + detailed stirrer + platinum cell + coax cable + slanted conductimeter)
 * - Method 2: Gas Pressure (sealed Erlenmeyer on stirrer + Mg ribbon + rising H2 bubbles + hose + digital manometer)
 * - Method 3: Gas Volume (sealed Erlenmeyer on stirrer + delivery tube + pneumatic water trough + inverted 200mL
 *             graduated cylinder displacing water downward + digital stopwatch/volume analyzer)
 */
export function createUnit1Apparatus(
  mats: LabMaterialLibrary,
  maxAnisotropy: number,
): ApparatusHandle {
  const root = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  // ===========================================================================
  // SUB-SCENE 0: COLORIMETRIC TITRATION BENCH
  // ===========================================================================
  const titrationScene = new THREE.Group();
  root.add(titrationScene);

  // 1. Detailed Magnetic Stirrer + Conical Erlenmeyer Flask with Vortex (Center Station at x=0, z=0)
  const stirrer0 = buildDetailedMagneticStirrer(mats, maxAnisotropy, track, 1.0);
  stirrer0.position.set(0.0, 0, 0.0);
  titrationScene.add(stirrer0);

  const erlen = buildErlenmeyerWithVortex(mats, 0xe0f2fe, 1.0);
  erlen.group.position.set(0.0, 0.36, 0.0);
  titrationScene.add(erlen.group);
  track(erlen.liquidMat);
  track(erlen.vortexMat);

  // 2. High-Detail Retort Stand (behind stirrer) + 50 mL Graduated Burette + Blue Teflon Stopcock
  const stand0 = buildDetailedRetortStand(mats, track, {
    rodHeight: 3.9,
    xOffset: 0.0,
    zOffset: -1.16,
    baseWidth: 0.92,
    baseDepth: 0.64,
    rodX: 0.0,
    rodZ: -0.14,
  });
  titrationScene.add(stand0);

  const clamp0 = buildDetailedBuretteClamp(
    mats,
    track,
    new THREE.Vector3(0.0, 2.75, -1.3),
    new THREE.Vector3(0.0, 2.75, 0.0),
  );
  titrationScene.add(clamp0);

  // Articulated Burette Assembly (pivots smoothly between Erlenmeyer and External Waste Beaker)
  const buretteAssembly = new THREE.Group();
  buretteAssembly.position.set(0.0, 0, 0.0);
  titrationScene.add(buretteAssembly);

  // 50 mL Graduated Burette Glass Cylinder
  const buretteGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.082, 0.082, 2.1, 22, 1, true),
    mats.glass,
  );
  buretteGlass.position.set(0, 2.95, 0);
  buretteGlass.renderOrder = 10;
  buretteGlass.castShadow = true;
  buretteAssembly.add(buretteGlass);

  const buretteTopRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.088, 0.015, 12, 28),
    mats.glassRim,
  );
  buretteTopRim.rotation.x = Math.PI / 2;
  buretteTopRim.position.set(0, 4.0, 0);
  buretteTopRim.renderOrder = 12;
  buretteAssembly.add(buretteTopRim);

  const buretteBotRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.084, 0.012, 10, 24),
    mats.glassRim,
  );
  buretteBotRim.rotation.x = Math.PI / 2;
  buretteBotRim.position.set(0, 1.91, 0);
  buretteBotRim.renderOrder = 12;
  buretteAssembly.add(buretteBotRim);

  const buretteGradTex = track(createBurette50GradTexture(maxAnisotropy));
  const buretteGradMat = track(
    new THREE.MeshBasicMaterial({
      map: buretteGradTex,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const buretteGradSleeve = new THREE.Mesh(
    new THREE.CylinderGeometry(0.086, 0.086, 1.92, 18, 1, true),
    buretteGradMat,
  );
  buretteGradSleeve.position.set(0, 2.95, 0);
  buretteGradSleeve.renderOrder = 11;
  buretteAssembly.add(buretteGradSleeve);

  const buretteNozzle = new THREE.Mesh(
    new THREE.ConeGeometry(0.082, 0.34, 16, 1, true),
    mats.glass,
  );
  buretteNozzle.rotation.x = Math.PI;
  buretteNozzle.position.set(0, 1.73, 0);
  buretteNozzle.renderOrder = 10;
  buretteNozzle.castShadow = true;
  buretteAssembly.add(buretteNozzle);

  // Rotating Blue Teflon Stopcock Assembly
  const stopcockGroup = buildDetailedStopcock(mats, track, 'blue');
  stopcockGroup.position.set(0, 1.88, 0);
  buretteAssembly.add(stopcockGroup);

  // Saturated aqueous thiosulfate solution inside 50 mL burette
  const thioLiquidMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.92,
      roughness: 0.08,
      clearcoat: 0.9,
      clearcoatRoughness: 0.04,
      ior: 1.333,
      reflectivity: 1.0,
    }),
  );
  const buretteLiquid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.066, 0.066, 1.92, 16),
    thioLiquidMat,
  );
  buretteLiquid.position.set(0, 2.95, 0);
  buretteAssembly.add(buretteLiquid);

  // Dark blue Meniscus Ring (#0369a1) with watery specular sheen
  const meniscusMat = track(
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
  const meniscusGroup = new THREE.Group();
  const meniscusTorus = new THREE.Mesh(
    new THREE.TorusGeometry(0.068, 0.015, 12, 28),
    meniscusMat,
  );
  meniscusTorus.rotation.x = Math.PI / 2;
  const meniscusCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.067, 0.067, 0.02, 24),
    meniscusMat,
  );
  meniscusCap.position.y = -0.005;
  meniscusGroup.add(meniscusTorus, meniscusCap);
  meniscusGroup.position.set(0, 3.6, 0);
  meniscusGroup.renderOrder = 12;
  buretteAssembly.add(meniscusGroup);

  // Falling droplet from burette nozzle
  const dripDrop = new THREE.Mesh(
    new THREE.SphereGeometry(0.035, 12, 12),
    thioLiquidMat,
  );
  dripDrop.visible = false;
  buretteAssembly.add(dripDrop);

  // External Waste Beaker for Burette Zeroing (كأس خارجي لتصفير السحاحة)
  const wasteBeakerGroup = new THREE.Group();
  wasteBeakerGroup.position.set(-1.18, 0, -0.58);
  const wasteGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.3, 0.62, 22, 1, true),
    mats.glass,
  );
  wasteGlass.position.y = 0.31;
  wasteGlass.renderOrder = 10;
  wasteGlass.castShadow = true;
  const wasteRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.322, 0.016, 12, 28),
    mats.glassRim,
  );
  wasteRim.rotation.x = Math.PI / 2;
  wasteRim.position.y = 0.62;
  wasteRim.renderOrder = 12;
  const wasteBaseRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.302, 0.014, 10, 28),
    mats.glassRim,
  );
  wasteBaseRim.rotation.x = Math.PI / 2;
  wasteBaseRim.position.y = 0.014;
  const wasteLiquid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.27, 0.16, 20),
    thioLiquidMat,
  );
  wasteLiquid.position.y = 0.09;
  wasteBeakerGroup.add(
    wasteGlass,
    wasteRim,
    wasteBaseRim,
    wasteLiquid,
    makeContactShadow(mats.contactShadowTexture, 0.46, 0, 0),
  );
  titrationScene.add(wasteBeakerGroup);

  // 3. Ice Bath with Translucent White Ice Cubes & 0°C Thermometer (Right Zone at x=2.8, z=0.6)
  const iceBathGroup = new THREE.Group();
  iceBathGroup.position.set(2.8, 0, 0.6);
  titrationScene.add(iceBathGroup);

  const bathGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.74, 0.68, 0.54, 28, 1, true),
    mats.glass,
  );
  bathGlass.position.y = 0.27;
  bathGlass.renderOrder = 10;
  bathGlass.castShadow = true;
  const bathRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.742, 0.02, 12, 32),
    mats.glassRim,
  );
  bathRim.rotation.x = Math.PI / 2;
  bathRim.position.y = 0.54;
  bathRim.renderOrder = 12;
  const bathBaseRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.686, 0.016, 10, 32),
    mats.glassRim,
  );
  bathBaseRim.rotation.x = Math.PI / 2;
  bathBaseRim.position.y = 0.016;
  iceBathGroup.add(bathGlass, bathRim, bathBaseRim);

  const bathWaterMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.58,
      roughness: 0.08,
      clearcoat: 0.9,
      clearcoatRoughness: 0.04,
      ior: 1.333,
      reflectivity: 1.0,
      depthWrite: false,
    }),
  );
  const bathWater = new THREE.Mesh(
    new THREE.CylinderGeometry(0.68, 0.65, 0.38, 24),
    bathWaterMat,
  );
  bathWater.position.y = 0.2;
  bathWater.renderOrder = 4;
  iceBathGroup.add(bathWater);
  iceBathGroup.add(makeContactShadow(mats.contactShadowTexture, 0.95, 0, 0));

  // Semi-translucent natural icy-blue beveled ice cubes inside ice bath
  const iceCubeMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xdbeafe,
      attenuationColor: new THREE.Color(0x93c5fd),
      attenuationDistance: 0.45,
      roughness: 0.25,
      metalness: 0.0,
      transmission: mats.isSoftwareGl ? 0 : 0.65,
      thickness: 0.22,
      ior: 1.31,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
      transparent: true,
      opacity: mats.isSoftwareGl ? 0.68 : 1.0,
      envMapIntensity: 1.8,
    }),
  );
  const iceCubeGeo = createRoundedBoxGeo(0.18, 0.15, 0.18, 0.032, 0.016);
  const iceCubes: THREE.Mesh[] = [];
  const iceCoords = [
    [-0.34, 0.36, -0.22],
    [0.32, 0.37, -0.24],
    [-0.28, 0.35, 0.28],
    [0.35, 0.36, 0.22],
    [0.02, 0.37, -0.4],
    [-0.04, 0.36, 0.38],
    [-0.45, 0.34, 0.04],
    [0.44, 0.35, -0.02],
  ];
  iceCoords.forEach(([ix, iy, iz], idx) => {
    const cube = new THREE.Mesh(iceCubeGeo, iceCubeMat);
    cube.position.set(ix, iy, iz);
    cube.rotation.set(0.2 * idx, 0.7 * idx, 0.15 * idx);
    cube.castShadow = true;
    cube.receiveShadow = true;
    cube.renderOrder = 7;
    iceBathGroup.add(cube);
    iceCubes.push(cube);
  });

  // Immersion Alcohol/Digital Thermometer Stem clipped to left inner ice bath rim
  const thermoGroup = new THREE.Group();
  thermoGroup.position.set(-0.46, 0.42, -0.25);
  thermoGroup.rotation.z = 0.28;
  const thermoTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 0.85, 12),
    mats.glass,
  );
  thermoTube.position.y = 0.22;
  const thermoBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.042, 12, 12),
    mats.valveBlue,
  );
  thermoBulb.position.y = -0.21;
  const thermoFluid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.011, 0.011, 0.55, 8),
    mats.valveBlue,
  );
  thermoFluid.position.y = 0.06;
  thermoGroup.add(thermoTube, thermoBulb, thermoFluid);
  iceBathGroup.add(thermoGroup);

  // Quenched sample cup resting inside the ice bath (visible when sampleInIceBath === 1)
  const quenchedCupGroup = new THREE.Group();
  quenchedCupGroup.position.set(0, 0.12, 0);
  const quenchedGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.19, 0.17, 0.56, 18, 1, true),
    mats.glass,
  );
  quenchedGlass.position.y = 0.28;
  quenchedGlass.renderOrder = 11;
  quenchedGlass.castShadow = true;
  const quenchedRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.192, 0.013, 10, 24),
    mats.glassRim,
  );
  quenchedRim.rotation.x = Math.PI / 2;
  quenchedRim.position.y = 0.56;
  quenchedRim.renderOrder = 12;
  const quenchedBaseRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.172, 0.011, 10, 24),
    mats.glassRim,
  );
  quenchedBaseRim.rotation.x = Math.PI / 2;
  quenchedBaseRim.position.y = 0.012;
  const quenchedLiqMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xca6f1e,
      transparent: true,
      opacity: 0.92,
      roughness: 0.08,
      clearcoat: 0.9,
      clearcoatRoughness: 0.04,
      ior: 1.333,
      reflectivity: 1.0,
    }),
  );
  const quenchedLiq = new THREE.Mesh(
    new THREE.CylinderGeometry(0.165, 0.15, 0.34, 16),
    quenchedLiqMat,
  );
  quenchedLiq.position.y = 0.19;
  quenchedCupGroup.add(quenchedGlass, quenchedRim, quenchedBaseRim, quenchedLiq);
  quenchedCupGroup.visible = false;
  iceBathGroup.add(quenchedCupGroup);

  // 4. Main Mixing Beaker (البيشر الرئيسي 200 mL) behind the 2x5 sample grid on the Left Zone
  const mainBeakerGroup = new THREE.Group();
  mainBeakerGroup.position.set(-3.3, 0, -1.85);
  titrationScene.add(mainBeakerGroup);

  const mainBeakerGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.4, 0.37, 0.86, 24, 1, true),
    mats.glass,
  );
  mainBeakerGlass.position.y = 0.43;
  mainBeakerGlass.renderOrder = 10;
  mainBeakerGlass.castShadow = true;
  const mainBeakerRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.402, 0.018, 12, 32),
    mats.glassRim,
  );
  mainBeakerRim.rotation.x = Math.PI / 2;
  mainBeakerRim.position.y = 0.86;
  mainBeakerRim.renderOrder = 12;
  const mainBeakerBaseRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.372, 0.015, 10, 28),
    mats.glassRim,
  );
  mainBeakerBaseRim.rotation.x = Math.PI / 2;
  mainBeakerBaseRim.position.y = 0.014;
  const mainGradTex = track(createGraduationTexture(maxAnisotropy, 100));
  const mainGradMat = track(
    new THREE.MeshBasicMaterial({
      map: mainGradTex,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const mainGradSleeve = new THREE.Mesh(
    new THREE.CylinderGeometry(0.406, 0.376, 0.68, 22, 1, true),
    mainGradMat,
  );
  mainGradSleeve.position.y = 0.41;
  mainGradSleeve.renderOrder = 11;

  const mainBeakerLiqMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.9,
      roughness: 0.08,
      clearcoat: 0.9,
      clearcoatRoughness: 0.04,
      ior: 1.333,
      reflectivity: 1.0,
    }),
  );
  const mainBeakerLiq = new THREE.Mesh(
    new THREE.CylinderGeometry(0.36, 0.34, 0.62, 22),
    mainBeakerLiqMat,
  );
  mainBeakerLiq.position.y = 0.33;
  mainBeakerLiq.renderOrder = 5;

  const mainMeniscusRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.356, 0.011, 10, 28),
    mats.glassRim,
  );
  mainMeniscusRing.rotation.x = Math.PI / 2;
  mainMeniscusRing.position.y = 0.305;
  mainMeniscusRing.renderOrder = 6;
  mainBeakerLiq.add(mainMeniscusRing);

  mainBeakerGroup.add(
    mainBeakerGlass,
    mainBeakerRim,
    mainBeakerBaseRim,
    mainGradSleeve,
    mainBeakerLiq,
    makeContactShadow(mats.contactShadowTexture, 0.62, 0, 0),
  );

  // 10 Sample Beakers arranged neatly in 2 rows of 5 (#1..#5 back row, #6..#10 front row)
  type CupBadgeMode = 'ready' | 'active' | 'titrated';
  function createCupNumberBadge(idx: number) {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 96;
    const ctx = canvas.getContext('2d')!;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAnisotropy;
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(0.66, 0.2, 1);
    sprite.position.set(0, 0.62, 0);
    sprite.renderOrder = 20;

    let currentMode: CupBadgeMode | null = null;
    const redraw = (mode: CupBadgeMode) => {
      if (currentMode === mode) return;
      currentMode = mode;
      ctx.clearRect(0, 0, 320, 96);

      const bg =
        mode === 'titrated'
          ? '#d1fae5'
          : mode === 'active'
            ? '#0284c7'
            : '#ffffff';
      const border =
        mode === 'titrated'
          ? '#059669'
          : mode === 'active'
            ? '#0369a1'
            : '#64748b';
      const fg =
        mode === 'titrated'
          ? '#065f46'
          : mode === 'active'
            ? '#ffffff'
            : '#0f172a';

      const w = mode === 'ready' ? 140 : 300;
      const x = (320 - w) / 2;
      const y = 14;
      const h = 68;
      const r = 34;

      ctx.fillStyle = bg;
      ctx.strokeStyle = border;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (mode === 'titrated') {
        ctx.font = 'bold 31px "Cairo", "Tajawal", sans-serif';
        ctx.fillText(`#${idx + 1} ✓ تمّت معايرته`, 160, 49);
      } else if (mode === 'active') {
        ctx.font = 'bold 31px "Cairo", "Tajawal", sans-serif';
        ctx.fillText(`#${idx + 1} · قيد المعايرة`, 160, 49);
      } else {
        ctx.font = 'bold 38px monospace';
        ctx.fillText(`#${idx + 1}`, 160, 50);
      }
      tex.needsUpdate = true;
    };

    redraw('ready');
    return {
      sprite,
      redraw,
      dispose: () => {
        tex.dispose();
        mat.dispose();
      },
    };
  }

  const sampleCupMeshes: {
    group: THREE.Group;
    liqMesh: THREE.Mesh;
    liqMat: THREE.MeshPhysicalMaterial;
    ring: THREE.Mesh;
    badge: ReturnType<typeof createCupNumberBadge>;
    baseY: number;
  }[] = [];

  const cupPositions: [number, number][] = [];
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 5; col++) {
      cupPositions.push([-4.6 + col * 0.65, row === 0 ? -0.7 : 0.7]);
    }
  }

  const ringActiveMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x0284c7,
      side: THREE.DoubleSide,
    }),
  );

  // Moving Sample Cup (for smooth ease-in-out transfer to ice bath and pouring into Erlenmeyer flask)
  const movingCupGroup = new THREE.Group();
  movingCupGroup.visible = false;
  const movingCupGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.185, 0.168, 0.46, 18, 1, true),
    mats.glass,
  );
  movingCupGlass.position.y = 0.23;
  movingCupGlass.renderOrder = 11;
  movingCupGlass.castShadow = true;
  const movingCupRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.187, 0.013, 10, 24),
    mats.glassRim,
  );
  movingCupRim.rotation.x = Math.PI / 2;
  movingCupRim.position.y = 0.46;
  movingCupRim.renderOrder = 12;
  const movingCupBaseRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.17, 0.011, 10, 24),
    mats.glassRim,
  );
  movingCupBaseRim.rotation.x = Math.PI / 2;
  movingCupBaseRim.position.y = 0.014;
  const movingCupLiqMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.92,
      roughness: 0.08,
      clearcoat: 0.9,
      clearcoatRoughness: 0.04,
      ior: 1.333,
      reflectivity: 1.0,
    }),
  );
  const movingCupLiqPivot = new THREE.Group();
  movingCupLiqPivot.position.y = 0.025;
  const movingCupLiqMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.158, 0.148, 0.28, 16),
    movingCupLiqMat,
  );
  movingCupLiqMesh.position.y = 0.14;
  movingCupLiqMesh.renderOrder = 6;
  movingCupLiqPivot.add(movingCupLiqMesh);
  movingCupGroup.add(
    movingCupGlass,
    movingCupRim,
    movingCupBaseRim,
    movingCupLiqPivot,
  );
  titrationScene.add(movingCupGroup);

  // Curved liquid pouring stream from tilted sample cup into Erlenmeyer neck
  const cupPourCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.15, 1.56, 0.0),
    new THREE.Vector3(0.05, 1.48, 0.0),
    new THREE.Vector3(0.0, 1.25, 0.0),
    new THREE.Vector3(0.0, 0.72, 0.0),
  ]);
  const cupPourStreamMesh = new THREE.Mesh(
    new THREE.TubeGeometry(cupPourCurve, 22, 0.022, 8, false),
    movingCupLiqMat,
  );
  cupPourStreamMesh.visible = false;
  cupPourStreamMesh.renderOrder = 9;
  titrationScene.add(cupPourStreamMesh);

  cupPositions.forEach(([cx, cz], idx) => {
    const cupG = new THREE.Group();
    cupG.position.set(cx, 0, cz);
    cupG.userData = { isSampleCup: true, sampleIndex: idx };

    const gMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.185, 0.168, 0.46, 18, 1, true),
      mats.glass,
    );
    gMesh.position.y = 0.23;
    gMesh.renderOrder = 10;
    gMesh.castShadow = true;
    gMesh.userData = { isSampleCup: true, sampleIndex: idx };
    cupG.add(gMesh);

    const cupRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.187, 0.013, 10, 24),
      mats.glassRim,
    );
    cupRim.rotation.x = Math.PI / 2;
    cupRim.position.y = 0.46;
    cupRim.renderOrder = 12;
    cupG.add(cupRim);

    const cupBaseRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.17, 0.011, 10, 24),
      mats.glassRim,
    );
    cupBaseRim.rotation.x = Math.PI / 2;
    cupBaseRim.position.y = 0.014;
    cupG.add(cupBaseRim);

    const lMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.92,
        roughness: 0.08,
        clearcoat: 0.9,
        clearcoatRoughness: 0.04,
        ior: 1.333,
        reflectivity: 1.0,
      }),
    );
    const lMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.158, 0.148, 0.28, 16),
      lMat,
    );
    lMesh.position.y = 0.16;
    lMesh.renderOrder = 5;
    lMesh.visible = false;
    lMesh.userData = { isSampleCup: true, sampleIndex: idx };

    const cupMeniscus = new THREE.Mesh(
      new THREE.TorusGeometry(0.156, 0.008, 8, 20),
      mats.glassRim,
    );
    cupMeniscus.rotation.x = Math.PI / 2;
    cupMeniscus.position.y = 0.138;
    cupMeniscus.renderOrder = 6;
    lMesh.add(cupMeniscus);

    cupG.add(lMesh);

    const activeRing = new THREE.Mesh(
      new THREE.RingGeometry(0.195, 0.245, 22),
      ringActiveMat,
    );
    activeRing.rotation.x = -Math.PI / 2;
    activeRing.position.y = 0.016;
    activeRing.visible = false;
    cupG.add(activeRing);

    const badge = track(createCupNumberBadge(idx));
    badge.sprite.userData = { isSampleCup: true, sampleIndex: idx };
    cupG.add(badge.sprite);

    cupG.add(makeContactShadow(mats.contactShadowTexture, 0.28, 0, 0));
    titrationScene.add(cupG);
    sampleCupMeshes.push({
      group: cupG,
      liqMesh: lMesh,
      liqMat: lMat,
      ring: activeRing,
      badge,
      baseY: 0,
    });
  });

  // 5. High-Detail Amber Glass Starch Indicator Dropper Bottle ("صمغ النشاء")
  const starchBottleGroup = buildDetailedReagentBottle(mats, track, {
    titleAr: 'صمغ النشاء',
    subtitle: 'Amidon · I₂',
    bgHex: '#fef08a',
    accentHex: '#b45309',
    bodyMaterial: mats.amberGlass,
    bulbMaterial: mats.matteBlack,
    scale: 1.05,
  });
  starchBottleGroup.position.set(3.2, 0, -1.1);
  titrationScene.add(starchBottleGroup);

  // 6. Volumetric Glass Pipette (10 mL) with Red Rubber Suction Bulb & Stand beside Main Beaker
  const pipStandGroup = new THREE.Group();
  pipStandGroup.position.set(-2.15, 0, -1.85);
  const pipStandBase = new THREE.Mesh(
    createRoundedBoxGeo(0.38, 0.05, 0.5, 0.05, 0.01),
    mats.standBlue,
  );
  pipStandBase.position.y = 0.025;
  pipStandBase.castShadow = true;
  pipStandBase.receiveShadow = true;
  const pipRod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.022, 1.15, 12),
    mats.brushedSteel,
  );
  pipRod.position.set(-0.09, 0.6, -0.14);
  const pipClip = new THREE.Mesh(
    new THREE.TorusGeometry(0.044, 0.011, 8, 16),
    mats.matteBlack,
  );
  pipClip.rotation.x = Math.PI / 2;
  pipClip.position.set(0.02, 1.02, 0.0);
  const pipClipArm = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.012, 0.19, 8),
    mats.brushedSteel,
  );
  pipClipArm.rotation.x = Math.PI / 2;
  pipClipArm.rotation.z = -0.52;
  pipClipArm.position.set(-0.03, 1.02, -0.07);
  pipStandGroup.add(
    pipStandBase,
    pipRod,
    pipClip,
    pipClipArm,
    makeContactShadow(mats.contactShadowTexture, 0.36, 0, 0),
  );
  titrationScene.add(pipStandGroup);

  // Articulated 10 mL Volumetric Pipette Assembly (tip at local y = 0)
  const movingPipetteGroup = new THREE.Group();
  movingPipetteGroup.position.set(...PIPETTE_STAND_POS);

  const pipGlassPts = [
    new THREE.Vector2(0.008, 0.0),
    new THREE.Vector2(0.021, 0.18),
    new THREE.Vector2(0.022, 0.38),
    new THREE.Vector2(0.068, 0.52), // volumetric central bulb
    new THREE.Vector2(0.068, 0.64),
    new THREE.Vector2(0.022, 0.78),
    new THREE.Vector2(0.022, 1.06),
  ];
  const pipGlassMesh = new THREE.Mesh(
    new THREE.LatheGeometry(pipGlassPts, 24),
    mats.glass,
  );
  pipGlassMesh.renderOrder = 12;
  pipGlassMesh.castShadow = true;
  movingPipetteGroup.add(pipGlassMesh);

  // Glossy upper collar & lower nozzle rim highlights on 10 mL volumetric pipette
  const pipTopRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.024, 0.0055, 10, 22),
    mats.glassRim,
  );
  pipTopRim.rotation.x = Math.PI / 2;
  pipTopRim.position.y = 1.055;
  pipTopRim.renderOrder = 13;
  movingPipetteGroup.add(pipTopRim);

  const pipTipRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.01, 0.0035, 8, 16),
    mats.glassRim,
  );
  pipTipRim.rotation.x = Math.PI / 2;
  pipTipRim.position.y = 0.008;
  pipTipRim.renderOrder = 13;
  movingPipetteGroup.add(pipTipRim);

  // Etched 10 mL calibration mark ring above volumetric bulb
  const pipGaugeRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.024, 0.004, 8, 20),
    mats.matteBlack,
  );
  pipGaugeRing.rotation.x = Math.PI / 2;
  pipGaugeRing.position.y = 0.92;
  movingPipetteGroup.add(pipGaugeRing);

  // Internal animated liquid column inside the 10 mL pipette
  const pipLiqMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.92,
      roughness: 0.08,
      clearcoat: 0.9,
      clearcoatRoughness: 0.04,
      ior: 1.333,
      reflectivity: 1.0,
    }),
  );
  const pipLiqPivot = new THREE.Group();
  pipLiqPivot.position.y = 0.02;
  const pipLiqPts = [
    new THREE.Vector2(0.005, 0.0),
    new THREE.Vector2(0.017, 0.16),
    new THREE.Vector2(0.018, 0.36),
    new THREE.Vector2(0.061, 0.5),
    new THREE.Vector2(0.061, 0.62),
    new THREE.Vector2(0.018, 0.76),
    new THREE.Vector2(0.018, 0.9),
    new THREE.Vector2(0.0, 0.9),
  ];
  const pipLiqMesh = new THREE.Mesh(
    new THREE.LatheGeometry(pipLiqPts, 20),
    pipLiqMat,
  );
  pipLiqMesh.renderOrder = 7;
  pipLiqPivot.add(pipLiqMesh);
  pipLiqPivot.visible = false;
  movingPipetteGroup.add(pipLiqPivot);

  // Red Rubber Suction Bulb (إجاصة مص مطاطية حمراء) mounted on top of the 10 mL pipette
  const redRubberMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.58,
      metalness: 0.04,
    }),
  );
  const redBulbGroup = new THREE.Group();
  redBulbGroup.position.y = 1.05;
  const redBulbPts = [
    new THREE.Vector2(0.025, 0.0),
    new THREE.Vector2(0.032, 0.05),
    new THREE.Vector2(0.026, 0.09),
    new THREE.Vector2(0.072, 0.16),
    new THREE.Vector2(0.076, 0.23),
    new THREE.Vector2(0.052, 0.31),
    new THREE.Vector2(0.02, 0.35),
    new THREE.Vector2(0.0, 0.36),
  ];
  const redBulbMesh = new THREE.Mesh(
    new THREE.LatheGeometry(redBulbPts, 24),
    redRubberMat,
  );
  redBulbMesh.castShadow = true;
  const redBulbCollar = new THREE.Mesh(
    new THREE.TorusGeometry(0.029, 0.007, 8, 18),
    redRubberMat,
  );
  redBulbCollar.rotation.x = Math.PI / 2;
  redBulbCollar.position.y = 0.04;
  redBulbGroup.add(redBulbMesh, redBulbCollar);
  movingPipetteGroup.add(redBulbGroup);

  // Droplet falling from pipette tip during dispensing into sample cups
  const pipetteDrop = new THREE.Mesh(
    new THREE.SphereGeometry(0.024, 10, 10),
    pipLiqMat,
  );
  pipetteDrop.visible = false;
  movingPipetteGroup.add(pipetteDrop);

  titrationScene.add(movingPipetteGroup);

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
  const cylMeniscus = new THREE.Mesh(
    new THREE.TorusGeometry(0.196, 0.016, 10, 28),
    meniscusMat,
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
  const loupePos = new THREE.Vector3(0.38, 1.02, 1.35);
  const loupeTarget = new THREE.Vector3(0.0, 0.75, 0.0);

  const colorTmp = new THREE.Color();
  let prevUpdateElapsed = 0;
  let smoothStopcockAngle = 0;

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
        // --- Method 0: Colorimetric Titration ---
        loupePos.set(0.38, 1.02, 1.35);
        loupeTarget.set(0.0, 0.75, 0.0);

        const inBath = (vs.sampleInIceBath ?? 0) > 0.5;
        const inFlask = (vs.sampleInFlask ?? 0) > 0.5;
        const activeIdx = Math.round(vs.activeSampleIndex ?? -1);
        const sampleToIceAnim = (vs.sampleToIceAnim ?? 0) > 0.5;
        const transferToFlaskAnim = (vs.transferToFlaskAnim ?? 0) > 0.5;
        const flaskHex = Math.round(vs.flaskColorHex ?? 0xe0f2fe);
        const quenchedHex = Math.round(vs.quenchedColorHex ?? flaskHex);

        const stirSpd = vs.stirSpeed ?? 2.2;
        erlen.stirBar.rotation.y = elapsed * stirSpd * 4.0;
        erlen.vortexGroup.rotation.y = -elapsed * stirSpd * 3.5;
        erlen.vortexGroup.visible = inFlask && !transferToFlaskAnim;

        colorTmp.setHex(flaskHex);
        erlen.liquidMat.color.copy(colorTmp);

        // Smooth ease-in-out burette zeroing over external waste beaker
        const overWaste = (vs.buretteOverWaste ?? 0) > 0.5;
        const zeroStartMs = vs.buretteZeroStartEpochMs ?? 0;
        let bLevel = Math.max(0.05, Math.min(1, vs.buretteLevelNorm ?? 0.85));
        const open = (vs.stopcockOpen ?? 0) > 0.5;

        if (overWaste && zeroStartMs > 0) {
          const zState = computeBuretteZeroingState(
            (Date.now() - zeroStartMs) / 1000,
          );
          buretteAssembly.position.x = zState.buretteXZ[0];
          buretteAssembly.position.z = zState.buretteXZ[1];
          smoothStopcockAngle = zState.stopcockAngle;
          bLevel = zState.buretteLevelNorm;
          dripDrop.visible = zState.isDraining;
          if (zState.isDraining) {
            const phase = (elapsed * 1.1) % 1;
            dripDrop.position.set(0, 1.55 - phase * 0.78, 0);
          }
        } else {
          buretteAssembly.position.x = 0.0;
          buretteAssembly.position.z = 0.0;
          const targetAngle = open ? Math.PI / 2 : 0;
          const damp = 1 - Math.exp(-4.2 * dtFrame);
          smoothStopcockAngle += (targetAngle - smoothStopcockAngle) * damp;
          dripDrop.visible = open && smoothStopcockAngle > 0.25;
          if (dripDrop.visible) {
            // 3x slower observable falling droplets
            const phase = (elapsed * 1.1) % 1;
            dripDrop.position.set(0, 1.55 - phase * 0.78, 0);
          }
        }
        stopcockGroup.rotation.z = smoothStopcockAngle;

        // Burette liquid column height (50 mL full -> 0 mL empty) & Meniscus Ring tracking
        buretteLiquid.scale.y = bLevel;
        buretteLiquid.position.y = 1.98 + bLevel * 0.96;
        meniscusGroup.position.y = 1.98 + bLevel * 1.92;

        // Ice bath cubes bobbing + thermometer drops gradually from 25°C to 0°C during 2.5s cooling
        iceCubes.forEach((cube, idx) => {
          cube.position.y = 0.35 + Math.sin(elapsed * 1.4 + idx * 0.9) * 0.012;
        });
        const bathTempC = vs.iceBathTempC ?? (inBath ? 0 : 25);
        const tempNorm = Math.max(0, Math.min(1, bathTempC / 25));
        thermoFluid.scale.y = 0.36 + tempNorm * 0.42;
        thermoFluid.position.y = -0.05 + tempNorm * 0.11;

        // Sample cup transfer animations (ease-in-out cup -> ice bath, and ice bath -> flask pour)
        if (sampleToIceAnim && activeIdx >= 0 && (vs.sampleToIceStartEpochMs ?? 0) > 0) {
          const iceMove = computeCupToIceState(
            (Date.now() - vs.sampleToIceStartEpochMs) / 1000,
            activeIdx,
          );
          movingCupGroup.visible = true;
          movingCupGroup.position.set(...iceMove.cupPos);
          movingCupGroup.rotation.set(0, 0, 0);
          movingCupLiqMat.color.setHex(quenchedHex);
          movingCupLiqPivot.visible = true;
          movingCupLiqPivot.scale.y = 1;
          cupPourStreamMesh.visible = false;
          quenchedCupGroup.visible = false;
          erlen.liquidMat.opacity = 0.28;
        } else if (transferToFlaskAnim && (vs.transferToFlaskStartEpochMs ?? 0) > 0) {
          const pourState = computeCupToFlaskState(
            (Date.now() - vs.transferToFlaskStartEpochMs) / 1000,
          );
          movingCupGroup.visible = true;
          movingCupGroup.position.set(...pourState.cupPos);
          movingCupGroup.rotation.set(0, 0, pourState.cupTiltZ);
          movingCupLiqMat.color.setHex(quenchedHex);
          movingCupLiqPivot.visible = pourState.cupLiquidLevel > 0.02;
          movingCupLiqPivot.scale.y = Math.max(0.02, pourState.cupLiquidLevel);
          cupPourStreamMesh.visible = pourState.isPouringStream;
          quenchedCupGroup.visible = false;
          erlen.liquidMat.opacity = 0.28 + pourState.flaskFillProgress * 0.64;
        } else {
          movingCupGroup.visible = false;
          cupPourStreamMesh.visible = false;
          quenchedCupGroup.visible = inBath && !inFlask;
          if (quenchedCupGroup.visible) {
            quenchedLiqMat.color.setHex(quenchedHex);
            quenchedLiqMat.opacity = 0.92;
          }
          erlen.liquidMat.opacity = inFlask ? 0.92 : 0.28;
        }

        // Main mixing beaker (100 mL) + 10 mL Volumetric Pipette distribution choreography
        const mixed = (vs.reactantsMixed ?? 0) > 0.5;
        const pipActive = (vs.pipetteDistributing ?? 0) > 0.5;
        const pipStartMs = vs.pipetteStartEpochMs ?? 0;
        const mainHex = Math.round(vs.mainBeakerColorHex ?? 0xe0f2fe);
        mainBeakerLiqMat.color.setHex(mainHex);
        pipLiqMat.color.setHex(mainHex);

        let pipCupFillLevels: number[] | null = null;

        if (pipActive && pipStartMs > 0) {
          const pState = computePipetteDistributionState(
            (Date.now() - pipStartMs) / 1000,
          );
          pipCupFillLevels = pState.cupFillLevels;

          movingPipetteGroup.position.set(...pState.pipettePos);
          pipLiqPivot.visible = pState.pipetteFillNorm > 0.02;
          pipLiqPivot.scale.y = Math.max(0.02, pState.pipetteFillNorm);
          redBulbGroup.scale.set(
            1 - pState.bulbSqueeze,
            1 + pState.bulbSqueeze * 0.14,
            1 - pState.bulbSqueeze,
          );
          pipetteDrop.visible = pState.isDropping;
          if (pState.isDropping) {
            pipetteDrop.position.set(0, -0.04 - pState.dropPhase * 0.22, 0);
          }

          mainBeakerLiq.visible = pState.mainBeakerLevelNorm > 0.02;
          mainBeakerLiq.scale.y = Math.max(0.04, pState.mainBeakerLevelNorm);
          mainBeakerLiq.position.y = 0.02 + 0.31 * pState.mainBeakerLevelNorm;
        } else {
          movingPipetteGroup.position.set(...PIPETTE_STAND_POS);
          pipLiqPivot.visible = false;
          redBulbGroup.scale.set(1, 1, 1);
          pipetteDrop.visible = false;

          mainBeakerLiq.visible = !mixed;
          mainBeakerLiq.scale.y = 1;
          mainBeakerLiq.position.y = 0.33;
        }

        const distributedCount = Math.round(vs.pipetteDistributedCount ?? (mixed ? 10 : 0));
        for (let i = 0; i < sampleCupMeshes.length; i++) {
          const cup = sampleCupMeshes[i];
          const cHex = Math.round(vs[`cupHex_${i}`] ?? 0xe0f2fe);
          const isTitrated = (vs[`cupTitrated_${i}`] ?? 0) > 0.5;
          const isFilled = (vs[`cupFilled_${i}`] ?? 0) > 0.5;
          const isSelected = i === activeIdx;

          cup.liqMat.color.setHex(cHex);
          cup.liqMat.opacity = 0.92;

          // Hide bench cup while it's flying to ice bath or resting in ice bath
          const heldInTransitOrBath =
            isSelected && (sampleToIceAnim || (inBath && !inFlask));
          cup.group.visible = !heldInTransitOrBath;
          cup.ring.visible = isSelected && !isTitrated;

          if (pipCupFillLevels) {
            const fillLvl =
              i < distributedCount ? 1 : Math.max(0, pipCupFillLevels[i] ?? 0);
            cup.liqMesh.visible = fillLvl > 0.02 && !isTitrated;
            cup.liqMesh.scale.y = Math.max(0.04, fillLvl);
            cup.liqMesh.position.y = 0.02 + 0.14 * fillLvl;
          } else {
            cup.liqMesh.visible = mixed && isFilled && !isTitrated;
            cup.liqMesh.scale.y = 1;
            cup.liqMesh.position.y = 0.16;
          }

          cup.group.position.y = isSelected && inFlask ? 0.04 : 0;
          cup.badge.redraw(
            isTitrated ? 'titrated' : isSelected ? 'active' : 'ready',
          );
        }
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
      disposeApparatusTree(root, disposables);
    },
  };
}

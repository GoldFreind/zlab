import * as THREE from 'three';
import acidBaseLabUrl from '../../acidbase_lab.glb?url';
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
  buildDetailedBuretteClamp,
  buildDetailedDigitalConsole,
  buildDetailedMagneticStirrer,
  buildDetailedReagentBottle,
  buildDetailedRetortStand,
  buildDetailedStopcock,
  createBurette50GradTexture,
} from './detailedModels';
import { ApparatusHandle } from './apparatusFactory';

function createPHMeterScreen(width: number, height: number) {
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
    pHVal: number,
    vAddedMl: number,
    vEquivMl: number,
    nearEquiv: boolean,
    modeIdx: number,
    accentHex: string,
  ) => {
    const sig = `${pHVal.toFixed(2)}|${vAddedMl.toFixed(1)}|${vEquivMl.toFixed(1)}|${nearEquiv ? 1 : 0}|${modeIdx}|${accentHex}`;
    if (sig === lastSig) return;
    lastSig = sig;
    ctx.fillStyle = '#060f1a';
    ctx.fillRect(0, 0, 280, 176);

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.15)';
    ctx.lineWidth = 1;
    for (let x = 28; x < 280; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 176);
      ctx.stroke();
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 16px monospace';
    ctx.fillText(modeIdx === 0 ? 'pH-METER (ACID+NaOH)' : 'pH-METER (BASE+HCl)', 14, 26);

    ctx.fillStyle = nearEquiv ? '#10b981' : accentHex;
    ctx.font = '700 44px monospace';
    ctx.fillText(`pH ${pHVal.toFixed(2)}`, 14, 84);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 19px monospace';
    ctx.fillText(`V = ${vAddedMl.toFixed(1)} mL  (VE=${vEquivMl.toFixed(1)})`, 14, 118);

    ctx.fillStyle = nearEquiv ? '#34d399' : '#94a3b8';
    ctx.font = '600 15px monospace';
    ctx.fillText(nearEquiv ? '>> EQUIVALENCE ZONE E <<' : 'TEMP: 25.0 C  ATC ON', 14, 144);

    // Full pH 0..14 rainbow indicator bar
    const grad = ctx.createLinearGradient(14, 0, 266, 0);
    grad.addColorStop(0, '#ef4444');
    grad.addColorStop(0.5, '#22c55e');
    grad.addColorStop(1, '#6366f1');
    ctx.fillStyle = grad;
    ctx.fillRect(14, 155, 252, 10);

    // White pointer at current pH
    const px = 14 + (Math.max(0, Math.min(14, pHVal)) / 14) * 252;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(px - 2.5, 151, 5, 18);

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
 * Dedicated 3D pH-Metric Acid-Base Titration Bench for 3AS Unit 4:
 * - Magnetic stirrer + spinning PTFE stir bar + vortex
 * - Borosilicate beaker (IOR 1.48) with smooth colored indicator transition
 * - Graduated 50 mL burette with rotating stopcock & droplets
 * - Shielded glass pH electrode + coaxial cable + 3D Digital pH-Meter
 * - Indicator reagent bottle on bench matching active indicator tint
 */
function createBadgeTag(text: string, borderHex: string): { sprite: THREE.Sprite; dispose: () => void } {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 72;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
  ctx.fillRect(4, 4, 248, 64);
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 64);
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 26px "Cairo", "Tajawal", sans-serif';
  ctx.fillText(text, 128, 37);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.54, 0.16, 1);
  return {
    sprite,
    dispose: () => {
      tex.dispose();
      mat.dispose();
    },
  };
}

export function createUnit4Apparatus(
  mats: LabMaterialLibrary,
  maxAnisotropy: number,
  onLoaded?: () => void,
): ApparatusHandle {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  // High-Detail Magnetic Stirrer Base (scaled slightly larger so top plate sits at y = 0.40)
  const stirrer = buildDetailedMagneticStirrer(mats, maxAnisotropy, track, 1.11);
  group.add(stirrer);

  // Borosilicate Beaker (IOR 1.48)
  const beakerPts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.55, 0),
    new THREE.Vector2(0.58, 0.06),
    new THREE.Vector2(0.58, 1.15),
    new THREE.Vector2(0.63, 1.22),
  ];
  const beakerGlass = new THREE.Mesh(
    new THREE.LatheGeometry(beakerPts, 32),
    mats.glass,
  );
  beakerGlass.position.set(0, 0.4, 0);
  beakerGlass.renderOrder = 10;
  beakerGlass.castShadow = true;
  group.add(beakerGlass);

  const gradTex = createGraduationTexture(maxAnisotropy, 100);
  const gradMat = new THREE.MeshBasicMaterial({
    map: gradTex,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  track(gradTex);
  track(gradMat);
  const gradSleeve = new THREE.Mesh(
    new THREE.CylinderGeometry(0.586, 0.586, 0.98, 24, 1, true),
    gradMat,
  );
  gradSleeve.position.set(0, 0.94, 0);
  gradSleeve.renderOrder = 11;
  group.add(gradSleeve);

  const beakerRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.625, 0.018, 12, 32),
    mats.glassRim,
  );
  beakerRim.rotation.x = Math.PI / 2;
  beakerRim.position.set(0, 1.62, 0);
  beakerRim.renderOrder = 12;
  group.add(beakerRim);

  const beakerBaseRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.555, 0.014, 10, 32),
    mats.glassRim,
  );
  beakerBaseRim.rotation.x = Math.PI / 2;
  beakerBaseRim.position.set(0, 0.415, 0);
  group.add(beakerBaseRim);

  // Saturated Colored Indicator Solution inside Beaker (roughness 0.08, clearcoat 0.9)
  const liquidMat = new THREE.MeshPhysicalMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.92,
    roughness: 0.08,
    clearcoat: 0.9,
    clearcoatRoughness: 0.04,
    ior: 1.333,
    reflectivity: 1.0,
  });
  track(liquidMat);
  const liquidBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.53, 0.53, 0.74, 28),
    liquidMat,
  );
  liquidBody.position.set(0, 0.8, 0);
  liquidBody.renderOrder = 5;
  group.add(liquidBody);

  // Spinning PTFE Stir Bar
  const stirBar = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.045, 0.24, 6, 12),
    mats.teflonWhite,
  );
  stirBar.rotation.z = Math.PI / 2;
  stirBar.position.set(0, 0.48, 0);
  group.add(stirBar);

  // High-Detail Retort Stand + Burette Clamp + 0–50 mL Graduated Burette + Orange Teflon Stopcock
  const stand4 = buildDetailedRetortStand(mats, track, {
    rodHeight: 3.9,
    xOffset: -1.35,
    zOffset: -0.2,
    baseWidth: 1.1,
    baseDepth: 1.45,
    rodX: -0.2,
    rodZ: -0.3,
  });
  group.add(stand4);

  const clamp4 = buildDetailedBuretteClamp(
    mats,
    track,
    new THREE.Vector3(-1.55, 2.85, -0.5),
    new THREE.Vector3(0, 2.85, 0),
  );
  group.add(clamp4);

  const buretteGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.088, 0.088, 2.15, 20, 1, true),
    mats.glass,
  );
  buretteGlass.position.set(0, 3.0, 0);
  buretteGlass.renderOrder = 10;
  buretteGlass.castShadow = true;
  group.add(buretteGlass);

  const buretteRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.09, 0.015, 12, 24),
    mats.glassRim,
  );
  buretteRim.rotation.x = Math.PI / 2;
  buretteRim.position.set(0, 4.08, 0);
  buretteRim.renderOrder = 12;
  group.add(buretteRim);

  const buretteBotRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.088, 0.012, 10, 24),
    mats.glassRim,
  );
  buretteBotRim.rotation.x = Math.PI / 2;
  buretteBotRim.position.set(0, 1.93, 0);
  buretteBotRim.renderOrder = 12;
  group.add(buretteBotRim);

  const buretteGradTex = createBurette50GradTexture(maxAnisotropy);
  const buretteGradMat = new THREE.MeshBasicMaterial({
    map: buretteGradTex,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  track(buretteGradTex);
  track(buretteGradMat);
  const buretteGrad = new THREE.Mesh(
    new THREE.CylinderGeometry(0.092, 0.092, 1.95, 18, 1, true),
    buretteGradMat,
  );
  buretteGrad.position.set(0, 2.98, 0);
  buretteGrad.renderOrder = 11;
  group.add(buretteGrad);

  const nozzle = new THREE.Mesh(
    new THREE.ConeGeometry(0.088, 0.34, 16, 1, true),
    mats.glass,
  );
  nozzle.rotation.x = Math.PI;
  nozzle.position.set(0, 1.76, 0);
  nozzle.renderOrder = 10;
  nozzle.castShadow = true;
  group.add(nozzle);

  const stopcock = buildDetailedStopcock(mats, track, 'orange');
  stopcock.position.set(0, 1.9, 0);
  stopcock.traverse((c) => {
    c.userData = { isPhStopcock: true };
  });
  group.add(stopcock);

  const titrantMat = new THREE.MeshPhysicalMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.92,
    roughness: 0.08,
    clearcoat: 0.9,
    clearcoatRoughness: 0.04,
    ior: 1.333,
    reflectivity: 1.0,
  });
  track(titrantMat);
  const buretteLiquid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.07, 1.95, 16),
    titrantMat,
  );
  buretteLiquid.position.set(0, 2.95, 0);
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
  track(meniscusMat);
  const meniscusGroup = new THREE.Group();
  const meniscusTorus = new THREE.Mesh(
    new THREE.TorusGeometry(0.07, 0.015, 12, 28),
    meniscusMat,
  );
  meniscusTorus.rotation.x = Math.PI / 2;
  const meniscusCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.069, 0.069, 0.02, 24),
    meniscusMat,
  );
  meniscusCap.position.y = -0.005;
  meniscusGroup.add(meniscusTorus, meniscusCap);
  meniscusGroup.position.set(0, 3.93, 0);
  meniscusGroup.renderOrder = 12;
  group.add(meniscusGroup);

  const droplet = new THREE.Mesh(
    new THREE.SphereGeometry(0.036, 12, 12),
    titrantMat,
  );
  droplet.position.set(0, 1.48, 0);
  droplet.visible = false;
  group.add(droplet);

  // Glass pH-Electrode Probe Assembly (origin at bulb tip (0,0,0) so it can be dragged & calibrated)
  const probeAssembly = new THREE.Group();
  probeAssembly.position.set(0.28, 0.62, 0.08);
  const probeBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.044, 0.044, 1.32, 16),
    mats.matteBlack,
  );
  probeBody.position.set(0, 0.66, 0);
  probeBody.userData = { isPhProbe: true };
  probeAssembly.add(probeBody);

  const glassBulbMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.04,
    metalness: 0.05,
    reflectivity: 1.0,
    ior: 1.5,
    transparent: true,
    opacity: 0.55,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
  });
  track(glassBulbMat);
  const probeBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.052, 14, 14),
    glassBulbMat,
  );
  probeBulb.position.set(0, 0, 0);
  probeBulb.userData = { isPhProbe: true };
  probeAssembly.add(probeBulb);
  group.add(probeAssembly);

  // High-Detail Slanted Digital 3D pH-Meter Console
  const meterConsole = buildDetailedDigitalConsole(mats, track, {
    width: 1.36,
    height: 0.94,
    depth: 0.82,
    accentMaterial: mats.standBlue,
  });
  meterConsole.group.position.set(1.85, 0, 0.12);
  meterConsole.group.rotation.y = -0.36;

  const phScreen = track(createPHMeterScreen(1.08, 0.62));
  phScreen.mesh.position.set(0, 0, 0.005);
  meterConsole.screenMount.add(phScreen.mesh);
  group.add(meterConsole.group);

  const meterSocketWorld = meterConsole.leftSocketLocal
    .clone()
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), -0.36)
    .add(meterConsole.group.position);

  const cableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.28, 1.94, 0.08),
    new THREE.Vector3(0.75, 2.25, 0.08),
    new THREE.Vector3(1.15, 1.45, 0.1),
    meterSocketWorld,
  ]);
  const cableMesh = new THREE.Mesh(
    new THREE.TubeGeometry(cableCurve, 28, 0.022, 8, false),
    mats.matteBlack,
  );
  group.add(cableMesh);

  // Fallback Indicator Dropper Bottle on left-front of bench (replaced by 3 GLB indicator bottles on load)
  const bottleGroup = buildDetailedReagentBottle(mats, track, {
    titleAr: 'كاشف ملون',
    subtitle: 'Indicateur pH',
    bgHex: '#e0f2fe',
    accentHex: '#0284c7',
    bodyMaterial: mats.amberGlass,
    bulbMaterial: mats.matteBlack,
    scale: 1.08,
  });
  bottleGroup.position.set(-1.35, 0, 0.95);
  group.add(bottleGroup);

  // Calibration Buffer Tags & Indicator Bottle Tags + Blender GLB loader
  const calTag7 = track(createBadgeTag('منظم pH = 7.0', '#10b981'));
  calTag7.sprite.position.set(-1.92, 0.72, -0.45);
  const calTag4 = track(createBadgeTag('منظم pH = 4.0', '#f43f5e'));
  calTag4.sprite.position.set(-1.38, 0.72, -0.45);
  const indTagBbt = track(createBadgeTag('BBT', '#2563eb'));
  indTagBbt.sprite.position.set(-2.02, 0.84, 0.85);
  const indTagPhen = track(createBadgeTag('فينول فتالئين', '#db2777'));
  indTagPhen.sprite.position.set(-1.50, 0.84, 0.85);
  const indTagHel = track(createBadgeTag('هيليانتين', '#ea580c'));
  indTagHel.sprite.position.set(-0.98, 0.84, 0.85);
  group.add(calTag7.sprite, calTag4.sprite, indTagBbt.sprite, indTagPhen.sprite, indTagHel.sprite);

  const indRingMat = track(
    new THREE.MeshBasicMaterial({ color: 0x0284c7, side: THREE.DoubleSide }),
  );
  const activeIndRing = new THREE.Mesh(
    track(new THREE.RingGeometry(0.18, 0.23, 24)),
    indRingMat,
  );
  activeIndRing.rotation.x = -Math.PI / 2;
  activeIndRing.position.set(-1.50, 0.068, 0.85);
  group.add(activeIndRing);

  const BUF7_POS: [number, number, number] = [-1.92, 0.44, -0.45];
  const BUF4_POS: [number, number, number] = [-1.38, 0.44, -0.45];
  const BEAKER_TARGET: [number, number, number] = [0.22, 0.82, 0.06];
  const PROBE_PARK_POS = new THREE.Vector3(0.55, 1.38, -0.15);
  const PROBE_IMMERSED_POS = new THREE.Vector3(0.28, 0.62, 0.08);

  const indicatorMeshes: {
    idx: number;
    basePos: THREE.Vector3;
    objs: { obj: THREE.Object3D; origPos: THREE.Vector3 }[];
  }[] = [
    { idx: 0, basePos: new THREE.Vector3(-2.02, 0, 0.85), objs: [] },
    { idx: 1, basePos: new THREE.Vector3(-1.50, 0, 0.85), objs: [] },
    { idx: 2, basePos: new THREE.Vector3(-0.98, 0, 0.85), objs: [] },
  ];

  let abGlbRoot: THREE.Group | null = null;
  let isDisposedAb = false;
  let activeDragMode: 'probe' | 'ind' | null = null;
  let activeIndDragIdx = -1;

  const abLoader = createConfiguredGltfLoader();
  abLoader.load(
    acidBaseLabUrl,
    (gltf) => {
      if (isDisposedAb) {
        disposeGlbScene(gltf.scene);
        return;
      }
      abGlbRoot = gltf.scene;
      const probeParts: THREE.Object3D[] = [];
      abGlbRoot.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const mat = obj.material as THREE.Material;
          if (mat && (mat.name === 'Borosilicate_Glass' || mat.name === 'Amber_Glass')) {
            tuneGlbGlassAndLiquidMaterial(
              mat,
              mats.isSoftwareGl,
              mat.name === 'Borosilicate_Glass' ? 'glass' : 'liquid',
            );
          } else if (mat && mat.name.endsWith('_Liq')) {
            tuneGlbGlassAndLiquidMaterial(mat, mats.isSoftwareGl, 'liquid');
          }
        }
        const n = obj.name;
        if (!n) return;
        if (n.startsWith('PH_Probe_')) {
          probeParts.push(obj);
        } else if (n.startsWith('Ind_BBT_')) {
          obj.userData = { isPhIndicatorBottle: true, indicatorIdx: 0 };
          indicatorMeshes[0].objs.push({ obj, origPos: obj.position.clone() });
        } else if (n.startsWith('Ind_Phenol_')) {
          obj.userData = { isPhIndicatorBottle: true, indicatorIdx: 1 };
          indicatorMeshes[1].objs.push({ obj, origPos: obj.position.clone() });
        } else if (n.startsWith('Ind_Helianthine_')) {
          obj.userData = { isPhIndicatorBottle: true, indicatorIdx: 2 };
          indicatorMeshes[2].objs.push({ obj, origPos: obj.position.clone() });
        }
      });

      group.add(abGlbRoot);
      if (probeParts.length > 0) {
        probeBody.visible = false;
        probeBulb.visible = false;
        for (const pp of probeParts) {
          pp.traverse((c) => {
            c.userData = { isPhProbe: true };
          });
          probeAssembly.add(pp);
        }
      }
      bottleGroup.visible = false;
      onLoaded?.();
    },
    undefined,
    () => {
      // clean fallback
    },
  );

  const tmpCol = new THREE.Color();
  let lastElapsed = -1;

  return {
    group,
    defaultCameraPos: new THREE.Vector3(2.15, 2.75, 4.95),
    defaultCameraTarget: new THREE.Vector3(0.1, 1.35, 0.05),
    loupePos: new THREE.Vector3(0.45, 1.35, 1.85),
    loupeTarget: new THREE.Vector3(0.05, 0.95, 0),
    getInteractiveCursor: (hitObj) => {
      if (hitObj.userData?.isPhStopcock) return 'pointer';
      if (hitObj.userData?.isPhProbe || hitObj.userData?.isPhIndicatorBottle) return 'grab';
      return null;
    },
    beginDrag: (hitObj, vs) => {
      if (hitObj.userData?.isPhProbe) {
        const cal7 = (vs.phCal7Done ?? 0) > 0.5;
        const cal4 = (vs.phCal4Done ?? 0) > 0.5;
        const immersed = (vs.phProbeImmersed ?? 1) > 0.5;
        activeDragMode = 'probe';

        if (!cal7) {
          return {
            kind: 'calProbePh7',
            planeMode: 'horizontal',
            targetPos: BUF7_POS,
            dropRadius: 0.42,
            dropIndicatorScale: 4.0,
            hintAr: 'اسحب مسبار الـ pH إلى محلول المعايرة المنظم pH = 7.0',
            dropHintAr: '✓ أفلت الآن لمعايرة المسبار عند pH = 7.00',
            onMove: (pt) => {
              probeAssembly.position.set(
                Math.max(-2.3, Math.min(1.5, pt.x)),
                0.78,
                Math.max(-1.2, Math.min(1.3, pt.z)),
              );
            },
            onEnd: () => {
              activeDragMode = null;
            },
          };
        }
        if (!cal4) {
          return {
            kind: 'calProbePh4',
            planeMode: 'horizontal',
            targetPos: BUF4_POS,
            dropRadius: 0.42,
            dropIndicatorScale: 4.0,
            hintAr: 'اسحب مسبار الـ pH إلى محلول المعايرة المنظم pH = 4.0',
            dropHintAr: '✓ أفلت الآن لإتمام المعايرة عند pH = 4.00',
            onMove: (pt) => {
              probeAssembly.position.set(
                Math.max(-2.3, Math.min(1.5, pt.x)),
                0.78,
                Math.max(-1.2, Math.min(1.3, pt.z)),
              );
            },
            onEnd: () => {
              activeDragMode = null;
            },
          };
        }
        if (!immersed) {
          return {
            kind: 'immersePhProbe',
            planeMode: 'horizontal',
            targetPos: BEAKER_TARGET,
            dropRadius: 0.48,
            dropIndicatorScale: 4.2,
            hintAr: 'اسحب مسبار الـ pH المعاير واغمره داخل بيشر المعايرة',
            dropHintAr: '✓ أفلت الآن لغمر مسبار الـ pH في المحلول',
            onMove: (pt) => {
              probeAssembly.position.set(
                Math.max(-2.3, Math.min(1.5, pt.x)),
                0.96,
                Math.max(-1.2, Math.min(1.3, pt.z)),
              );
            },
            onEnd: () => {
              activeDragMode = null;
            },
          };
        }
        // Already immersed: allow re-calibrating into pH=7 if dragged back!
        return {
          kind: 'calProbePh7',
          planeMode: 'horizontal',
          targetPos: BUF7_POS,
          dropRadius: 0.42,
          dropIndicatorScale: 4.0,
          hintAr: 'اسحب المسبار نحو المحلول المنظم pH = 7.0 لإعادة المعايرة',
          dropHintAr: '✓ أفلت الآن لمعايرة المسبار عند pH = 7.00',
          onMove: (pt) => {
            probeAssembly.position.set(
              Math.max(-2.3, Math.min(1.5, pt.x)),
              0.96,
              Math.max(-1.2, Math.min(1.3, pt.z)),
            );
          },
          onEnd: () => {
            activeDragMode = null;
          },
        };
      }

      if (hitObj.userData?.isPhIndicatorBottle) {
        const idx = hitObj.userData.indicatorIdx as number;
        const entry = indicatorMeshes[idx];
        const names = ['BBT (أزرق البروموتيمول)', 'الفينول فتالئين', 'الهليانتين'];
        activeDragMode = 'ind';
        activeIndDragIdx = idx;
        return {
          kind: 'applyPhIndicator',
          sampleIndex: idx,
          planeMode: 'horizontal',
          targetPos: [0, 0.9, 0],
          dropRadius: 0.52,
          dropIndicatorScale: 4.5,
          hintAr: `اسحب قطّارة ${names[idx] ?? 'الكاشف'} وأفلتها فوق بيشر المعايرة`,
          dropHintAr: `✓ أفلت الآن لإضافة قطرات ${names[idx] ?? 'الكاشف'}`,
          onMove: (pt, inside) => {
            const dx = pt.x - entry.basePos.x;
            const dz = pt.z - entry.basePos.z;
            for (const o of entry.objs) {
              o.obj.position.set(
                o.origPos.x + dx,
                o.origPos.y + (inside ? 0.95 : 0.45),
                o.origPos.z + dz,
              );
            }
          },
          onEnd: () => {
            activeDragMode = null;
            activeIndDragIdx = -1;
            for (const o of entry.objs) {
              o.obj.position.copy(o.origPos);
            }
          },
        };
      }
      return null;
    },
    handleInteractiveClick: (hitObj) => {
      if (hitObj.userData?.isPhStopcock) {
        return { action: 'togglePhDrip' };
      }
      if (hitObj.userData?.isPhIndicatorBottle) {
        return {
          action: 'applyPhIndicator',
          index: hitObj.userData.indicatorIdx as number,
        };
      }
      return null;
    },
    update: (vs, elapsed) => {
      const isAnimating = lastElapsed >= 0 && Math.abs(elapsed - lastElapsed) > 1e-5;
      lastElapsed = elapsed;

      const indIdx = Math.max(0, Math.min(2, Math.round(vs.indicatorIdx ?? 0)));
      const indXArr = [-2.02, -1.50, -0.98];
      activeIndRing.position.set(indXArr[indIdx] ?? -1.5, 0.068, 0.85);
      if (activeDragMode !== 'ind' && activeIndDragIdx === -1) {
        for (const e of indicatorMeshes) {
          for (const o of e.objs) o.obj.position.copy(o.origPos);
        }
      }

      if (activeDragMode !== 'probe') {
        const calStep = Math.round(vs.phCalStep ?? 0); // 0=parked/immersed, 1=in pH7, 2=in pH4
        const immersed = (vs.phProbeImmersed ?? 1) > 0.5;
        if (calStep === 1) {
          probeAssembly.position.set(-1.92, 0.28, -0.45);
        } else if (calStep === 2) {
          probeAssembly.position.set(-1.38, 0.28, -0.45);
        } else if (immersed) {
          probeAssembly.position.copy(PROBE_IMMERSED_POS);
        } else {
          probeAssembly.position.copy(PROBE_PARK_POS);
        }
      }

      const stirSpd = vs.stirSpeed ?? 2.8;
      stirBar.rotation.y = elapsed * stirSpd * 3.8;

      const liquidHex = vs.liquidHex ?? 0xbae6fd;
      tmpCol.setHex(liquidHex);
      liquidMat.color.copy(tmpCol);
      liquidMat.opacity = 0.92;

      const vbRatio = Math.max(0, Math.min(1, vs.vbRatio ?? 0));
      const colScale = Math.max(0.08, 1 - vbRatio * 0.88);
      buretteLiquid.scale.y = colScale;
      buretteLiquid.position.y = 1.98 + colScale * 0.975;
      meniscusGroup.position.y = 1.98 + colScale * 1.95;

      const dripping = (vs.isDripping ?? 0) > 0.5;
      droplet.visible = dripping && isAnimating;
      stopcock.rotation.z = dripping ? Math.PI / 2 : 0;
      if (dripping && isAnimating) {
        const cyc = (elapsed * 2.6) % 1;
        droplet.position.y = 1.56 - cyc * 0.52;
      }

      const pHVal = vs.phVal ?? 3.0;
      const vAddedMl = vs.vAddedMl ?? 0;
      const vEquivMl = vs.vEquivMl ?? 20;
      const nearEquiv = (vs.nearEquiv ?? 0) > 0.5;
      const modeIdx = Math.round(vs.modeIdx ?? 0);
      const cssAccent = `#${liquidHex.toString(16).padStart(6, '0')}`;

      phScreen.draw(
        pHVal,
        vAddedMl,
        vEquivMl,
        nearEquiv,
        modeIdx,
        liquidHex === 0xeef5f8 ? '#38bdf8' : cssAccent,
      );
    },
    dispose: () => {
      isDisposedAb = true;
      if (abGlbRoot) disposeGlbScene(abGlbRoot);
      disposeApparatusTree(group, disposables);
    },
  };
}

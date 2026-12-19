import * as THREE from 'three';
import suiviTitrationUrl from '../../suivititration.glb?url';
import {
  CUP_TO_FLASK_SEC,
  CUP_TO_ICE_SEC,
  DISCARD_TO_SINK_SEC,
  PIPETTE_DISPENSE_SEC,
  PIPETTE_DRAW_SEC,
  PIPETTE_FAST_CUP_SEC,
  PIPETTE_MOVE_SEC,
  PIPETTE_RETURN_STAND_SEC,
  STARCH_ADD_SEC,
  computeBuretteZeroingState,
  computePipetteDistributionState,
  easeInOutCubic,
  lerpArcPos,
  lerpNum,
} from '../physics/titrationAnimation';
import { ApparatusDragSession, SceneDragAction } from './apparatusFactory';
import {
  cloneGlbPhysicalMat,
  createConfiguredGltfLoader,
  createLabeledReactantBeaker,
  createSageLcdRenderer,
  disposeGlbScene,
  tuneGlbGlassAndLiquidMaterial,
} from './glbLoader';
import { LabMaterialLibrary, disposeApparatusTree } from './materials';
import {
  LAB_GLASS_CONFIG,
  applyUnifiedLabGlassToScene,
  attachGlassBackSideLayers,
  createCrystalBorosilicateMaterial,
} from '../utils/labGlassMaterials';

type CupBadgeMode = 'ready' | 'active' | 'titrated';

const ICE_BATH_TARGET: [number, number, number] = [-0.072, 0.008, -0.015];
const TITRATION_BEAKER_XZ: [number, number] = [0.135, 0.005];
const TITRATION_STIRRER_POS: [number, number, number] = [0.135, 0.033, 0.005];
const FLASK_POUR_TARGET: [number, number, number] = [0.195, 0.148, 0.005];
const SINK_POUR_POS: [number, number, number] = [0.95, 0.145, -0.34];
const SINK_DRAIN_POS: [number, number, number] = [1.07, -0.04, -0.38];
const STARCH_BOTTLE_POS: [number, number, number] = [0.02, 0, 0.026];
// Positioned cleanly in unobstructed right-foreground bench space (never blocking Quench_Ice_Bath or Starch_Bottle)
const R1_BEAKER_POS: [number, number, number] = [0.175, 0, 0.148];
const MASTER_MIX_BEAKER_POS: [number, number, number] = [0.238, 0, 0.145];
const R2_BEAKER_POS: [number, number, number] = [0.3, 0, 0.148];
const BURETTE_COL_BOTTOM_Y = 0.223;
const BURETTE_COL_HEIGHT = 0.19;
const BURETTE_0ML_Y = 0.4125;
const BURETTE_50ML_Y = 0.231;

function createCupNumberBadge(idx: number, maxAnisotropy: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 76;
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
  sprite.scale.set(0.056, 0.017, 1);
  sprite.renderOrder = 20;

  let currentMode: CupBadgeMode | null = null;
  const redraw = (mode: CupBadgeMode) => {
    if (currentMode === mode) return;
    currentMode = mode;
    ctx.clearRect(0, 0, 256, 76);

    if (mode === 'ready') {
      // Keep resting rack clean since Sample_Number_1..10 already sit on the rack in 3D!
      sprite.visible = false;
      return;
    }

    sprite.visible = true;
    const bg = mode === 'titrated' ? '#d1fae5' : '#0284c7';
    const border = mode === 'titrated' ? '#059669' : '#0369a1';
    const fg = mode === 'titrated' ? '#065f46' : '#ffffff';

    const w = 236;
    const x = (256 - w) / 2;
    const y = 8;
    const h = 60;
    const r = 30;

    ctx.fillStyle = bg;
    ctx.strokeStyle = border;
    ctx.lineWidth = 4;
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
    ctx.font = 'bold 26px "Cairo", "Tajawal", sans-serif';
    ctx.fillText(
      mode === 'titrated' ? `${idx + 1} ✓ تمت` : `${idx + 1} · نشط`,
      128,
      39,
    );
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

export interface Unit1TitrationGlbSceneHandle {
  group: THREE.Group;
  update: (vs: Record<string, number>, elapsed: number, dtFrame: number) => void;
  beginDrag: (
    hitObject: THREE.Object3D,
    vs: Record<string, number>,
  ) => ApparatusDragSession | null;
  getBlockedDragHint?: (
    hitObject: THREE.Object3D,
    vs: Record<string, number>,
  ) => string | null;
  getInteractiveCursor: (
    hitObject: THREE.Object3D,
    vs: Record<string, number>,
  ) => 'grab' | 'pointer' | null;
  handleInteractiveClick: (
    hitObject: THREE.Object3D,
    vs: Record<string, number>,
  ) => { action: SceneDragAction; index?: number } | null;
  dispose: () => void;
}

/**
 * Loads and animates the Blender `suivititration.glb` titration workbench
 * (10 numbered sample beakers on 2-tier rack, ice quench bath + 7 ice cubes + ice wash bottle,
 * starch dropper bottle, magnetic stirrer + 250 mL titration beaker, 50 mL burette + stopcock,
 * and live digital stopwatch) mounted on `bench.glb` at 1:1 metric scale.
 */
export function createUnit1TitrationGlbScene(
  mats: LabMaterialLibrary,
  maxAnisotropy: number,
  onLoaded?: () => void,
): Unit1TitrationGlbSceneHandle {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  let isDisposed = false;
  let gltfRoot: THREE.Group | null = null;
  let smoothStopcockAngle = 0;
  let lastVs: Record<string, number> = {};
  let lastElapsed = 0;
  let starchAnimStartMs = 0;
  let prevStarchAdded = false;
  let activeDragKind: SceneDragAction | null = null;
  let activeDragSampleIdx = -1;
  let starchBulbNode: THREE.Object3D | null = null;
  let starchBulbBaseScale = new THREE.Vector3(1, 1, 1);
  let prepFadeProgress = 0;

  interface SampleCupBind {
    glassMesh: THREE.Mesh;
    liqMesh: THREE.Mesh;
    liqMat: THREE.MeshPhysicalMaterial;
    ring: THREE.Mesh;
    badge: ReturnType<typeof createCupNumberBadge>;
    basePos: THREE.Vector3;
    baseScaleY: number;
  }

  let titrationLiqMesh: THREE.Mesh | null = null;
  let titrationLiqMat: THREE.MeshPhysicalMaterial | null = null;
  let titrationMeniscusMesh: THREE.Mesh | null = null;
  let titrationMeniscusMat: THREE.MeshPhysicalMaterial | null = null;
  let titrationBeakerPivot: THREE.Group | null = null;
  let titrationBaseY = 0.033;

  let buretteLiqMesh: THREE.Mesh | null = null;
  let buretteMeniscusMesh: THREE.Mesh | null = null;
  let stopcockHandlePivot: THREE.Group | null = null;
  let stirBarPivot: THREE.Group | null = null;
  let starchDropperPivot: THREE.Group | null = null;
  let dropSpawnPos = new THREE.Vector3(0.135, 0.148, 0.005);
  let iceCubes: { obj: THREE.Object3D; baseY: number }[] = [];
  let sampleCups: SampleCupBind[] = [];

  const stopwatchLcd = track(createSageLcdRenderer(512, 200, maxAnisotropy));
  stopwatchLcd.drawStopwatch(0, false);

  // Falling sea-blue titrant drop from burette tip
  const buretteDropMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x06b6d4,
      transparent: true,
      opacity: 0.9,
      roughness: 0.05,
      clearcoat: 1.0,
    }),
  );
  const dripDrop = new THREE.Mesh(
    new THREE.SphereGeometry(0.0024, 12, 12),
    buretteDropMat,
  );
  dripDrop.scale.set(0.85, 1.35, 0.85);
  dripDrop.visible = false;
  dripDrop.renderOrder = 9;
  group.add(dripDrop);

  // Starch drop falling from starch pipette tip + indigo swirl ring on liquid surface
  const starchDropMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.96,
      roughness: 0.06,
      clearcoat: 0.95,
    }),
  );
  const starchDrop = new THREE.Mesh(
    new THREE.SphereGeometry(0.0029, 12, 12),
    starchDropMat,
  );
  starchDrop.scale.set(0.9, 1.4, 0.9);
  starchDrop.visible = false;
  starchDrop.renderOrder = 9;
  group.add(starchDrop);

  const starchSwirlMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x1e1b4b,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const starchSwirlRing = new THREE.Mesh(
    new THREE.RingGeometry(0.004, 0.012, 24),
    starchSwirlMat,
  );
  starchSwirlRing.rotation.x = -Math.PI / 2;
  starchSwirlRing.position.set(TITRATION_BEAKER_XZ[0], 0.066, TITRATION_BEAKER_XZ[1]);
  starchSwirlRing.visible = false;
  starchSwirlRing.renderOrder = 7;
  group.add(starchSwirlRing);

  // Moving sample beaker & quenched sample beaker (cloned from Sample_Beaker_1)
  const movingCupGroup = new THREE.Group();
  movingCupGroup.visible = false;
  group.add(movingCupGroup);
  let movingCupLiqMat: THREE.MeshPhysicalMaterial | null = null;
  let movingCupLiqMesh: THREE.Mesh | null = null;

  const quenchedCupGroup = new THREE.Group();
  quenchedCupGroup.position.set(...ICE_BATH_TARGET);
  quenchedCupGroup.visible = false;
  group.add(quenchedCupGroup);
  let quenchedCupLiqMat: THREE.MeshPhysicalMaterial | null = null;

  // Curved amber pouring stream from tilted sample beaker into Titration_Beaker
  const cupPourMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xd97706,
      transparent: true,
      opacity: 0.9,
      roughness: 0.06,
      clearcoat: 0.95,
    }),
  );
  const cupPourCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.168, 0.146, 0.005),
    new THREE.Vector3(0.15, 0.132, 0.005),
    new THREE.Vector3(0.138, 0.098, 0.005),
    new THREE.Vector3(0.135, 0.052, 0.005),
  ]);
  const cupPourStreamMesh = new THREE.Mesh(
    new THREE.TubeGeometry(cupPourCurve, 18, 0.002, 8, false),
    cupPourMat,
  );
  cupPourStreamMesh.visible = false;
  cupPourStreamMesh.renderOrder = 9;
  group.add(cupPourStreamMesh);

  // Curved waste-stream pouring from tilted Titration_Beaker into Cup_Sink_R basin
  const sinkPourMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.88,
      roughness: 0.06,
      clearcoat: 0.95,
    }),
  );
  const sinkPourCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(SINK_POUR_POS[0] + 0.04, SINK_POUR_POS[1] + 0.02, SINK_POUR_POS[2] - 0.01),
    new THREE.Vector3(SINK_POUR_POS[0] + 0.085, SINK_POUR_POS[1] - 0.02, SINK_POUR_POS[2] - 0.025),
    new THREE.Vector3(SINK_DRAIN_POS[0] - 0.01, 0.05, SINK_DRAIN_POS[2]),
    new THREE.Vector3(...SINK_DRAIN_POS),
  ]);
  const sinkPourStreamMesh = new THREE.Mesh(
    new THREE.TubeGeometry(sinkPourCurve, 20, 0.0032, 8, false),
    sinkPourMat,
  );
  sinkPourStreamMesh.visible = false;
  sinkPourStreamMesh.renderOrder = 9;
  group.add(sinkPourStreamMesh);

  // Translucent Fresnel-glass volumetric pipette for Step 2 (10-cup distribution wave)
  const pipGroup = new THREE.Group();
  pipGroup.visible = false;
  const pipStemMat = track(createCrystalBorosilicateMaterial(mats.isSoftwareGl));
  const pipStem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0026, 0.0014, 0.14, 14),
    pipStemMat,
  );
  pipStem.position.y = 0.07;
  pipStem.renderOrder = LAB_GLASS_CONFIG.renderOrder.GLASS;
  const pipBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.006, 14, 14),
    pipStemMat,
  );
  pipBulb.scale.set(1, 1.8, 1);
  pipBulb.position.y = 0.085;
  pipBulb.renderOrder = LAB_GLASS_CONFIG.renderOrder.GLASS;
  attachGlassBackSideLayers([pipStem, pipBulb], mats.isSoftwareGl);
  const pipSuctionMat = track(
    new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.5 }),
  );
  const pipSuction = new THREE.Mesh(
    new THREE.SphereGeometry(0.0085, 12, 12),
    pipSuctionMat,
  );
  pipSuction.scale.set(0.95, 1.35, 0.95);
  pipSuction.position.y = 0.148;
  pipSuction.renderOrder = LAB_GLASS_CONFIG.renderOrder.OPAQUE;
  const pipLiqMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xd97706,
      transparent: true,
      opacity: 0.88,
      roughness: 0.08,
    }),
  );
  const pipLiq = new THREE.Mesh(
    new THREE.CylinderGeometry(0.002, 0.0012, 0.095, 10),
    pipLiqMat,
  );
  pipLiq.position.y = 0.055;
  pipLiq.renderOrder = LAB_GLASS_CONFIG.renderOrder.LIQUID;
  pipGroup.add(pipStem, pipBulb, pipSuction, pipLiq);
  group.add(pipGroup);

  const ringActiveMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x0284c7,
      side: THREE.DoubleSide,
    }),
  );

  // Initial Reactant Prep Station (Unobstructed right-front bench): R1 (S2O8^2-) + R2 (KI) -> Master Reaction Beaker
  const r1Beaker = track(
    createLabeledReactantBeaker({
      radius: 0.022,
      height: 0.062,
      liquidColor: 0xbae6fd,
      liquidOpacity: 0.44,
      liquidFill: 0.68,
      formulaText: 'S₂O₈²⁻',
      subText: '50 mL',
      accentHex: '#0284c7',
      isSoftwareGl: mats.isSoftwareGl,
      maxAnisotropy,
      userData: { isTitrationR1Beaker: true },
    }),
  );
  r1Beaker.group.position.set(...R1_BEAKER_POS);
  group.add(r1Beaker.group);

  const r2Beaker = track(
    createLabeledReactantBeaker({
      radius: 0.022,
      height: 0.062,
      liquidColor: 0xfef9c3,
      liquidOpacity: 0.48,
      liquidFill: 0.68,
      formulaText: 'KI',
      subText: '50 mL',
      accentHex: '#d97706',
      isSoftwareGl: mats.isSoftwareGl,
      maxAnisotropy,
      userData: { isTitrationR2Beaker: true },
    }),
  );
  r2Beaker.group.position.set(...R2_BEAKER_POS);
  group.add(r2Beaker.group);

  const masterMixBeaker = track(
    createLabeledReactantBeaker({
      radius: 0.03,
      height: 0.074,
      liquidColor: 0xe0f2fe,
      liquidOpacity: 0.8,
      liquidFill: 0.0,
      formulaText: 'المزيج',
      subText: 'V_T = 100 mL',
      accentHex: '#0f766e',
      isSoftwareGl: mats.isSoftwareGl,
      maxAnisotropy,
      userData: { isMasterMixBeaker: true },
    }),
  );
  masterMixBeaker.setHighlight(false);
  masterMixBeaker.group.position.set(...MASTER_MIX_BEAKER_POS);
  group.add(masterMixBeaker.group);

  const colorTmp = new THREE.Color();

  const loader = createConfiguredGltfLoader();
  loader.load(
    suiviTitrationUrl,
    (gltf) => {
      if (isDisposed) {
        disposeGlbScene(gltf.scene);
        return;
      }

      gltfRoot = gltf.scene;
      group.add(gltfRoot);

      // Hide preview studio stage so experiment sits directly on bench.glb
      gltfRoot.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const n = obj.name;
        if (n === 'Preview_Backdrop' || n === 'Preview_Granite_Top' || n === 'Preview_Titrant_Drop') {
          obj.visible = false;
        }
      });

      // Unified Dark-Field Fresnel glass, crystalline ice cubes, crisp scales, and 5-tier renderOrder
      applyUnifiedLabGlassToScene(gltfRoot, mats.isSoftwareGl, maxAnisotropy);

      gltfRoot.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || !obj.visible) return;
        const mList = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mList) {
          if (!m) continue;
          if (m.name === 'Ice_Bath_Water_Mat' && m instanceof THREE.MeshStandardMaterial) {
            m.color.setHex(0x38bdf8);
          } else if (m.name === 'Titrant_Liquid_Mat' && m instanceof THREE.MeshStandardMaterial) {
            // Sea-blue / turquoise color for the burette titrant solution
            m.color.setHex(0x06b6d4);
            m.opacity = mats.isSoftwareGl ? 0.56 : 0.54;
          } else if (m.name === 'Titrant_Meniscus_Mat' && m instanceof THREE.MeshStandardMaterial) {
            m.color.setHex(0x0369a1);
            m.opacity = 0.88;
          } else if (m.name === 'Stopwatch_LCD_Mat' && m instanceof THREE.MeshStandardMaterial) {
            m.map = stopwatchLcd.texture;
            m.emissiveMap = stopwatchLcd.texture;
            m.emissive = new THREE.Color(0xffffff);
            m.emissiveIntensity = 0.04;
            m.roughness = 0.55;
            m.metalness = 0.0;
            m.envMapIntensity = 0.18;
            m.needsUpdate = true;
          }
        }
      });

      // 1. Titration Beaker Assembly Pivot + Solution + Meniscus
      const titParts = [
        'Titration_Beaker',
        'Beaker_Graduations',
        'Titration_Solution',
        'Titration_Meniscus',
      ]
        .map((n) => gltfRoot!.getObjectByName(n))
        .filter((o): o is THREE.Object3D => Boolean(o));
      if (titParts.length > 0) {
        titrationBeakerPivot = new THREE.Group();
        titrationBeakerPivot.position.set(...TITRATION_STIRRER_POS);
        for (const p of titParts) {
          p.position.sub(titrationBeakerPivot.position);
          titrationBeakerPivot.add(p);
        }
        gltfRoot.add(titrationBeakerPivot);
      }

      const titSolNode = gltfRoot.getObjectByName('Titration_Solution');
      if (titSolNode instanceof THREE.Mesh) {
        titrationLiqMesh = titSolNode;
        titrationBaseY = titSolNode.position.y;
        titrationLiqMat = track(
          cloneGlbPhysicalMat(titSolNode.material as THREE.Material, 0xe0f2fe),
        );
        tuneGlbGlassAndLiquidMaterial(titrationLiqMat, mats.isSoftwareGl, 'liquid');
        titSolNode.material = titrationLiqMat;
      }
      const titMenNode = gltfRoot.getObjectByName('Titration_Meniscus');
      if (titMenNode instanceof THREE.Mesh) {
        titrationMeniscusMesh = titMenNode;
        titrationMeniscusMat = track(
          cloneGlbPhysicalMat(titMenNode.material as THREE.Material, 0xe0f2fe),
        );
        tuneGlbGlassAndLiquidMaterial(titrationMeniscusMat, mats.isSoftwareGl, 'liquid');
        titMenNode.material = titrationMeniscusMat;
      }

      // 2. Burette liquid column, meniscus, drop spawn, and stopcock valve pivot
      const burLiqNode = gltfRoot.getObjectByName('Burette_Liquid_Column');
      if (burLiqNode instanceof THREE.Mesh) {
        buretteLiqMesh = burLiqNode;
      }
      const burMenNode = gltfRoot.getObjectByName('Burette_Meniscus');
      if (burMenNode instanceof THREE.Mesh) {
        buretteMeniscusMesh = burMenNode;
      }
      const dropPt = gltfRoot.getObjectByName('Drop_Spawn_Point');
      if (dropPt) {
        dropSpawnPos.copy(dropPt.position);
      }

      const valveNode = gltfRoot.getObjectByName('Burette_Stopcock_Valve');
      if (valveNode) {
        valveNode.userData = { isStopcockValve: true };
        stopcockHandlePivot = new THREE.Group();
        stopcockHandlePivot.position.copy(valveNode.position);
        valveNode.position.set(0, 0, 0);
        stopcockHandlePivot.add(valveNode);
        gltfRoot.add(stopcockHandlePivot);
      }

      // 3. Magnetic Stir Bar pivot
      const stirBarNode = gltfRoot.getObjectByName('Magnetic_Stir_Bar');
      if (stirBarNode) {
        stirBarPivot = new THREE.Group();
        stirBarPivot.position.copy(stirBarNode.position);
        stirBarNode.position.set(0, 0, 0);
        stirBarPivot.add(stirBarNode);
        gltfRoot.add(stirBarPivot);
      }

      // 4. Starch Dropper Assembly pivot (cap + collar + bulb + stem + liquid)
      const starchPartNames = [
        'Starch_Cap',
        'Starch_Collar',
        'Starch_Dropper_Bulb',
        'Starch_Pipette_Stem',
        'Starch_Pipette_Liquid',
      ];
      const starchParts = starchPartNames
        .map((n) => gltfRoot!.getObjectByName(n))
        .filter((o): o is THREE.Object3D => Boolean(o));
      if (starchParts.length > 0) {
        starchDropperPivot = new THREE.Group();
        starchDropperPivot.position.set(...STARCH_BOTTLE_POS);
        for (const p of starchParts) {
          p.position.sub(starchDropperPivot.position);
          p.userData = { isStarchDropper: true };
          starchDropperPivot.add(p);
        }
        gltfRoot.add(starchDropperPivot);
      }
      starchBulbNode = gltfRoot.getObjectByName('Starch_Dropper_Bulb') ?? null;
      if (starchBulbNode) {
        starchBulbBaseScale.copy(starchBulbNode.scale);
      }
      const starchBottleNode =
        gltfRoot.getObjectByName('Starch_Bottle_Glass') ??
        gltfRoot.getObjectByName('Starch_Dropper_Bottle');
      if (starchBottleNode) {
        starchBottleNode.userData = { isStarchDropper: true };
      }

      // 5. 7 Ice Cubes inside Quench_Ice_Bath
      iceCubes = [];
      for (let i = 1; i <= 7; i++) {
        const cube = gltfRoot.getObjectByName(`Ice_Cube_${i}`);
        if (cube) {
          iceCubes.push({ obj: cube, baseY: cube.position.y });
        }
      }

      // 6. Bind all 10 Sample Beakers (#1..#10) + raycast userData + active ring & badge
      sampleCups = [];
      for (let i = 0; i < 10; i++) {
        const glassNode = gltfRoot.getObjectByName(`Sample_Beaker_${i + 1}`);
        const liqNode = gltfRoot.getObjectByName(`Sample_Liquid_${i + 1}`);
        const numNode = gltfRoot.getObjectByName(`Sample_Number_${i + 1}`);
        if (!(glassNode instanceof THREE.Mesh) || !(liqNode instanceof THREE.Mesh)) {
          continue;
        }

        glassNode.userData = { isSampleCup: true, sampleIndex: i };
        liqNode.userData = { isSampleCup: true, sampleIndex: i };
        if (numNode) {
          numNode.userData = { isSampleCup: true, sampleIndex: i };
        }

        const clonedLiqMat = track(
          cloneGlbPhysicalMat(liqNode.material as THREE.Material, 0xd97706),
        );
        tuneGlbGlassAndLiquidMaterial(clonedLiqMat, mats.isSoftwareGl, 'liquid');
        liqNode.material = clonedLiqMat;

        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.022, 0.0265, 24),
          ringActiveMat,
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(glassNode.position.x, glassNode.position.y + 0.002, glassNode.position.z);
        ring.visible = false;
        group.add(ring);

        const badge = track(createCupNumberBadge(i, maxAnisotropy));
        badge.sprite.position.set(
          glassNode.position.x,
          glassNode.position.y + 0.078,
          glassNode.position.z,
        );
        badge.sprite.userData = { isSampleCup: true, sampleIndex: i };
        group.add(badge.sprite);

        sampleCups.push({
          glassMesh: glassNode,
          liqMesh: liqNode,
          liqMat: clonedLiqMat,
          ring,
          badge,
          basePos: glassNode.position.clone(),
          baseScaleY: liqNode.scale.y || 1.0,
        });
      }

      // 7. Build movingCupGroup & quenchedCupGroup by cloning Sample_Beaker_1
      if (sampleCups.length > 0) {
        const refGlass = sampleCups[0].glassMesh;
        const refLiq = sampleCups[0].liqMesh;

        const mGlass = new THREE.Mesh(refGlass.geometry, refGlass.material);
        mGlass.renderOrder = LAB_GLASS_CONFIG.renderOrder.GLASS;
        movingCupLiqMat = track(
          cloneGlbPhysicalMat(refLiq.material as THREE.Material, 0xd97706),
        );
        tuneGlbGlassAndLiquidMaterial(movingCupLiqMat, mats.isSoftwareGl, 'liquid');
        movingCupLiqMesh = new THREE.Mesh(refLiq.geometry, movingCupLiqMat);
        movingCupLiqMesh.renderOrder = LAB_GLASS_CONFIG.renderOrder.LIQUID;
        movingCupGroup.add(mGlass, movingCupLiqMesh);

        const qGlass = new THREE.Mesh(refGlass.geometry, refGlass.material);
        qGlass.renderOrder = LAB_GLASS_CONFIG.renderOrder.GLASS;
        qGlass.userData = { isQuenchedCup: true };
        quenchedCupLiqMat = track(
          cloneGlbPhysicalMat(refLiq.material as THREE.Material, 0xd97706),
        );
        tuneGlbGlassAndLiquidMaterial(quenchedCupLiqMat, mats.isSoftwareGl, 'liquid');
        const qLiq = new THREE.Mesh(refLiq.geometry, quenchedCupLiqMat);
        qLiq.renderOrder = LAB_GLASS_CONFIG.renderOrder.LIQUID;
        attachGlassBackSideLayers([mGlass, qGlass], mats.isSoftwareGl);
        qLiq.renderOrder = 6;
        qLiq.userData = { isQuenchedCup: true };
        quenchedCupGroup.add(qGlass, qLiq);
      }

      update(lastVs, lastElapsed, 0.016);
      onLoaded?.();
    },
    undefined,
    (err) => {
      console.error('Failed to load suivititration.glb:', err);
    },
  );

  const update = (vs: Record<string, number>, elapsed: number, dtFrame: number) => {
    lastVs = vs;
    lastElapsed = elapsed;
    if (!gltfRoot) return;

    const inBath = (vs.sampleInIceBath ?? 0) > 0.5;
    const inFlask = (vs.sampleInFlask ?? 0) > 0.5;
    const activeIdx = Math.round(vs.activeSampleIndex ?? -1);
    const sampleToIceAnim = (vs.sampleToIceAnim ?? 0) > 0.5;
    const transferToFlaskAnim = (vs.transferToFlaskAnim ?? 0) > 0.5;
    const flaskHex = Math.round(vs.flaskColorHex ?? 0xe0f2fe);
    const quenchedHex = Math.round(vs.quenchedColorHex ?? flaskHex);
    const mainHex = Math.round(vs.mainBeakerColorHex ?? 0xd97706);
    const stirSpd = vs.stirSpeed ?? 2.2;
    const starchAdded = (vs.starchAdded ?? 0) > 0.5;
    const starchEpoch = vs.starchAnimStartEpochMs ?? 0;

    if (starchAdded && !prevStarchAdded) {
      starchAnimStartMs = starchEpoch > 0 ? starchEpoch : Date.now();
    } else if (starchEpoch > 0 && (vs.starchAddingAnim ?? 0) > 0.5) {
      starchAnimStartMs = starchEpoch;
    } else if (!starchAdded) {
      starchAnimStartMs = 0;
    }
    prevStarchAdded = starchAdded;

    // 1. Live 3D Stopwatch LCD & Initial Reactants Prep Beakers
    const stopwatchSec = vs.stopwatchSec ?? 0;
    const isMixed = (vs.reactantsMixed ?? 0) > 0.5;
    const r1Added = (vs.titrationR1Added ?? 0) > 0.5 || isMixed;
    const r2Added = (vs.titrationR2Added ?? 0) > 0.5 || isMixed;
    const preMixActive = (vs.preMixReacting ?? 0) > 0.5;
    const pipActive = (vs.pipetteDistributing ?? 0) > 0.5;
    const pipStartMs = vs.pipetteStartEpochMs ?? 0;
    const pipSec = pipActive && pipStartMs > 0 ? Math.max(0, (Date.now() - pipStartMs) / 1000) : 0;
    const pipState = pipActive && pipStartMs > 0 ? computePipetteDistributionState(pipSec) : null;
    const distributedCount = Math.round(vs.pipetteDistributedCount ?? (isMixed ? 10 : 0));
    const labelsOn = (vs.showLabels ?? 1) > 0.5;

    stopwatchLcd.drawStopwatch(stopwatchSec, isMixed && stopwatchSec > 0.01);

    // Smoothly clear the 3 prep beakers to the side & fade out once 10/10 distribution completes
    if (isMixed && !preMixActive && !pipActive && distributedCount >= 10) {
      prepFadeProgress = Math.min(1, prepFadeProgress + Math.max(0.016, dtFrame) * 0.95);
    } else if (!isMixed || distributedCount < 10) {
      prepFadeProgress = 0;
    }
    const prepFadeEase = easeInOutCubic(prepFadeProgress);
    const prepOpacity = 1 - prepFadeEase;
    const prepSlideX = prepFadeEase * 0.22;

    if (activeDragKind !== 'mixTitrationR1') {
      r1Beaker.group.position.set(R1_BEAKER_POS[0] + prepSlideX, R1_BEAKER_POS[1], R1_BEAKER_POS[2]);
      r1Beaker.group.rotation.set(0, 0, 0);
    }
    if (activeDragKind !== 'mixTitrationR2') {
      r2Beaker.group.position.set(R2_BEAKER_POS[0] + prepSlideX, R2_BEAKER_POS[1], R2_BEAKER_POS[2]);
      r2Beaker.group.rotation.set(0, 0, 0);
    }
    masterMixBeaker.group.position.set(
      MASTER_MIX_BEAKER_POS[0] + prepSlideX,
      MASTER_MIX_BEAKER_POS[1],
      MASTER_MIX_BEAKER_POS[2],
    );

    r1Beaker.setLabelVisible(labelsOn);
    r2Beaker.setLabelVisible(labelsOn);
    masterMixBeaker.setLabelVisible(labelsOn);
    r1Beaker.setOpacity(prepOpacity);
    r2Beaker.setOpacity(prepOpacity);
    masterMixBeaker.setOpacity(prepOpacity);

    r1Beaker.setFill(r1Added ? 0.03 : 0.68);
    r1Beaker.setHighlight(!r1Added && prepOpacity > 0.5);
    r2Beaker.setFill(r2Added ? 0.03 : 0.68);
    r2Beaker.setHighlight(!r2Added && prepOpacity > 0.5);

    if (isMixed) {
      if (preMixActive && (vs.preMixStartEpochMs ?? 0) > 0) {
        const pmFrac = Math.max(0, Math.min(1, (Date.now() - vs.preMixStartEpochMs) / 2800));
        colorTmp
          .setHex(0xe0f2fe)
          .lerp(new THREE.Color(0xfef08a), Math.min(1, pmFrac * 1.4))
          .lerp(new THREE.Color(mainHex === 0xe0f2fe ? 0xf59e0b : mainHex), Math.max(0, pmFrac - 0.35) / 0.65);
        masterMixBeaker.setColor(colorTmp.getHex());
        masterMixBeaker.setFill(0.88);
        masterMixBeaker.setHighlight(true, 0xf59e0b);
      } else {
        masterMixBeaker.setColor(mainHex);
        // Drain smoothly from 100% -> 0% (-10% per sample distributed), leaving a ~2% bottom film at 10/10
        const exactCount = pipState
          ? pipState.distributedCount + (pipState.phase === 'draw' ? 0.45 : 0)
          : distributedCount;
        const remaining = Math.max(0, 1 - exactCount / 10);
        masterMixBeaker.setFill(Math.max(0.02, 0.88 * remaining));
        masterMixBeaker.setHighlight(false);
      }
    } else if (r1Added && r2Added) {
      masterMixBeaker.setColor(mainHex);
      masterMixBeaker.setFill(0.88);
      masterMixBeaker.setHighlight(false);
    } else if (r1Added || r2Added) {
      masterMixBeaker.setColor(r1Added ? 0xbae6fd : 0xfef08a);
      masterMixBeaker.setFill(0.44);
      masterMixBeaker.setHighlight(true, 0x0f766e);
    } else {
      masterMixBeaker.setFill(0);
      masterMixBeaker.setHighlight(true, 0x0f766e);
    }

    // 2. Magnetic stir bar rotation
    if (stirBarPivot) {
      stirBarPivot.rotation.y = elapsed * stirSpd * 4.2;
    }

    // 3. Ice cubes gentle floating bob inside Quench_Ice_Bath
    for (let i = 0; i < iceCubes.length; i++) {
      const c = iceCubes[i];
      c.obj.position.y = c.baseY + Math.sin(elapsed * 1.6 + i * 1.1) * 0.0014;
    }

    // 4. Burette zeroing & stopcock valve rotation + falling drop + 50 mL meniscus tracking
    const overWaste = (vs.buretteOverWaste ?? 0) > 0.5;
    const zeroStartMs = vs.buretteZeroStartEpochMs ?? 0;
    const vAddedMl = Math.max(0, Math.min(50, vs.buretteVolumeAddedMl ?? 0));
    const open = (vs.stopcockOpen ?? 0) > 0.5;

    let meniscusY = BURETTE_0ML_Y - (vAddedMl / 50) * (BURETTE_0ML_Y - BURETTE_50ML_Y);
    if (overWaste && zeroStartMs > 0) {
      const zState = computeBuretteZeroingState((Date.now() - zeroStartMs) / 1000);
      smoothStopcockAngle = zState.stopcockAngle;
      meniscusY = lerpNum(BURETTE_50ML_Y + 0.05, BURETTE_0ML_Y, zState.buretteLevelNorm);
      dripDrop.visible = zState.isDraining;
    } else {
      const targetAngle = open ? Math.PI / 2 : 0;
      const damp = 1 - Math.exp(-5.0 * dtFrame);
      smoothStopcockAngle += (targetAngle - smoothStopcockAngle) * damp;
      dripDrop.visible = open && smoothStopcockAngle > 0.25;
    }

    if (stopcockHandlePivot) {
      stopcockHandlePivot.rotation.z = -smoothStopcockAngle;
    }

    if (buretteLiqMesh) {
      const colScale = Math.max(0.03, (meniscusY - BURETTE_COL_BOTTOM_Y) / BURETTE_COL_HEIGHT);
      buretteLiqMesh.scale.y = colScale;
    }
    if (buretteMeniscusMesh) {
      buretteMeniscusMesh.position.y = meniscusY;
    }

    if (dripDrop.visible) {
      const phase = (elapsed * 1.4) % 1;
      dripDrop.position.set(
        dropSpawnPos.x,
        dropSpawnPos.y - phase * (dropSpawnPos.y - (titrationBaseY + 0.032)),
        dropSpawnPos.z,
      );
    }

    // 5. Starch dropper animation when starch indicator is added (unless user is dragging dropper)
    let starchBloomFrac = 1;
    if (starchDropperPivot && activeDragKind !== 'addStarch') {
      if (starchAnimStartMs > 0) {
        const stSec = (Date.now() - starchAnimStartMs) / 1000;
        const totalStarchSec = STARCH_ADD_SEC;
        if (stSec < totalStarchSec) {
          const p = stSec / totalStarchSec;
          const aboveBottle: [number, number, number] = [
            STARCH_BOTTLE_POS[0],
            0.125,
            STARCH_BOTTLE_POS[2],
          ];
          const overBeaker: [number, number, number] = [
            TITRATION_BEAKER_XZ[0],
            0.132,
            TITRATION_BEAKER_XZ[1],
          ];
          if (p < 0.2) {
            const pos = lerpArcPos(STARCH_BOTTLE_POS, aboveBottle, p / 0.2, 0.01);
            starchDropperPivot.position.set(...pos);
            starchDropperPivot.rotation.set(0, 0, 0);
            starchDrop.visible = false;
            starchSwirlRing.visible = false;
            starchBloomFrac = 0;
          } else if (p < 0.42) {
            const mv = (p - 0.2) / 0.22;
            const pos = lerpArcPos(aboveBottle, overBeaker, mv, 0.045);
            starchDropperPivot.position.set(...pos);
            starchDropperPivot.rotation.set(0, 0, lerpNum(0, -0.18, easeInOutCubic(mv)));
            starchDrop.visible = false;
            starchSwirlRing.visible = false;
            starchBloomFrac = 0;
          } else if (p < 0.74) {
            starchDropperPivot.position.set(...overBeaker);
            starchDropperPivot.rotation.set(0, 0, -0.18);
            const dropPhaseAll = (p - 0.42) / 0.32; // 0..1 across 3 drops
            const singleDrop = (dropPhaseAll * 3) % 1;
            const squeeze = Math.sin(Math.PI * singleDrop) * 0.28;
            if (starchBulbNode) {
              starchBulbNode.scale.set(
                starchBulbBaseScale.x * (1 - squeeze),
                starchBulbBaseScale.y * (1 + squeeze * 0.22),
                starchBulbBaseScale.z * (1 - squeeze),
              );
            }
            starchDrop.visible = true;
            starchDrop.position.set(
              TITRATION_BEAKER_XZ[0],
              0.125 - singleDrop * 0.058,
              TITRATION_BEAKER_XZ[1],
            );
            starchBloomFrac = Math.min(1, Math.max(0, (dropPhaseAll - 0.16) / 0.55));
            starchSwirlRing.visible = dropPhaseAll > 0.16;
            const ringScale = 0.8 + Math.min(1, dropPhaseAll) * 2.4;
            starchSwirlRing.scale.setScalar(ringScale);
            starchSwirlMat.opacity = Math.max(0, 0.65 * (1 - dropPhaseAll));
          } else if (p < 0.91) {
            const ret = (p - 0.74) / 0.17;
            const pos = lerpArcPos(overBeaker, aboveBottle, ret, 0.04);
            starchDropperPivot.position.set(...pos);
            starchDropperPivot.rotation.set(0, 0, lerpNum(-0.18, 0, easeInOutCubic(ret)));
            if (starchBulbNode) starchBulbNode.scale.copy(starchBulbBaseScale);
            starchDrop.visible = false;
            starchSwirlRing.visible = false;
          } else {
            const pos = lerpArcPos(aboveBottle, STARCH_BOTTLE_POS, (p - 0.91) / 0.09, 0.0);
            starchDropperPivot.position.set(...pos);
            starchDropperPivot.rotation.set(0, 0, 0);
            if (starchBulbNode) starchBulbNode.scale.copy(starchBulbBaseScale);
            starchDrop.visible = false;
            starchSwirlRing.visible = false;
          }
        } else {
          starchDropperPivot.position.set(...STARCH_BOTTLE_POS);
          starchDropperPivot.rotation.set(0, 0, 0);
          if (starchBulbNode) starchBulbNode.scale.copy(starchBulbBaseScale);
          starchDrop.visible = false;
          starchSwirlRing.visible = false;
        }
      } else {
        starchDropperPivot.position.set(...STARCH_BOTTLE_POS);
        starchDropperPivot.rotation.set(0, 0, 0);
        if (starchBulbNode) starchBulbNode.scale.copy(starchBulbBaseScale);
        starchDrop.visible = false;
        starchSwirlRing.visible = false;
      }
    }

    // 6. Titration beaker color, sample transfer/pour, and post-titration sink discard
    const discardToSinkAnim = (vs.discardToSinkAnim ?? 0) > 0.5;
    if (discardToSinkAnim && (vs.discardToSinkStartEpochMs ?? 0) > 0 && titrationBeakerPivot) {
      const p = Math.max(
        0,
        Math.min(1, (Date.now() - vs.discardToSinkStartEpochMs) / 1000 / DISCARD_TO_SINK_SEC),
      );
      const discardHex = Math.round(vs.discardColorHex ?? 0xe0f2fe);
      sinkPourMat.color.setHex(discardHex);
      if (titrationLiqMat) {
        titrationLiqMat.color.setHex(discardHex);
      }
      if (titrationMeniscusMat) {
        titrationMeniscusMat.color.setHex(discardHex);
      }

      let pourFrac = 0;
      if (p < 0.34) {
        const moveP = p / 0.34;
        const pos = lerpArcPos(TITRATION_STIRRER_POS, SINK_POUR_POS, moveP, 0.14);
        titrationBeakerPivot.position.set(...pos);
        titrationBeakerPivot.rotation.set(0, 0, 0);
        sinkPourStreamMesh.visible = false;
      } else if (p < 0.72) {
        pourFrac = easeInOutCubic((p - 0.34) / 0.38);
        const tiltWave = Math.sin(Math.PI * Math.min(1, pourFrac * 1.05));
        titrationBeakerPivot.position.set(...SINK_POUR_POS);
        titrationBeakerPivot.rotation.set(-0.2 * tiltWave, 0, -1.12 * tiltWave);
        sinkPourStreamMesh.visible = pourFrac > 0.06 && pourFrac < 0.94;
      } else {
        const retP = easeInOutCubic((p - 0.72) / 0.28);
        const pos = lerpArcPos(SINK_POUR_POS, TITRATION_STIRRER_POS, retP, 0.14);
        titrationBeakerPivot.position.set(...pos);
        titrationBeakerPivot.rotation.set(0, 0, 0);
        pourFrac = 1;
        sinkPourStreamMesh.visible = false;
      }

      const remFrac = Math.max(0.02, 1 - pourFrac);
      if (titrationLiqMat) {
        titrationLiqMat.opacity = 0.84 * (1 - pourFrac) + 0.12 * pourFrac;
      }
      if (titrationMeniscusMat) {
        titrationMeniscusMat.opacity = 0.82 * (1 - pourFrac) + 0.15 * pourFrac;
      }
      if (titrationLiqMesh && titrationMeniscusMesh) {
        titrationLiqMesh.scale.y = remFrac;
        titrationMeniscusMesh.position.y = titrationBaseY + 0.032 * (remFrac - 1);
      }

      movingCupGroup.visible = false;
      cupPourStreamMesh.visible = false;
      quenchedCupGroup.visible = false;
    } else {
      if (titrationBeakerPivot) {
        titrationBeakerPivot.position.set(...TITRATION_STIRRER_POS);
        titrationBeakerPivot.rotation.set(0, 0, 0);
      }
      sinkPourStreamMesh.visible = false;

      if (titrationLiqMat) {
        if (starchAdded && starchBloomFrac < 1) {
          colorTmp.setHex(0xfef08a).lerp(new THREE.Color(flaskHex), starchBloomFrac);
        } else {
          colorTmp.setHex(flaskHex);
        }
        titrationLiqMat.color.copy(colorTmp);
        titrationLiqMat.opacity = inFlask ? 0.9 : 0.18;
      }
      if (titrationMeniscusMat) {
        titrationMeniscusMat.color.copy(colorTmp);
        titrationMeniscusMat.opacity = inFlask ? 0.85 : 0.25;
      }

      if (sampleToIceAnim && activeIdx >= 0 && activeIdx < sampleCups.length && (vs.sampleToIceStartEpochMs ?? 0) > 0) {
        const p = Math.max(0, Math.min(1, (Date.now() - vs.sampleToIceStartEpochMs) / 1000 / CUP_TO_ICE_SEC));
        const startPos = sampleCups[activeIdx].basePos;
        const pos = lerpArcPos([startPos.x, startPos.y, startPos.z], ICE_BATH_TARGET, p, 0.12);
        movingCupGroup.visible = true;
        movingCupGroup.position.set(...pos);
        movingCupGroup.rotation.set(0, 0, 0);
        if (movingCupLiqMat) movingCupLiqMat.color.setHex(quenchedHex);
        if (movingCupLiqMesh) {
          movingCupLiqMesh.visible = true;
          movingCupLiqMesh.scale.y = 1;
        }
        cupPourStreamMesh.visible = false;
        quenchedCupGroup.visible = false;
      } else if (transferToFlaskAnim && (vs.transferToFlaskStartEpochMs ?? 0) > 0) {
        const p = Math.max(0, Math.min(1, (Date.now() - vs.transferToFlaskStartEpochMs) / 1000 / CUP_TO_FLASK_SEC));
        movingCupGroup.visible = true;
        if (movingCupLiqMat) movingCupLiqMat.color.setHex(quenchedHex);
        cupPourMat.color.setHex(quenchedHex);

        let pourFrac = 0;
        if (p < 0.45) {
          const pos = lerpArcPos(ICE_BATH_TARGET, FLASK_POUR_TARGET, p / 0.45, 0.11);
          movingCupGroup.position.set(...pos);
          movingCupGroup.rotation.set(0, 0, 0);
          cupPourStreamMesh.visible = false;
        } else if (p < 0.86) {
          pourFrac = easeInOutCubic((p - 0.45) / 0.41);
          movingCupGroup.position.set(...FLASK_POUR_TARGET);
          movingCupGroup.rotation.set(0, 0, Math.sin(Math.PI * Math.min(1, pourFrac)) * 1.05);
          cupPourStreamMesh.visible = pourFrac > 0.08 && pourFrac < 0.95;
        } else {
          const settleP = easeInOutCubic((p - 0.86) / 0.14);
          movingCupGroup.position.set(
            FLASK_POUR_TARGET[0] + settleP * 0.04,
            FLASK_POUR_TARGET[1] + settleP * 0.02,
            FLASK_POUR_TARGET[2],
          );
          movingCupGroup.rotation.set(0, 0, lerpNum(0.85, 0, settleP));
          pourFrac = 1;
          cupPourStreamMesh.visible = false;
        }

        if (movingCupLiqMesh) {
          movingCupLiqMesh.visible = 1 - pourFrac > 0.02;
          movingCupLiqMesh.scale.y = Math.max(0.02, 1 - pourFrac);
        }
        if (titrationLiqMat) {
          titrationLiqMat.opacity = 0.18 + pourFrac * 0.72;
        }
        if (titrationLiqMesh && titrationMeniscusMesh) {
          const lvl = 0.35 + 0.65 * pourFrac;
          titrationLiqMesh.scale.y = lvl;
          titrationMeniscusMesh.position.y = titrationBaseY + 0.032 * (lvl - 1);
        }
        quenchedCupGroup.visible = false;
      } else {
        movingCupGroup.visible = false;
        cupPourStreamMesh.visible = false;
        quenchedCupGroup.visible = inBath && !inFlask;
        if (activeDragKind !== 'iceToFlask') {
          quenchedCupGroup.position.set(...ICE_BATH_TARGET);
        }
        if (quenchedCupGroup.visible && quenchedCupLiqMat) {
          quenchedCupLiqMat.color.setHex(quenchedHex);
          quenchedCupLiqMat.opacity = 0.9;
        }
        if (titrationLiqMesh && titrationMeniscusMesh) {
          titrationLiqMesh.scale.y = 1;
          titrationMeniscusMesh.position.y = titrationBaseY;
        }
      }
    }

    // 7. Step 2 Pipette distribution wave across Sample_Beaker_1..10 (single source of truth)
    if (pipState && !pipState.isDone && sampleCups.length === 10) {
      const restPos: [number, number, number] = [
        MASTER_MIX_BEAKER_POS[0] + 0.055,
        0.145,
        MASTER_MIX_BEAKER_POS[2] + 0.01,
      ];
      const offscreenStandPos: [number, number, number] = [0.54, 0.2, 0.14];
      const masterHover: [number, number, number] = [
        MASTER_MIX_BEAKER_POS[0],
        0.108,
        MASTER_MIX_BEAKER_POS[2],
      ];
      const masterDip: [number, number, number] = [
        MASTER_MIX_BEAKER_POS[0],
        0.048,
        MASTER_MIX_BEAKER_POS[2],
      ];
      const cupHover = (idx: number): [number, number, number] => {
        const p = sampleCups[idx].basePos;
        return [p.x, p.y + 0.078, p.z];
      };
      const cupDispense = (idx: number): [number, number, number] => {
        const p = sampleCups[idx].basePos;
        return [p.x, p.y + 0.048, p.z];
      };

      let curPos: [number, number, number] = restPos;
      let cursor = 0;
      let resolved = false;
      let pipFadeOut = 1;

      if (pipSec < cursor + PIPETTE_MOVE_SEC) {
        curPos = lerpArcPos(restPos, masterHover, (pipSec - cursor) / PIPETTE_MOVE_SEC, 0.03);
        resolved = true;
      }
      cursor += PIPETTE_MOVE_SEC;

      for (let idx = 0; !resolved && idx < 3; idx++) {
        if (pipSec < cursor + PIPETTE_DRAW_SEC) {
          const p = (pipSec - cursor) / PIPETTE_DRAW_SEC;
          curPos =
            p < 0.25
              ? lerpArcPos(masterHover, masterDip, p / 0.25, 0)
              : p < 0.78
                ? masterDip
                : lerpArcPos(masterDip, masterHover, (p - 0.78) / 0.22, 0);
          resolved = true;
          break;
        }
        cursor += PIPETTE_DRAW_SEC;

        if (pipSec < cursor + PIPETTE_MOVE_SEC) {
          curPos = lerpArcPos(
            masterHover,
            cupHover(idx),
            (pipSec - cursor) / PIPETTE_MOVE_SEC,
            0.04,
          );
          resolved = true;
          break;
        }
        cursor += PIPETTE_MOVE_SEC;

        if (pipSec < cursor + PIPETTE_DISPENSE_SEC) {
          const p = (pipSec - cursor) / PIPETTE_DISPENSE_SEC;
          curPos =
            p < 0.22
              ? lerpArcPos(cupHover(idx), cupDispense(idx), p / 0.22, 0)
              : p < 0.82
                ? cupDispense(idx)
                : lerpArcPos(cupDispense(idx), cupHover(idx), (p - 0.82) / 0.18, 0);
          resolved = true;
          break;
        }
        cursor += PIPETTE_DISPENSE_SEC;

        if (pipSec < cursor + PIPETTE_MOVE_SEC) {
          curPos = lerpArcPos(
            cupHover(idx),
            masterHover,
            (pipSec - cursor) / PIPETTE_MOVE_SEC,
            0.035,
          );
          resolved = true;
          break;
        }
        cursor += PIPETTE_MOVE_SEC;
      }

      let prevPos: [number, number, number] = masterHover;
      for (let idx = 3; idx < 10; idx++) {
        const bp = sampleCups[idx].basePos;
        const target: [number, number, number] = [bp.x, bp.y + 0.068, bp.z];
        if (!resolved && pipSec < cursor + PIPETTE_FAST_CUP_SEC) {
          const p = (pipSec - cursor) / PIPETTE_FAST_CUP_SEC;
          curPos = lerpArcPos(prevPos, target, easeInOutCubic(p), 0.028);
          resolved = true;
        }
        prevPos = target;
        cursor += PIPETTE_FAST_CUP_SEC;
      }

      if (!resolved && pipSec < cursor + PIPETTE_RETURN_STAND_SEC) {
        const p = Math.max(0, Math.min(1, (pipSec - cursor) / PIPETTE_RETURN_STAND_SEC));
        // Smoothly sweep off to the side rack & fade out so pipette never hovers in mid-air
        curPos = lerpArcPos(prevPos, offscreenStandPos, easeInOutCubic(p), 0.05);
        pipFadeOut = Math.max(0, 1 - p * 1.15);
      }

      pipGroup.visible = pipFadeOut > 0.02;
      pipGroup.position.set(...curPos);
      pipStemMat.opacity = (mats.isSoftwareGl ? 0.11 : 0.09) * pipFadeOut;
      pipLiqMat.color.setHex(mainHex);
      pipLiqMat.opacity = 0.88 * pipFadeOut;
      pipSuctionMat.transparent = pipFadeOut < 0.99;
      pipSuctionMat.opacity = pipFadeOut;
      pipLiq.scale.y = Math.max(0.05, pipState.pipetteFillNorm);
      const sq = pipState.bulbSqueeze;
      pipSuction.scale.set(0.95 * (1 - sq * 0.4), 1.35 * (1 + sq * 0.25), 0.95 * (1 - sq * 0.4));
    } else {
      pipGroup.visible = false;
    }

    // 8. 10 Sample Beakers state
    for (let i = 0; i < sampleCups.length; i++) {
      const cup = sampleCups[i];
      const cHex = Math.round(vs[`cupHex_${i}`] ?? 0xd97706);
      const isTitrated = (vs[`cupTitrated_${i}`] ?? 0) > 0.5;
      const isFilled = (vs[`cupFilled_${i}`] ?? 0) > 0.5;
      const isSelected = i === activeIdx;

      cup.liqMat.color.setHex(cHex);
      const heldInTransitOrBath =
        isSelected && (sampleToIceAnim || (inBath && !inFlask));
      cup.glassMesh.visible = !heldInTransitOrBath;
      cup.ring.visible = isSelected && !isTitrated;
      if (!(activeDragKind === 'sampleToIce' && activeDragSampleIdx === i)) {
        cup.glassMesh.position.copy(cup.basePos);
        cup.liqMesh.position.copy(cup.basePos);
      }

      if (pipState) {
        const fillLvl = Math.max(i < distributedCount ? 1 : 0, pipState.cupFillLevels[i] ?? 0);
        cup.liqMesh.visible = !heldInTransitOrBath && fillLvl > 0.02 && !isTitrated;
        cup.liqMesh.scale.y = cup.baseScaleY * Math.max(0.04, fillLvl);
      } else {
        cup.liqMesh.visible = !heldInTransitOrBath && isMixed && isFilled && !isTitrated;
        cup.liqMesh.scale.y = cup.baseScaleY;
      }

      cup.badge.redraw(isTitrated ? 'titrated' : isSelected ? 'active' : 'ready');
    }
  };

  const isBusyAnim = (vs: Record<string, number>) =>
    (vs.buretteOverWaste ?? 0) > 0.5 ||
    (vs.preMixReacting ?? 0) > 0.5 ||
    (vs.pipetteDistributing ?? 0) > 0.5 ||
    (vs.sampleToIceAnim ?? 0) > 0.5 ||
    (vs.isCoolingInIceBath ?? 0) > 0.5 ||
    (vs.transferToFlaskAnim ?? 0) > 0.5 ||
    (vs.starchAddingAnim ?? 0) > 0.5 ||
    (vs.discardToSinkAnim ?? 0) > 0.5;

  const getInteractiveCursor: Unit1TitrationGlbSceneHandle['getInteractiveCursor'] = (
    hitObject,
    vs,
  ) => {
    const ud = hitObject.userData ?? {};
    if (ud.isStopcockValve) {
      return 'pointer';
    }
    if (isBusyAnim(vs)) return null;
    const isMixed = (vs.reactantsMixed ?? 0) > 0.5;
    const r1Added = (vs.titrationR1Added ?? 0) > 0.5 || isMixed;
    const r2Added = (vs.titrationR2Added ?? 0) > 0.5 || isMixed;
    const inBath = (vs.sampleInIceBath ?? 0) > 0.5;
    const inFlask = (vs.sampleInFlask ?? 0) > 0.5;
    const starchAdded = (vs.starchAdded ?? 0) > 0.5;

    if (ud.isTitrationR1Beaker && !r1Added) return 'grab';
    if (ud.isTitrationR2Beaker && !r2Added) return 'grab';

    if (ud.isSampleCup && typeof ud.sampleIndex === 'number') {
      const isTitrated = (vs[`cupTitrated_${ud.sampleIndex}`] ?? 0) > 0.5;
      const distDone = Math.round(vs.pipetteDistributedCount ?? (isMixed ? 10 : 0));
      if (isMixed && distDone >= 10 && !inBath && !inFlask && !isTitrated) return 'grab';
      return null;
    }
    if (ud.isQuenchedCup && inBath && !inFlask) {
      return 'grab';
    }
    if (ud.isStarchDropper && inFlask && !starchAdded) {
      return 'grab';
    }
    return null;
  };

  const getBlockedDragHint: Unit1TitrationGlbSceneHandle['getBlockedDragHint'] = (
    hitObject,
    vs,
  ) => {
    const ud = hitObject.userData ?? {};
    const isMixed = (vs.reactantsMixed ?? 0) > 0.5;
    if (ud.isSampleCup) {
      if (!isMixed) {
        return 'امزج المتفاعلين (كأس S₂O₈²⁻ وكأس KI) في البيشر الرئيسي أولاً';
      }
      if ((vs.preMixReacting ?? 0) > 0.5 || (vs.pipetteDistributing ?? 0) > 0.5) {
        return 'انتظر انتهاء توزيع العينات العشر بالماصة العيارية';
      }
      if ((vs.sampleInIceBath ?? 0) > 0.5 || (vs.sampleInFlask ?? 0) > 0.5) {
        return 'أكمل معايرة العينة الحالية قبل سحب عينة جديدة';
      }
    }
    return null;
  };

  const beginDrag: Unit1TitrationGlbSceneHandle['beginDrag'] = (hitObject, vs) => {
    if (!gltfRoot || isBusyAnim(vs)) return null;
    const ud = hitObject.userData ?? {};
    const isMixed = (vs.reactantsMixed ?? 0) > 0.5;
    const r1Added = (vs.titrationR1Added ?? 0) > 0.5 || isMixed;
    const r2Added = (vs.titrationR2Added ?? 0) > 0.5 || isMixed;
    const inBath = (vs.sampleInIceBath ?? 0) > 0.5;
    const inFlask = (vs.sampleInFlask ?? 0) > 0.5;
    const starchAdded = (vs.starchAdded ?? 0) > 0.5;

    if (ud.isTitrationR1Beaker && !r1Added) {
      activeDragKind = 'mixTitrationR1';
      return {
        kind: 'mixTitrationR1',
        planeMode: 'horizontal',
        targetPos: [MASTER_MIX_BEAKER_POS[0], 0.04, MASTER_MIX_BEAKER_POS[2]],
        dropRadius: 0.085,
        hintAr: 'اسحب كأس S₂O₈²⁻ وأفلته فوق بيشر المزيج التفاعلي',
        dropHintAr: '✓ أفلت الآن لسكب محلول S₂O₈²⁻ في المزيج',
        onMove: (pt, inside) => {
          const x = Math.max(0.0, Math.min(0.45, pt.x));
          const z = Math.max(0.02, Math.min(0.22, pt.z));
          r1Beaker.group.position.set(x, inside ? 0.085 : 0.055, z);
          r1Beaker.group.rotation.set(0, 0, inside ? -0.68 : 0);
        },
        onEnd: () => {
          activeDragKind = null;
          r1Beaker.group.position.set(...R1_BEAKER_POS);
          r1Beaker.group.rotation.set(0, 0, 0);
        },
      };
    }

    if (ud.isTitrationR2Beaker && !r2Added) {
      activeDragKind = 'mixTitrationR2';
      return {
        kind: 'mixTitrationR2',
        planeMode: 'horizontal',
        targetPos: [MASTER_MIX_BEAKER_POS[0], 0.04, MASTER_MIX_BEAKER_POS[2]],
        dropRadius: 0.085,
        hintAr: 'اسحب كأس KI وأفلته فوق بيشر المزيج التفاعلي',
        dropHintAr: '✓ أفلت الآن لسكب محلول KI في المزيج',
        onMove: (pt, inside) => {
          const x = Math.max(0.0, Math.min(0.45, pt.x));
          const z = Math.max(0.02, Math.min(0.22, pt.z));
          r2Beaker.group.position.set(x, inside ? 0.085 : 0.055, z);
          r2Beaker.group.rotation.set(0, 0, inside ? 0.68 : 0);
        },
        onEnd: () => {
          activeDragKind = null;
          r2Beaker.group.position.set(...R2_BEAKER_POS);
          r2Beaker.group.rotation.set(0, 0, 0);
        },
      };
    }

    if (ud.isSampleCup && typeof ud.sampleIndex === 'number') {
      const idx = ud.sampleIndex;
      const isTitrated = (vs[`cupTitrated_${idx}`] ?? 0) > 0.5;
      const distDone = Math.round(vs.pipetteDistributedCount ?? (isMixed ? 10 : 0));
      if (!isMixed || distDone < 10 || inBath || inFlask || isTitrated) return null;
      const cup = sampleCups[idx];
      if (!cup) return null;

      activeDragKind = 'sampleToIce';
      activeDragSampleIdx = idx;
      return {
        kind: 'sampleToIce',
        sampleIndex: idx,
        planeMode: 'horizontal',
        targetPos: ICE_BATH_TARGET,
        dropRadius: 0.085,
        hintAr: `اسحب الكأس ${idx + 1} وأفلته في الحمام الجليدي`,
        dropHintAr: `✓ أفلت الآن لوضع الكأس ${idx + 1} في الحمام الجليدي`,
        onMove: (pt) => {
          const x = Math.max(-0.48, Math.min(0.45, pt.x));
          const z = Math.max(-0.14, Math.min(0.14, pt.z));
          cup.glassMesh.position.set(x, 0.075, z);
          cup.liqMesh.position.set(x, 0.075, z);
        },
        onEnd: () => {
          activeDragKind = null;
          activeDragSampleIdx = -1;
          cup.glassMesh.position.copy(cup.basePos);
          cup.liqMesh.position.copy(cup.basePos);
        },
      };
    }

    if (ud.isQuenchedCup && inBath && !inFlask) {
      activeDragKind = 'iceToFlask';
      return {
        kind: 'iceToFlask',
        planeMode: 'horizontal',
        targetPos: [TITRATION_BEAKER_XZ[0], 0.06, TITRATION_BEAKER_XZ[1]],
        dropRadius: 0.095,
        hintAr: 'اسحب الكأس المبرّد وأفلته فوق بيشر المعايرة',
        dropHintAr: '✓ أفلت الآن لإفراغ العينة في بيشر المعايرة',
        onMove: (pt) => {
          const x = Math.max(-0.2, Math.min(0.45, pt.x));
          const z = Math.max(-0.14, Math.min(0.14, pt.z));
          quenchedCupGroup.position.set(x, 0.125, z);
        },
        onEnd: () => {
          activeDragKind = null;
          quenchedCupGroup.position.set(...ICE_BATH_TARGET);
        },
      };
    }

    if (ud.isStarchDropper && inFlask && !starchAdded && starchDropperPivot) {
      activeDragKind = 'addStarch';
      return {
        kind: 'addStarch',
        planeMode: 'horizontal',
        targetPos: [TITRATION_BEAKER_XZ[0], 0.08, TITRATION_BEAKER_XZ[1]],
        dropRadius: 0.095,
        hintAr: 'اسحب قطّارة صمغ النشاء وأفلتها فوق بيشر المعايرة',
        dropHintAr: '✓ أفلت الآن لإضافة قطرات صمغ النشاء',
        onMove: (pt) => {
          const x = Math.max(-0.15, Math.min(0.35, pt.x));
          const z = Math.max(-0.14, Math.min(0.14, pt.z));
          starchDropperPivot!.position.set(x, 0.132, z);
          starchDropperPivot!.rotation.set(0, 0, -0.15);
        },
        onEnd: () => {
          activeDragKind = null;
          starchDropperPivot!.position.set(...STARCH_BOTTLE_POS);
          starchDropperPivot!.rotation.set(0, 0, 0);
        },
      };
    }

    return null;
  };

  const handleInteractiveClick: Unit1TitrationGlbSceneHandle['handleInteractiveClick'] = (
    hitObject,
    vs,
  ) => {
    const ud = hitObject.userData ?? {};
    if (ud.isStopcockValve) {
      return { action: 'toggleDrip' };
    }
    const isMixed = (vs.reactantsMixed ?? 0) > 0.5;
    if (ud.isTitrationR1Beaker && !((vs.titrationR1Added ?? 0) > 0.5 || isMixed)) {
      return { action: 'mixTitrationR1' };
    }
    if (ud.isTitrationR2Beaker && !((vs.titrationR2Added ?? 0) > 0.5 || isMixed)) {
      return { action: 'mixTitrationR2' };
    }
    if (ud.isQuenchedCup && (vs.sampleInIceBath ?? 0) > 0.5 && (vs.sampleInFlask ?? 0) <= 0.5 && !isBusyAnim(vs)) {
      return { action: 'iceToFlask' };
    }
    if (ud.isStarchDropper && (vs.sampleInFlask ?? 0) > 0.5 && (vs.starchAdded ?? 0) <= 0.5 && !isBusyAnim(vs)) {
      return { action: 'addStarch' };
    }
    return null;
  };

  return {
    group,
    update,
    beginDrag,
    getBlockedDragHint,
    getInteractiveCursor,
    handleInteractiveClick,
    dispose: () => {
      isDisposed = true;
      if (gltfRoot) {
        disposeGlbScene(gltfRoot);
      }
      disposeApparatusTree(group, disposables);
    },
  };
}

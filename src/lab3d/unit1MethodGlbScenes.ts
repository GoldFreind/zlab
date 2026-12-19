import * as THREE from 'three';
import conducSuiviUrl from '../../conducsuivi.glb?url';
import gasPressSuiviUrl from '../../gaspresssuivi.glb?url';
import gasVolUrl from '../../gasvol.glb?url';
import { ApparatusDragSession, SceneDragAction } from './apparatusFactory';
import {
  createConfiguredGltfLoader,
  createLabeledReactantBeaker,
  createSageLcdRenderer,
  createWatchGlassWithMgRibbon,
  disposeGlbScene,
} from './glbLoader';
import { LabMaterialLibrary, disposeApparatusTree } from './materials';
import { applyUnifiedLabGlassToScene } from '../utils/labGlassMaterials';

export interface Unit1MethodGlbHandle {
  group: THREE.Group;
  update: (vs: Record<string, number>, elapsed: number, dtFrame: number) => void;
  beginDrag?: (
    hitObject: THREE.Object3D,
    vs: Record<string, number>,
  ) => ApparatusDragSession | null;
  getBlockedDragHint?: (
    hitObject: THREE.Object3D,
    vs: Record<string, number>,
  ) => string | null;
  getInteractiveCursor?: (
    hitObject: THREE.Object3D,
    vs: Record<string, number>,
  ) => 'grab' | 'pointer' | null;
  handleInteractiveClick?: (
    hitObject: THREE.Object3D,
    vs: Record<string, number>,
  ) => { action: SceneDragAction; index?: number } | null;
  dispose: () => void;
}

function hidePreviewStageAndTuneMaterials(
  root: THREE.Group,
  isSoftwareGl: boolean,
  maxAnisotropy: number,
  lcdMappings: Record<string, THREE.CanvasTexture>,
): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const n = obj.name;
    if (
      n === 'Preview_Backdrop' ||
      n === 'Preview_Granite_Top' ||
      n.startsWith('Preview_Bubble_') ||
      n.startsWith('Preview_Flask_Bubble_')
    ) {
      obj.visible = false;
    }
  });

  applyUnifiedLabGlassToScene(root, isSoftwareGl, maxAnisotropy);

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.visible) return;
    const mList = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mList) {
      if (!m) continue;
      const lcdTex = lcdMappings[m.name];
      if (lcdTex && m instanceof THREE.MeshStandardMaterial) {
        m.map = lcdTex;
        m.emissiveMap = lcdTex;
        m.emissive = new THREE.Color(0xffffff);
        m.emissiveIntensity = 0.04;
        m.roughness = 0.55;
        m.metalness = 0.0;
        m.envMapIntensity = 0.18;
        m.needsUpdate = true;
      } else if ((m.name === 'Trough_Water_Mat' || m.name === 'Acid_HCl_Mat') && m instanceof THREE.MeshStandardMaterial) {
        m.color.setHex(m.name === 'Trough_Water_Mat' ? 0x38bdf8 : 0x7dd3fc);
      } else if (m.name === 'Solution_Liquid_Mat' && m instanceof THREE.MeshStandardMaterial) {
        m.color.setHex(0x60a5fa);
      } else if (m.name === 'Water_Meniscus_Mat' && m instanceof THREE.MeshStandardMaterial) {
        m.color.setHex(0x0284c7);
        m.opacity = 0.72;
      }
    }
  });
}

// ===========================================================================
// METHOD 1: CONDUCTIMETRY (conducsuivi.glb)
// ===========================================================================

export function createUnit1ConductimetryGlbScene(
  mats: LabMaterialLibrary,
  maxAnisotropy: number,
  onLoaded?: () => void,
): Unit1MethodGlbHandle {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  let isDisposed = false;
  let gltfRoot: THREE.Group | null = null;
  let stirBarPivot: THREE.Group | null = null;
  let probeSlideGroup: THREE.Group | null = null;
  let solutionLiquidMesh: THREE.Mesh | null = null;
  let solutionMeniscusMesh: THREE.Mesh | null = null;
  let smoothProbeLift = 0.068;
  let isDraggingProbe = false;
  let activeConductDrag: 'solvent' | 'reactant' | null = null;
  let lastVs: Record<string, number> = {};
  let lastElapsed = 0;

  const COND_BEAKER_POS: [number, number, number] = [0.115, 0.08, 0.005];
  const SOLVENT_POS: [number, number, number] = [-0.032, 0, 0.128];
  const REACTANT_POS: [number, number, number] = [0.038, 0, 0.128];

  const solventBeaker = track(
    createLabeledReactantBeaker({
      radius: 0.019,
      height: 0.055,
      liquidColor: 0xbae6fd,
      liquidOpacity: 0.54,
      liquidFill: 0.72,
      formulaText: 'ماء+أسيتون',
      subText: 'المذيب',
      accentHex: '#0284c7',
      isSoftwareGl: mats.isSoftwareGl,
      userData: { isConductSolventBeaker: true },
    }),
  );
  solventBeaker.group.position.set(...SOLVENT_POS);
  group.add(solventBeaker.group);

  const reactantBeaker = track(
    createLabeledReactantBeaker({
      radius: 0.018,
      height: 0.052,
      liquidColor: 0x93c5fd,
      liquidOpacity: 0.64,
      liquidFill: 0.66,
      formulaText: 'R-Cl',
      subText: '(CH₃)₃C-Cl',
      accentHex: '#4f46e5',
      isSoftwareGl: mats.isSoftwareGl,
      userData: { isConductReactantBeaker: true },
    }),
  );
  reactantBeaker.group.position.set(...REACTANT_POS);
  group.add(reactantBeaker.group);

  const condLcd = track(createSageLcdRenderer(640, 250, maxAnisotropy));
  condLcd.texture.flipY = false;
  const swLcd = track(createSageLcdRenderer(512, 200, maxAnisotropy));
  condLcd.drawMeter({
    topLeft: 'COND',
    topRight: 'K=1.0',
    digits: '0.00',
    unit: 'mS/cm',
    subLine: 'G = 0.00 mS   25 C',
  });
  swLcd.drawStopwatch(0, false);

  const loader = createConfiguredGltfLoader();
  loader.load(
    conducSuiviUrl,
    (gltf) => {
      if (isDisposed) {
        disposeGlbScene(gltf.scene);
        return;
      }

      gltfRoot = gltf.scene;
      group.add(gltfRoot);
      hidePreviewStageAndTuneMaterials(gltfRoot, mats.isSoftwareGl, maxAnisotropy, {
        Conductimeter_LCD_Mat: condLcd.texture,
        Stopwatch_LCD_Mat: swLcd.texture,
      });

      const stirNode = gltfRoot.getObjectByName('Magnetic_Stir_Bar');
      if (stirNode) {
        stirBarPivot = new THREE.Group();
        stirBarPivot.position.copy(stirNode.position);
        stirNode.position.set(0, 0, 0);
        stirBarPivot.add(stirNode);
        gltfRoot.add(stirBarPivot);
      }

      const solLiq = gltfRoot.getObjectByName('Solution_Liquid');
      if (solLiq instanceof THREE.Mesh) solutionLiquidMesh = solLiq;
      const solMen = gltfRoot.getObjectByName('Solution_Meniscus');
      if (solMen instanceof THREE.Mesh) solutionMeniscusMesh = solMen;

      // Group the entire conductivity cell + clamp so it articulates cleanly on Stand_Rod
      const cellParts = [
        'Conductivity_Cell_Glass',
        'Cell_Top_Cap',
        'Cell_Cap_AccentRing',
        'Cell_Cap_Black',
        'Cell_Cap_Red',
        'Cell_Collar_Black',
        'Cell_Collar_Red',
        'Cell_InnerLead_Black',
        'Cell_InnerLead_Red',
        'Cell_Wire_Black',
        'Cell_Wire_Red',
        'Cell_Rim_Guard',
        'Plate_Mount_Black',
        'Plate_Mount_Red',
        'Platinum_Plate_Black',
        'Platinum_Plate_Red',
        'Clamp_Collar',
        'Clamp_Arm',
        'Clamp_Bosshead',
        'Bosshead_Knob',
        'Bosshead_Screw',
      ]
        .map((n) => gltfRoot!.getObjectByName(n))
        .filter((o): o is THREE.Object3D => Boolean(o));

      if (cellParts.length > 0) {
        probeSlideGroup = new THREE.Group();
        for (const p of cellParts) {
          p.userData = { isConductProbe: true };
          probeSlideGroup.add(p);
        }
        gltfRoot.add(probeSlideGroup);
      }

      update(lastVs, lastElapsed, 0.016);
      onLoaded?.();
    },
    undefined,
    (err) => {
      console.error('Failed to load conducsuivi.glb:', err);
    },
  );

  const update = (vs: Record<string, number>, elapsed: number, dtFrame: number) => {
    lastVs = vs;
    lastElapsed = elapsed;
    if (!gltfRoot) return;

    const stirSpd = vs.stirSpeed ?? 2.2;
    if (stirBarPivot) {
      stirBarPivot.rotation.y = elapsed * stirSpd * 4.2;
    }

    const probeImmersed = (vs.probeImmersed ?? 0) > 0.5 || (vs.progressRatio ?? 0) > 0.005;
    if (!isDraggingProbe) {
      const targetLift = probeImmersed ? 0 : 0.068;
      const damp = 1 - Math.exp(-5.5 * dtFrame);
      smoothProbeLift += (targetLift - smoothProbeLift) * damp;
      if (probeSlideGroup) {
        probeSlideGroup.position.y = smoothProbeLift;
      }
    }

    const sigma = vs.sigmaVal ?? 0;
    const gVal = vs.gVal ?? 0;
    const tempC = vs.tempC ?? 25;
    const swSec = vs.stopwatchSec ?? 0;
    const started = (vs.reactionStarted ?? 0) > 0.5 || (vs.progressRatio ?? 0) > 0.002;
    const solventAdded = (vs.conductSolventAdded ?? 0) > 0.5 || started;

    if (activeConductDrag !== 'solvent') {
      solventBeaker.group.position.set(...SOLVENT_POS);
      solventBeaker.group.rotation.set(0, 0, 0);
    }
    if (activeConductDrag !== 'reactant') {
      reactantBeaker.group.position.set(...REACTANT_POS);
      reactantBeaker.group.rotation.set(0, 0, 0);
    }
    const labelsOn = (vs.showLabels ?? 1) > 0.5;
    solventBeaker.setLabelVisible(labelsOn);
    reactantBeaker.setLabelVisible(labelsOn);
    solventBeaker.setFill(solventAdded ? 0.05 : 0.72);
    solventBeaker.setHighlight(!solventAdded);
    reactantBeaker.setFill(started ? 0.05 : 0.66);
    reactantBeaker.setHighlight(!started && solventAdded && probeImmersed);

    if (solutionLiquidMesh) {
      solutionLiquidMesh.visible = solventAdded;
      solutionLiquidMesh.scale.y = started ? 1.0 : 0.76;
    }
    if (solutionMeniscusMesh) {
      solutionMeniscusMesh.visible = solventAdded;
      solutionMeniscusMesh.position.y = started ? 0.0332 : 0.025;
    }

    condLcd.drawMeter({
      topLeft: probeImmersed ? 'COND · LIVE' : 'COND · STBY',
      topRight: 'K=1.0',
      digits: sigma.toFixed(2),
      unit: 'mS/cm',
      subLine: `G=${gVal.toFixed(2)} mS  T=${tempC.toFixed(0)}C`,
    });
    swLcd.drawStopwatch(swSec, started && swSec > 0.01);
  };

  return {
    group,
    update,
    getInteractiveCursor: (hitObject, vs) => {
      const started = (vs.reactionStarted ?? 0) > 0.5 || (vs.progressRatio ?? 0) > 0.002;
      const solventAdded = (vs.conductSolventAdded ?? 0) > 0.5 || started;
      const immersed = (vs.probeImmersed ?? 0) > 0.5 || (vs.progressRatio ?? 0) > 0.005;
      if (hitObject.userData?.isConductSolventBeaker && !solventAdded) return 'grab';
      if (hitObject.userData?.isConductReactantBeaker && !started) return 'grab';
      if (hitObject.userData?.isConductProbe && !immersed) return 'grab';
      return null;
    },
    getBlockedDragHint: (hitObject, vs) => {
      const started = (vs.reactionStarted ?? 0) > 0.5 || (vs.progressRatio ?? 0) > 0.002;
      const solventAdded = (vs.conductSolventAdded ?? 0) > 0.5 || started;
      const immersed = (vs.probeImmersed ?? 0) > 0.5 || (vs.progressRatio ?? 0) > 0.005;
      if (hitObject.userData?.isConductReactantBeaker && !started) {
        if (!solventAdded) return 'اسكب كأس المذيب (ماء + أسيتون) في البيشر أولاً';
        if (!immersed) return 'اغمر خلية الناقلية في المحلول قبل إضافة R-Cl';
      }
      return null;
    },
    beginDrag: (hitObject, vs) => {
      const started = (vs.reactionStarted ?? 0) > 0.5 || (vs.progressRatio ?? 0) > 0.002;
      const solventAdded = (vs.conductSolventAdded ?? 0) > 0.5 || started;
      const immersed = (vs.probeImmersed ?? 0) > 0.5 || (vs.progressRatio ?? 0) > 0.005;

      if (hitObject.userData?.isConductSolventBeaker && !solventAdded) {
        activeConductDrag = 'solvent';
        return {
          kind: 'mixConductSolvent',
          planeMode: 'horizontal',
          targetPos: COND_BEAKER_POS,
          dropRadius: 0.085,
          hintAr: 'اسحب كأس المذيب (ماء + أسيتون) وأفلته فوق بيشر التفاعل',
          dropHintAr: '✓ أفلت الآن لسكب المذيب في البيشر',
          onMove: (pt, inside) => {
            solventBeaker.group.position.set(
              Math.max(-0.15, Math.min(0.28, pt.x)),
              inside ? 0.115 : 0.06,
              Math.max(-0.08, Math.min(0.19, pt.z)),
            );
            solventBeaker.group.rotation.set(0, 0, inside ? -0.68 : 0);
          },
          onEnd: () => {
            activeConductDrag = null;
            solventBeaker.group.position.set(...SOLVENT_POS);
            solventBeaker.group.rotation.set(0, 0, 0);
          },
        };
      }

      if (hitObject.userData?.isConductReactantBeaker && !started && solventAdded && immersed) {
        activeConductDrag = 'reactant';
        return {
          kind: 'mixConductReactant',
          planeMode: 'horizontal',
          targetPos: COND_BEAKER_POS,
          dropRadius: 0.085,
          hintAr: 'اسحب كأس المتفاعل (CH₃)₃C-Cl وأفلته فوق البيشر لبدء التفاعل',
          dropHintAr: '✓ أفلت الآن لسكب المتفاعل والبدء (t = 0)',
          onMove: (pt, inside) => {
            reactantBeaker.group.position.set(
              Math.max(-0.15, Math.min(0.28, pt.x)),
              inside ? 0.115 : 0.06,
              Math.max(-0.08, Math.min(0.19, pt.z)),
            );
            reactantBeaker.group.rotation.set(0, 0, inside ? -0.68 : 0);
          },
          onEnd: () => {
            activeConductDrag = null;
            reactantBeaker.group.position.set(...REACTANT_POS);
            reactantBeaker.group.rotation.set(0, 0, 0);
          },
        };
      }

      if (!hitObject.userData?.isConductProbe || immersed || !probeSlideGroup) return null;
      isDraggingProbe = true;
      return {
        kind: 'immerseProbe',
        planeMode: 'vertical',
        targetPos: [0.115, 0.135, 0.005],
        dropRadius: 0.085,
        hintAr: 'اسحب خلية الناقلية نحو الأسفل لغمرها في البيشر',
        dropHintAr: '✓ أفلت الآن لغمر خلية الناقلية',
        onMove: (pt) => {
          const lift = Math.max(0, Math.min(0.08, pt.y - 0.135));
          probeSlideGroup!.position.y = lift;
        },
        onEnd: () => {
          isDraggingProbe = false;
        },
      };
    },
    handleInteractiveClick: (hitObject, vs) => {
      const started = (vs.reactionStarted ?? 0) > 0.5 || (vs.progressRatio ?? 0) > 0.002;
      const solventAdded = (vs.conductSolventAdded ?? 0) > 0.5 || started;
      const immersed = (vs.probeImmersed ?? 0) > 0.5 || (vs.progressRatio ?? 0) > 0.005;
      if (hitObject.userData?.isConductSolventBeaker && !solventAdded) {
        return { action: 'mixConductSolvent' };
      }
      if (hitObject.userData?.isConductReactantBeaker && !started && solventAdded && immersed) {
        return { action: 'mixConductReactant' };
      }
      return null;
    },
    dispose: () => {
      isDisposed = true;
      if (gltfRoot) disposeGlbScene(gltfRoot);
      disposeApparatusTree(group, disposables);
    },
  };
}

// ===========================================================================
// METHOD 2: GAS PRESSURE (gaspresssuivi.glb)
// ===========================================================================

export function createUnit1PressureGlbScene(
  mats: LabMaterialLibrary,
  maxAnisotropy: number,
  onLoaded?: () => void,
): Unit1MethodGlbHandle {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  let isDisposed = false;
  let gltfRoot: THREE.Group | null = null;
  let stirBarPivot: THREE.Group | null = null;
  let stopperAssembly: THREE.Group | null = null;
  let bleedValvePivot: THREE.Group | null = null;
  let acidLiquidMesh: THREE.Mesh | null = null;
  let acidMeniscusMesh: THREE.Mesh | null = null;
  let mgRibbonNode: THREE.Object3D | null = null;
  let mgBasePos = new THREE.Vector3(0.135, 0.044, 0.011);
  let smoothStopperLift = 0.032;
  let isDraggingStopper = false;
  let activePressDrag: 'acid' | 'mg' | null = null;
  let lastVs: Record<string, number> = {};
  let lastElapsed = 0;

  const PRESS_FLASK_POS: [number, number, number] = [0.115, 0.11, 0.005];
  const PRESS_ACID_POS: [number, number, number] = [-0.035, 0, 0.128];
  const PRESS_MG_POS: [number, number, number] = [0.038, 0, 0.128];

  const pressHclBeaker = track(
    createLabeledReactantBeaker({
      radius: 0.019,
      height: 0.055,
      liquidColor: 0x7dd3fc,
      liquidOpacity: 0.58,
      liquidFill: 0.72,
      formulaText: 'HCl',
      subText: '50 mL',
      accentHex: '#0284c7',
      isSoftwareGl: mats.isSoftwareGl,
      userData: { isPressureAcidBeaker: true },
    }),
  );
  pressHclBeaker.group.position.set(...PRESS_ACID_POS);
  group.add(pressHclBeaker.group);

  const pressWatchGlass = track(
    createWatchGlassWithMgRibbon(mats.isSoftwareGl, { isPressureMgDish: true }),
  );
  pressWatchGlass.group.position.set(...PRESS_MG_POS);
  group.add(pressWatchGlass.group);

  const pressLcd = track(createSageLcdRenderer(640, 250, maxAnisotropy));
  pressLcd.texture.flipY = false;
  const swLcd = track(createSageLcdRenderer(512, 200, maxAnisotropy));
  pressLcd.drawMeter({
    topLeft: 'ABS',
    topRight: 'P',
    digits: '1013',
    unit: 'hPa',
    subLine: 'dP = +0.0 hPa',
  });
  swLcd.drawStopwatch(0, false);

  const bubbleMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xf8fafc,
      roughness: 0.05,
      metalness: 0.0,
      transparent: true,
      opacity: 0.85,
      clearcoat: 1.0,
    }),
  );
  const h2Bubbles: THREE.Mesh[] = [];
  for (let i = 0; i < 24; i++) {
    const b = new THREE.Mesh(
      new THREE.SphereGeometry(0.0014 + (i % 3) * 0.0005, 8, 8),
      bubbleMat,
    );
    b.visible = false;
    b.renderOrder = 8;
    group.add(b);
    h2Bubbles.push(b);
  }

  const loader = createConfiguredGltfLoader();
  loader.load(
    gasPressSuiviUrl,
    (gltf) => {
      if (isDisposed) {
        disposeGlbScene(gltf.scene);
        return;
      }

      gltfRoot = gltf.scene;
      group.add(gltfRoot);
      hidePreviewStageAndTuneMaterials(gltfRoot, mats.isSoftwareGl, maxAnisotropy, {
        Pressiometer_LCD_Mat: pressLcd.texture,
        Stopwatch_LCD_Mat: swLcd.texture,
      });

      const stirNode = gltfRoot.getObjectByName('Magnetic_Stir_Bar');
      if (stirNode) {
        stirBarPivot = new THREE.Group();
        stirBarPivot.position.copy(stirNode.position);
        stirNode.position.set(0, 0, 0);
        stirBarPivot.add(stirNode);
        gltfRoot.add(stirBarPivot);
      }

      mgRibbonNode = gltfRoot.getObjectByName('Mg_Ribbon') ?? null;
      if (mgRibbonNode) {
        mgBasePos.copy(mgRibbonNode.position);
      }
      const aLiq = gltfRoot.getObjectByName('Acid_Liquid');
      if (aLiq instanceof THREE.Mesh) acidLiquidMesh = aLiq;
      const aMen = gltfRoot.getObjectByName('Solution_Meniscus');
      if (aMen instanceof THREE.Mesh) acidMeniscusMesh = aMen;

      const valveNode = gltfRoot.getObjectByName('Bleed_Valve_Handle');
      if (valveNode) {
        bleedValvePivot = new THREE.Group();
        bleedValvePivot.position.copy(valveNode.position);
        valveNode.position.set(0, 0, 0);
        bleedValvePivot.add(valveNode);
        gltfRoot.add(bleedValvePivot);
      }

      const stopperParts = [
        'Rubber_Stopper',
        'Stopper_Stem',
        'Stopper_Gland',
        'T_Valve_Body',
        'T_Valve_Barb',
        'T_Valve_Nut',
        'Tube_Clamp_Flask',
        'Bleed_Valve_Seat',
        'Bleed_Valve_Stem',
        'Bleed_Vent_Nozzle',
      ]
        .map((n) => gltfRoot!.getObjectByName(n))
        .filter((o): o is THREE.Object3D => Boolean(o));

      if (bleedValvePivot) {
        stopperParts.push(bleedValvePivot);
      }

      if (stopperParts.length > 0) {
        stopperAssembly = new THREE.Group();
        for (const p of stopperParts) {
          p.traverse((c) => {
            c.userData = { isPressureStopper: true };
          });
          stopperAssembly.add(p);
        }
        gltfRoot.add(stopperAssembly);
      }

      update(lastVs, lastElapsed, 0.016);
      onLoaded?.();
    },
    undefined,
    (err) => {
      console.error('Failed to load gaspresssuivi.glb:', err);
    },
  );

  const update = (vs: Record<string, number>, elapsed: number, dtFrame: number) => {
    lastVs = vs;
    lastElapsed = elapsed;
    if (!gltfRoot) return;

    const stirSpd = vs.stirSpeed ?? 2.2;
    if (stirBarPivot) {
      stirBarPivot.rotation.y = elapsed * stirSpd * 4.0;
    }

    const reactantsAdded = (vs.pressureReactantsAdded ?? 0) > 0.5 || (vs.progressRatio ?? 0) > 0.005;
    const sealed = (vs.pressureSealed ?? 0) > 0.5 || (vs.progressRatio ?? 0) > 0.005;
    const looseStopper = (vs.gasStopperLoose ?? 0) > 0.5;
    const acidAdded = (vs.pressureAcidAdded ?? 0) > 0.5 || reactantsAdded || sealed;
    const mgAdded = (vs.pressureMgAdded ?? 0) > 0.5 || reactantsAdded || sealed;

    if (activePressDrag !== 'acid') {
      pressHclBeaker.group.position.set(...PRESS_ACID_POS);
      pressHclBeaker.group.rotation.set(0, 0, 0);
    }
    if (activePressDrag !== 'mg') {
      pressWatchGlass.group.position.set(...PRESS_MG_POS);
      pressWatchGlass.group.rotation.set(0, 0, 0);
    }
    pressHclBeaker.setFill(acidAdded ? 0.05 : 0.72);
    pressHclBeaker.setHighlight(!acidAdded);
    pressWatchGlass.setMgPresent(!mgAdded);
    pressWatchGlass.setHighlight(!mgAdded);

    if (acidLiquidMesh) {
      acidLiquidMesh.visible = acidAdded;
    }
    if (acidMeniscusMesh) {
      acidMeniscusMesh.visible = acidAdded;
    }

    if (!isDraggingStopper) {
      const targetLift = sealed ? (looseStopper ? 0.016 : 0) : 0.032;
      const damp = 1 - Math.exp(-6.0 * dtFrame);
      smoothStopperLift += (targetLift - smoothStopperLift) * damp;
      if (stopperAssembly) {
        stopperAssembly.position.y = smoothStopperLift;
      }
    }
    if (bleedValvePivot) {
      bleedValvePivot.rotation.y = sealed && !looseStopper ? Math.PI * 0.5 : 0;
    }

    const mgRem = Math.max(0.04, vs.mgRemainingRatio ?? 1);
    if (mgRibbonNode) {
      mgRibbonNode.visible = mgAdded && mgRem > 0.05;
      mgRibbonNode.scale.set(mgRem, 1, Math.max(0.35, mgRem));
      mgRibbonNode.position.set(
        mgBasePos.x + Math.sin(elapsed * 2.1) * 0.002 * (sealed ? 1 : 0),
        mgBasePos.y,
        mgBasePos.z + Math.cos(elapsed * 1.9) * 0.002 * (sealed ? 1 : 0),
      );
    }

    const intensity = sealed ? (vs.bubbleIntensity ?? 0.25) : 0;
    const activeCount = Math.round(intensity * h2Bubbles.length);
    for (let i = 0; i < h2Bubbles.length; i++) {
      const b = h2Bubbles[i];
      b.visible = i < activeCount;
      if (b.visible) {
        const phase = (elapsed * (1.0 + intensity * 1.2) + i / h2Bubbles.length) % 1;
        const spread = 0.011 * (0.35 + phase);
        if (looseStopper && i % 3 === 0) {
          // Escaping H2 puffs rising out past the loose stopper neck
          b.position.set(
            0.115 + Math.sin(i * 4.1 + elapsed * 5.0) * 0.014 * phase,
            0.205 + phase * 0.065,
            0.005 + Math.cos(i * 3.3 + elapsed * 4.2) * 0.014 * phase,
          );
        } else {
          b.position.set(
            0.115 + Math.sin(i * 3.1 + elapsed * 3.8) * spread,
            0.04 + phase * 0.019,
            0.005 + Math.cos(i * 2.7 + elapsed * 3.1) * spread,
          );
        }
      }
    }

    const pHpa = vs.pressureHpa ?? 1013;
    const dpHpa = vs.dpHpa ?? 0;
    const swSec = vs.stopwatchSec ?? 0;

    pressLcd.drawMeter({
      topLeft: sealed ? 'ABS · LIVE' : 'ABS · OPEN',
      topRight: 'P',
      digits: pHpa.toFixed(0),
      unit: 'hPa',
      subLine: `dP = +${dpHpa.toFixed(1)} hPa`,
    });
    swLcd.drawStopwatch(swSec, sealed && swSec > 0.01);
  };

  return {
    group,
    update,
    getInteractiveCursor: (hitObject, vs) => {
      const sealed = (vs.pressureSealed ?? 0) > 0.5 || (vs.progressRatio ?? 0) > 0.005;
      const acidAdded = (vs.pressureAcidAdded ?? 0) > 0.5 || (vs.pressureReactantsAdded ?? 0) > 0.5 || sealed;
      const mgAdded = (vs.pressureMgAdded ?? 0) > 0.5 || (vs.pressureReactantsAdded ?? 0) > 0.5 || sealed;
      if (hitObject.userData?.isPressureAcidBeaker && !acidAdded) return 'grab';
      if (hitObject.userData?.isPressureMgDish && !mgAdded) return 'grab';
      if (hitObject.userData?.isPressureStopper && !sealed) return 'grab';
      return null;
    },
    getBlockedDragHint: (hitObject, vs) => {
      const sealed = (vs.pressureSealed ?? 0) > 0.5 || (vs.progressRatio ?? 0) > 0.005;
      const acidAdded = (vs.pressureAcidAdded ?? 0) > 0.5 || (vs.pressureReactantsAdded ?? 0) > 0.5 || sealed;
      const mgAdded = (vs.pressureMgAdded ?? 0) > 0.5 || (vs.pressureReactantsAdded ?? 0) > 0.5 || sealed;
      if (hitObject.userData?.isPressureStopper && !sealed && (!acidAdded || !mgAdded)) {
        return 'أدخل محلول HCl وشريط المغنيزيوم Mg(s) في الدورق أولاً قبل إغلاق السدادة';
      }
      return null;
    },
    beginDrag: (hitObject, vs) => {
      const sealed = (vs.pressureSealed ?? 0) > 0.5 || (vs.progressRatio ?? 0) > 0.005;
      const acidAdded = (vs.pressureAcidAdded ?? 0) > 0.5 || (vs.pressureReactantsAdded ?? 0) > 0.5 || sealed;
      const mgAdded = (vs.pressureMgAdded ?? 0) > 0.5 || (vs.pressureReactantsAdded ?? 0) > 0.5 || sealed;

      if (hitObject.userData?.isPressureAcidBeaker && !acidAdded) {
        activePressDrag = 'acid';
        return {
          kind: 'addPressureAcid',
          planeMode: 'horizontal',
          targetPos: PRESS_FLASK_POS,
          dropRadius: 0.085,
          hintAr: 'اسحب كأس حمض HCl وأفلته فوق دورق التفاعل',
          dropHintAr: '✓ أفلت الآن لسكب حمض كلور الهيدروجين في الدورق',
          onMove: (pt, inside) => {
            pressHclBeaker.group.position.set(
              Math.max(-0.15, Math.min(0.28, pt.x)),
              inside ? 0.165 : 0.06,
              Math.max(-0.08, Math.min(0.19, pt.z)),
            );
            pressHclBeaker.group.rotation.set(0, 0, inside ? -0.68 : 0);
          },
          onEnd: () => {
            activePressDrag = null;
            pressHclBeaker.group.position.set(...PRESS_ACID_POS);
            pressHclBeaker.group.rotation.set(0, 0, 0);
          },
        };
      }

      if (hitObject.userData?.isPressureMgDish && !mgAdded) {
        activePressDrag = 'mg';
        return {
          kind: 'addPressureMg',
          planeMode: 'horizontal',
          targetPos: PRESS_FLASK_POS,
          dropRadius: 0.085,
          hintAr: 'اسحب زجاجة الساعة (شريط Mg) وأفلتها فوق الدورق',
          dropHintAr: '✓ أفلت الآن لإسقاط شريط المغنيزيوم Mg(s) في الدورق',
          onMove: (pt, inside) => {
            pressWatchGlass.group.position.set(
              Math.max(-0.15, Math.min(0.28, pt.x)),
              inside ? 0.165 : 0.06,
              Math.max(-0.08, Math.min(0.19, pt.z)),
            );
            pressWatchGlass.group.rotation.set(0, 0, inside ? -0.45 : 0);
          },
          onEnd: () => {
            activePressDrag = null;
            pressWatchGlass.group.position.set(...PRESS_MG_POS);
            pressWatchGlass.group.rotation.set(0, 0, 0);
          },
        };
      }

      if (!hitObject.userData?.isPressureStopper || sealed || !stopperAssembly || !acidAdded || !mgAdded) {
        return null;
      }
      isDraggingStopper = true;
      return {
        kind: 'sealPressure',
        planeMode: 'vertical',
        targetPos: [0.115, 0.165, 0.005],
        dropRadius: 0.075,
        hintAr: 'اسحب السدادة المطاطية نحو الأسفل لإحكام إغلاق الدورق',
        dropHintAr: '✓ أفلت الآن لإحكام السدادة وبدء قياس الضغط (t = 0)',
        onMove: (pt) => {
          const lift = Math.max(0, Math.min(0.055, pt.y - 0.165));
          stopperAssembly!.position.y = lift;
        },
        onEnd: () => {
          isDraggingStopper = false;
        },
      };
    },
    handleInteractiveClick: (hitObject, vs) => {
      const sealed = (vs.pressureSealed ?? 0) > 0.5 || (vs.progressRatio ?? 0) > 0.005;
      const acidAdded = (vs.pressureAcidAdded ?? 0) > 0.5 || (vs.pressureReactantsAdded ?? 0) > 0.5 || sealed;
      const mgAdded = (vs.pressureMgAdded ?? 0) > 0.5 || (vs.pressureReactantsAdded ?? 0) > 0.5 || sealed;
      if (hitObject.userData?.isPressureAcidBeaker && !acidAdded) {
        return { action: 'addPressureAcid' };
      }
      if (hitObject.userData?.isPressureMgDish && !mgAdded) {
        return { action: 'addPressureMg' };
      }
      return null;
    },
    dispose: () => {
      isDisposed = true;
      if (gltfRoot) disposeGlbScene(gltfRoot);
      disposeApparatusTree(group, disposables);
    },
  };
}

// ===========================================================================
// METHOD 3: GAS VOLUME BY WATER DISPLACEMENT (gasvol.glb)
// ===========================================================================

const GAS_CYL_COL_BOTTOM_Y = 0.034;
const GAS_CYL_COL_HEIGHT = 0.306;
const GAS_CYL_0ML_Y = 0.34;
const GAS_CYL_100ML_Y = 0.129;

export function createUnit1GasVolumeGlbScene(
  mats: LabMaterialLibrary,
  maxAnisotropy: number,
  onLoaded?: () => void,
): Unit1MethodGlbHandle {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  let isDisposed = false;
  let gltfRoot: THREE.Group | null = null;
  let cylWaterMesh: THREE.Mesh | null = null;
  let cylMeniscusMesh: THREE.Mesh | null = null;
  let acidLiquidMesh: THREE.Mesh | null = null;
  let acidMeniscusMesh: THREE.Mesh | null = null;
  let mgRibbonNode: THREE.Object3D | null = null;
  let stopperAssembly: THREE.Group | null = null;
  let bubbleSpawnPos = new THREE.Vector3(0.16, 0.058, 0);
  let smoothStopperLift = 0.028;
  let isDraggingGasStopper = false;
  let activeGasDrag: 'acid' | 'mg' | null = null;
  let lastVs: Record<string, number> = {};
  let lastElapsed = 0;

  const GAS_FLASK_POS: [number, number, number] = [-0.245, 0.08, 0.01];
  const GAS_ACID_POS: [number, number, number] = [-0.365, 0, 0.128];
  const GAS_MG_POS: [number, number, number] = [-0.295, 0, 0.128];

  const gasHclBeaker = track(
    createLabeledReactantBeaker({
      radius: 0.019,
      height: 0.055,
      liquidColor: 0x7dd3fc,
      liquidOpacity: 0.58,
      liquidFill: 0.72,
      formulaText: 'HCl',
      subText: '50 mL',
      accentHex: '#0284c7',
      isSoftwareGl: mats.isSoftwareGl,
      userData: { isGasAcidBeaker: true },
    }),
  );
  gasHclBeaker.group.position.set(...GAS_ACID_POS);
  group.add(gasHclBeaker.group);

  const gasWatchGlass = track(
    createWatchGlassWithMgRibbon(mats.isSoftwareGl, { isGasMgDish: true }),
  );
  gasWatchGlass.group.position.set(...GAS_MG_POS);
  group.add(gasWatchGlass.group);

  const swLcd = track(createSageLcdRenderer(512, 224, maxAnisotropy));
  swLcd.drawStopwatch(0, false);

  const bubbleMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xf8fafc,
      roughness: 0.05,
      metalness: 0.0,
      transparent: true,
      opacity: 0.85,
      clearcoat: 1.0,
    }),
  );

  const flaskBubbles: THREE.Mesh[] = [];
  for (let i = 0; i < 18; i++) {
    const b = new THREE.Mesh(
      new THREE.SphereGeometry(0.0014 + (i % 3) * 0.0005, 8, 8),
      bubbleMat,
    );
    b.visible = false;
    b.renderOrder = 8;
    group.add(b);
    flaskBubbles.push(b);
  }

  const cylBubbles: THREE.Mesh[] = [];
  for (let i = 0; i < 18; i++) {
    const b = new THREE.Mesh(
      new THREE.SphereGeometry(0.0016 + (i % 3) * 0.0006, 8, 8),
      bubbleMat,
    );
    b.visible = false;
    b.renderOrder = 8;
    group.add(b);
    cylBubbles.push(b);
  }

  const loader = createConfiguredGltfLoader();
  loader.load(
    gasVolUrl,
    (gltf) => {
      if (isDisposed) {
        disposeGlbScene(gltf.scene);
        return;
      }

      gltfRoot = gltf.scene;
      group.add(gltfRoot);
      hidePreviewStageAndTuneMaterials(gltfRoot, mats.isSoftwareGl, maxAnisotropy, {
        Stopwatch_LCD_Mat: swLcd.texture,
      });

      const colNode = gltfRoot.getObjectByName('Cylinder_Water_Column');
      if (colNode instanceof THREE.Mesh) {
        cylWaterMesh = colNode;
      }
      const menNode = gltfRoot.getObjectByName('Cylinder_Meniscus');
      if (menNode instanceof THREE.Mesh) {
        cylMeniscusMesh = menNode;
      }
      const spawnNode = gltfRoot.getObjectByName('Bubble_Spawn_Point');
      if (spawnNode) {
        bubbleSpawnPos.copy(spawnNode.position);
      }

      mgRibbonNode = gltfRoot.getObjectByName('Mg_Ribbon') ?? null;
      const gAcidLiq = gltfRoot.getObjectByName('Acid_Liquid');
      if (gAcidLiq instanceof THREE.Mesh) acidLiquidMesh = gAcidLiq;
      const gAcidMen = gltfRoot.getObjectByName('Acid_Meniscus');
      if (gAcidMen instanceof THREE.Mesh) acidMeniscusMesh = gAcidMen;

      const stopperParts = [
        'Rubber_Stopper',
        'Glass_Elbow_Tube',
        'Elbow_Coupling_Collar',
      ]
        .map((n) => gltfRoot!.getObjectByName(n))
        .filter((o): o is THREE.Object3D => Boolean(o));

      if (stopperParts.length > 0) {
        stopperAssembly = new THREE.Group();
        for (const p of stopperParts) {
          p.traverse((c) => {
            c.userData = { isGasStopper: true };
          });
          stopperAssembly.add(p);
        }
        gltfRoot.add(stopperAssembly);
      }

      update(lastVs, lastElapsed, 0.016);
      onLoaded?.();
    },
    undefined,
    (err) => {
      console.error('Failed to load gasvol.glb:', err);
    },
  );

  const update = (vs: Record<string, number>, elapsed: number, dtFrame: number) => {
    lastVs = vs;
    lastElapsed = elapsed;
    if (!gltfRoot) return;

    const sealed = (vs.gasSealed ?? 0) > 0.5 || (vs.progressRatio ?? 0) > 0.005;
    const looseStopper = (vs.gasStopperLoose ?? 0) > 0.5;
    const acidAdded = (vs.gasAcidAdded ?? 0) > 0.5 || sealed;
    const mgAdded = (vs.gasMgAdded ?? 0) > 0.5 || sealed;

    if (activeGasDrag !== 'acid') {
      gasHclBeaker.group.position.set(...GAS_ACID_POS);
      gasHclBeaker.group.rotation.set(0, 0, 0);
    }
    if (activeGasDrag !== 'mg') {
      gasWatchGlass.group.position.set(...GAS_MG_POS);
      gasWatchGlass.group.rotation.set(0, 0, 0);
    }
    gasHclBeaker.setFill(acidAdded ? 0.05 : 0.72);
    gasHclBeaker.setHighlight(!acidAdded);
    gasWatchGlass.setMgPresent(!mgAdded);
    gasWatchGlass.setHighlight(!mgAdded);

    if (acidLiquidMesh) {
      acidLiquidMesh.visible = acidAdded;
    }
    if (acidMeniscusMesh) {
      acidMeniscusMesh.visible = acidAdded;
    }

    if (!isDraggingGasStopper) {
      const targetLift = sealed ? (looseStopper ? 0.015 : 0) : 0.028;
      const damp = 1 - Math.exp(-6.0 * dtFrame);
      smoothStopperLift += (targetLift - smoothStopperLift) * damp;
      if (stopperAssembly) {
        stopperAssembly.position.y = smoothStopperLift;
      }
    }

    const mgRem = Math.max(0.04, vs.mgRemainingRatio ?? 1);
    if (mgRibbonNode) {
      mgRibbonNode.visible = mgAdded && mgRem > 0.05;
      mgRibbonNode.scale.set(mgRem, 1, Math.max(0.35, mgRem));
    }

    // Displaced water column in inverted 100 mL cylinder
    const vGasMl = Math.max(0, vs.gasVolumeMl ?? 0);
    const gasFrac = Math.min(1, vGasMl / 100);
    const meniscusY = GAS_CYL_0ML_Y - gasFrac * (GAS_CYL_0ML_Y - GAS_CYL_100ML_Y);
    if (cylWaterMesh) {
      cylWaterMesh.scale.y = Math.max(
        0.05,
        (meniscusY - GAS_CYL_COL_BOTTOM_Y) / GAS_CYL_COL_HEIGHT,
      );
    }
    if (cylMeniscusMesh) {
      cylMeniscusMesh.position.y = meniscusY;
    }

    const intensity = sealed ? (vs.bubbleIntensity ?? 0.2) : 0;
    const activeF = Math.round(intensity * flaskBubbles.length);
    for (let i = 0; i < flaskBubbles.length; i++) {
      const b = flaskBubbles[i];
      b.visible = i < activeF;
      if (b.visible) {
        const phase = (elapsed * (0.95 + intensity * 1.1) + i / flaskBubbles.length) % 1;
        const spread = 0.01 * (0.35 + phase);
        if (looseStopper && i % 3 === 0) {
          b.position.set(
            -0.245 + Math.sin(i * 4.1 + elapsed * 5.0) * 0.014 * phase,
            0.175 + phase * 0.065,
            0.01 + Math.cos(i * 3.3 + elapsed * 4.2) * 0.014 * phase,
          );
        } else {
          b.position.set(
            -0.245 + Math.sin(i * 3.1 + elapsed * 3.6) * spread,
            0.008 + phase * 0.02,
            0.01 + Math.cos(i * 2.7 + elapsed * 3.0) * spread,
          );
        }
      }
    }

    const activeC = looseStopper ? 0 : Math.round(intensity * cylBubbles.length);
    for (let i = 0; i < cylBubbles.length; i++) {
      const b = cylBubbles[i];
      b.visible = i < activeC;
      if (b.visible) {
        const phase = (elapsed * (1.05 + intensity * 1.2) + i / cylBubbles.length) % 1;
        const yTop = Math.max(bubbleSpawnPos.y + 0.02, meniscusY - 0.004);
        b.position.set(
          bubbleSpawnPos.x + Math.sin(i * 2.3 + elapsed * 4.2) * 0.006,
          bubbleSpawnPos.y + phase * (yTop - bubbleSpawnPos.y),
          bubbleSpawnPos.z + Math.cos(i * 1.9 + elapsed * 3.4) * 0.006,
        );
      }
    }

    const swSec = vs.stopwatchSec ?? 0;
    swLcd.drawStopwatch(swSec, sealed && swSec > 0.01);
  };

  return {
    group,
    update,
    getInteractiveCursor: (hitObject, vs) => {
      const sealed = (vs.gasSealed ?? 0) > 0.5 || (vs.progressRatio ?? 0) > 0.005;
      const acidAdded = (vs.gasAcidAdded ?? 0) > 0.5 || sealed;
      const mgAdded = (vs.gasMgAdded ?? 0) > 0.5 || sealed;
      if (hitObject.userData?.isGasAcidBeaker && !acidAdded) return 'grab';
      if (hitObject.userData?.isGasMgDish && !mgAdded) return 'grab';
      if (hitObject.userData?.isGasStopper && !sealed) return 'grab';
      return null;
    },
    getBlockedDragHint: (hitObject, vs) => {
      const sealed = (vs.gasSealed ?? 0) > 0.5 || (vs.progressRatio ?? 0) > 0.005;
      const acidAdded = (vs.gasAcidAdded ?? 0) > 0.5 || sealed;
      const mgAdded = (vs.gasMgAdded ?? 0) > 0.5 || sealed;
      if (hitObject.userData?.isGasStopper && !sealed && (!acidAdded || !mgAdded)) {
        return 'اسكب محلول HCl وأدخل شريط المغنيزيوم Mg(s) في الدورق أولاً';
      }
      return null;
    },
    beginDrag: (hitObject, vs) => {
      const sealed = (vs.gasSealed ?? 0) > 0.5 || (vs.progressRatio ?? 0) > 0.005;
      const acidAdded = (vs.gasAcidAdded ?? 0) > 0.5 || sealed;
      const mgAdded = (vs.gasMgAdded ?? 0) > 0.5 || sealed;

      if (hitObject.userData?.isGasAcidBeaker && !acidAdded) {
        activeGasDrag = 'acid';
        return {
          kind: 'addGasAcid',
          planeMode: 'horizontal',
          targetPos: GAS_FLASK_POS,
          dropRadius: 0.085,
          hintAr: 'اسحب كأس حمض HCl وأفلته فوق دورق التفاعل',
          dropHintAr: '✓ أفلت الآن لسكب محلول HCl في الدورق',
          onMove: (pt, inside) => {
            gasHclBeaker.group.position.set(
              Math.max(-0.48, Math.min(-0.08, pt.x)),
              inside ? 0.145 : 0.06,
              Math.max(-0.08, Math.min(0.19, pt.z)),
            );
            gasHclBeaker.group.rotation.set(0, 0, inside ? -0.68 : 0);
          },
          onEnd: () => {
            activeGasDrag = null;
            gasHclBeaker.group.position.set(...GAS_ACID_POS);
            gasHclBeaker.group.rotation.set(0, 0, 0);
          },
        };
      }

      if (hitObject.userData?.isGasMgDish && !mgAdded) {
        activeGasDrag = 'mg';
        return {
          kind: 'addGasMg',
          planeMode: 'horizontal',
          targetPos: GAS_FLASK_POS,
          dropRadius: 0.085,
          hintAr: 'اسحب زجاجة الساعة (شريط Mg) وأفلتها فوق الدورق',
          dropHintAr: '✓ أفلت الآن لإسقاط شريط المغنيزيوم Mg(s) في الدورق',
          onMove: (pt, inside) => {
            gasWatchGlass.group.position.set(
              Math.max(-0.48, Math.min(-0.08, pt.x)),
              inside ? 0.145 : 0.06,
              Math.max(-0.08, Math.min(0.19, pt.z)),
            );
            gasWatchGlass.group.rotation.set(0, 0, inside ? -0.45 : 0);
          },
          onEnd: () => {
            activeGasDrag = null;
            gasWatchGlass.group.position.set(...GAS_MG_POS);
            gasWatchGlass.group.rotation.set(0, 0, 0);
          },
        };
      }

      if (!hitObject.userData?.isGasStopper || sealed || !stopperAssembly || !acidAdded || !mgAdded) {
        return null;
      }
      isDraggingGasStopper = true;
      return {
        kind: 'sealGas',
        planeMode: 'vertical',
        targetPos: [-0.245, 0.145, 0.01],
        dropRadius: 0.075,
        hintAr: 'اسحب السدادة والأنبوب نحو الأسفل لإغلاق الدورق',
        dropHintAr: '✓ أفلت الآن لإحكام السدادة وجمع غاز H₂ (t = 0)',
        onMove: (pt) => {
          const lift = Math.max(0, Math.min(0.055, pt.y - 0.145));
          stopperAssembly!.position.y = lift;
        },
        onEnd: () => {
          isDraggingGasStopper = false;
        },
      };
    },
    handleInteractiveClick: (hitObject, vs) => {
      const sealed = (vs.gasSealed ?? 0) > 0.5 || (vs.progressRatio ?? 0) > 0.005;
      const acidAdded = (vs.gasAcidAdded ?? 0) > 0.5 || sealed;
      const mgAdded = (vs.gasMgAdded ?? 0) > 0.5 || sealed;
      if (hitObject.userData?.isGasAcidBeaker && !acidAdded) {
        return { action: 'addGasAcid' };
      }
      if (hitObject.userData?.isGasMgDish && !mgAdded) {
        return { action: 'addGasMg' };
      }
      return null;
    },
    dispose: () => {
      isDisposed = true;
      if (gltfRoot) disposeGlbScene(gltfRoot);
      disposeApparatusTree(group, disposables);
    },
  };
}

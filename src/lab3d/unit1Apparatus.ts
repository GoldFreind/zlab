import * as THREE from 'three';
import { ApparatusHandle } from './apparatusFactory';
import { LabMaterialLibrary, disposeApparatusTree } from './materials';
import { createUnit1BenchGlb } from './unit1BenchGlb';
import {
  createUnit1ConductimetryGlbScene,
  createUnit1GasVolumeGlbScene,
  createUnit1PressureGlbScene,
} from './unit1MethodGlbScenes';
import { createUnit1TitrationGlbScene } from './unit1TitrationGlbScene';

/**
 * Builds the complete 4-method Unit 1 3D Laboratory Apparatus using Blender GLB scenes
 * mounted on the shared `bench.glb` laboratory island:
 * - Method 0: Colorimetric Titration (`suivititration.glb`)
 * - Method 1: Conductimetry (`conducsuivi.glb`)
 * - Method 2: Gas Pressure (`gaspresssuivi.glb`)
 * - Method 3: Gas Volume by Water Displacement (`gasvol.glb`)
 */
export function createUnit1Apparatus(
  mats: LabMaterialLibrary,
  maxAnisotropy: number,
  onAssetLoaded?: () => void,
): ApparatusHandle {
  const root = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  // Shared modern laboratory room & granite island bench (`bench.glb`)
  const benchGlb = createUnit1BenchGlb(mats, maxAnisotropy, onAssetLoaded);
  root.add(benchGlb.group);

  // 4 Experiment GLB Sub-Scenes
  const titrationScene = createUnit1TitrationGlbScene(mats, maxAnisotropy, onAssetLoaded);
  root.add(titrationScene.group);

  const conductScene = createUnit1ConductimetryGlbScene(mats, maxAnisotropy, onAssetLoaded);
  conductScene.group.visible = false;
  root.add(conductScene.group);

  const pressureScene = createUnit1PressureGlbScene(mats, maxAnisotropy, onAssetLoaded);
  pressureScene.group.visible = false;
  root.add(pressureScene.group);

  const gasVolScene = createUnit1GasVolumeGlbScene(mats, maxAnisotropy, onAssetLoaded);
  gasVolScene.group.visible = false;
  root.add(gasVolScene.group);

  const defaultCameraPos = new THREE.Vector3(0.01, 0.30, 0.84);
  const defaultCameraTarget = new THREE.Vector3(0.01, 0.16, 0.02);
  const loupePos = new THREE.Vector3(0.135, 0.11, 0.28);
  const loupeTarget = new THREE.Vector3(0.135, 0.075, 0.005);

  let prevUpdateElapsed = 0;
  let activeMethod = 0;

  const getActiveScene = (m: number) =>
    m === 0
      ? titrationScene
      : m === 1
        ? conductScene
        : m === 2
          ? pressureScene
          : gasVolScene;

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
      activeMethod = m;
      titrationScene.group.visible = m === 0;
      conductScene.group.visible = m === 1;
      pressureScene.group.visible = m === 2;
      gasVolScene.group.visible = m === 3;

      if (m === 0) {
        defaultCameraPos.set(0.01, 0.30, 0.84);
        defaultCameraTarget.set(0.01, 0.16, 0.02);
        if ((vs.starchAddingAnim ?? 0) > 0.5) {
          loupePos.set(0.105, 0.145, 0.25);
          loupeTarget.set(0.135, 0.092, 0.005);
        } else {
          loupePos.set(0.135, 0.11, 0.28);
          loupeTarget.set(0.135, 0.075, 0.005);
        }
        titrationScene.update(vs, elapsed, dtFrame);
      } else if (m === 1) {
        defaultCameraPos.set(0.04, 0.25, 0.66);
        defaultCameraTarget.set(0.04, 0.10, 0.02);
        loupePos.set(-0.18, 0.145, 0.24);
        loupeTarget.set(-0.18, 0.092, 0.02);
        conductScene.update(vs, elapsed, dtFrame);
      } else if (m === 2) {
        defaultCameraPos.set(0.04, 0.25, 0.66);
        defaultCameraTarget.set(0.04, 0.10, 0.02);
        loupePos.set(-0.195, 0.145, 0.24);
        loupeTarget.set(-0.195, 0.092, 0.02);
        pressureScene.update(vs, elapsed, dtFrame);
      } else {
        defaultCameraPos.set(0.02, 0.29, 0.80);
        defaultCameraTarget.set(0.02, 0.15, 0.02);
        const vGasMl = Math.max(0, vs.gasVolumeMl ?? 0);
        const meniscusY = 0.34 - Math.min(1, vGasMl / 100) * (0.34 - 0.129);
        loupePos.set(0.16, meniscusY + 0.01, 0.22);
        loupeTarget.set(0.16, meniscusY, 0.0);
        gasVolScene.update(vs, elapsed, dtFrame);
      }
    },
    getInteractiveCursor: (hitObject, vs) => {
      const m = Math.round(vs.unit1Method ?? activeMethod);
      return getActiveScene(m).getInteractiveCursor?.(hitObject, vs) ?? null;
    },
    getBlockedDragHint: (hitObject, vs) => {
      const m = Math.round(vs.unit1Method ?? activeMethod);
      return getActiveScene(m).getBlockedDragHint?.(hitObject, vs) ?? null;
    },
    beginDrag: (hitObject, vs) => {
      const m = Math.round(vs.unit1Method ?? activeMethod);
      return getActiveScene(m).beginDrag?.(hitObject, vs) ?? null;
    },
    handleInteractiveClick: (hitObject, vs) => {
      const m = Math.round(vs.unit1Method ?? activeMethod);
      return getActiveScene(m).handleInteractiveClick?.(hitObject, vs) ?? null;
    },
    dispose: () => {
      benchGlb.dispose();
      titrationScene.dispose();
      conductScene.dispose();
      pressureScene.dispose();
      gasVolScene.dispose();
      disposeApparatusTree(root, disposables);
    },
  };
}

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

  // Lazy-loaded GLB sub-scenes (only fetch active method on demand to avoid 4x concurrent downloads)
  type MethodSceneHandle =
    | ReturnType<typeof createUnit1TitrationGlbScene>
    | ReturnType<typeof createUnit1ConductimetryGlbScene>
    | ReturnType<typeof createUnit1PressureGlbScene>
    | ReturnType<typeof createUnit1GasVolumeGlbScene>;

  const scenes: (MethodSceneHandle | null)[] = [null, null, null, null];

  const getOrCreateScene = (m: number): MethodSceneHandle => {
    const idx = m >= 0 && m <= 3 ? m : 0;
    let sc = scenes[idx];
    if (!sc) {
      if (idx === 0) {
        sc = createUnit1TitrationGlbScene(mats, maxAnisotropy, onAssetLoaded);
      } else if (idx === 1) {
        sc = createUnit1ConductimetryGlbScene(mats, maxAnisotropy, onAssetLoaded);
      } else if (idx === 2) {
        sc = createUnit1PressureGlbScene(mats, maxAnisotropy, onAssetLoaded);
      } else {
        sc = createUnit1GasVolumeGlbScene(mats, maxAnisotropy, onAssetLoaded);
      }
      scenes[idx] = sc;
      root.add(sc.group);
    }
    return sc;
  };

  const defaultCameraPos = new THREE.Vector3(0.01, 0.30, 0.84);
  const defaultCameraTarget = new THREE.Vector3(0.01, 0.16, 0.02);
  const loupePos = new THREE.Vector3(0.135, 0.11, 0.28);
  const loupeTarget = new THREE.Vector3(0.135, 0.075, 0.005);

  let prevUpdateElapsed = 0;
  let activeMethod = 0;

  const getActiveScene = (m: number) => scenes[m >= 0 && m <= 3 ? m : 0];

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
      const activeScene = getOrCreateScene(m);
      for (let i = 0; i < scenes.length; i++) {
        const sc = scenes[i];
        if (sc) sc.group.visible = i === m;
      }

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
        activeScene.update(vs, elapsed, dtFrame);
      } else if (m === 1) {
        defaultCameraPos.set(0.04, 0.25, 0.66);
        defaultCameraTarget.set(0.04, 0.10, 0.02);
        loupePos.set(-0.18, 0.145, 0.24);
        loupeTarget.set(-0.18, 0.092, 0.02);
        activeScene.update(vs, elapsed, dtFrame);
      } else if (m === 2) {
        defaultCameraPos.set(0.04, 0.25, 0.66);
        defaultCameraTarget.set(0.04, 0.10, 0.02);
        loupePos.set(-0.195, 0.145, 0.24);
        loupeTarget.set(-0.195, 0.092, 0.02);
        activeScene.update(vs, elapsed, dtFrame);
      } else {
        defaultCameraPos.set(0.02, 0.29, 0.80);
        defaultCameraTarget.set(0.02, 0.15, 0.02);
        const vGasMl = Math.max(0, vs.gasVolumeMl ?? 0);
        const meniscusY = 0.34 - Math.min(1, vGasMl / 100) * (0.34 - 0.129);
        loupePos.set(0.16, meniscusY + 0.01, 0.22);
        loupeTarget.set(0.16, meniscusY, 0.0);
        activeScene.update(vs, elapsed, dtFrame);
      }
    },
    getInteractiveCursor: (hitObject, vs) => {
      const m = Math.round(vs.unit1Method ?? activeMethod);
      return getActiveScene(m)?.getInteractiveCursor?.(hitObject, vs) ?? null;
    },
    getBlockedDragHint: (hitObject, vs) => {
      const m = Math.round(vs.unit1Method ?? activeMethod);
      return getActiveScene(m)?.getBlockedDragHint?.(hitObject, vs) ?? null;
    },
    beginDrag: (hitObject, vs) => {
      const m = Math.round(vs.unit1Method ?? activeMethod);
      return getActiveScene(m)?.beginDrag?.(hitObject, vs) ?? null;
    },
    handleInteractiveClick: (hitObject, vs) => {
      const m = Math.round(vs.unit1Method ?? activeMethod);
      return getActiveScene(m)?.handleInteractiveClick?.(hitObject, vs) ?? null;
    },
    dispose: () => {
      benchGlb.dispose();
      for (const sc of scenes) {
        sc?.dispose();
      }
      disposeApparatusTree(root, disposables);
    },
  };
}

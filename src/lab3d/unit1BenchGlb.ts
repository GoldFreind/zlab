import * as THREE from 'three';
import benchGlbUrl from '../../bench.glb?url';
import {
  createConfiguredGltfLoader,
  createSageLcdRenderer,
  disposeGlbScene,
  tuneGlbGlassAndLiquidMaterial,
} from './glbLoader';
import { LabMaterialLibrary, disposeApparatusTree } from './materials';

export interface Unit1BenchGlbHandle {
  group: THREE.Group;
  dispose: () => void;
}

function createLabSlateWallTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#0d141d');
  grad.addColorStop(0.55, '#15202e');
  grad.addColorStop(1.0, '#1e293b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle architectural dark ceramic lab wall grid
  ctx.strokeStyle = 'rgba(100, 116, 139, 0.22)';
  ctx.lineWidth = 2;
  for (let x = 0; x <= 512; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }
  for (let y = 0; y <= 512; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 2);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Loads `bench.glb` (full chemistry laboratory room with granite island, two cup sinks,
 * service rail with outlets & gas turrets, fume hood, pegboard, and stools) and aligns
 * the front island workspace surface cleanly to y = 0, z = 0.
 */
export function createUnit1BenchGlb(
  mats: LabMaterialLibrary,
  maxAnisotropy: number,
  onLoaded?: () => void,
): Unit1BenchGlbHandle {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  let isDisposed = false;
  let gltfRoot: THREE.Group | null = null;

  const fumeLcd = track(createSageLcdRenderer(256, 128, maxAnisotropy));
  fumeLcd.drawFumeStatus('0.52 m/s', 'HOOD OK');
  const wallTex = track(createLabSlateWallTexture(maxAnisotropy));
  // Dark anodized charcoal materials to replace bright white outlet rail/plates behind clear glassware
  const darkSocketRailMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x222f3e,
      roughness: 0.44,
      metalness: 0.22,
      envMapIntensity: 0.55,
    }),
  );
  const darkSocketPlateMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2d3b4e,
      roughness: 0.42,
      metalness: 0.16,
      envMapIntensity: 0.5,
    }),
  );
  const darkShelfMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x364559,
      roughness: 0.44,
      metalness: 0.14,
      envMapIntensity: 0.5,
    }),
  );

  const loader = createConfiguredGltfLoader();
  loader.load(
    benchGlbUrl,
    (gltf) => {
      if (isDisposed) {
        disposeGlbScene(gltf.scene);
        return;
      }

      gltfRoot = gltf.scene;
      // Align Island_Countertop top surface (y=0.90) to y=0, and front workspace center (z=0.90) to z=0
      gltfRoot.position.set(0, -0.9, -0.9);
      group.add(gltfRoot);

      gltfRoot.traverse((obj) => {
        if (obj.name === 'Lab_Back_Wall') {
          obj.scale.x = 3.2;
          obj.scale.y = 1.6;
        } else if (obj.name.startsWith('Island_Gas_FC_')) {
          obj.position.x -= 0.56;
        }
        if (!(obj instanceof THREE.Mesh)) return;
        if (obj.name.startsWith('Service_Rail')) {
          obj.material = darkSocketRailMat;
          obj.castShadow = true;
          obj.receiveShadow = true;
          return;
        }
        if (obj.name.startsWith('Island_Sock_') && obj.name.endsWith('_Plate')) {
          obj.material = darkSocketPlateMat;
          obj.receiveShadow = true;
          return;
        }
        if (obj.name.startsWith('Island_Shelf_')) {
          obj.material = darkShelfMat;
          obj.castShadow = true;
          obj.receiveShadow = true;
          return;
        }
        const mList = Array.isArray(obj.material) ? obj.material : [obj.material];
        let isGlass = false;
        for (const m of mList) {
          if (!m) continue;
          if (m.name === 'Lab_Wall' && m instanceof THREE.MeshStandardMaterial) {
            m.map = wallTex;
            m.color.setHex(0xffffff);
            m.roughness = 0.85;
            m.metalness = 0.04;
            m.envMapIntensity = 0.45;
            m.needsUpdate = true;
          } else if (m.name === 'Lab_Floor' && m instanceof THREE.MeshStandardMaterial) {
            m.color.setHex(0x131b26);
            m.roughness = 0.62;
            m.envMapIntensity = 0.28;
            m.needsUpdate = true;
          } else if (m.name === 'Lab_White' && m instanceof THREE.MeshStandardMaterial) {
            m.color.setHex(0x7c8b9c);
            m.roughness = 0.46;
            m.envMapIntensity = 0.42;
            m.needsUpdate = true;
          } else if (m.name === 'Glass_Clear') {
            tuneGlbGlassAndLiquidMaterial(m, mats.isSoftwareGl, 'glass');
            obj.renderOrder = 10;
            isGlass = true;
          } else if (m.name === 'Fume_LCD_Mat' && m instanceof THREE.MeshStandardMaterial) {
            m.map = fumeLcd.texture;
            m.emissiveMap = fumeLcd.texture;
            m.emissive = new THREE.Color(0x34d399);
            m.emissiveIntensity = 0.28;
            m.needsUpdate = true;
          } else if (m.name === 'Lab_Chrome' || m.name === 'Lab_BrushedAlum') {
            if (m instanceof THREE.MeshStandardMaterial) {
              m.envMapIntensity = 1.15;
              m.needsUpdate = true;
            }
          }
        }
        obj.castShadow = !isGlass && !obj.name.startsWith('Lab_Floor') && !obj.name.startsWith('Lab_Back_Wall');
        obj.receiveShadow = true;
      });

      // Add realistic tinted reagent bottles on the lower island reagent shelf (y = 1.457 in bench coords)
      const shelfGroup = new THREE.Group();
      shelfGroup.position.set(0, 1.457, 0.35);
      const bottleSpecs = [
        { x: -1.18, color: 0x92400e, label: 0xfef3c7, r: 0.042, h: 0.14 },
        { x: -1.04, color: 0x1e3a8a, label: 0xeff6ff, r: 0.038, h: 0.125 },
        { x: -0.91, color: 0x065f46, label: 0xf0fdf4, r: 0.04, h: 0.135 },
        { x: -0.52, color: 0x78350f, label: 0xfefce8, r: 0.044, h: 0.15 },
        { x: -0.38, color: 0x1e3a8a, label: 0xeff6ff, r: 0.036, h: 0.115 },
        { x: 0.42, color: 0x92400e, label: 0xfef3c7, r: 0.042, h: 0.14 },
        { x: 0.56, color: 0x065f46, label: 0xf0fdf4, r: 0.038, h: 0.125 },
        { x: 0.96, color: 0x78350f, label: 0xfefce8, r: 0.044, h: 0.145 },
        { x: 1.12, color: 0x1e3a8a, label: 0xeff6ff, r: 0.038, h: 0.13 },
      ];

      const capMat = track(
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.08 }),
      );
      const matCache = new Map<number, THREE.MeshPhysicalMaterial>();
      const lblMatCache = new Map<number, THREE.MeshStandardMaterial>();

      for (const spec of bottleSpecs) {
        let bMat = matCache.get(spec.color);
        if (!bMat) {
          bMat = track(
            new THREE.MeshPhysicalMaterial({
              color: spec.color,
              roughness: 0.08,
              metalness: 0.02,
              clearcoat: 1.0,
              clearcoatRoughness: 0.04,
              transparent: true,
              opacity: 0.86,
              envMapIntensity: 1.8,
            }),
          );
          matCache.set(spec.color, bMat);
        }
        let lMat = lblMatCache.get(spec.label);
        if (!lMat) {
          lMat = track(
            new THREE.MeshStandardMaterial({
              color: spec.label,
              roughness: 0.82,
              metalness: 0.02,
            }),
          );
          lblMatCache.set(spec.label, lMat);
        }

        const body = new THREE.Mesh(
          new THREE.CylinderGeometry(spec.r, spec.r * 1.04, spec.h, 16),
          bMat,
        );
        body.position.set(spec.x, spec.h * 0.5, 0);
        body.castShadow = true;

        const lbl = new THREE.Mesh(
          new THREE.CylinderGeometry(spec.r * 1.03, spec.r * 1.03, spec.h * 0.45, 16, 1, true),
          lMat,
        );
        lbl.position.set(spec.x, spec.h * 0.52, 0);

        const neck = new THREE.Mesh(
          new THREE.CylinderGeometry(spec.r * 0.45, spec.r * 0.72, 0.032, 14),
          bMat,
        );
        neck.position.set(spec.x, spec.h + 0.014, 0);

        const cap = new THREE.Mesh(
          new THREE.CylinderGeometry(spec.r * 0.52, spec.r * 0.52, 0.026, 14),
          capMat,
        );
        cap.position.set(spec.x, spec.h + 0.036, 0);

        shelfGroup.add(body, lbl, neck, cap);
      }
      gltfRoot.add(shelfGroup);

      onLoaded?.();
    },
    undefined,
    (err) => {
      console.error('Failed to load bench.glb:', err);
    },
  );

  return {
    group,
    dispose: () => {
      isDisposed = true;
      if (gltfRoot) {
        disposeGlbScene(gltfRoot);
      }
      disposeApparatusTree(group, disposables);
    },
  };
}

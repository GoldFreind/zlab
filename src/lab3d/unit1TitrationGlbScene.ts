import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import labTitSuiviUrl from '../../labtitsuivi.glb?url';
import {
  ICE_BATH_CUP_POS,
  computeBuretteZeroingState,
  computeCupToFlaskState,
  computeCupToIceState,
  computePipetteDistributionState,
  getSampleCupBenchXZ,
} from '../physics/titrationAnimation';
import { LabMaterialLibrary, disposeApparatusTree } from './materials';

type CupBadgeMode = 'ready' | 'active' | 'titrated';

function createCupNumberBadge(idx: number, maxAnisotropy: number) {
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
  sprite.position.set(0, 0.78, 0);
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

function createTiledBenchTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle speckled ceramic finish
  ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
  for (let i = 0; i < 420; i++) {
    const px = ((i * 97) % 512);
    const py = ((i * 193) % 512);
    ctx.fillRect(px, py, 2, 2);
  }

  // Crisp lab ceramic tile grout lines
  ctx.strokeStyle = 'rgba(100, 116, 139, 0.34)';
  ctx.lineWidth = 3;
  for (let p = 0; p <= 512; p += 128) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(512, p);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(11, 4.4);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function disposeGlbNodeMaterials(root: THREE.Object3D): void {
  const disposedMats = new Set<THREE.Material>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const mList = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mList) {
        if (!m || disposedMats.has(m)) continue;
        disposedMats.add(m);
        m.dispose();
      }
    }
  });
}

function clonePhysicalMat(src: THREE.Material | undefined, fallbackHex: number): THREE.MeshPhysicalMaterial {
  if (src instanceof THREE.MeshPhysicalMaterial || src instanceof THREE.MeshStandardMaterial) {
    const cloned = src.clone();
    if (cloned instanceof THREE.MeshPhysicalMaterial) {
      return cloned;
    }
  }
  return new THREE.MeshPhysicalMaterial({
    color: fallbackHex,
    roughness: 0.08,
    clearcoat: 0.9,
    clearcoatRoughness: 0.04,
    ior: 1.333,
    transparent: true,
    opacity: 0.92,
  });
}

function tuneGlbGlassAndLiquidMaterial(
  mat: THREE.Material,
  isSoftwareGl: boolean,
  kind: 'glass' | 'liquid' | 'ice',
): void {
  if (!(mat instanceof THREE.MeshPhysicalMaterial)) return;
  if (isSoftwareGl) {
    mat.transmission = 0;
    mat.transparent = true;
    mat.opacity = kind === 'glass' ? 0.36 : kind === 'ice' ? 0.7 : 0.88;
  } else if (kind === 'liquid') {
    mat.transparent = true;
    mat.opacity = 0.92;
    mat.transmission = Math.min(mat.transmission ?? 0, 0.38);
  } else if (kind === 'glass') {
    mat.transparent = true;
    mat.depthWrite = false;
  }
}

export interface Unit1TitrationGlbSceneHandle {
  group: THREE.Group;
  update: (vs: Record<string, number>, elapsed: number, dtFrame: number) => void;
  dispose: () => void;
}

/**
 * Loads and animates the Blender `labtitsuivi.glb` titration scene for 3AS Unit 1 Method 0
 * (tiled lab bench with 4 legs, retort stand, burette, Erlenmeyer, magnetic stirrer,
 * master reaction beaker, 10 sample beakers, ice bath + 14 ice cubes, starch bottle, and 10 mL pipette).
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

  // Interactive runtime references populated when labtitsuivi.glb finishes loading
  interface SampleCupBind {
    glassMesh: THREE.Object3D;
    liqMesh: THREE.Mesh;
    liqMat: THREE.MeshPhysicalMaterial;
    ring: THREE.Mesh;
    badge: ReturnType<typeof createCupNumberBadge>;
    basePos: THREE.Vector3;
    baseScale: number;
  }

  let erlenLiqMesh: THREE.Mesh | null = null;
  let erlenLiqMat: THREE.MeshPhysicalMaterial | null = null;
  let erlenBaseScale = 1.08;

  let masterLiqMesh: THREE.Mesh | null = null;
  let masterLiqMat: THREE.MeshPhysicalMaterial | null = null;
  let masterBaseScale = 1.25;

  let buretteLiqMesh: THREE.Mesh | null = null;
  let stopcockHandlePivot: THREE.Group | null = null;
  let stirBarPivot: THREE.Group | null = null;
  let iceCubes: { obj: THREE.Object3D; baseY: number }[] = [];

  let pipetteMesh: THREE.Object3D | null = null;
  let pipetteBulbMesh: THREE.Object3D | null = null;
  let pipetteRestPos = new THREE.Vector3(2.05, 0.08, -0.95);
  let pipetteRestQuat = new THREE.Quaternion();
  let bulbRestPos = new THREE.Vector3(2.55, 2.15, -0.73);
  let bulbRestScale = new THREE.Vector3(0.85, 1.25, 0.85);
  let pipLiqPivot: THREE.Group | null = null;
  let pipLiqMat: THREE.MeshPhysicalMaterial | null = null;
  let pipetteDrop: THREE.Mesh | null = null;

  let sampleCups: SampleCupBind[] = [];

  // Shared helper overlays (droplets, moving cup during transfer/pour, quenched cup in ice bath, meniscus)
  const buretteDropMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.9,
      roughness: 0.08,
      clearcoat: 0.9,
    }),
  );
  const dripDrop = new THREE.Mesh(
    new THREE.SphereGeometry(0.032, 12, 12),
    buretteDropMat,
  );
  dripDrop.visible = false;
  group.add(dripDrop);

  const meniscusMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x0369a1,
      emissive: 0x0369a1,
      emissiveIntensity: 0.25,
      roughness: 0.08,
      clearcoat: 0.9,
    }),
  );
  const meniscusRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.054, 0.011, 10, 24),
    meniscusMat,
  );
  meniscusRing.rotation.x = Math.PI / 2;
  meniscusRing.position.set(0, 3.35, 0.25);
  meniscusRing.renderOrder = 12;
  meniscusRing.visible = false;
  group.add(meniscusRing);

  // Moving cup & quenched cup (cloned from Blender Sample_Beaker_1 once loaded)
  const movingCupGroup = new THREE.Group();
  movingCupGroup.visible = false;
  group.add(movingCupGroup);
  let movingCupLiqMat: THREE.MeshPhysicalMaterial | null = null;
  let movingCupLiqPivot: THREE.Group | null = null;

  const quenchedCupGroup = new THREE.Group();
  quenchedCupGroup.position.set(...ICE_BATH_CUP_POS);
  quenchedCupGroup.visible = false;
  group.add(quenchedCupGroup);
  let quenchedCupLiqMat: THREE.MeshPhysicalMaterial | null = null;

  // Curved liquid pouring stream from tilted cup into Erlenmeyer neck ([0, 1.38, 0.25])
  const cupPourMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.9,
      roughness: 0.08,
      clearcoat: 0.9,
    }),
  );
  const cupPourCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.16, 1.52, 0.25),
    new THREE.Vector3(0.06, 1.44, 0.25),
    new THREE.Vector3(0.0, 1.24, 0.25),
    new THREE.Vector3(0.0, 0.62, 0.25),
  ]);
  const cupPourStreamMesh = new THREE.Mesh(
    new THREE.TubeGeometry(cupPourCurve, 20, 0.02, 8, false),
    cupPourMat,
  );
  cupPourStreamMesh.visible = false;
  cupPourStreamMesh.renderOrder = 9;
  group.add(cupPourStreamMesh);

  const ringActiveMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x0284c7,
      side: THREE.DoubleSide,
    }),
  );

  const colorTmp = new THREE.Color();

  const loader = new GLTFLoader();
  loader.load(
    labTitSuiviUrl,
    (gltf) => {
      if (isDisposed) {
        disposeGlbNodeMaterials(gltf.scene);
        gltf.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) obj.geometry?.dispose();
        });
        return;
      }

      gltfRoot = gltf.scene;
      group.add(gltfRoot);

      const benchTex = track(createTiledBenchTexture(maxAnisotropy));

      gltfRoot.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const mList = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mList) {
          if (!m) continue;
          if (m.name === 'Tiled_Lab_Bench' && m instanceof THREE.MeshStandardMaterial) {
            m.map = benchTex;
            m.color.setHex(0xffffff);
            m.roughness = 0.42;
            m.needsUpdate = true;
          } else if (m.name === 'Clear_Lab_Glass' || m.name === 'Starch_Amber_Glass') {
            tuneGlbGlassAndLiquidMaterial(m, mats.isSoftwareGl, 'glass');
            obj.renderOrder = 10;
          } else if (m.name === 'Ice_Cube_Mat') {
            tuneGlbGlassAndLiquidMaterial(m, mats.isSoftwareGl, 'ice');
            obj.renderOrder = 7;
          } else if (m.name.startsWith('Liq_') || m.name.startsWith('Sample_Liq_')) {
            tuneGlbGlassAndLiquidMaterial(m, mats.isSoftwareGl, 'liquid');
            obj.renderOrder = 5;
          }
        }
        const firstMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
        const isGlassOrLiq =
          firstMat &&
          (firstMat.name === 'Clear_Lab_Glass' ||
            firstMat.name.startsWith('Liq_') ||
            firstMat.name.startsWith('Sample_Liq_'));
        obj.castShadow = !isGlassOrLiq;
        obj.receiveShadow = true;
      });

      // 1. Erlenmeyer liquid (clone material so it changes independently from Master Beaker)
      const erlenLiqNode = gltfRoot.getObjectByName('Erlenmeyer_Titration_Liq');
      if (erlenLiqNode instanceof THREE.Mesh) {
        erlenLiqMesh = erlenLiqNode;
        erlenBaseScale = erlenLiqNode.scale.y || 1.08;
        erlenLiqMat = track(clonePhysicalMat(erlenLiqNode.material as THREE.Material, 0xe0f2fe));
        tuneGlbGlassAndLiquidMaterial(erlenLiqMat, mats.isSoftwareGl, 'liquid');
        erlenLiqNode.material = erlenLiqMat;
      }

      // 2. Master reaction beaker liquid (clone material)
      const masterLiqNode = gltfRoot.getObjectByName('Master_Reaction_Beaker_Liq');
      if (masterLiqNode instanceof THREE.Mesh) {
        masterLiqMesh = masterLiqNode;
        masterBaseScale = masterLiqNode.scale.y || 1.25;
        masterLiqMat = track(clonePhysicalMat(masterLiqNode.material as THREE.Material, 0xe0f2fe));
        tuneGlbGlassAndLiquidMaterial(masterLiqMat, mats.isSoftwareGl, 'liquid');
        masterLiqNode.material = masterLiqMat;
      }

      // 3. Burette titrant liquid + stopcock handle pivot
      const burLiqNode = gltfRoot.getObjectByName('Burette_Titrant_Liquid');
      if (burLiqNode instanceof THREE.Mesh) {
        buretteLiqMesh = burLiqNode;
        meniscusRing.visible = true;
      }
      const handleNode = gltfRoot.getObjectByName('Burette_Stopcock_Handle');
      if (handleNode) {
        stopcockHandlePivot = new THREE.Group();
        stopcockHandlePivot.position.copy(handleNode.position);
        handleNode.position.set(0, 0, 0);
        stopcockHandlePivot.add(handleNode);
        gltfRoot.add(stopcockHandlePivot);
      }

      // 4. Magnetic stir bar pivot at [0, 0.34, 0.25]
      const stirBarNode = gltfRoot.getObjectByName('Magnetic_Stir_Bar');
      if (stirBarNode) {
        stirBarPivot = new THREE.Group();
        stirBarPivot.position.copy(stirBarNode.position);
        stirBarNode.position.set(0, 0, 0);
        stirBarPivot.add(stirBarNode);
        gltfRoot.add(stirBarPivot);
      }

      // 5. 14 Ice cubes
      iceCubes = [];
      for (let i = 1; i <= 14; i++) {
        const cube = gltfRoot.getObjectByName(`Ice_Cube_${i}`);
        if (cube) {
          iceCubes.push({ obj: cube, baseY: cube.position.y });
        }
      }

      // 6. Volumetric pipette + red suction bulb
      pipetteMesh = gltfRoot.getObjectByName('Volumetric_Pipette_10mL') ?? null;
      pipetteBulbMesh = gltfRoot.getObjectByName('Pipette_Suction_Bulb') ?? null;
      if (pipetteMesh) {
        pipetteRestPos.copy(pipetteMesh.position);
        pipetteRestQuat.copy(pipetteMesh.quaternion);

        pipLiqMat = track(
          new THREE.MeshPhysicalMaterial({
            color: 0xe0f2fe,
            transparent: true,
            opacity: 0.9,
            roughness: 0.08,
            clearcoat: 0.9,
          }),
        );
        pipLiqPivot = new THREE.Group();
        pipLiqPivot.position.set(0, 0.04, 0);
        const pipCol = new THREE.Mesh(
          new THREE.CylinderGeometry(0.022, 0.012, 1.75, 12),
          pipLiqMat,
        );
        pipCol.position.y = 0.875;
        pipCol.renderOrder = 6;
        pipLiqPivot.add(pipCol);
        pipLiqPivot.visible = false;
        pipetteMesh.add(pipLiqPivot);

        pipetteDrop = new THREE.Mesh(
          new THREE.SphereGeometry(0.022, 10, 10),
          pipLiqMat,
        );
        pipetteDrop.visible = false;
        pipetteMesh.add(pipetteDrop);
      }
      if (pipetteBulbMesh) {
        bulbRestPos.copy(pipetteBulbMesh.position);
        bulbRestScale.copy(pipetteBulbMesh.scale);
      }

      // 7. Bind all 10 Sample Beakers (#1..#10) + raycast userData + floating badges
      sampleCups = [];
      for (let i = 0; i < 10; i++) {
        const glassNode = gltfRoot.getObjectByName(`Sample_Beaker_${i + 1}`);
        const liqNode = gltfRoot.getObjectByName(`Sample_Beaker_${i + 1}_Liq`);
        if (!glassNode || !(liqNode instanceof THREE.Mesh)) continue;

        glassNode.traverse((c) => {
          c.userData = { isSampleCup: true, sampleIndex: i };
        });
        liqNode.userData = { isSampleCup: true, sampleIndex: i };

        const clonedLiqMat = track(clonePhysicalMat(liqNode.material as THREE.Material, 0xe0f2fe));
        tuneGlbGlassAndLiquidMaterial(clonedLiqMat, mats.isSoftwareGl, 'liquid');
        liqNode.material = clonedLiqMat;

        const [cx, cz] = getSampleCupBenchXZ(i);
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.28, 0.34, 24),
          ringActiveMat,
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(cx, 0.015, cz);
        ring.visible = false;
        group.add(ring);

        const badge = track(createCupNumberBadge(i, maxAnisotropy));
        badge.sprite.position.set(cx, 0.78, cz);
        badge.sprite.userData = { isSampleCup: true, sampleIndex: i };
        group.add(badge.sprite);

        sampleCups.push({
          glassMesh: glassNode,
          liqMesh: liqNode,
          liqMat: clonedLiqMat,
          ring,
          badge,
          basePos: glassNode.position.clone(),
          baseScale: glassNode.scale.y || 0.95,
        });
      }

      // 8. Build movingCupGroup & quenchedCupGroup by cloning Sample_Beaker_1 geometry
      const refGlass = gltfRoot.getObjectByName('Sample_Beaker_1');
      const refLiq = gltfRoot.getObjectByName('Sample_Beaker_1_Liq');
      if (refGlass instanceof THREE.Mesh && refLiq instanceof THREE.Mesh) {
        const mGlass = new THREE.Mesh(refGlass.geometry, refGlass.material);
        mGlass.scale.copy(refGlass.scale);
        mGlass.renderOrder = 11;
        movingCupLiqMat = track(clonePhysicalMat(refLiq.material as THREE.Material, 0xf59e0b));
        tuneGlbGlassAndLiquidMaterial(movingCupLiqMat, mats.isSoftwareGl, 'liquid');
        movingCupLiqPivot = new THREE.Group();
        movingCupLiqPivot.position.y = 0.035 * 0.95;
        const mLiq = new THREE.Mesh(refLiq.geometry, movingCupLiqMat);
        mLiq.scale.copy(refLiq.scale);
        mLiq.position.y = -0.035 * 0.95;
        mLiq.renderOrder = 6;
        movingCupLiqPivot.add(mLiq);
        movingCupGroup.add(mGlass, movingCupLiqPivot);

        const qGlass = new THREE.Mesh(refGlass.geometry, refGlass.material);
        qGlass.scale.copy(refGlass.scale);
        qGlass.renderOrder = 11;
        quenchedCupLiqMat = track(clonePhysicalMat(refLiq.material as THREE.Material, 0xca6f1e));
        tuneGlbGlassAndLiquidMaterial(quenchedCupLiqMat, mats.isSoftwareGl, 'liquid');
        const qLiq = new THREE.Mesh(refLiq.geometry, quenchedCupLiqMat);
        qLiq.scale.copy(refLiq.scale);
        qLiq.renderOrder = 6;
        quenchedCupGroup.add(qGlass, qLiq);
      }

      update(lastVs, lastElapsed, 0.016);
      onLoaded?.();
    },
    undefined,
    (err) => {
      console.error('Failed to load labtitsuivi.glb:', err);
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
    const stirSpd = vs.stirSpeed ?? 2.2;

    if (stirBarPivot) {
      stirBarPivot.rotation.y = elapsed * stirSpd * 4.0;
    }

    if (erlenLiqMat) {
      colorTmp.setHex(flaskHex);
      erlenLiqMat.color.copy(colorTmp);
      erlenLiqMat.opacity = inFlask ? 0.92 : 0.24;
    }

    // Burette zeroing & stopcock dripping
    const overWaste = (vs.buretteOverWaste ?? 0) > 0.5;
    const zeroStartMs = vs.buretteZeroStartEpochMs ?? 0;
    let bLevel = Math.max(0.05, Math.min(1, vs.buretteLevelNorm ?? 0.85));
    const open = (vs.stopcockOpen ?? 0) > 0.5;

    if (overWaste && zeroStartMs > 0) {
      const zState = computeBuretteZeroingState((Date.now() - zeroStartMs) / 1000);
      smoothStopcockAngle = zState.stopcockAngle;
      bLevel = zState.buretteLevelNorm;
      dripDrop.visible = zState.isDraining;
      if (zState.isDraining) {
        const phase = (elapsed * 1.1) % 1;
        dripDrop.position.set(0, 1.38 - phase * 0.65, 0.25);
      }
    } else {
      const targetAngle = open ? Math.PI / 2 : 0;
      const damp = 1 - Math.exp(-4.2 * dtFrame);
      smoothStopcockAngle += (targetAngle - smoothStopcockAngle) * damp;
      dripDrop.visible = open && smoothStopcockAngle > 0.25;
      if (dripDrop.visible) {
        const phase = (elapsed * 1.1) % 1;
        dripDrop.position.set(0, 1.38 - phase * 0.65, 0.25);
      }
    }

    if (stopcockHandlePivot) {
      stopcockHandlePivot.rotation.x = smoothStopcockAngle;
    }
    if (buretteLiqMesh) {
      buretteLiqMesh.scale.y = bLevel;
      buretteLiqMesh.position.y = 1.68 * (1 - bLevel);
      meniscusRing.position.y = 1.68 + 1.67 * bLevel;
    }

    // Ice cubes gentle bobbing
    for (let i = 0; i < iceCubes.length; i++) {
      const c = iceCubes[i];
      c.obj.position.y = c.baseY + Math.sin(elapsed * 1.4 + i * 0.9) * 0.012;
    }

    // Sample cup transfer animations (cup -> ice bath, ice bath -> Erlenmeyer flask)
    if (sampleToIceAnim && activeIdx >= 0 && (vs.sampleToIceStartEpochMs ?? 0) > 0) {
      const iceMove = computeCupToIceState(
        (Date.now() - vs.sampleToIceStartEpochMs) / 1000,
        activeIdx,
      );
      movingCupGroup.visible = true;
      movingCupGroup.position.set(...iceMove.cupPos);
      movingCupGroup.rotation.set(0, 0, 0);
      if (movingCupLiqMat) movingCupLiqMat.color.setHex(quenchedHex);
      if (movingCupLiqPivot) {
        movingCupLiqPivot.visible = true;
        movingCupLiqPivot.scale.y = 1;
      }
      cupPourStreamMesh.visible = false;
      quenchedCupGroup.visible = false;
      if (erlenLiqMat) erlenLiqMat.opacity = 0.24;
    } else if (transferToFlaskAnim && (vs.transferToFlaskStartEpochMs ?? 0) > 0) {
      const pourState = computeCupToFlaskState(
        (Date.now() - vs.transferToFlaskStartEpochMs) / 1000,
      );
      movingCupGroup.visible = true;
      movingCupGroup.position.set(...pourState.cupPos);
      movingCupGroup.rotation.set(0, 0, pourState.cupTiltZ);
      if (movingCupLiqMat) movingCupLiqMat.color.setHex(quenchedHex);
      cupPourMat.color.setHex(quenchedHex);
      if (movingCupLiqPivot) {
        movingCupLiqPivot.visible = pourState.cupLiquidLevel > 0.02;
        movingCupLiqPivot.scale.y = Math.max(0.02, pourState.cupLiquidLevel);
      }
      cupPourStreamMesh.visible = pourState.isPouringStream;
      quenchedCupGroup.visible = false;
      if (erlenLiqMat) {
        erlenLiqMat.opacity = 0.24 + pourState.flaskFillProgress * 0.68;
      }
      if (erlenLiqMesh) {
        const lvl = 0.4 + 0.6 * pourState.flaskFillProgress;
        erlenLiqMesh.scale.y = erlenBaseScale * lvl;
        erlenLiqMesh.position.y = 0.28 + 0.035 * erlenBaseScale * (1 - lvl);
      }
    } else {
      movingCupGroup.visible = false;
      cupPourStreamMesh.visible = false;
      quenchedCupGroup.visible = inBath && !inFlask;
      if (quenchedCupGroup.visible && quenchedCupLiqMat) {
        quenchedCupLiqMat.color.setHex(quenchedHex);
        quenchedCupLiqMat.opacity = 0.92;
      }
      if (erlenLiqMesh) {
        erlenLiqMesh.scale.y = erlenBaseScale;
        erlenLiqMesh.position.y = 0.28;
      }
    }

    // Master reaction beaker + 10 mL volumetric pipette choreography
    const mixed = (vs.reactantsMixed ?? 0) > 0.5;
    const pipActive = (vs.pipetteDistributing ?? 0) > 0.5;
    const pipStartMs = vs.pipetteStartEpochMs ?? 0;
    const mainHex = Math.round(vs.mainBeakerColorHex ?? 0xe0f2fe);
    if (masterLiqMat) {
      masterLiqMat.color.setHex(mainHex);
    }
    if (pipLiqMat) {
      pipLiqMat.color.setHex(mainHex);
    }

    let pipCupFillLevels: number[] | null = null;

    if (pipActive && pipStartMs > 0) {
      const pState = computePipetteDistributionState((Date.now() - pipStartMs) / 1000);
      pipCupFillLevels = pState.cupFillLevels;

      if (pipetteMesh) {
        pipetteMesh.position.set(...pState.pipettePos);
        pipetteMesh.quaternion.identity();
      }
      if (pipetteBulbMesh) {
        pipetteBulbMesh.position.set(
          pState.pipettePos[0],
          pState.pipettePos[1] + 2.08,
          pState.pipettePos[2],
        );
        pipetteBulbMesh.scale.set(
          bulbRestScale.x * (1 - pState.bulbSqueeze),
          bulbRestScale.y * (1 + pState.bulbSqueeze * 0.14),
          bulbRestScale.z * (1 - pState.bulbSqueeze),
        );
      }
      if (pipLiqPivot) {
        pipLiqPivot.visible = pState.pipetteFillNorm > 0.02;
        pipLiqPivot.scale.y = Math.max(0.02, pState.pipetteFillNorm);
      }
      if (pipetteDrop) {
        pipetteDrop.visible = pState.isDropping;
        if (pState.isDropping) {
          pipetteDrop.position.set(0, -0.04 - pState.dropPhase * 0.22, 0);
        }
      }
      if (masterLiqMesh) {
        const lvl = Math.max(0.05, pState.mainBeakerLevelNorm);
        masterLiqMesh.visible = pState.mainBeakerLevelNorm > 0.02;
        masterLiqMesh.scale.y = masterBaseScale * lvl;
        masterLiqMesh.position.y = 0.035 * masterBaseScale * (1 - lvl);
      }
    } else {
      if (pipetteMesh) {
        pipetteMesh.position.copy(pipetteRestPos);
        pipetteMesh.quaternion.copy(pipetteRestQuat);
      }
      if (pipetteBulbMesh) {
        pipetteBulbMesh.position.copy(bulbRestPos);
        pipetteBulbMesh.scale.copy(bulbRestScale);
      }
      if (pipLiqPivot) pipLiqPivot.visible = false;
      if (pipetteDrop) pipetteDrop.visible = false;
      if (masterLiqMesh) {
        masterLiqMesh.visible = !mixed;
        masterLiqMesh.scale.y = masterBaseScale;
        masterLiqMesh.position.y = 0;
      }
    }

    // 10 Sample Beakers (#1..#10)
    const distributedCount = Math.round(vs.pipetteDistributedCount ?? (mixed ? 10 : 0));
    for (let i = 0; i < sampleCups.length; i++) {
      const cup = sampleCups[i];
      const cHex = Math.round(vs[`cupHex_${i}`] ?? 0xe0f2fe);
      const isTitrated = (vs[`cupTitrated_${i}`] ?? 0) > 0.5;
      const isFilled = (vs[`cupFilled_${i}`] ?? 0) > 0.5;
      const isSelected = i === activeIdx;

      cup.liqMat.color.setHex(cHex);

      const heldInTransitOrBath =
        isSelected && (sampleToIceAnim || (inBath && !inFlask));
      cup.glassMesh.visible = !heldInTransitOrBath;
      cup.ring.visible = isSelected && !isTitrated;

      if (pipCupFillLevels) {
        const fillLvl =
          i < distributedCount ? 1 : Math.max(0, pipCupFillLevels[i] ?? 0);
        cup.liqMesh.visible = !heldInTransitOrBath && fillLvl > 0.02 && !isTitrated;
        cup.liqMesh.scale.y = cup.baseScale * Math.max(0.04, fillLvl);
        cup.liqMesh.position.y =
          cup.basePos.y + 0.035 * cup.baseScale * (1 - fillLvl);
      } else {
        cup.liqMesh.visible = !heldInTransitOrBath && mixed && isFilled && !isTitrated;
        cup.liqMesh.scale.y = cup.baseScale;
        cup.liqMesh.position.y = cup.basePos.y;
      }

      cup.glassMesh.position.y = isSelected && inFlask ? 0.04 : cup.basePos.y;
      cup.badge.redraw(isTitrated ? 'titrated' : isSelected ? 'active' : 'ready');
    }
  };

  return {
    group,
    update,
    dispose: () => {
      isDisposed = true;
      if (gltfRoot) {
        disposeGlbNodeMaterials(gltfRoot);
      }
      disposeApparatusTree(group, disposables);
    },
  };
}

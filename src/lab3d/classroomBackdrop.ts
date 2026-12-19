import * as THREE from 'three';
import { LabMaterialLibrary } from './materials';
import { renderChalkboardCanvas } from './chalkboardRenderer';

export interface ClassroomBackdropHandle {
  group: THREE.Group;
  updateChalkboard: (boardKey: string) => void;
  setFloorY: (y: number) => void;
  dispose: () => void;
}

/**
 * Builds a balanced dark-slate laboratory classroom backdrop:
 * - Rich slate-blue gradient wall (#1e293b top -> #334155 bottom) with subtle lower dado tiles
 * - Classic dark green chalkboard (#143628) on a 2048x1024 dynamic CanvasTexture
 * - Warm wood chalkboard frame (#78350f) & wooden wall shelves with reagent bottles
 */
export function createClassroomBackdrop(
  mats: LabMaterialLibrary,
  maxAnisotropy = 4,
  initialBoardKey = '3as-u1-kinetics:m0',
): ClassroomBackdropHandle {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // 1. Rich Dark Slate Lab Wall (#1e293b top -> #334155 bottom) + Subtle Lower Dado Tiles
  const wallCanvas = document.createElement('canvas');
  wallCanvas.width = 512;
  wallCanvas.height = 512;
  const wCtx = wallCanvas.getContext('2d')!;
  const wallGrad = wCtx.createLinearGradient(0, 0, 0, 512);
  wallGrad.addColorStop(0.0, '#0c121b');
  wallGrad.addColorStop(0.55, '#131d2a');
  wallGrad.addColorStop(1.0, '#1c2838');
  wCtx.fillStyle = wallGrad;
  wCtx.fillRect(0, 0, 512, 512);

  // Subtle architectural dark slate tile grid on lower wainscoting zone
  wCtx.fillStyle = 'rgba(15, 23, 42, 0.45)';
  wCtx.fillRect(0, 355, 512, 157);
  wCtx.strokeStyle = 'rgba(100, 116, 139, 0.28)';
  wCtx.lineWidth = 1.5;
  for (let x = 0; x <= 512; x += 64) {
    wCtx.beginPath();
    wCtx.moveTo(x, 355);
    wCtx.lineTo(x, 512);
    wCtx.stroke();
  }
  for (let y = 355; y <= 512; y += 39) {
    wCtx.beginPath();
    wCtx.moveTo(0, y);
    wCtx.lineTo(512, y);
    wCtx.stroke();
  }

  const wallTex = track(new THREE.CanvasTexture(wallCanvas));
  wallTex.colorSpace = THREE.SRGBColorSpace;
  const wallMat = track(
    new THREE.MeshStandardMaterial({
      map: wallTex,
      roughness: 0.88,
      metalness: 0.02,
    }),
  );
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(34, 16), wallMat);
  backWall.position.set(0, 3.6, -4.6);
  backWall.receiveShadow = true;
  group.add(backWall);

  // Warm wood chalkboard & dado trim material (#78350f)
  const warmBoardFrameMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x5c2d16,
      roughness: 0.48,
      metalness: 0.04,
    }),
  );

  // Wooden wainscoting chair rail along wall
  const chairRail = new THREE.Mesh(
    new THREE.BoxGeometry(34, 0.16, 0.12),
    warmBoardFrameMat,
  );
  chairRail.position.set(0, 1.38, -4.52);
  chairRail.castShadow = true;
  chairRail.receiveShadow = true;
  group.add(chairRail);

  // Slate-charcoal laboratory tile floor below beechwood benchtop
  const floorCanvas = document.createElement('canvas');
  floorCanvas.width = 256;
  floorCanvas.height = 256;
  const fCtx = floorCanvas.getContext('2d')!;
  fCtx.fillStyle = '#121a26';
  fCtx.fillRect(0, 0, 256, 256);
  fCtx.strokeStyle = '#1f2b3d';
  fCtx.lineWidth = 2;
  for (let p = 0; p <= 256; p += 64) {
    fCtx.beginPath();
    fCtx.moveTo(p, 0);
    fCtx.lineTo(p, 256);
    fCtx.stroke();
    fCtx.beginPath();
    fCtx.moveTo(0, p);
    fCtx.lineTo(256, p);
    fCtx.stroke();
  }
  const floorTex = track(new THREE.CanvasTexture(floorCanvas));
  floorTex.colorSpace = THREE.SRGBColorSpace;
  floorTex.wrapS = THREE.RepeatWrapping;
  floorTex.wrapT = THREE.RepeatWrapping;
  floorTex.repeat.set(16, 12);
  const floorMat = track(
    new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.85,
      metalness: 0.04,
    }),
  );
  const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(36, 24), floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.set(0, -0.25, 0);
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  // 2. Classic Dark Green Chalkboard (#143628) with 2048x1024 High-Res Dynamic CanvasTexture
  const boardGroup = new THREE.Group();
  boardGroup.position.set(0, 3.12, -4.45);

  const chalkCanvas = document.createElement('canvas');
  chalkCanvas.width = 2048;
  chalkCanvas.height = 1024;
  let currentBoardKey = initialBoardKey;
  renderChalkboardCanvas(chalkCanvas, currentBoardKey);

  const chalkTex = track(new THREE.CanvasTexture(chalkCanvas));
  chalkTex.colorSpace = THREE.SRGBColorSpace;
  chalkTex.anisotropy = maxAnisotropy;
  chalkTex.minFilter = THREE.LinearMipmapLinearFilter;
  chalkTex.magFilter = THREE.LinearFilter;

  const chalkMat = track(
    new THREE.MeshStandardMaterial({
      map: chalkTex,
      emissiveMap: chalkTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.34,
      roughness: 0.86,
      metalness: 0.02,
    }),
  );
  // Exact 2:1 board face matching 2048x1024 texture aspect ratio
  const boardFace = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 2.75), chalkMat);
  boardFace.position.z = 0.05;
  boardFace.receiveShadow = true;
  boardGroup.add(boardFace);

  // Warm wooden chalkboard frame
  const frameTop = new THREE.Mesh(
    new THREE.BoxGeometry(5.84, 0.15, 0.14),
    warmBoardFrameMat,
  );
  frameTop.position.set(0, 1.44, 0.02);
  const frameBot = new THREE.Mesh(
    new THREE.BoxGeometry(5.92, 0.18, 0.24),
    warmBoardFrameMat,
  );
  frameBot.position.set(0, -1.44, 0.07);
  const frameLeft = new THREE.Mesh(
    new THREE.BoxGeometry(0.15, 2.88, 0.14),
    warmBoardFrameMat,
  );
  frameLeft.position.set(-2.83, 0, 0.02);
  const frameRight = new THREE.Mesh(
    new THREE.BoxGeometry(0.15, 2.88, 0.14),
    warmBoardFrameMat,
  );
  frameRight.position.set(2.83, 0, 0.02);

  [frameTop, frameBot, frameLeft, frameRight].forEach((part) => {
    part.castShadow = true;
    part.receiveShadow = true;
    boardGroup.add(part);
  });

  // White & yellow chalk sticks resting on chalkboard tray
  const whiteChalkMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.92, metalness: 0.0 }),
  );
  const whiteChalk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.026, 0.026, 0.22, 10),
    whiteChalkMat,
  );
  whiteChalk.rotation.z = Math.PI / 2;
  whiteChalk.position.set(-1.75, -1.31, 0.13);
  const yellowChalkMat = track(
    new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.92, metalness: 0.0 }),
  );
  const yellowChalk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.026, 0.026, 0.18, 10),
    yellowChalkMat,
  );
  yellowChalk.rotation.z = Math.PI / 2;
  yellowChalk.position.set(-1.32, -1.31, 0.14);
  boardGroup.add(whiteChalk, yellowChalk);

  group.add(boardGroup);

  // 3. Wooden Wall Shelves with Realistic Translucent Dark Chemical Glassware (Amber, Cobalt Blue, Emerald Green)
  const bottleConfigs = [
    { color: 0x92400e, attenuation: 0x78350f, labelColor: 0xfef3c7, h: 0.44, r: 0.13 },
    { color: 0x1e3a8a, attenuation: 0x172554, labelColor: 0xeff6ff, h: 0.5, r: 0.14 },
    { color: 0x065f46, attenuation: 0x064e3b, labelColor: 0xf0fdf4, h: 0.42, r: 0.125 },
    { color: 0x78350f, attenuation: 0x451a03, labelColor: 0xfefce8, h: 0.47, r: 0.135 },
  ];

  const bottleMats = bottleConfigs.map((cfg) => ({
    body: track(
      new THREE.MeshPhysicalMaterial({
        color: cfg.color,
        attenuationColor: new THREE.Color(cfg.attenuation),
        attenuationDistance: 0.45,
        metalness: 0.0,
        roughness: 0.06,
        ior: 1.5,
        transmission: mats.isSoftwareGl ? 0 : 0.62,
        thickness: 0.25,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        transparent: true,
        opacity: mats.isSoftwareGl ? 0.8 : 1.0,
        envMapIntensity: 2.0,
      }),
    ),
    label: track(
      new THREE.MeshStandardMaterial({
        color: cfg.labelColor,
        roughness: 0.78,
        metalness: 0.02,
      }),
    ),
    ...cfg,
  }));

  const buildShelf = (centerX: number, centerY: number, startIdx: number) => {
    const shelfG = new THREE.Group();
    shelfG.position.set(centerX, centerY, -4.22);

    const plank = new THREE.Mesh(
      new THREE.BoxGeometry(2.35, 0.1, 0.52),
      warmBoardFrameMat,
    );
    plank.castShadow = true;
    plank.receiveShadow = true;
    shelfG.add(plank);

    for (const bx of [-0.88, 0.88]) {
      const bracket = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 0.24, 0.42),
        warmBoardFrameMat,
      );
      bracket.position.set(bx, -0.17, -0.04);
      bracket.castShadow = true;
      bracket.receiveShadow = true;
      shelfG.add(bracket);
    }

    for (let i = 0; i < 4; i++) {
      const bCfg = bottleMats[(startIdx + i) % bottleMats.length];
      const bx = -0.78 + i * 0.52;

      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(bCfg.r, bCfg.r * 1.05, bCfg.h, 20),
        bCfg.body,
      );
      body.position.set(bx, 0.05 + bCfg.h / 2, 0.04);
      body.castShadow = true;
      body.receiveShadow = true;
      shelfG.add(body);

      const labelBand = new THREE.Mesh(
        new THREE.CylinderGeometry(
          bCfg.r * 1.03,
          bCfg.r * 1.03,
          bCfg.h * 0.44,
          20,
          1,
          true,
        ),
        bCfg.label,
      );
      labelBand.position.set(bx, 0.05 + bCfg.h * 0.52, 0.04);
      shelfG.add(labelBand);

      const neck = new THREE.Mesh(
        new THREE.CylinderGeometry(bCfg.r * 0.45, bCfg.r * 0.72, 0.12, 16),
        bCfg.body,
      );
      neck.position.set(bx, 0.05 + bCfg.h + 0.06, 0.04);
      neck.castShadow = true;
      shelfG.add(neck);

      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(bCfg.r * 0.48, bCfg.r * 0.48, 0.09, 16),
        mats.matteBlack,
      );
      cap.position.set(bx, 0.05 + bCfg.h + 0.14, 0.04);
      cap.castShadow = true;
      shelfG.add(cap);
    }

    group.add(shelfG);
  };

  buildShelf(-4.65, 3.85, 0);
  buildShelf(-4.65, 2.55, 2);
  buildShelf(4.65, 3.85, 1);
  buildShelf(4.65, 2.55, 3);

  return {
    group,
    updateChalkboard: (nextKey: string) => {
      if (nextKey === currentBoardKey) return;
      currentBoardKey = nextKey;
      renderChalkboardCanvas(chalkCanvas, nextKey);
      chalkTex.needsUpdate = true;
    },
    setFloorY: (y: number) => {
      if (floorMesh.position.y !== y) {
        floorMesh.position.y = y;
      }
    },
    dispose: () => {
      for (const d of disposables) {
        d.dispose();
      }
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
          obj.geometry?.dispose();
        }
      });
    },
  };
}

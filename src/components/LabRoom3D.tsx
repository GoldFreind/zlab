import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import benchGlbUrl from '../../bench.glb?url';
import suiviTitrationUrl from '../../suivititration.glb?url';
import conducSuiviUrl from '../../conducsuivi.glb?url';
import gasPressSuiviUrl from '../../gaspresssuivi.glb?url';
import gasVolUrl from '../../gasvol.glb?url';
import mechanicsLabUrl from '../../mechanics_lab.glb?url';
import electricityLabUrl from '../../electricity_lab.glb?url';
import acidBaseLabUrl from '../../acidbase_lab.glb?url';
import opticsLabUrl from '../../optics_lab.glb?url';
import oscilloscopeGlbUrl from '../../oscilloscope.glb?url';
import ampervoltGlbUrl from '../../ampervoltmeter.glb?url';
import electricComponentsGlbUrl from '../../electriccomponents.glb?url';
import {
  createConfiguredGltfLoader,
  disposeGlbScene,
  tuneGlbGlassAndLiquidMaterial,
} from '../lab3d/glbLoader';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Compass,
  FlaskConical,
  Footprints,
  Microscope,
  Scale,
  ShieldCheck,
  X,
} from 'lucide-react';
import { UNITS_MAP } from '../data/curriculum';
import { getChalkboardKey, renderChalkboardCanvas } from '../lab3d/chalkboardRenderer';
import { RecordedTitrationPoint, Unit1Method } from '../physics/unit1Kinetics';
import {
  CorridorExperimentChoice,
  RoomDoorSpec,
} from './LabCorridor3D';
import { ZprofLoadingOverlay } from './ZprofLoadingOverlay';

export interface LabRoom3DProps {
  room: RoomDoorSpec;
  roomParams?: Record<string, number>;
  onChangeRoomParam?: (key: string, value: number) => void;
  recordedTitrationPoints?: RecordedTitrationPoint[];
  activeUnit1Method?: Unit1Method;
  onSelectBench: (choice: CorridorExperimentChoice) => void;
  onBackToCorridor: () => void;
}

function getBenchGridPositions(count: number): [number, number][] {
  if (count <= 1) return [[0, -0.4]];
  if (count === 2) return [[-2.7, -0.3], [2.7, -0.3]];
  if (count === 3) {
    return [
      [-3.0, -1.8],
      [3.0, -1.8],
      [0.0, 2.1],
    ];
  }
  if (count === 5) {
    return [
      [-3.4, -2.3],
      [0.0, -2.3],
      [3.4, -2.3],
      [-2.1, 2.1],
      [2.1, 2.1],
    ];
  }
  return [
    [-3.1, -2.1],
    [3.1, -2.1],
    [-3.1, 2.2],
    [3.1, 2.2],
  ];
}

function createBenchSignTexture(
  benchIdx: number,
  choice: CorridorExperimentChoice,
  accentHex: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 200;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 640, 200);
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, 640, 44);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 5;
    ctx.strokeRect(3, 3, 634, 194);

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 24px "Cairo", "Tajawal", sans-serif';
    ctx.fillText(`الطاولة 0${benchIdx + 1}  ·  ${choice.badge}`, 320, 23);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 28px "Cairo", "Tajawal", sans-serif';
    ctx.fillText(choice.title.slice(0, 38), 320, 102);

    ctx.fillStyle = accentHex;
    ctx.font = '700 20px "Cairo", "Tajawal", sans-serif';
    ctx.fillText('انقر للاقتراب وبدء التجربة على هذه الطاولة', 320, 160);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function getPreviewGlbForChoice(
  unitId: string,
  choice: CorridorExperimentChoice,
): { url: string; scale: number; yOffset: number } | null {
  if (unitId === '3as-u1-kinetics') {
    if (choice.unit1Method === 'conductimetry') return { url: conducSuiviUrl, scale: 1.0, yOffset: 0.905 };
    if (choice.unit1Method === 'pressure') return { url: gasPressSuiviUrl, scale: 1.0, yOffset: 0.905 };
    if (choice.unit1Method === 'gas_volume') return { url: gasVolUrl, scale: 1.0, yOffset: 0.905 };
    return { url: suiviTitrationUrl, scale: 1.0, yOffset: 0.905 };
  }
  if (unitId === '3as-u2-mechanics' || unitId === '2as-u1-work-energy') {
    return { url: mechanicsLabUrl, scale: 0.34, yOffset: 0.905 };
  }
  if (unitId === '3as-u3-rc-rl') {
    if (choice.unit3ExpId === 'exp_oscilloscope') return { url: oscilloscopeGlbUrl, scale: 0.21, yOffset: 0.905 };
    if (choice.unit3ExpId === 'exp_rc_lamps' || choice.unit3ExpId === 'exp_rl_lamps') {
      return { url: ampervoltGlbUrl, scale: 0.19, yOffset: 0.905 };
    }
    if (choice.unit3ExpId === 'exp_rc_micro' || choice.unit3ExpId === 'exp_rl_magnetic') {
      return { url: electricComponentsGlbUrl, scale: 0.088, yOffset: 0.905 };
    }
    return { url: electricityLabUrl, scale: 0.34, yOffset: 0.905 };
  }
  if (unitId === '3as-u4-acids-bases' || unitId === '2as-u2-conductimetry') {
    return { url: acidBaseLabUrl, scale: 0.36, yOffset: 0.905 };
  }
  if (unitId === '1as-u2-refraction') {
    return { url: opticsLabUrl, scale: 0.36, yOffset: 0.94 };
  }
  return null;
}

export function LabRoom3D({
  room,
  roomParams = {},
  onChangeRoomParam,
  recordedTitrationPoints = [],
  activeUnit1Method = 'titration',
  onSelectBench,
  onBackToCorridor,
}: LabRoom3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [hoveredBenchIdx, setHoveredBenchIdx] = useState<number | null>(null);
  const [selectedBenchIdx, setSelectedBenchIdx] = useState<number | null>(null);
  const [nearBenchIdx, setNearBenchIdx] = useState<number | null>(null);
  const [benchesLoaded, setBenchesLoaded] = useState(false);
  const [activeStationModal, setActiveStationModal] = useState<'hub' | 'prep' | null>(null);
  const [prepConfirmed, setPrepConfirmed] = useState(false);
  const onSelectBenchRef = useRef(onSelectBench);
  onSelectBenchRef.current = onSelectBench;
  const unitSpec = UNITS_MAP[room.unitId];

  const benchCoords = useMemo(
    () => getBenchGridPositions(room.choices.length),
    [room.choices.length],
  );

  const walkToBenchRef = useRef<((idx: number) => void) | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 1024;
    const height = container.clientHeight || 640;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      return;
    }

    const glCtx = renderer.getContext();
    const dbg =
      glCtx && typeof glCtx.getParameter === 'function'
        ? String(glCtx.getParameter(glCtx.RENDERER) ?? '').toLowerCase()
        : '';
    const isSoftGl =
      dbg.includes('swiftshader') || dbg.includes('llvmpipe') || dbg.includes('software');

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftGl ? 1.0 : 1.75));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x111924);
    scene.fog = new THREE.FogExp2(0x141d29, 0.009);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.56;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(58, width / height, 0.1, 55);
    const disposables: { dispose: () => void }[] = [envRT];
    const glbRootsToDispose: THREE.Object3D[] = [];
    const track = <T extends { dispose: () => void }>(d: T): T => {
      disposables.push(d);
      return d;
    };

    // Room Lighting (balanced studio spotlighting over dark architectural slate)
    scene.add(new THREE.HemisphereLight(0xe2e8f0, 0x1e293b, 0.92));
    const dirKey = new THREE.DirectionalLight(0xfffdf7, 1.15);
    dirKey.position.set(4, 8, 6);
    scene.add(dirKey);
    const frontFill = new THREE.DirectionalLight(0xbae6fd, 0.42);
    frontFill.position.set(-4, 5, -5);
    scene.add(frontFill);

    // Dark Charcoal-Slate Classroom Shell (dark tiled floor + dark slate walls + chalkboard)
    const floorCanvas = document.createElement('canvas');
    floorCanvas.width = 512;
    floorCanvas.height = 512;
    const fCtx = floorCanvas.getContext('2d');
    if (fCtx) {
      fCtx.fillStyle = '#141d29';
      fCtx.fillRect(0, 0, 512, 512);
      fCtx.fillStyle = '#192332';
      fCtx.fillRect(0, 0, 254, 254);
      fCtx.fillRect(256, 256, 254, 254);
      fCtx.strokeStyle = '#243245';
      fCtx.lineWidth = 4;
      fCtx.strokeRect(0, 0, 256, 256);
      fCtx.strokeRect(256, 256, 256, 256);
    }
    const floorTex = track(new THREE.CanvasTexture(floorCanvas));
    floorTex.colorSpace = THREE.SRGBColorSpace;
    floorTex.wrapS = THREE.RepeatWrapping;
    floorTex.wrapT = THREE.RepeatWrapping;
    floorTex.repeat.set(9, 9);

    const floorMesh = new THREE.Mesh(
      track(new THREE.PlaneGeometry(18, 18)),
      track(new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.58, metalness: 0.05 })),
    );
    floorMesh.rotation.x = -Math.PI / 2;
    scene.add(floorMesh);

    const wallMat = track(
      new THREE.MeshStandardMaterial({ color: 0x0f1722, roughness: 0.78 }),
    );
    const upperWallMat = track(
      new THREE.MeshStandardMaterial({ color: 0x1a2535, roughness: 0.85 }),
    );
    const trimRailMat = track(
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.40, metalness: 0.65 }),
    );
    for (const [wx, wz, rotY] of [
      [0, -8.5, 0],
      [0, 8.5, Math.PI],
      [-8.5, 0, Math.PI / 2],
      [8.5, 0, -Math.PI / 2],
    ] as const) {
      const bot = new THREE.Mesh(track(new THREE.BoxGeometry(17.2, 1.25, 0.2)), wallMat);
      bot.position.set(wx, 0.625, wz);
      bot.rotation.y = rotY;
      const rail = new THREE.Mesh(track(new THREE.BoxGeometry(17.2, 0.08, 0.24)), trimRailMat);
      rail.position.set(wx, 1.28, wz);
      rail.rotation.y = rotY;
      const top = new THREE.Mesh(track(new THREE.BoxGeometry(17.2, 3.25, 0.2)), upperWallMat);
      top.position.set(wx, 2.90, wz);
      top.rotation.y = rotY;
      scene.add(bot, rail, top);
    }

    const ceil = new THREE.Mesh(
      track(new THREE.PlaneGeometry(17.2, 17.2)),
      track(new THREE.MeshStandardMaterial({ color: 0x131b27, roughness: 0.86 })),
    );
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = 4.5;
    scene.add(ceil);

    // Recessed warm-white troffer light panels on dark ceiling
    const panelMat = track(new THREE.MeshBasicMaterial({ color: 0xe2e8f0 }));
    const panelGeo = track(new THREE.PlaneGeometry(2.2, 1.2));
    for (const lx of [-3.2, 3.2]) {
      for (const lz of [-3.0, 2.0]) {
        const panel = new THREE.Mesh(panelGeo, panelMat);
        panel.rotation.x = Math.PI / 2;
        panel.position.set(lx, 4.48, lz);
        scene.add(panel);
      }
    }

    // Front 3D Classroom Chalkboard (Suggestion 1: Curriculum Board at Front Wall)
    const chalkCanvas = document.createElement('canvas');
    chalkCanvas.width = 2048;
    chalkCanvas.height = 1024;
    renderChalkboardCanvas(chalkCanvas, getChalkboardKey(room.unitId, roomParams));
    const chalkTex = track(new THREE.CanvasTexture(chalkCanvas));
    chalkTex.colorSpace = THREE.SRGBColorSpace;
    const boardFrameMat = track(new THREE.MeshStandardMaterial({ color: 0x5c2d16, roughness: 0.48 }));
    const boardFrame = new THREE.Mesh(track(new THREE.BoxGeometry(5.6, 2.75, 0.08)), boardFrameMat);
    boardFrame.position.set(0, 2.68, -8.34);
    const boardFace = new THREE.Mesh(
      track(new THREE.PlaneGeometry(5.32, 2.48)),
      track(new THREE.MeshBasicMaterial({ map: chalkTex })),
    );
    boardFace.position.set(0, 2.68, -8.29);
    scene.add(boardFrame, boardFace);

    // Teacher Results & Comparison Console (Front-Left Station: x = -3.8, z = -6.0)
    const hubGroup = new THREE.Group();
    hubGroup.position.set(-3.8, 0, -6.0);
    const hubDeskMat = track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 }));
    const hubTopMat = track(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.28 }));
    const hubScreenMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x0284c7,
        emissive: new THREE.Color(0x0ea5e9),
        emissiveIntensity: 0.55,
      }),
    );
    const hubDesk = new THREE.Mesh(track(new THREE.BoxGeometry(1.75, 0.78, 0.85)), hubDeskMat);
    hubDesk.position.y = 0.39;
    const hubTop = new THREE.Mesh(track(new THREE.BoxGeometry(1.85, 0.05, 0.94)), hubTopMat);
    hubTop.position.y = 0.80;
    const hubMonitor = new THREE.Mesh(track(new THREE.BoxGeometry(0.88, 0.52, 0.06)), hubTopMat);
    hubMonitor.position.set(0, 1.16, -0.18);
    const hubScreen = new THREE.Mesh(track(new THREE.PlaneGeometry(0.80, 0.44)), hubScreenMat);
    hubScreen.position.set(0, 1.16, -0.145);
    const hubSign = new THREE.Mesh(
      track(new THREE.PlaneGeometry(1.72, 0.48)),
      track(
        new THREE.MeshBasicMaterial({
          map: track(
            createBenchSignTexture(
              0,
              {
                id: 'room-hub',
                title: 'مركز مقارنة النتائج والبروتوكول',
                subtitle: 'مقارنة المقادير والنتائج التجريبية',
                badge: 'لوحة الأستاذ',
              },
              '#0ea5e9',
            ),
          ),
          side: THREE.DoubleSide,
        }),
      ),
    );
    hubSign.position.set(0, 1.88, 0);
    const hubHit = new THREE.Mesh(
      track(new THREE.BoxGeometry(2.0, 2.0, 1.2)),
      track(new THREE.MeshBasicMaterial({ visible: false })),
    );
    hubHit.position.set(0, 1.0, 0);
    hubHit.userData = { roomStation: 'hub' };
    hubSign.userData = { roomStation: 'hub' };
    hubGroup.add(hubDesk, hubTop, hubMonitor, hubScreen, hubSign, hubHit);
    scene.add(hubGroup);

    // Suggestion 3: Preparation Corner + Glass Reagent Cabinet + Digital Balance (Front-Right: x = +3.8, z = -6.0)
    const prepGroup = new THREE.Group();
    prepGroup.position.set(3.8, 0, -6.0);
    const prepCab = new THREE.Mesh(track(new THREE.BoxGeometry(1.85, 0.78, 0.85)), hubDeskMat);
    prepCab.position.y = 0.39;
    const prepTop = new THREE.Mesh(track(new THREE.BoxGeometry(1.94, 0.05, 0.94)), hubTopMat);
    prepTop.position.y = 0.80;
    const glassCaseMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0xbae6fd,
        roughness: 0.08,
        transparent: true,
        opacity: 0.28,
      }),
    );
    const prepGlassCase = new THREE.Mesh(track(new THREE.BoxGeometry(0.95, 0.82, 0.42)), glassCaseMat);
    prepGlassCase.position.set(0.38, 1.24, -0.18);
    // Digital Analytical Balance on prep counter
    const balBody = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.42, 0.14, 0.44)),
      track(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35 })),
    );
    balBody.position.set(-0.46, 0.90, 0.08);
    const balPan = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.13, 0.13, 0.02, 24)),
      track(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.2 })),
    );
    balPan.position.set(-0.46, 0.98, 0.06);
    // Colored reagent flasks inside glass cabinet
    for (const [fx, fCol] of [
      [0.14, 0x0284c7],
      [0.38, 0xd97706],
      [0.62, 0x10b981],
    ] as const) {
      const fl = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.055, 0.07, 0.22, 16)),
        track(new THREE.MeshStandardMaterial({ color: fCol, roughness: 0.22 })),
      );
      fl.position.set(fx, 0.95, -0.18);
      prepGroup.add(fl);
    }
    const prepSign = new THREE.Mesh(
      track(new THREE.PlaneGeometry(1.72, 0.48)),
      track(
        new THREE.MeshBasicMaterial({
          map: track(
            createBenchSignTexture(
              1,
              {
                id: 'room-prep',
                title: 'ركن التحضير والميزان والخزانة',
                subtitle: 'وزن العينات وضبط التراكيز والحرارة',
                badge: 'أدوات مشتركة',
              },
              '#10b981',
            ),
          ),
          side: THREE.DoubleSide,
        }),
      ),
    );
    prepSign.position.set(0, 1.88, 0);
    const prepHit = new THREE.Mesh(
      track(new THREE.BoxGeometry(2.1, 2.0, 1.2)),
      track(new THREE.MeshBasicMaterial({ visible: false })),
    );
    prepHit.position.set(0, 1.0, 0);
    prepHit.userData = { roomStation: 'prep' };
    prepSign.userData = { roomStation: 'prep' };
    prepGroup.add(prepCab, prepTop, prepGlassCase, balBody, balPan, prepSign, prepHit);
    scene.add(prepGroup);

    // Bench Slots (one real bench.glb island + experiment apparatus per choice!)
    interface BenchSlot {
      idx: number;
      pos: [number, number];
      group: THREE.Group;
      placeholder: THREE.Group;
      ringMat: THREE.MeshBasicMaterial;
      choice: CorridorExperimentChoice;
    }

    const benchSlots: BenchSlot[] = [];
    const interactiveObjects: THREE.Object3D[] = [hubHit, hubSign, prepHit, prepSign];
    const phBaseMat = track(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.48 }));
    const phTopMat = track(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.28 }));
    const phPostMat = track(new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.35, metalness: 0.8 }));

    for (let i = 0; i < room.choices.length; i++) {
      const ch = room.choices[i];
      const [bx, bz] = benchCoords[i] ?? [0, 0];
      const bGroup = new THREE.Group();
      bGroup.position.set(bx, 0, bz);
      scene.add(bGroup);

      // Lightweight immediate studio bench shell (replaced by detailed bench.glb island once parsed)
      const placeholder = new THREE.Group();
      const phCab = new THREE.Mesh(track(new THREE.BoxGeometry(2.4, 0.72, 1.05)), phBaseMat);
      phCab.position.y = 0.36;
      const phTop = new THREE.Mesh(track(new THREE.BoxGeometry(2.5, 0.05, 1.15)), phTopMat);
      phTop.position.y = 0.74;
      const phShelf = new THREE.Mesh(track(new THREE.BoxGeometry(2.1, 0.035, 0.24)), phBaseMat);
      phShelf.position.set(0, 1.24, -0.05);
      for (const sx of [-0.9, 0.9]) {
        const post = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.55, 0.05)), phPostMat);
        post.position.set(sx, 1.02, -0.05);
        placeholder.add(post);
      }
      placeholder.add(phCab, phTop, phShelf);
      bGroup.add(placeholder);

      // Floor highlight mat & clickable hitbox
      const ringMat = track(
        new THREE.MeshBasicMaterial({
          color: room.accentNum,
          transparent: true,
          opacity: 0.38,
          side: THREE.DoubleSide,
        }),
      );
      const ringMesh = new THREE.Mesh(
        track(new THREE.RingGeometry(1.55, 1.72, 40)),
        ringMat,
      );
      ringMesh.rotation.x = -Math.PI / 2;
      ringMesh.position.y = 0.012;
      bGroup.add(ringMesh);

      // Invisible clickable bench volume so clicking anywhere on a bench hits reliably
      const hitBox = new THREE.Mesh(
        track(new THREE.BoxGeometry(2.8, 1.7, 1.8)),
        track(new THREE.MeshBasicMaterial({ visible: false })),
      );
      hitBox.position.set(0, 0.85, 0);
      hitBox.userData = { roomBenchIdx: i };
      bGroup.add(hitBox);
      interactiveObjects.push(hitBox);

      // Floating 3D Signboard above the bench
      const signTex = track(createBenchSignTexture(i, ch, room.accentHex));
      const signMat = track(new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide }));
      const signPlane = new THREE.Mesh(track(new THREE.PlaneGeometry(1.95, 0.60)), signMat);
      signPlane.position.set(0, 2.05, 0);
      signPlane.userData = { roomBenchIdx: i };
      bGroup.add(signPlane);
      interactiveObjects.push(signPlane);

      benchSlots.push({ idx: i, pos: [bx, bz], group: bGroup, placeholder, ringMat, choice: ch });
    }

    let disposed = false;
    const loader = createConfiguredGltfLoader();
    const BENCH_SCALE = 0.84;
    const ISLAND_PREFIXES = [
      'Island_',
      'Shelf_',
      'Stanchion_',
      'Service_Rail',
      'Rail_',
      'Cup_Sink_',
      'Stool_',
    ];

    const darkRailMat = track(new THREE.MeshStandardMaterial({ color: 0x222f3e, roughness: 0.44, metalness: 0.22 }));
    const darkPlateMat = track(new THREE.MeshStandardMaterial({ color: 0x2d3b4e, roughness: 0.42, metalness: 0.16 }));
    const darkShelfMat = track(new THREE.MeshStandardMaterial({ color: 0x364559, roughness: 0.44, metalness: 0.14 }));

    // Load studio bench.glb ONCE and clone island furniture for every bench in this room
    loader.load(
      benchGlbUrl,
      (gltf) => {
        if (disposed) {
          disposeGlbScene(gltf.scene);
          return;
        }
        const srcRoot = gltf.scene;
        const islandProto = new THREE.Group();
        const islandInner = new THREE.Group();
        // Inside bench.glb, the center Island bench sits around z = +0.35m; center it at z = 0
        islandInner.position.set(0, 0, -0.35);
        islandProto.add(islandInner);
        islandProto.scale.setScalar(BENCH_SCALE);

        const extraToDispose: THREE.Object3D[] = [];
        const srcChildren = [...srcRoot.children];
        for (const child of srcChildren) {
          const n = child.name;
          if (!ISLAND_PREFIXES.some((p) => n.startsWith(p))) {
            extraToDispose.push(child);
            continue;
          }
          child.traverse((m) => {
            if (!(m instanceof THREE.Mesh)) return;
            if (m.name.startsWith('Service_Rail')) {
              m.material = darkRailMat;
              return;
            }
            if (m.name.startsWith('Island_Sock_') && m.name.endsWith('_Plate')) {
              m.material = darkPlateMat;
              return;
            }
            if (m.name.startsWith('Island_Shelf_')) {
              m.material = darkShelfMat;
              return;
            }
            const mat = m.material as THREE.Material;
            if (mat && mat.name === 'Glass_Clear') {
              tuneGlbGlassAndLiquidMaterial(mat, isSoftGl, 'glass');
            } else if (mat && mat.name === 'Lab_White' && mat instanceof THREE.MeshStandardMaterial) {
              mat.color.setHex(0x7c8b9c);
              mat.roughness = 0.46;
            }
          });
          islandInner.add(child);
        }
        for (const ex of extraToDispose) disposeGlbScene(ex);
        glbRootsToDispose.push(islandProto);

        for (const slot of benchSlots) {
          slot.placeholder.visible = false;
          const clone = islandProto.clone();
          slot.group.add(clone);
        }
        setBenchesLoaded(true);
      },
      undefined,
      () => {},
    );

    // Load each bench's specific 3D experiment equipment on top of its bench.glb countertop!
    for (const slot of benchSlots) {
      const spec = getPreviewGlbForChoice(room.unitId, slot.choice);
      if (!spec) continue;
      loader.load(
        spec.url,
        (gltf) => {
          if (disposed) {
            disposeGlbScene(gltf.scene);
            return;
          }
          const eq = gltf.scene;
          eq.scale.setScalar(spec.scale * 0.88);
          // Front working zone of Island countertop (at y = 0.905 * BENCH_SCALE, z = +0.28 in front of center rail)
          eq.position.set(0, spec.yOffset * BENCH_SCALE, 0.28);
          eq.traverse((obj) => {
            if (obj.name === 'Studio_Floor') {
              obj.visible = false;
              return;
            }
            if (!(obj instanceof THREE.Mesh)) return;
            if (obj.name.startsWith('Preview_') || obj.name.endsWith('_Template')) {
              obj.visible = false;
              return;
            }
            const mat = obj.material as THREE.Material;
            if (
              mat &&
              (mat.name === 'Borosilicate_Glass' ||
                mat.name === 'Optical_Glass' ||
                mat.name === 'Cell_Glass_Tint' ||
                mat.name === 'Mat_Clear_Glass' ||
                mat.name === 'Mat_Meter_Glass' ||
                mat.name === 'Mat_Scope_ScreenGlass')
            ) {
              tuneGlbGlassAndLiquidMaterial(mat, isSoftGl, 'glass');
              obj.renderOrder = 10;
            } else if (mat && (mat.name.endsWith('_Liq') || mat.name === 'Trough_Water_Mat' || mat.name === 'Acid_HCl_Mat' || mat.name === 'Solution_Liquid_Mat')) {
              tuneGlbGlassAndLiquidMaterial(mat, isSoftGl, 'liquid');
            }
          });
          slot.group.add(eq);
          glbRootsToDispose.push(eq);
        },
        undefined,
        () => {},
      );
    }

    // First-Person Classroom Walk & Bench Selection
    const playerPos = new THREE.Vector3(0, 2.05, 6.8);
    let yaw = Math.PI; // looking into the room (-Z)
    let pitch = -0.17;
    let walkBob = 0;
    const keysDown = new Set<string>();
    let pointerLooking = false;
    let dragDist = 0;
    let lastPtrX = 0;
    let lastPtrY = 0;
    let hoveredIdx: number | null = null;
    let lastNearIdx: number | null = null;
    let enteringBench: BenchSlot | null = null;

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    walkToBenchRef.current = (idx: number) => {
      const slot = benchSlots[idx];
      if (slot) {
        setSelectedBenchIdx(idx);
        enteringBench = slot;
      }
    };

    const pickTarget = (ev: PointerEvent): { benchIdx: number | null; station: 'hub' | 'prep' | null } => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return { benchIdx: null, station: null };
      pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(interactiveObjects, false);
      if (hits.length > 0) {
        const ud = hits[0].object.userData;
        if (typeof ud?.roomBenchIdx === 'number') return { benchIdx: ud.roomBenchIdx, station: null };
        if (ud?.roomStation === 'hub' || ud?.roomStation === 'prep') return { benchIdx: null, station: ud.roomStation };
      }
      return { benchIdx: null, station: null };
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) {
        keysDown.add(e.code);
        enteringBench = null;
        setSelectedBenchIdx(null);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => keysDown.delete(e.code);
    const onPointerDown = (e: PointerEvent) => {
      pointerLooking = true;
      dragDist = 0;
      lastPtrX = e.clientX;
      lastPtrY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (pointerLooking) {
        const dx = e.clientX - lastPtrX;
        const dy = e.clientY - lastPtrY;
        dragDist += Math.hypot(dx, dy);
        lastPtrX = e.clientX;
        lastPtrY = e.clientY;
        yaw -= dx * 0.0042;
        pitch = Math.max(-0.48, Math.min(0.42, pitch - dy * 0.0032));
        return;
      }
      if (e.target !== renderer.domElement) return;
      const picked = pickTarget(e);
      if (picked.benchIdx !== hoveredIdx) {
        hoveredIdx = picked.benchIdx;
        setHoveredBenchIdx(picked.benchIdx);
      }
      renderer.domElement.style.cursor =
        picked.benchIdx !== null || picked.station !== null ? 'pointer' : 'grab';
    };
    const onPointerUp = (e: PointerEvent) => {
      const wasClick = dragDist < 6;
      pointerLooking = false;
      if (!wasClick || e.target !== renderer.domElement) return;
      const picked = pickTarget(e);
      if (picked.station) {
        setActiveStationModal(picked.station);
        return;
      }
      if (picked.benchIdx !== null && benchSlots[picked.benchIdx]) {
        setSelectedBenchIdx(picked.benchIdx);
        enteringBench = benchSlots[picked.benchIdx];
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || width;
      const h = container.clientHeight || height;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObs = new ResizeObserver(handleResize);
    resizeObs.observe(container);

    let rafId = 0;
    let prevMs = performance.now();
    let zoomTriggered = false;

    const animate = (nowMs: number) => {
      if (disposed) return;
      const dt = Math.min(0.06, Math.max(0.005, (nowMs - prevMs) / 1000));
      prevMs = nowMs;

      let moveFwd = 0;
      let moveStrafe = 0;
      if (keysDown.has('KeyW') || keysDown.has('ArrowUp')) moveFwd += 1;
      if (keysDown.has('KeyS') || keysDown.has('ArrowDown')) moveFwd -= 1;
      if (keysDown.has('KeyA') || keysDown.has('ArrowLeft')) moveStrafe -= 1;
      if (keysDown.has('KeyD') || keysDown.has('ArrowRight')) moveStrafe += 1;

      const sinY = Math.sin(yaw);
      const cosY = Math.cos(yaw);
      let isWalking = false;

      if (moveFwd !== 0 || moveStrafe !== 0) {
        const len = Math.hypot(moveFwd, moveStrafe);
        const speedMps = 4.6;
        const dx = ((sinY * moveFwd + -cosY * moveStrafe) / len) * speedMps * dt;
        const dz = ((cosY * moveFwd + sinY * moveStrafe) / len) * speedMps * dt;
        playerPos.x = Math.max(-7.5, Math.min(7.5, playerPos.x + dx));
        playerPos.z = Math.max(-7.2, Math.min(7.5, playerPos.z + dz));
        isWalking = true;
      } else if (enteringBench) {
        const tx = enteringBench.pos[0];
        const tz = enteringBench.pos[1] + 1.55;
        const dx = tx - playerPos.x;
        const dz = tz - playerPos.z;
        const dist = Math.hypot(dx, dz);
        const step = Math.min(dist, 8.2 * dt);
        if (dist > 0.12) {
          playerPos.x += (dx / dist) * step;
          playerPos.z += (dz / dist) * step;
          isWalking = true;
        }
        const targetYaw = Math.PI; // face bench straight ahead
        let dYaw = targetYaw - yaw;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;
        yaw += dYaw * Math.min(1, 8.0 * dt);
        pitch += (-0.22 - pitch) * Math.min(1, 6.0 * dt);

        if (dist < 0.25 && !zoomTriggered) {
          zoomTriggered = true;
          onSelectBenchRef.current(enteringBench.choice);
        }
      }

      walkBob = isWalking ? walkBob + dt * 9.5 : 0;

      camera.position.set(
        playerPos.x,
        2.05 + (isWalking ? Math.sin(walkBob) * 0.02 : 0),
        playerPos.z,
      );
      camera.lookAt(
        playerPos.x + Math.sin(yaw) * Math.cos(pitch) * 4,
        2.05 + Math.sin(pitch) * 4,
        playerPos.z + Math.cos(yaw) * Math.cos(pitch) * 4,
      );

      // Update bench highlight rings & keep overhead signs readable
      let closestIdx: number | null = null;
      let closestDist = Infinity;
      for (const s of benchSlots) {
        const d = Math.hypot(playerPos.x - s.pos[0], playerPos.z - s.pos[1]);
        if (d < closestDist) {
          closestDist = d;
          closestIdx = s.idx;
        }
        s.ringMat.opacity = hoveredIdx === s.idx || d < 2.6 ? 0.85 : 0.30;
        const signObj = s.group.children.find((c) => c instanceof THREE.Mesh && c.position.y > 1.8);
        if (signObj) signObj.lookAt(camera.position.x, signObj.position.y, camera.position.z);
      }
      hubSign.lookAt(camera.position.x, hubSign.position.y + hubGroup.position.y, camera.position.z);
      prepSign.lookAt(camera.position.x, prepSign.position.y + prepGroup.position.y, camera.position.z);
      const nextNear = closestDist < 2.8 ? closestIdx : null;
      if (nextNear !== lastNearIdx) {
        lastNearIdx = nextNear;
        setNearBenchIdx(nextNear);
      }

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      for (const r of glbRootsToDispose) disposeGlbScene(r);
      for (const d of disposables) d.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [room, benchCoords]);

  const activePromptIdx = selectedBenchIdx ?? hoveredBenchIdx ?? nearBenchIdx;
  const activePromptSlot = activePromptIdx !== null ? room.choices[activePromptIdx] : null;

  const balancePrimaryParam =
    unitSpec.parameters.find((p) => !p.options) ?? unitSpec.parameters[0];
  const balanceVal = balancePrimaryParam
    ? (roomParams[balancePrimaryParam.key] ?? balancePrimaryParam.defaultValue)
    : 0;

  return (
    <div
      className="relative w-full h-screen flex flex-col bg-slate-900 text-slate-900 select-none overflow-hidden"
      dir="rtl"
      data-testid="lab-room-3d"
      data-benches-loaded={benchesLoaded ? 'true' : 'false'}
    >
      {/* Top Room Header */}
      <header className="h-14 shrink-0 z-20 bg-slate-900/95 backdrop-blur border-b border-slate-700 px-4 flex items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/icon-192.png"
            alt="شعار زاد الأستاذ"
            className="w-8 h-8 rounded-lg object-contain shrink-0"
          />
          <button
            type="button"
            data-testid="room-back-corridor-btn"
            onClick={onBackToCorridor}
            className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-bold rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-600 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            <Compass className="w-3.5 h-3.5" />
            <span>الخروج للرواق 3D</span>
          </button>

          <div className="min-w-0">
            <h1 className="text-sm font-extrabold text-white truncate">
              مخبر {room.roomNumber} · {room.level} — {unitSpec.title}
            </h1>
            <p className="text-[11px] text-slate-300 truncate">
              قاعة مخبر مجهزة بـ {room.choices.length} طاولات تجارب، سبورة أمامية، مركز مقارنة، وركن تحضير
            </p>
          </div>
        </div>

        {/* Interactive Hub & Prep Station Quick Buttons (Suggestions 1 & 3) */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="room-prep-corner-btn"
            onClick={() => setActiveStationModal((m) => (m === 'prep' ? null : 'prep'))}
            className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-bold border transition-colors ${
              activeStationModal === 'prep' || prepConfirmed
                ? 'bg-emerald-600 text-white border-emerald-400'
                : 'bg-slate-800 hover:bg-slate-700 text-emerald-300 border-slate-600'
            }`}
          >
            <Scale className="w-3.5 h-3.5" />
            <span>ركن التحضير والميزان</span>
            {prepConfirmed && <CheckCircle2 className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            data-testid="room-results-hub-btn"
            onClick={() => setActiveStationModal((m) => (m === 'hub' ? null : 'hub'))}
            className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-bold border transition-colors ${
              activeStationModal === 'hub'
                ? 'bg-sky-600 text-white border-sky-400'
                : 'bg-slate-800 hover:bg-slate-700 text-sky-300 border-slate-600'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>مركز مقارنة النتائج</span>
          </button>
        </div>
      </header>

      {/* Main 3D Lab Room Stage */}
      <div className="relative flex-1 min-h-0">
        <div ref={mountRef} className="w-full h-full" />

        <ZprofLoadingOverlay
          visible={!benchesLoaded}
          title="المختبر الافتراضي — زاد الأستاذ"
          subtitle={`مخبر ${room.roomNumber} · ${room.level}`}
          status="جاري تجهيز طاولات المخبر والأدوات ثلاثية الأبعاد..."
        />

        <div className="pointer-events-none absolute top-3 right-3 z-10 hidden sm:flex flex-col gap-1.5 rounded-xl bg-slate-900/90 backdrop-blur border border-slate-700 px-3 py-2 text-[11px] text-slate-200 shadow-md">
          <div className="flex items-center gap-1.5 font-bold text-sky-300">
            <Footprints className="w-3.5 h-3.5" />
            <span>التجول داخل قاعة المخبر</span>
          </div>
          <span>• الأسهم أو WASD: التحرك بين الطاولات</span>
          <span>• النقر على طاولة، ركن التحضير، أو مركز المقارنة</span>
        </div>

        {/* Suggestion 1 Modal: Teacher Results & Protocol Comparison Hub */}
        {activeStationModal === 'hub' && (
          <div
            data-testid="room-results-hub-modal"
            className="absolute inset-x-4 top-4 bottom-20 z-30 mx-auto max-w-3xl overflow-y-auto rounded-2xl bg-slate-900/95 backdrop-blur border border-sky-500/60 p-4 text-slate-100 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-700 pb-3 mb-3">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-sky-400" />
                <div>
                  <h2 className="text-sm font-extrabold text-white">
                    مركز مقارنة النتائج والبروتوكول — {unitSpec.title}
                  </h2>
                  <p className="text-[11px] text-slate-300">
                    {unitSpec.targetCompetency}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveStationModal(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-700 mb-3">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-800 text-slate-300">
                  <tr>
                    <th className="py-2 px-3">الطاولة</th>
                    <th className="py-2 px-3">التجربة / الطريقة</th>
                    <th className="py-2 px-3">الحالة في الجلسة</th>
                    <th className="py-2 px-3">الفتح المباشر</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {room.choices.map((ch, idx) => {
                    const isUnit1Titration = room.unitId === '3as-u1-kinetics' && ch.unit1Method === 'titration';
                    const isActiveMethod = room.unitId === '3as-u1-kinetics' && ch.unit1Method === activeUnit1Method;
                    const statusText = isUnit1Titration
                      ? `${recordedTitrationPoints.length}/10 عينات مسجلة`
                      : isActiveMethod
                        ? 'طريقة مفعّلة حالياً'
                        : 'طاولة مجهزة وجاهزة';
                    return (
                      <tr key={ch.id} className="hover:bg-slate-800/60">
                        <td className="py-2 px-3 font-bold text-sky-300">الطاولة 0{idx + 1}</td>
                        <td className="py-2 px-3">
                          <div className="font-bold text-white">{ch.title}</div>
                          <div className="text-[11px] text-slate-400">{ch.subtitle}</div>
                        </td>
                        <td className="py-2 px-3 font-mono text-[11px] text-emerald-300">{statusText}</td>
                        <td className="py-2 px-3">
                          <button
                            type="button"
                            onClick={() => onSelectBench(ch)}
                            className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold"
                          >
                            فتح الطاولة
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {unitSpec.redLines.length > 0 && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300 mb-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  <span>قواعد السلامة والخطوط الحمراء في المخبر:</span>
                </div>
                <ul className="space-y-1 text-[11px] text-slate-200 list-disc list-inside">
                  {unitSpec.redLines.slice(0, 3).map((rl, idx) => (
                    <li key={idx}>{rl}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Suggestion 3 Modal: Preparation Corner, Glass Cabinet & Digital Analytical Balance */}
        {activeStationModal === 'prep' && (
          <div
            data-testid="room-prep-corner-modal"
            className="absolute inset-x-4 top-4 bottom-20 z-30 mx-auto max-w-2xl overflow-y-auto rounded-2xl bg-slate-900/95 backdrop-blur border border-emerald-500/60 p-4 text-slate-100 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-700 pb-3 mb-3">
              <div className="flex items-center gap-2">
                <Scale className="w-5 h-5 text-emerald-400" />
                <div>
                  <h2 className="text-sm font-extrabold text-white">
                    ركن التحضير والميزان الرقمي وخزانة الكواشف
                  </h2>
                  <p className="text-[11px] text-slate-300">
                    ضبط الشروط الابتدائية للمحاليل والكتل قبل الجلوس إلى طاولات التجربة
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveStationModal(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {balancePrimaryParam && (
              <div className="mb-4 rounded-xl border border-emerald-500/40 bg-slate-950/90 p-3 flex items-center justify-between">
                <div>
                  <div className="text-[11px] text-emerald-300 font-bold">
                    شاشة التحضير والميزان الرقمي ({balancePrimaryParam.label})
                  </div>
                  <div className="text-xs text-slate-400">
                    تُطبّق القيمة مباشرة على جميع طاولات هذه القاعة
                  </div>
                </div>
                <div
                  dir="ltr"
                  className="font-mono text-xl font-extrabold text-emerald-400 bg-black/70 border border-emerald-700/60 px-3 py-1.5 rounded-lg"
                >
                  {balanceVal} {balancePrimaryParam.unit}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
              {unitSpec.parameters.slice(0, 6).map((p) => {
                const curVal = roomParams[p.key] ?? p.defaultValue;
                return (
                  <div
                    key={p.key}
                    className="rounded-xl border border-slate-700 bg-slate-800/70 p-2.5 flex flex-col gap-1.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-100">{p.label}</span>
                      <span dir="ltr" className="font-mono font-bold text-sky-300">
                        {curVal} {p.unit}
                      </span>
                    </div>
                    {p.options ? (
                      <div className="flex flex-wrap gap-1">
                        {p.options.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => onChangeRoomParam?.(p.key, opt.value)}
                            className={`px-2 py-1 rounded text-[11px] font-bold ${
                              curVal === opt.value
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-700 text-slate-200 hover:bg-slate-600'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <input
                        type="range"
                        min={p.min}
                        max={p.max}
                        step={p.step}
                        value={curVal}
                        onChange={(e) => onChangeRoomParam?.(p.key, Number(e.target.value))}
                        className="w-full accent-emerald-500"
                      />
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-700">
              <span className="text-[11px] text-slate-300">
                اختر بعد التحضير أي طاولة من الشريط السفلي لبدء القياسات
              </span>
              <button
                type="button"
                data-testid="room-prep-confirm-btn"
                onClick={() => {
                  setPrepConfirmed(true);
                  setActiveStationModal(null);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>تأكيد التحضير والجاهزية</span>
              </button>
            </div>
          </div>
        )}

        {activePromptSlot && (
          <div className="absolute bottom-24 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 rounded-2xl bg-slate-900/95 backdrop-blur border border-sky-400/70 px-4 py-2.5 shadow-xl">
            <Microscope className="w-5 h-5 text-sky-400 shrink-0" />
            <div className="flex flex-col">
              <span className="text-xs font-extrabold text-white">
                الطاولة 0{(activePromptIdx ?? 0) + 1} — {activePromptSlot.title}
              </span>
              <span className="text-[11px] text-slate-300">
                {activePromptSlot.subtitle}
              </span>
            </div>
            <button
              type="button"
              data-testid="room-enter-bench-btn"
              onClick={() => onSelectBench(activePromptSlot)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold whitespace-nowrap"
            >
              <FlaskConical className="w-3.5 h-3.5" />
              <span>ابدأ التجربة هنا</span>
            </button>
          </div>
        )}

        {/* Bottom Bench Directory Strip */}
        <div className="absolute bottom-3 left-3 right-3 z-20 flex items-center justify-center flex-wrap gap-2">
          {room.choices.map((ch, idx) => (
            <button
              key={ch.id}
              type="button"
              data-testid={`room-bench-pill-${ch.id}`}
              onClick={() => {
                walkToBenchRef.current?.(idx);
              }}
              className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-700 bg-slate-900/95 hover:bg-slate-800 hover:border-sky-400 text-white shadow-sm transition-all"
            >
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: room.accentHex }}
              />
              <span className="text-xs font-extrabold">
                الطاولة 0{idx + 1}: {ch.title}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import labIntroUrl from '../../labintro.glb?url';
import {
  createConfiguredGltfLoader,
  disposeGlbScene,
  tuneGlbGlassAndLiquidMaterial,
} from '../lab3d/glbLoader';
import {
  ArrowUp,
  Compass,
  DoorOpen,
  FlaskConical,
  Footprints,
  Trophy,
  CheckCircle2,
} from 'lucide-react';
import {
  loadAllUnitProgress,
  subscribeUnitProgress,
} from '../data/bacChallenges';
import { labAudio } from '../utils/labAudio';
import { LevelCode, UnitId } from '../data/curriculum';
import { Unit1Method } from '../physics/unit1Kinetics';
import { Unit2SubSim } from '../physics/unit2Mechanics';
import { Unit3CircuitType } from '../physics/unit3Electric';
import { ElectricalExpId } from '../physics/useElectricalSolver';
import { Unit4TitrationMode } from '../physics/unit4AcidsBases';
import { Unit5DecayMode } from '../physics/unit5Nuclear';

export interface CorridorExperimentChoice {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  unit1Method?: Unit1Method;
  unit2Sub?: Unit2SubSim;
  unit3Circuit?: Unit3CircuitType;
  unit3ExpId?: ElectricalExpId;
  unit4Mode?: Unit4TitrationMode;
  unit5Decay?: Unit5DecayMode;
}

export interface CorridorEnterPayload {
  unitId: UnitId;
  choice?: CorridorExperimentChoice;
}

interface LabCorridor3DProps {
  activeUnitId: UnitId;
  onEnterRoom: (room: RoomDoorSpec) => void;
  onCloseToLab: () => void;
}

export interface RoomDoorSpec {
  unitId: UnitId;
  roomNumber: string;
  level: LevelCode;
  side: 'left' | 'right';
  zPos: number;
  accentHex: string;
  accentNum: number;
  shortTitle: string;
  choices: CorridorExperimentChoice[];
}

export const ROOM_DOORS: RoomDoorSpec[] = [
  {
    unitId: '3as-u1-kinetics',
    roomNumber: '01',
    level: '3AS',
    side: 'right',
    zPos: -4.6,
    accentHex: '#0284c7',
    accentNum: 0x0284c7,
    shortTitle: 'المتابعة الزمنية لتحول كيميائي',
    choices: [
      {
        id: 'u1-titration',
        title: 'المتابعة الزمنية عن طريق المعايرة اللونية',
        subtitle: 'معايرة ثنائي اليود I₂ بالثيوكبريتات + السقي الجليدي + صمغ النشاء',
        badge: 'GLB · 3D',
        unit1Method: 'titration',
      },
      {
        id: 'u1-conductimetry',
        title: 'المتابعة الزمنية بواسطة قياس الناقلية',
        subtitle: 'خلية البلاتين المغمرة + متابعة σ(t) و G(t) لحظياً',
        badge: 'GLB · 3D',
        unit1Method: 'conductimetry',
      },
      {
        id: 'u1-pressure',
        title: 'المتابعة الزمنية بواسطة قياس الضغط',
        subtitle: 'تفاعل Mg(s) + 2H₃O⁺ داخل دورق محكم مع حساس الضغط P(t)',
        badge: 'GLB · 3D',
        unit1Method: 'pressure',
      },
      {
        id: 'u1-gasvol',
        title: 'المتابعة الزمنية بواسطة قياس حجم الغاز',
        subtitle: 'إزاحة الماء في مخبار مدرج منكوس لقياس V(H₂)',
        badge: 'GLB · 3D',
        unit1Method: 'gas_volume',
      },
    ],
  },
  {
    unitId: '3as-u2-mechanics',
    roomNumber: '02',
    level: '3AS',
    side: 'left',
    zPos: -4.6,
    accentHex: '#2563eb',
    accentNum: 0x2563eb,
    shortTitle: 'الميكانيك والسقوط الشاقولي',
    choices: [
      {
        id: 'u2-fall',
        title: 'السقوط الشاقولي الحر والحقيقي في الهواء',
        subtitle: 'دراسة القوى P⃗ و Π⃗ و f⃗ والسرعة الحدية v_lim',
        badge: 'ميكانيك',
        unit2Sub: 'vertical_fall',
      },
      {
        id: 'u2-proj',
        title: 'حركة قذيفة في حقل الجاذبية الأرضية',
        subtitle: 'المعادلة الزمنية ومسار القطع المكافئ والمدى والذروة',
        badge: 'ميكانيك',
        unit2Sub: 'projectile',
      },
      {
        id: 'u2-inclined',
        title: 'الحركة على مستوٍ أفقي ومائل',
        subtitle: 'تأثير زاوية الميل α وقوة الاحتكاك على التسارع',
        badge: 'ميكانيك',
        unit2Sub: 'inclined_plane',
      },
    ],
  },
  {
    unitId: '3as-u3-rc-rl',
    roomNumber: '03',
    level: '3AS',
    side: 'right',
    zPos: -11.0,
    accentHex: '#7c3aed',
    accentNum: 0x7c3aed,
    shortTitle: 'الظواهر الكهربائية RC و RL',
    choices: [
      {
        id: 'u3-exp-rc-lamps',
        title: 'إبراز دور المكثفة بتجربة المصباحين',
        subtitle: 'مقارنة فرع أومي بمصباح دائم وفرع مكثفة بمصباح يومض ثم ينطفئ',
        badge: 'RC 3D',
        unit3Circuit: 'rc',
        unit3ExpId: 'exp_rc_lamps',
      },
      {
        id: 'u3-exp-rc-micro',
        title: 'شحن وتفريغ المكثفة (الشرح المجهري)',
        subtitle: 'حركة الإلكترونات عكس التيار وتراكم الشحنات وتنامي الحقل E',
        badge: 'مجهري 3D',
        unit3Circuit: 'rc',
        unit3ExpId: 'exp_rc_micro',
      },
      {
        id: 'u3-exp-rl-lamps',
        title: 'إبراز دور الوشيعة بتجربة المصباحين',
        subtitle: 'تأخر إضاءة مصباح الوشيعة مع نواة حديدية منزلقة (تضاعف L)',
        badge: 'RL 3D',
        unit3Circuit: 'rl',
        unit3ExpId: 'exp_rl_lamps',
      },
      {
        id: 'u3-exp-rl-magnetic',
        title: 'ظهور وانقطاع التيار والحقل المغناطيسي',
        subtitle: 'صمام التفريغ، شرارة القاطعة، إبرتا بوصلتين وحلقات B(t)',
        badge: 'مغناطيسي 3D',
        unit3Circuit: 'rl',
        unit3ExpId: 'exp_rl_magnetic',
      },
      {
        id: 'u3-exp-oscilloscope',
        title: 'استعمال راسم الاهتزاز المهبطي',
        subtitle: 'هيكل مشترك (Common Ground)، عكس CH2 وتحديد ثابت الزمن τ',
        badge: 'راسم CRO',
        unit3Circuit: 'rc',
        unit3ExpId: 'exp_oscilloscope',
      },
    ],
  },
  {
    unitId: '3as-u4-acids-bases',
    roomNumber: '04',
    level: '3AS',
    side: 'left',
    zPos: -11.0,
    accentHex: '#db2777',
    accentNum: 0xdb2777,
    shortTitle: 'الأحماض والأسس ومعايرة الـ pH',
    choices: [
      {
        id: 'u4-ab',
        title: 'معايرة حمض ضعيف بأساس قوي (pH-متر)',
        subtitle: 'نقطة التكافؤ E ونصف التكافؤ E₁/₂ والكواشف الملونة',
        badge: 'كيمياء',
        unit4Mode: 'acid_by_base',
      },
      {
        id: 'u4-ba',
        title: 'معايرة أساس ضعيف بحمض قوي',
        subtitle: 'تطور منحنى الـ pH(V_a) وحساب pK_a',
        badge: 'كيمياء',
        unit4Mode: 'base_by_acid',
      },
    ],
  },
  {
    unitId: '3as-u5-nuclear',
    roomNumber: '05',
    level: '3AS',
    side: 'right',
    zPos: -17.4,
    accentHex: '#059669',
    accentNum: 0x059669,
    shortTitle: 'التحولات النووية والتناقص الإشعاعي',
    choices: [
      {
        id: 'u5-alpha',
        title: 'النشاط الإشعاعي α (أنوية ثقيلة)',
        subtitle: 'عدّاد جيجر + منحنى N(t) وزمن نصف العمر t₁/₂',
        badge: 'نووية',
        unit5Decay: 'alpha',
      },
      {
        id: 'u5-bm',
        title: 'التفكك الإشعاعي β⁻',
        subtitle: 'تحول نترون إلى بروتون + إلكترون وضديد نيوترينو',
        badge: 'نووية',
        unit5Decay: 'beta_minus',
      },
      {
        id: 'u5-bp',
        title: 'التفكك الإشعاعي β⁺',
        subtitle: 'انبعاث بوزيترون + دراسة النشاط A(t)',
        badge: 'نووية',
        unit5Decay: 'beta_plus',
      },
    ],
  },
  {
    unitId: '3as-u6-esterification',
    roomNumber: '06',
    level: '3AS',
    side: 'left',
    zPos: -17.4,
    accentHex: '#d97706',
    accentNum: 0xd97706,
    shortTitle: 'مراقبة تطور جملة كيميائية (الأسترة)',
    choices: [
      {
        id: 'u6-main',
        title: 'تفاعل الأسترة والإماهة ومردود التفاعل',
        subtitle: 'التسخين المرتد + تحسين المردود بالوفرة أو نزع الماء',
        badge: 'كيمياء عضوية',
      },
    ],
  },
  {
    unitId: '2as-u1-work-energy',
    roomNumber: '07',
    level: '2AS',
    side: 'right',
    zPos: -23.8,
    accentHex: '#0284c7',
    accentNum: 0x0284c7,
    shortTitle: 'العمل والطاقة الحركية والمرونية',
    choices: [
      {
        id: '2as-u1-main',
        title: 'تحولات الطاقة للنابض والجسم الصلب',
        subtitle: 'الحصيلة الطاقوية E_c + E_pe وتحليل أثر الاحتكاك',
        badge: '2AS',
      },
    ],
  },
  {
    unitId: '2as-u2-conductimetry',
    roomNumber: '08',
    level: '2AS',
    side: 'left',
    zPos: -23.8,
    accentHex: '#0d9488',
    accentNum: 0x0d9488,
    shortTitle: 'تعيين كمية المادة بالناقلية',
    choices: [
      {
        id: '2as-u2-main',
        title: 'المعايرة عن طريق قياس الناقلية G(V)',
        subtitle: 'استغلال تقاطع نصفي المستقيمين لتعيين حجم التكافؤ V_E',
        badge: '2AS',
      },
    ],
  },
  {
    unitId: '2as-u3-magnetic-field',
    roomNumber: '09',
    level: '2AS',
    side: 'right',
    zPos: -30.2,
    accentHex: '#4f46e5',
    accentNum: 0x4f46e5,
    shortTitle: 'الحقل المغناطيسي المتولد عن تيار',
    choices: [
      {
        id: '2as-u3-main',
        title: 'الوشيعة الطويلة وجهاز التسلا متر',
        subtitle: 'خطوط الحقل المغناطيسي وتناسب B مع شدة التيار I',
        badge: '2AS',
      },
    ],
  },
  {
    unitId: '1as-u1-curved-motion',
    roomNumber: '10',
    level: '1AS',
    side: 'left',
    zPos: -30.2,
    accentHex: '#ea580c',
    accentNum: 0xea580c,
    shortTitle: 'القوة والحركات المنحنية',
    choices: [
      {
        id: '1as-u1-main',
        title: 'التصوير المتعاقب وتحليل أشعة السرعة Δv',
        subtitle: 'تحديد مميزات شعاع تغير السرعة والقوة في الحركات المنحنية',
        badge: '1AS',
      },
    ],
  },
  {
    unitId: '1as-u2-refraction',
    roomNumber: '11',
    level: '1AS',
    side: 'right',
    zPos: -36.6,
    accentHex: '#0891b2',
    accentNum: 0x0891b2,
    shortTitle: 'انكسار الضوء وقانونا ديكارت',
    choices: [
      {
        id: '1as-u2-main',
        title: 'قرص ديكارت الضوئي والانعكاس الكلي',
        subtitle: 'قياس زاوية الانكسار i₂ وتحقيق القانون n₁ sin i₁ = n₂ sin i₂',
        badge: '1AS',
      },
    ],
  },
];

function createDoorPlaqueTexture(room: RoomDoorSpec, flipY = true): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 280;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 640, 280);

    ctx.fillStyle = room.accentHex;
    ctx.fillRect(0, 0, 640, 62);

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 634, 274);

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 30px "Cairo", "Tajawal", sans-serif';
    ctx.fillText(`مخبر ${room.roomNumber}  ·  ${room.level}`, 320, 32);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 34px "Cairo", "Tajawal", sans-serif';
    const words = room.shortTitle.split(' ');
    const lines: string[] = [];
    let cur = '';
    for (const w of words) {
      const cand = cur ? `${cur} ${w}` : w;
      if (cand.length > 22 && cur) {
        lines.push(cur);
        cur = w;
      } else {
        cur = cand;
      }
    }
    if (cur) lines.push(cur);
    if (lines.length === 1) {
      ctx.fillText(lines[0], 320, 146);
    } else {
      ctx.fillText(lines[0], 320, 122);
      ctx.fillText(lines.slice(1).join(' '), 320, 170);
    }

    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 22px "Cairo", "Tajawal", sans-serif';
    ctx.fillText(
      `انقر للدخول (${room.choices.length} ${room.choices.length === 1 ? 'تجربة' : 'تجارب'})`,
      320,
      238,
    );
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = flipY;
  return tex;
}

function createBladeSignTexture(room: RoomDoorSpec): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 260;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 0, 480, 260);
    ctx.fillStyle = room.accentHex;
    ctx.fillRect(0, 0, 480, 26);

    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 74px "Cairo", "Tajawal", sans-serif';
    ctx.fillText(room.roomNumber, 240, 118);

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 34px "Cairo", "Tajawal", sans-serif';
    ctx.fillText(room.level, 240, 206);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  return tex;
}

function createWingSignTexture(title: string, sub: string, hex: string, flipY = true): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 200;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 1024, 200);
    ctx.strokeStyle = hex;
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, 1012, 188);
    ctx.fillStyle = hex;
    ctx.fillRect(6, 6, 1012, 16);

    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 44px "Cairo", "Tajawal", sans-serif';
    ctx.fillText(title, 512, 82);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 26px "Cairo", "Tajawal", sans-serif';
    ctx.fillText(sub, 512, 144);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = flipY;
  return tex;
}

export function LabCorridor3D({
  activeUnitId,
  onEnterRoom,
  onCloseToLab,
}: LabCorridor3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [levelFilter, setLevelFilter] = useState<'ALL' | LevelCode>('ALL');
  const [nearbyRoom, setNearbyRoom] = useState<RoomDoorSpec | null>(null);
  const [hoveredRoomId, setHoveredRoomId] = useState<UnitId | null>(null);
  const [glbLoaded, setGlbLoaded] = useState(false);
  const [enterFadeOpacity, setEnterFadeOpacity] = useState(0);
  const [corridorDebug, setCorridorDebug] = useState('init');
  const [webglError, setWebglError] = useState<string | null>(null);
  const onEnterRoomRef = useRef(onEnterRoom);
  onEnterRoomRef.current = onEnterRoom;

  const visibleDoors = useMemo(
    () =>
      levelFilter === 'ALL'
        ? ROOM_DOORS
        : ROOM_DOORS.filter((d) => d.level === levelFilter),
    [levelFilter],
  );

  const walkGoalRef = useRef<{ z: number; yaw: number; room: RoomDoorSpec } | null>(null);
  const playerJumpRef = useRef<((room: RoomDoorSpec, immediate?: boolean) => void) | null>(
    null,
  );
  const openAndWalkRef = useRef<((room: RoomDoorSpec) => void) | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 1024;
    const height = container.clientHeight || 640;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('تعذر تهيئة المشهد ثلاثي الأبعاد للرواق في هذا المتصفح.');
      return;
    }

    const glCtx = renderer.getContext();
    const dbgRenderer =
      glCtx && typeof glCtx.getParameter === 'function'
        ? String(glCtx.getParameter(glCtx.RENDERER) ?? '').toLowerCase()
        : '';
    const isSoftGl =
      dbgRenderer.includes('swiftshader') ||
      dbgRenderer.includes('llvmpipe') ||
      dbgRenderer.includes('software');

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftGl ? 1.0 : 1.75));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.94;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xe6f0fa);
    scene.fog = new THREE.FogExp2(0xe6f0fa, 0.0024);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.78;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 80);
    const disposables: { dispose: () => void }[] = [envRT];
    const track = <T extends { dispose: () => void }>(d: T): T => {
      disposables.push(d);
      return d;
    };

    // Sunlit Architectural Corridor Lighting extending cleanly down -Z toward the Atrium
    scene.add(new THREE.HemisphereLight(0xf8fafc, 0x64748b, 1.05));
    const keyDir = new THREE.DirectionalLight(0xfffbeb, 1.05);
    keyDir.position.set(2.5, 8.5, 6);
    scene.add(keyDir);
    const fillDir = new THREE.DirectionalLight(0xe0f2fe, 0.65);
    fillDir.position.set(-2.5, 6.0, -32);
    scene.add(fillDir);

    for (let z = -2.0; z >= -40.0; z -= 6.4) {
      const stripLight = new THREE.PointLight(0xfffdf7, 0.72, 14, 1.2);
      stripLight.position.set(0, 3.55, z);
      scene.add(stripLight);
    }

    // Fallback Dark-Slate Shell (hidden automatically once Blender corridor_lab.glb loads)
    const fallbackShell = new THREE.Group();
    const floorCanvas = document.createElement('canvas');
    floorCanvas.width = 512;
    floorCanvas.height = 512;
    const fCtx = floorCanvas.getContext('2d');
    if (fCtx) {
      fCtx.fillStyle = '#182230';
      fCtx.fillRect(0, 0, 512, 512);
      fCtx.fillStyle = '#1f2b3c';
      fCtx.fillRect(0, 0, 254, 254);
      fCtx.fillRect(256, 256, 254, 254);
      fCtx.strokeStyle = '#2d3b4e';
      fCtx.lineWidth = 4;
      fCtx.strokeRect(0, 0, 256, 256);
      fCtx.strokeRect(256, 256, 256, 256);
    }
    const floorTex = track(new THREE.CanvasTexture(floorCanvas));
    floorTex.colorSpace = THREE.SRGBColorSpace;
    floorTex.wrapS = THREE.RepeatWrapping;
    floorTex.wrapT = THREE.RepeatWrapping;
    floorTex.repeat.set(4, 24);

    const floorMat = track(
      new THREE.MeshStandardMaterial({
        map: floorTex,
        roughness: 0.24,
        metalness: 0.05,
      }),
    );
    const floor = new THREE.Mesh(track(new THREE.PlaneGeometry(6.0, 48)), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, -20.0);
    fallbackShell.add(floor);

    const wallMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x263242,
        roughness: 0.72,
      }),
    );
    for (const wx of [-2.95, 2.95]) {
      const wall = new THREE.Mesh(track(new THREE.BoxGeometry(0.2, 3.8, 48)), wallMat);
      wall.position.set(wx, 1.9, -20.0);
      fallbackShell.add(wall);
    }
    fallbackShell.visible = false;
    scene.add(fallbackShell);

    const proceduralGroup = new THREE.Group();
    proceduralGroup.visible = false;
    scene.add(proceduralGroup);

    let corridorGlbRoot: THREE.Group | null = null;
    const doorBindings: {
      spec: RoomDoorSpec;
      doorwayGroup: THREE.Group;
      hingePivot: THREE.Group;
      glbHingePivot: THREE.Group | null;
      glbSwingSign: number;
      haloMat: THREE.MeshBasicMaterial;
      openAngle: number;
      worldDoorPos: THREE.Vector3;
    }[] = [];
    const interactiveMeshes: THREE.Object3D[] = [];

    const corridorLoader = createConfiguredGltfLoader();
    corridorLoader.load(
      labIntroUrl,
      (gltf) => {
        if (disposed) {
          disposeGlbScene(gltf.scene);
          return;
        }
        corridorGlbRoot = gltf.scene;
        const glbNodesByName = new Map<string, THREE.Object3D>();

        corridorGlbRoot.traverse((obj) => {
          if (obj.name) glbNodesByName.set(obj.name, obj);
          if (obj instanceof THREE.Mesh) {
            const mat = obj.material as THREE.Material;
            if (mat && (mat.name === 'Mat_Arch_Glass' || mat.name === 'Mat_Vitrine_Glassware')) {
              tuneGlbGlassAndLiquidMaterial(mat, isSoftGl, 'glass');
              obj.renderOrder = 8;
            } else if (mat && (mat.name === 'Mat_Reagent_Teal' || mat.name === 'Mat_Reagent_Amber')) {
              tuneGlbGlassAndLiquidMaterial(mat, isSoftGl, 'liquid');
            } else if (
              mat instanceof THREE.MeshStandardMaterial &&
              (mat.name === 'Mat_Atrium_Daylight' ||
                mat.name === 'Mat_LED_Troffer' ||
                mat.name === 'Mat_LabRoom_Glow' ||
                mat.name === 'Mat_Vitrine_LED')
            ) {
              mat.emissiveIntensity = Math.max(mat.emissiveIntensity || 0.9, 1.15);
            }
          }
        });

        // Paint Arabic overhead Wing Header on Sign_Wing_Header
        const wingHeaderMesh = glbNodesByName.get('Sign_Wing_Header');
        if (wingHeaderMesh instanceof THREE.Mesh) {
          const wingTex = track(
            createWingSignTexture(
              'جناح المخابر الافتراضية ثلاثية الأبعاد (3AS · 2AS · 1AS)',
              'مخابر الكيمياء، الميكانيك، الكهرباء والظواهر النووية والبصريات',
              '#0ea5e9',
              false,
            ),
          );
          wingHeaderMesh.material = track(
            new THREE.MeshBasicMaterial({ map: wingTex, side: THREE.DoubleSide }),
          );
        }

        scene.add(corridorGlbRoot);
        fallbackShell.visible = false;
        proceduralGroup.visible = false;
        scene.remove(fallbackShell);
        scene.remove(proceduralGroup);

        // Bind all 11 real architectural GLB doors, hinged leaves, plaques, and blade signs
        for (const b of doorBindings) {
          const num = b.spec.roomNumber;
          const prefix = `Door_${num}_`;
          const tagData = { corridorUnitId: b.spec.unitId };

          // 1. Group hinged leaf parts around the exact jamb hinge edge (z = room.zPos + 0.58)
          const hingeX = b.spec.side === 'right' ? 2.94 : -2.94;
          const hingeZ = b.spec.zPos + 0.58;
          const glbHinge = new THREE.Group();
          glbHinge.position.set(hingeX, 0, hingeZ);
          corridorGlbRoot.add(glbHinge);

          const leafSuffixes = [
            'LeafBot',
            'LeafL',
            'LeafR',
            'LeafTop',
            'WinGlass',
            'PullBar',
            'Kickplate',
          ];
          for (const suf of leafSuffixes) {
            const part = glbNodesByName.get(`${prefix}${suf}`);
            if (part) {
              corridorGlbRoot.updateMatrixWorld(true);
              glbHinge.attach(part);
              part.userData = tagData;
              if (part instanceof THREE.Mesh) interactiveMeshes.push(part);
            }
          }
          b.glbHingePivot = glbHinge;
          // Push door inward into the lab room (+X for right wall, -X for left wall)
          b.glbSwingSign = b.spec.side === 'right' ? -1 : 1;

          // 2. Apply crisp Arabic plaque texture to Door_XX door plaque & overhead Blade sign
          const doorSign = glbNodesByName.get(`Sign_Door_${num}`);
          if (doorSign instanceof THREE.Mesh) {
            const pTex = track(createDoorPlaqueTexture(b.spec, false));
            doorSign.material = track(
              new THREE.MeshBasicMaterial({ map: pTex, side: THREE.DoubleSide }),
            );
            doorSign.userData = tagData;
            interactiveMeshes.push(doorSign);
          }

          const bladeTex = track(createBladeSignTexture(b.spec));
          const bladeMat = track(
            new THREE.MeshBasicMaterial({ map: bladeTex, side: THREE.DoubleSide }),
          );
          for (const bsuf of [`Sign_Blade_${num}_Y`, `Sign_Blade_${num}_Y.001`]) {
            const bladeMesh = glbNodesByName.get(bsuf);
            if (bladeMesh instanceof THREE.Mesh) {
              bladeMesh.material = bladeMat;
              bladeMesh.userData = tagData;
              interactiveMeshes.push(bladeMesh);
            }
          }

          for (const extraSuf of ['PlaqueFrame', 'Mat', 'HeaderBar', 'Threshold']) {
            const extra = glbNodesByName.get(`${prefix}${extraSuf}`);
            if (extra) {
              extra.userData = tagData;
              if (extra instanceof THREE.Mesh) interactiveMeshes.push(extra);
            }
          }
        }
        setGlbLoaded(true);
        setCorridorDebug(`loaded:${glbNodesByName.size}:children=${scene.children.length}`);
      },
      undefined,
      (err) => {
        console.error('Failed loading labintro.glb:', err);
        fallbackShell.visible = true;
        proceduralGroup.visible = true;
        setCorridorDebug(`err:${String(err)}`);
      },
    );

    // Overhead Wing Directory Banners (fallback when GLB is pending)
    const bannerSpecs = [
      { z: -2.4, title: 'جناح البكالوريا — السنة الثالثة ثانوي (3AS)', sub: 'مخابر 01 إلى 06 : الكيمياء، الميكانيك، الكهرباء والنووية', hex: '#0284c7' },
      { z: -21.0, title: 'جناح السنة الثانية ثانوي (2AS)', sub: 'مخابر 07 إلى 09 : الطاقة، الناقلية والحقل المغناطيسي', hex: '#0d9488' },
      { z: -33.0, title: 'جناح السنة الأولى ثانوي (1AS)', sub: 'مخابر 10 و 11 : الحركات المنحنية وانكسار الضوء', hex: '#ea580c' },
    ];
    for (const bs of bannerSpecs) {
      const tex = track(createWingSignTexture(bs.title, bs.sub, bs.hex));
      const bMat = track(new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
      const bMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(3.2, 0.78)), bMat);
      bMesh.position.set(0, 2.95, bs.z);
      proceduralGroup.add(bMesh);
    }

    // Build procedural fallback doorways (hidden cleanly as soon as labintro.glb loads)
    const frameMat = track(
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.45, roughness: 0.28 }),
    );
    const handleMat = track(
      new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.85, roughness: 0.2 }),
    );
    const glassWindowMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.36,
        roughness: 0.06,
        metalness: 0.05,
        clearcoat: 1.0,
      }),
    );
    const interiorGlowMat = track(
      new THREE.MeshBasicMaterial({ color: 0xe0f2fe }),
    );

    for (const room of ROOM_DOORS) {
      const isLeft = room.side === 'left';
      const wallX = isLeft ? -2.81 : 2.81;
      const inwardSign = isLeft ? 1 : -1;

      const doorwayGroup = new THREE.Group();
      doorwayGroup.position.set(wallX, 0, room.zPos);
      doorwayGroup.rotation.y = isLeft ? Math.PI / 2 : -Math.PI / 2;
      proceduralGroup.add(doorwayGroup);

      // Bright sunlit laboratory interior vignette behind doorway
      const niche = new THREE.Mesh(track(new THREE.BoxGeometry(1.18, 2.34, 0.26)), interiorGlowMat);
      niche.position.set(0, 1.18, -0.14);
      doorwayGroup.add(niche);

      // Temporary procedural frame (hidden once Blender DoorProto loads)
      const frameTop = new THREE.Mesh(track(new THREE.BoxGeometry(1.36, 0.1, 0.16)), frameMat);
      frameTop.position.set(0, 2.4, 0.02);
      const frameL = new THREE.Mesh(track(new THREE.BoxGeometry(0.1, 2.4, 0.16)), frameMat);
      frameL.position.set(-0.63, 1.2, 0.02);
      const frameR = new THREE.Mesh(track(new THREE.BoxGeometry(0.1, 2.4, 0.16)), frameMat);
      frameR.position.set(0.63, 1.2, 0.02);
      doorwayGroup.add(frameTop, frameL, frameR);

      // Glowing floor welcome mat & indicator strip
      const haloMat = track(
        new THREE.MeshBasicMaterial({
          color: room.accentNum,
          transparent: true,
          opacity: room.unitId === activeUnitId ? 0.65 : 0.22,
          side: THREE.DoubleSide,
        }),
      );
      const matPlane = new THREE.Mesh(track(new THREE.PlaneGeometry(1.24, 0.56)), haloMat);
      matPlane.rotation.x = -Math.PI / 2;
      matPlane.position.set(0, 0.014, 0.36);
      doorwayGroup.add(matPlane);

      // Hinged Door Leaf Pivot
      const hingePivot = new THREE.Group();
      hingePivot.position.set(-0.56, 0, 0.03);
      doorwayGroup.add(hingePivot);

      const leafMat = track(
        new THREE.MeshStandardMaterial({
          color: room.unitId === activeUnitId ? 0x38bdf8 : 0x8f5d38,
          roughness: 0.45,
          metalness: 0.05,
        }),
      );
      const doorLeaf = new THREE.Mesh(track(new THREE.BoxGeometry(1.12, 2.32, 0.06)), leafMat);
      doorLeaf.position.set(0.56, 1.16, 0);

      const accentBarMat = track(new THREE.MeshStandardMaterial({ color: room.accentNum, roughness: 0.35 }));
      const accentBar = new THREE.Mesh(track(new THREE.BoxGeometry(1.1, 0.12, 0.072)), accentBarMat);
      accentBar.position.set(0.56, 2.22, 0);

      const winGlass = new THREE.Mesh(track(new THREE.PlaneGeometry(0.58, 0.72)), glassWindowMat);
      winGlass.position.set(0.56, 1.66, 0.034);

      const handle = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.26, 0.09)), handleMat);
      handle.position.set(0.98, 1.06, 0.04);

      hingePivot.add(doorLeaf, accentBar, winGlass, handle);

      // Arabic Room Plaque mounted above the door transom
      const plaqueTex = track(createDoorPlaqueTexture(room));
      const plaqueMat = track(new THREE.MeshBasicMaterial({ map: plaqueTex }));
      const plaque = new THREE.Mesh(track(new THREE.PlaneGeometry(1.26, 0.63)), plaqueMat);
      plaque.position.set(0, 2.86, 0.04);
      doorwayGroup.add(plaque);

      const tagData = { corridorUnitId: room.unitId };
      [doorLeaf, winGlass, plaque, matPlane, accentBar, handle].forEach((m) => {
        m.userData = tagData;
        interactiveMeshes.push(m);
      });

      doorBindings.push({
        spec: room,
        doorwayGroup,
        hingePivot,
        glbHingePivot: null,
        glbSwingSign: room.side === 'right' ? -1 : 1,
        haloMat,
        openAngle: 0,
        worldDoorPos: new THREE.Vector3(wallX + inwardSign * 1.1, 1.6, room.zPos),
      });
    }

    // Player first-person walk & look state (labintro.glb stretches along -Z)
    const startRoom = ROOM_DOORS.find((d) => d.unitId === activeUnitId) ?? ROOM_DOORS[0];
    const playerPos = new THREE.Vector3(
      0,
      1.62,
      Math.min(1.6, startRoom.zPos + 5.6),
    );
    let yaw = Math.PI; // Math.PI looks down -Z architectural hall toward atrium
    let pitch = -0.02;
    let walkBob = 0;
    const keysDown = new Set<string>();
    let pointerLooking = false;
    let dragDist = 0;
    let lastPtrX = 0;
    let lastPtrY = 0;
    let hoveredDoorId: UnitId | null = null;
    let lastNearDoorId: UnitId | null = null;

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    playerJumpRef.current = (room: RoomDoorSpec, immediate?: boolean) => {
      // Looking from corridor center toward left (-X) requires yaw = -PI/2; right (+X) requires yaw = +PI/2
      const targetYaw = room.side === 'left' ? -Math.PI * 0.52 : Math.PI * 0.52;
      if (immediate) {
        walkGoalRef.current = null;
        playerPos.x = room.side === 'left' ? -0.45 : 0.45;
        playerPos.z = room.zPos + 1.1;
        yaw = targetYaw;
        pitch = -0.03;
      } else {
        walkGoalRef.current = { z: room.zPos + 0.85, yaw: targetYaw, room };
      }
    };

    const pickDoorFromPointer = (ev: PointerEvent): RoomDoorSpec | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(interactiveMeshes, false);
      if (hits.length > 0) {
        const uid = hits[0].object.userData?.corridorUnitId as UnitId | undefined;
        if (uid) return ROOM_DOORS.find((d) => d.unitId === uid) ?? null;
      }
      return null;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) {
        keysDown.add(e.code);
        walkGoalRef.current = null;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysDown.delete(e.code);
    };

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
        pitch = Math.max(-0.42, Math.min(0.42, pitch - dy * 0.0032));
        walkGoalRef.current = null;
        return;
      }
      if (e.target !== renderer.domElement) return;
      const hitDoor = pickDoorFromPointer(e);
      const nextId = hitDoor ? hitDoor.unitId : null;
      if (nextId !== hoveredDoorId) {
        hoveredDoorId = nextId;
        setHoveredRoomId(nextId);
        renderer.domElement.style.cursor = nextId ? 'pointer' : 'grab';
      }
    };

    let enteredRoomFired = false;
    const stepThroughRef: {
      current: { room: RoomDoorSpec; phase: 'opening' | 'entering'; waitSec: number } | null;
    } = { current: null };

    const triggerEnterRoom = (room: RoomDoorSpec) => {
      if (enteredRoomFired) return;
      enteredRoomFired = true;
      onEnterRoomRef.current(room);
    };

    const startDoorWalkIn = (room: RoomDoorSpec) => {
      const standX = room.side === 'left' ? -1.15 : 1.15;
      const dist = Math.hypot(playerPos.x - standX, playerPos.z - room.zPos);
      const targetYaw = room.side === 'left' ? -Math.PI * 0.5 : Math.PI * 0.5;
      if (dist < 1.9) {
        walkGoalRef.current = null;
        stepThroughRef.current = { room, phase: 'opening', waitSec: 0 };
      } else {
        stepThroughRef.current = null;
        walkGoalRef.current = { z: room.zPos, yaw: targetYaw, room };
      }
    };

    openAndWalkRef.current = startDoorWalkIn;

    const onPointerUp = (e: PointerEvent) => {
      const wasClick = dragDist < 6;
      pointerLooking = false;
      if (!wasClick) return;
      const hitDoor = pickDoorFromPointer(e);
      if (hitDoor) {
        startDoorWalkIn(hitDoor);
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

    let disposed = false;
    let rafId = 0;
    let prevMs = performance.now();

    const animate = (nowMs: number) => {
      if (disposed) return;
      const dt = Math.min(0.06, Math.max(0.005, (nowMs - prevMs) / 1000));
      prevMs = nowMs;

      // Movement via WASD / Arrows or click auto-walk
      let moveFwd = 0;
      let moveStrafe = 0;
      if (keysDown.has('KeyW') || keysDown.has('ArrowUp')) moveFwd += 1;
      if (keysDown.has('KeyS') || keysDown.has('ArrowDown')) moveFwd -= 1;
      if (keysDown.has('KeyA') || keysDown.has('ArrowLeft')) moveStrafe -= 1;
      if (keysDown.has('KeyD') || keysDown.has('ArrowRight')) moveStrafe += 1;

      const sinY = Math.sin(yaw);
      const cosY = Math.cos(yaw);
      let isWalking = false;

      if (stepThroughRef.current) {
        const st = stepThroughRef.current;
        const rm = st.room;
        const targetYaw = rm.side === 'left' ? -Math.PI * 0.5 : Math.PI * 0.5;
        let dYaw = targetYaw - yaw;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;
        yaw += dYaw * Math.min(1, 8.5 * dt);
        pitch += (-0.02 - pitch) * Math.min(1, 6.0 * dt);

        if (st.phase === 'opening') {
          // Move right up to 1.25m in front of the door & align straight toward its oak leaf while it swings open
          const standX = rm.side === 'left' ? -1.38 : 1.38;
          const dx = standX - playerPos.x;
          const dz = rm.zPos - playerPos.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.08) {
            const step = Math.min(dist, 4.2 * dt);
            playerPos.x += (dx / dist) * step;
            playerPos.z += (dz / dist) * step;
            isWalking = true;
          }
          st.waitSec += dt;
          const doorBinding = doorBindings.find((b) => b.spec.unitId === rm.unitId);
          const doorAngle = doorBinding?.openAngle ?? 1.2;
          if ((doorAngle >= 1.12 && dist < 0.25 && Math.abs(dYaw) < 0.16) || st.waitSec > 1.25) {
            st.phase = 'entering';
          }
        } else {
          // Walk cleanly through the open doorway across threshold (|x| = 2.94 -> |x| = 3.75) inside the room!
          const tx = rm.side === 'left' ? -3.75 : 3.75;
          const dx = tx - playerPos.x;
          const dz = rm.zPos - playerPos.z;
          const dist = Math.hypot(dx, dz);
          const step = Math.min(dist, 3.6 * dt);
          if (dist > 0.05) {
            playerPos.x += (dx / dist) * step;
            playerPos.z += (dz / dist) * step;
            isWalking = true;
          }
          const insideX = Math.abs(playerPos.x);
          if (insideX > 2.85) {
            const fade = Math.min(1, (insideX - 2.85) / 0.72);
            setEnterFadeOpacity(fade);
          }
          if (insideX >= 3.55 || dist < 0.22) {
            triggerEnterRoom(rm);
          }
        }
      } else if (moveFwd !== 0 || moveStrafe !== 0) {
        const len = Math.hypot(moveFwd, moveStrafe);
        const speedMps = 4.2;
        const dx = ((sinY * moveFwd + -cosY * moveStrafe) / len) * speedMps * dt;
        const dz = ((cosY * moveFwd + sinY * moveStrafe) / len) * speedMps * dt;
        playerPos.x = Math.max(-1.85, Math.min(1.85, playerPos.x + dx));
        playerPos.z = Math.max(-41.5, Math.min(2.4, playerPos.z + dz));
        isWalking = true;
      } else if (walkGoalRef.current) {
        const goal = walkGoalRef.current;
        const targetX = goal.room.side === 'left' ? -1.15 : 1.15;
        const dz = goal.z - playerPos.z;
        const dx = targetX - playerPos.x;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.18) {
          const speedMps = Math.max(7.0, Math.min(20.0, dist * 1.5));
          const step = Math.min(dist, speedMps * dt);
          playerPos.x += (dx / dist) * step;
          playerPos.z += (dz / dist) * step;
          isWalking = true;
        }
        // Smooth turn toward doorway
        let dYaw = goal.yaw - yaw;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;
        yaw += dYaw * Math.min(1, 6.5 * dt);
        pitch += (-0.03 - pitch) * Math.min(1, 5 * dt);

        if (dist <= 0.24 && Math.abs(dYaw) < 0.14) {
          stepThroughRef.current = { room: goal.room, phase: 'opening', waitSec: 0 };
          walkGoalRef.current = null;
          labAudio.playDoorOpenSound();
        }
      }

      if (isWalking) {
        walkBob += dt * 9.5;
      } else {
        walkBob = 0;
      }

      camera.position.set(
        playerPos.x,
        1.62 + (isWalking ? Math.sin(walkBob) * 0.024 : 0),
        playerPos.z,
      );
      camera.lookAt(
        playerPos.x + Math.sin(yaw) * Math.cos(pitch) * 4,
        1.62 + Math.sin(pitch) * 4,
        playerPos.z + Math.cos(yaw) * Math.cos(pitch) * 4,
      );

      // Update swinging door animations & proximity sensor
      let closestDoor: RoomDoorSpec | null = null;
      let closestDist = Infinity;
      for (const b of doorBindings) {
        const d = Math.hypot(playerPos.x - b.worldDoorPos.x, playerPos.z - b.spec.zPos);
        if (d < closestDist) {
          closestDist = d;
          closestDoor = b.spec;
        }
        const isOpeningThis =
          stepThroughRef.current?.room.unitId === b.spec.unitId ||
          walkGoalRef.current?.room.unitId === b.spec.unitId;
        const shouldOpen =
          d < 2.2 ||
          hoveredDoorId === b.spec.unitId ||
          isOpeningThis;
        const targetAng = isOpeningThis ? 1.44 : shouldOpen ? 1.25 : 0;
        const swingSpd = isOpeningThis ? 8.0 : 6.0;
        b.openAngle += (targetAng - b.openAngle) * Math.min(1, swingSpd * dt);
        b.hingePivot.rotation.y = b.openAngle;
        if (b.glbHingePivot) {
          b.glbHingePivot.rotation.y = b.openAngle * b.glbSwingSign;
        }
        b.haloMat.opacity =
          hoveredDoorId === b.spec.unitId || d < 2.8 || isOpeningThis
            ? 0.85
            : b.spec.unitId === activeUnitId
              ? 0.58
              : 0.25;
      }

      const nextNear = closestDist < 3.1 ? closestDoor : null;
      if ((nextNear?.unitId ?? null) !== lastNearDoorId) {
        lastNearDoorId = nextNear?.unitId ?? null;
        setNearbyRoom(nextNear);
      }

      try {
        renderer.render(scene, camera);
      } catch (err) {
        console.error('Corridor render failed:', err);
        setCorridorDebug(`renderErr:${String(err)}`);
        return;
      }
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
      if (corridorGlbRoot) disposeGlbScene(corridorGlbRoot);
      for (const d of disposables) d.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [activeUnitId]);

  const hoveredDoor = useMemo(
    () => (hoveredRoomId ? ROOM_DOORS.find((d) => d.unitId === hoveredRoomId) ?? null : null),
    [hoveredRoomId],
  );
  const [unitProgressMap, setUnitProgressMap] = useState(() => loadAllUnitProgress());
  useEffect(() => {
    setUnitProgressMap(loadAllUnitProgress());
    return subscribeUnitProgress(setUnitProgressMap);
  }, []);
  const completedCount = useMemo(
    () => ROOM_DOORS.filter((d) => unitProgressMap[d.unitId]?.completed).length,
    [unitProgressMap],
  );

  return (
    <div
      className="relative w-full h-screen flex flex-col bg-[#f1f5f9] text-slate-900 select-none overflow-hidden"
      dir="rtl"
      data-testid="lab-corridor-3d"
      data-glb-loaded={glbLoaded ? 'true' : 'false'}
      data-corridor-debug={corridorDebug}
    >
      {/* Top Floating Bright Corridor Navigation Bar */}
      <header className="h-14 shrink-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200 px-4 flex items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-sky-50 border border-sky-200 flex items-center justify-center shrink-0">
            <Compass className="w-4 h-4 text-sky-600" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-extrabold text-slate-900 truncate">
              جناح المخابر الافتراضية ثلاثي الأبعاد
            </h1>
            <p className="text-[11px] text-slate-500 truncate">
              تجول بحرية بالأسهم أو WASD واسحب الفأرة للالتفات — انقر على أي باب لدخول المخبر واختيار التجربة
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden md:flex items-center gap-1 rounded-lg bg-slate-100 border border-slate-200 p-1">
            {(['ALL', '3AS', '2AS', '1AS'] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => {
                  setLevelFilter(lvl);
                  const first =
                    lvl === 'ALL'
                      ? ROOM_DOORS[0]
                      : ROOM_DOORS.find((d) => d.level === lvl);
                  if (first) playerJumpRef.current?.(first, true);
                }}
                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-colors ${
                  levelFilter === lvl
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                {lvl === 'ALL' ? 'جميع المخابر (11)' : lvl}
              </button>
            ))}
          </div>

          <div
            data-testid="corridor-progress-pill"
            className="hidden sm:inline-flex items-center gap-1.5 h-9 px-2.5 text-xs font-bold rounded-lg bg-amber-50 text-amber-900 border border-amber-300 whitespace-nowrap"
          >
            <Trophy className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>التحديات: {completedCount}/11</span>
          </div>

          <button
            type="button"
            data-testid="corridor-enter-current-btn"
            onClick={onCloseToLab}
            className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-bold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition-colors whitespace-nowrap"
          >
            <FlaskConical className="w-3.5 h-3.5 shrink-0" />
            <span>دخول المختبر المباشر</span>
          </button>
        </div>
      </header>

      {/* Main 3D Walkable Hallway Viewport */}
      <div className="relative flex-1 min-h-0">
        <div ref={mountRef} className="w-full h-full" />

        {!glbLoaded && !webglError && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-[#e6f0fa]/95 backdrop-blur-xs">
            <div className="flex items-center gap-3 rounded-2xl bg-white/95 border border-sky-200 px-5 py-3 shadow-lg">
              <div className="w-5 h-5 rounded-full border-2 border-sky-600 border-t-transparent animate-spin" />
              <span className="text-sm font-bold text-slate-800">
                جاري تجهيز رواق المخابر ثلاثي الأبعاد...
              </span>
            </div>
          </div>
        )}

        {enterFadeOpacity > 0.01 && (
          <div
            className="pointer-events-none absolute inset-0 z-30 bg-[#f8fafc]"
            style={{ opacity: enterFadeOpacity }}
          />
        )}

        {webglError && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-100 p-6 text-center">
            <p className="text-sm text-amber-700 font-semibold">{webglError}</p>
          </div>
        )}

        {/* Controls Guide HUD */}
        <div className="pointer-events-none absolute top-3 right-3 z-10 hidden sm:flex flex-col gap-1.5 rounded-xl bg-white/90 backdrop-blur border border-slate-200 px-3 py-2 text-[11px] text-slate-700 shadow-md">
          <div className="flex items-center gap-1.5 font-bold text-sky-700">
            <Footprints className="w-3.5 h-3.5" />
            <span>التجول في الرواق</span>
          </div>
          <span>• الأسهم أو WASD: المشي والتقدم</span>
          <span>• السحب بالفأرة: النظر يميناً ويساراً</span>
          <span>• النقر على باب: المشي وفتح المخبر</span>
        </div>

        {/* Hovered or Nearby Door Prompt Pill */}
        {(hoveredDoor || nearbyRoom) && (
          <div className="absolute bottom-24 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 rounded-2xl bg-white/95 backdrop-blur border border-sky-300 px-4 py-2.5 shadow-xl">
            <DoorOpen className="w-5 h-5 text-sky-600 shrink-0" />
            <div className="flex flex-col">
              <span className="text-xs font-extrabold text-slate-900">
                مخبر {(hoveredDoor ?? nearbyRoom)!.roomNumber} ·{' '}
                {(hoveredDoor ?? nearbyRoom)!.level} — {(hoveredDoor ?? nearbyRoom)!.shortTitle}
              </span>
              <span className="text-[11px] text-slate-500">
                يحوي {(hoveredDoor ?? nearbyRoom)!.choices.length} طاولات تجارب بالداخل
              </span>
            </div>
            <button
              type="button"
              data-testid="corridor-open-nearby-btn"
              onClick={() => {
                labAudio.playDoorOpenSound();
                openAndWalkRef.current?.((hoveredDoor ?? nearbyRoom)!);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold whitespace-nowrap"
            >
              <span>فتح الباب والدخول</span>
              <ArrowUp className="w-3.5 h-3.5 rotate-45" />
            </button>
          </div>
        )}

        {/* Bottom Corridor Quick Directory Strip */}
        <div className="absolute bottom-3 left-3 right-3 z-20 flex items-center gap-1.5 overflow-x-auto pb-1">
          {visibleDoors.map((door) => {
            const isActive = door.unitId === activeUnitId;
            const prog = unitProgressMap[door.unitId];
            return (
              <button
                key={door.unitId}
                type="button"
                data-testid={`corridor-door-pill-${door.unitId}`}
                onClick={() => {
                  labAudio.playDoorOpenSound();
                  openAndWalkRef.current?.(door);
                }}
                className={`shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-right transition-all shadow-sm ${
                  isActive
                    ? 'bg-sky-600 border-sky-400 text-white shadow-md'
                    : 'bg-white/95 hover:bg-sky-50 border-slate-200 text-slate-800'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: door.accentHex }}
                />
                <span className="text-[11px] font-bold whitespace-nowrap">
                  مخبر {door.roomNumber} · {door.level}
                </span>
                <span className="text-[10.5px] opacity-85 max-w-[130px] truncate">
                  {door.shortTitle}
                </span>
                {prog?.completed && (
                  <span
                    className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[9.5px] font-bold rounded-full ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    }`}
                  >
                    <CheckCircle2 className="w-2.5 h-2.5" />
                    <span>{prog.bestScorePct}%</span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

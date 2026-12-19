import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { LAB_GLASS_CONFIG, createDarkFieldGlassEnvironment } from '../utils/labGlassMaterials';
import {
  Camera,
  ChevronDown,
  Search,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  LayoutGrid,
  Focus,
  FlaskConical,
} from 'lucide-react';
import { UnitId } from '../data/curriculum';
import { createLabMaterialLibrary } from '../lab3d/materials';
import {
  ApparatusDragSession,
  ApparatusHandle,
  SceneDragAction,
  createApparatusForUnit,
} from '../lab3d/apparatusFactory';
import {
  HoveredSampleInfo,
  getLabelsForUnit,
} from '../lab3d/labelsCatalog';
import { createClassroomBackdrop } from '../lab3d/classroomBackdrop';
import { getChalkboardKey } from '../lab3d/chalkboardRenderer';
import { getStudioElectronicsCameraPresets } from '../lab3d/unit3StudioGlbApparatus';
import { ElectricalExpId } from '../physics/useElectricalSolver';
import {
  GlbLoadStatus,
  getGlbLoadStatus,
  subscribeGlbLoading,
} from '../lab3d/glbLoader';
import { ZprofLoadingOverlay } from './ZprofLoadingOverlay';

interface LabViewport3DProps {
  unitId: UnitId;
  visualState: Record<string, number>;
  isPlaying: boolean;
  loupeEnabled: boolean;
  loupeFocusLabel: string;
  loupeColorName?: string;
  loupeColorHex?: string;
  loupeVolumeMl?: number;
  onToggleLoupe: () => void;
  onSelectSampleCup?: (sampleIndex: number) => void;
  onSceneDragAction?: (action: SceneDragAction, sampleIndex?: number) => void;
  showLabels?: boolean;
  topRightExtra?: React.ReactNode;
  cameraResetKey?: string;
}

const isSoftwareGlDetected = (() => {
  if (typeof document === 'undefined') return false;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
})();

export function LabViewport3D({
  unitId,
  visualState,
  isPlaying,
  loupeEnabled,
  loupeFocusLabel,
  loupeColorName,
  loupeColorHex,
  loupeVolumeMl,
  onToggleLoupe,
  onSelectSampleCup,
  onSceneDragAction,
  showLabels = true,
  topRightExtra,
  cameraResetKey,
}: LabViewport3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const labelNodeRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const labelsOverlayRef = useRef<HTMLDivElement | null>(null);

  const [loupeZoom, setLoupeZoom] = useState<number>(2.5);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [glbLoadStatus, setGlbLoadStatus] = useState<GlbLoadStatus>(() =>
    getGlbLoadStatus(),
  );
  const [hoveredLabelId, setHoveredLabelId] = useState<string | null>(null);
  const [hoveredSceneLabelId, setHoveredSceneLabelId] = useState<string | null>(null);
  const [cameraMenuOpen, setCameraMenuOpen] = useState<boolean>(false);
  const cameraMenuRef = useRef<HTMLDivElement | null>(null);
  const [hoveredSample, setHoveredSample] = useState<HoveredSampleInfo | null>(
    null,
  );
  const [dragHud, setDragHud] = useState<{
    hint: string;
    overTarget: boolean;
    isWarning?: boolean;
  } | null>(null);
  const dragWarningTimerRef = useRef<number | null>(null);

  const showDragWarning = useCallback((hint: string) => {
    if (dragWarningTimerRef.current !== null) {
      window.clearTimeout(dragWarningTimerRef.current);
    }
    setDragHud({ hint, overTarget: false, isWarning: true });
    dragWarningTimerRef.current = window.setTimeout(() => {
      setDragHud((prev) => (prev?.isWarning ? null : prev));
      dragWarningTimerRef.current = null;
    }, 2400);
  }, []);

  // Store reactive values in refs so WebGLRenderer mounts strictly once
  const visualStateRef = useRef(visualState);
  visualStateRef.current = visualState;
  const unitIdRef = useRef(unitId);
  unitIdRef.current = unitId;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const loupeEnabledRef = useRef(loupeEnabled);
  loupeEnabledRef.current = loupeEnabled;
  const loupeZoomRef = useRef(loupeZoom);
  loupeZoomRef.current = loupeZoom;
  const showLabelsRef = useRef(showLabels);
  showLabelsRef.current = showLabels;
  const onSelectSampleCupRef = useRef(onSelectSampleCup);
  onSelectSampleCupRef.current = onSelectSampleCup;
  const onSceneDragActionRef = useRef(onSceneDragAction);
  onSceneDragActionRef.current = onSceneDragAction;

  // Compute all 3D labels for raycast hover matching + display only hovered label unless showLabels is ON
  const allLabels = useMemo(
    () => getLabelsForUnit(unitId, visualState, hoveredSample),
    [unitId, visualState, hoveredSample],
  );
  const allLabelsRef = useRef(allLabels);
  allLabelsRef.current = allLabels;

  const visibleLabels = useMemo(() => {
    if (showLabels) return allLabels;
    if (hoveredSceneLabelId) {
      return allLabels.filter((lbl) => lbl.id === hoveredSceneLabelId);
    }
    return [];
  }, [showLabels, allLabels, hoveredSceneLabelId]);

  const floatingLabelsRef = useRef(visibleLabels);
  floatingLabelsRef.current = visibleLabels;

  const [activeCamPreset, setActiveCamPreset] = useState<'default' | 'top' | 'instrument' | 'focus' | null>('default');

  useEffect(() => {
    if (!cameraMenuOpen) return;
    const onDocDown = (ev: MouseEvent) => {
      if (cameraMenuRef.current && !cameraMenuRef.current.contains(ev.target as Node)) {
        setCameraMenuOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setCameraMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [cameraMenuOpen]);

  const cameraPresets = useMemo(() => {
    const subIdx = Math.round(visualState.subSimIndex ?? 0);
    const u1Method = Math.round(visualState.unit1Method ?? 0);

    if (unitId === '3as-u1-kinetics') {
      if (u1Method === 0) {
        return {
          top: { label: 'منظر علوي', pos: [0.0, 0.72, 0.24] as [number, number, number], target: [0.0, 0.12, 0.0] as [number, number, number] },
          instrument: { label: 'تقريب على السحاحة', pos: [0.15, 0.34, 0.34] as [number, number, number], target: [0.135, 0.28, 0.005] as [number, number, number] },
          focus: { label: 'تقريب على العينات', pos: [-0.14, 0.2, 0.42] as [number, number, number], target: [-0.16, 0.06, 0.0] as [number, number, number] },
        };
      }
      if (u1Method === 1) {
        return {
          top: { label: 'منظر علوي', pos: [0.04, 0.56, 0.2] as [number, number, number], target: [0.04, 0.08, 0.0] as [number, number, number] },
          instrument: { label: 'تقريب على الجهاز', pos: [-0.18, 0.19, 0.32] as [number, number, number], target: [-0.18, 0.09, 0.02] as [number, number, number] },
          focus: { label: 'تقريب على البيشر', pos: [0.08, 0.18, 0.3] as [number, number, number], target: [0.115, 0.1, 0.005] as [number, number, number] },
        };
      }
      if (u1Method === 2) {
        return {
          top: { label: 'منظر علوي', pos: [0.04, 0.56, 0.2] as [number, number, number], target: [0.04, 0.08, 0.0] as [number, number, number] },
          instrument: { label: 'تقريب على مقياس الضغط', pos: [-0.195, 0.19, 0.32] as [number, number, number], target: [-0.195, 0.09, 0.02] as [number, number, number] },
          focus: { label: 'تقريب على الدورق', pos: [0.08, 0.18, 0.32] as [number, number, number], target: [0.115, 0.1, 0.005] as [number, number, number] },
        };
      }
      return {
        top: { label: 'منظر علوي', pos: [0.02, 0.64, 0.22] as [number, number, number], target: [0.02, 0.12, 0.0] as [number, number, number] },
        instrument: { label: 'تقريب على المخبار', pos: [0.16, 0.26, 0.38] as [number, number, number], target: [0.16, 0.22, 0.0] as [number, number, number] },
        focus: { label: 'تقريب على الدورق', pos: [-0.24, 0.19, 0.36] as [number, number, number], target: [-0.245, 0.08, 0.01] as [number, number, number] },
      };
    }

    if (unitId === '3as-u2-mechanics') {
      if (subIdx === 0) {
        const yBall = 3.35 - Math.max(0, Math.min(1, visualState.fallProgress ?? 0)) * 2.95;
        return {
          top: { label: 'منظر علوي', pos: [0.15, 6.4, 1.45] as [number, number, number], target: [0.1, 1.2, 0.0] as [number, number, number] },
          instrument: { label: 'تقريب على اللاقط', pos: [0.95, 3.65, 2.35] as [number, number, number], target: [0.05, 3.55, 0.0] as [number, number, number] },
          focus: { label: 'تقريب على الجسم', pos: [0.72, Math.max(0.95, yBall + 0.25), 2.55] as [number, number, number], target: [-0.12, Math.max(0.55, yBall), 0.0] as [number, number, number] },
        };
      }
      if (subIdx === 1) {
        return {
          top: { label: 'منظر علوي', pos: [0.15, 6.1, 1.3] as [number, number, number], target: [0.15, 0.8, 0.0] as [number, number, number] },
          instrument: { label: 'تقريب على المدفع', pos: [-1.45, 1.45, 2.75] as [number, number, number], target: [-2.1, 0.85, 0.0] as [number, number, number] },
          focus: { label: 'تقريب على المسار', pos: [0.45, 1.75, 3.35] as [number, number, number], target: [0.2, 1.05, 0.0] as [number, number, number] },
        };
      }
      return {
        top: { label: 'منظر علوي', pos: [0.05, 6.0, 1.35] as [number, number, number], target: [0.05, 0.7, 0.0] as [number, number, number] },
        instrument: { label: 'تقريب على المسار', pos: [-0.85, 1.45, 3.05] as [number, number, number], target: [-0.9, 0.65, 0.0] as [number, number, number] },
        focus: { label: 'تقريب على العربة', pos: [0.25, 1.45, 2.95] as [number, number, number], target: [0.0, 0.55, 0.0] as [number, number, number] },
      };
    }

    if (unitId === '3as-u3-rc-rl') {
      const expIdx = Math.round(visualState.unit3ExpIdx ?? 0);
      const expOrder: ElectricalExpId[] = [
        'exp_rc_lamps',
        'exp_rc_micro',
        'exp_rl_lamps',
        'exp_rl_magnetic',
        'exp_oscilloscope',
      ];
      if (expIdx >= 1 && expIdx <= expOrder.length) {
        const p = getStudioElectronicsCameraPresets(expOrder[expIdx - 1]);
        return {
          top: p.top,
          instrument: p.instrument,
          focus: p.focus,
        };
      }
      return {
        top: { label: 'منظر علوي', pos: [0.0, 0.72, 0.24] as [number, number, number], target: [0.0, 0.02, -0.02] as [number, number, number] },
        instrument: { label: 'تقريب على الراسم', pos: [0.22, 0.21, 0.28] as [number, number, number], target: [0.22, 0.1, -0.08] as [number, number, number] },
        focus: { label: 'تقريب على الدارة', pos: [-0.02, 0.2, 0.45] as [number, number, number], target: [0.0, 0.04, 0.02] as [number, number, number] },
      };
    }

    if (unitId === '3as-u4-acids-bases' || unitId === '2as-u2-conductimetry') {
      return {
        top: { label: 'منظر علوي', pos: [0.15, 5.9, 1.25] as [number, number, number], target: [0.15, 0.9, 0.0] as [number, number, number] },
        instrument: { label: 'تقريب على السحاحة', pos: [0.72, 3.65, 2.75] as [number, number, number], target: [0.0, 3.45, 0.0] as [number, number, number] },
        focus: { label: 'تقريب على الدورق', pos: [0.55, 1.55, 2.05] as [number, number, number], target: [0.0, 0.85, 0.0] as [number, number, number] },
      };
    }

    if (unitId === '3as-u5-nuclear') {
      return {
        top: { label: 'منظر علوي', pos: [0.05, 5.4, 1.2] as [number, number, number], target: [0.05, 0.6, 0.1] as [number, number, number] },
        instrument: { label: 'تقريب على العينة', pos: [-0.8, 1.55, 2.2] as [number, number, number], target: [-1.4, 0.72, 0.0] as [number, number, number] },
        focus: { label: 'تقريب على العداد', pos: [1.55, 1.25, 2.25] as [number, number, number], target: [1.25, 0.55, 0.25] as [number, number, number] },
      };
    }

    if (unitId === '3as-u6-esterification') {
      return {
        top: { label: 'منظر علوي', pos: [0.05, 6.0, 1.3] as [number, number, number], target: [0.0, 1.4, 0.0] as [number, number, number] },
        instrument: { label: 'تقريب على المبرد', pos: [0.85, 2.75, 2.95] as [number, number, number], target: [0.0, 2.45, 0.0] as [number, number, number] },
        focus: { label: 'تقريب على الحوجلة', pos: [0.75, 1.45, 2.25] as [number, number, number], target: [0.0, 0.92, 0.0] as [number, number, number] },
      };
    }

    if (unitId === '1as-u2-refraction') {
      return {
        top: { label: 'منظر علوي', pos: [0.0, 4.9, 0.55] as [number, number, number], target: [0.0, 0.25, 0.05] as [number, number, number] },
        instrument: { label: 'تقريب على الليزر', pos: [-0.55, 1.65, -2.25] as [number, number, number], target: [0.0, 0.34, 0.0] as [number, number, number] },
        focus: { label: 'تقريب على الحوض', pos: [0.0, 1.85, 1.65] as [number, number, number], target: [0.0, 0.34, 0.1] as [number, number, number] },
      };
    }

    return {
      top: { label: 'منظر علوي', pos: [0.1, 5.8, 1.3] as [number, number, number], target: [0.1, 0.7, 0.0] as [number, number, number] },
      instrument: { label: 'تقريب على الأداة', pos: [0.85, 1.85, 2.45] as [number, number, number], target: [0.0, 0.85, 0.0] as [number, number, number] },
      focus: { label: 'تقريب على الجسم', pos: [-0.55, 1.65, 2.35] as [number, number, number], target: [0.0, 0.65, 0.0] as [number, number, number] },
    };
  }, [unitId, visualState.subSimIndex, visualState.unit1Method, visualState.unit3ExpIdx, visualState.fallProgress]);

  // Clear hovered sample and active preset when switching units or sub-modes
  useEffect(() => {
    setHoveredSample(null);
    setHoveredLabelId(null);
    setHoveredSceneLabelId(null);
    setCameraMenuOpen(false);
    setActiveCamPreset('default');
  }, [unitId, cameraResetKey]);

  const sceneApiRef = useRef<{
    switchUnit: (nextUnit: UnitId) => void;
    resetCamera: () => void;
    setCameraView: (pos: [number, number, number], target: [number, number, number]) => void;
    requestRender: () => void;
    projectLabelsNow: () => void;
  } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftGl = isSoftwareGlDetected;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('تعذر تهيئة محرك الرسوميات ثلاثية الأبعاد WebGL في هذا المتصفح.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(isSoftGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 260);
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Balanced Dark Slate Lab Atmosphere (#1e293b top -> #334155 bottom) with matching FogExp2 (#273549)
    const bgCanvas = document.createElement('canvas');
    bgCanvas.width = 4;
    bgCanvas.height = 512;
    const bgCtx = bgCanvas.getContext('2d')!;
    const bgGrad = bgCtx.createLinearGradient(0, 0, 0, 512);
    bgGrad.addColorStop(0.0, '#1e293b');
    bgGrad.addColorStop(0.55, '#273549');
    bgGrad.addColorStop(1.0, '#334155');
    bgCtx.fillStyle = bgGrad;
    bgCtx.fillRect(0, 0, 4, 512);
    const bgTex = new THREE.CanvasTexture(bgCanvas);
    bgTex.colorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    scene.background = bgTex;
    scene.fog = new THREE.FogExp2(0x273549, 0.011);

    // Dark-Field studio PMREM environment for razor-sharp cylindrical glassware specular rims
    const envRT = createDarkFieldGlassEnvironment(renderer);
    scene.environment = envRT.texture;
    scene.environmentIntensity = LAB_GLASS_CONFIG.pmrem.environmentIntensity;

    // Cameras (main perspective + telephoto optical loupe)
    const camera = new THREE.PerspectiveCamera(46, width / height, 0.04, 80);
    camera.position.set(0.0, 4.0, 7.8);

    const loupeCamera = new THREE.PerspectiveCamera(20, 1, 0.02, 50);

    // OrbitControls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftGl;
    controls.dampingFactor = 0.07;
    controls.minDistance = 1.6;
    controls.maxDistance = 12.5;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.target.set(0, 1.15, 0);

    // Balanced Photorealistic Studio Lab Lighting: HemisphereLight + 2048px Soft-Shadow Key Light + Warm Overhead Lamp
    const ambientLight = new THREE.AmbientLight(0xf8fafc, 0.28);
    scene.add(ambientLight);

    const hemiLight = new THREE.HemisphereLight(0xe2e8f0, 0x3e2723, 0.72);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff3d6, 1.55);
    keyLight.position.set(4.5, 7.6, 5.2);
    keyLight.target.position.set(0, 0.7, 0);
    scene.add(keyLight.target);
    if (!isSoftGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(2048, 2048);
      keyLight.shadow.radius = 2.6;
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 22;
      keyLight.shadow.camera.left = -5.5;
      keyLight.shadow.camera.right = 5.5;
      keyLight.shadow.camera.top = 5.5;
      keyLight.shadow.camera.bottom = -5.5;
      keyLight.shadow.bias = -0.00035;
      keyLight.shadow.normalBias = 0.018;
    }
    scene.add(keyLight);

    const overheadLabLamp = new THREE.PointLight(0xffeed4, 2.2, 18, 1.1);
    overheadLabLamp.position.set(0, 5.2, 1.2);
    scene.add(overheadLabLamp);

    const benchWarmLight = new THREE.SpotLight(0xfff7e6, 1.3, 16, Math.PI / 3.2, 0.55, 0);
    benchWarmLight.position.set(2.2, 5.6, 3.6);
    benchWarmLight.target.position.set(0, 0.4, 0);
    scene.add(benchWarmLight);
    scene.add(benchWarmLight.target);

    const rimLight = new THREE.DirectionalLight(0xe2e8f0, 0.72);
    rimLight.position.set(-6.5, 5.2, -3.2);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xe0f2fe, 0.48);
    fillLight.position.set(5.5, 3.8, -3.8);
    scene.add(fillLight);

    // 45° Side-Top Specular Streak SpotLight aimed toward glassware & polished steel
    const specularSpotLight = new THREE.SpotLight(0xffffff, 1.65, 22, Math.PI / 4, 0.35, 0);
    specularSpotLight.position.set(-4.2, 5.4, 4.2);
    specularSpotLight.target.position.set(0, 1.2, 0);
    scene.add(specularSpotLight);
    scene.add(specularSpotLight.target);

    // Shared PBR material library
    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    const mats = createLabMaterialLibrary(isSoftGl, maxAnisotropy);

    // Dark Walnut Laboratory Benchtop (11.4 x 5.2) framed with Ebonized Black Rubber/Wood Edge Trim (#1c1917)
    // Hidden automatically during 3AS Unit 1 Method 0 (which provides its own Blender table & legs from labtitsuivi.glb)
    const benchGroup = new THREE.Group();
    const benchTop = new THREE.Mesh(
      new THREE.BoxGeometry(11.4, 0.24, 5.2),
      mats.benchSurface,
    );
    benchTop.position.set(0, -0.12, 0);
    benchTop.castShadow = true;
    benchTop.receiveShadow = true;
    benchGroup.add(benchTop);

    const benchTrimFront = new THREE.Mesh(
      new THREE.BoxGeometry(11.64, 0.26, 0.12),
      mats.benchEdgeBlack,
    );
    benchTrimFront.position.set(0, -0.11, 2.66);
    const benchTrimBack = new THREE.Mesh(
      new THREE.BoxGeometry(11.64, 0.26, 0.12),
      mats.benchEdgeBlack,
    );
    benchTrimBack.position.set(0, -0.11, -2.66);
    const benchTrimLeft = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.26, 5.2),
      mats.benchEdgeBlack,
    );
    benchTrimLeft.position.set(-5.76, -0.11, 0);
    const benchTrimRight = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.26, 5.2),
      mats.benchEdgeBlack,
    );
    benchTrimRight.position.set(5.76, -0.11, 0);
    [benchTrimFront, benchTrimBack, benchTrimLeft, benchTrimRight].forEach((trim) => {
      trim.castShadow = true;
      trim.receiveShadow = true;
    });
    benchGroup.add(benchTrimFront, benchTrimBack, benchTrimLeft, benchTrimRight);
    scene.add(benchGroup);

    // Dark-Slate Science Classroom Backdrop (slate gradient wall, dynamic high-res chalkboard, wooden shelves & reagent bottles)
    const initialBoardKey = getChalkboardKey(unitIdRef.current, visualStateRef.current);
    const classroomBackdrop = createClassroomBackdrop(
      mats,
      maxAnisotropy,
      initialBoardKey,
    );
    scene.add(classroomBackdrop.group);

    let currentApparatus: ApparatusHandle | null = null;
    const camTargetGoal = new THREE.Vector3(0, 1.1, 0);
    const camPosGoal = new THREE.Vector3(2.4, 2.7, 4.8);
    let camTransitionActive = false;
    let wasDiscardingToSink = false;

    // Lifecycle & clock state declared before mountUnit so sync/async GLB callbacks never hit TDZ
    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    const clock = new THREE.Clock();
    let elapsed = 0;
    const projVec = new THREE.Vector3();
    const loupeSizeVec = new THREE.Vector2();
    let cachedLoupeCanvas: HTMLCanvasElement | null = null;
    let cachedLoupeCtx: CanvasRenderingContext2D | null = null;

    const mountUnit = (nextUnit: UnitId, snapCamera = false) => {
      if (currentApparatus) {
        scene.remove(currentApparatus.group);
        currentApparatus.dispose();
        currentApparatus = null;
      }
      currentApparatus = createApparatusForUnit(nextUnit, mats, maxAnisotropy, requestRender);
      currentApparatus.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
          if (!mat) return;
          if (mat instanceof THREE.MeshBasicMaterial || mat.depthWrite === false) return;
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      scene.add(currentApparatus.group);
      currentApparatus.update(visualStateRef.current, elapsed);

      const isMetricRoom = nextUnit === '3as-u1-kinetics' || nextUnit === '3as-u3-rc-rl';
      const isOpticsDark = nextUnit === '1as-u2-refraction';
      controls.minDistance = isMetricRoom ? 0.24 : 1.6;
      controls.maxDistance = isMetricRoom ? 4.2 : 12.5;
      if (!isSoftGl) {
        const sBound = isMetricRoom ? 2.4 : 5.5;
        keyLight.shadow.camera.left = -sBound;
        keyLight.shadow.camera.right = sBound;
        keyLight.shadow.camera.top = sBound;
        keyLight.shadow.camera.bottom = -sBound;
        keyLight.shadow.camera.updateProjectionMatrix();
      }
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.density = isMetricRoom ? 0.004 : isOpticsDark ? 0.022 : 0.011;
      }
      renderer.toneMappingExposure = isMetricRoom ? 0.82 : isOpticsDark ? 0.68 : 1.05;
      scene.environmentIntensity = isMetricRoom ? 0.72 : isOpticsDark ? 0.35 : 1.05;
      overheadLabLamp.intensity = isMetricRoom ? 1.15 : isOpticsDark ? 0.45 : 2.2;
      benchWarmLight.intensity = isMetricRoom ? 0.75 : isOpticsDark ? 0.32 : 1.3;
      keyLight.intensity = isMetricRoom ? 1.15 : isOpticsDark ? 0.55 : 1.55;

      camPosGoal.copy(currentApparatus.defaultCameraPos);
      camTargetGoal.copy(currentApparatus.defaultCameraTarget);
      if (isSoftGl || snapCamera) {
        camera.position.copy(camPosGoal);
        controls.target.copy(camTargetGoal);
        controls.update();
        camTransitionActive = false;
      } else {
        camTransitionActive = true;
      }
    };

    mountUnit(unitId, true);

    controls.addEventListener('start', () => {
      camTransitionActive = false;
      setActiveCamPreset(null);
    });

    // Raycaster & 3D Drag-and-Drop controller (interactive lab glassware & instruments)
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const anchorVec = new THREE.Vector3();
    const dragPlane = new THREE.Plane();
    const dragHitPt = new THREE.Vector3();
    const dragPlaneNormal = new THREE.Vector3();
    const dragTargetVec = new THREE.Vector3();

    const dropRingMat = new THREE.MeshBasicMaterial({
      color: 0x0284c7,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const dropDiscMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const dropIndicatorGroup = new THREE.Group();
    const dropRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.042, 0.056, 32),
      dropRingMat,
    );
    dropRingMesh.rotation.x = -Math.PI / 2;
    const dropDiscMesh = new THREE.Mesh(
      new THREE.CircleGeometry(0.042, 32),
      dropDiscMat,
    );
    dropDiscMesh.rotation.x = -Math.PI / 2;
    dropIndicatorGroup.add(dropRingMesh, dropDiscMesh);
    dropIndicatorGroup.visible = false;
    dropIndicatorGroup.renderOrder = 15;
    scene.add(dropIndicatorGroup);

    let activeDragSession: ApparatusDragSession | null = null;
    let activePointerId: number | null = null;
    let dragOverTarget = false;
    let lastPickMs = 0;
    let lastPickedIdx: number | null = null;
    let lastHoveredSceneLbl: string | null = null;
    let downX = 0;
    let downY = 0;

    const isVisibleInTree = (obj: THREE.Object3D): boolean => {
      let cur: THREE.Object3D | null = obj;
      while (cur) {
        if (!cur.visible) return false;
        cur = cur.parent;
      }
      return true;
    };

    const inspectPointer = (
      e: PointerEvent,
    ): {
      sample: HoveredSampleInfo | null;
      labelId: string | null;
      firstInteractiveHit: THREE.Object3D | null;
      hits: THREE.Intersection[];
    } => {
      if (!currentApparatus) {
        return { sample: null, labelId: null, firstInteractiveHit: null, hits: [] };
      }
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        return { sample: null, labelId: null, firstInteractiveHit: null, hits: [] };
      }

      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster
        .intersectObjects(currentApparatus.group.children, true)
        .filter((hit) => isVisibleInTree(hit.object));

      let foundSample: HoveredSampleInfo | null = null;
      if (
        unitIdRef.current === '3as-u1-kinetics' &&
        Math.round(visualStateRef.current.unit1Method ?? 0) === 0
      ) {
        for (const hit of hits) {
          const ud = hit.object.userData;
          if (ud && ud.isSampleCup && typeof ud.sampleIndex === 'number') {
            foundSample = {
              index: ud.sampleIndex,
              timeMin:
                typeof ud.sampleTimeMin === 'number'
                  ? ud.sampleTimeMin
                  : (ud.sampleIndex + 1) * 3,
            };
            break;
          }
        }
      }

      let firstInteractiveHit: THREE.Object3D | null = null;
      for (const hit of hits) {
        const cur = currentApparatus.getInteractiveCursor?.(
          hit.object,
          visualStateRef.current,
        );
        if (cur) {
          firstInteractiveHit = hit.object;
          break;
        }
      }

      let foundLabelId: string | null = foundSample ? 'u1-cups' : null;
      if (!foundLabelId && hits.length > 0) {
        const hitPt = hits[0].point;
        const maxDist = unitIdRef.current === '3as-u1-kinetics' ? 0.22 : 1.65;
        let bestDist = Infinity;
        for (const lbl of allLabelsRef.current) {
          anchorVec.set(lbl.anchor[0], lbl.anchor[1], lbl.anchor[2]);
          const dx = hitPt.x - anchorVec.x;
          const dz = hitPt.z - anchorVec.z;
          const dy = (hitPt.y - anchorVec.y) * 0.45;
          const d = Math.hypot(dx, dy, dz);
          if (d < bestDist && d < maxDist) {
            bestDist = d;
            foundLabelId = lbl.id;
          }
        }
      }

      return { sample: foundSample, labelId: foundLabelId, firstInteractiveHit, hits };
    };

    const finishDrag = (didTriggerDrop: boolean) => {
      if (!activeDragSession) return;
      const session = activeDragSession;
      activeDragSession = null;
      if (activePointerId !== null) {
        try {
          if (renderer.domElement.hasPointerCapture(activePointerId)) {
            renderer.domElement.releasePointerCapture(activePointerId);
          }
        } catch {
          // ignore release errors if element detached
        }
        activePointerId = null;
      }
      controls.enabled = true;
      dropIndicatorGroup.visible = false;
      setDragHud(null);
      renderer.domElement.style.cursor = '';
      session.onEnd(didTriggerDrop);
      if (didTriggerDrop && onSceneDragActionRef.current) {
        const val = session.continuous ? lastLiveDragVal : session.sampleIndex;
        onSceneDragActionRef.current(session.kind, val);
      }
      requestRender();
    };

    let lastLiveDragVal: number | undefined = undefined;

    const handlePointerMove = (e: PointerEvent) => {
      if (activeDragSession) {
        const rect = renderer.domElement.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, camera);
        if (raycaster.ray.intersectPlane(dragPlane, dragHitPt)) {
          if (activeDragSession.continuous) {
            dragOverTarget = true;
            activeDragSession.onMove(dragHitPt, true);
            if (activeDragSession.onLiveDragValue) {
              const liveVal = activeDragSession.onLiveDragValue(dragHitPt);
              lastLiveDragVal = liveVal;
              onSceneDragActionRef.current?.(activeDragSession.kind, liveVal);
            }
            requestRender();
            return;
          }
          dragTargetVec.set(...activeDragSession.targetPos);
          const dist =
            activeDragSession.planeMode === 'horizontal'
              ? Math.hypot(dragHitPt.x - dragTargetVec.x, dragHitPt.z - dragTargetVec.z)
              : dragHitPt.distanceTo(dragTargetVec);
          const isInside = dist <= activeDragSession.dropRadius;
          if (isInside !== dragOverTarget) {
            dragOverTarget = isInside;
            setDragHud({
              hint: isInside ? activeDragSession.dropHintAr : activeDragSession.hintAr,
              overTarget: isInside,
            });
          }
          dropRingMat.color.setHex(isInside ? 0x10b981 : 0x0284c7);
          dropDiscMat.color.setHex(isInside ? 0x34d399 : 0x38bdf8);
          dropDiscMat.opacity = isInside ? 0.36 : 0.2;
          const baseScale =
            activeDragSession.dropIndicatorScale ??
            (unitIdRef.current === '3as-u1-kinetics' ? 1.0 : 4.2);
          dropIndicatorGroup.scale.setScalar(baseScale * (isInside ? 1.18 : 1.0));
          activeDragSession.onMove(dragHitPt, isInside);
          requestRender();
        }
        return;
      }

      const now = performance.now();
      if (now - lastPickMs < 48) return;
      lastPickMs = now;

      const { sample, labelId, firstInteractiveHit } = inspectPointer(e);
      const nextIdx = sample ? sample.index : null;
      if (nextIdx !== lastPickedIdx) {
        lastPickedIdx = nextIdx;
        setHoveredSample(sample);
      }

      let desiredCursor = sample ? 'pointer' : '';
      if (currentApparatus && firstInteractiveHit) {
        const cur = currentApparatus.getInteractiveCursor?.(
          firstInteractiveHit,
          visualStateRef.current,
        );
        if (cur) desiredCursor = cur;
      }
      renderer.domElement.style.cursor = desiredCursor;

      if (labelId !== lastHoveredSceneLbl) {
        lastHoveredSceneLbl = labelId;
        setHoveredSceneLabelId(labelId);
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
      if (!currentApparatus || e.button !== 0) return;

      const { hits } = inspectPointer(e);
      let blockedHint: string | null = null;
      for (const hit of hits) {
        const session = currentApparatus.beginDrag?.(hit.object, visualStateRef.current);
        if (session) {
          // Intercept pointer BEFORE OrbitControls so dragging moves the 3D prop instead of orbiting the camera
          e.stopImmediatePropagation();
          e.preventDefault();
          activeDragSession = session;
          activePointerId = e.pointerId;
          try {
            renderer.domElement.setPointerCapture(e.pointerId);
          } catch {
            // ignore synthetic pointer events without active pointerId
          }
          dragOverTarget = false;
          controls.enabled = false;
          renderer.domElement.style.cursor = 'grabbing';

          dragTargetVec.set(...session.targetPos);
          if (session.planeMode === 'horizontal') {
            dragPlane.setFromNormalAndCoplanarPoint(
              new THREE.Vector3(0, 1, 0),
              new THREE.Vector3(hit.point.x, Math.max(0.04, hit.point.y), hit.point.z),
            );
          } else {
            dragPlaneNormal.set(
              camera.position.x - dragTargetVec.x,
              0,
              camera.position.z - dragTargetVec.z,
            );
            if (dragPlaneNormal.lengthSq() < 1e-4) dragPlaneNormal.set(0, 0, 1);
            dragPlaneNormal.normalize();
            dragPlane.setFromNormalAndCoplanarPoint(dragPlaneNormal, dragTargetVec);
          }

          dropIndicatorGroup.position.set(
            session.targetPos[0],
            session.targetPos[1] + 0.008,
            session.targetPos[2],
          );
          const baseScale =
            session.dropIndicatorScale ??
            (unitIdRef.current === '3as-u1-kinetics' ? 1.0 : 4.2);
          dropIndicatorGroup.scale.setScalar(baseScale);
          dropRingMat.color.setHex(0x0284c7);
          dropDiscMat.color.setHex(0x38bdf8);
          dropDiscMat.opacity = 0.2;
          dropIndicatorGroup.visible = !session.continuous;
          lastLiveDragVal = undefined;
          if (dragWarningTimerRef.current !== null) {
            window.clearTimeout(dragWarningTimerRef.current);
            dragWarningTimerRef.current = null;
          }
          setDragHud({ hint: session.hintAr, overTarget: false });
          requestRender();
          return;
        }
        if (!blockedHint) {
          blockedHint =
            currentApparatus.getBlockedDragHint?.(hit.object, visualStateRef.current) ?? null;
        }
      }
      if (blockedHint) {
        showDragWarning(blockedHint);
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      const movedPx = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (activeDragSession) {
        e.stopImmediatePropagation();
        if (movedPx >= 6) {
          finishDrag(dragOverTarget);
          return;
        }
        // Short click on a draggable item: cancel drag smoothly & fall through to normal click
        finishDrag(false);
      }

      if (movedPx >= 6) return;
      const { sample, hits } = inspectPointer(e);
      if (currentApparatus && onSceneDragActionRef.current) {
        for (const hit of hits) {
          const clickAct = currentApparatus.handleInteractiveClick?.(
            hit.object,
            visualStateRef.current,
          );
          if (clickAct) {
            onSceneDragActionRef.current(clickAct.action, clickAct.index);
            return;
          }
        }
      }
      if (sample && onSelectSampleCupRef.current) {
        onSelectSampleCupRef.current(sample.index);
      }
    };

    const handlePointerLeave = (e: PointerEvent) => {
      if (
        !activeDragSession &&
        e.relatedTarget instanceof Node &&
        labelsOverlayRef.current?.contains(e.relatedTarget)
      ) {
        return;
      }
      if (activeDragSession) {
        finishDrag(false);
      }
      if (lastPickedIdx !== null) {
        lastPickedIdx = null;
        setHoveredSample(null);
        renderer.domElement.style.cursor = '';
      }
      if (lastHoveredSceneLbl !== null) {
        lastHoveredSceneLbl = null;
        setHoveredSceneLabelId(null);
      }
    };

    renderer.domElement.addEventListener('pointermove', handlePointerMove, { capture: true });
    renderer.domElement.addEventListener('pointerdown', handlePointerDown, { capture: true });
    renderer.domElement.addEventListener('pointerup', handlePointerUp, { capture: true });
    renderer.domElement.addEventListener('pointerleave', handlePointerLeave);

    function projectFloatingLabels() {
      const list = floatingLabelsRef.current;
      if ((!showLabelsRef.current && list.length === 0) || !container) return;
      const curW = container.clientWidth || width;
      const curH = container.clientHeight || height;

      for (let i = 0; i < list.length; i++) {
        const lbl = list[i];
        const el = labelNodeRefs.current[lbl.id];
        if (!el) continue;

        projVec.set(lbl.anchor[0], lbl.anchor[1], lbl.anchor[2]);
        projVec.project(camera);

        const inFront = projVec.z >= -1 && projVec.z <= 1;
        const px = (projVec.x * 0.5 + 0.5) * curW;
        const py = (-projVec.y * 0.5 + 0.5) * curH;
        const inBounds =
          inFront &&
          px > -30 &&
          px < curW + 30 &&
          py > 24 &&
          py < curH + 30;

        if (inBounds) {
          el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0)`;
          el.style.opacity = '1';
          el.style.pointerEvents = 'auto';
        } else {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
        }
      }
    }

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 6);
    }

    function drawFrame() {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.1);
      if (isPlayingRef.current) {
        elapsed += dt;
      }

      const discardingToSink =
        unitIdRef.current === '3as-u1-kinetics' &&
        Math.round(visualStateRef.current.unit1Method ?? 0) === 0 &&
        (visualStateRef.current.discardToSinkAnim ?? 0) > 0.5;
      if (discardingToSink && !wasDiscardingToSink) {
        wasDiscardingToSink = true;
        camPosGoal.set(0.62, 0.34, 0.52);
        camTargetGoal.set(0.7, 0.05, -0.22);
        if (isSoftGl) {
          camera.position.copy(camPosGoal);
          controls.target.copy(camTargetGoal);
        } else {
          camTransitionActive = true;
        }
      } else if (!discardingToSink && wasDiscardingToSink) {
        wasDiscardingToSink = false;
        if (currentApparatus) {
          camPosGoal.copy(currentApparatus.defaultCameraPos);
          camTargetGoal.copy(currentApparatus.defaultCameraTarget);
          if (isSoftGl) {
            camera.position.copy(camPosGoal);
            controls.target.copy(camTargetGoal);
          } else {
            camTransitionActive = true;
          }
        }
      }

      if (camTransitionActive && !isSoftGl) {
        const k = 1 - Math.exp(-6.5 * dt);
        camera.position.lerp(camPosGoal, k);
        controls.target.lerp(camTargetGoal, k);
        if (
          camera.position.distanceTo(camPosGoal) < 0.02 &&
          controls.target.distanceTo(camTargetGoal) < 0.02
        ) {
          camTransitionActive = false;
        }
      }

      controls.update();
      camera.updateMatrixWorld();

      const useBlenderLabRoom =
        unitIdRef.current === '3as-u1-kinetics' || unitIdRef.current === '3as-u3-rc-rl';
      benchGroup.visible = !useBlenderLabRoom;
      classroomBackdrop.group.visible = !useBlenderLabRoom;

      if (currentApparatus) {
        currentApparatus.update(
          { ...visualStateRef.current, showLabels: showLabelsRef.current ? 1 : 0 },
          elapsed,
        );
      }

      // Sync high-res chalkboard formulas whenever unit or experiment method changes
      classroomBackdrop.updateChalkboard(
        getChalkboardKey(unitIdRef.current, visualStateRef.current),
      );

      // Update projected 3D Floating Instrument Labels cleanly without React re-renders
      projectFloatingLabels();

      // 1. Optional Floating Magnifying Loupe pass (same single WebGL context)
      const loupeCanvas = loupeCanvasRef.current;
      if (loupeEnabledRef.current && loupeCanvas && currentApparatus) {
        const loupeSize = 180;
        if (cachedLoupeCanvas !== loupeCanvas) {
          cachedLoupeCanvas = loupeCanvas;
          cachedLoupeCtx = loupeCanvas.getContext('2d');
        }
        const ctx2d = cachedLoupeCtx;
        if (ctx2d) {
          loupeCamera.fov = 44 / Math.max(1.5, loupeZoomRef.current);
          loupeCamera.aspect = 1;
          loupeCamera.updateProjectionMatrix();
          loupeCamera.position.copy(currentApparatus.loupePos);
          loupeCamera.lookAt(currentApparatus.loupeTarget);

          const curSize = renderer.getSize(loupeSizeVec);
          const dpr = renderer.getPixelRatio();
          const drawPx = Math.min(
            loupeSize,
            Math.floor(curSize.x),
            Math.floor(curSize.y),
          );

          renderer.setScissorTest(true);
          renderer.setViewport(0, 0, drawPx, drawPx);
          renderer.setScissor(0, 0, drawPx, drawPx);
          renderer.render(scene, loupeCamera);

          ctx2d.clearRect(0, 0, loupeCanvas.width, loupeCanvas.height);
          const srcH = drawPx * dpr;
          const srcY = renderer.domElement.height - srcH;
          ctx2d.drawImage(
            renderer.domElement,
            0,
            srcY,
            srcH,
            srcH,
            0,
            0,
            loupeCanvas.width,
            loupeCanvas.height,
          );

          renderer.setScissorTest(false);
          renderer.setViewport(0, 0, curSize.x, curSize.y);
        }
      }

      // 2. Main full-viewport render
      renderer.render(scene, camera);
    }

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        drawFrame();
        const done = () => {
          renderBusy = false;
          if (disposed) return;
          if (isPlayingRef.current || camTransitionActive || renderDirty) {
            requestRender();
          }
        };
        if (isSoftGl) afterDraw(done);
        else done();
      });
    }

    controls.addEventListener('change', () => {
      requestRender();
    });

    if (!isSoftGl) {
      renderer.compile(scene, camera);
    }

    sceneApiRef.current = {
      switchUnit: (nextUnit: UnitId) => {
        finishDrag(false);
        mountUnit(nextUnit);
        requestRender();
      },
      resetCamera: () => {
        if (!currentApparatus) return;
        currentApparatus.update(visualStateRef.current, elapsed);
        camPosGoal.copy(currentApparatus.defaultCameraPos);
        camTargetGoal.copy(currentApparatus.defaultCameraTarget);
        if (isSoftGl) {
          camera.position.copy(camPosGoal);
          controls.target.copy(camTargetGoal);
          controls.update();
        } else {
          camTransitionActive = true;
        }
        requestRender();
      },
      setCameraView: (pos: [number, number, number], target: [number, number, number]) => {
        camPosGoal.set(pos[0], pos[1], pos[2]);
        camTargetGoal.set(target[0], target[1], target[2]);
        if (isSoftGl) {
          camera.position.copy(camPosGoal);
          controls.target.copy(camTargetGoal);
          controls.update();
        } else {
          camTransitionActive = true;
        }
        requestRender();
      },
      requestRender,
      projectLabelsNow: projectFloatingLabels,
    };

    const handleResize = () => {
      if (!container || disposed) return;
      const w = Math.max(container.clientWidth, 300);
      const h = Math.max(container.clientHeight, 240);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('انقطع سياق WebGL مؤقتاً، جاري إعادة التهيئة...');
    };
    const onContextRestored = () => {
      setWebglError(null);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // Initial paint
    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointermove', handlePointerMove, { capture: true });
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown, { capture: true });
      renderer.domElement.removeEventListener('pointerup', handlePointerUp, { capture: true });
      renderer.domElement.removeEventListener('pointerleave', handlePointerLeave);
      if (dragWarningTimerRef.current !== null) {
        window.clearTimeout(dragWarningTimerRef.current);
        dragWarningTimerRef.current = null;
      }
      controls.dispose();
      if (currentApparatus) {
        scene.remove(currentApparatus.group);
        currentApparatus.dispose();
      }
      classroomBackdrop.dispose();
      benchTop.geometry.dispose();
      benchTrimFront.geometry.dispose();
      benchTrimBack.geometry.dispose();
      benchTrimLeft.geometry.dispose();
      benchTrimRight.geometry.dispose();
      dropRingMesh.geometry.dispose();
      dropDiscMesh.geometry.dispose();
      dropRingMat.dispose();
      dropDiscMat.dispose();
      mats.dispose();
      bgTex.dispose();
      envRT.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      renderer.dispose();
      sceneApiRef.current = null;
    };
    // Mount WebGLRenderer strictly once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch apparatus when unitId changes
  useEffect(() => {
    sceneApiRef.current?.switchUnit(unitId);
  }, [unitId]);

  useEffect(() => {
    return subscribeGlbLoading((st) => {
      setGlbLoadStatus(st);
    });
  }, []);

  // Trigger render when simulation visual state, play state, labels, or loupe state changes
  useEffect(() => {
    sceneApiRef.current?.requestRender();
  }, [visualState, isPlaying, loupeEnabled, loupeZoom, showLabels, hoveredSample, hoveredSceneLabelId]);

  // Synchronously preserve 3D label transforms and opacity across React commits (no hover flicker)
  useLayoutEffect(() => {
    sceneApiRef.current?.projectLabelsNow();
  }, [visibleLabels, hoveredLabelId, visualState]);

  // Reframe camera automatically when switching between sub-simulators
  const prevCamKeyRef = useRef(cameraResetKey);
  useEffect(() => {
    if (cameraResetKey && cameraResetKey !== prevCamKeyRef.current) {
      prevCamKeyRef.current = cameraResetKey;
      const timer = window.setTimeout(() => {
        sceneApiRef.current?.resetCamera();
      }, 30);
      return () => window.clearTimeout(timer);
    }
  }, [cameraResetKey]);

  return (
    <div
      className="relative w-full h-full min-h-[260px] bg-[#1e293b] overflow-hidden select-none"
      data-testid="lab-3d-viewport"
    >
      {/* Dedicated isolated WebGL canvas container */}
      <div ref={mountRef} className="w-full h-full" />

      <ZprofLoadingOverlay
        visible={glbLoadStatus.activeCount > 0 && !webglError}
        title="المختبر الافتراضي — زاد الأستاذ"
        subtitle="جاري تحميل مجسمات المختبر ثلاثية الأبعاد"
        status="جاري تجهيز الأجهزة والزجاجيات..."
        progressPct={glbLoadStatus.progressPct}
        itemsLoaded={glbLoadStatus.itemsLoaded}
        itemsTotal={glbLoadStatus.itemsTotal}
        loadedBytes={glbLoadStatus.loadedBytes}
        totalBytes={glbLoadStatus.totalBytes}
      />

      {/* Live 3D Drag & Drop Instruction Pill */}
      {dragHud && (
        <div
          className={`pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-30 rounded-full px-3.5 py-1.5 text-xs font-bold shadow-lg border transition-colors whitespace-nowrap ${
            dragHud.isWarning
              ? 'bg-amber-600/95 text-white border-amber-200'
              : dragHud.overTarget
                ? 'bg-emerald-600/95 text-white border-emerald-300'
                : 'bg-sky-700/95 text-white border-sky-300'
          }`}
          data-testid="drag-drop-hud"
        >
          {dragHud.hint}
        </div>
      )}

      {/* Projected 3D Floating Instrument Labels Layer (hover-only by default, or all when toggled) */}
      {visibleLabels.length > 0 && (
        <div
          ref={labelsOverlayRef}
          className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
          data-testid="floating-3d-labels"
        >
          {visibleLabels.map((lbl) => {
            const isHovered = hoveredLabelId === lbl.id;
            const stemH = lbl.stemPx ?? 14;
            return (
              <div
                key={lbl.id}
                ref={(el) => {
                  labelNodeRefs.current[lbl.id] = el;
                }}
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  willChange: 'transform',
                  zIndex: isHovered ? 30 : 10,
                }}
                data-label-id={lbl.id}
              >
                {/* Shift anchor so bottom tip dot rests precisely on the 3D coordinate */}
                <div className="relative -translate-x-1/2 -translate-y-full flex flex-col items-center">
                  {/* Hover Scientific Tooltip */}
                  {isHovered && (
                    <div
                      role="tooltip"
                      className="mb-1 w-max max-w-[220px] rounded-lg border-[1.5px] border-[#64748b] bg-white px-2.5 py-1 text-right text-[11.5px] font-semibold leading-snug text-[#0f172a] shadow-lg pointer-events-none"
                    >
                      {lbl.roleHint}
                    </div>
                  )}

                  {/* Solid White Compact Apparatus Badge */}
                  <div
                    onMouseEnter={() => setHoveredLabelId(lbl.id)}
                    onMouseLeave={() =>
                      setHoveredLabelId((prev) => (prev === lbl.id ? null : prev))
                    }
                    style={{
                      background: isHovered ? '#e0f2fe' : '#ffffff',
                      border: isHovered
                        ? '1.5px solid #0284c7'
                        : '1.5px solid #64748b',
                      color: '#0f172a',
                      fontSize: '12px',
                    }}
                    className="pointer-events-auto inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 shadow-md transition-colors cursor-default whitespace-nowrap font-semibold"
                  >
                    <span className="font-semibold leading-tight text-[#0f172a]">
                      {lbl.title}
                    </span>
                    {lbl.dynamicValue && (
                      <>
                        <span className="text-slate-400" aria-hidden="true">
                          |
                        </span>
                        <span
                          dir="ltr"
                          className="font-mono tabular-nums font-bold text-[#0369a1] text-[12px]"
                        >
                          {lbl.dynamicValue}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Crisp Vertical Pointer Line */}
                  <div
                    style={{ height: `${stemH}px` }}
                    className={`w-px transition-colors ${
                      isHovered ? 'bg-sky-500' : 'bg-slate-400/90'
                    }`}
                    aria-hidden="true"
                  />
                  {/* Anchor Dot */}
                  <div
                    className={`w-1.5 h-1.5 rounded-full border border-white shadow-sm transition-colors ${
                      isHovered ? 'bg-sky-600' : 'bg-slate-500'
                    }`}
                    aria-hidden="true"
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#f8fafc] p-6 text-center">
          <p className="text-sm text-amber-700 font-medium">{webglError}</p>
        </div>
      )}

      {/* Top-right compact Camera dropdown + single Magnifying Loupe icon button */}
      <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5" ref={cameraMenuRef}>
        {topRightExtra}

        <div className="relative">
          <button
            type="button"
            data-testid="camera-menu-btn"
            onClick={() => setCameraMenuOpen((v) => !v)}
            aria-expanded={cameraMenuOpen}
            aria-haspopup="menu"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg transition-colors whitespace-nowrap border-[1.5px] ${
              cameraMenuOpen || activeCamPreset !== 'default'
                ? 'bg-[#0284c7] text-white border-[#0284c7] font-bold shadow-md'
                : 'bg-white text-[#0f172a] hover:bg-[#e2e8f0] border-[#64748b] font-semibold shadow-sm'
            }`}
          >
            <Camera
              className={`w-3.5 h-3.5 ${
                cameraMenuOpen || activeCamPreset !== 'default'
                  ? 'text-white'
                  : 'text-[#0284c7]'
              }`}
            />
            <span>الكاميرا</span>
            <ChevronDown className="w-3.5 h-3.5 opacity-90" />
          </button>

          {cameraMenuOpen && (
            <div
              role="menu"
              data-testid="camera-dropdown-menu"
              className="absolute right-0 mt-1.5 min-w-[170px] rounded-xl border-[1.5px] border-[#64748b] bg-white p-1 shadow-xl z-30 flex flex-col gap-0.5"
            >
              <button
                type="button"
                role="menuitem"
                data-testid="cam-preset-default"
                onClick={() => {
                  setActiveCamPreset('default');
                  setCameraMenuOpen(false);
                  sceneApiRef.current?.resetCamera();
                }}
                className={`flex items-center gap-2 px-2.5 py-1.5 text-xs rounded-lg text-right transition-colors whitespace-nowrap ${
                  activeCamPreset === 'default'
                    ? 'bg-[#e0f2fe] text-[#0369a1] font-bold'
                    : 'text-[#0f172a] hover:bg-slate-100 font-semibold'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5 text-[#0284c7] shrink-0" />
                <span>زاوية افتراضية</span>
              </button>

              <button
                type="button"
                role="menuitem"
                data-testid="cam-preset-top"
                onClick={() => {
                  setActiveCamPreset('top');
                  setCameraMenuOpen(false);
                  sceneApiRef.current?.setCameraView(
                    cameraPresets.top.pos,
                    cameraPresets.top.target,
                  );
                }}
                className={`flex items-center gap-2 px-2.5 py-1.5 text-xs rounded-lg text-right transition-colors whitespace-nowrap ${
                  activeCamPreset === 'top'
                    ? 'bg-[#e0f2fe] text-[#0369a1] font-bold'
                    : 'text-[#0f172a] hover:bg-slate-100 font-semibold'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5 text-[#0284c7] shrink-0" />
                <span>{cameraPresets.top.label}</span>
              </button>

              <button
                type="button"
                role="menuitem"
                data-testid="cam-preset-instrument"
                onClick={() => {
                  setActiveCamPreset('instrument');
                  setCameraMenuOpen(false);
                  sceneApiRef.current?.setCameraView(
                    cameraPresets.instrument.pos,
                    cameraPresets.instrument.target,
                  );
                }}
                className={`flex items-center gap-2 px-2.5 py-1.5 text-xs rounded-lg text-right transition-colors whitespace-nowrap ${
                  activeCamPreset === 'instrument'
                    ? 'bg-[#e0f2fe] text-[#0369a1] font-bold'
                    : 'text-[#0f172a] hover:bg-slate-100 font-semibold'
                }`}
              >
                <Focus className="w-3.5 h-3.5 text-[#0284c7] shrink-0" />
                <span>{cameraPresets.instrument.label}</span>
              </button>

              <button
                type="button"
                role="menuitem"
                data-testid="cam-preset-focus"
                onClick={() => {
                  setActiveCamPreset('focus');
                  setCameraMenuOpen(false);
                  sceneApiRef.current?.setCameraView(
                    cameraPresets.focus.pos,
                    cameraPresets.focus.target,
                  );
                }}
                className={`flex items-center gap-2 px-2.5 py-1.5 text-xs rounded-lg text-right transition-colors whitespace-nowrap ${
                  activeCamPreset === 'focus'
                    ? 'bg-[#e0f2fe] text-[#0369a1] font-bold'
                    : 'text-[#0f172a] hover:bg-slate-100 font-semibold'
                }`}
              >
                <FlaskConical className="w-3.5 h-3.5 text-[#0284c7] shrink-0" />
                <span>{cameraPresets.focus.label}</span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          data-testid="toggle-loupe-btn"
          onClick={onToggleLoupe}
          aria-pressed={loupeEnabled}
          aria-label="العدسة المكبرة"
          title="العدسة المكبرة"
          className={`inline-flex items-center justify-center w-8 h-8 rounded-lg transition-colors border-[1.5px] ${
            loupeEnabled
              ? 'bg-[#059669] text-white border-[#059669] shadow-md'
              : 'bg-white text-[#0f172a] hover:bg-[#e2e8f0] border-[#64748b] shadow-sm'
          }`}
        >
          <Search
            className={`w-4 h-4 ${loupeEnabled ? 'text-white' : 'text-[#0284c7]'}`}
          />
        </button>
      </div>

      {/* Compact Circular Color & Optical Magnifying Loupe (hidden by default; opens on click or dripping) */}
      {loupeEnabled && (
        <div
          className="absolute top-3 left-3 z-20 flex flex-col items-center gap-1.5 bg-white/95 border-[1.5px] border-[#64748b] rounded-2xl p-2 shadow-xl w-[166px]"
          data-testid="floating-loupe"
          title={loupeFocusLabel}
        >
          <div className="relative w-32 h-32 rounded-full overflow-hidden border-[3px] border-[#0284c7] bg-[#1e293b] shadow-inner">
            <canvas
              ref={loupeCanvasRef}
              width={180}
              height={180}
              className="w-full h-full block"
            />
            <svg
              className="pointer-events-none absolute inset-0 w-full h-full"
              viewBox="0 0 100 100"
              aria-hidden="true"
            >
              <line
                x1="50"
                y1="14"
                x2="50"
                y2="86"
                stroke="rgba(2,132,199,0.45)"
                strokeWidth="0.7"
                strokeDasharray="2 2"
              />
              <line
                x1="14"
                y1="50"
                x2="86"
                y2="50"
                stroke="rgba(2,132,199,0.45)"
                strokeWidth="0.7"
                strokeDasharray="2 2"
              />
              <circle
                cx="50"
                cy="50"
                r="14"
                fill="none"
                stroke="rgba(2,132,199,0.65)"
                strokeWidth="0.8"
              />
            </svg>

            {loupeColorHex && (
              <div
                data-testid="loupe-color-swatch"
                title={loupeColorName ?? 'لون المحلول'}
                className="absolute bottom-1.5 right-1.5 w-7 h-7 rounded-full border-2 border-white shadow-md ring-1 ring-slate-400/50"
                style={{
                  background: `radial-gradient(circle at 32% 30%, rgba(255,255,255,0.55) 0%, ${loupeColorHex} 48%, ${loupeColorHex} 100%)`,
                }}
              />
            )}
          </div>

          {(loupeColorName || typeof loupeVolumeMl === 'number') && (
            <div className="w-full flex flex-col items-center gap-1">
              {loupeColorName && (
                <div
                  className="w-full flex items-center justify-center gap-1 rounded-lg bg-slate-50 border border-slate-200 px-1.5 py-0.5 text-center"
                  data-testid="loupe-color-readout"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-slate-400/80 shrink-0"
                    style={{ backgroundColor: loupeColorHex ?? '#e0f2fe' }}
                    aria-hidden="true"
                  />
                  <span className="text-[10px] font-bold text-slate-900 leading-tight">
                    {loupeColorName}
                  </span>
                </div>
              )}

              {typeof loupeVolumeMl === 'number' && (
                <div
                  className="w-full flex items-center justify-between rounded-lg bg-sky-50 border border-sky-200 px-2 py-0.5 text-[10.5px]"
                  data-testid="loupe-volume-readout"
                >
                  <span className="font-semibold text-slate-600">V_b</span>
                  <span
                    dir="ltr"
                    className="font-mono tabular-nums font-bold text-[#0284c7]"
                  >
                    {loupeVolumeMl.toFixed(2)} mL
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-center gap-1">
            <button
              type="button"
              onClick={() =>
                setLoupeZoom((z) => Math.max(1.8, +(z - 0.5).toFixed(1)))
              }
              className="p-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200"
              aria-label="تصغير العدسة المكبرة"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <span
              dir="ltr"
              className="text-[10.5px] font-mono tabular-nums text-slate-700 px-1"
            >
              {loupeZoom.toFixed(1)}×
            </span>
            <button
              type="button"
              onClick={() =>
                setLoupeZoom((z) => Math.min(4.5, +(z + 0.5).toFixed(1)))
              }
              className="p-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200"
              aria-label="تكبير العدسة المكبرة"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  LAB_GLASS_CONFIG,
  applyCrystalFresnelShader,
  attachGlassBackSideLayers,
  createCrystalBorosilicateMaterial,
  enhanceUnifiedScaleMaterial,
  tuneUnifiedGlassOrLiquidMaterial,
} from '../utils/labGlassMaterials';

export interface GlbLoadStatus {
  activeCount: number;
  itemsLoaded: number;
  itemsTotal: number;
  progressPct: number;
  loadedBytes: number;
  totalBytes: number;
}

const glbListeners = new Set<(status: GlbLoadStatus) => void>();
let currentGlbStatus: GlbLoadStatus = {
  activeCount: 0,
  itemsLoaded: 0,
  itemsTotal: 0,
  progressPct: 0,
  loadedBytes: 0,
  totalBytes: 0,
};

let glbReqSeq = 0;
const activeByteMap = new Map<string, { loaded: number; total: number }>();

function computeByteProgress(): { pct: number; loadedBytes: number; totalBytes: number } {
  let loadedBytes = 0;
  let totalBytes = 0;
  let sumFraction = 0;
  const count = activeByteMap.size;
  if (count === 0) {
    return { pct: 100, loadedBytes: 0, totalBytes: 0 };
  }
  for (const entry of activeByteMap.values()) {
    loadedBytes += entry.loaded;
    if (entry.total > 0) {
      totalBytes += entry.total;
      sumFraction += Math.min(0.96, entry.loaded / entry.total);
    } else if (entry.loaded > 0) {
      // Smooth asymptotic estimate when gzipped Transfer-Encoding: chunked omits Content-Length
      sumFraction += Math.min(0.94, 1 - Math.exp(-entry.loaded / 1_100_000));
    }
  }
  const itemRatio =
    currentGlbStatus.itemsTotal > 0
      ? currentGlbStatus.itemsLoaded / currentGlbStatus.itemsTotal
      : 0;
  const byteRatio = sumFraction / count;
  const combined = Math.max(itemRatio * 0.92, byteRatio * 0.96);
  const pct = Math.max(4, Math.min(99, Math.round(combined * 100)));
  return { pct, loadedBytes, totalBytes };
}

function notifyGlbListeners() {
  const snapshot = { ...currentGlbStatus };
  for (const listener of glbListeners) {
    listener(snapshot);
  }
}

export function getGlbLoadStatus(): GlbLoadStatus {
  return { ...currentGlbStatus };
}

export function subscribeGlbLoading(listener: (status: GlbLoadStatus) => void): () => void {
  glbListeners.add(listener);
  listener({ ...currentGlbStatus });
  return () => {
    glbListeners.delete(listener);
  };
}

let sharedDracoLoader: DRACOLoader | null = null;
let sharedLoadingManager: THREE.LoadingManager | null = null;

function getSharedLoadingManager(): THREE.LoadingManager {
  if (!sharedLoadingManager) {
    const manager = new THREE.LoadingManager();
    let batchBase = 0;
    manager.onStart = (_url, loaded, total) => {
      batchBase = loaded;
      const batchTotal = Math.max(1, total - batchBase);
      const bp = computeByteProgress();
      currentGlbStatus = {
        activeCount: Math.max(1, total - loaded),
        itemsLoaded: 0,
        itemsTotal: batchTotal,
        progressPct: bp.pct,
        loadedBytes: bp.loadedBytes,
        totalBytes: bp.totalBytes,
      };
      notifyGlbListeners();
    };
    manager.onProgress = (_url, loaded, total) => {
      const batchTotal = Math.max(1, total - batchBase);
      const batchDone = Math.max(0, Math.min(batchTotal, loaded - batchBase));
      const bp = computeByteProgress();
      currentGlbStatus = {
        activeCount: Math.max(0, total - loaded),
        itemsLoaded: batchDone,
        itemsTotal: batchTotal,
        progressPct: Math.max(bp.pct, Math.round((batchDone / batchTotal) * 95)),
        loadedBytes: bp.loadedBytes,
        totalBytes: bp.totalBytes,
      };
      notifyGlbListeners();
    };
    manager.onLoad = () => {
      activeByteMap.clear();
      currentGlbStatus = {
        activeCount: 0,
        itemsLoaded: currentGlbStatus.itemsTotal,
        itemsTotal: currentGlbStatus.itemsTotal,
        progressPct: 100,
        loadedBytes: currentGlbStatus.totalBytes || currentGlbStatus.loadedBytes,
        totalBytes: currentGlbStatus.totalBytes || currentGlbStatus.loadedBytes,
      };
      notifyGlbListeners();
    };
    sharedLoadingManager = manager;
  }
  return sharedLoadingManager;
}

/**
 * Returns a GLTFLoader configured with a local Draco decoder (/draco/)
 * and live byte-level progress reporting so UI overlays display smooth 0%..100% progress.
 */
export function createConfiguredGltfLoader(): GLTFLoader {
  const manager = getSharedLoadingManager();
  if (!sharedDracoLoader) {
    sharedDracoLoader = new DRACOLoader(manager);
    sharedDracoLoader.setDecoderPath('/draco/');
  }
  const loader = new GLTFLoader(manager);
  loader.setDRACOLoader(sharedDracoLoader);

  const origLoad = loader.load.bind(loader);
  loader.load = (url, onLoad, onProgress, onError) => {
    const reqKey = `${url}#${++glbReqSeq}`;
    activeByteMap.set(reqKey, { loaded: 0, total: 0 });
    return origLoad(
      url,
      (gltf) => {
        activeByteMap.delete(reqKey);
        onLoad(gltf);
      },
      (xhr) => {
        if (xhr) {
          activeByteMap.set(reqKey, {
            loaded: xhr.loaded ?? 0,
            total: xhr.lengthComputable ? (xhr.total ?? 0) : 0,
          });
          const bp = computeByteProgress();
          if (currentGlbStatus.activeCount > 0) {
            currentGlbStatus = {
              ...currentGlbStatus,
              progressPct: bp.pct,
              loadedBytes: bp.loadedBytes,
              totalBytes: bp.totalBytes,
            };
            notifyGlbListeners();
          }
        }
        onProgress?.(xhr);
      },
      (err) => {
        activeByteMap.delete(reqKey);
        onError?.(err);
      },
    );
  };

  return loader;
}

/**
 * Clones a MeshPhysicalMaterial / MeshStandardMaterial from a GLB node so per-mesh
 * liquid colors or opacities can mutate independently without affecting siblings.
 */
export function cloneGlbPhysicalMat(
  src: THREE.Material | undefined,
  fallbackHex: number,
): THREE.MeshPhysicalMaterial {
  if (src instanceof THREE.MeshPhysicalMaterial) {
    return src.clone();
  }
  if (src instanceof THREE.MeshStandardMaterial) {
    return new THREE.MeshPhysicalMaterial({
      color: src.color.clone(),
      roughness: src.roughness ?? 0.06,
      metalness: src.metalness ?? 0.0,
      clearcoat: 0.9,
      clearcoatRoughness: 0.04,
      ior: 1.333,
      transparent: true,
      opacity: 0.88,
    });
  }
  return new THREE.MeshPhysicalMaterial({
    color: fallbackHex,
    roughness: 0.06,
    clearcoat: 0.9,
    clearcoatRoughness: 0.04,
    ior: 1.333,
    transparent: true,
    opacity: 0.88,
  });
}

export function applyBorosilicateFresnelShader(
  mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
  baseAlpha: number = LAB_GLASS_CONFIG.glass.centerOpacity,
): void {
  applyCrystalFresnelShader(mat, { baseAlpha, tag: 'borosilicate' });
}

export function createBorosilicateGlassMaterial(
  isSoftwareGl: boolean,
  tintHex: number = LAB_GLASS_CONFIG.glass.tintHex,
): THREE.MeshPhysicalMaterial {
  return createCrystalBorosilicateMaterial(isSoftwareGl, tintHex);
}

/**
 * Tunes Blender-exported glass, liquid, and ice materials for crystal-clear Three.js
 * rendering using the shared Dark-Field Fresnel glassware module.
 */
export function tuneGlbGlassAndLiquidMaterial(
  mat: THREE.Material,
  isSoftwareGl: boolean,
  kind: 'glass' | 'liquid' | 'water' | 'ice' | 'tube',
): void {
  tuneUnifiedGlassOrLiquidMaterial(mat, isSoftwareGl, kind);
}

/**
 * Enhances volumetric graduation scale textures cleanly with #f8fcff markings,
 * anisotropy, depthWrite=false, and polygonOffset.
 */
export function enhanceGlbScaleMaterial(
  mat: THREE.Material,
  maxAnisotropy = 4,
): void {
  enhanceUnifiedScaleMaterial(mat, maxAnisotropy);
}

/**
 * Disposes all geometries, materials, and owned textures inside a loaded GLB scene graph.
 */
export function disposeGlbScene(root: THREE.Object3D): void {
  const disposedMats = new Set<THREE.Material>();
  const disposedGeos = new Set<THREE.BufferGeometry>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (obj.geometry && !disposedGeos.has(obj.geometry)) {
        disposedGeos.add(obj.geometry);
        obj.geometry.dispose();
      }
      const mList = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mList) {
        if (!m || disposedMats.has(m)) continue;
        disposedMats.add(m);
        m.dispose();
      }
    }
  });
}

// ---------------------------------------------------------------------------
// Authentic Sage-Green Backlit 7-Segment LCD Renderer for 3D Bench Instruments
// ---------------------------------------------------------------------------

// Segment bitmask: a(top), b(top-right), c(bot-right), d(bot), e(bot-left), f(top-left), g(mid)
const SEG_MAP: Record<string, number> = {
  '0': 0b1111110,
  '1': 0b0110000,
  '2': 0b1101101,
  '3': 0b1111001,
  '4': 0b0110011,
  '5': 0b1011011,
  '6': 0b1011111,
  '7': 0b1110000,
  '8': 0b1111111,
  '9': 0b1111011,
  '-': 0b0000001,
  ' ': 0b0000000,
};

function drawRoundedBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const r = Math.min(w, h) * 0.45;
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
}

function drawSevenSegmentChar(
  ctx: CanvasRenderingContext2D,
  ch: string,
  x: number,
  y: number,
  w: number,
  h: number,
  onColor: string,
  ghostColor: string,
) {
  const mask = SEG_MAP[ch] ?? 0;
  const t = Math.max(4, w * 0.24);
  const pad = t * 0.3;
  const midY = y + h * 0.5 - t * 0.5;
  const halfH = h * 0.5 - t * 0.62;

  const segs: [number, number, number, number, number][] = [
    // a: top
    [6, x + pad, y, w - 2 * pad, t],
    // b: top-right
    [5, x + w - t, y + pad, t, halfH],
    // c: bot-right
    [4, x + w - t, y + h * 0.5 + pad * 0.4, t, halfH],
    // d: bottom
    [3, x + pad, y + h - t, w - 2 * pad, t],
    // e: bot-left
    [2, x, y + h * 0.5 + pad * 0.4, t, halfH],
    // f: top-left
    [1, x, y + pad, t, halfH],
    // g: middle
    [0, x + pad, midY, w - 2 * pad, t],
  ];

  for (const [bit, sx, sy, sw, sh] of segs) {
    const active = ((mask >> bit) & 1) === 1;
    ctx.fillStyle = active ? onColor : ghostColor;
    drawRoundedBar(ctx, sx, sy, sw, sh);
  }
}

export interface SageLcdHandle {
  texture: THREE.CanvasTexture;
  drawMeter: (opts: {
    topLeft: string;
    topRight: string;
    digits: string; // e.g. "1013" or "12.45"
    unit: string;
    subLine?: string;
  }) => void;
  drawStopwatch: (totalSec: number, running: boolean) => void;
  drawFumeStatus: (flowText: string, statusText: string) => void;
  dispose: () => void;
}

/**
 * Creates a crisp CanvasTexture mimicking the authentic sage-green 7-segment LCD screens
 * designed on the Blender bench instruments (Conductometer, Pressiometer, Stopwatch, Fume Hood).
 */
export function createSageLcdRenderer(
  width = 640,
  height = 250,
  maxAnisotropy = 4,
): SageLcdHandle {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;

  let lastSig = '';

  const paintBase = () => {
    // Dark outer bezel border
    ctx.fillStyle = '#1b261c';
    ctx.fillRect(0, 0, width, height);

    // Subtle radial backlit sage LCD gradient
    const pad = Math.round(Math.min(width, height) * 0.032);
    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      width * 0.08,
      width * 0.5,
      height * 0.5,
      width * 0.65,
    );
    grad.addColorStop(0, '#96af87');
    grad.addColorStop(1, '#7a966d');
    ctx.fillStyle = grad;
    ctx.fillRect(pad, pad, width - pad * 2, height - pad * 2);
  };

  const drawSegmentString = (
    str: string,
    startX: number,
    startY: number,
    digitW: number,
    digitH: number,
    gap: number,
    onColor: string,
    ghostColor: string,
  ) => {
    let cursorX = startX;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (ch === '.') {
        ctx.fillStyle = onColor;
        const r = Math.max(5, digitW * 0.13);
        ctx.beginPath();
        ctx.arc(cursorX + r * 0.9, startY + digitH - r, r, 0, Math.PI * 2);
        ctx.fill();
        cursorX += r * 2.8;
      } else if (ch === ':') {
        ctx.fillStyle = onColor;
        const r = Math.max(5, digitW * 0.12);
        ctx.beginPath();
        ctx.arc(cursorX + r * 1.1, startY + digitH * 0.32, r, 0, Math.PI * 2);
        ctx.arc(cursorX + r * 1.1, startY + digitH * 0.68, r, 0, Math.PI * 2);
        ctx.fill();
        cursorX += r * 3.4;
      } else {
        drawSevenSegmentChar(
          ctx,
          ch,
          cursorX,
          startY,
          digitW,
          digitH,
          onColor,
          ghostColor,
        );
        cursorX += digitW + gap;
      }
    }
  };

  const drawMeter: SageLcdHandle['drawMeter'] = ({
    topLeft,
    topRight,
    digits,
    unit,
    subLine,
  }) => {
    const sig = `M|${topLeft}|${topRight}|${digits}|${unit}|${subLine ?? ''}`;
    if (sig === lastSig) return;
    lastSig = sig;

    paintBase();
    const ink = '#0d1910';
    const ghost = 'rgba(13, 25, 16, 0.10)';

    ctx.fillStyle = ink;
    ctx.font = `700 ${Math.round(height * 0.105)}px "JetBrains Mono", monospace`;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText(topLeft, width * 0.045, height * 0.065);

    ctx.textAlign = 'right';
    ctx.fillText(topRight, width * 0.955, height * 0.065);

    const digitCount = digits.replace(/[.:]/g, '').length || 4;
    const digitH = height * 0.56;
    const digitW = Math.min(width * 0.145, (width * 0.62) / digitCount);
    const gap = digitW * 0.22;
    const totalNumW =
      digitCount * digitW +
      Math.max(0, digitCount - 1) * gap +
      (digits.includes('.') ? digitW * 0.25 : 0);
    const startX = Math.max(width * 0.06, width * 0.72 - totalNumW);
    const startY = height * 0.23;

    drawSegmentString(digits, startX, startY, digitW, digitH, gap, ink, ghost);

    ctx.fillStyle = ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.font = `700 ${Math.round(height * 0.15)}px "JetBrains Mono", monospace`;
    ctx.fillText(unit, startX + totalNumW + width * 0.02, startY + digitH);

    if (subLine) {
      ctx.font = `600 ${Math.round(height * 0.088)}px "JetBrains Mono", monospace`;
      ctx.fillStyle = 'rgba(13, 25, 16, 0.78)';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(subLine, width * 0.045, height * 0.945);
    }

    texture.needsUpdate = true;
  };

  const drawStopwatch: SageLcdHandle['drawStopwatch'] = (totalSec, running) => {
    const clamped = Math.max(0, totalSec);
    const mins = Math.floor(clamped / 60);
    const secs = Math.floor(clamped % 60);
    const tenths = Math.floor((clamped * 10) % 10);
    const text = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
    const sig = `SW|${text}|${running ? 1 : 0}`;
    if (sig === lastSig) return;
    lastSig = sig;

    paintBase();
    const ink = '#0d1910';
    const ghost = 'rgba(13, 25, 16, 0.10)';

    ctx.fillStyle = ink;
    ctx.font = `700 ${Math.round(height * 0.105)}px "JetBrains Mono", monospace`;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText(running ? 'RUN' : 'READY', width * 0.045, height * 0.065);
    ctx.textAlign = 'right';
    ctx.fillText('CHRONO', width * 0.955, height * 0.065);

    const digitH = height * 0.56;
    const digitW = width * 0.115;
    const gap = digitW * 0.18;
    drawSegmentString(
      text,
      width * 0.075,
      height * 0.25,
      digitW,
      digitH,
      gap,
      ink,
      ghost,
    );

    ctx.fillStyle = ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.font = `700 ${Math.round(height * 0.16)}px "JetBrains Mono", monospace`;
    ctx.fillText('s', width * 0.875, height * 0.82);

    texture.needsUpdate = true;
  };

  const drawFumeStatus: SageLcdHandle['drawFumeStatus'] = (flowText, statusText) => {
    const sig = `FM|${flowText}|${statusText}`;
    if (sig === lastSig) return;
    lastSig = sig;

    ctx.fillStyle = '#062019';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, width - 8, height - 8);

    ctx.fillStyle = '#34d399';
    ctx.font = `700 ${Math.round(height * 0.34)}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(flowText, width * 0.5, height * 0.38);

    ctx.fillStyle = '#a7f3d0';
    ctx.font = `600 ${Math.round(height * 0.22)}px monospace`;
    ctx.fillText(statusText, width * 0.5, height * 0.75);

    texture.needsUpdate = true;
  };

  return {
    texture,
    drawMeter,
    drawStopwatch,
    drawFumeStatus,
    dispose: () => {
      texture.dispose();
    },
  };
}

export interface ReactantBeakerHandle {
  group: THREE.Group;
  liqMat: THREE.MeshPhysicalMaterial;
  setFill: (frac: number) => void;
  setColor: (hex: number) => void;
  setHighlight: (on: boolean, hex?: number) => void;
  setLabelVisible: (visible: boolean) => void;
  setOpacity: (alpha: number) => void;
  dispose: () => void;
}

/**
 * Builds a photorealistic Fresnel-glass 50-100 mL reactant beaker with liquid column,
 * meniscus disc, high-contrast graduation band, and toggleable hi-res formula label.
 */
export function createLabeledReactantBeaker(opts: {
  radius?: number;
  height?: number;
  liquidColor: number;
  liquidOpacity?: number;
  liquidFill?: number;
  formulaText: string;
  subText: string;
  accentHex?: string;
  isSoftwareGl: boolean;
  maxAnisotropy?: number;
  userData?: Record<string, unknown>;
}): ReactantBeakerHandle {
  const r = opts.radius ?? 0.022;
  const h = opts.height ?? 0.062;
  const initialFill = Math.max(0, Math.min(0.88, opts.liquidFill ?? 0.62));
  const accentHex = opts.accentHex ?? '#0284c7';
  const aniso = opts.maxAnisotropy ?? 4;
  const { renderOrder } = LAB_GLASS_CONFIG;

  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  const glassMat = track(createCrystalBorosilicateMaterial(opts.isSoftwareGl));
  const glassEdgeMat = track(
    createCrystalBorosilicateMaterial(opts.isSoftwareGl, 0xdff4ff, opts.isSoftwareGl ? 0.16 : 0.14),
  );

  const glassWallGeo = track(new THREE.CylinderGeometry(r, r * 0.96, h, 32, 1, true));
  const glassWall = new THREE.Mesh(glassWallGeo, glassMat);
  glassWall.position.y = h * 0.5;
  glassWall.renderOrder = renderOrder.GLASS;

  const glassRimGeo = track(new THREE.TorusGeometry(r, 0.002, 14, 32));
  const glassRim = new THREE.Mesh(glassRimGeo, glassEdgeMat);
  glassRim.rotation.x = Math.PI / 2;
  glassRim.position.y = h;
  glassRim.renderOrder = renderOrder.GLASS;

  const glassBaseGeo = track(new THREE.CylinderGeometry(r * 0.96, r * 0.96, 0.0045, 32));
  const glassBase = new THREE.Mesh(glassBaseGeo, glassEdgeMat);
  glassBase.position.y = 0.0022;
  glassBase.renderOrder = renderOrder.GLASS;

  attachGlassBackSideLayers([glassWall, glassRim, glassBase], opts.isSoftwareGl);

  // Volumetric graduation ticks etched cleanly onto the front-right glass face
  const gradCanvas = document.createElement('canvas');
  gradCanvas.width = 128;
  gradCanvas.height = 256;
  const gCtx = gradCanvas.getContext('2d');
  if (gCtx) {
    gCtx.clearRect(0, 0, 128, 256);
    for (let i = 1; i <= 5; i++) {
      const y = 232 - i * 38;
      gCtx.strokeStyle = 'rgba(10, 22, 40, 0.82)';
      gCtx.lineWidth = 4;
      gCtx.beginPath();
      gCtx.moveTo(28, y);
      gCtx.lineTo(i % 2 === 0 ? 74 : 58, y);
      gCtx.stroke();
      gCtx.strokeStyle = '#f8fcff';
      gCtx.lineWidth = 2.2;
      gCtx.stroke();
    }
  }
  const gradTex = track(new THREE.CanvasTexture(gradCanvas));
  gradTex.colorSpace = THREE.SRGBColorSpace;
  gradTex.anisotropy = aniso;
  const gradMat = track(
    new THREE.MeshBasicMaterial({
      map: gradTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const gradGeo = track(
    new THREE.CylinderGeometry(
      r * 1.015,
      r * 0.985,
      h * 0.78,
      20,
      1,
      true,
      Math.PI * 0.34,
      Math.PI * 0.28,
    ),
  );
  const gradMesh = new THREE.Mesh(gradGeo, gradMat);
  gradMesh.position.y = h * 0.44;
  gradMesh.renderOrder = renderOrder.SCALES_AND_LABELS;

  const baseLiqOpacity = opts.liquidOpacity ?? (opts.isSoftwareGl ? 0.58 : 0.62);
  const liqH = h * 0.85;
  const liqMat = track(
    new THREE.MeshPhysicalMaterial({
      color: opts.liquidColor,
      transparent: true,
      opacity: baseLiqOpacity,
      roughness: 0.06,
      metalness: 0.0,
      ior: 1.333,
      clearcoat: 0.78,
      envMapIntensity: 0.7,
    }),
  );
  const liqGeo = track(new THREE.CylinderGeometry(r * 0.91, r * 0.88, liqH, 24));
  liqGeo.translate(0, liqH * 0.5, 0);
  const liqMesh = new THREE.Mesh(liqGeo, liqMat);
  liqMesh.position.y = 0.0025;
  liqMesh.scale.y = Math.max(0.02, initialFill);
  liqMesh.visible = initialFill > 0.01;
  liqMesh.renderOrder = renderOrder.LIQUID;

  const baseMenOpacity = Math.min(0.88, baseLiqOpacity + 0.16);
  const menMat = track(liqMat.clone());
  menMat.opacity = baseMenOpacity;
  const menGeo = track(new THREE.CircleGeometry(r * 0.91, 24));
  const menMesh = new THREE.Mesh(menGeo, menMat);
  menMesh.rotation.x = -Math.PI / 2;
  menMesh.position.y = 0.0025 + liqH * initialFill + 0.0005;
  menMesh.visible = initialFill > 0.01;
  menMesh.renderOrder = renderOrder.ICE_AND_MENISCUS;

  // Crisp hi-res curved label canvas (512x256) toggleable via top "إظهار التسميات"
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(248, 250, 252, 0.98)';
    ctx.fillRect(8, 8, 496, 240);
    ctx.fillStyle = accentHex;
    ctx.fillRect(8, 8, 496, 36);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 496, 240);
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 68px "Cairo", "Tajawal", sans-serif';
    ctx.fillText(opts.formulaText, 256, 114);
    ctx.fillStyle = '#1e293b';
    ctx.font = '600 42px "Cairo", "Tajawal", sans-serif';
    ctx.fillText(opts.subText, 256, 194);
  }
  const labelTex = track(new THREE.CanvasTexture(canvas));
  labelTex.colorSpace = THREE.SRGBColorSpace;
  labelTex.anisotropy = aniso;
  const labelMat = track(
    new THREE.MeshBasicMaterial({
      map: labelTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const labelGeo = track(
    new THREE.CylinderGeometry(
      r * 1.028,
      r * 1.012,
      h * 0.42,
      24,
      1,
      true,
      -Math.PI * 0.34,
      Math.PI * 0.68,
    ),
  );
  const labelMesh = new THREE.Mesh(labelGeo, labelMat);
  labelMesh.position.y = h * 0.56;
  labelMesh.renderOrder = renderOrder.SCALES_AND_LABELS;

  // Interactive highlight base ring
  const ringMat = track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(accentHex),
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
    }),
  );
  const ringGeo = track(new THREE.RingGeometry(r * 1.12, r * 1.38, 28));
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = 0.0012;

  group.add(glassBase, liqMesh, menMesh, glassWall, glassRim, gradMesh, labelMesh, ringMesh);

  if (opts.userData) {
    group.traverse((c) => {
      c.userData = { ...c.userData, ...opts.userData };
    });
  }

  let currentFade = 1;
  let currentFill = initialFill;

  return {
    group,
    liqMat,
    setFill: (frac: number) => {
      const f = Math.max(0, Math.min(0.92, frac));
      currentFill = f;
      liqMesh.visible = f > 0.015;
      menMesh.visible = f > 0.015;
      liqMesh.scale.y = Math.max(0.02, f);
      menMesh.position.y = 0.0025 + liqH * f + 0.0005;
    },
    setColor: (hex: number) => {
      liqMat.color.setHex(hex);
      menMat.color.setHex(hex);
    },
    setHighlight: (on: boolean, hex?: number) => {
      ringMesh.visible = on;
      if (hex !== undefined) ringMat.color.setHex(hex);
    },
    setLabelVisible: (visible: boolean) => {
      labelMesh.visible = visible;
    },
    setOpacity: (alpha: number) => {
      const a = Math.max(0, Math.min(1, alpha));
      if (Math.abs(a - currentFade) < 0.01) return;
      currentFade = a;
      group.visible = a > 0.02;
      glassMat.opacity = (opts.isSoftwareGl ? 0.11 : 0.09) * a;
      glassEdgeMat.opacity = (opts.isSoftwareGl ? 0.16 : 0.14) * a;
      liqMat.opacity = baseLiqOpacity * a;
      menMat.opacity = baseMenOpacity * a;
      gradMat.opacity = a;
      labelMat.opacity = a;
      ringMat.opacity = 0.75 * a;
      liqMesh.visible = a > 0.02 && currentFill > 0.015;
      menMesh.visible = a > 0.02 && currentFill > 0.015;
    },
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

export interface WatchGlassMgHandle {
  group: THREE.Group;
  setMgPresent: (present: boolean) => void;
  setHighlight: (on: boolean) => void;
  dispose: () => void;
}

/**
 * Builds a borosilicate concave watch glass holding a coiled metallic Mg(s) ribbon strip.
 */
export function createWatchGlassWithMgRibbon(
  isSoftwareGl: boolean,
  userData?: Record<string, unknown>,
): WatchGlassMgHandle {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  const glassMat = track(createBorosilicateGlassMaterial(isSoftwareGl));
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const rad = t * 0.027;
    const y = 0.0015 + Math.pow(t, 2) * 0.0065;
    pts.push(new THREE.Vector2(rad, y));
  }
  const dishGeo = track(new THREE.LatheGeometry(pts, 28));
  const dishMesh = new THREE.Mesh(dishGeo, glassMat);
  dishMesh.renderOrder = 10;

  // Metallic Magnesium Ribbon (bright brushed silver-gray coiled strip)
  const mgMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd1d5db,
      metalness: 0.9,
      roughness: 0.24,
      emissive: 0x374151,
      emissiveIntensity: 0.14,
    }),
  );
  const mgCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.013, 0.0055, -0.004),
    new THREE.Vector3(-0.005, 0.0045, 0.007),
    new THREE.Vector3(0.004, 0.0042, -0.006),
    new THREE.Vector3(0.013, 0.0056, 0.004),
  ]);
  const mgGeo = track(new THREE.TubeGeometry(mgCurve, 22, 0.0022, 6, false));
  const mgMesh = new THREE.Mesh(mgGeo, mgMat);
  mgMesh.scale.set(1, 0.42, 1.35);

  const ringMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
    }),
  );
  const ringGeo = track(new THREE.RingGeometry(0.028, 0.034, 28));
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = 0.001;

  // Small tag on front edge of watch glass
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(2, 2, 188, 60);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 188, 60);
    ctx.fillStyle = '#fef3c7';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 26px "Cairo", "Tajawal", sans-serif';
    ctx.fillText('Mg(s) صلب', 96, 33);
  }
  const tagTex = track(new THREE.CanvasTexture(canvas));
  tagTex.colorSpace = THREE.SRGBColorSpace;
  const tagMat = track(new THREE.MeshBasicMaterial({ map: tagTex }));
  const tagGeo = track(new THREE.PlaneGeometry(0.044, 0.015));
  const tagMesh = new THREE.Mesh(tagGeo, tagMat);
  tagMesh.position.set(0, 0.009, 0.034);
  tagMesh.rotation.x = -0.45;

  group.add(dishMesh, mgMesh, ringMesh, tagMesh);

  if (userData) {
    group.traverse((c) => {
      c.userData = { ...c.userData, ...userData };
    });
  }

  return {
    group,
    setMgPresent: (present: boolean) => {
      mgMesh.visible = present;
    },
    setHighlight: (on: boolean) => {
      ringMesh.visible = on;
    },
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

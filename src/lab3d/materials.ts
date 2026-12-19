import * as THREE from 'three';
import { applyBorosilicateFresnelShader } from './glbLoader';

export interface LabMaterialLibrary {
  isSoftwareGl: boolean;
  glass: THREE.MeshPhysicalMaterial;
  amberGlass: THREE.MeshPhysicalMaterial;
  glassRim: THREE.MeshPhysicalMaterial;
  opticalGlass: THREE.MeshPhysicalMaterial;
  darkSteel: THREE.MeshStandardMaterial;
  brushedSteel: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  copper: THREE.MeshStandardMaterial;
  teflonWhite: THREE.MeshStandardMaterial;
  ceramicWhite: THREE.MeshStandardMaterial;
  matteBlack: THREE.MeshStandardMaterial;
  anodizedBlue: THREE.MeshStandardMaterial;
  standBlue: THREE.MeshStandardMaterial;
  stirrerTeal: THREE.MeshPhysicalMaterial;
  stirrerPlateWhite: THREE.MeshStandardMaterial;
  walnutWood: THREE.MeshStandardMaterial;
  benchEdgeBlack: THREE.MeshPhysicalMaterial;
  valveBlue: THREE.MeshStandardMaterial;
  valveOrange: THREE.MeshStandardMaterial;
  ledGreen: THREE.MeshBasicMaterial;
  ledOrange: THREE.MeshBasicMaterial;
  benchSurface: THREE.MeshPhysicalMaterial;
  contactShadowTexture: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Deterministic PRNG for repeatable procedural wood grain & pore noise.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates high-resolution (1024x1024) procedural Dark Walnut laboratory benchtop textures:
 * - Albedo map in chocolate/mahogany walnut tones (#3e2723, #4e342e, #2c1810)
 * - Matching BumpMap for wood pores, cathedral fibers & plank joints
 * - Matching RoughnessMap for natural satin varnish sheen variation
 */
function createDarkWalnutBenchTextures(maxAnisotropy: number): {
  colorMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const rand = mulberry32(202607);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  // Rich Dark Walnut base gradient (#2c1810 -> #3e2723 -> #4e342e)
  const baseGrad = cCtx.createLinearGradient(0, 0, size, size);
  baseGrad.addColorStop(0.0, '#3e2723');
  baseGrad.addColorStop(0.45, '#4e342e');
  baseGrad.addColorStop(0.8, '#362019');
  baseGrad.addColorStop(1.0, '#2c1810');
  cCtx.fillStyle = baseGrad;
  cCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Base roughness value (~0.92 of roughness=0.35 -> ~0.32 satin varnish)
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, size, size);

  // Natural Dark Walnut butcher-block planks (6 planks)
  const plankCount = 6;
  const plankH = size / plankCount;
  const plankPalettes = [
    { tint: 'rgba(78, 52, 46, 0.34)', rough: 'rgba(218, 218, 218, 0.35)' },
    { tint: 'rgba(44, 24, 16, 0.36)', rough: 'rgba(232, 232, 232, 0.35)' },
    { tint: 'rgba(62, 39, 35, 0.28)', rough: 'rgba(210, 210, 210, 0.35)' },
    { tint: 'rgba(84, 56, 48, 0.26)', rough: 'rgba(224, 224, 224, 0.35)' },
    { tint: 'rgba(40, 22, 15, 0.32)', rough: 'rgba(236, 236, 236, 0.35)' },
    { tint: 'rgba(68, 43, 36, 0.30)', rough: 'rgba(215, 215, 215, 0.35)' },
  ];

  for (let p = 0; p < plankCount; p++) {
    const py = p * plankH;
    const pal = plankPalettes[p % plankPalettes.length];
    cCtx.fillStyle = pal.tint;
    cCtx.fillRect(0, py, size, plankH);
    rCtx.fillStyle = pal.rough;
    rCtx.fillRect(0, py, size, plankH);

    // Subtle organic wood grain & cathedral ring waves per plank
    const phaseShift = rand() * 12;
    const heartCenterY = py + plankH * (0.35 + rand() * 0.3);
    for (let g = 0; g < 36; g++) {
      const localY = py + (g / 36) * plankH;
      const distFromHeart = Math.abs(localY - heartCenterY) / plankH;
      const freq = 0.008 + rand() * 0.006;
      const amp = 4.5 + distFromHeart * 9.0;

      cCtx.beginPath();
      bCtx.beginPath();
      rCtx.beginPath();

      for (let x = 0; x <= size; x += 16) {
        const wave =
          Math.sin(x * freq + g * 0.48 + phaseShift) * amp +
          Math.cos(x * 0.023 + g * 0.92 + phaseShift) * 2.2;
        const yPos = Math.max(py + 2, Math.min(py + plankH - 2, localY + wave));
        if (x === 0) {
          cCtx.moveTo(x, yPos);
          bCtx.moveTo(x, yPos);
          rCtx.moveTo(x, yPos);
        } else {
          cCtx.lineTo(x, yPos);
          bCtx.lineTo(x, yPos);
          rCtx.lineTo(x, yPos);
        }
      }

      const isDarkVein = g % 3 === 0;
      const isWarmHighlight = g % 5 === 1;
      cCtx.strokeStyle = isDarkVein
        ? 'rgba(44, 24, 16, 0.38)'
        : isWarmHighlight
          ? 'rgba(93, 64, 55, 0.28)'
          : 'rgba(62, 39, 35, 0.22)';
      cCtx.lineWidth = isDarkVein ? 1.8 : 1.1;
      cCtx.stroke();

      bCtx.strokeStyle = isDarkVein ? 'rgba(96, 96, 96, 0.38)' : 'rgba(150, 150, 150, 0.24)';
      bCtx.lineWidth = isDarkVein ? 1.5 : 1.0;
      bCtx.stroke();

      rCtx.strokeStyle = isDarkVein ? 'rgba(248, 248, 248, 0.36)' : 'rgba(195, 195, 195, 0.28)';
      rCtx.lineWidth = isDarkVein ? 1.6 : 1.0;
      rCtx.stroke();
    }

    // Crisp recessed plank seam
    if (p > 0) {
      cCtx.strokeStyle = 'rgba(24, 13, 8, 0.72)';
      cCtx.lineWidth = 2.4;
      cCtx.beginPath();
      cCtx.moveTo(0, py);
      cCtx.lineTo(size, py);
      cCtx.stroke();

      bCtx.strokeStyle = 'rgba(48, 48, 48, 0.85)';
      bCtx.lineWidth = 2.4;
      bCtx.beginPath();
      bCtx.moveTo(0, py);
      bCtx.lineTo(size, py);
      bCtx.stroke();

      rCtx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
      rCtx.lineWidth = 2.4;
      rCtx.beginPath();
      rCtx.moveTo(0, py);
      rCtx.lineTo(size, py);
      rCtx.stroke();
    }
  }

  // Fine walnut open-pore streaks for authentic tactile micro-relief
  for (let i = 0; i < 3200; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const len = 8 + rand() * 24;
    const darkPore = rand() > 0.35;

    cCtx.fillStyle = darkPore
      ? 'rgba(32, 16, 10, 0.24)'
      : 'rgba(109, 76, 65, 0.16)';
    cCtx.fillRect(px, py, len, 1.3);

    bCtx.fillStyle = darkPore
      ? 'rgba(98, 98, 98, 0.45)'
      : 'rgba(148, 148, 148, 0.30)';
    bCtx.fillRect(px, py, len, 1.2);

    rCtx.fillStyle = darkPore
      ? 'rgba(252, 252, 252, 0.42)'
      : 'rgba(188, 188, 188, 0.28)';
    rCtx.fillRect(px, py, len, 1.2);
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(2.5, 1.5);
  colorMap.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2.5, 1.5);
  bumpMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2.5, 1.5);
  roughnessMap.anisotropy = maxAnisotropy;

  return { colorMap, bumpMap, roughnessMap };
}

/**
 * Generates a soft radial contact shadow texture for grounding lab equipment.
 */
function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.08,
    size / 2,
    size / 2,
    size * 0.48,
  );
  grad.addColorStop(0, 'rgba(10, 8, 8, 0.56)');
  grad.addColorStop(0.55, 'rgba(10, 8, 8, 0.24)');
  grad.addColorStop(1, 'rgba(10, 8, 8, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Creates crisp etched volumetric graduation markings for burettes, beakers, and cylinders.
 */
export function createGraduationTexture(
  maxAnisotropy: number,
  maxLabel = 100,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 512);

  ctx.font = '600 18px monospace';

  const ticks = 20;
  for (let i = 1; i < ticks; i++) {
    const y = 460 - (i / ticks) * 400;
    const isMajor = i % 4 === 0;
    const xEnd = isMajor ? 148 : 124;

    ctx.strokeStyle = 'rgba(248, 250, 252, 0.82)';
    ctx.lineWidth = isMajor ? 2.4 : 1.4;
    ctx.beginPath();
    ctx.moveTo(96, y);
    ctx.lineTo(xEnd, y);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(96, y + 1);
    ctx.lineTo(xEnd, y + 1);
    ctx.stroke();

    if (isMajor) {
      const val = Math.round((i / ticks) * maxLabel);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
      ctx.fillText(`${val}`, 157, y + 7);
      ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
      ctx.fillText(`${val}`, 156, y + 6);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Creates a circular graduated protractor texture for the 1AS Optical Bench.
 */
export function createProtractorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.46;

  ctx.fillStyle = '#2b333d';
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 12, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.setLineDash([8, 6]);
  ctx.strokeStyle = '#93c5fd';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, cy - radius);
  ctx.lineTo(cx, cy + radius);
  ctx.stroke();

  ctx.setLineDash([]);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - radius, cy);
  ctx.lineTo(cx + radius, cy);
  ctx.stroke();

  for (let deg = 0; deg < 360; deg += 5) {
    const rad = (deg * Math.PI) / 180;
    const isMajor = deg % 15 === 0;
    const rIn = isMajor ? radius - 22 : radius - 11;
    ctx.strokeStyle = isMajor ? '#f1f5f9' : '#94a3b8';
    ctx.lineWidth = isMajor ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.sin(rad) * rIn, cy - Math.cos(rad) * rIn);
    ctx.lineTo(cx + Math.sin(rad) * radius, cy - Math.cos(rad) * radius);
    ctx.stroke();

    if (deg % 30 === 0) {
      const displayDeg =
        deg <= 90
          ? deg
          : deg <= 180
            ? 180 - deg
            : deg <= 270
              ? deg - 180
              : 360 - deg;
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '600 18px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const rTxt = radius - 38;
      ctx.fillText(
        `${displayDeg}°`,
        cx + Math.sin(rad) * rTxt,
        cy - Math.cos(rad) * rTxt,
      );
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Shared Photorealistic PBR Material Library:
 * - Optical borosilicate glass (transmission 0.94, ior 1.5, roughness 0.03, clearcoat 1.0)
 * - Chrome / brushed stainless steel (metalness 0.88, roughness 0.18)
 * - Dark walnut lab benchtop (1024x1024 albedo, bumpMap, roughnessMap, roughness 0.35, clearcoat 0.3)
 * - Ebonized black rubber bench edge trim (#1c1917)
 * - Physical polymers, ceramics, brass & copper
 */
export function createLabMaterialLibrary(
  isSoftwareGl: boolean,
  maxAnisotropy: number,
): LabMaterialLibrary {
  const { colorMap, bumpMap, roughnessMap } = createDarkWalnutBenchTextures(maxAnisotropy);
  const contactShadowTexture = createContactShadowTexture();

  const glass = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0.0,
    roughness: 0.03,
    reflectivity: 1.0,
    transmission: isSoftwareGl ? 0 : 0.94,
    ior: 1.5,
    thickness: 0.22,
    attenuationColor: new THREE.Color(0xf0f9ff),
    attenuationDistance: 2.5,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    transparent: true,
    opacity: isSoftwareGl ? 0.28 : 1.0,
    depthWrite: false,
    envMapIntensity: 2.8,
    side: THREE.FrontSide,
  });
  applyBorosilicateFresnelShader(glass, isSoftwareGl ? 0.12 : 0.08);

  const amberGlass = new THREE.MeshPhysicalMaterial({
    color: 0xb45309,
    attenuationColor: new THREE.Color(0x78350f),
    attenuationDistance: 0.55,
    metalness: 0.0,
    roughness: 0.05,
    reflectivity: 1.0,
    transmission: isSoftwareGl ? 0 : 0.68,
    ior: 1.5,
    thickness: 0.28,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    transparent: true,
    opacity: isSoftwareGl ? 0.82 : 1.0,
    envMapIntensity: 2.1,
  });

  const glassRim = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc,
    metalness: 0.0,
    roughness: 0.03,
    reflectivity: 1.0,
    ior: 1.5,
    thickness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    transparent: true,
    opacity: 0.48,
    envMapIntensity: 2.6,
  });

  const opticalGlass = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0.0,
    roughness: 0.03,
    reflectivity: 1.0,
    transmission: isSoftwareGl ? 0 : 0.94,
    ior: 1.5,
    thickness: 0.48,
    attenuationColor: new THREE.Color(0xeef6ff),
    attenuationDistance: 3.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    transparent: true,
    opacity: isSoftwareGl ? 0.34 : 1.0,
    depthWrite: false,
    envMapIntensity: 2.8,
    side: THREE.FrontSide,
  });
  applyBorosilicateFresnelShader(glass, isSoftwareGl ? 0.12 : 0.08);

  const darkSteel = new THREE.MeshStandardMaterial({
    color: 0x2b3440,
    metalness: 0.62,
    roughness: 0.36,
    envMapIntensity: 1.15,
  });

  const brushedSteel = new THREE.MeshStandardMaterial({
    color: 0xd8dee6,
    metalness: 0.88,
    roughness: 0.18,
    envMapIntensity: 1.4,
  });

  const brass = new THREE.MeshStandardMaterial({
    color: 0xd49b38,
    metalness: 0.84,
    roughness: 0.22,
    envMapIntensity: 1.3,
  });

  const copper = new THREE.MeshStandardMaterial({
    color: 0xc87040,
    metalness: 0.86,
    roughness: 0.22,
    envMapIntensity: 1.3,
  });

  const teflonWhite = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.32,
    metalness: 0.02,
  });

  const ceramicWhite = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.16,
    metalness: 0.04,
  });

  const matteBlack = new THREE.MeshStandardMaterial({
    color: 0x1c1917,
    roughness: 0.62,
    metalness: 0.08,
  });

  const anodizedBlue = new THREE.MeshStandardMaterial({
    color: 0x1d4ed8,
    roughness: 0.28,
    metalness: 0.68,
    envMapIntensity: 1.2,
  });

  const standBlue = new THREE.MeshStandardMaterial({
    color: 0x1e3a8a,
    roughness: 0.34,
    metalness: 0.45,
    envMapIntensity: 1.15,
  });

  const stirrerTeal = new THREE.MeshPhysicalMaterial({
    color: 0x0f766e,
    roughness: 0.32,
    metalness: 0.12,
    clearcoat: 0.35,
    clearcoatRoughness: 0.2,
  });

  const stirrerPlateWhite = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.22,
    metalness: 0.06,
  });

  const walnutWood = new THREE.MeshStandardMaterial({
    color: 0x3e2723,
    roughness: 0.42,
    metalness: 0.04,
  });

  const benchEdgeBlack = new THREE.MeshPhysicalMaterial({
    color: 0x1c1917,
    roughness: 0.48,
    metalness: 0.06,
    clearcoat: 0.15,
    clearcoatRoughness: 0.38,
  });

  const valveBlue = new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    roughness: 0.28,
    metalness: 0.08,
  });

  const valveOrange = new THREE.MeshStandardMaterial({
    color: 0xea580c,
    roughness: 0.28,
    metalness: 0.08,
  });

  const ledGreen = new THREE.MeshBasicMaterial({ color: 0x22c55e });
  const ledOrange = new THREE.MeshBasicMaterial({ color: 0xf97316 });

  const benchSurface = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: colorMap,
    bumpMap,
    bumpScale: 0.009,
    roughnessMap,
    roughness: 0.35,
    clearcoat: 0.3,
    clearcoatRoughness: 0.22,
    metalness: 0.04,
    envMapIntensity: 1.05,
  });

  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTexture,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });
  contactShadowMaterialCache.set(contactShadowTexture, contactShadowMat);

  return {
    isSoftwareGl,
    glass,
    amberGlass,
    glassRim,
    opticalGlass,
    darkSteel,
    brushedSteel,
    brass,
    copper,
    teflonWhite,
    ceramicWhite,
    matteBlack,
    anodizedBlue,
    standBlue,
    stirrerTeal,
    stirrerPlateWhite,
    walnutWood,
    benchEdgeBlack,
    valveBlue,
    valveOrange,
    ledGreen,
    ledOrange,
    benchSurface,
    contactShadowTexture,
    dispose: () => {
      contactShadowMat.dispose();
      contactShadowMaterialCache.delete(contactShadowTexture);
      colorMap.dispose();
      bumpMap.dispose();
      roughnessMap.dispose();
      contactShadowTexture.dispose();
      glass.dispose();
      amberGlass.dispose();
      glassRim.dispose();
      opticalGlass.dispose();
      darkSteel.dispose();
      brushedSteel.dispose();
      brass.dispose();
      copper.dispose();
      teflonWhite.dispose();
      ceramicWhite.dispose();
      matteBlack.dispose();
      anodizedBlue.dispose();
      standBlue.dispose();
      stirrerTeal.dispose();
      stirrerPlateWhite.dispose();
      walnutWood.dispose();
      benchEdgeBlack.dispose();
      valveBlue.dispose();
      valveOrange.dispose();
      ledGreen.dispose();
      ledOrange.dispose();
      benchSurface.dispose();
    },
  };
}

const contactShadowMaterialCache = new WeakMap<
  THREE.CanvasTexture,
  THREE.MeshBasicMaterial
>();

/**
 * Helper to create a grounded soft contact shadow circle on the lab table.
 * Reuses the shared MeshBasicMaterial tied to the given shadow texture to prevent WebGL leaks.
 */
export function makeContactShadow(
  texture: THREE.CanvasTexture,
  radius: number,
  x = 0,
  z = 0,
): THREE.Mesh {
  let mat = contactShadowMaterialCache.get(texture);
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    contactShadowMaterialCache.set(texture, mat);
  }
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 24), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, 0.012, z);
  return mesh;
}

/**
 * Disposes all geometries (Mesh, Line, Points), ArrowHelpers, and tracked disposables inside an apparatus root.
 */
export function disposeApparatusTree(
  root: THREE.Object3D,
  disposables: { dispose: () => void }[],
): void {
  root.traverse((child) => {
    if (child instanceof THREE.ArrowHelper) {
      child.dispose();
    } else if (
      child instanceof THREE.Mesh ||
      child instanceof THREE.Line ||
      child instanceof THREE.Points
    ) {
      child.geometry?.dispose();
    }
  });
  for (let i = 0; i < disposables.length; i++) {
    disposables[i].dispose();
  }
}

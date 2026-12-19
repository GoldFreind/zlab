import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/**
 * Shared configuration constants for Dark-Field PMREM reflections, crystal Fresnel glass,
 * ice crystals, silicone tubing, and high-contrast volumetric glassware graduations.
 */
export const LAB_GLASS_CONFIG = {
  renderOrder: {
    OPAQUE: 1,
    LIQUID: 2,
    ICE_AND_MENISCUS: 3,
    GLASS: 4,
    SCALES_AND_LABELS: 5,
  },
  glass: {
    centerOpacity: 0.09,
    softwareGlOpacity: 0.11,
    fresnelExponent: 2.8,
    outerRimExponent: 4.6,
    edgeMaxAlpha: 0.82,
    backSideOpacity: 0.06,
    roughness: 0.035,
    metalness: 0.0,
    ior: 1.52,
    reflectivity: 1.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    envMapIntensity: 2.75,
    softwareEnvMapIntensity: 1.85,
    tintHex: 0xf0f9ff,
    rimColorVec: [0.875, 0.957, 1.0] as const, // #dff4ff
  },
  ice: {
    colorHex: 0xe6f7ff,
    opacity: 0.62,
    softwareGlOpacity: 0.66,
    roughness: 0.04,
    ior: 1.31,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 2.4,
    fresnelExponent: 2.5,
  },
  tube: {
    colorHex: 0xe6f2fa,
    opacity: 0.46,
    softwareGlOpacity: 0.5,
    roughness: 0.2,
    ior: 1.44,
    clearcoat: 0.65,
    envMapIntensity: 1.6,
    fresnelExponent: 2.6,
  },
  scales: {
    colorHex: 0xf8fcff,
    emissiveHex: 0xf8fcff,
    emissiveIntensity: 0.42,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  },
  pmrem: {
    sideStripLuminance: [4.2, 4.4, 4.8] as const,
    frontSideStripLuminance: [3.4, 3.8, 4.5] as const,
    topStripLuminance: [2.4, 2.5, 2.7] as const,
    darkBaffleLuminance: [0.04, 0.06, 0.1] as const,
    blurSigma: 0.02,
    environmentIntensity: 1.15,
  },
} as const;

export const GLASS_MATERIAL_NAMES = new Set([
  'Borosilicate_Glass',
  'Burette_Glass_Mat',
  'Starch_Bottle_Glass',
  'Ice_Bottle_Glass',
  'Cell_Glass_Tint',
]);

export const SCALE_MATERIAL_NAMES = new Set([
  'Burette_Scale_Mat',
  'Beaker_Scale_Mat',
  'Flask_Scale_Mat',
  'Cylinder_Scale_Mat',
  'Gas_Cylinder_Scale_Mat',
]);

export const TUBE_MATERIAL_NAMES = new Set([
  'Silicone_Tube',
  'Pressure_Tube_Mat',
]);

/**
 * Builds a Dark-Field studio PMREM environment combining a grounded RoomEnvironment
 * with dark contrast panels, 4 crisp vertical high-luminance specular strips (lateral +
 * front-lateral), and a soft overhead diffuser so cylindrical glassware exhibits sharp
 * vertical highlights and luminous Fresnel silhouettes.
 */
export function createDarkFieldGlassEnvironment(
  renderer: THREE.WebGLRenderer,
): THREE.WebGLRenderTarget {
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envScene = new RoomEnvironment();

  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  const { pmrem } = LAB_GLASS_CONFIG;

  const sideStripMat = track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(...pmrem.sideStripLuminance),
      side: THREE.DoubleSide,
    }),
  );
  const frontStripMat = track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(...pmrem.frontSideStripLuminance),
      side: THREE.DoubleSide,
    }),
  );
  const topStripMat = track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(...pmrem.topStripLuminance),
      side: THREE.DoubleSide,
    }),
  );
  const baffleMat = track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(...pmrem.darkBaffleLuminance),
      side: THREE.DoubleSide,
    }),
  );

  // Thin tall vertical strips -> crisp vertical reflection streaks on cylinders
  const thinVerticalGeo = track(new THREE.PlaneGeometry(1.15, 19));
  const darkBaffleGeo = track(new THREE.PlaneGeometry(6.5, 19));
  const topGeo = track(new THREE.PlaneGeometry(11, 2.6));

  const addPanel = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    pos: [number, number, number],
    lookTarget: [number, number, number] = [0, 1.8, 0],
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...pos);
    m.lookAt(...lookTarget);
    envScene.add(m);
    return m;
  };

  // Dark contrast baffles behind & between light strips for high edge-to-center contrast
  addPanel(darkBaffleGeo, baffleMat, [0, 3.0, -9.5]);
  addPanel(darkBaffleGeo, baffleMat, [-10.6, 3.2, 0]);
  addPanel(darkBaffleGeo, baffleMat, [10.6, 3.2, 0]);

  // 4 vertical dark-field specular strips (2 lateral + 2 front-lateral)
  addPanel(thinVerticalGeo, sideStripMat, [-8.4, 3.8, 2.2]);
  addPanel(thinVerticalGeo, sideStripMat, [8.4, 3.8, 2.2]);
  addPanel(thinVerticalGeo, frontStripMat, [-5.4, 3.6, 8.6]);
  addPanel(thinVerticalGeo, frontStripMat, [5.4, 3.6, 8.6]);

  // Soft overhead strip for glass rims and flat liquid menisci
  const topStrip = new THREE.Mesh(topGeo, topStripMat);
  topStrip.position.set(0, 10.6, 1.5);
  topStrip.rotation.x = Math.PI / 2;
  envScene.add(topStrip);

  const envRT = pmremGenerator.fromScene(envScene, pmrem.blurSigma);

  for (const d of disposables) d.dispose();
  envScene.dispose();
  pmremGenerator.dispose();

  return envRT;
}

/**
 * Injects an optimized, zero-transmission Fresnel rim highlight shader compatible with
 * Three.js r187 MeshPhysicalMaterial / MeshStandardMaterial (#include <dithering_fragment>).
 */
export function applyCrystalFresnelShader(
  mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
  opts: {
    baseAlpha?: number;
    exponent?: number;
    rimExponent?: number;
    maxAlpha?: number;
    rimRgb?: readonly [number, number, number];
    tag?: string;
  } = {},
): void {
  const tag = opts.tag ?? 'glass';
  if (mat.userData.__fresnelTag === tag) return;
  mat.userData.__fresnelTag = tag;
  mat.userData.__fresnelApplied = true;

  const baseAlpha = opts.baseAlpha ?? LAB_GLASS_CONFIG.glass.centerOpacity;
  const exponent = opts.exponent ?? LAB_GLASS_CONFIG.glass.fresnelExponent;
  const rimExponent = opts.rimExponent ?? LAB_GLASS_CONFIG.glass.outerRimExponent;
  const maxAlpha = opts.maxAlpha ?? LAB_GLASS_CONFIG.glass.edgeMaxAlpha;
  const [r, g, b] = opts.rimRgb ?? LAB_GLASS_CONFIG.glass.rimColorVec;

  mat.customProgramCacheKey = () =>
    `crystal-fresnel-v4-${tag}-${baseAlpha.toFixed(3)}-${exponent.toFixed(2)}`;

  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      {
        vec3 _vDir = normalize(vViewPosition);
        float _ndotv = clamp(abs(dot(normalize(normal), _vDir)), 0.0, 1.0);
        float _fresnel = pow(1.0 - _ndotv, ${exponent.toFixed(2)});
        float _outerRim = pow(1.0 - _ndotv, ${rimExponent.toFixed(2)});
        vec3 _edgeTint = mix(vec3(${r.toFixed(3)}, ${g.toFixed(3)}, ${b.toFixed(3)}), vec3(1.0), _outerRim);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, _edgeTint, _fresnel * 0.84) + vec3(0.97, 0.995, 1.0) * (_outerRim * 0.45);
        gl_FragColor.a = clamp(${baseAlpha.toFixed(3)} + _fresnel * ${(maxAlpha - baseAlpha).toFixed(3)} + _outerRim * 0.14, 0.02, 0.94);
      }
      #include <dithering_fragment>
      `,
    );
  };
  mat.needsUpdate = true;
}

/**
 * Creates a lightweight Fresnel crystal borosilicate material (no screen-space transmission)
 * used for procedural vessels, pipette stems, and glassware rims.
 */
export function createCrystalBorosilicateMaterial(
  isSoftwareGl: boolean,
  tintHex: number = LAB_GLASS_CONFIG.glass.tintHex,
  baseOpacity?: number,
): THREE.MeshPhysicalMaterial {
  const cfg = LAB_GLASS_CONFIG.glass;
  const opacity = baseOpacity ?? (isSoftwareGl ? cfg.softwareGlOpacity : cfg.centerOpacity);
  const mat = new THREE.MeshPhysicalMaterial({
    color: tintHex,
    roughness: cfg.roughness,
    metalness: cfg.metalness,
    reflectivity: cfg.reflectivity,
    ior: cfg.ior,
    clearcoat: cfg.clearcoat,
    clearcoatRoughness: cfg.clearcoatRoughness,
    envMapIntensity: isSoftwareGl ? cfg.softwareEnvMapIntensity : cfg.envMapIntensity,
    transparent: true,
    opacity,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  applyCrystalFresnelShader(mat, {
    baseAlpha: opacity,
    exponent: cfg.fresnelExponent,
    rimExponent: cfg.outerRimExponent,
    maxAlpha: cfg.edgeMaxAlpha,
    tag: 'borosilicate',
  });
  return mat;
}

/**
 * Tunes glass, liquid, ice-crystal, or silicone-tube materials uniformly across all 4 Unit 1
 * GLB apparatuses while keeping internal liquids, stir bars, and electrodes crystal clear.
 */
export function tuneUnifiedGlassOrLiquidMaterial(
  mat: THREE.Material,
  isSoftwareGl: boolean,
  kind: 'glass' | 'liquid' | 'water' | 'ice' | 'tube',
): void {
  if (!(mat instanceof THREE.MeshPhysicalMaterial || mat instanceof THREE.MeshStandardMaterial)) {
    return;
  }

  if (kind === 'glass') {
    const cfg = LAB_GLASS_CONFIG.glass;
    const isCellTint = mat.name === 'Cell_Glass_Tint';
    mat.color.setHex(isCellTint ? 0xdbeafe : cfg.tintHex);
    mat.transparent = true;
    mat.depthWrite = false;
    mat.opacity = isSoftwareGl ? cfg.softwareGlOpacity : cfg.centerOpacity;
    mat.roughness = cfg.roughness;
    mat.metalness = cfg.metalness;
    mat.envMapIntensity = isSoftwareGl ? cfg.softwareEnvMapIntensity : cfg.envMapIntensity;
    mat.side = THREE.FrontSide;
    if (mat instanceof THREE.MeshPhysicalMaterial) {
      mat.transmission = 0;
      mat.ior = cfg.ior;
      mat.reflectivity = cfg.reflectivity;
      mat.clearcoat = cfg.clearcoat;
      mat.clearcoatRoughness = cfg.clearcoatRoughness;
    }
    applyCrystalFresnelShader(mat, {
      baseAlpha: isSoftwareGl ? cfg.softwareGlOpacity : cfg.centerOpacity,
      exponent: cfg.fresnelExponent,
      rimExponent: cfg.outerRimExponent,
      maxAlpha: cfg.edgeMaxAlpha,
      tag: isCellTint ? 'cell-glass' : 'borosilicate',
    });
    mat.needsUpdate = true;
    return;
  }

  if (kind === 'ice') {
    const cfg = LAB_GLASS_CONFIG.ice;
    mat.color.setHex(cfg.colorHex);
    mat.transparent = true;
    mat.depthWrite = false;
    mat.opacity = isSoftwareGl ? cfg.softwareGlOpacity : cfg.opacity;
    mat.roughness = cfg.roughness;
    mat.metalness = 0.0;
    mat.envMapIntensity = cfg.envMapIntensity;
    if (mat instanceof THREE.MeshPhysicalMaterial) {
      mat.transmission = 0;
      mat.ior = cfg.ior;
      mat.clearcoat = cfg.clearcoat;
      mat.clearcoatRoughness = cfg.clearcoatRoughness;
    }
    applyCrystalFresnelShader(mat, {
      baseAlpha: 0.44,
      exponent: cfg.fresnelExponent,
      rimExponent: 4.2,
      maxAlpha: 0.88,
      rimRgb: [0.902, 0.969, 1.0], // #e6f7ff
      tag: 'ice-crystal',
    });
    mat.needsUpdate = true;
    return;
  }

  if (kind === 'tube') {
    const cfg = LAB_GLASS_CONFIG.tube;
    mat.color.setHex(cfg.colorHex);
    mat.transparent = true;
    mat.depthWrite = false;
    mat.opacity = isSoftwareGl ? cfg.softwareGlOpacity : cfg.opacity;
    mat.roughness = cfg.roughness;
    mat.metalness = 0.0;
    mat.envMapIntensity = cfg.envMapIntensity;
    if (mat instanceof THREE.MeshPhysicalMaterial) {
      mat.transmission = 0;
      mat.ior = cfg.ior;
      mat.clearcoat = cfg.clearcoat;
      mat.clearcoatRoughness = 0.08;
    }
    applyCrystalFresnelShader(mat, {
      baseAlpha: 0.34,
      exponent: cfg.fresnelExponent,
      rimExponent: 4.0,
      maxAlpha: 0.82,
      rimRgb: [0.92, 0.97, 1.0],
      tag: 'silicone-tube',
    });
    mat.needsUpdate = true;
    return;
  }

  // Aqueous or colored chemical solutions ('liquid' or 'water')
  mat.transparent = true;
  mat.opacity = kind === 'water' ? (isSoftwareGl ? 0.36 : 0.34) : isSoftwareGl ? 0.86 : 0.88;
  mat.roughness = 0.05;
  mat.metalness = 0.0;
  mat.envMapIntensity = 0.65;
  if (mat instanceof THREE.MeshPhysicalMaterial) {
    mat.transmission = 0;
    mat.ior = 1.333;
    mat.reflectivity = 0.78;
    mat.clearcoat = 0.78;
    mat.clearcoatRoughness = 0.04;
  }
  mat.needsUpdate = true;
}

/**
 * Enhances volumetric glassware graduation markings (burette, beaker, Erlenmeyer flask,
 * graduated cylinder) with crisp #f8fcff foreground, subtle dark contrast border,
 * max texture anisotropy, light emissive boost, depthWrite=false, and polygonOffset.
 */
export function enhanceUnifiedScaleMaterial(
  mat: THREE.Material,
  maxAnisotropy = 4,
): void {
  if (!(mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial)) {
    return;
  }
  if (mat.userData.__scaleEnhanced) return;
  mat.userData.__scaleEnhanced = true;

  const srcTex = mat.map ?? mat.emissiveMap;
  const img = srcTex?.image as CanvasImageSource | undefined;
  const w = (img as { width?: number })?.width ?? 0;
  const h = (img as { height?: number })?.height ?? 0;

  if (img && w > 0 && h > 0) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const srcData = ctx.getImageData(0, 0, w, h);
      const srcPx = srcData.data;
      const outData = ctx.createImageData(w, h);
      const outPx = outData.data;

      const rad = 1;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const idx = (y * w + x) * 4;
          const a = srcPx[idx + 3];
          if (a >= 30) {
            // Crisp #f8fcff white graduation ticks & numerals
            outPx[idx] = 248;
            outPx[idx + 1] = 252;
            outPx[idx + 2] = 255;
            outPx[idx + 3] = Math.min(255, Math.round(a * 1.65));
            continue;
          }
          // Subtle 1px dark navy contrast halo so ticks read cleanly over bright glass & sea liquid
          let maxNbr = 0;
          for (let dy = -rad; dy <= rad; dy++) {
            const ny = y + dy;
            if (ny < 0 || ny >= h) continue;
            for (let dx = -rad; dx <= rad; dx++) {
              const nx = x + dx;
              if (nx < 0 || nx >= w) continue;
              const na = srcPx[(ny * w + nx) * 4 + 3];
              if (na > maxNbr) maxNbr = na;
            }
          }
          if (maxNbr >= 35) {
            outPx[idx] = 10;
            outPx[idx + 1] = 22;
            outPx[idx + 2] = 40;
            outPx[idx + 3] = Math.min(210, Math.round(maxNbr * 0.92));
          }
        }
      }
      ctx.putImageData(outData, 0, 0);

      const sharpTex = new THREE.CanvasTexture(canvas);
      sharpTex.colorSpace = THREE.SRGBColorSpace;
      sharpTex.flipY = srcTex?.flipY ?? false;
      sharpTex.anisotropy = maxAnisotropy;
      sharpTex.minFilter = THREE.LinearMipmapLinearFilter;
      sharpTex.magFilter = THREE.LinearFilter;
      sharpTex.needsUpdate = true;

      mat.map = sharpTex;
      mat.emissiveMap = sharpTex;
    }
  } else if (mat.map) {
    mat.map.anisotropy = maxAnisotropy;
    mat.map.needsUpdate = true;
  }

  const sc = LAB_GLASS_CONFIG.scales;
  mat.color.setHex(sc.colorHex);
  mat.emissive.setHex(sc.emissiveHex);
  mat.emissiveIntensity = sc.emissiveIntensity;
  mat.transparent = true;
  mat.alphaTest = 0.05;
  mat.depthWrite = false;
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = sc.polygonOffsetFactor;
  mat.polygonOffsetUnits = sc.polygonOffsetUnits;
  mat.roughness = 0.28;
  mat.side = THREE.DoubleSide;
  mat.needsUpdate = true;
}

/**
 * Adds a lightweight BackSide subtle rim mesh (opacity ~0.06, depthWrite=false) as a child of a
 * glass mesh so double-walled vessel thickness, rims, bottoms, and Burette_Tip_Glass silhouettes
 * remain crisply visible from every viewing angle without hurting FPS.
 */
export function attachGlassBackSideLayers(glassMeshes: THREE.Mesh[], isSoftwareGl: boolean): void {
  if (glassMeshes.length === 0) return;
  const cfg = LAB_GLASS_CONFIG.glass;
  const backMat = new THREE.MeshPhysicalMaterial({
    color: cfg.tintHex,
    roughness: cfg.roughness,
    metalness: 0.0,
    ior: cfg.ior,
    clearcoat: 0.9,
    clearcoatRoughness: 0.03,
    envMapIntensity: isSoftwareGl ? 1.4 : 2.1,
    transparent: true,
    opacity: cfg.backSideOpacity,
    depthWrite: false,
    side: THREE.BackSide,
  });
  applyCrystalFresnelShader(backMat, {
    baseAlpha: cfg.backSideOpacity,
    exponent: 3.1,
    rimExponent: 5.0,
    maxAlpha: 0.36,
    tag: 'borosilicate-back',
  });

  for (const mesh of glassMeshes) {
    if (mesh.userData.__hasGlassBackLayer || mesh.userData.isGlassBackLayer) continue;
    mesh.userData.__hasGlassBackLayer = true;
    const backMesh = new THREE.Mesh(mesh.geometry, backMat);
    backMesh.name = `${mesh.name}_BackRim`;
    backMesh.renderOrder = LAB_GLASS_CONFIG.renderOrder.GLASS;
    backMesh.castShadow = false;
    backMesh.receiveShadow = false;
    backMesh.raycast = () => {};
    backMesh.userData = { isGlassBackLayer: true };
    mesh.add(backMesh);
  }
}

/**
 * Applies unified glass/liquid/ice/tube/scale styling and deterministic 5-tier renderOrder
 * across an entire loaded GLB apparatus tree.
 */
export function applyUnifiedLabGlassToScene(
  root: THREE.Object3D,
  isSoftwareGl: boolean,
  maxAnisotropy: number,
): void {
  const { renderOrder } = LAB_GLASS_CONFIG;
  const glassMeshes: THREE.Mesh[] = [];

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.visible) return;
    if (obj.userData.isGlassBackLayer) return;

    const mList = Array.isArray(obj.material) ? obj.material : [obj.material];
    let assignedOrder: number = renderOrder.OPAQUE;
    let isTransparentObj = false;

    for (const m of mList) {
      if (!m) continue;
      if (GLASS_MATERIAL_NAMES.has(m.name)) {
        tuneUnifiedGlassOrLiquidMaterial(m, isSoftwareGl, 'glass');
        assignedOrder = Math.max(assignedOrder, renderOrder.GLASS);
        isTransparentObj = true;
        glassMeshes.push(obj);
      } else if (m.name === 'Ice_Cube_Mat') {
        tuneUnifiedGlassOrLiquidMaterial(m, isSoftwareGl, 'ice');
        assignedOrder = Math.max(assignedOrder, renderOrder.ICE_AND_MENISCUS);
        isTransparentObj = true;
      } else if (TUBE_MATERIAL_NAMES.has(m.name)) {
        tuneUnifiedGlassOrLiquidMaterial(m, isSoftwareGl, 'tube');
        assignedOrder = Math.max(assignedOrder, renderOrder.GLASS);
        isTransparentObj = true;
      } else if (SCALE_MATERIAL_NAMES.has(m.name)) {
        enhanceUnifiedScaleMaterial(m, maxAnisotropy);
        assignedOrder = Math.max(assignedOrder, renderOrder.SCALES_AND_LABELS);
        isTransparentObj = true;
      } else if (m.name.endsWith('_Meniscus_Mat') || m.name === 'Iodine_Meniscus_Mat' || m.name === 'Water_Meniscus_Mat') {
        tuneUnifiedGlassOrLiquidMaterial(m, isSoftwareGl, 'liquid');
        assignedOrder = Math.max(assignedOrder, renderOrder.ICE_AND_MENISCUS);
        isTransparentObj = true;
      } else if (
        m.name === 'Titrant_Liquid_Mat' ||
        m.name === 'Ice_Bath_Water_Mat' ||
        m.name === 'Trough_Water_Mat' ||
        m.name === 'Acid_HCl_Mat' ||
        m.name === 'Solution_Liquid_Mat' ||
        m.name === 'Ice_Bottle_Water'
      ) {
        tuneUnifiedGlassOrLiquidMaterial(m, isSoftwareGl, 'water');
        assignedOrder = Math.max(assignedOrder, renderOrder.LIQUID);
        isTransparentObj = true;
      } else if (
        m.name === 'Titration_I2_Mat' ||
        m.name === 'Starch_Paste_Mat' ||
        m.name.startsWith('Sample_I2_Mat_')
      ) {
        tuneUnifiedGlassOrLiquidMaterial(m, isSoftwareGl, 'liquid');
        assignedOrder = Math.max(assignedOrder, renderOrder.LIQUID);
        isTransparentObj = true;
      }
    }

    obj.renderOrder = assignedOrder;
    obj.castShadow = !isTransparentObj;
    obj.receiveShadow = !isTransparentObj;
  });

  attachGlassBackSideLayers(glassMeshes, isSoftwareGl);
}

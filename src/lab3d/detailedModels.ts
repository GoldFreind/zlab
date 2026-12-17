import * as THREE from 'three';
import {
  LabMaterialLibrary,
  makeContactShadow,
} from './materials';

type TrackFn = <T extends { dispose: () => void }>(item: T) => T;

/**
 * Creates a rounded rectangle THREE.Shape centered at (0, 0).
 */
export function createRoundedRectShape(
  width: number,
  height: number,
  radius: number,
): THREE.Shape {
  const r = Math.min(radius, width * 0.45, height * 0.45);
  const hw = width / 2;
  const hh = height / 2;
  const s = new THREE.Shape();
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

/**
 * Creates a rounded beveled horizontal box geometry (extruded vertically along +Y from y=0 to y=height).
 */
export function createRoundedBoxGeo(
  width: number,
  height: number,
  depth: number,
  radius = 0.12,
  bevel = 0.025,
): THREE.ExtrudeGeometry {
  const shape = createRoundedRectShape(
    Math.max(0.05, width - bevel * 2),
    Math.max(0.05, depth - bevel * 2),
    radius,
  );
  const extrudeH = Math.max(0.02, height - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeH,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 10,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, bevel, 0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a crisp circular speed-dial CanvasTexture (ticks & 0..10 scale) for rotary knobs.
 */
export function createDialScaleTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(cx, cy, 60, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 56, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i <= 10; i++) {
    const ang = ((i / 10) * 260 - 220) * (Math.PI / 180);
    const major = i % 2 === 0;
    const r0 = major ? 38 : 44;
    const r1 = 52;
    ctx.strokeStyle = i >= 8 ? '#dc2626' : '#0f172a';
    ctx.lineWidth = major ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
    ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, maxAnisotropy);
  return tex;
}

/**
 * Creates an authentic downward-reading 0 to 50 mL graduated burette CanvasTexture.
 */
export function createBurette50GradTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 512);

  // Header "50 mL" badge at top
  ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
  ctx.font = '700 17px monospace';
  ctx.fillText('50 mL', 148, 28);

  ctx.font = '700 18px monospace';
  const totalTicks = 25; // every 2 mL; every 5th tick = 10 mL
  for (let i = 0; i <= totalTicks; i++) {
    const y = 48 + (i / totalTicks) * 424;
    const isMajor = i % 5 === 0;
    const xEnd = isMajor ? 148 : 124;

    ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.lineWidth = isMajor ? 2.8 : 1.5;
    ctx.beginPath();
    ctx.moveTo(92, y);
    ctx.lineTo(xEnd, y);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(92, y - 1);
    ctx.lineTo(xEnd, y - 1);
    ctx.stroke();

    if (isMajor) {
      const mlVal = i * 2;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.fillText(`${mlVal}`, 157, y + 7);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
      ctx.fillText(`${mlVal}`, 156, y + 6);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Creates a crisp paper reagent bottle label CanvasTexture with Arabic & formula caption.
 */
export function createReagentLabelTexture(
  titleAr: string,
  subtitle: string,
  bgHex = '#fef9c3',
  accentHex = '#b45309',
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 192);

  // Clean border + colored top stripe
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 512, 26);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 506, 186);

  ctx.fillStyle = '#0f172a';
  ctx.font = '700 44px "Cairo", "Segoe UI", Tahoma, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(titleAr, 256, 86);

  ctx.fillStyle = '#475569';
  ctx.font = '700 26px "IBM Plex Mono", monospace';
  ctx.fillText(subtitle, 256, 144);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * High-Detail Magnetic Stirrer (ExtrudeGeometry rounded teal housing + white front console +
 * LatheGeometry circular ceramic/metallic heating plate + speed dial knob + green/orange LEDs).
 * Top plate surface sits cleanly at y = 0.36.
 */
export function buildDetailedMagneticStirrer(
  mats: LabMaterialLibrary,
  maxAnisotropy: number,
  track: TrackFn,
  scaleFactor = 1.0,
): THREE.Group {
  const root = new THREE.Group();
  const s = scaleFactor;

  // 4 dark rubber feet raising housing slightly above table
  const footGeo = new THREE.CylinderGeometry(0.08 * s, 0.095 * s, 0.04 * s, 14);
  for (const [fx, fz] of [
    [-0.58 * s, -0.58 * s],
    [0.58 * s, -0.58 * s],
    [-0.58 * s, 0.54 * s],
    [0.58 * s, 0.54 * s],
  ]) {
    const foot = new THREE.Mesh(footGeo, mats.matteBlack);
    foot.position.set(fx, 0.02 * s, fz);
    foot.castShadow = true;
    root.add(foot);
  }

  // Main rounded beveled teal housing
  const bodyGeo = createRoundedBoxGeo(1.58 * s, 0.27 * s, 1.54 * s, 0.14 * s, 0.028 * s);
  const body = new THREE.Mesh(bodyGeo, mats.stirrerTeal);
  body.position.y = 0.03 * s;
  body.castShadow = true;
  body.receiveShadow = true;
  root.add(body);

  // Sloped white lab front console panel
  const bezelGeo = createRoundedBoxGeo(1.42 * s, 0.18 * s, 0.24 * s, 0.06 * s, 0.018 * s);
  const bezel = new THREE.Mesh(bezelGeo, mats.stirrerPlateWhite);
  bezel.position.set(0, 0.05 * s, 0.72 * s);
  bezel.rotation.x = 0.36;
  bezel.castShadow = true;
  bezel.receiveShadow = true;
  root.add(bezel);

  // LatheGeometry Brushed Stainless Steel Rim + Heating/Stirring Plate (top flush at 0.36*s)
  const rimPts = [
    new THREE.Vector2(0.54 * s, 0.0),
    new THREE.Vector2(0.68 * s, 0.0),
    new THREE.Vector2(0.66 * s, 0.052 * s),
    new THREE.Vector2(0.58 * s, 0.058 * s),
    new THREE.Vector2(0.58 * s, 0.035 * s),
  ];
  const plateRing = new THREE.Mesh(new THREE.LatheGeometry(rimPts, 32), mats.brushedSteel);
  plateRing.position.set(0, 0.3 * s, -0.04 * s);
  plateRing.castShadow = true;
  plateRing.receiveShadow = true;
  root.add(plateRing);

  const separatorRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.588 * s, 0.008 * s, 8, 32),
    mats.darkSteel,
  );
  separatorRing.rotation.x = Math.PI / 2;
  separatorRing.position.set(0, 0.356 * s, -0.04 * s);
  root.add(separatorRing);

  const stainlessDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.585 * s, 0.585 * s, 0.032 * s, 32),
    mats.brushedSteel,
  );
  stainlessDisc.position.set(0, 0.344 * s, -0.04 * s);
  stainlessDisc.castShadow = true;
  stainlessDisc.receiveShadow = true;
  root.add(stainlessDisc);

  // Rotary speed dial scale & knob (right) + heater knob (left)
  const dialTex = track(createDialScaleTexture(maxAnisotropy));
  const dialMat = track(new THREE.MeshBasicMaterial({ map: dialTex }));
  for (const kx of [-0.42 * s, 0.42 * s]) {
    const dialPlate = new THREE.Mesh(
      new THREE.CircleGeometry(0.115 * s, 20),
      dialMat,
    );
    dialPlate.position.set(kx, 0.148 * s, 0.855 * s);
    dialPlate.rotation.x = -Math.PI / 2 + 0.36 + Math.PI / 2;
    root.add(dialPlate);

    const knobBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068 * s, 0.078 * s, 0.08 * s, 18),
      mats.stirrerTeal,
    );
    knobBase.rotation.x = Math.PI / 2 + 0.36;
    knobBase.position.set(kx, 0.155 * s, 0.885 * s);
    knobBase.castShadow = true;
    root.add(knobBase);

    const knobCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.056 * s, 0.064 * s, 0.025 * s, 18),
      mats.brushedSteel,
    );
    knobCap.rotation.x = Math.PI / 2 + 0.36;
    knobCap.position.set(kx, 0.168 * s, 0.922 * s);
    knobCap.castShadow = true;
    root.add(knobCap);
  }

  // Glowing Green Power/Stirring LED + Orange Heater Indicator LED
  const ledG = new THREE.Mesh(
    new THREE.SphereGeometry(0.03 * s, 12, 12),
    mats.ledGreen,
  );
  ledG.position.set(0.14 * s, 0.165 * s, 0.862 * s);
  const ledO = new THREE.Mesh(
    new THREE.SphereGeometry(0.03 * s, 12, 12),
    mats.ledOrange,
  );
  ledO.position.set(-0.14 * s, 0.165 * s, 0.862 * s);
  root.add(ledG, ledO);

  root.add(makeContactShadow(mats.contactShadowTexture, 1.25 * s, 0, 0));
  return root;
}

/**
 * High-Detail Slanted Laboratory Digital Instrument Console
 * (ExtrudeGeometry ergonomic tilted profile + recessed screen mount + raised push-buttons +
 * red/black banana/BNC sockets + rubber feet).
 */
export function buildDetailedDigitalConsole(
  mats: LabMaterialLibrary,
  track: TrackFn,
  {
    width = 1.42,
    height = 0.96,
    depth = 0.86,
    accentMaterial = mats.stirrerTeal,
  }: {
    width?: number;
    height?: number;
    depth?: number;
    accentMaterial?: THREE.Material;
  } = {},
): {
  group: THREE.Group;
  screenMount: THREE.Group;
  leftSocketLocal: THREE.Vector3;
} {
  const group = new THREE.Group();

  // Slanted ergonomic desk-instrument side profile in (Z, Y) extruded along X
  const hw = width / 2;
  const hd = depth / 2;
  const sideProfile = new THREE.Shape();
  sideProfile.moveTo(-hd, 0.04);
  sideProfile.lineTo(hd, 0.04);
  sideProfile.lineTo(hd, 0.18);
  sideProfile.lineTo(hd - 0.34, height);
  sideProfile.lineTo(-hd + 0.06, height);
  sideProfile.quadraticCurveTo(-hd, height, -hd, height - 0.06);
  sideProfile.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(sideProfile, {
    depth: width - 0.06,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 3,
    curveSegments: 8,
  });
  // Rotate so X is width, Y is up, Z is front (+Z)
  bodyGeo.rotateY(Math.PI / 2);
  bodyGeo.translate(-(width - 0.06) / 2, 0, 0);
  bodyGeo.computeVertexNormals();

  const body = new THREE.Mesh(bodyGeo, mats.darkSteel);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Rubber feet under console
  const footGeo = new THREE.CylinderGeometry(0.06, 0.07, 0.04, 12);
  for (const [fx, fz] of [
    [-hw + 0.14, -hd + 0.14],
    [hw - 0.14, -hd + 0.14],
    [-hw + 0.14, hd - 0.12],
    [hw - 0.14, hd - 0.12],
  ]) {
    const f = new THREE.Mesh(footGeo, mats.matteBlack);
    f.position.set(fx, 0.02, fz);
    group.add(f);
  }

  // Slanted front face coordinate frame
  const faceAngle = Math.atan2(0.34, height - 0.18); // tilt back from vertical
  const midZ = hd - 0.17;
  const midY = (height + 0.18) / 2;

  const screenMount = new THREE.Group();
  screenMount.position.set(0, midY + 0.08, midZ + 0.022);
  screenMount.rotation.x = -faceAngle;
  group.add(screenMount);

  // Teal/colored protective bezel frame around screen
  const bezel = new THREE.Mesh(
    createRoundedBoxGeo(width * 0.88, 0.04, height * 0.72, 0.05, 0.012),
    accentMaterial,
  );
  bezel.rotation.x = Math.PI / 2;
  bezel.position.set(0, 0, -0.028);
  bezel.castShadow = true;
  screenMount.add(bezel);

  // 3 Raised Push-Buttons below screen along slanted lower lip
  const btnColors = [0x22c55e, 0x0284c7, 0xf59e0b];
  btnColors.forEach((col, idx) => {
    const btnMat = track(new THREE.MeshStandardMaterial({ color: col, roughness: 0.35 }));
    const btn = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.04, 0.035, 14),
      btnMat,
    );
    btn.rotation.x = Math.PI / 2 - faceAngle;
    btn.position.set(-0.22 + idx * 0.18, 0.14, hd - 0.01);
    group.add(btn);
  });

  // Red & Black Banana/BNC Input Sockets on left side/front edge
  const redMat = track(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 }));
  const blkMat = track(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45 }));

  const sockRed = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.08, 14), redMat);
  sockRed.rotation.z = Math.PI / 2;
  sockRed.position.set(-hw - 0.03, 0.48, 0.06);

  const sockBlk = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.08, 14), blkMat);
  sockBlk.rotation.z = Math.PI / 2;
  sockBlk.position.set(-hw - 0.03, 0.3, 0.16);

  const pinRed = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.1, 10), mats.brushedSteel);
  pinRed.rotation.z = Math.PI / 2;
  pinRed.position.copy(sockRed.position);

  const pinBlk = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.1, 10), mats.brushedSteel);
  pinBlk.rotation.z = Math.PI / 2;
  pinBlk.position.copy(sockBlk.position);

  group.add(sockRed, sockBlk, pinRed, pinBlk);
  group.add(makeContactShadow(mats.contactShadowTexture, width * 0.78, 0, 0));

  return {
    group,
    screenMount,
    leftSocketLocal: new THREE.Vector3(-hw - 0.06, 0.48, 0.06),
  };
}

/**
 * High-Detail Retort Stand (Beveled heavy indigo-blue base + 4 rubber feet +
 * machined steel boss collar + vertical chrome rod).
 */
export function buildDetailedRetortStand(
  mats: LabMaterialLibrary,
  track: TrackFn,
  {
    rodHeight = 3.85,
    xOffset = -1.15,
    zOffset = 0.0,
    baseWidth = 1.02,
    baseDepth = 1.4,
    rodX = -0.22,
    rodZ = -0.2,
  }: {
    rodHeight?: number;
    xOffset?: number;
    zOffset?: number;
    baseWidth?: number;
    baseDepth?: number;
    rodX?: number;
    rodZ?: number;
  } = {},
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(xOffset, 0, zOffset);

  // Heavy beveled base plate (indigo blue)
  const baseGeo = createRoundedBoxGeo(baseWidth, 0.095, baseDepth, 0.1, 0.02);
  const base = new THREE.Mesh(baseGeo, mats.standBlue);
  base.position.set(0, 0.02, 0.15);
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  // 4 rubber leveling pads under stand base
  const padGeo = new THREE.CylinderGeometry(0.065, 0.075, 0.025, 12);
  for (const [px, pz] of [
    [-baseWidth * 0.38, 0.15 - baseDepth * 0.38],
    [baseWidth * 0.38, 0.15 - baseDepth * 0.38],
    [-baseWidth * 0.38, 0.15 + baseDepth * 0.38],
    [baseWidth * 0.38, 0.15 + baseDepth * 0.38],
  ]) {
    const pad = new THREE.Mesh(padGeo, mats.matteBlack);
    pad.position.set(px, 0.012, pz);
    g.add(pad);
  }

  // Machined steel socket boss around rod base
  const bossPts = [
    new THREE.Vector2(0.04, 0),
    new THREE.Vector2(0.11, 0),
    new THREE.Vector2(0.09, 0.07),
    new THREE.Vector2(0.06, 0.12),
    new THREE.Vector2(0.04, 0.12),
  ];
  const boss = new THREE.Mesh(new THREE.LatheGeometry(bossPts, 18), mats.brushedSteel);
  boss.position.set(rodX, 0.11, rodZ);
  boss.castShadow = true;
  g.add(boss);

  // Vertical shiny chrome rod + rounded finial cap
  const rod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.04, rodHeight, 18),
    mats.brushedSteel,
  );
  rod.position.set(rodX, 0.11 + rodHeight / 2, rodZ);
  rod.castShadow = true;
  g.add(rod);

  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.042, 14, 14), mats.brushedSteel);
  finial.position.set(rodX, 0.11 + rodHeight, rodZ);
  g.add(finial);

  g.add(makeContactShadow(mats.contactShadowTexture, 1.0, 0, 0.15));
  return g;
}

/**
 * High-Detail Metallic Burette Clamp (bosshead + thumbscrew + support arm + twin curved C-jaws).
 */
export function buildDetailedBuretteClamp(
  mats: LabMaterialLibrary,
  track: TrackFn,
  armStart: THREE.Vector3,
  buretteCenter: THREE.Vector3,
): THREE.Group {
  const g = new THREE.Group();

  // Bosshead clamp block on stand rod
  const bosshead = new THREE.Mesh(
    createRoundedBoxGeo(0.14, 0.16, 0.14, 0.02, 0.01),
    mats.standBlue,
  );
  bosshead.position.set(armStart.x, armStart.y - 0.08, armStart.z);
  bosshead.castShadow = true;
  g.add(bosshead);

  // Brass knurled tightening thumbscrew on bosshead
  const thumbScrew = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.032, 0.12, 12),
    mats.brass,
  );
  thumbScrew.rotation.z = Math.PI / 2;
  thumbScrew.position.set(armStart.x - 0.11, armStart.y, armStart.z);
  g.add(thumbScrew);

  // Horizontal steel support arm connecting bosshead to burette jaw
  const dir = new THREE.Vector3().subVectors(buretteCenter, armStart);
  const len = Math.max(0.2, dir.length() - 0.11);
  const arm = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.024, len, 12),
    mats.brushedSteel,
  );
  const mid = new THREE.Vector3()
    .copy(armStart)
    .addScaledVector(dir.clone().normalize(), len / 2 + 0.03);
  arm.position.copy(mid);
  arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  arm.castShadow = true;
  g.add(arm);

  // Twin curved C-jaws gripping the burette cylinder
  const jawMat = mats.matteBlack;
  const jawRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.105, 0.02, 10, 22, Math.PI * 1.45),
    mats.brushedSteel,
  );
  jawRing.rotation.x = Math.PI / 2;
  jawRing.rotation.z = 0.72;
  jawRing.position.copy(buretteCenter);
  g.add(jawRing);

  const gripPad = new THREE.Mesh(
    new THREE.TorusGeometry(0.095, 0.014, 8, 20, Math.PI * 1.3),
    jawMat,
  );
  gripPad.rotation.x = Math.PI / 2;
  gripPad.rotation.z = 0.8;
  gripPad.position.copy(buretteCenter);
  g.add(gripPad);

  return g;
}

/**
 * High-Detail Glass Stopcock Valve Assembly with Rotating Blue or Orange Teflon Handle.
 */
export function buildDetailedStopcock(
  mats: LabMaterialLibrary,
  track: TrackFn,
  handleColor: 'blue' | 'orange' = 'blue',
): THREE.Group {
  const stopcockGroup = new THREE.Group();
  const handleMat = handleColor === 'orange' ? mats.valveOrange : mats.valveBlue;

  // Tapered white Teflon valve plug
  const plug = new THREE.Mesh(
    new THREE.CylinderGeometry(0.044, 0.052, 0.19, 18),
    mats.teflonWhite,
  );
  plug.rotation.z = Math.PI / 2;
  stopcockGroup.add(plug);

  // Winged rotating Teflon valve handle (ExtrudeGeometry)
  const wingShape = createRoundedRectShape(0.29, 0.068, 0.024);
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.036,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  wingGeo.translate(0, 0, -0.018);
  const handle = new THREE.Mesh(wingGeo, handleMat);
  handle.position.x = 0.085;
  handle.castShadow = true;
  stopcockGroup.add(handle);

  // Retaining nut & O-ring on opposite side
  const nut = new THREE.Mesh(
    new THREE.CylinderGeometry(0.054, 0.054, 0.036, 14),
    mats.brushedSteel,
  );
  nut.rotation.z = Math.PI / 2;
  nut.position.x = -0.095;
  stopcockGroup.add(nut);

  return stopcockGroup;
}

/**
 * High-Detail Amber/Glass Reagent Dropper Bottle (LatheGeometry curved bottle +
 * printed Arabic/formula paper label + ribbed cap + rubber pipette dropper bulb).
 */
export function buildDetailedReagentBottle(
  mats: LabMaterialLibrary,
  track: TrackFn,
  {
    titleAr,
    subtitle,
    bgHex = '#fef08a',
    accentHex = '#b45309',
    bodyMaterial = mats.amberGlass,
    bulbMaterial = mats.matteBlack,
    scale = 1.0,
  }: {
    titleAr: string;
    subtitle: string;
    bgHex?: string;
    accentHex?: string;
    bodyMaterial?: THREE.Material;
    bulbMaterial?: THREE.Material;
    scale?: number;
  },
): THREE.Group {
  const g = new THREE.Group();

  // LatheGeometry authentic curved shoulder reagent bottle
  const bottlePts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.16 * scale, 0.0),
    new THREE.Vector2(0.18 * scale, 0.04 * scale),
    new THREE.Vector2(0.18 * scale, 0.34 * scale),
    new THREE.Vector2(0.14 * scale, 0.42 * scale),
    new THREE.Vector2(0.075 * scale, 0.46 * scale),
    new THREE.Vector2(0.075 * scale, 0.54 * scale),
    new THREE.Vector2(0.09 * scale, 0.56 * scale),
  ];
  const body = new THREE.Mesh(new THREE.LatheGeometry(bottlePts, 28), bodyMaterial);
  body.castShadow = true;
  body.receiveShadow = true;
  body.renderOrder = 9;
  g.add(body);

  const bottleNeckRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.09 * scale, 0.012 * scale, 10, 22),
    mats.glassRim,
  );
  bottleNeckRim.rotation.x = Math.PI / 2;
  bottleNeckRim.position.y = 0.56 * scale;
  bottleNeckRim.renderOrder = 11;
  g.add(bottleNeckRim);

  // Printed curved paper reagent label
  const labelTex = track(createReagentLabelTexture(titleAr, subtitle, bgHex, accentHex));
  const labelMat = track(
    new THREE.MeshStandardMaterial({
      map: labelTex,
      roughness: 0.72,
      metalness: 0.02,
    }),
  );
  const labelBand = new THREE.Mesh(
    new THREE.CylinderGeometry(
      0.184 * scale,
      0.184 * scale,
      0.21 * scale,
      24,
      1,
      true,
      -Math.PI * 0.55,
      Math.PI * 1.1,
    ),
    labelMat,
  );
  labelBand.position.y = 0.2 * scale;
  labelBand.rotation.y = Math.PI * 0.05;
  labelBand.renderOrder = 11;
  g.add(labelBand);

  // Ribbed black screw collar cap
  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085 * scale, 0.09 * scale, 0.1 * scale, 18),
    mats.matteBlack,
  );
  cap.position.y = 0.59 * scale;
  cap.castShadow = true;
  g.add(cap);

  // Squeezable rubber dropper bulb (LatheGeometry)
  const bulbPts = [
    new THREE.Vector2(0.045 * scale, 0.0),
    new THREE.Vector2(0.052 * scale, 0.05 * scale),
    new THREE.Vector2(0.046 * scale, 0.12 * scale),
    new THREE.Vector2(0.022 * scale, 0.16 * scale),
    new THREE.Vector2(0.0, 0.17 * scale),
  ];
  const bulb = new THREE.Mesh(new THREE.LatheGeometry(bulbPts, 18), bulbMaterial);
  bulb.position.y = 0.64 * scale;
  g.add(bulb);

  g.add(makeContactShadow(mats.contactShadowTexture, 0.34 * scale, 0, 0));
  return g;
}

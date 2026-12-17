import * as THREE from 'three';
import {
  LabMaterialLibrary,
  disposeApparatusTree,
  makeContactShadow,
} from './materials';
import { buildDetailedDigitalConsole } from './detailedModels';
import { ApparatusHandle } from './apparatusFactory';

function createGeigerScreen(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 288;
  canvas.height = 176;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  let lastSig = '';

  const draw = (
    modeLabel: string,
    cps: number,
    remPct: number,
    activityMbq: number,
    pulse: boolean,
    accentHex: string,
  ) => {
    const sig = `${modeLabel}|${Math.round(cps)}|${remPct.toFixed(1)}|${activityMbq.toFixed(2)}|${pulse ? 1 : 0}|${accentHex}`;
    if (sig === lastSig) return;
    lastSig = sig;
    ctx.fillStyle = '#050d15';
    ctx.fillRect(0, 0, 288, 176);

    ctx.strokeStyle = 'rgba(52, 211, 153, 0.14)';
    ctx.lineWidth = 1;
    for (let x = 32; x < 288; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 176);
      ctx.stroke();
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 15px monospace';
    ctx.fillText(`GEIGER-MULLER | ${modeLabel}`, 14, 26);

    ctx.fillStyle = pulse ? '#fde047' : accentHex;
    ctx.font = '700 42px monospace';
    ctx.fillText(`${Math.round(cps)} CPS`, 14, 82);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 18px monospace';
    ctx.fillText(`N/N0=${remPct.toFixed(1)}%  A=${activityMbq.toFixed(2)}`, 14, 116);

    ctx.fillStyle = pulse ? '#34d399' : '#64748b';
    ctx.font = '600 15px monospace';
    ctx.fillText(pulse ? '● DETECTED CLICK PULSE' : '○ STANDBY MONITORING', 14, 144);

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(14, 155, 260, 10);
    ctx.fillStyle = accentHex;
    ctx.fillRect(14, 155, 260 * Math.max(0, Math.min(1, remPct / 100)), 10);

    tex.needsUpdate = true;
  };

  return {
    mesh,
    draw,
    dispose: () => {
      tex.dispose();
      mat.dispose();
    },
  };
}

/**
 * Dedicated 3D Nuclear Decay Bench for 3AS Unit 5:
 * - Translucent glass containment chamber holding an animated 3D radioactive nucleus (protons + neutrons)
 * - Distinct emitted particles: 4-nucleon α clusters (2p+2n), cyan β⁻ electrons, rose β⁺ positrons
 * - Lead collimator + Geiger-Müller cylindrical detector tube with mica window
 * - 3D Digital Geiger Counter with flashing pulse LED & stochastic CPS screen
 */
export function createUnit5Apparatus(
  mats: LabMaterialLibrary,
): ApparatusHandle {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  // Optical lab bench rail
  const rail = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 0.14, 1.05),
    mats.darkSteel,
  );
  rail.position.set(-0.15, 0.07, 0);
  rail.receiveShadow = true;
  group.add(rail);
  group.add(makeContactShadow(mats.contactShadowTexture, 2.5, -0.15, 0));

  // --- 1. Radioactive Source Pedestal + Glass Containment Dome (left) ---
  const sourceX = -1.45;
  const sourceY = 0.85;

  const sourcePedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.46, 0.52, 0.34, 24),
    mats.matteBlack,
  );
  sourcePedestal.position.set(sourceX, 0.31, 0);
  sourcePedestal.castShadow = true;
  group.add(sourcePedestal);

  // Translucent Borosilicate Containment Bell Jar (IOR 1.48)
  const domeGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.42, 0.92, 28, 1, true),
    mats.glass,
  );
  domeGlass.position.set(sourceX, 0.92, 0);
  domeGlass.renderOrder = 10;
  group.add(domeGlass);

  const domeTop = new THREE.Mesh(
    new THREE.TorusGeometry(0.42, 0.03, 10, 28),
    mats.brushedSteel,
  );
  domeTop.rotation.x = Math.PI / 2;
  domeTop.position.set(sourceX, 1.38, 0);
  group.add(domeTop);

  const domeBottom = new THREE.Mesh(
    new THREE.TorusGeometry(0.42, 0.015, 8, 28),
    mats.glassRim,
  );
  domeBottom.rotation.x = Math.PI / 2;
  domeBottom.position.set(sourceX, 0.48, 0);
  group.add(domeBottom);

  // 3D Clustered Radioactive Nucleus (Protons = deep crimson, Neutrons = slate steel-blue)
  const nucleusGroup = new THREE.Group();
  nucleusGroup.position.set(sourceX, sourceY, 0);

  const protonMat = new THREE.MeshStandardMaterial({
    color: 0xc53030,
    emissive: 0x7f1d1d,
    emissiveIntensity: 0.25,
    roughness: 0.32,
  });
  const neutronMat = new THREE.MeshStandardMaterial({
    color: 0x4b77a9,
    emissive: 0x1e3a5f,
    emissiveIntensity: 0.18,
    roughness: 0.35,
  });
  track(protonMat);
  track(neutronMat);

  const nucleonGeo = new THREE.SphereGeometry(0.088, 14, 14);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < 18; i++) {
    const y = 1 - (i / 17) * 2;
    const radiusAtY = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;
    const rad = i < 4 ? 0.075 : 0.165;
    const mesh = new THREE.Mesh(
      nucleonGeo,
      i % 2 === 0 ? protonMat : neutronMat,
    );
    mesh.position.set(
      Math.cos(theta) * radiusAtY * rad,
      y * rad,
      Math.sin(theta) * radiusAtY * rad,
    );
    nucleusGroup.add(mesh);
  }
  group.add(nucleusGroup);

  // Lead Collimator Aperture between source and GM tube
  const collimator = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.85, 0.65),
    mats.matteBlack,
  );
  collimator.position.set(-0.78, 0.56, 0);
  collimator.castShadow = true;
  group.add(collimator);

  const slitRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.14, 0.025, 10, 20),
    mats.brass,
  );
  slitRing.rotation.y = Math.PI / 2;
  slitRing.position.set(-0.7, sourceY, 0);
  group.add(slitRing);

  // --- 2. Emitted Radiation Particle Pools ---
  // Pool A: Alpha 4-nucleon clusters (2p + 2n)
  const alphaClusters: THREE.Group[] = [];
  const alphaOffsets = [
    [0.036, 0.03, 0],
    [-0.036, -0.03, 0],
    [0.02, -0.03, 0.035],
    [-0.02, 0.03, -0.035],
  ];
  const smallNucleonGeo = new THREE.SphereGeometry(0.042, 10, 10);
  for (let i = 0; i < 8; i++) {
    const cg = new THREE.Group();
    for (let j = 0; j < 4; j++) {
      const s = new THREE.Mesh(
        smallNucleonGeo,
        j < 2 ? protonMat : neutronMat,
      );
      s.position.set(alphaOffsets[j][0], alphaOffsets[j][1], alphaOffsets[j][2]);
      cg.add(s);
    }
    group.add(cg);
    alphaClusters.push(cg);
  }

  // Pool B: Beta- & Beta+ leptons (muted non-neon particle tones)
  const betaMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    emissive: 0x1d4ed8,
    emissiveIntensity: 0.45,
    roughness: 0.28,
  });
  track(betaMat);
  const betaGeo = new THREE.SphereGeometry(0.038, 10, 10);
  const betaParticles: THREE.Mesh[] = [];
  for (let i = 0; i < 12; i++) {
    const bp = new THREE.Mesh(betaGeo, betaMat);
    group.add(bp);
    betaParticles.push(bp);
  }

  // --- 3. Geiger-Müller Cylindrical Detector Tube (center-right) ---
  const gmGroup = new THREE.Group();
  gmGroup.position.set(0.55, sourceY, 0);

  const gmTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.18, 1.15, 24),
    mats.brushedSteel,
  );
  gmTube.rotation.z = Math.PI / 2;
  gmTube.castShadow = true;
  gmGroup.add(gmTube);

  const micaWindow = new THREE.Mesh(
    new THREE.CylinderGeometry(0.165, 0.165, 0.05, 20),
    mats.glass,
  );
  micaWindow.rotation.z = Math.PI / 2;
  micaWindow.position.x = -0.58;
  gmGroup.add(micaWindow);

  const gmSupport = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.075, 0.72, 12),
    mats.darkSteel,
  );
  gmSupport.position.y = -0.38;
  gmGroup.add(gmSupport);
  group.add(gmGroup);

  // --- 4. High-Detail Slanted 3D Digital Geiger-Müller Counter with Pulse LED ---
  const counterConsole = buildDetailedDigitalConsole(mats, track, {
    width: 1.38,
    height: 0.96,
    depth: 0.82,
    accentMaterial: mats.valveOrange,
  });
  counterConsole.group.position.set(1.75, 0, 0.52);
  counterConsole.group.rotation.y = -0.38;

  const pulseLedMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.3,
    }),
  );
  const pulseLed = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 14, 14),
    pulseLedMat,
  );
  pulseLed.position.set(0.42, 0.98, 0.02);
  counterConsole.group.add(pulseLed);

  const geigerScreen = track(createGeigerScreen(1.08, 0.62));
  geigerScreen.mesh.position.set(0, 0, 0.005);
  counterConsole.screenMount.add(geigerScreen.mesh);
  group.add(counterConsole.group);

  const gmSocketWorld = counterConsole.leftSocketLocal
    .clone()
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), -0.38)
    .add(counterConsole.group.position);

  // Shielded signal cable from GM tube to Digital Counter BNC port
  const cablePts = [
    new THREE.Vector3(1.12, sourceY, 0),
    new THREE.Vector3(1.22, sourceY - 0.12, 0.25),
    gmSocketWorld,
  ];
  const cable = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cablePts), 22, 0.022, 8, false),
    mats.matteBlack,
  );
  group.add(cable);

  return {
    group,
    defaultCameraPos: new THREE.Vector3(1.65, 2.35, 4.65),
    defaultCameraTarget: new THREE.Vector3(0.05, 0.75, 0.1),
    loupePos: new THREE.Vector3(sourceX + 0.25, sourceY + 0.15, 1.55),
    loupeTarget: new THREE.Vector3(sourceX, sourceY, 0),
    update: (vs, elapsed) => {
      const modeIdx = Math.round(vs.decayModeIdx ?? 0); // 0=alpha, 1=beta-, 2=beta+
      const rem = Math.max(0.04, Math.min(1, vs.remainingRatio ?? 0.8));
      const cps = vs.geigerCps ?? 0;
      const pulse = (vs.geigerPulse ?? 0) > 0.5;
      const aCur = vs.aCur ?? 0;
      const tCur = vs.tCur ?? 0;

      // Animate nuclear excitation & rotation
      const animClock = elapsed + tCur * 0.45;
      nucleusGroup.rotation.y = animClock * 0.9;
      nucleusGroup.rotation.x = Math.sin(animClock * 1.4) * 0.25;
      const nucScale = 0.72 + rem * 0.34;
      nucleusGroup.scale.setScalar(nucScale);
      protonMat.emissiveIntensity = 0.12 + rem * 0.35;

      // Emitted radiation stream from sourceX to GM window (-0.03)
      const isAlpha = modeIdx === 0;
      const activeAlphaCount = isAlpha ? Math.max(1, Math.round(rem * alphaClusters.length)) : 0;
      for (let i = 0; i < alphaClusters.length; i++) {
        const show = i < activeAlphaCount;
        alphaClusters[i].visible = show;
        if (show) {
          const ph = (animClock * 0.95 + i / alphaClusters.length) % 1;
          alphaClusters[i].position.set(
            sourceX + 0.25 + ph * 1.15,
            sourceY + Math.sin(i * 2.3 + animClock * 2) * 0.05 * ph,
            Math.cos(i * 1.8) * 0.04 * ph,
          );
          alphaClusters[i].rotation.set(animClock * 2 + i, animClock * 1.5, 0);
        }
      }

      const activeBetaCount = !isAlpha ? Math.max(1, Math.round(rem * betaParticles.length)) : 0;
      betaMat.color.setHex(modeIdx === 1 ? 0x2563eb : 0xc2255c);
      betaMat.emissive.setHex(modeIdx === 1 ? 0x1e40af : 0x881337);
      for (let i = 0; i < betaParticles.length; i++) {
        const show = i < activeBetaCount;
        betaParticles[i].visible = show;
        if (show) {
          const ph = (animClock * 1.85 + i / betaParticles.length) % 1;
          betaParticles[i].position.set(
            sourceX + 0.25 + ph * 1.18,
            sourceY + Math.sin(i * 3.1 + animClock * 4) * 0.065 * ph,
            Math.cos(i * 2.2) * 0.05 * ph,
          );
        }
      }

      // Flash Geiger detection LED on pulse
      pulseLedMat.emissiveIntensity = pulse ? 3.0 : 0.2;

      const modeLbl = modeIdx === 0 ? 'ALPHA' : modeIdx === 1 ? 'BETA-' : 'BETA+';
      const accent = modeIdx === 0 ? '#f59e0b' : modeIdx === 1 ? '#38bdf8' : '#f43f5e';
      geigerScreen.draw(modeLbl, cps, rem * 100, aCur, pulse, accent);
    },
    dispose: () => {
      disposeApparatusTree(group, disposables);
    },
  };
}

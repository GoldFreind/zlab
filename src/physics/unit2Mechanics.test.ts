import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeUnit2Simulation,
  getDefaultUnit2Params,
} from './unit2Mechanics';

test('3AS Unit 2 Vertical Fall in Air: RK4 linear & quadratic drag, Archimedes toggle, and free fall', () => {
  const params = {
    ...getDefaultUnit2Params(),
    u2_bodyType: 0,
    u2_massG: 5,
    u2_volumeL: 1.5,
    u2_rhoAir: 1.3,
    u2_kAir: 0.015,
    u2_dragMode: 1,
    u2_archimedes: 1,
  };
  const m = 0.005;
  const vol = 0.0015;
  const k = 0.015;
  const expectedA0 = 9.81 * (1 - (1.3 * vol) / m);
  const expectedTau = m / k;
  const expectedVlim = expectedA0 * expectedTau;

  const snap = computeUnit2Simulation('vertical_fall', params, expectedTau, 'exam', 'v');
  assert.ok(
    Math.abs(snap.visualState.a0 - expectedA0) < 1e-3,
    `Expected a0 ≈ ${expectedA0}, got ${snap.visualState.a0}`,
  );
  assert.ok(
    Math.abs(snap.examExpectedValue - expectedVlim) < 1e-4,
    `Expected v_lim ≈ ${expectedVlim}, got ${snap.examExpectedValue}`,
  );
  assert.equal(snap.regimeBoundaryX?.toFixed(4), (5 * expectedTau).toFixed(4));

  // At t = tau, v(tau) = (1 - 1/e) * v_lim ≈ 0.6321 * v_lim
  const expectedVTau = expectedVlim * (1 - Math.exp(-1));
  assert.ok(
    Math.abs(snap.currentY - expectedVTau) < 0.02,
    `Expected v(tau) ≈ ${expectedVTau}, got ${snap.currentY}`,
  );

  // Force balance at steady state (t = 6*tau): buoyancyRatio + dragRatio -> 1
  const endSnap = computeUnit2Simulation(
    'vertical_fall',
    params,
    snap.maxSimTime,
    'exam',
    'v',
  );
  const sumUpwardRatio =
    endSnap.visualState.buoyancyRatio + endSnap.visualState.dragRatio;
  assert.ok(
    Math.abs(sumUpwardRatio - 1) < 0.015,
    `Expected P = Π + f at steady state (ratio≈1), got ${sumUpwardRatio}`,
  );
  // Stroboscopy frames are strictly monotonic once reached
  assert.ok(endSnap.visualState.strobe10 > endSnap.visualState.strobe5);

  // Neglecting Archimedes sets a0 = g exactly
  const noArchSnap = computeUnit2Simulation(
    'vertical_fall',
    { ...params, u2_archimedes: 0 },
    0,
    'exam',
    'v',
  );
  assert.ok(Math.abs(noArchSnap.visualState.a0 - 9.81) < 1e-4);
  assert.equal(noArchSnap.visualState.buoyancyN, 0);

  // Quadratic drag f = k*v^2: v_lim = sqrt((m*g - Π) / k)
  const quadSnap = computeUnit2Simulation(
    'vertical_fall',
    { ...params, u2_massG: 12, u2_volumeL: 0.08, u2_kAir: 0.008, u2_dragMode: 2 },
    0,
    'exam',
    'v',
  );
  const quadExpectedVlim = Math.sqrt((0.012 * 9.81 - 1.3 * 0.00008 * 9.81) / 0.008);
  assert.ok(Math.abs(quadSnap.visualState.vLim - quadExpectedVlim) < 1e-3);

  // Free fall: f = 0, Π = 0, v(t) = g * t
  const freeSnap = computeUnit2Simulation(
    'vertical_fall',
    { ...params, u2_bodyType: 2, u2_massG: 200, u2_dragMode: 0, u2_archimedes: 0 },
    0.5,
    'exam',
    'v',
  );
  assert.equal(freeSnap.visualState.isFreeFall, 1);
  assert.equal(freeSnap.visualState.dragCurN, 0);
  assert.equal(freeSnap.visualState.buoyancyN, 0);
  assert.ok(Math.abs(freeSnap.currentY - 9.81 * 0.5) < 0.01);
});

test('3AS Unit 2 Projectile Motion: RK4 matches exact apex coordinates and horizontal range', () => {
  const params = {
    ...getDefaultUnit2Params(),
    u2_projAngle: 45,
    u2_projV0: 12,
    u2_projH0: 1.2,
    u2_gravity: 9.81,
  };
  const alpha = (45 * Math.PI) / 180;
  const vx0 = 12 * Math.cos(alpha);
  const vy0 = 12 * Math.sin(alpha);
  const tApex = vy0 / 9.81;
  const expectedXApex = vx0 * tApex;
  const expectedYApex = 1.2 + (vy0 * vy0) / (2 * 9.81);
  const tFlight = (vy0 + Math.sqrt(vy0 * vy0 + 2 * 9.81 * 1.2)) / 9.81;
  const expectedRange = vx0 * tFlight;

  const snap = computeUnit2Simulation('projectile', params, tApex, 'exam', 'yx');
  assert.ok(
    Math.abs(snap.visualState.xApex - expectedXApex) < 1e-3,
    `Apex x mismatch: ${snap.visualState.xApex} vs ${expectedXApex}`,
  );
  assert.ok(
    Math.abs(snap.visualState.yApex - expectedYApex) < 1e-3,
    `Apex y mismatch: ${snap.visualState.yApex} vs ${expectedYApex}`,
  );
  assert.ok(
    Math.abs(snap.visualState.xRange - expectedRange) < 1e-3,
    `Range mismatch: ${snap.visualState.xRange} vs ${expectedRange}`,
  );
  // At apex, vertical velocity vy ≈ 0 while vx stays constant
  assert.ok(Math.abs(snap.visualState.vyCur) < 0.05);
  assert.ok(Math.abs(snap.visualState.vxCur - vx0) < 1e-4);
});

test('3AS Unit 2 Inclined & Horizontal Plane: computes exact two-phase accelerations a1 and a2', () => {
  const params = {
    ...getDefaultUnit2Params(),
    u2_incAngle: 30, // sin(30°) = 0.5
    u2_friction: 1.0,
    u2_cartMass: 0.5,
    u2_inclineLen: 2.0,
  };
  const expectedA1 = 9.81 * 0.5 - 1.0 / 0.5; // 4.905 - 2.0 = 2.905 m/s^2
  const expectedA2 = -1.0 / 0.5; // -2.0 m/s^2
  const tBottom = Math.sqrt((2 * 2.0) / expectedA1);
  const vBottom = expectedA1 * tBottom;

  const snapIncline = computeUnit2Simulation(
    'inclined_plane',
    params,
    tBottom * 0.5,
    'exam',
    'v',
  );
  assert.equal(snapIncline.visualState.onIncline, 1);
  assert.ok(
    Math.abs(snapIncline.examExpectedValue - expectedA1) < 1e-3,
    `Expected a1 ≈ ${expectedA1}, got ${snapIncline.examExpectedValue}`,
  );

  // Mid horizontal deceleration phase
  const snapHoriz = computeUnit2Simulation(
    'inclined_plane',
    params,
    tBottom + 0.5,
    'exam',
    'v',
  );
  assert.equal(snapHoriz.visualState.onIncline, 0);
  assert.ok(
    Math.abs(snapHoriz.visualState.aCur - expectedA2) < 1e-3,
    `Expected a2 ≈ ${expectedA2}, got ${snapHoriz.visualState.aCur}`,
  );
  assert.ok(
    snapHoriz.visualState.vCur < vBottom,
    'Speed should decrease along horizontal plane under friction',
  );
});

test('3AS Unit 2 Inclined Plane: static friction holds cart at rest when f >= P·sin(α)', () => {
  const params = {
    ...getDefaultUnit2Params(),
    u2_incAngle: 10,
    u2_friction: 3.0,
    u2_cartMass: 0.5,
  };
  const snap = computeUnit2Simulation('inclined_plane', params, 1.5, 'exam', 'v');
  assert.equal(snap.visualState.canSlide, 0);
  assert.equal(snap.visualState.vCur, 0);
  assert.equal(snap.visualState.aCur, 0);
});

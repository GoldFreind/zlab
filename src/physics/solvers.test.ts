import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeTangentAt,
  evaluateExamAnswer,
  integrateRK4,
} from './rk4';
import {
  computeSimulation,
  solveWeakAcidStrongBasePH,
} from './simulationEngine';
import { ALL_UNITS, getDefaultParams } from '../data/curriculum';

test('RK4 integrates exponential decay y\' = -y with < 1e-6 error', () => {
  const res = integrateRK4(0, 2, [1], 0.05, (_t, y) => [-y[0]]);
  const last = res[res.length - 1];
  const exact = Math.exp(-2);
  assert.ok(
    Math.abs(last.y[0] - exact) < 1e-6,
    `Expected ${exact}, got ${last.y[0]}`,
  );
});

test('computeTangentAt computes accurate slope and asymptote intercept (tau)', () => {
  const E = 12;
  const tau = 20;
  const points = Array.from({ length: 201 }, (_, i) => {
    const t = i * 0.5;
    return { x: t, y: E * (1 - Math.exp(-t / tau)) };
  });
  const tangent = computeTangentAt(points, 0, E);
  assert.ok(tangent !== null);
  // Exact initial slope is E/tau = 0.6
  assert.ok(Math.abs(tangent.slope - E / tau) < 0.01);
  // Intercept with y = E should be at t = tau = 20
  assert.ok(
    tangent.asymptoteInterceptX !== null &&
      Math.abs(tangent.asymptoteInterceptX - tau) < 0.3,
  );
});

test('3AS Unit 3 RC circuit satisfies uC(tau) ≈ 0.632 * E', () => {
  const params = {
    circuitType: 0,
    phase: 0,
    emf: 12,
    resistance: 200,
    reactiveVal: 100, // 100 uF => tau = 20 ms
  };
  const snap = computeSimulation('3as-u3-rc-rl', params, 20, 'educational');
  const expected = 12 * (1 - Math.exp(-1));
  assert.ok(
    Math.abs(snap.currentY - expected) < 0.05,
    `Expected uC(tau) ≈ ${expected.toFixed(3)}, got ${snap.currentY.toFixed(3)}`,
  );
  assert.ok(
    Math.abs(snap.examExpectedValue - 20) < 1e-9,
    `Expected tau = 20 ms, got ${snap.examExpectedValue}`,
  );
});

test('3AS Unit 4 weak acid-strong base pH matches half-equivalence pH = pKa and basic pH_E > 7', () => {
  const ca = 0.1;
  const va = 20;
  const cb = 0.1;
  const pka = 4.75;
  const phHalf = solveWeakAcidStrongBasePH(ca, va, cb, 10, pka);
  const phEq = solveWeakAcidStrongBasePH(ca, va, cb, 20, pka);

  assert.ok(
    Math.abs(phHalf - pka) < 0.03,
    `At half-equivalence expected pH ≈ ${pka}, got ${phHalf}`,
  );
  assert.ok(phEq > 8.0 && phEq < 9.5, `Expected basic equivalence pH, got ${phEq}`);
});

test('3AS Unit 6 esterification equimolar primary alcohol reaches ~66.7% yield (K = 4)', () => {
  const params = {
    nAcid: 1.0,
    nAlcohol: 1.0,
    alcoholClass: 0,
    waterRemoval: 0,
  };
  const snap = computeSimulation('3as-u6-esterification', params, 60, 'educational');
  assert.ok(
    Math.abs(snap.examExpectedValue - 66.67) < 0.1,
    `Expected ~66.67% yield, got ${snap.examExpectedValue}`,
  );
});

test('1AS Unit 2 Snell-Descartes refraction obeys n1*sin(i1) = n2*sin(i2) and detects TIR', () => {
  // Air -> Glass (IOR 1.48) at 30 deg
  const airToGlass = computeSimulation(
    '1as-u2-refraction',
    { i1Deg: 30, n1: 1.0, n2: 1.48 },
    0,
    'educational',
  );
  const expectedI2 = (Math.asin(0.5 / 1.48) * 180) / Math.PI;
  assert.ok(Math.abs(airToGlass.currentY - expectedI2) < 0.05);
  assert.equal(airToGlass.visualState.isTIR, 0);

  // Glass (1.48) -> Air (1.00) at 60 deg (above critical angle ~42.5 deg)
  const tir = computeSimulation(
    '1as-u2-refraction',
    { i1Deg: 60, n1: 1.48, n2: 1.0 },
    0,
    'educational',
  );
  assert.equal(tir.visualState.isTIR, 1);
});

test('All 11 curriculum units compute finite series, readouts, and equations', () => {
  assert.equal(ALL_UNITS.length, 11);
  for (const unit of ALL_UNITS) {
    const params = getDefaultParams(unit.id);
    const snap = computeSimulation(unit.id, params, unit.maxTime * 0.4, 'exam');
    assert.ok(snap.series.length >= 20, `Unit ${unit.id} has sparse series`);
    assert.ok(snap.readouts.length >= 3, `Unit ${unit.id} missing readouts`);
    assert.ok(snap.equations.length >= 1, `Unit ${unit.id} missing equations`);
    assert.ok(
      Number.isFinite(snap.examExpectedValue),
      `Unit ${unit.id} examExpectedValue is not finite`,
    );
  }
});

test('evaluateExamAnswer enforces ±0.02 Baccalauréat precision tolerance', () => {
  assert.equal(evaluateExamAnswer(4.76, 4.75, 0.02).passed, true);
  assert.equal(evaluateExamAnswer(4.80, 4.75, 0.02).passed, false);
  assert.equal(evaluateExamAnswer(4.80, 4.75, 0.1).passed, true);
});

test('2AS Unit 2 Conductimetry exposes exact live conductance gVal matching Kohlrausch readout', () => {
  const snap10 = computeSimulation(
    '2as-u2-conductimetry',
    { ca: 10, va: 200, cb: 200 },
    0,
    'educational',
  );
  const snap20 = computeSimulation(
    '2as-u2-conductimetry',
    { ca: 20, va: 200, cb: 200 },
    0,
    'educational',
  );
  assert.ok(Math.abs(snap10.visualState.gVal - 4.263) < 0.02);
  assert.ok(Math.abs(snap20.visualState.gVal - 8.526) < 0.02);
});

test('2AS Unit 1 Work-Energy stops cleanly without dry-friction chatter under high friction', () => {
  const snap = computeSimulation(
    '2as-u1-work-energy',
    { stiffness: 120, compression: 15, mass: 0.5, angleDeg: 15, friction: 2.5 },
    3.5,
    'educational',
  );
  const vEnd = snap.readouts.find((r) => r.symbol === 'v(t)')?.value ?? 1;
  assert.ok(Math.abs(vEnd) < 1e-3, `Expected block at rest, got v=${vEnd}`);
});

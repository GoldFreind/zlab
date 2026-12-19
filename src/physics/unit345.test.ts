import test from 'node:test';
import assert from 'node:assert/strict';
import { computeUnit3Simulation, getDefaultUnit3Params } from './unit3Electric';
import { computeElectricalExperimentState } from './useElectricalSolver';
import {
  computeUnit4Simulation,
  evaluateIndicatorColor,
  getDefaultUnit4Params,
  solveWeakBaseStrongAcidPH,
} from './unit4AcidsBases';
import { computeUnit5Simulation, getDefaultUnit5Params } from './unit5Nuclear';
import { computeSimulation } from './simulationEngine';

test('3AS Unit 3 RC Charge & Discharge: matches tau = R*C and stored energy Ec = 0.5*C*uC^2', () => {
  const params = { ...getDefaultUnit3Params(), u3_emf: 12, u3_R: 200, u3_C: 100 };
  // tau = 200 * 100e-6 = 0.02 s = 20 ms
  const chargeAtTau = computeUnit3Simulation('rc', 1, params, 20, 'exam', 'uMain');
  assert.ok(Math.abs(chargeAtTau.tauMs - 20) < 1e-6);
  const expectedUc = 12 * (1 - Math.exp(-1));
  assert.ok(
    Math.abs(chargeAtTau.currentY - expectedUc) < 0.02,
    `Expected uC(tau) ≈ ${expectedUc}, got ${chargeAtTau.currentY}`,
  );
  const expectedEcMj = 0.5 * 100e-6 * expectedUc * expectedUc * 1000;
  assert.ok(Math.abs(chargeAtTau.storedEnergyMj - expectedEcMj) < 0.05);

  // Neutral switch K=0 holds voltage constant with zero current
  const neutral = computeUnit3Simulation('rc', 0, params, 20, 'exam', 'i');
  assert.equal(neutral.currentY, 0);

  // Discharge K=2 at t = tau decays to E/e
  const dischargeAtTau = computeUnit3Simulation('rc', 2, params, 20, 'exam', 'uMain');
  assert.ok(Math.abs(dischargeAtTau.currentY - 12 / Math.E) < 0.02);
});

test('3AS Unit 3 RL Build-up & Decay: matches tau = L/(R+r) and steady current I0 = E/(R+r)', () => {
  const params = {
    ...getDefaultUnit3Params(),
    u3_emf: 12,
    u3_R: 100,
    u3_L: 480,
    u3_rInt: 20,
  };
  // R+r = 120 Ohm, L = 0.48 H => tau = 4 ms, I0 = 12/120 = 100 mA
  const snap = computeUnit3Simulation('rl', 1, params, 4, 'exam', 'i');
  assert.ok(Math.abs(snap.tauMs - 4) < 1e-6);
  const expectedI = 100 * (1 - Math.exp(-1));
  assert.ok(
    Math.abs(snap.currentY - expectedI) < 0.2,
    `Expected i(tau) ≈ ${expectedI} mA, got ${snap.currentY}`,
  );
});

test('3AS Unit 4 Acid-Base Titration: weak acid + strong base AND weak base + strong acid + indicators', () => {
  const params = getDefaultUnit4Params();
  // Weak acid CH3COOH (0.1M, 20mL, pKa 4.75) + NaOH (0.1M) => VE = 20mL, pHE > 7
  const acidSnap = computeUnit4Simulation(
    'acid_by_base',
    'phenolphthalein',
    params,
    10,
    'exam',
    'ph',
  );
  assert.ok(Math.abs(acidSnap.vEquivMl - 20) < 1e-6);
  assert.ok(Math.abs(acidSnap.currentY - 4.75) < 0.05, 'Half-equivalence pH ≈ pKa');
  assert.ok(acidSnap.pHEquiv > 8.2 && acidSnap.pHEquiv < 9.5);
  assert.ok(acidSnap.tauFInitial > 0 && acidSnap.tauFInitial < 0.05);
  assert.equal(acidSnap.indicatorColor.suitableForEquivalence, true);

  // Weak base NH3 (0.1M, 20mL, pKa 9.25) + HCl (0.1M) => VE = 20mL, pHE < 7
  const baseSnap = computeUnit4Simulation(
    'base_by_acid',
    'methyl_orange',
    params,
    20,
    'exam',
    'ph',
  );
  assert.ok(baseSnap.pHEquiv < 6.0 && baseSnap.pHEquiv > 4.5);
  const pHHalfBase = solveWeakBaseStrongAcidPH(0.1, 20, 0.1, 10, 9.25);
  assert.ok(Math.abs(pHHalfBase - 9.25) < 0.05);

  // Indicator BBT color transitions yellow -> green -> blue
  const bbtAcid = evaluateIndicatorColor(4.5, 'bbt', 7.0);
  const bbtBase = evaluateIndicatorColor(9.0, 'bbt', 7.0);
  assert.notEqual(bbtAcid.hex, bbtBase.hex);
});

test('3AS Unit 5 Nuclear Decay: alpha, beta-, beta+ obey N(t1/2) = N0/2 and A(t) = lambda*N(t)', () => {
  const params = { ...getDefaultUnit5Params(), u5_n0: 10, u5_tHalf: 8 };
  const snapHalf = computeUnit5Simulation('alpha', params, 8, 'exam', 'N');
  assert.ok(
    Math.abs(snapHalf.currentY - 5.0) < 0.02,
    `Expected N(t1/2) = 5.0, got ${snapHalf.currentY}`,
  );
  assert.ok(Math.abs(snapHalf.tau - 8 / Math.LN2) < 1e-4);

  const betaMinus = computeUnit5Simulation('beta_minus', params, 0, 'exam', 'A');
  const expectedA0 = (Math.LN2 / 8) * 10;
  assert.ok(Math.abs(betaMinus.currentY - expectedA0) < 0.01);

  const betaPlus = computeUnit5Simulation('beta_plus', params, 16, 'exam', 'N');
  assert.ok(Math.abs(betaPlus.currentY - 2.5) < 0.02, 'After 2 half-lives N = N0/4');
});

test('3AS U6 Esterification (primary/secondary/tertiary), 2AS U3 wire/coil, and 1AS U1 circular motion', () => {
  const prim = computeSimulation(
    '3as-u6-esterification',
    { alcoholClass: 0, nAcid: 1, nAlcohol: 1, catalyst: 1, heating: 1, waterRemoval: 0 },
    180,
    'exam',
  );
  const sec = computeSimulation(
    '3as-u6-esterification',
    { alcoholClass: 1, nAcid: 1, nAlcohol: 1, catalyst: 1, heating: 1, waterRemoval: 0 },
    180,
    'exam',
  );
  const tert = computeSimulation(
    '3as-u6-esterification',
    { alcoholClass: 2, nAcid: 1, nAlcohol: 1, catalyst: 1, heating: 1, waterRemoval: 0 },
    180,
    'exam',
  );
  assert.ok(prim.examExpectedValue > 64 && prim.examExpectedValue < 69, 'Primary ~67%');
  assert.ok(sec.examExpectedValue > 57 && sec.examExpectedValue < 63, 'Secondary ~60%');
  assert.ok(tert.examExpectedValue >= 5 && tert.examExpectedValue <= 12, 'Tertiary ~5-10%');

  const wireB = computeSimulation(
    '2as-u3-magnetic-field',
    { sourceType: 1, currentI: 4, turnsN: 200, lengthL: 0.4 },
    4,
    'exam',
  );
  const flatCoilB = computeSimulation(
    '2as-u3-magnetic-field',
    { sourceType: 2, currentI: 4, turnsN: 200, lengthL: 0.4 },
    4,
    'exam',
  );
  assert.ok(wireB.examExpectedValue > 0 && flatCoilB.examExpectedValue > wireB.examExpectedValue);

  const circular = computeSimulation(
    '1as-u1-curved-motion',
    { motionType: 1, v0: 6, angleDeg: 45, h0: 0.4 },
    1.0,
    'exam',
  );
  assert.equal(circular.visualState.motionType, 1);
  assert.ok(circular.examExpectedValue > 0, 'Circular centripetal acceleration > 0');
});

test('3AS Specialized 5 Electrical Experiments: RC/RL Lamps, Electron Opposition, Iron Core, Freewheeling Diode & CRO INV_CH2', () => {
  const baseInput = {
    simTimeSec: 0,
    switchPos: 1 as const,
    emf: 6,
    R: 100,
    rCoil: 10,
    C_uF: 4700,
    L_H: 2.0,
    R_L1: 12,
    R_L2: 12,
    ironCoreInserted: true,
    diodeConnected: true,
    scopeCircuitMode: 'rc' as const,
    vDivCh1: 5,
    vDivCh2: 5,
    msDiv: 20,
    posY1: -1.5,
    posY2: 1.5,
    invCh2: true,
    dualMode: true,
    holdRun: true,
  };

  // 1. exp_rc_lamps: L1 stays steady; L2 flashes at t=0 then dims at large t
  const rcStart = computeElectricalExperimentState({ ...baseInput, expId: 'exp_rc_lamps', simTimeSec: 0 });
  const rcEnd = computeElectricalExperimentState({ ...baseInput, expId: 'exp_rc_lamps', simTimeSec: 0.5 });
  assert.ok(rcStart.l1Brightness > 0.8 && rcEnd.l1Brightness === rcStart.l1Brightness);
  assert.ok(rcStart.l2Brightness > 0.8 && rcEnd.l2Brightness < 0.01);

  // 2. exp_rc_micro: electron drift opposes conventional current I on charge & discharge
  const micChg = computeElectricalExperimentState({ ...baseInput, expId: 'exp_rc_micro', emf: 12, R: 200, C_uF: 100, switchPos: 1, simTimeSec: 0.01 });
  const micDis = computeElectricalExperimentState({ ...baseInput, expId: 'exp_rc_micro', emf: 12, R: 200, C_uF: 100, switchPos: 2, simTimeSec: 0.01 });
  assert.ok(micChg.iMainA > 0 && micChg.electronSpeedNorm < 0);
  assert.ok(micDis.iMainA < 0 && micDis.electronSpeedNorm > 0);

  // 3. exp_rl_lamps: iron core multiplies tau (4x vs air core)
  const rlAir = computeElectricalExperimentState({ ...baseInput, expId: 'exp_rl_lamps', ironCoreInserted: false, simTimeSec: 0.02 });
  const rlIron = computeElectricalExperimentState({ ...baseInput, expId: 'exp_rl_lamps', ironCoreInserted: true, simTimeSec: 0.02 });
  assert.ok(rlIron.tauSec > rlAir.tauSec * 3.5);
  assert.ok(rlIron.l2Brightness < rlAir.l2Brightness);

  // 4. exp_rl_magnetic: turn-off with diode keeps long decay & zero spark; without diode triggers Switch_Spark
  const magDiode = computeElectricalExperimentState({ ...baseInput, expId: 'exp_rl_magnetic', switchPos: 0, diodeConnected: true, simTimeSec: 0.02 });
  const magSpark = computeElectricalExperimentState({ ...baseInput, expId: 'exp_rl_magnetic', switchPos: 0, diodeConnected: false, simTimeSec: 0.02 });
  assert.equal(magDiode.sparkIntensity, 0);
  assert.ok(magDiode.bFieldNorm > 0.7);
  assert.ok(magSpark.sparkIntensity > 0.5 && magSpark.bFieldNorm < 0.05);

  // 5. exp_oscilloscope: INV_CH2 flips CH2 uR polarity cleanly under common ground
  const croNormal = computeElectricalExperimentState({ ...baseInput, expId: 'exp_oscilloscope', emf: 12, R: 200, C_uF: 100, invCh2: false });
  const croInv = computeElectricalExperimentState({ ...baseInput, expId: 'exp_oscilloscope', emf: 12, R: 200, C_uF: 100, invCh2: true });
  assert.ok(croNormal.ch2Samples[0] < 0 && Math.abs(croNormal.ch2Samples[0] + croInv.ch2Samples[0]) < 1e-6);
});

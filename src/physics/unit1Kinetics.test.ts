import test from 'node:test';
import assert from 'node:assert/strict';
import { computePipetteDistributionState } from './titrationAnimation';
import {
  INITIAL_TITRATION_WORKFLOW,
  UNIT1_SAMPLE_COUNT,
  buildAll10RecordedPoints,
  computeBeerLambertColor,
  computeTitrationMetricsFromVe,
  computeUnit1Simulation,
} from './unit1Kinetics';

test('Beer-Lambert physical color transitions smoothly across I2 concentration regimes and starch complex', () => {
  const clear = computeBeerLambertColor(0.0, false);
  const straw = computeBeerLambertColor(1.5, false);
  const amber = computeBeerLambertColor(10.0, false);
  const darkBrown = computeBeerLambertColor(30.0, false);
  const indigo = computeBeerLambertColor(1.5, true);
  const indigoNearEq = computeBeerLambertColor(0.25, true);
  const eqClear = computeBeerLambertColor(0.02, true);

  assert.match(clear.arabicName, /شفاف/);
  assert.equal(clear.cssHex, '#e0f2fe');
  assert.match(straw.arabicName, /أصفر قشي/);
  assert.equal(straw.starchRecommended, true);
  assert.match(amber.arabicName, /كهرماني/);
  assert.match(darkBrown.arabicName, /بني محمر/);
  assert.match(indigo.arabicName, /أزرق نيلي/);
  assert.equal(indigo.cssHex, '#1e1b4b');
  assert.equal(indigoNearEq.cssHex, '#1e1b4b');
  assert.match(eqClear.arabicName, /نقطة التكافؤ/);
  assert.equal(eqClear.cssHex, '#e0f2fe');

  // Transmittance strictly decreases with concentration
  assert.ok(clear.transmittance > straw.transmittance);
  assert.ok(straw.transmittance > amber.transmittance);
  assert.ok(amber.transmittance > darkBrown.transmittance);
});

test('Unit 1 Method 1 (Colorimetric Titration) uses 10 equal pre-divided samples (V0=V_total/10), quenches in ice bath, and obeys x=5*Ct*VE', () => {
  // Ice-bath state keeps quenched color while flask remains clear until transfer
  const inBathSnap = computeUnit1Simulation(
    'titration',
    { c1: 0.1, c2: 0.3, temp: 25, catalyst: 0 },
    20,
    'educational',
    'x',
    {
      ...INITIAL_TITRATION_WORKFLOW,
      buretteFilledAndZeroed: true,
      reactantsMixed: true,
      activeSampleIndex: 2,
      sampleInIceBath: true,
      sampleInFlask: false,
      sampleTimeMin: 10,
      recordedPoints: [
        {
          sampleIndex: 0,
          timeMin: 3,
          veRecordedMl: 6.2,
          veTrueMl: 6.2,
          nI2SampleMmol: 0.31,
          i2ConcMmolL: 15.5,
          xMmol: 3.1,
        },
      ],
    },
  );
  assert.notEqual(inBathSnap.visualState.quenchedColorHex, 0xe0f2fe);
  assert.equal(inBathSnap.flaskColor.cssHex, '#e0f2fe');
  assert.equal(inBathSnap.sampleCupI2MmolL.length, UNIT1_SAMPLE_COUNT);
  // Sample #1 (idx 0) was titrated -> empty & marked titrated
  assert.equal(inBathSnap.visualState.cupTitrated_0, 1);
  assert.equal(inBathSnap.visualState.cupFilled_0, 0);
  // Sample #3 (idx 2) is held in ice bath -> not filled on bench
  assert.equal(inBathSnap.visualState.cupFilled_2, 0);
  // Remaining un-titrated samples (e.g. #4..#10) share live [I2](t)
  assert.equal(inBathSnap.visualState.cupFilled_3, 1);
  assert.equal(inBathSnap.visualState.cupHex_3, inBathSnap.visualState.cupHex_9);

  const workflow = {
    ...INITIAL_TITRATION_WORKFLOW,
    buretteFilledAndZeroed: true,
    reactantsMixed: true,
    activeSampleIndex: 3,
    sampleInIceBath: true,
    sampleInFlask: true,
    sampleTimeMin: 10,
    buretteVolumeAddedMl: 0,
  };
  const snap = computeUnit1Simulation(
    'titration',
    { c1: 0.1, c2: 0.3, temp: 25, catalyst: 0 },
    12,
    'educational',
    'x',
    workflow,
  );

  assert.equal(snap.sampleCupI2MmolL.length, 10);
  assert.ok(snap.currentSampleTrueVeMl > 0.5);
  assert.ok(snap.tableModes.symbols.columns[0].intermediate === 'n₁ - x');
  assert.ok(snap.tableModes.withX.columns[0].intermediate.includes('- x'));
  assert.ok(!snap.tableModes.values.columns[0].intermediate.includes('x'));
  assert.match(snap.equations[0].symbolic, /5 × Ct × VE/);

  // Verify stoichiometry: x = 10 * n(I2)_sample = 5 * Ct * VE
  const metrics = computeTitrationMetricsFromVe(12.0);
  assert.ok(Math.abs(metrics.nI2SampleMmol - 0.6) < 1e-6);
  assert.ok(Math.abs(metrics.xMmol - 6.0) < 1e-6);

  // Starch before equivalence (VE - 0.5 mL) immediately turns deep indigo #1e1b4b
  const withStarchBefore = computeUnit1Simulation(
    'titration',
    { c1: 0.1, c2: 0.3, temp: 25, catalyst: 0 },
    12,
    'educational',
    'i2',
    {
      ...workflow,
      buretteVolumeAddedMl: +(snap.currentSampleTrueVeMl - 0.5).toFixed(2),
      starchAdded: true,
    },
  );
  assert.equal(withStarchBefore.flaskColor.cssHex, '#1e1b4b');

  // Within ±0.05 mL of VE, flask turns immediately colorless (#e0f2fe)
  const atEqTolerance = computeUnit1Simulation(
    'titration',
    { c1: 0.1, c2: 0.3, temp: 25, catalyst: 0 },
    12,
    'educational',
    'i2',
    {
      ...workflow,
      buretteVolumeAddedMl: +(snap.currentSampleTrueVeMl - 0.04).toFixed(2),
      starchAdded: true,
    },
  );
  assert.equal(atEqTolerance.flaskI2MmolL, 0);
  assert.equal(atEqTolerance.flaskColor.cssHex, '#e0f2fe');
  assert.match(atEqTolerance.flaskColor.arabicName, /التكافؤ/);

  // buildAll10RecordedPoints generates 10 points t = 3..30 step 3
  const pts10 = buildAll10RecordedPoints({ c1: 0.1, c2: 0.3, temp: 25, catalyst: 0 });
  assert.equal(pts10.length, 10);
  assert.equal(pts10[0].sampleIndex, 0);
  assert.equal(pts10[0].timeMin, 3);
  assert.equal(pts10[9].sampleIndex, 9);
  assert.equal(pts10[9].timeMin, 30);
  assert.ok(Math.abs(pts10[9].xMmol - 10 * pts10[9].nI2SampleMmol) < 1e-6);
  assert.ok(pts10[9].xMmol > pts10[3].xMmol);
});

test('Unit 1 Method 2 (Conductimetry) increases sigma(t) and G(t) proportionally to x(t)', () => {
  const s0 = computeUnit1Simulation(
    'conductimetry',
    { c1: 0.1, c2: 0.3, temp: 25, catalyst: 0 },
    0,
    'educational',
    'sigma',
    INITIAL_TITRATION_WORKFLOW,
  );
  const sMid = computeUnit1Simulation(
    'conductimetry',
    { c1: 0.1, c2: 0.3, temp: 25, catalyst: 0 },
    10,
    'educational',
    'sigma',
    INITIAL_TITRATION_WORKFLOW,
  );
  assert.ok(s0.currentY < 0.01);
  assert.ok(sMid.currentY > 1.0);
  assert.ok(sMid.tHalfMin > 4 && sMid.tHalfMin < 12);
});

test('Unit 1 Method 3 (Gas Pressure Mg + HCl) obeys Ideal Gas Law P(t) = P0 + xRT/V_gas', () => {
  const p0 = computeUnit1Simulation(
    'pressure',
    { c1: 0.1, c2: 0.3, temp: 25, catalyst: 0 },
    0,
    'educational',
    'P',
    INITIAL_TITRATION_WORKFLOW,
  );
  const pEnd = computeUnit1Simulation(
    'pressure',
    { c1: 0.1, c2: 0.3, temp: 25, catalyst: 0 },
    30,
    'educational',
    'P',
    INITIAL_TITRATION_WORKFLOW,
  );
  assert.ok(Math.abs(p0.currentY - 1013) < 0.5);
  // 100 mg Mg = 4.114 mmol H2 in 250 mL at 298.15 K => dP ≈ 408 hPa => P_max ≈ 1421 hPa
  assert.ok(
    pEnd.currentY > 1350 && pEnd.currentY < 1460,
    `Expected P_end around 1420 hPa, got ${pEnd.currentY}`,
  );
});

test('Unit 1 Method 4 (Gas Volume by water displacement) obeys V_gaz(t) = x(t) * V_M', () => {
  const g0 = computeUnit1Simulation(
    'gas_volume',
    { c1: 0.1, c2: 0.3, vm: 24.0, temp: 25, catalyst: 0 },
    0,
    'educational',
    'Vgaz',
    INITIAL_TITRATION_WORKFLOW,
  );
  const gEnd = computeUnit1Simulation(
    'gas_volume',
    { c1: 0.1, c2: 0.3, vm: 24.0, temp: 25, catalyst: 0 },
    30,
    'educational',
    'Vgaz',
    INITIAL_TITRATION_WORKFLOW,
  );
  const gEnd224 = computeUnit1Simulation(
    'gas_volume',
    { c1: 0.1, c2: 0.3, vm: 22.4, temp: 25, catalyst: 0 },
    30,
    'educational',
    'Vgaz',
    INITIAL_TITRATION_WORKFLOW,
  );

  assert.ok(g0.currentY < 0.01);
  // 100 mg Mg = 4.114 mmol H2 => V_gaz ≈ 4.114 * 24.0 = 98.7 mL
  assert.ok(
    gEnd.currentY > 92 && gEnd.currentY < 103,
    `Expected V_gaz around 98.7 mL, got ${gEnd.currentY}`,
  );
  assert.ok(gEnd224.currentY < gEnd.currentY);
  assert.equal(gEnd.visualState.unit1Method, 3);
});

test('Sample labels omit # prefix and pipette distribution fills Cup 10 monotonically without repeating', () => {
  const pts10 = buildAll10RecordedPoints({ c1: 0.1, c2: 0.3, temp: 25, catalyst: 0 });
  const snap = computeUnit1Simulation(
    'titration',
    { c1: 0.1, c2: 0.3, temp: 25, catalyst: 0 },
    30,
    'educational',
    'x',
    {
      ...INITIAL_TITRATION_WORKFLOW,
      buretteFilledAndZeroed: true,
      reactantsMixed: true,
      recordedPoints: pts10,
    },
  );
  assert.equal(snap.recordedCurvePoints[0].label, '1');
  assert.equal(snap.recordedCurvePoints[9].label, '10');
  assert.ok(snap.recordedCurvePoints.every((pt) => !(pt.label ?? '').includes('#')));

  let maxCup10 = 0;
  for (let sec = 0; sec <= 25; sec += 0.2) {
    const pState = computePipetteDistributionState(sec);
    const cup10 = pState.cupFillLevels[9];
    assert.ok(
      cup10 >= maxCup10 - 1e-9,
      `Cup 10 fill level regressed at t=${sec.toFixed(1)}s: ${cup10} < ${maxCup10}`,
    );
    maxCup10 = cup10;
  }
  assert.equal(computePipetteDistributionState(25).isDone, true);
  assert.equal(computePipetteDistributionState(25).distributedCount, 10);
});

test('Realistic lab incidents: bypassed quench drifts VE upward and loose stopper leaks H2 gas', () => {
  const quenched = computeUnit1Simulation(
    'titration',
    { c1: 0.1, c2: 0.3, temp: 25, catalyst: 0 },
    3,
    'educational',
    'x',
    {
      ...INITIAL_TITRATION_WORKFLOW,
      buretteFilledAndZeroed: true,
      reactantsMixed: true,
      activeSampleIndex: 0,
      sampleInIceBath: true,
      sampleInFlask: true,
      sampleTimeMin: 3,
      quenchBypassed: false,
      unquenchedElapsedMin: 0,
    },
  );
  const unquenched = computeUnit1Simulation(
    'titration',
    { c1: 0.1, c2: 0.3, temp: 25, catalyst: 0 },
    3,
    'educational',
    'x',
    {
      ...INITIAL_TITRATION_WORKFLOW,
      buretteFilledAndZeroed: true,
      reactantsMixed: true,
      activeSampleIndex: 0,
      sampleInIceBath: true,
      sampleInFlask: true,
      sampleTimeMin: 3,
      quenchBypassed: true,
      unquenchedElapsedMin: 4.5,
    },
  );
  assert.ok(unquenched.currentSampleTrueVeMl > quenched.currentSampleTrueVeMl + 0.5);
  assert.equal(unquenched.visualState.quenchBypassed, 1);

  const sealedPress = computeUnit1Simulation(
    'pressure',
    { c1: 0.1, c2: 0.3, temp: 25, catalyst: 0 },
    15,
    'educational',
    'P',
    { ...INITIAL_TITRATION_WORKFLOW, pressureSealedAndStarted: true, gasStopperLoose: false },
  );
  const leakingPress = computeUnit1Simulation(
    'pressure',
    { c1: 0.1, c2: 0.3, temp: 25, catalyst: 0 },
    15,
    'educational',
    'P',
    { ...INITIAL_TITRATION_WORKFLOW, pressureSealedAndStarted: true, gasStopperLoose: true },
  );
  assert.ok(sealedPress.currentY > 1100);
  assert.equal(leakingPress.currentY, 1013);
  assert.equal(leakingPress.visualState.gasStopperLoose, 1);

  const leakingVol = computeUnit1Simulation(
    'gas_volume',
    { c1: 0.1, c2: 0.3, vm: 24, temp: 25, catalyst: 0 },
    15,
    'educational',
    'Vgaz',
    { ...INITIAL_TITRATION_WORKFLOW, gasSealedAndStarted: true, gasStopperLoose: true },
  );
  assert.equal(leakingVol.currentY, 0);
  assert.equal(leakingVol.visualState.gasStopperLoose, 1);
});


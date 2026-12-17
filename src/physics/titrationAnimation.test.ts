import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BURETTE_ZERO_TOTAL_SEC,
  CUP_TO_FLASK_SEC,
  CUP_TO_ICE_SEC,
  ICE_BATH_CUP_POS,
  ICE_COOLING_SEC,
  MAIN_BEAKER_POS,
  PIPETTE_STAND_POS,
  computeBuretteZeroingState,
  computeCupToFlaskState,
  computeCupToIceState,
  computeIceCoolingState,
  computePipetteDistributionState,
  easeInOutCubic,
} from './titrationAnimation';

test('easeInOutCubic satisfies boundary and symmetry invariants', () => {
  assert.equal(easeInOutCubic(0), 0);
  assert.equal(easeInOutCubic(0.5), 0.5);
  assert.equal(easeInOutCubic(1), 1);
  assert.ok(easeInOutCubic(0.25) < 0.25);
  assert.ok(easeInOutCubic(0.75) > 0.75);
});

test('Pipette distribution smoothly draws from main beaker and fills cups #1..#3 slowly, then #4..#10', () => {
  const start = computePipetteDistributionState(0);
  assert.equal(start.isDone, false);
  assert.equal(start.distributedCount, 0);
  assert.deepEqual(start.pipettePos, PIPETTE_STAND_POS);

  // During draw for cup #1 (~2.2s): pipette is over main beaker and liquid rises
  const duringDraw = computePipetteDistributionState(2.2);
  assert.equal(duringDraw.phase, 'draw');
  assert.ok(Math.abs(duringDraw.pipettePos[0] - MAIN_BEAKER_POS[0]) < 0.05);
  assert.ok(duringDraw.pipetteFillNorm > 0);
  assert.equal(duringDraw.distributedCount, 0);

  // After cup #1 completes (~5.4s): cup #1 is full, distributedCount >= 1
  const afterCup1 = computePipetteDistributionState(5.5);
  assert.ok(afterCup1.distributedCount >= 1);
  assert.equal(afterCup1.cupFillLevels[0], 1);
  assert.equal(afterCup1.cupFillLevels[1], 0);

  // After cup #3 (~17s): first 3 cups are filled
  const afterCup3 = computePipetteDistributionState(17.2);
  assert.ok(afterCup3.distributedCount >= 3);
  assert.equal(afterCup3.cupFillLevels[0], 1);
  assert.equal(afterCup3.cupFillLevels[1], 1);
  assert.equal(afterCup3.cupFillLevels[2], 1);

  // Completion (~24s): all 10 cups filled and pipette back on stand
  const done = computePipetteDistributionState(30);
  assert.equal(done.isDone, true);
  assert.equal(done.distributedCount, 10);
  assert.deepEqual(done.pipettePos, PIPETTE_STAND_POS);
  for (let i = 0; i < 10; i++) {
    assert.equal(done.cupFillLevels[i], 1);
  }
});

test('Ice bath cooling takes 2.5s and drops temperature smoothly from 25°C to 0°C', () => {
  const t0 = computeIceCoolingState(0);
  assert.equal(t0.tempC, 25);
  assert.equal(t0.remainingSec, ICE_COOLING_SEC);
  assert.equal(t0.isDone, false);

  const tMid = computeIceCoolingState(ICE_COOLING_SEC / 2);
  assert.ok(Math.abs(tMid.tempC - 12.5) < 0.01);
  assert.ok(tMid.remainingSec > 1.2 && tMid.remainingSec < 1.3);
  assert.equal(tMid.isDone, false);

  const tEnd = computeIceCoolingState(ICE_COOLING_SEC);
  assert.equal(tEnd.tempC, 0);
  assert.equal(tEnd.remainingSec, 0);
  assert.equal(tEnd.isDone, true);
});

test('Cup-to-ice, cup-to-flask, and burette zeroing transitions ease smoothly over 1.5s-3.8s', () => {
  const cupStart = computeCupToIceState(0, 0);
  const cupMid = computeCupToIceState(CUP_TO_ICE_SEC / 2, 0);
  const cupEnd = computeCupToIceState(CUP_TO_ICE_SEC, 0);
  assert.ok(cupMid.cupPos[1] > cupEnd.cupPos[1]); // lifted in an arc
  assert.deepEqual(cupEnd.cupPos, ICE_BATH_CUP_POS);
  assert.equal(cupStart.isDone, false);
  assert.equal(cupEnd.isDone, true);

  const pourMid = computeCupToFlaskState(CUP_TO_FLASK_SEC * 0.7);
  assert.equal(pourMid.isPouringStream, true);
  assert.ok(pourMid.cupTiltZ > 0.3);
  const pourEnd = computeCupToFlaskState(CUP_TO_FLASK_SEC);
  assert.equal(pourEnd.isDone, true);
  assert.equal(pourEnd.flaskFillProgress, 1);

  const zeroMid = computeBuretteZeroingState(BURETTE_ZERO_TOTAL_SEC * 0.5);
  assert.equal(zeroMid.isDraining, true);
  assert.ok(zeroMid.stopcockAngle > 0.5);
  const zeroEnd = computeBuretteZeroingState(BURETTE_ZERO_TOTAL_SEC);
  assert.equal(zeroEnd.isDone, true);
  assert.deepEqual(zeroEnd.buretteXZ, [0, 0]);
});

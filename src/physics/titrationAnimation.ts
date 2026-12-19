export const PIPETTE_STAND_POS: [number, number, number] = [2.05, 0.08, -0.95];
export const MAIN_BEAKER_POS: [number, number, number] = [-1.35, 0.0, -0.95];
export const ICE_BATH_CUP_POS: [number, number, number] = [2.85, 0.14, 0.35];
export const FLASK_POUR_POS: [number, number, number] = [0.38, 1.48, 0.25];
export const WASTE_BEAKER_XZ: [number, number] = [-1.18, -0.58];

export const PIPETTE_MOVE_SEC = 1.5;
export const PIPETTE_DRAW_SEC = 1.2;
export const PIPETTE_DISPENSE_SEC = 1.2;
export const PIPETTE_FAST_CUP_SEC = 0.58;
export const PIPETTE_RETURN_STAND_SEC = 1.5;

export const BURETTE_ZERO_GLIDE_SEC = 1.5;
export const BURETTE_ZERO_DRAIN_SEC = 0.8;
export const BURETTE_ZERO_TOTAL_SEC =
  BURETTE_ZERO_GLIDE_SEC * 2 + BURETTE_ZERO_DRAIN_SEC;

export const CUP_TO_ICE_SEC = 2.2;
export const ICE_COOLING_SEC = 2.5;
export const CUP_TO_FLASK_SEC = 2.6;
export const STARCH_ADD_SEC = 3.4;
export const DISCARD_TO_SINK_SEC = 2.2;
export const SINGLE_DROP_SEC = 1.6;

export function getSampleCupBenchXZ(index: number): [number, number] {
  const clamped = Math.max(0, Math.min(9, Math.floor(index)));
  const row = Math.floor(clamped / 5);
  const col = clamped % 5;
  return [-4.55 + col * 0.68, row === 0 ? -0.55 : 0.55];
}

export function easeInOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function lerpNum(a: number, b: number, t: number): number {
  if (t <= 0) return a;
  if (t >= 1) return b;
  return a + (b - a) * t;
}

export function lerpArcPos(
  from: [number, number, number],
  to: [number, number, number],
  t: number,
  arcHeight = 0.55,
): [number, number, number] {
  const e = easeInOutCubic(t);
  const arcOffset = e <= 0 || e >= 1 ? 0 : Math.sin(Math.PI * e) * arcHeight;
  return [
    lerpNum(from[0], to[0], e),
    lerpNum(from[1], to[1], e) + arcOffset,
    lerpNum(from[2], to[2], e),
  ];
}

export type PipetteAnimPhase =
  | 'to_beaker'
  | 'draw'
  | 'to_cup'
  | 'dispense'
  | 'return_beaker'
  | 'fast_sweep'
  | 'return_stand'
  | 'done';

export interface PipetteDistributionState {
  isDone: boolean;
  phase: PipetteAnimPhase;
  activeTargetCupIndex: number;
  distributedCount: number;
  pipettePos: [number, number, number];
  pipetteFillNorm: number;
  bulbSqueeze: number;
  isDropping: boolean;
  dropPhase: number;
  mainBeakerLevelNorm: number;
  cupFillLevels: number[];
}

const BEAKER_HOVER_POS: [number, number, number] = [
  MAIN_BEAKER_POS[0],
  1.18,
  MAIN_BEAKER_POS[2],
];
const BEAKER_DIP_POS: [number, number, number] = [
  MAIN_BEAKER_POS[0],
  0.34,
  MAIN_BEAKER_POS[2],
];

function getCupHoverPos(idx: number): [number, number, number] {
  const [cx, cz] = getSampleCupBenchXZ(idx);
  return [cx, 1.12, cz];
}

function getCupDispensePos(idx: number): [number, number, number] {
  const [cx, cz] = getSampleCupBenchXZ(idx);
  return [cx, 0.56, cz];
}

/**
 * Pure deterministic choreographer for distributing 100 mL from the Main Beaker
 * into the 10 sample cups (#1..#10) via the 10 mL volumetric glass pipette:
 * - Cups #1, #2, #3: Full slow pedagogical draw (main beaker) -> move -> dispense (cup) cycle
 *   with smooth 1.5s ease-in-out transfers.
 * - Cups #4..#10: Smooth sequential sweep filling each remaining cup while updating the
 *   `X / 10` counter cleanly.
 * - Finally returns the pipette smoothly to its stand.
 */
export function computePipetteDistributionState(
  elapsedSec: number,
): PipetteDistributionState {
  const t = Math.max(0, elapsedSec);
  const cupFillLevels = new Array<number>(10).fill(0);

  // Build timeline segments
  // 0. Initial move from stand to main beaker hover
  let cursor = 0;

  if (t < cursor + PIPETTE_MOVE_SEC) {
    const p = (t - cursor) / PIPETTE_MOVE_SEC;
    return {
      isDone: false,
      phase: 'to_beaker',
      activeTargetCupIndex: 0,
      distributedCount: 0,
      pipettePos: lerpArcPos(PIPETTE_STAND_POS, BEAKER_HOVER_POS, p, 0.35),
      pipetteFillNorm: 0,
      bulbSqueeze: 0,
      isDropping: false,
      dropPhase: 0,
      mainBeakerLevelNorm: 1.0,
      cupFillLevels,
    };
  }
  cursor += PIPETTE_MOVE_SEC;

  // Detailed slow cycles for cups #1, #2, #3 (indices 0, 1, 2)
  for (let idx = 0; idx < 3; idx++) {
    const cupHover = getCupHoverPos(idx);
    const cupDispense = getCupDispensePos(idx);
    const beakerBefore = 1.0 - idx * 0.09;
    const beakerAfter = 1.0 - (idx + 1) * 0.09;

    // 1) Dip & draw 10 mL from main beaker
    if (t < cursor + PIPETTE_DRAW_SEC) {
      const p = (t - cursor) / PIPETTE_DRAW_SEC;
      // Dip down smoothly in first 30%, draw in middle 45%, lift in final 25%
      let pos: [number, number, number];
      let fill = 0;
      let squeeze = 0;
      if (p < 0.25) {
        pos = lerpArcPos(BEAKER_HOVER_POS, BEAKER_DIP_POS, p / 0.25, 0);
      } else if (p < 0.78) {
        pos = BEAKER_DIP_POS;
        const drawP = easeInOutCubic((p - 0.25) / 0.53);
        fill = drawP;
        squeeze = Math.sin(Math.PI * drawP) * 0.24;
      } else {
        pos = lerpArcPos(BEAKER_DIP_POS, BEAKER_HOVER_POS, (p - 0.78) / 0.22, 0);
        fill = 1;
      }
      return {
        isDone: false,
        phase: 'draw',
        activeTargetCupIndex: idx,
        distributedCount: idx,
        pipettePos: pos,
        pipetteFillNorm: fill,
        bulbSqueeze: squeeze,
        isDropping: false,
        dropPhase: 0,
        mainBeakerLevelNorm: lerpNum(beakerBefore, beakerAfter, fill),
        cupFillLevels,
      };
    }
    cursor += PIPETTE_DRAW_SEC;

    // 2) Move smoothly over target cup #idx
    if (t < cursor + PIPETTE_MOVE_SEC) {
      const p = (t - cursor) / PIPETTE_MOVE_SEC;
      return {
        isDone: false,
        phase: 'to_cup',
        activeTargetCupIndex: idx,
        distributedCount: idx,
        pipettePos: lerpArcPos(BEAKER_HOVER_POS, cupHover, p, 0.32),
        pipetteFillNorm: 1,
        bulbSqueeze: 0,
        isDropping: false,
        dropPhase: 0,
        mainBeakerLevelNorm: beakerAfter,
        cupFillLevels,
      };
    }
    cursor += PIPETTE_MOVE_SEC;

    // 3) Dispense 10 mL into target cup #idx
    if (t < cursor + PIPETTE_DISPENSE_SEC) {
      const p = (t - cursor) / PIPETTE_DISPENSE_SEC;
      let pos: [number, number, number];
      let cupFill = 0;
      let pipFill = 1;
      let squeeze = 0;
      let dropping = false;
      let dropPhase = 0;
      if (p < 0.22) {
        pos = lerpArcPos(cupHover, cupDispense, p / 0.22, 0);
      } else if (p < 0.82) {
        pos = cupDispense;
        const dp = easeInOutCubic((p - 0.22) / 0.6);
        cupFill = dp;
        pipFill = 1 - dp;
        squeeze = Math.sin(Math.PI * dp) * 0.22;
        dropping = true;
        dropPhase = ((p - 0.22) / 0.6 * 2.4) % 1;
      } else {
        pos = lerpArcPos(cupDispense, cupHover, (p - 0.82) / 0.18, 0);
        cupFill = 1;
        pipFill = 0;
      }
      cupFillLevels[idx] = cupFill;
      const doneThisCup = p >= 0.82 ? idx + 1 : idx;
      return {
        isDone: false,
        phase: 'dispense',
        activeTargetCupIndex: idx,
        distributedCount: doneThisCup,
        pipettePos: pos,
        pipetteFillNorm: pipFill,
        bulbSqueeze: squeeze,
        isDropping: dropping,
        dropPhase,
        mainBeakerLevelNorm: beakerAfter,
        cupFillLevels,
      };
    }
    cupFillLevels[idx] = 1;
    cursor += PIPETTE_DISPENSE_SEC;

    // 4) Return to main beaker for next draw (for idx 0 and 1, or before fast sweep idx 2)
    if (t < cursor + PIPETTE_MOVE_SEC) {
      const p = (t - cursor) / PIPETTE_MOVE_SEC;
      return {
        isDone: false,
        phase: 'return_beaker',
        activeTargetCupIndex: idx + 1,
        distributedCount: idx + 1,
        pipettePos: lerpArcPos(cupHover, BEAKER_HOVER_POS, p, 0.3),
        pipetteFillNorm: 0,
        bulbSqueeze: 0,
        isDropping: false,
        dropPhase: 0,
        mainBeakerLevelNorm: beakerAfter,
        cupFillLevels,
      };
    }
    cursor += PIPETTE_MOVE_SEC;
  }

  // Smooth brisk completion for cups #4..#10 (indices 3..9)
  let prevPos: [number, number, number] = BEAKER_HOVER_POS;
  for (let idx = 3; idx < 10; idx++) {
    const cupDispense = getCupDispensePos(idx);
    const cupTarget: [number, number, number] = [cupDispense[0], 0.72, cupDispense[2]];
    const beakerBefore = 1.0 - idx * 0.09;
    const beakerAfter = Math.max(0.08, 1.0 - (idx + 1) * 0.09);

    if (t < cursor + PIPETTE_FAST_CUP_SEC) {
      const p = (t - cursor) / PIPETTE_FAST_CUP_SEC;
      const e = easeInOutCubic(p);
      const cupFill = p > 0.35 ? easeInOutCubic((p - 0.35) / 0.65) : 0;
      cupFillLevels[idx] = cupFill;
      return {
        isDone: false,
        phase: 'fast_sweep',
        activeTargetCupIndex: idx,
        distributedCount: p >= 0.9 ? idx + 1 : idx,
        pipettePos: lerpArcPos(prevPos, cupTarget, e, 0.22),
        pipetteFillNorm: p < 0.35 ? 0.85 : 0.85 * (1 - cupFill),
        bulbSqueeze: p > 0.35 ? 0.14 : 0,
        isDropping: p > 0.35 && p < 0.92,
        dropPhase: ((p - 0.35) * 2.5) % 1,
        mainBeakerLevelNorm: lerpNum(beakerBefore, beakerAfter, e),
        cupFillLevels,
      };
    }
    cupFillLevels[idx] = 1;
    prevPos = cupTarget;
    cursor += PIPETTE_FAST_CUP_SEC;
  }

  // Return smoothly from cup #10 back to the pipette stand
  if (t < cursor + PIPETTE_RETURN_STAND_SEC) {
    const p = (t - cursor) / PIPETTE_RETURN_STAND_SEC;
    return {
      isDone: false,
      phase: 'return_stand',
      activeTargetCupIndex: -1,
      distributedCount: 10,
      pipettePos: lerpArcPos(prevPos, PIPETTE_STAND_POS, p, 0.4),
      pipetteFillNorm: 0,
      bulbSqueeze: 0,
      isDropping: false,
      dropPhase: 0,
      mainBeakerLevelNorm: 0.08,
      cupFillLevels,
    };
  }

  return {
    isDone: true,
    phase: 'done',
    activeTargetCupIndex: -1,
    distributedCount: 10,
    pipettePos: PIPETTE_STAND_POS,
    pipetteFillNorm: 0,
    bulbSqueeze: 0,
    isDropping: false,
    dropPhase: 0,
    mainBeakerLevelNorm: 0.08,
    cupFillLevels,
  };
}

export interface BuretteZeroingState {
  buretteXZ: [number, number];
  stopcockAngle: number;
  buretteLevelNorm: number;
  isDraining: boolean;
  isDone: boolean;
}

export function computeBuretteZeroingState(
  elapsedSec: number,
): BuretteZeroingState {
  const t = Math.max(0, elapsedSec);
  if (t < BURETTE_ZERO_GLIDE_SEC) {
    const e = easeInOutCubic(t / BURETTE_ZERO_GLIDE_SEC);
    return {
      buretteXZ: [
        lerpNum(0, WASTE_BEAKER_XZ[0], e),
        lerpNum(0, WASTE_BEAKER_XZ[1], e),
      ],
      stopcockAngle: 0,
      buretteLevelNorm: lerpNum(0.35, 1.0, e),
      isDraining: false,
      isDone: false,
    };
  }
  if (t < BURETTE_ZERO_GLIDE_SEC + BURETTE_ZERO_DRAIN_SEC) {
    const p = (t - BURETTE_ZERO_GLIDE_SEC) / BURETTE_ZERO_DRAIN_SEC;
    const open = Math.sin(Math.PI * p);
    return {
      buretteXZ: [WASTE_BEAKER_XZ[0], WASTE_BEAKER_XZ[1]],
      stopcockAngle: (Math.PI / 2) * Math.min(1, open * 1.4),
      buretteLevelNorm: 1.0,
      isDraining: true,
      isDone: false,
    };
  }
  if (t < BURETTE_ZERO_TOTAL_SEC) {
    const e = easeInOutCubic(
      (t - BURETTE_ZERO_GLIDE_SEC - BURETTE_ZERO_DRAIN_SEC) /
        BURETTE_ZERO_GLIDE_SEC,
    );
    return {
      buretteXZ: [
        lerpNum(WASTE_BEAKER_XZ[0], 0, e),
        lerpNum(WASTE_BEAKER_XZ[1], 0, e),
      ],
      stopcockAngle: 0,
      buretteLevelNorm: 1.0,
      isDraining: false,
      isDone: false,
    };
  }
  return {
    buretteXZ: [0, 0],
    stopcockAngle: 0,
    buretteLevelNorm: 1.0,
    isDraining: false,
    isDone: true,
  };
}

export interface CupToIceState {
  cupPos: [number, number, number];
  isDone: boolean;
}

export function computeCupToIceState(
  elapsedSec: number,
  cupIndex: number,
): CupToIceState {
  const [cx, cz] = getSampleCupBenchXZ(cupIndex);
  const startPos: [number, number, number] = [cx, 0, cz];
  const p = Math.max(0, Math.min(1, elapsedSec / CUP_TO_ICE_SEC));
  return {
    cupPos: lerpArcPos(startPos, ICE_BATH_CUP_POS, p, 1.05),
    isDone: p >= 1,
  };
}

export interface IceCoolingState {
  tempC: number;
  remainingSec: number;
  progress: number;
  isDone: boolean;
}

export function computeIceCoolingState(elapsedSec: number): IceCoolingState {
  const clamped = Math.max(0, Math.min(ICE_COOLING_SEC, elapsedSec));
  const progress = clamped / ICE_COOLING_SEC;
  const eased = easeInOutCubic(progress);
  const tempC = 25 * (1 - eased);
  return {
    tempC,
    remainingSec: Math.max(0, ICE_COOLING_SEC - clamped),
    progress,
    isDone: clamped >= ICE_COOLING_SEC,
  };
}

export interface CupToFlaskState {
  cupPos: [number, number, number];
  cupTiltZ: number;
  cupLiquidLevel: number;
  flaskFillProgress: number;
  isPouringStream: boolean;
  isDone: boolean;
}

export function computeCupToFlaskState(elapsedSec: number): CupToFlaskState {
  const p = Math.max(0, Math.min(1, elapsedSec / CUP_TO_FLASK_SEC));
  if (p < 0.5) {
    const moveP = p / 0.5;
    return {
      cupPos: lerpArcPos(ICE_BATH_CUP_POS, FLASK_POUR_POS, moveP, 0.95),
      cupTiltZ: 0,
      cupLiquidLevel: 1,
      flaskFillProgress: 0,
      isPouringStream: false,
      isDone: false,
    };
  }
  if (p < 0.88) {
    const pourP = easeInOutCubic((p - 0.5) / 0.38);
    const tilt = Math.sin(Math.PI * Math.min(1, pourP * 1.1)) * 0.96;
    return {
      cupPos: FLASK_POUR_POS,
      cupTiltZ: Math.max(0.55 * pourP, tilt),
      cupLiquidLevel: 1 - pourP,
      flaskFillProgress: pourP,
      isPouringStream: pourP > 0.08 && pourP < 0.96,
      isDone: false,
    };
  }
  const settleP = easeInOutCubic((p - 0.88) / 0.12);
  return {
    cupPos: [
      lerpNum(FLASK_POUR_POS[0], FLASK_POUR_POS[0] + 0.35, settleP),
      lerpNum(FLASK_POUR_POS[1], FLASK_POUR_POS[1] + 0.15, settleP),
      FLASK_POUR_POS[2],
    ],
    cupTiltZ: lerpNum(0.85, 0, settleP),
    cupLiquidLevel: 0,
    flaskFillProgress: 1,
    isPouringStream: false,
    isDone: p >= 1,
  };
}

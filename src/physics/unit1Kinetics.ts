import { PRECISION_CONFIG, PrecisionTier } from '../data/curriculum';
import { DataPoint, deterministicNoise, integrateRK4, interpolateY, memoizeTrajectory } from './rk4';
import {
  EquationRow,
  LiveReadout,
  ProgressTableColumn,
  ProgressTableData,
  SimulationSnapshot,
} from './simulationEngine';

export type Unit1Method = 'titration' | 'conductimetry' | 'pressure' | 'gas_volume';
export type Unit1CurveKey = 'x' | 'i2' | 'h2o2' | 'sigma' | 'G' | 'P' | 'Vgaz';
export type ProgressTableDisplayMode = 'symbols' | 'withX' | 'values';

export interface BeerLambertColorResult {
  hex: number;
  cssHex: string;
  arabicName: string;
  transmittance: number;
  absorbance: number;
  starchRecommended: boolean;
}

export const UNIT1_SAMPLE_COUNT = 10;
export const UNIT1_TITRANT_CONC_MOL_L = 0.1; // Ct = 0.10 mol/L S2O3^2-
export const UNIT1_TOTAL_VOL_L = 0.1; // V_total = 100 mL => V0 = V_total / 10 = 10 mL
export const UNIT1_TITRATION_K_BASE = 0.0034; // Calibrated for ~25-30s observable color & kinetic curve at 1x

export function computeTitrationMetricsFromVe(
  veMl: number,
  cThio = UNIT1_TITRANT_CONC_MOL_L,
  vTotL = UNIT1_TOTAL_VOL_L,
) {
  const nI2SampleMmol = 0.5 * cThio * veMl;
  const xMmol = UNIT1_SAMPLE_COUNT * nI2SampleMmol; // 10 * n(I2)_sample = 5 * Ct * VE
  const i2ConcMmolL = xMmol / vTotL;
  return { nI2SampleMmol, xMmol, i2ConcMmolL };
}

export interface RecordedTitrationPoint {
  sampleIndex: number; // 0..9 (#1..#10)
  timeMin: number;
  veRecordedMl: number;
  veTrueMl: number;
  nI2SampleMmol: number;
  i2ConcMmolL: number;
  xMmol: number;
}

export interface TitrationWorkflowState {
  buretteFilledAndZeroed: boolean;
  buretteZeroingAnim: boolean;
  buretteZeroStartEpochMs?: number;
  reactantsMixed: boolean;
  preMixReacting?: boolean;
  preMixStartEpochMs?: number;
  pouringIntoCupsAnim?: boolean;
  pipetteDistributing?: boolean;
  pipetteDistributedCount?: number;
  pipetteStartEpochMs?: number;
  activeSampleIndex: number | null; // 0..9
  sampleToIceAnim?: boolean;
  sampleToIceStartEpochMs?: number;
  sampleInIceBath: boolean;
  isCoolingInIceBath?: boolean;
  iceCoolingStartEpochMs?: number;
  iceBathTempC?: number;
  transferToFlaskAnim?: boolean;
  transferToFlaskStartEpochMs?: number;
  sampleInFlask: boolean;
  sampleTimeMin: number;
  buretteVolumeAddedMl: number; // 0..50
  continuousDrip: boolean;
  singleDropPulse?: boolean;
  starchAdded: boolean;
  starchAddingAnim?: boolean;
  starchAnimStartEpochMs?: number;
  discardToSinkAnim?: boolean;
  discardToSinkStartEpochMs?: number;
  discardColorHex?: number;
  recordedPoints: RecordedTitrationPoint[];
  /** Reactant pre-mixing workflow flags across all 4 Unit 1 methods */
  titrationR1Added?: boolean;
  titrationR2Added?: boolean;
  conductSolventAdded?: boolean;
  /** Conductimetry strict protocol flags */
  conductProbeRinsed?: boolean;
  conductProbeImmersed?: boolean;
  conductReactionStarted?: boolean;
  /** Pressure strict protocol flags */
  pressureAcidAdded?: boolean;
  pressureMgAdded?: boolean;
  pressureReactantsAdded?: boolean;
  pressureSealedAndStarted?: boolean;
  /** Safe learning incidents: bypassing ice-bath quench or loose gas stopper */
  quenchBypassed?: boolean;
  unquenchedElapsedMin?: number;
  gasStopperLoose?: boolean;
  /** Gas volume strict protocol flags */
  gasCylFilledZeroed?: boolean;
  gasAcidAdded?: boolean;
  gasMgAdded?: boolean;
  gasSealedAndStarted?: boolean;
}

export const INITIAL_TITRATION_WORKFLOW: TitrationWorkflowState = {
  buretteFilledAndZeroed: false,
  buretteZeroingAnim: false,
  buretteZeroStartEpochMs: 0,
  titrationR1Added: false,
  titrationR2Added: false,
  reactantsMixed: false,
  preMixReacting: false,
  preMixStartEpochMs: 0,
  pouringIntoCupsAnim: false,
  pipetteDistributing: false,
  pipetteStartEpochMs: 0,
  activeSampleIndex: null,
  sampleToIceAnim: false,
  sampleToIceStartEpochMs: 0,
  sampleInIceBath: false,
  isCoolingInIceBath: false,
  iceCoolingStartEpochMs: 0,
  transferToFlaskAnim: false,
  transferToFlaskStartEpochMs: 0,
  sampleInFlask: false,
  sampleTimeMin: 0,
  buretteVolumeAddedMl: 0,
  continuousDrip: false,
  singleDropPulse: false,
  starchAdded: false,
  starchAddingAnim: false,
  starchAnimStartEpochMs: 0,
  discardToSinkAnim: false,
  discardToSinkStartEpochMs: 0,
  discardColorHex: 0xe0f2fe,
  recordedPoints: [],
  conductSolventAdded: false,
  conductProbeRinsed: false,
  conductProbeImmersed: false,
  conductReactionStarted: false,
  pressureAcidAdded: false,
  pressureMgAdded: false,
  pressureReactantsAdded: false,
  pressureSealedAndStarted: false,
  quenchBypassed: false,
  unquenchedElapsedMin: 0,
  gasStopperLoose: false,
  gasCylFilledZeroed: false,
  gasAcidAdded: false,
  gasMgAdded: false,
  gasSealedAndStarted: false,
};

function lerpHexColor(c1: number, c2: number, t: number): number {
  const f = Math.max(0, Math.min(1, t));
  const r1 = (c1 >> 16) & 255;
  const g1 = (c1 >> 8) & 255;
  const b1 = c1 & 255;
  const r2 = (c2 >> 16) & 255;
  const g2 = (c2 >> 8) & 255;
  const b2 = c2 & 255;
  const r = Math.round(r1 + (r2 - r1) * f);
  const g = Math.round(g1 + (g2 - g1) * f);
  const b = Math.round(b1 + (b2 - b1) * f);
  return (r << 16) | (g << 8) | b;
}

const CLEAR_AQUEOUS_HEX = 0xe0f2fe;
const I2_STRAW_HEX = 0xfef08a;
const I2_HONEY_HEX = 0xf59e0b;
const I2_AMBER_HEX = 0xd97706;
const I2_DARK_BROWN_HEX = 0x78350f;
const STARCH_INDIGO_HEX = 0x1e1b4b;

/**
 * Physical Beer-Lambert law color model for aqueous I2 / I3- solutions
 * and the I2-starch deep natural indigo complex.
 *
 * Calibrated for [I2] in mmol/L (typical Algerian 3AS range: 0 .. 45 mmol/L):
 *  - Clear aqueous: #e0f2fe
 *  - I2 gradient: #fef08a (straw) -> #f59e0b (honey) -> #d97706 (amber) -> #78350f (reddish-brown)
 *  - Starch complex: #1e1b4b (deep indigo) -> #e0f2fe (clear at equivalence)
 */
export function computeBeerLambertColor(
  i2ConcMmolL: number,
  starchAdded: boolean,
): BeerLambertColorResult {
  const c = Math.max(0, i2ConcMmolL);
  const pathCm = 3.0;

  if (starchAdded) {
    if (c <= 0.08) {
      return {
        hex: CLEAR_AQUEOUS_HEX,
        cssHex: '#e0f2fe',
        arabicName: 'شفاف مائي - نقطة التكافؤ',
        transmittance: 0.99,
        absorbance: 0.004,
        starchRecommended: false,
      };
    }
    const A = Math.min(3.5, 0.85 * c);
    return {
      hex: STARCH_INDIGO_HEX,
      cssHex: '#1e1b4b',
      arabicName: 'أزرق نيلي - وجود النشاء و I₂',
      transmittance: Math.pow(10, -A),
      absorbance: A,
      starchRecommended: false,
    };
  }

  // Smooth natural Beer-Lambert color curve across aqueous I2 concentration stops
  let hex: number;
  if (c <= 0.12) {
    hex = lerpHexColor(CLEAR_AQUEOUS_HEX, I2_STRAW_HEX, c / 0.12);
  } else if (c <= 2.5) {
    hex = lerpHexColor(I2_STRAW_HEX, I2_HONEY_HEX, (c - 0.12) / (2.5 - 0.12));
  } else if (c <= 8.0) {
    hex = lerpHexColor(I2_HONEY_HEX, I2_AMBER_HEX, (c - 2.5) / (8.0 - 2.5));
  } else {
    const t = Math.min(1, (c - 8.0) / 18.0);
    hex = lerpHexColor(I2_AMBER_HEX, I2_DARK_BROWN_HEX, t);
  }

  const absorbance = 0.048 * pathCm * c;
  const transmittance = Math.pow(10, -absorbance);

  let arabicName: string;
  let starchRecommended = false;
  if (c <= 0.12) {
    arabicName = 'شفاف مائي - خالٍ من I₂';
  } else if (c <= 2.5) {
    arabicName = 'أصفر قشي - تركيز ضعيف من I₂';
    starchRecommended = true;
  } else if (c <= 8.0) {
    arabicName = 'أصفر عسلي - تركيز متوسط من I₂';
  } else if (c <= 16.0) {
    arabicName = 'كهرماني - تركيز متوسط من I₂';
  } else {
    arabicName = 'بني محمر - تركيز مرتفع من I₂';
  }

  return {
    hex,
    cssHex: `#${hex.toString(16).padStart(6, '0')}`,
    arabicName,
    transmittance,
    absorbance,
    starchRecommended,
  };
}

export interface Unit1ExtendedSnapshot extends SimulationSnapshot {
  method: Unit1Method;
  availableCurves: { key: Unit1CurveKey; label: string; unit: string }[];
  activeCurveKey: Unit1CurveKey;
  tableModes: Record<ProgressTableDisplayMode, ProgressTableData>;
  /** 10 sample cups I2 concentrations (mmol/L) for the colorimetric bench */
  sampleCupI2MmolL: number[];
  /** Current flask I2 concentration during titration (mmol/L) */
  flaskI2MmolL: number;
  flaskColor: BeerLambertColorResult;
  /** True equivalence volume VE (mL) for the currently sampled time */
  currentSampleTrueVeMl: number;
  /** Reaction volumetric rate v_vol (mmol / L / min) */
  vVolNow: number;
  /** Half-life t_1/2 (min) */
  tHalfMin: number;
  /** Experimental user-recorded points mapped to the active curve */
  recordedCurvePoints: (DataPoint & { sampleIndex?: number; label?: string })[];
}

const R_GAS = 8.314; // J/(mol*K)

function findHalfLife(series: DataPoint[], xMaxVal: number): number {
  const half = xMaxVal * 0.5;
  for (let i = 1; i < series.length; i++) {
    if (series[i].y >= half) {
      const p0 = series[i - 1];
      const p1 = series[i];
      const frac = (half - p0.y) / Math.max(p1.y - p0.y, 1e-9);
      return p0.x + frac * (p1.x - p0.x);
    }
  }
  return series[series.length - 1]?.x ?? 0;
}

/**
 * Generates all 10 instantaneous experimental titration points (samples #1..#10 at t = 3, 6, ..., 30 min)
 * using V0 = V_total / 10 and x(t) = 10 * n(I2)_sample = 5 * Ct * VE.
 */
export function buildAll10RecordedPoints(
  params: Record<string, number>,
): RecordedTitrationPoint[] {
  const maxTime = 30;
  const cH2O2 = params.c1 ?? 0.1;
  const cKI = params.c2 ?? 0.3;
  const temp = params.temp ?? 25;
  const catalyst = params.catalyst ?? 0;

  const v1L = 0.05; // 50 mL H2O2
  const v2L = 0.05; // 50 mL KI
  const vTotL = v1L + v2L; // 0.100 L (100 mL) => V0 = 10 mL per cup
  const cThio = UNIT1_TITRANT_CONC_MOL_L;

  const n10 = cH2O2 * v1L * 1000;
  const n20 = cKI * v2L * 1000;
  const xMax = Math.min(n10, n20 / 2);
  const kEff =
    UNIT1_TITRATION_K_BASE *
    Math.pow(1.062, temp - 25) *
    (catalyst >= 0.5 ? 2.1 : 1.0);

  const traj = integrateRK4(0, maxTime, [0], 0.15, (_t, y) => {
    const x = Math.max(0, Math.min(xMax, y[0]));
    return [kEff * Math.max(0, n10 - x) * Math.max(0, n20 - 2 * x)];
  });
  const xSeries: DataPoint[] = traj.map((p) => ({ x: p.t, y: p.y[0] }));

  const points: RecordedTitrationPoint[] = [];
  for (let idx = 0; idx < UNIT1_SAMPLE_COUNT; idx++) {
    const timeMin = (idx + 1) * 3;
    const xMmol = interpolateY(xSeries, timeMin);
    const i2ConcMmolL = xMmol / vTotL;
    const nI2SampleMmol = xMmol / UNIT1_SAMPLE_COUNT;
    const veTrueMl = xMmol / (5 * cThio); // x = 5 * Ct * VE
    const veRecordedMl = +veTrueMl.toFixed(2);
    points.push({
      sampleIndex: idx,
      timeMin,
      veRecordedMl,
      veTrueMl,
      nI2SampleMmol,
      i2ConcMmolL,
      xMmol,
    });
  }
  return points;
}

/**
 * Computes the complete physical/chemical state for any of the 3 monitoring methods
 * of 3AS Unit 1 (Colorimetric Titration, Conductimetry, Manometric Gas Pressure).
 */
export function computeUnit1Simulation(
  method: Unit1Method,
  params: Record<string, number>,
  simTime: number,
  precisionTier: PrecisionTier,
  activeCurveKey: Unit1CurveKey,
  titrationState: TitrationWorkflowState,
): Unit1ExtendedSnapshot {
  const maxTime = 30; // min
  const tClamped = Math.max(0, Math.min(maxTime, simTime));
  const noiseAmp = PRECISION_CONFIG[precisionTier].noiseAmplitude;
  const noisy = (val: number, seedOffset: number, scale = 1) =>
    val + deterministicNoise(tClamped * 11.3 + seedOffset, noiseAmp * scale);

  // ===========================================================================
  // METHOD 1: COLORIMETRIC TITRATION (H2O2 + 2I- + 2H3O+ -> I2 + 4H2O)
  //           Titrated by S2O3^2-: I2 + 2S2O3^2- -> 2I- + S4O6^2-
  // ===========================================================================
  if (method === 'titration') {
    const cH2O2 = params.c1 ?? 0.1; // mol/L (V1 = 100 mL)
    const cKI = params.c2 ?? 0.3; // mol/L (V2 = 100 mL)
    const temp = params.temp ?? 25;
    const catalyst = params.catalyst ?? 0;

    const v1L = 0.05; // 50 mL
    const v2L = 0.05; // 50 mL
    const vTotL = v1L + v2L; // 0.100 L = 100 mL (divided into 10 equal samples V0 = 10 mL)
    const v0Ml = (vTotL * 1000) / UNIT1_SAMPLE_COUNT; // V0 = V_total / 10 = 10 mL
    const cThio = UNIT1_TITRANT_CONC_MOL_L; // Ct = 0.10 mol/L => x(t) = 10 * n(I2)_sample = 5 * Ct * VE

    const n10 = cH2O2 * v1L * 1000; // mmol H2O2 (default 5 mmol)
    const n20 = cKI * v2L * 1000; // mmol I- (default 15 mmol)
    const xMax = Math.min(n10, n20 / 2); // mmol

    // RK4 kinetics: dx/dt = k * (n10 - x) * (n20 - 2x)
    const kBase = UNIT1_TITRATION_K_BASE;
    const kEff =
      kBase * Math.pow(1.062, temp - 25) * (catalyst >= 0.5 ? 2.1 : 1.0);

    const { xSeries, i2Series, h2o2Series, tHalfMin } = memoizeTrajectory(
      `u1-tit|${cH2O2}|${cKI}|${temp}|${catalyst}`,
      () => {
        const traj = integrateRK4(0, maxTime, [0], 0.15, (_t, y) => {
          const x = Math.max(0, Math.min(xMax, y[0]));
          return [kEff * Math.max(0, n10 - x) * Math.max(0, n20 - 2 * x)];
        });
        const xs: DataPoint[] = traj.map((p) => ({ x: p.t, y: p.y[0] }));
        const i2s: DataPoint[] = traj.map((p) => ({
          x: p.t,
          y: p.y[0] / vTotL,
        }));
        const h2o2s: DataPoint[] = traj.map((p) => ({
          x: p.t,
          y: Math.max(0, n10 - p.y[0]) / vTotL,
        }));
        return {
          xSeries: xs,
          i2Series: i2s,
          h2o2Series: h2o2s,
          tHalfMin: findHalfLife(xs, xMax),
        };
      },
    );

    const xNow = interpolateY(xSeries, tClamped);
    const i2NowMmolL = xNow / vTotL;
    const h2o2NowMmolL = Math.max(0, n10 - xNow) / vTotL;
    const dxDtNow =
      kEff * Math.max(0, n10 - xNow) * Math.max(0, n20 - 2 * xNow);
    const vVolNow = dxDtNow / vTotL; // mmol / (L * min)

    // 10 equal pre-divided sample beakers (#1..#10, V0 = V_total / 10):
    // All remaining non-titrated beakers evolve together in real time with tClamped!
    const titratedSet = new Set(
      titrationState.recordedPoints.map((pt) => pt.sampleIndex),
    );
    const sampleCupI2MmolL: number[] = [];
    for (let idx = 0; idx < UNIT1_SAMPLE_COUNT; idx++) {
      if (!titrationState.reactantsMixed || titratedSet.has(idx)) {
        sampleCupI2MmolL.push(0);
      } else {
        sampleCupI2MmolL.push(i2NowMmolL);
      }
    }

    // Active quenched ice-bath sample & Erlenmeyer titration chemistry
    // Realistic incident: if ice quenching was bypassed/forgotten, the sample continues reacting!
    const hasSampleHeld =
      Boolean(titrationState.sampleToIceAnim) ||
      titrationState.sampleInIceBath ||
      titrationState.sampleInFlask;
    const effectiveSampleT = titrationState.quenchBypassed
      ? Math.min(maxTime, titrationState.sampleTimeMin + (titrationState.unquenchedElapsedMin ?? 0))
      : titrationState.sampleTimeMin;
    const sampledX = hasSampleHeld
      ? interpolateY(xSeries, effectiveSampleT)
      : 0;
    const quenchedI2MmolL = hasSampleHeld ? sampledX / vTotL : 0;
    const quenchedColor = computeBeerLambertColor(quenchedI2MmolL, false);

    // Equivalence volume VE = x / (5 * Ct) = (2 * n(I2)_sample) / Ct
    const currentSampleTrueVeMl = hasSampleHeld ? sampledX / (5 * cThio) : 0;
    const isOvershoot =
      titrationState.sampleInFlask &&
      currentSampleTrueVeMl > 0.05 &&
      titrationState.buretteVolumeAddedMl > currentSampleTrueVeMl + 0.15;

    const vb = titrationState.sampleInFlask
      ? titrationState.buretteVolumeAddedMl
      : 0;
    // Remaining mmol of I2 in the V0 = 10 mL sample
    const nI2SampleInitMmol = sampledX / UNIT1_SAMPLE_COUNT; // mmol
    const nThioAddedMmol = cThio * vb; // mmol
    const nI2RemainingMmol = Math.max(0, nI2SampleInitMmol - 0.5 * nThioAddedMmol);

    // Within ±0.05 mL of equivalence VE (when VE > 0.05 mL), solution turns completely colorless immediately
    const reachedEquivalence =
      titrationState.sampleInFlask &&
      (currentSampleTrueVeMl <= 0.05 || vb >= currentSampleTrueVeMl - 0.05);

    const rawFlaskI2MmolL = titrationState.sampleInFlask
      ? (nI2RemainingMmol / (v0Ml / 1000))
      : 0;
    const flaskI2MmolL = reachedEquivalence ? 0 : rawFlaskI2MmolL;

    const flaskColor = computeBeerLambertColor(
      flaskI2MmolL,
      titrationState.sampleInFlask && titrationState.starchAdded,
    );

    const effectiveCurve: Unit1CurveKey =
      activeCurveKey === 'i2' || activeCurveKey === 'h2o2' ? activeCurveKey : 'x';

    const selectedSeries =
      effectiveCurve === 'i2'
        ? i2Series
        : effectiveCurve === 'h2o2'
          ? h2o2Series
          : xSeries;

    const currentCurveY =
      effectiveCurve === 'i2'
        ? i2NowMmolL
        : effectiveCurve === 'h2o2'
          ? h2o2NowMmolL
          : xNow;

    const yMax =
      effectiveCurve === 'i2'
        ? Math.max((xMax / vTotL) * 1.18, 5)
        : effectiveCurve === 'h2o2'
          ? Math.max((n10 / vTotL) * 1.18, 5)
          : Math.max(xMax * 1.18, 1);

    const asymptoteY =
      effectiveCurve === 'i2'
        ? xMax / vTotL
        : effectiveCurve === 'h2o2'
          ? Math.max(0, n10 - xMax) / vTotL
          : xMax;

    const asymptoteLabel =
      effectiveCurve === 'i2'
        ? `[I₂]_max = ${(xMax / vTotL).toFixed(1)} mmol/L`
        : effectiveCurve === 'h2o2'
          ? `[H₂O₂]_f = ${(Math.max(0, n10 - xMax) / vTotL).toFixed(1)} mmol/L`
          : `x_max = ${xMax.toFixed(2)} mmol`;

    const recordedCurvePoints = titrationState.recordedPoints.map((pt) => ({
      x: pt.timeMin,
      y:
        effectiveCurve === 'i2'
          ? pt.i2ConcMmolL
          : effectiveCurve === 'h2o2'
            ? Math.max(0, n10 - pt.xMmol) / vTotL
            : pt.xMmol,
      sampleIndex: pt.sampleIndex,
      label: `${pt.sampleIndex + 1}`,
    }));

    const limitingNote =
      n10 < n20 / 2
        ? 'المتفاعل المحد هو الماء الأكسجيني H₂O₂ (شوارد H₃O⁺ بالزيادة).'
        : n10 > n20 / 2
          ? 'المتفاعل المحد هو شوارد اليود I⁻ (شوارد H₃O⁺ بالزيادة).'
          : 'المزيج التفاعلي في شروط ستوكيومترية.';

    const makeCols = (mode: ProgressTableDisplayMode): ProgressTableColumn[] => [
      {
        species: 'H₂O₂',
        coeff: '1',
        initial: mode === 'symbols' ? 'n₁' : n10.toFixed(2),
        intermediate:
          mode === 'symbols'
            ? 'n₁ - x'
            : mode === 'withX'
              ? `${n10.toFixed(2)} - x`
              : Math.max(0, n10 - xNow).toFixed(2),
        final:
          mode === 'symbols'
            ? 'n₁ - x_max'
            : mode === 'withX'
              ? `${n10.toFixed(2)} - x_max`
              : Math.max(0, n10 - xMax).toFixed(2),
      },
      {
        species: 'I⁻',
        coeff: '2',
        initial: mode === 'symbols' ? 'n₂' : n20.toFixed(2),
        intermediate:
          mode === 'symbols'
            ? 'n₂ - 2x'
            : mode === 'withX'
              ? `${n20.toFixed(2)} - 2x`
              : Math.max(0, n20 - 2 * xNow).toFixed(2),
        final:
          mode === 'symbols'
            ? 'n₂ - 2x_max'
            : mode === 'withX'
              ? `${n20.toFixed(2)} - 2x_max`
              : Math.max(0, n20 - 2 * xMax).toFixed(2),
      },
      {
        species: 'I₂',
        coeff: '1',
        initial: '0',
        intermediate:
          mode === 'symbols' || mode === 'withX' ? 'x' : xNow.toFixed(2),
        final:
          mode === 'symbols' || mode === 'withX' ? 'x_max' : xMax.toFixed(2),
      },
      {
        species: 'H₂O',
        coeff: '4',
        initial: 'بوفرة',
        intermediate: 'بوفرة',
        final: 'بوفرة',
      },
    ];

    const tableModes: Record<ProgressTableDisplayMode, ProgressTableData> = {
      symbols: {
        reactionEquation: 'H₂O₂(aq) + 2 I⁻(aq) + 2 H₃O⁺(aq) → I₂(aq) + 4 H₂O(l)',
        xLabel: 'التقدم',
        xCurrent: 'x',
        xMax: 'x_max',
        columns: makeCols('symbols'),
        limitingNote,
      },
      withX: {
        reactionEquation: 'H₂O₂(aq) + 2 I⁻(aq) + 2 H₃O⁺(aq) → I₂(aq) + 4 H₂O(l)',
        xLabel: 'التقدم (mmol)',
        xCurrent: 'x(t)',
        xMax: xMax.toFixed(2),
        columns: makeCols('withX'),
        limitingNote,
      },
      values: {
        reactionEquation: 'H₂O₂(aq) + 2 I⁻(aq) + 2 H₃O⁺(aq) → I₂(aq) + 4 H₂O(l)',
        xLabel: 'التقدم (mmol)',
        xCurrent: xNow.toFixed(2),
        xMax: xMax.toFixed(2),
        columns: makeCols('values'),
        limitingNote,
      },
    };

    const readouts: LiveReadout[] = [
      {
        label: 'التقدم اللحظي x(t)',
        symbol: 'x(t)',
        value: Math.max(0, noisy(xNow, 1, 0.15)),
        unit: 'mmol',
        decimals: 2,
        emphasis: 'primary',
      },
      {
        label: 'تركيز ثنائي اليود [I₂]',
        symbol: '[I₂]',
        value: Math.max(0, noisy(i2NowMmolL, 2, 0.25)),
        unit: 'mmol/L',
        decimals: 2,
      },
      {
        label: 'السرعة الحجمية v_vol',
        symbol: 'v_vol',
        value: Math.max(0, noisy(vVolNow, 3, 0.3)),
        unit: 'mmol/L·min',
        decimals: 2,
      },
      {
        label: 'زمن نصف التفاعل t₁/₂',
        symbol: 't₁/₂',
        value: tHalfMin,
        unit: 'min',
        decimals: 2,
        emphasis: 'secondary',
      },
    ];

    const equations: EquationRow[] = [
      {
        title: 'علاقة التقدم في المزيج الكلي (10 عينات متساوية V₀ = V_total / 10)',
        symbolic: 'x(t) = 10 × n(I₂)_عينة = 5 × Ct × VE   (حيث n(I₂)_عينة = Ct · VE / 2)',
        substituted: `V₀ = ${v0Ml.toFixed(0)} mL · Ct = ${cThio.toFixed(2)} mol/L · VE(النظري) = ${currentSampleTrueVeMl.toFixed(2)} mL ⇒ x = ${(5 * cThio * currentSampleTrueVeMl).toFixed(2)} mmol`,
      },
      {
        title: 'حساب التركيز والسرعة الحجمية للتفاعل',
        symbolic: '[I₂](t) = x(t) / V_total   |   v_vol(t) = (1 / V_total) · (dx / dt)',
        substituted: `x(${tClamped.toFixed(1)} min) = ${xNow.toFixed(2)} mmol  |  v_vol = ${vVolNow.toFixed(2)} mmol·L⁻¹·min⁻¹`,
      },
    ];

    let nextSampleIndex = -1;
    for (let i = 0; i < UNIT1_SAMPLE_COUNT; i++) {
      if (!titratedSet.has(i)) {
        nextSampleIndex = i;
        break;
      }
    }

    return {
      unitId: '3as-u1-kinetics',
      method,
      availableCurves: [
        { key: 'x', label: 'x(t)', unit: 'mmol' },
        { key: 'i2', label: '[I₂](t)', unit: 'mmol/L' },
        { key: 'h2o2', label: '[H₂O₂](t)', unit: 'mmol/L' },
      ],
      activeCurveKey: effectiveCurve,
      currentX: tClamped,
      currentY: currentCurveY,
      xMin: 0,
      xMax: maxTime,
      yMin: 0,
      yMax,
      series: selectedSeries,
      asymptoteY,
      asymptoteLabel,
      markers: [
        {
          x: tHalfMin,
          y: interpolateY(selectedSeries, tHalfMin),
          label: `t₁/₂ = ${tHalfMin.toFixed(2)} min`,
          color: '#F59E0B',
        },
      ],
      readouts,
      progressTable: tableModes.values,
      tableModes,
      equations,
      examExpectedValue: tHalfMin,
      sampleCupI2MmolL,
      flaskI2MmolL,
      flaskColor,
      currentSampleTrueVeMl,
      vVolNow,
      tHalfMin,
      recordedCurvePoints,
      visualState: {
        unit1Method: 0,
        quenchBypassed: titrationState.quenchBypassed ? 1 : 0,
        buretteOvershoot: isOvershoot ? 1 : 0,
        progressRatio: xMax > 0 ? xNow / xMax : 0,
        flaskColorHex: flaskColor.hex,
        quenchedColorHex: quenchedColor.hex,
        mainBeakerColorHex: computeBeerLambertColor(i2NowMmolL, false).hex,
        flaskTransmittance: flaskColor.transmittance,
        buretteLevelNorm: titrationState.buretteFilledAndZeroed
          ? Math.max(0.05, 1 - titrationState.buretteVolumeAddedMl / 50)
          : 0.08,
        buretteVolumeAddedMl: titrationState.buretteVolumeAddedMl,
        buretteOverWaste: titrationState.buretteZeroingAnim ? 1 : 0,
        buretteZeroStartEpochMs: titrationState.buretteZeroStartEpochMs ?? 0,
        stopcockOpen:
          titrationState.continuousDrip ||
          titrationState.buretteZeroingAnim ||
          titrationState.singleDropPulse
            ? 1
            : 0,
        sampleToIceAnim: titrationState.sampleToIceAnim ? 1 : 0,
        sampleToIceStartEpochMs: titrationState.sampleToIceStartEpochMs ?? 0,
        sampleInIceBath: titrationState.sampleInIceBath ? 1 : 0,
        isCoolingInIceBath: titrationState.isCoolingInIceBath ? 1 : 0,
        iceCoolingStartEpochMs: titrationState.iceCoolingStartEpochMs ?? 0,
        iceBathTempC:
          titrationState.iceBathTempC ??
          (titrationState.sampleInIceBath ? 0.0 : 25.0),
        transferToFlaskAnim: titrationState.transferToFlaskAnim ? 1 : 0,
        transferToFlaskStartEpochMs:
          titrationState.transferToFlaskStartEpochMs ?? 0,
        sampleInFlask: titrationState.sampleInFlask ? 1 : 0,
        activeSampleIndex: titrationState.activeSampleIndex ?? -1,
        nextSampleIndex,
        titratedCount: titratedSet.size,
        titrationR1Added:
          titrationState.titrationR1Added || titrationState.reactantsMixed ? 1 : 0,
        titrationR2Added:
          titrationState.titrationR2Added || titrationState.reactantsMixed ? 1 : 0,
        reactantsMixed: titrationState.reactantsMixed ? 1 : 0,
        preMixReacting: titrationState.preMixReacting ? 1 : 0,
        preMixStartEpochMs: titrationState.preMixStartEpochMs ?? 0,
        pouringIntoCups: titrationState.pouringIntoCupsAnim ? 1 : 0,
        pipetteDistributing: titrationState.pipetteDistributing ? 1 : 0,
        pipetteDistributedCount:
          titrationState.pipetteDistributedCount ??
          (titrationState.reactantsMixed ? UNIT1_SAMPLE_COUNT : 0),
        pipetteStartEpochMs: titrationState.pipetteStartEpochMs ?? 0,
        starchAdded: titrationState.starchAdded ? 1 : 0,
        starchAddingAnim: titrationState.starchAddingAnim ? 1 : 0,
        starchAnimStartEpochMs: titrationState.starchAnimStartEpochMs ?? 0,
        discardToSinkAnim: titrationState.discardToSinkAnim ? 1 : 0,
        discardToSinkStartEpochMs: titrationState.discardToSinkStartEpochMs ?? 0,
        discardColorHex: titrationState.discardColorHex ?? 0xe0f2fe,
        stopwatchSec: tClamped * 60,
        stirSpeed: 1.8 + (temp - 15) / 25,
        ...Object.fromEntries(
          sampleCupI2MmolL.flatMap((cVal, i) => {
            const distributedCount =
              titrationState.pipetteDistributedCount ??
              (titrationState.reactantsMixed ? UNIT1_SAMPLE_COUNT : 0);
            const isTitrated = titratedSet.has(i);
            const isActive = titrationState.activeSampleIndex === i;
            const isHeldOut =
              isActive &&
              (Boolean(titrationState.sampleToIceAnim) ||
                titrationState.sampleInIceBath ||
                titrationState.sampleInFlask);
            const isFilled =
              titrationState.reactantsMixed &&
              i < distributedCount &&
              !isTitrated &&
              !isHeldOut;
            return [
              [`cupHex_${i}`, computeBeerLambertColor(cVal, false).hex],
              [`cupFilled_${i}`, isFilled ? 1 : 0],
              [`cupTitrated_${i}`, isTitrated ? 1 : 0],
            ];
          }),
        ),
      },
    };
  }

  // ===========================================================================
  // METHOD 2: CONDUCTIMETRY MONITORING
  //           (CH3)3C-Cl + 2H2O -> (CH3)3C-OH + H3O+ + Cl-
  //           σ(t) = (λ_H3O+ + λ_Cl-) * x(t) / V_T
  // ===========================================================================
  if (method === 'conductimetry') {
    const cRCl = params.c1 ?? 0.1; // mol/L (scaled down to dilute 0.01..0.025 mol/L for Kohlrausch validity)
    const cDilute = cRCl * 0.1; // 0.005 .. 0.025 mol/L (5..25 mol/m^3)
    const temp = params.temp ?? 25;
    const catalyst = params.catalyst ?? 0;

    const vTotL = 0.1; // 100 mL
    const n0Mmol = cDilute * vTotL * 1000; // mmol (default 1.0 mmol)
    const xMax = n0Mmol;

    // First-order hydrolysis rate constant
    const kRate =
      0.088 * Math.pow(1.06, temp - 25) * (catalyst >= 0.5 ? 1.7 : 1.0);
    const lamSum = 35.0 + 7.63; // mS*m^2/mol = 42.63
    const kCellCm = 1.0; // K = S/L = 1.0 cm (so G [mS] = σ [mS/cm] * 1.0)

    const { xSeries, sigmaSeries, gSeries, tHalfMin } = memoizeTrajectory(
      `u1-cond|${cRCl}|${temp}|${catalyst}`,
      () => {
        const traj = integrateRK4(0, maxTime, [0], 0.15, (_t, y) => {
          const x = Math.max(0, Math.min(xMax, y[0]));
          return [kRate * (xMax - x)];
        });
        const xs: DataPoint[] = traj.map((p) => ({ x: p.t, y: p.y[0] }));
        // C_ion (mol/m^3) = x(mmol) / vTotL(L); σ (mS/m) = lamSum * C_ion; σ (mS/cm) = 0.01 * σ(mS/m)
        const ss: DataPoint[] = traj.map((p) => ({
          x: p.t,
          y: 0.01 * lamSum * (p.y[0] / vTotL),
        }));
        const gs: DataPoint[] = ss.map((p) => ({
          x: p.x,
          y: p.y * kCellCm,
        }));
        return {
          xSeries: xs,
          sigmaSeries: ss,
          gSeries: gs,
          tHalfMin: findHalfLife(xs, xMax),
        };
      },
    );

    const xNow = interpolateY(xSeries, tClamped);
    const sigmaNow = 0.01 * lamSum * (xNow / vTotL);
    const sigmaMax = 0.01 * lamSum * (xMax / vTotL);
    const gNow = sigmaNow * kCellCm;
    const dxDtNow = kRate * Math.max(0, xMax - xNow);
    const vVolNow = dxDtNow / vTotL;

    const effectiveCurve: Unit1CurveKey =
      activeCurveKey === 'G' || activeCurveKey === 'x' ? activeCurveKey : 'sigma';

    const selectedSeries =
      effectiveCurve === 'G'
        ? gSeries
        : effectiveCurve === 'x'
          ? xSeries
          : sigmaSeries;

    const currentCurveY =
      effectiveCurve === 'G'
        ? gNow
        : effectiveCurve === 'x'
          ? xNow
          : sigmaNow;

    const asymptoteY =
      effectiveCurve === 'G'
        ? sigmaMax * kCellCm
        : effectiveCurve === 'x'
          ? xMax
          : sigmaMax;

    const asymptoteLabel =
      effectiveCurve === 'G'
        ? `G_max = ${(sigmaMax * kCellCm).toFixed(2)} mS`
        : effectiveCurve === 'x'
          ? `x_max = ${xMax.toFixed(2)} mmol`
          : `σ_max = ${sigmaMax.toFixed(2)} mS/cm`;

    const makeCols = (mode: ProgressTableDisplayMode): ProgressTableColumn[] => [
      {
        species: 'R-Cl',
        coeff: '1',
        initial: mode === 'symbols' ? 'n₀' : n0Mmol.toFixed(2),
        intermediate:
          mode === 'symbols'
            ? 'n₀ - x'
            : mode === 'withX'
              ? `${n0Mmol.toFixed(2)} - x`
              : Math.max(0, n0Mmol - xNow).toFixed(2),
        final:
          mode === 'symbols'
            ? 'n₀ - x_max'
            : mode === 'withX'
              ? `${n0Mmol.toFixed(2)} - x_max`
              : '0.00',
      },
      {
        species: 'H₃O⁺',
        coeff: '1',
        initial: '0',
        intermediate: mode === 'values' ? xNow.toFixed(2) : 'x',
        final: mode === 'values' ? xMax.toFixed(2) : 'x_max',
      },
      {
        species: 'Cl⁻',
        coeff: '1',
        initial: '0',
        intermediate: mode === 'values' ? xNow.toFixed(2) : 'x',
        final: mode === 'values' ? xMax.toFixed(2) : 'x_max',
      },
      {
        species: 'R-OH',
        coeff: '1',
        initial: '0',
        intermediate: mode === 'values' ? xNow.toFixed(2) : 'x',
        final: mode === 'values' ? xMax.toFixed(2) : 'x_max',
      },
    ];

    const limitingNote =
      'المتفاعل المحد هو R-Cl (الماء بوفرة). تتزايد الناقلية σ(t) خطياً مع x(t) لتشكل شوارد H₃O⁺ و Cl⁻.';

    const tableModes: Record<ProgressTableDisplayMode, ProgressTableData> = {
      symbols: {
        reactionEquation: '(CH₃)₃C-Cl + 2 H₂O → (CH₃)₃C-OH + H₃O⁺ + Cl⁻',
        xLabel: 'التقدم',
        xCurrent: 'x',
        xMax: 'x_max',
        columns: makeCols('symbols'),
        limitingNote,
      },
      withX: {
        reactionEquation: '(CH₃)₃C-Cl + 2 H₂O → (CH₃)₃C-OH + H₃O⁺ + Cl⁻',
        xLabel: 'التقدم (mmol)',
        xCurrent: 'x(t)',
        xMax: xMax.toFixed(2),
        columns: makeCols('withX'),
        limitingNote,
      },
      values: {
        reactionEquation: '(CH₃)₃C-Cl + 2 H₂O → (CH₃)₃C-OH + H₃O⁺ + Cl⁻',
        xLabel: 'التقدم (mmol)',
        xCurrent: xNow.toFixed(2),
        xMax: xMax.toFixed(2),
        columns: makeCols('values'),
        limitingNote,
      },
    };

    const dummyColor = computeBeerLambertColor(0, false);

    return {
      unitId: '3as-u1-kinetics',
      method,
      availableCurves: [
        { key: 'sigma', label: 'σ(t)', unit: 'mS/cm' },
        { key: 'G', label: 'G(t)', unit: 'mS' },
        { key: 'x', label: 'x(t)', unit: 'mmol' },
      ],
      activeCurveKey: effectiveCurve,
      currentX: tClamped,
      currentY: currentCurveY,
      xMin: 0,
      xMax: maxTime,
      yMin: 0,
      yMax: Math.max(asymptoteY * 1.18, 0.5),
      series: selectedSeries,
      asymptoteY,
      asymptoteLabel,
      markers: [
        {
          x: tHalfMin,
          y: interpolateY(selectedSeries, tHalfMin),
          label: `t₁/₂ = ${tHalfMin.toFixed(2)} min`,
          color: '#F59E0B',
        },
      ],
      readouts: [
        {
          label: 'الناقلية النوعية σ(t)',
          symbol: 'σ(t)',
          value: Math.max(0, noisy(sigmaNow, 1, 0.04)),
          unit: 'mS/cm',
          decimals: 2,
          emphasis: 'primary',
        },
        {
          label: 'الناقلية الكهربائية G(t)',
          symbol: 'G(t)',
          value: Math.max(0, noisy(gNow, 2, 0.04)),
          unit: 'mS',
          decimals: 2,
        },
        {
          label: 'التقدم اللحظي x(t)',
          symbol: 'x(t)',
          value: Math.max(0, xNow),
          unit: 'mmol',
          decimals: 3,
        },
        {
          label: 'زمن نصف التفاعل t₁/₂',
          symbol: 't₁/₂',
          value: tHalfMin,
          unit: 'min',
          decimals: 2,
          emphasis: 'secondary',
        },
      ],
      progressTable: tableModes.values,
      tableModes,
      equations: [
        {
          title: 'علاقة الناقلية النوعية بالتقدم (قانون كولروش)',
          symbolic: 'σ(t) = (λ(H₃O⁺) + λ(Cl⁻)) · (x(t) / V_T)   |   G(t) = K · σ(t)',
          substituted: `σ(${tClamped.toFixed(1)} min) = ${sigmaNow.toFixed(2)} mS/cm  |  G = ${gNow.toFixed(2)} mS  |  K = 1.0 cm`,
        },
        {
          title: 'السرعة الحجمية بدلالة الناقلية',
          symbolic: 'v_vol(t) = (1 / (λ_H₃O⁺ + λ_Cl⁻)) · (dσ / dt)',
          substituted: `v_vol(${tClamped.toFixed(1)} min) = ${vVolNow.toFixed(2)} mmol·L⁻¹·min⁻¹  |  t₁/₂ = ${tHalfMin.toFixed(2)} min`,
        },
      ],
      examExpectedValue: tHalfMin,
      sampleCupI2MmolL: [],
      flaskI2MmolL: 0,
      flaskColor: dummyColor,
      currentSampleTrueVeMl: 0,
      vVolNow,
      tHalfMin,
      recordedCurvePoints: [],
      visualState: {
        unit1Method: 1,
        progressRatio: xMax > 0 ? xNow / xMax : 0,
        sigmaVal: sigmaNow,
        gVal: gNow,
        tempC: temp,
        stopwatchSec: tClamped * 60,
        stirSpeed: 2.0 + (temp - 15) / 25,
        conductSolventAdded:
          titrationState.conductSolventAdded || titrationState.conductReactionStarted ? 1 : 0,
        probeRinsed: titrationState.conductProbeRinsed ? 1 : 0,
        probeImmersed: titrationState.conductProbeImmersed ? 1 : 0,
        reactionStarted: titrationState.conductReactionStarted ? 1 : 0,
      },
    };
  }

  // ===========================================================================
  // METHOD 3: GAS PRESSURE MONITORING (Mg(s) + 2H3O+ -> Mg2+ + H2(g) + 2H2O)
  //           P(t) = P0 + x(t) * R * T / V_gas
  // ===========================================================================
  if (method === 'pressure') {
    const cAcid = params.c2 ?? 0.3; // mol/L HCl in 50 mL
    const massMgMg = (params.c1 ?? 0.1) * 1000; // 50..250 mg Mg ribbon (default 100 mg)
    const temp = params.temp ?? 25;
    const catalyst = params.catalyst ?? 0;

  const vAcidL = 0.05; // 50 mL HCl
  const vGasM3 = 0.00025; // 250 mL gas headspace in sealed flask
  const tempK = temp + 273.15;
  const p0Hpa = 1013.0; // 1 atm = 1013 hPa

  const nMg0Mmol = massMgMg / 24.305; // mmol (default ~4.11 mmol)
  const nH3O0Mmol = cAcid * vAcidL * 1000; // mmol (default 15.0 mmol)
  const xMax = Math.min(nMg0Mmol, nH3O0Mmol / 2);

  // Pressure delta in hPa: dP(Pa) = (x_mmol * 1e-3) * R * T / V_gas => dP(hPa) = dP(Pa) / 100
  const xToPressureHpa = (xMmol: number) =>
    p0Hpa + ((xMmol * 1e-3 * R_GAS * tempK) / vGasM3) / 100;

  // Heterogeneous solid-acid kinetics via RK4 (memoized per parameter set)
  const kPress =
    0.014 * Math.pow(1.055, temp - 25) * (catalyst >= 0.5 ? 1.8 : 1.0);
  const { xSeries, pSeries, tHalfMin } = memoizeTrajectory(
    `u1-press|${cAcid}|${massMgMg}|${temp}|${catalyst}`,
    () => {
      const traj = integrateRK4(0, maxTime, [0], 0.15, (_t, y) => {
        const x = Math.max(0, Math.min(xMax, y[0]));
        const mgRem = Math.max(0, nMg0Mmol - x);
        const acidRem = Math.max(0, nH3O0Mmol - 2 * x);
        // Surface area scales with mgRem^(2/3)
        return [kPress * Math.pow(mgRem + 1e-6, 0.7) * acidRem];
      });
      const xs: DataPoint[] = traj.map((p) => ({ x: p.t, y: p.y[0] }));
      const ps: DataPoint[] = traj.map((p) => ({
        x: p.t,
        y: xToPressureHpa(p.y[0]),
      }));
      return {
        xSeries: xs,
        pSeries: ps,
        tHalfMin: findHalfLife(xs, xMax),
      };
    },
  );

  const isLeaking = Boolean(titrationState.gasStopperLoose);
  const xNow = interpolateY(xSeries, tClamped);
  const rawPNowHpa = xToPressureHpa(xNow);
  const pNowHpa = isLeaking ? p0Hpa : rawPNowHpa;
  const pMaxHpa = xToPressureHpa(xMax);
  const dpNowHpa = pNowHpa - p0Hpa;
  const dxDtNow =
    kPress *
    Math.pow(Math.max(0, nMg0Mmol - xNow) + 1e-6, 0.7) *
    Math.max(0, nH3O0Mmol - 2 * xNow);
  const vVolNow = dxDtNow / vAcidL;

  const effectiveCurve: Unit1CurveKey = activeCurveKey === 'x' ? 'x' : 'P';
  const selectedSeries = effectiveCurve === 'x' ? xSeries : pSeries;
  const currentCurveY = effectiveCurve === 'x' ? xNow : pNowHpa;
  const yMin = effectiveCurve === 'x' ? 0 : 980;
  const yMax =
    effectiveCurve === 'x'
      ? Math.max(xMax * 1.18, 1)
      : Math.max(pMaxHpa + 80, 1200);
  const asymptoteY = effectiveCurve === 'x' ? xMax : pMaxHpa;
  const asymptoteLabel =
    effectiveCurve === 'x'
      ? `x_max = ${xMax.toFixed(2)} mmol`
      : `P_max = ${pMaxHpa.toFixed(0)} hPa`;

  const makeCols = (mode: ProgressTableDisplayMode): ProgressTableColumn[] => [
    {
      species: 'Mg(s)',
      coeff: '1',
      initial: mode === 'symbols' ? 'n(Mg)' : nMg0Mmol.toFixed(2),
      intermediate:
        mode === 'symbols'
          ? 'n(Mg) - x'
          : mode === 'withX'
            ? `${nMg0Mmol.toFixed(2)} - x`
            : Math.max(0, nMg0Mmol - xNow).toFixed(2),
      final:
        mode === 'symbols'
          ? 'n(Mg) - x_max'
          : mode === 'withX'
            ? `${nMg0Mmol.toFixed(2)} - x_max`
            : Math.max(0, nMg0Mmol - xMax).toFixed(2),
    },
    {
      species: 'H₃O⁺',
      coeff: '2',
      initial: mode === 'symbols' ? 'n(H₃O⁺)' : nH3O0Mmol.toFixed(2),
      intermediate:
        mode === 'symbols'
          ? 'n(H₃O⁺) - 2x'
          : mode === 'withX'
            ? `${nH3O0Mmol.toFixed(2)} - 2x`
            : Math.max(0, nH3O0Mmol - 2 * xNow).toFixed(2),
      final:
        mode === 'symbols'
          ? 'n(H₃O⁺) - 2x_max'
          : mode === 'withX'
            ? `${nH3O0Mmol.toFixed(2)} - 2x_max`
            : Math.max(0, nH3O0Mmol - 2 * xMax).toFixed(2),
    },
    {
      species: 'Mg²⁺',
      coeff: '1',
      initial: '0',
      intermediate: mode === 'values' ? xNow.toFixed(2) : 'x',
      final: mode === 'values' ? xMax.toFixed(2) : 'x_max',
    },
    {
      species: 'H₂(g)',
      coeff: '1',
      initial: '0',
      intermediate: mode === 'values' ? xNow.toFixed(2) : 'x',
      final: mode === 'values' ? xMax.toFixed(2) : 'x_max',
    },
  ];

  const limitingNote =
    nMg0Mmol < nH3O0Mmol / 2
      ? 'المتفاعل المحد هو معدن المغنيزيوم Mg (يختفي الشريط تماماً عند نهاية التفاعل).'
      : 'المتفاعل المحد هو شوارد الهيدرونيوم H₃O⁺.';

  const tableModes: Record<ProgressTableDisplayMode, ProgressTableData> = {
    symbols: {
      reactionEquation: 'Mg(s) + 2 H₃O⁺(aq) → Mg²⁺(aq) + H₂(g) + 2 H₂O(l)',
      xLabel: 'التقدم',
      xCurrent: 'x',
      xMax: 'x_max',
      columns: makeCols('symbols'),
      limitingNote,
    },
    withX: {
      reactionEquation: 'Mg(s) + 2 H₃O⁺(aq) → Mg²⁺(aq) + H₂(g) + 2 H₂O(l)',
      xLabel: 'التقدم (mmol)',
      xCurrent: 'x(t)',
      xMax: xMax.toFixed(2),
      columns: makeCols('withX'),
      limitingNote,
    },
    values: {
      reactionEquation: 'Mg(s) + 2 H₃O⁺(aq) → Mg²⁺(aq) + H₂(g) + 2 H₂O(l)',
      xLabel: 'التقدم (mmol)',
      xCurrent: xNow.toFixed(2),
      xMax: xMax.toFixed(2),
      columns: makeCols('values'),
      limitingNote,
    },
  };

  return {
    unitId: '3as-u1-kinetics',
    method,
    availableCurves: [
      { key: 'P', label: 'P(t)', unit: 'hPa' },
      { key: 'x', label: 'x(t)', unit: 'mmol' },
    ],
    activeCurveKey: effectiveCurve,
    currentX: tClamped,
    currentY: currentCurveY,
    xMin: 0,
    xMax: maxTime,
    yMin,
    yMax,
    series: selectedSeries,
    asymptoteY,
    asymptoteLabel,
    markers: [
      {
        x: tHalfMin,
        y: interpolateY(selectedSeries, tHalfMin),
        label: `t₁/₂ = ${tHalfMin.toFixed(2)} min`,
        color: '#F59E0B',
      },
    ],
    readouts: [
      {
        label: 'الضغط المقاس P(t)',
        symbol: 'P(t)',
        value: Math.max(p0Hpa, noisy(pNowHpa, 1, 1.5)),
        unit: 'hPa',
        decimals: 1,
        emphasis: 'primary',
      },
      {
        label: 'ضغط غاز الهيدروجين ΔP',
        symbol: 'P(H₂)',
        value: Math.max(0, noisy(dpNowHpa, 2, 1.2)),
        unit: 'hPa',
        decimals: 1,
      },
      {
        label: 'التقدم اللحظي x(t)',
        symbol: 'x(t)',
        value: Math.max(0, xNow),
        unit: 'mmol',
        decimals: 2,
      },
      {
        label: 'زمن نصف التفاعل t₁/₂',
        symbol: 't₁/₂',
        value: tHalfMin,
        unit: 'min',
        decimals: 2,
        emphasis: 'secondary',
      },
    ],
    progressTable: tableModes.values,
    tableModes,
    equations: [
      {
        title: 'قانون الغازات المثالية لغاز ثنائي الهيدروجين H₂',
        symbolic: 'P(t) = P₀ + (x(t) · R · T) / V_gaz',
        substituted: `P(${tClamped.toFixed(1)} min) = ${p0Hpa} + ${dpNowHpa.toFixed(1)} = ${pNowHpa.toFixed(1)} hPa  (V_gaz = 250 mL)`,
      },
      {
        title: 'السرعة الحجمية للتفاعل بدلالة الضغط',
        symbolic: 'v_vol(t) = (V_gaz / (V_S · R · T)) · (dP / dt)',
        substituted: `v_vol(${tClamped.toFixed(1)} min) = ${vVolNow.toFixed(2)} mmol·L⁻¹·min⁻¹  |  t₁/₂ = ${tHalfMin.toFixed(2)} min`,
      },
    ],
    examExpectedValue: tHalfMin,
    sampleCupI2MmolL: [],
    flaskI2MmolL: 0,
    flaskColor: computeBeerLambertColor(0, false),
    currentSampleTrueVeMl: 0,
    vVolNow,
    tHalfMin,
    recordedCurvePoints: [],
      visualState: {
        unit1Method: 2,
        progressRatio: xMax > 0 ? xNow / xMax : 0,
        mgRemainingRatio: nMg0Mmol > 0 ? Math.max(0, nMg0Mmol - xNow) / nMg0Mmol : 0,
        bubbleIntensity: Math.min(1, dxDtNow / 0.6),
        pressureHpa: pNowHpa,
        dpHpa: dpNowHpa,
        pressureAcidAdded:
          titrationState.pressureAcidAdded ||
          titrationState.pressureReactantsAdded ||
          titrationState.pressureSealedAndStarted
            ? 1
            : 0,
        pressureMgAdded:
          titrationState.pressureMgAdded ||
          titrationState.pressureReactantsAdded ||
          titrationState.pressureSealedAndStarted
            ? 1
            : 0,
        pressureReactantsAdded: titrationState.pressureReactantsAdded ? 1 : 0,
        pressureSealed: titrationState.pressureSealedAndStarted ? 1 : 0,
        gasStopperLoose: isLeaking ? 1 : 0,
        stopwatchSec: tClamped * 60,
      },
    };
  }

  // ===========================================================================
  // METHOD 4: GAS VOLUME MONITORING (Mg(s) + 2H3O+ -> Mg2+ + H2(g) + 2H2O)
  //           Water displacement in inverted graduated cylinder:
  //           V_gaz(t) [mL] = x(t) [mmol] * V_M [L/mol]
  // ===========================================================================
  const cAcid = params.c2 ?? 0.3; // mol/L HCl in 50 mL
  const massMgMg = (params.c1 ?? 0.1) * 1000; // 50..250 mg Mg ribbon
  const temp = params.temp ?? 25;
  const vM = params.vm ?? 24.0; // L/mol
  const catalyst = params.catalyst ?? 0;

  const vAcidL = 0.05; // 50 mL HCl
  const nMg0Mmol = massMgMg / 24.305; // mmol
  const nH3O0Mmol = cAcid * vAcidL * 1000; // mmol
  const xMax = Math.min(nMg0Mmol, nH3O0Mmol / 2);

  const kVol =
    0.014 * Math.pow(1.055, temp - 25) * (catalyst >= 0.5 ? 1.8 : 1.0);
  const { xSeries, vGasSeries, tHalfMin } = memoizeTrajectory(
    `u1-gas|${cAcid}|${massMgMg}|${temp}|${vM}|${catalyst}`,
    () => {
      const traj = integrateRK4(0, maxTime, [0], 0.15, (_t, y) => {
        const x = Math.max(0, Math.min(xMax, y[0]));
        const mgRem = Math.max(0, nMg0Mmol - x);
        const acidRem = Math.max(0, nH3O0Mmol - 2 * x);
        return [kVol * Math.pow(mgRem + 1e-6, 0.7) * acidRem];
      });
      const xs: DataPoint[] = traj.map((p) => ({ x: p.t, y: p.y[0] }));
      // 1 mmol * 1 L/mol = 1 mL!
      const vgs: DataPoint[] = traj.map((p) => ({
        x: p.t,
        y: p.y[0] * vM,
      }));
      return {
        xSeries: xs,
        vGasSeries: vgs,
        tHalfMin: findHalfLife(xs, xMax),
      };
    },
  );

  const isGasLeaking = Boolean(titrationState.gasStopperLoose);
  const xNow = interpolateY(xSeries, tClamped);
  const vGasNowMl = isGasLeaking ? 0 : xNow * vM;
  const vGasMaxMl = xMax * vM;
  const dxDtNow =
    kVol *
    Math.pow(Math.max(0, nMg0Mmol - xNow) + 1e-6, 0.7) *
    Math.max(0, nH3O0Mmol - 2 * xNow);
  const vVolNow = dxDtNow / vAcidL;

  const effectiveCurve: Unit1CurveKey = activeCurveKey === 'x' ? 'x' : 'Vgaz';
  const selectedSeries = effectiveCurve === 'x' ? xSeries : vGasSeries;
  const currentCurveY = effectiveCurve === 'x' ? xNow : vGasNowMl;
  const yMax =
    effectiveCurve === 'x'
      ? Math.max(xMax * 1.18, 1)
      : Math.max(vGasMaxMl * 1.18, 25);
  const asymptoteY = effectiveCurve === 'x' ? xMax : vGasMaxMl;
  const asymptoteLabel =
    effectiveCurve === 'x'
      ? `x_max = ${xMax.toFixed(2)} mmol`
      : `V_max = ${vGasMaxMl.toFixed(1)} mL`;

  const makeCols = (mode: ProgressTableDisplayMode): ProgressTableColumn[] => [
    {
      species: 'Mg(s)',
      coeff: '1',
      initial: mode === 'symbols' ? 'n(Mg)' : nMg0Mmol.toFixed(2),
      intermediate:
        mode === 'symbols'
          ? 'n(Mg) - x'
          : mode === 'withX'
            ? `${nMg0Mmol.toFixed(2)} - x`
            : Math.max(0, nMg0Mmol - xNow).toFixed(2),
      final:
        mode === 'symbols'
          ? 'n(Mg) - x_max'
          : mode === 'withX'
            ? `${nMg0Mmol.toFixed(2)} - x_max`
            : Math.max(0, nMg0Mmol - xMax).toFixed(2),
    },
    {
      species: 'H₃O⁺',
      coeff: '2',
      initial: mode === 'symbols' ? 'n(H₃O⁺)' : nH3O0Mmol.toFixed(2),
      intermediate:
        mode === 'symbols'
          ? 'n(H₃O⁺) - 2x'
          : mode === 'withX'
            ? `${nH3O0Mmol.toFixed(2)} - 2x`
            : Math.max(0, nH3O0Mmol - 2 * xNow).toFixed(2),
      final:
        mode === 'symbols'
          ? 'n(H₃O⁺) - 2x_max'
          : mode === 'withX'
            ? `${nH3O0Mmol.toFixed(2)} - 2x_max`
            : Math.max(0, nH3O0Mmol - 2 * xMax).toFixed(2),
    },
    {
      species: 'Mg²⁺',
      coeff: '1',
      initial: '0',
      intermediate: mode === 'values' ? xNow.toFixed(2) : 'x',
      final: mode === 'values' ? xMax.toFixed(2) : 'x_max',
    },
    {
      species: 'H₂(g)',
      coeff: '1',
      initial: '0',
      intermediate: mode === 'values' ? xNow.toFixed(2) : 'x',
      final: mode === 'values' ? xMax.toFixed(2) : 'x_max',
    },
  ];

  const limitingNote =
    nMg0Mmol < nH3O0Mmol / 2
      ? 'المتفاعل المحد هو معدن المغنيزيوم Mg (يتوقف انطلاق الغاز عند اختفائه تماماً).'
      : 'المتفاعل المحد هو شوارد الهيدرونيوم H₃O⁺.';

  const tableModes: Record<ProgressTableDisplayMode, ProgressTableData> = {
    symbols: {
      reactionEquation: 'Mg(s) + 2 H₃O⁺(aq) → Mg²⁺(aq) + H₂(g) + 2 H₂O(l)',
      xLabel: 'التقدم',
      xCurrent: 'x',
      xMax: 'x_max',
      columns: makeCols('symbols'),
      limitingNote,
    },
    withX: {
      reactionEquation: 'Mg(s) + 2 H₃O⁺(aq) → Mg²⁺(aq) + H₂(g) + 2 H₂O(l)',
      xLabel: 'التقدم (mmol)',
      xCurrent: 'x(t)',
      xMax: xMax.toFixed(2),
      columns: makeCols('withX'),
      limitingNote,
    },
    values: {
      reactionEquation: 'Mg(s) + 2 H₃O⁺(aq) → Mg²⁺(aq) + H₂(g) + 2 H₂O(l)',
      xLabel: 'التقدم (mmol)',
      xCurrent: xNow.toFixed(2),
      xMax: xMax.toFixed(2),
      columns: makeCols('values'),
      limitingNote,
    },
  };

  return {
    unitId: '3as-u1-kinetics',
    method,
    availableCurves: [
      { key: 'Vgaz', label: 'V_gaz(t)', unit: 'mL' },
      { key: 'x', label: 'x(t)', unit: 'mmol' },
    ],
    activeCurveKey: effectiveCurve,
    currentX: tClamped,
    currentY: currentCurveY,
    xMin: 0,
    xMax: maxTime,
    yMin: 0,
    yMax,
    series: selectedSeries,
    asymptoteY,
    asymptoteLabel,
    markers: [
      {
        x: tHalfMin,
        y: interpolateY(selectedSeries, tHalfMin),
        label: `t₁/₂ = ${tHalfMin.toFixed(2)} min`,
        color: '#F59E0B',
      },
    ],
    readouts: [
      {
        label: 'حجم الغاز المنطلق V_gaz(t)',
        symbol: 'V_gaz',
        value: Math.max(0, noisy(vGasNowMl, 1, 0.6)),
        unit: 'mL',
        decimals: 1,
        emphasis: 'primary',
      },
      {
        label: 'التقدم اللحظي x(t)',
        symbol: 'x(t)',
        value: Math.max(0, xNow),
        unit: 'mmol',
        decimals: 2,
      },
      {
        label: 'السرعة الحجمية v_vol',
        symbol: 'v_vol',
        value: Math.max(0, noisy(vVolNow, 3, 0.3)),
        unit: 'mmol/L·min',
        decimals: 2,
      },
      {
        label: 'زمن نصف التفاعل t₁/₂',
        symbol: 't₁/₂',
        value: tHalfMin,
        unit: 'min',
        decimals: 2,
        emphasis: 'secondary',
      },
    ],
    progressTable: tableModes.values,
    tableModes,
    equations: [
      {
        title: 'العلاقة بين حجم الغاز المنطلق والتقدم x(t)',
        symbolic: 'n(H₂) = x(t) = V_gaz(t) / V_M',
        substituted: `V_gaz(${tClamped.toFixed(1)} min) = ${vGasNowMl.toFixed(1)} mL  |  V_M = ${vM.toFixed(1)} L/mol  ⇒  x = ${xNow.toFixed(2)} mmol`,
      },
      {
        title: 'السرعة الحجمية للتفاعل بدلالة حجم الغاز',
        symbolic: 'v_vol(t) = (1 / (V_S · V_M)) · (dV_gaz / dt)',
        substituted: `v_vol(${tClamped.toFixed(1)} min) = ${vVolNow.toFixed(2)} mmol·L⁻¹·min⁻¹  |  t₁/₂ = ${tHalfMin.toFixed(2)} min`,
      },
    ],
    examExpectedValue: tHalfMin,
    sampleCupI2MmolL: [],
    flaskI2MmolL: 0,
    flaskColor: computeBeerLambertColor(0, false),
    currentSampleTrueVeMl: 0,
    vVolNow,
    tHalfMin,
    recordedCurvePoints: [],
    visualState: {
      unit1Method: 3,
      progressRatio: xMax > 0 ? xNow / xMax : 0,
      mgRemainingRatio: nMg0Mmol > 0 ? Math.max(0, nMg0Mmol - xNow) / nMg0Mmol : 0,
      bubbleIntensity: Math.min(1, dxDtNow / 0.6),
      gasVolumeMl: vGasNowMl,
      gasVolumeMaxMl: vGasMaxMl,
      gasVolumeNorm: Math.min(1, vGasNowMl / 200),
      gasCylZeroed: titrationState.gasCylFilledZeroed ? 1 : 0,
      gasAcidAdded:
        titrationState.gasAcidAdded || titrationState.gasSealedAndStarted ? 1 : 0,
      gasMgAdded:
        titrationState.gasMgAdded || titrationState.gasSealedAndStarted ? 1 : 0,
      gasSealed: titrationState.gasSealedAndStarted ? 1 : 0,
      gasStopperLoose: isGasLeaking ? 1 : 0,
      stopwatchSec: tClamped * 60,
      stirSpeed: 1.8 + (temp - 15) / 25,
    },
  };
}

import { PRECISION_CONFIG, PrecisionTier } from '../data/curriculum';
import {
  DataPoint,
  deterministicNoise,
  integrateRK4,
  interpolateY,
  memoizeTrajectory,
} from './rk4';
import {
  ChartMarker,
  EquationRow,
  LiveReadout,
  SimulationSnapshot,
} from './simulationEngine';

export type Unit3CircuitType = 'rc' | 'rl';
/** Three-position switch K: 1 = Charge/Build-up, 0 = Neutral Open, 2 = Discharge/Decay */
export type Unit3SwitchPos = 1 | 0 | 2;
export type Unit3CurveKey = 'uMain' | 'uR' | 'i' | 'energy';

export interface Unit3CurveOption {
  key: Unit3CurveKey;
  label: string;
  yAxisLabel: string;
  yAxisUnit: string;
  slopeLabel: string;
  slopeUnit: string;
}

export interface Unit3ParamDef {
  key: string;
  label: string;
  symbol: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
}

export interface Unit3ExtendedSnapshot extends SimulationSnapshot {
  circuitType: Unit3CircuitType;
  switchPos: Unit3SwitchPos;
  activeCurveKey: Unit3CurveKey;
  availableCurves: Unit3CurveOption[];
  tauMs: number;
  storedEnergyMj: number;
  maxEnergyMj: number;
  maxSimTimeMs: number;
  examChallengePrompt: string;
  examMetricUnit: string;
  scopeSamples: number[]; // Normalized 0..1 waveform points for the 3D Oscilloscope screen
  summaryBadges: {
    label: string;
    value: string;
    accent: 'sky' | 'amber' | 'emerald' | 'rose';
  }[];
}

export const UNIT3_PARAMS: Record<Unit3CircuitType, Unit3ParamDef[]> = {
  rc: [
    {
      key: 'u3_emf',
      label: 'القوة المحركة الكهربائية للمولد',
      symbol: 'E',
      unit: 'V',
      min: 3,
      max: 24,
      step: 1,
      defaultValue: 12,
    },
    {
      key: 'u3_R',
      label: 'مقاومة الناقل الأومي',
      symbol: 'R',
      unit: 'Ω',
      min: 50,
      max: 1000,
      step: 25,
      defaultValue: 200,
    },
    {
      key: 'u3_C',
      label: 'سعة المكثفة',
      symbol: 'C',
      unit: 'μF',
      min: 20,
      max: 500,
      step: 10,
      defaultValue: 100,
    },
  ],
  rl: [
    {
      key: 'u3_emf',
      label: 'القوة المحركة الكهربائية للمولد',
      symbol: 'E',
      unit: 'V',
      min: 3,
      max: 24,
      step: 1,
      defaultValue: 12,
    },
    {
      key: 'u3_R',
      label: 'مقاومة الناقل الأومي',
      symbol: 'R',
      unit: 'Ω',
      min: 20,
      max: 500,
      step: 10,
      defaultValue: 100,
    },
    {
      key: 'u3_L',
      label: 'ذاتية الوشيعة',
      symbol: 'L',
      unit: 'mH',
      min: 50,
      max: 1000,
      step: 25,
      defaultValue: 400,
    },
    {
      key: 'u3_rInt',
      label: 'المقاومة الداخلية للوشيعة',
      symbol: 'r',
      unit: 'Ω',
      min: 0,
      max: 100,
      step: 5,
      defaultValue: 20,
    },
  ],
};

export function getDefaultUnit3Params(): Record<string, number> {
  return {
    u3_emf: 12,
    u3_R: 200,
    u3_C: 100,
    u3_L: 400,
    u3_rInt: 20,
  };
}

/**
 * Pure RK4 solver for 3AS Unit 3 (RC & RL dipoles with 3-position switch K: 1, 0, 2).
 * Computes uC(t) / ub(t), uR(t), i(t), stored energy Ec(t)/EL(t), and characteristic time tau.
 */
export function computeUnit3Simulation(
  circuitType: Unit3CircuitType,
  switchPos: Unit3SwitchPos,
  params: Record<string, number>,
  simTimeMs: number,
  precisionTier: PrecisionTier,
  requestedCurve: Unit3CurveKey,
): Unit3ExtendedSnapshot {
  const noiseScale = PRECISION_CONFIG[precisionTier].noiseAmplitude;
  const E = params.u3_emf ?? 12;
  const R = params.u3_R ?? (circuitType === 'rc' ? 200 : 100);

  if (circuitType === 'rc') {
    const C_uF = params.u3_C ?? 100;
    const C = C_uF * 1e-6;
    const tauSec = R * C;
    const tauMs = tauSec * 1000;
    const maxSimTimeMs = Math.max(20, +(tauMs * 5.2).toFixed(1));
    const tClampedMs = Math.max(0, Math.min(maxSimTimeMs, simTimeMs));
    const tEndSec = maxSimTimeMs / 1000;

    // RK4 integration of uC(t) (memoized per parameter set)
    const { uCSeries, uRSeries, iSeries, energySeries } = memoizeTrajectory(
      `u3-rc|${switchPos}|${E}|${R}|${C_uF}|${maxSimTimeMs}`,
      () => {
        const steps = 160;
        const dtSec = tEndSec / steps;
        const uC0 = switchPos === 1 ? 0 : E;
        const traj = integrateRK4(0, tEndSec, [uC0], dtSec, (_t, y) => {
          if (switchPos === 0) return [0];
          if (switchPos === 1) return [(E - y[0]) / tauSec];
          return [-y[0] / tauSec];
        });
        const uCs: DataPoint[] = [];
        const uRs: DataPoint[] = [];
        const is: DataPoint[] = [];
        const es: DataPoint[] = [];
        for (const pt of traj) {
          const tMs = pt.t * 1000;
          const uC = pt.y[0];
          const uR = switchPos === 0 ? 0 : switchPos === 1 ? E - uC : -uC;
          const iMa = (uR / R) * 1000;
          const eMj = 0.5 * C * uC * uC * 1000;
          uCs.push({ x: tMs, y: uC });
          uRs.push({ x: tMs, y: uR });
          is.push({ x: tMs, y: iMa });
          es.push({ x: tMs, y: eMj });
        }
        return {
          uCSeries: uCs,
          uRSeries: uRs,
          iSeries: is,
          energySeries: es,
        };
      },
    );

    const uCCur = interpolateY(uCSeries, tClampedMs);
    const uRCur = interpolateY(uRSeries, tClampedMs);
    const iCurMa = interpolateY(iSeries, tClampedMs);
    const energyCurMj = interpolateY(energySeries, tClampedMs);
    const maxEnergyMj = 0.5 * C * E * E * 1000;
    const iMaxMa = (E / R) * 1000;

    const availableCurves: Unit3CurveOption[] = [
      {
        key: 'uMain',
        label: 'u_C(t)',
        yAxisLabel: 'التوتر بين طرفي المكثفة u_C',
        yAxisUnit: 'V',
        slopeLabel: 'مشتق التوتر du_C/dt',
        slopeUnit: 'V/ms',
      },
      {
        key: 'uR',
        label: 'u_R(t)',
        yAxisLabel: 'التوتر بين طرفي المقاومة u_R',
        yAxisUnit: 'V',
        slopeLabel: 'du_R/dt',
        slopeUnit: 'V/ms',
      },
      {
        key: 'i',
        label: 'i(t)',
        yAxisLabel: 'شدة التيار i(t)',
        yAxisUnit: 'mA',
        slopeLabel: 'di/dt',
        slopeUnit: 'mA/ms',
      },
      {
        key: 'energy',
        label: 'E_c(t)',
        yAxisLabel: 'الطاقة الكهربائية المخزنة E_c',
        yAxisUnit: 'mJ',
        slopeLabel: 'الاستطاعة اللحظية P(t)',
        slopeUnit: 'mW',
      },
    ];

    const activeCurve =
      availableCurves.find((c) => c.key === requestedCurve) ?? availableCurves[0];

    let series = uCSeries;
    let currentY = uCCur;
    let yMin = 0;
    let yMax = Math.max(E * 1.15, 2);
    let asymptoteY: number | undefined =
      switchPos === 1 ? E : switchPos === 2 ? 0 : E;
    let asymptoteLabel: string | undefined =
      switchPos === 1
        ? `E = ${E.toFixed(1)} V`
        : switchPos === 2
          ? 'u_C = 0 V'
          : `دارة مفتوحة (u_C = ${E.toFixed(1)} V)`;

    if (activeCurve.key === 'uR') {
      series = uRSeries;
      currentY = uRCur;
      yMin = switchPos === 2 ? -E * 1.15 : 0;
      yMax = switchPos === 2 ? E * 0.15 : E * 1.15;
      asymptoteY = 0;
      asymptoteLabel = 'u_R = 0 V';
    } else if (activeCurve.key === 'i') {
      series = iSeries;
      currentY = iCurMa;
      yMin = switchPos === 2 ? -iMaxMa * 1.15 : 0;
      yMax = switchPos === 2 ? iMaxMa * 0.15 : iMaxMa * 1.15;
      asymptoteY = 0;
      asymptoteLabel = 'i = 0 mA';
    } else if (activeCurve.key === 'energy') {
      series = energySeries;
      currentY = energyCurMj;
      yMin = 0;
      yMax = Math.max(maxEnergyMj * 1.18, 0.1);
      asymptoteY = switchPos === 1 ? maxEnergyMj : 0;
      asymptoteLabel =
        switchPos === 1
          ? `E_c(max) = ${maxEnergyMj.toFixed(2)} mJ`
          : 'E_c = 0 mJ';
    }

    const markers: ChartMarker[] =
      switchPos !== 0
        ? [
            {
              x: tauMs,
              y: interpolateY(series, tauMs),
              label: `τ = ${tauMs.toFixed(1)} ms`,
              color: '#f59e0b',
            },
          ]
        : [];

    // Sample 40 normalized points for the 3D Oscilloscope screen
    const ySpan = Math.max(yMax - yMin, 1e-4);
    const scopeSamples: number[] = [];
    for (let k = 0; k < 40; k++) {
      const tk = (k / 39) * maxSimTimeMs;
      const yk = interpolateY(series, tk);
      scopeSamples.push(Math.max(0, Math.min(1, (yk - yMin) / ySpan)));
    }

    const uCNoisy =
      uCCur * (1 + deterministicNoise(tClampedMs * 0.23 + R, noiseScale));

    const readouts: LiveReadout[] = [
      {
        label: 'التوتر بين طرفي المكثفة u_C',
        symbol: 'u_C',
        value: Math.max(0, uCNoisy),
        unit: 'V',
        decimals: 2,
        emphasis: 'primary',
      },
      {
        label: 'التوتر بين طرفي الناقل الأومي u_R',
        symbol: 'u_R',
        value: uRCur,
        unit: 'V',
        decimals: 2,
      },
      {
        label: 'شدة التيار اللحظية i(t)',
        symbol: 'i',
        value: iCurMa,
        unit: 'mA',
        decimals: 2,
        emphasis: 'secondary',
      },
      {
        label: 'ثابت الزمن τ = R·C',
        symbol: 'τ',
        value: tauMs,
        unit: 'ms',
        decimals: 2,
        emphasis: 'secondary',
      },
      {
        label: 'الشحنة الكهربائية q(t)',
        symbol: 'q',
        value: C * uCCur * 1e6,
        unit: 'μC',
        decimals: 1,
      },
      {
        label: 'الطاقة المخزنة E_c(t)',
        symbol: 'E_c',
        value: energyCurMj,
        unit: 'mJ',
        decimals: 3,
        emphasis: 'primary',
      },
    ];

    const switchLabel =
      switchPos === 1
        ? 'الموضع 1: شحن المكثفة'
        : switchPos === 0
          ? 'الموضع 0: دارة مفتوحة'
          : 'الموضع 2: تفريغ المكثفة';

    const equations: EquationRow[] = [
      {
        title:
          switchPos === 1
            ? 'المعادلة التفاضلية لشحن المكثفة (قانون جمع التوترات u_C + u_R = E)'
            : switchPos === 2
              ? 'المعادلة التفاضلية لتفريغ المكثفة (u_C + u_R = 0)'
              : 'حالة الدارة المفتوحة (الموضع 0 للبادلة K)',
        symbolic:
          switchPos === 1
            ? 'du_C/dt + (1/RC)·u_C = E/(RC)   ⇒   u_C(t) = E·(1 − e^(−t/τ))'
            : switchPos === 2
              ? 'du_C/dt + (1/RC)·u_C = 0   ⇒   u_C(t) = E·e^(−t/τ)'
              : 'i(t) = 0  |  u_R = 0  |  q(t) = C·u_C = Cte',
        substituted: `R = ${R} Ω | C = ${C_uF} μF | τ = R·C = ${tauMs.toFixed(2)} ms | I₀ = E/R = ${iMaxMa.toFixed(1)} mA`,
      },
      {
        title: 'شدة التيار اللحظية وتوتر الناقل الأومي',
        symbolic: 'i(t) = C·(du_C/dt)   |   u_R(t) = R·i(t)',
        substituted: `عند t = ${tClampedMs.toFixed(1)} ms: u_C = ${uCCur.toFixed(2)} V | u_R = ${uRCur.toFixed(2)} V | i = ${iCurMa.toFixed(2)} mA`,
      },
      {
        title: 'الطاقة الكهربائية المخزنة في المكثفة',
        symbolic: 'E_c(t) = ½·C·u_C(t)²   |   E_c(max) = ½·C·E²',
        substituted: `E_c(t) = ${energyCurMj.toFixed(3)} mJ  من أصل  E_c(max) = ${maxEnergyMj.toFixed(3)} mJ`,
      },
    ];

    return {
      unitId: '3as-u3-rc-rl',
      circuitType,
      switchPos,
      activeCurveKey: activeCurve.key,
      availableCurves,
      tauMs,
      storedEnergyMj: energyCurMj,
      maxEnergyMj,
      maxSimTimeMs,
      currentX: tClampedMs,
      currentY,
      xMin: 0,
      xMax: maxSimTimeMs,
      yMin,
      yMax,
      series,
      asymptoteY,
      asymptoteLabel,
      markers,
      readouts,
      equations,
      examExpectedValue: tauMs,
      examChallengePrompt:
        'استعمل المماس عند t = 0 وتقاطعه مع المقارب الأفقي لتحديد ثابت الزمن τ (بوحدة ms):',
      examMetricUnit: 'ms',
      scopeSamples,
      summaryBadges: [
        { label: 'وضعية البادلة K', value: switchLabel, accent: 'amber' },
        { label: 'ثابت الزمن τ', value: `${tauMs.toFixed(2)} ms`, accent: 'sky' },
        { label: 'الطاقة المخزنة E_c', value: `${energyCurMj.toFixed(2)} mJ`, accent: 'emerald' },
        { label: 'التيار i(t)', value: `${iCurMa.toFixed(1)} mA`, accent: 'rose' },
      ],
      visualState: {
        isRL: 0,
        switchPos,
        chargeRatio: Math.max(0, Math.min(1, uCCur / Math.max(E, 1e-4))),
        currentNorm: Math.max(-1, Math.min(1, iCurMa / Math.max(iMaxMa, 1e-4))),
        tProgress: tClampedMs / maxSimTimeMs,
        uCCur,
        uRCur,
        iCurMa,
        tauMs,
        energyMj: energyCurMj,
        emf: E,
        R,
        C_uF,
        activeCurveIdx:
          activeCurve.key === 'uMain'
            ? 0
            : activeCurve.key === 'uR'
              ? 1
              : activeCurve.key === 'i'
                ? 2
                : 3,
      },
    };
  }

  // =========================================================================
  // RL DIPOLE (Coil with inductance L and internal resistance r)
  // =========================================================================
  const L_mH = params.u3_L ?? 400;
  const rInt = params.u3_rInt ?? 20;
  const L = L_mH * 1e-3;
  const rTot = Math.max(1, R + rInt);
  const tauSec = L / rTot;
  const tauMs = tauSec * 1000;
  const iSteadyA = E / rTot;
  const iSteadyMa = iSteadyA * 1000;
  const maxSimTimeMs = Math.max(10, +(tauMs * 5.2).toFixed(1));
  const tClampedMs = Math.max(0, Math.min(maxSimTimeMs, simTimeMs));
  const tEndSec = maxSimTimeMs / 1000;

  const { uBSeries, uRSeries, iSeries, energySeries } = memoizeTrajectory(
    `u3-rl|${switchPos}|${E}|${R}|${L_mH}|${rInt}|${maxSimTimeMs}`,
    () => {
      const steps = 160;
      const dtSec = tEndSec / steps;
      const i0 = switchPos === 2 ? iSteadyA : 0;
      const traj = integrateRK4(0, tEndSec, [i0], dtSec, (_t, y) => {
        if (switchPos === 0) return [0];
        if (switchPos === 1) return [(E - rTot * y[0]) / L];
        return [(-rTot * y[0]) / L];
      });
      const uBs: DataPoint[] = [];
      const uRs: DataPoint[] = [];
      const is: DataPoint[] = [];
      const es: DataPoint[] = [];
      for (const pt of traj) {
        const tMs = pt.t * 1000;
        const iA = switchPos === 0 ? 0 : Math.max(0, pt.y[0]);
        const uR = R * iA;
        const uB = switchPos === 0 ? 0 : switchPos === 1 ? E - uR : -uR;
        const eMj = 0.5 * L * iA * iA * 1000;
        uBs.push({ x: tMs, y: uB });
        uRs.push({ x: tMs, y: uR });
        is.push({ x: tMs, y: iA * 1000 });
        es.push({ x: tMs, y: eMj });
      }
      return {
        uBSeries: uBs,
        uRSeries: uRs,
        iSeries: is,
        energySeries: es,
      };
    },
  );

  const uBCur = interpolateY(uBSeries, tClampedMs);
  const uRCur = interpolateY(uRSeries, tClampedMs);
  const iCurMa = interpolateY(iSeries, tClampedMs);
  const energyCurMj = interpolateY(energySeries, tClampedMs);
  const maxEnergyMj = 0.5 * L * iSteadyA * iSteadyA * 1000;

  const availableCurves: Unit3CurveOption[] = [
    {
      key: 'i',
      label: 'i(t)',
      yAxisLabel: 'شدة التيار i(t)',
      yAxisUnit: 'mA',
      slopeLabel: 'معدل تغير التيار di/dt',
      slopeUnit: 'mA/ms',
    },
    {
      key: 'uR',
      label: 'u_R(t)',
      yAxisLabel: 'التوتر u_R(t) = R·i',
      yAxisUnit: 'V',
      slopeLabel: 'du_R/dt',
      slopeUnit: 'V/ms',
    },
    {
      key: 'uMain',
      label: 'u_b(t)',
      yAxisLabel: 'التوتر بين طرفي الوشيعة u_b',
      yAxisUnit: 'V',
      slopeLabel: 'du_b/dt',
      slopeUnit: 'V/ms',
    },
    {
      key: 'energy',
      label: 'E_L(t)',
      yAxisLabel: 'الطاقة المغناطيسية المخزنة E_L',
      yAxisUnit: 'mJ',
      slopeLabel: 'الاستطاعة اللحظية',
      slopeUnit: 'mW',
    },
  ];

  const activeCurve =
    availableCurves.find((c) => c.key === requestedCurve) ?? availableCurves[0];

  let series = iSeries;
  let currentY = iCurMa;
  let yMin = 0;
  let yMax = Math.max(iSteadyMa * 1.18, 10);
  let asymptoteY: number | undefined = switchPos === 1 ? iSteadyMa : 0;
  let asymptoteLabel: string | undefined =
    switchPos === 1 ? `I₀ = ${iSteadyMa.toFixed(1)} mA` : 'i = 0 mA';

  if (activeCurve.key === 'uR') {
    const uRMax = R * iSteadyA;
    series = uRSeries;
    currentY = uRCur;
    yMin = 0;
    yMax = Math.max(uRMax * 1.18, 1);
    asymptoteY = switchPos === 1 ? uRMax : 0;
    asymptoteLabel =
      switchPos === 1 ? `R·I₀ = ${uRMax.toFixed(2)} V` : 'u_R = 0 V';
  } else if (activeCurve.key === 'uMain') {
    const uBSteady = rInt * iSteadyA;
    series = uBSeries;
    currentY = uBCur;
    yMin = switchPos === 2 ? -R * iSteadyA * 1.15 : 0;
    yMax = Math.max(E * 1.15, 2);
    asymptoteY = switchPos === 1 ? uBSteady : 0;
    asymptoteLabel =
      switchPos === 1 ? `r·I₀ = ${uBSteady.toFixed(2)} V` : 'u_b = 0 V';
  } else if (activeCurve.key === 'energy') {
    series = energySeries;
    currentY = energyCurMj;
    yMin = 0;
    yMax = Math.max(maxEnergyMj * 1.18, 0.1);
    asymptoteY = switchPos === 1 ? maxEnergyMj : 0;
    asymptoteLabel =
      switchPos === 1 ? `E_L(max) = ${maxEnergyMj.toFixed(2)} mJ` : 'E_L = 0 mJ';
  }

  const markers: ChartMarker[] =
    switchPos !== 0
      ? [
          {
            x: tauMs,
            y: interpolateY(series, tauMs),
            label: `τ = ${tauMs.toFixed(2)} ms`,
            color: '#f59e0b',
          },
        ]
      : [];

  const ySpan = Math.max(yMax - yMin, 1e-4);
  const scopeSamples: number[] = [];
  for (let k = 0; k < 40; k++) {
    const tk = (k / 39) * maxSimTimeMs;
    const yk = interpolateY(series, tk);
    scopeSamples.push(Math.max(0, Math.min(1, (yk - yMin) / ySpan)));
  }

  const iNoisy = Math.max(
    0,
    iCurMa * (1 + deterministicNoise(tClampedMs * 0.31 + L_mH, noiseScale)),
  );

  const readouts: LiveReadout[] = [
    {
      label: 'شدة التيار اللحظية i(t)',
      symbol: 'i',
      value: iNoisy,
      unit: 'mA',
      decimals: 2,
      emphasis: 'primary',
    },
    {
      label: 'التوتر بين طرفي الوشيعة u_b',
      symbol: 'u_b',
      value: uBCur,
      unit: 'V',
      decimals: 2,
    },
    {
      label: 'التوتر بين طرفي المقاومة u_R',
      symbol: 'u_R',
      value: uRCur,
      unit: 'V',
      decimals: 2,
    },
    {
      label: 'ثابت الزمن τ = L / (R+r)',
      symbol: 'τ',
      value: tauMs,
      unit: 'ms',
      decimals: 2,
      emphasis: 'secondary',
    },
    {
      label: 'شدة التيار الأعظمية I₀',
      symbol: 'I₀',
      value: iSteadyMa,
      unit: 'mA',
      decimals: 1,
    },
    {
      label: 'الطاقة المغناطيسية E_L(t)',
      symbol: 'E_L',
      value: energyCurMj,
      unit: 'mJ',
      decimals: 3,
      emphasis: 'primary',
    },
  ];

  const switchLabel =
    switchPos === 1
      ? 'الموضع 1: إقامة التيار'
      : switchPos === 0
        ? 'الموضع 0: دارة مفتوحة'
        : 'الموضع 2: انقطاع التيار';

  const equations: EquationRow[] = [
    {
      title:
        switchPos === 1
          ? 'المعادلة التفاضلية لإقامة التيار في الوشيعة (u_b + u_R = E)'
          : switchPos === 2
            ? 'المعادلة التفاضلية لانقطاع التيار (u_b + u_R = 0 عبر صمام التفريغ)'
            : 'دارة مفتوحة (الموضع 0 للبادلة K)',
      symbolic:
        switchPos === 1
          ? 'di/dt + ((R+r)/L)·i = E/L   ⇒   i(t) = I₀·(1 − e^(−t/τ))'
          : switchPos === 2
            ? 'di/dt + ((R+r)/L)·i = 0   ⇒   i(t) = I₀·e^(−t/τ)'
            : 'i(t) = 0  |  u_b = 0  |  E_L = 0',
      substituted: `L = ${L_mH} mH | R+r = ${rTot} Ω | τ = L/(R+r) = ${tauMs.toFixed(2)} ms | I₀ = ${iSteadyMa.toFixed(1)} mA`,
    },
    {
      title: 'توتر الوشيعة الحقيقية (L, r) والنظام الدائم',
      symbolic: 'u_b(t) = L·(di/dt) + r·i(t)   |   في النظام الدائم: u_b = r·I₀',
      substituted: `عند t = ${tClampedMs.toFixed(1)} ms: u_b = ${uBCur.toFixed(2)} V | u_R = ${uRCur.toFixed(2)} V`,
    },
    {
      title: 'الطاقة المغناطيسية المخزنة في الوشيعة',
      symbolic: 'E_L(t) = ½·L·i(t)²   |   E_L(max) = ½·L·I₀²',
      substituted: `E_L(t) = ${energyCurMj.toFixed(3)} mJ  من أصل  E_L(max) = ${maxEnergyMj.toFixed(3)} mJ`,
    },
  ];

  return {
    unitId: '3as-u3-rc-rl',
    circuitType,
    switchPos,
    activeCurveKey: activeCurve.key,
    availableCurves,
    tauMs,
    storedEnergyMj: energyCurMj,
    maxEnergyMj,
    maxSimTimeMs,
    currentX: tClampedMs,
    currentY,
    xMin: 0,
    xMax: maxSimTimeMs,
    yMin,
    yMax,
    series,
    asymptoteY,
    asymptoteLabel,
    markers,
    readouts,
    equations,
    examExpectedValue: tauMs,
    examChallengePrompt:
      'استنتج ثابت الزمن τ = L/(R+r) من تقاطع المماس عند t = 0 مع المقارب الأفقي (بوحدة ms):',
    examMetricUnit: 'ms',
    scopeSamples,
    summaryBadges: [
      { label: 'وضعية البادلة K', value: switchLabel, accent: 'amber' },
      { label: 'ثابت الزمن τ', value: `${tauMs.toFixed(2)} ms`, accent: 'sky' },
      { label: 'الطاقة المغناطيسية E_L', value: `${energyCurMj.toFixed(2)} mJ`, accent: 'emerald' },
      { label: 'التيار i(t)', value: `${iCurMa.toFixed(1)} mA`, accent: 'rose' },
    ],
    visualState: {
      isRL: 1,
      switchPos,
      chargeRatio: Math.max(0, Math.min(1, iCurMa / Math.max(iSteadyMa, 1e-4))),
      currentNorm: Math.max(0, Math.min(1, iCurMa / Math.max(iSteadyMa, 1e-4))),
      tProgress: tClampedMs / maxSimTimeMs,
      uCCur: uBCur,
      uRCur,
      iCurMa,
      tauMs,
      energyMj: energyCurMj,
      emf: E,
      R,
      L_mH,
      rInt,
      activeCurveIdx:
        activeCurve.key === 'uMain'
          ? 0
          : activeCurve.key === 'uR'
            ? 1
            : activeCurve.key === 'i'
              ? 2
              : 3,
    },
  };
}

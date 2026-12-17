import { PRECISION_CONFIG, PrecisionTier } from '../data/curriculum';
import { DataPoint, integrateRK4, interpolateY, memoizeTrajectory } from './rk4';
import {
  ChartMarker,
  EquationRow,
  LiveReadout,
  SimulationSnapshot,
} from './simulationEngine';

export type Unit5DecayMode = 'alpha' | 'beta_minus' | 'beta_plus';
export type Unit5CurveKey = 'N' | 'A' | 'lnN';

export interface IsotopePreset {
  mode: Unit5DecayMode;
  title: string;
  parentSymbol: string;
  daughterSymbol: string;
  emittedParticle: string;
  equation: string;
  zParent: number;
  aParent: number;
  zDaughter: number;
  aDaughter: number;
  particleColorHex: number;
  particleColorCss: string;
  mechanismNote: string;
}

export const UNIT5_ISOTOPES: Record<Unit5DecayMode, IsotopePreset> = {
  alpha: {
    mode: 'alpha',
    title: 'إشعاع ألفا α (⁴₂He)',
    parentSymbol: '²²⁶₈₈Ra',
    daughterSymbol: '²²²₈₆Rn',
    emittedParticle: '⁴₂He (α)',
    equation: '²²⁶₈₈Ra  →  ²²²₈₆Rn + ⁴₂He',
    zParent: 88,
    aParent: 226,
    zDaughter: 86,
    aDaughter: 222,
    particleColorHex: 0xf59e0b,
    particleColorCss: '#f59e0b',
    mechanismNote: 'نواة ثقيلة غير مستقرة تبعث نواة الهيليوم ⁴₂He (بروتونان + نيوترونان).',
  },
  beta_minus: {
    mode: 'beta_minus',
    title: 'إشعاع بيتا سالب β⁻ (⁰₋₁e)',
    parentSymbol: '¹⁴₆C',
    daughterSymbol: '¹⁴₇N',
    emittedParticle: '⁰₋₁e (β⁻)',
    equation: '¹⁴₆C  →  ¹⁴₇N + ⁰₋₁e + ν̄',
    zParent: 6,
    aParent: 14,
    zDaughter: 7,
    aDaughter: 14,
    particleColorHex: 0x38bdf8,
    particleColorCss: '#38bdf8',
    mechanismNote: 'تحوّل نيوترون إلى بروتون داخل النواة مع انبعاث إلكترون: ¹₀n → ¹₁p + ⁰₋₁e.',
  },
  beta_plus: {
    mode: 'beta_plus',
    title: 'إشعاع بيتا موجب β⁺ (⁰₊₁e)',
    parentSymbol: '¹⁸₉F',
    daughterSymbol: '¹⁸₈O',
    emittedParticle: '⁰₊₁e (β⁺)',
    equation: '¹⁸₉F  →  ¹⁸₈O + ⁰₊₁e + ν',
    zParent: 9,
    aParent: 18,
    zDaughter: 8,
    aDaughter: 18,
    particleColorHex: 0xf43f5e,
    particleColorCss: '#f43f5e',
    mechanismNote: 'تحوّل بروتون إلى نيوترون داخل النواة مع انبعاث بوزيتون: ¹₁p → ¹₀n + ⁰₊₁e.',
  },
};

export interface Unit5ParamDef {
  key: string;
  label: string;
  symbol: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
}

export interface Unit5ExtendedSnapshot extends SimulationSnapshot {
  decayMode: Unit5DecayMode;
  isotope: IsotopePreset;
  activeCurveKey: Unit5CurveKey;
  availableCurves: {
    key: Unit5CurveKey;
    label: string;
    yAxisLabel: string;
    yAxisUnit: string;
    slopeLabel: string;
    slopeUnit: string;
  }[];
  tHalf: number;
  tau: number;
  lambda: number;
  geigerCps: number;
  geigerClickPulse: number;
  maxSimTime: number;
  examChallengePrompt: string;
  examMetricUnit: string;
  summaryBadges: {
    label: string;
    value: string;
    accent: 'sky' | 'amber' | 'emerald' | 'rose';
  }[];
}

export const UNIT5_PARAMS: Unit5ParamDef[] = [
  {
    key: 'u5_n0',
    label: 'عدد الأنوية الابتدائية N₀ (×10⁶)',
    symbol: 'N₀',
    unit: '×10⁶',
    min: 1,
    max: 20,
    step: 0.5,
    defaultValue: 10,
  },
  {
    key: 'u5_tHalf',
    label: 'زمن نصف العمر',
    symbol: 't₁/₂',
    unit: 's',
    min: 2,
    max: 24,
    step: 1,
    defaultValue: 8,
  },
];

export function getDefaultUnit5Params(): Record<string, number> {
  return {
    u5_n0: 10,
    u5_tHalf: 8,
  };
}

/**
 * Deterministic Poisson-like pseudo-random fluctuation for realistic Geiger-Müller counter ticks.
 */
function geigerFluctuation(t: number, meanCps: number): { cps: number; pulse: number } {
  const bucket = Math.floor(t * 8);
  const hash = Math.sin(bucket * 127.1 + 311.7) * 43758.5453;
  const u1 = hash - Math.floor(hash);
  const hash2 = Math.sin(bucket * 269.5 + 183.3) * 43758.5453;
  const u2 = hash2 - Math.floor(hash2);
  // Box-Muller approximate Gaussian around meanCps with sigma = sqrt(meanCps)
  const z = Math.sqrt(-2 * Math.log(Math.max(u1, 1e-4))) * Math.cos(2 * Math.PI * u2);
  const sigma = Math.sqrt(Math.max(meanCps, 1));
  const cps = Math.max(0, Math.round(meanCps + z * sigma * 0.75));
  const pulse = u1 < Math.min(0.92, meanCps / 160) ? 1 : 0;
  return { cps, pulse };
}

/**
 * Pure RK4 Nuclear Decay solver for 3AS Unit 5 (α, β-, β+ decay + stochastic Geiger counter).
 */
export function computeUnit5Simulation(
  decayMode: Unit5DecayMode,
  params: Record<string, number>,
  simTime: number,
  precisionTier: PrecisionTier,
  requestedCurve: Unit5CurveKey,
): Unit5ExtendedSnapshot {
  const noiseScale = PRECISION_CONFIG[precisionTier].noiseAmplitude;
  const isotope = UNIT5_ISOTOPES[decayMode];
  const n0 = params.u5_n0 ?? 10; // in 10^6 nuclei
  const tHalf = params.u5_tHalf ?? 8; // s
  const lambda = Math.LN2 / tHalf;
  const tau = 1 / lambda;
  const maxSimTime = Math.max(20, +(tHalf * 5).toFixed(1));
  const tClamped = Math.max(0, Math.min(maxSimTime, simTime));

  // RK4 integration of dN/dt = -lambda * N (memoized per parameter set)
  const { nSeries, aSeries, lnSeries } = memoizeTrajectory(
    `u5|${n0}|${tHalf}|${maxSimTime}`,
    () => {
      const steps = 160;
      const dt = maxSimTime / steps;
      const traj = integrateRK4(0, maxSimTime, [n0], dt, (_t, y) => [-lambda * y[0]]);
      const ns: DataPoint[] = [];
      const as: DataPoint[] = [];
      const lns: DataPoint[] = [];
      for (const pt of traj) {
        const N = Math.max(1e-6, pt.y[0]);
        const A = lambda * N; // MBq (since N is in 10^6 and lambda in s^-1)
        ns.push({ x: pt.t, y: N });
        as.push({ x: pt.t, y: A });
        lns.push({ x: pt.t, y: Math.log(N / n0) });
      }
      return { nSeries: ns, aSeries: as, lnSeries: lns };
    },
  );

  const nCur = interpolateY(nSeries, tClamped);
  const aCur = interpolateY(aSeries, tClamped);
  const a0 = lambda * n0;
  const remainingRatio = nCur / Math.max(n0, 1e-6);

  // Realistic stochastic Geiger-Müller counter scaled to laboratory CPS (~180 CPS at N0=10)
  const meanCps = aCur * 180;
  const geiger = geigerFluctuation(tClamped, meanCps);
  const aNoisy = Math.max(
    0,
    aCur * (1 + (geiger.cps - meanCps) / Math.max(meanCps, 20) * (noiseScale * 14)),
  );

  const availableCurves = [
    {
      key: 'N' as const,
      label: 'N(t)',
      yAxisLabel: 'عدد الأنوية المتبقية N(t)',
      yAxisUnit: '×10⁶',
      slopeLabel: 'معدل التفكك dN/dt = −A',
      slopeUnit: '×10⁶ s⁻¹',
    },
    {
      key: 'A' as const,
      label: 'A(t)',
      yAxisLabel: 'النشاط الإشعاعي A(t)',
      yAxisUnit: 'MBq',
      slopeLabel: 'معدل تغير النشاط dA/dt',
      slopeUnit: 'MBq/s',
    },
    {
      key: 'lnN' as const,
      label: 'ln(N/N₀)',
      yAxisLabel: 'اللوغاريتم ln(N/N₀)',
      yAxisUnit: '',
      slopeLabel: 'الميل (−λ)',
      slopeUnit: 's⁻¹',
    },
  ];

  const activeCurveKey: Unit5CurveKey =
    requestedCurve === 'A' || requestedCurve === 'lnN' ? requestedCurve : 'N';

  let series = nSeries;
  let currentY = nCur;
  let yMin = 0;
  let yMax = n0 * 1.15;
  let asymptoteY: number | undefined = 0;
  let asymptoteLabel: string | undefined = 'N = 0 (تفكك كلي)';
  let markers: ChartMarker[] = [
    {
      x: tHalf,
      y: n0 / 2,
      label: `t₁/₂ = ${tHalf.toFixed(1)} s (N₀/2)`,
      color: '#f59e0b',
    },
    {
      x: tau,
      y: n0 / Math.E,
      label: `τ = ${tau.toFixed(2)} s (0.37 N₀)`,
      color: '#10b981',
    },
  ];

  if (activeCurveKey === 'A') {
    series = aSeries;
    currentY = aCur;
    yMin = 0;
    yMax = Math.max(a0 * 1.18, 0.2);
    asymptoteY = 0;
    asymptoteLabel = 'A = 0 MBq';
    markers = [
      {
        x: tHalf,
        y: a0 / 2,
        label: `t₁/₂ = ${tHalf.toFixed(1)} s (A₀/2)`,
        color: '#f59e0b',
      },
      {
        x: tau,
        y: a0 / Math.E,
        label: `τ = ${tau.toFixed(2)} s`,
        color: '#10b981',
      },
    ];
  } else if (activeCurveKey === 'lnN') {
    series = lnSeries;
    currentY = Math.log(Math.max(remainingRatio, 1e-6));
    yMin = Math.min(-lambda * maxSimTime * 1.08, -1);
    yMax = 0.2;
    asymptoteY = undefined;
    asymptoteLabel = undefined;
    markers = [
      {
        x: tHalf,
        y: -Math.LN2,
        label: `t₁/₂ (−ln 2)`,
        color: '#f59e0b',
      },
    ];
  }

  const readouts: LiveReadout[] = [
    {
      label: 'الأنوية المتبقية N(t)',
      symbol: 'N',
      value: nCur,
      unit: '×10⁶',
      decimals: 2,
      emphasis: 'primary',
    },
    {
      label: 'النشاط الإشعاعي A(t)',
      symbol: 'A',
      value: aNoisy,
      unit: 'MBq',
      decimals: 3,
      emphasis: 'secondary',
    },
    {
      label: 'عداد غايغر العشوائي (نبضات/ثا)',
      symbol: 'CPS',
      value: geiger.cps,
      unit: 'Bq*',
      decimals: 0,
      emphasis: 'warning',
    },
    {
      label: 'زمن نصف العمر t₁/₂',
      symbol: 't₁/₂',
      value: tHalf,
      unit: 's',
      decimals: 2,
      emphasis: 'secondary',
    },
    {
      label: 'ثابت الزمن النووي τ = 1/λ',
      symbol: 'τ',
      value: tau,
      unit: 's',
      decimals: 2,
    },
    {
      label: 'ثابت التفكك الإشعاعي λ',
      symbol: 'λ',
      value: lambda,
      unit: 's⁻¹',
      decimals: 4,
    },
  ];

  const equations: EquationRow[] = [
    {
      title: `معادلة التفكك النووي وفق قانوني صودي للانحفاظ (${isotope.title})`,
      symbolic: isotope.equation,
      substituted: `انحفاظ العدد الكتلي A: ${isotope.aParent} = ${isotope.aDaughter} + ${isotope.aParent - isotope.aDaughter}  |  انحفاظ الشحنة Z: ${isotope.zParent} = ${isotope.zDaughter} + ${isotope.zParent - isotope.zDaughter}`,
    },
    {
      title: 'قانون التناقص الإشعاعي والنشاط الإشعاعي A(t)',
      symbolic: 'N(t) = N₀·e^(−λt)   |   A(t) = −dN/dt = λ·N(t) = A₀·e^(−λt)',
      substituted: `λ = ln(2)/t₁/₂ = ${lambda.toFixed(4)} s⁻¹ | A₀ = ${a0.toFixed(3)} MBq | N(${tClamped.toFixed(1)}s) = ${nCur.toFixed(2)}×10⁶`,
    },
    {
      title: 'العلاقة بين زمن نصف العمر t₁/₂ وثابت الزمن τ',
      symbolic: 't₁/₂ = ln(2) / λ = τ · ln(2)   |   عند t = τ: N(τ) = 0.37·N₀',
      substituted: `t₁/₂ = ${tHalf.toFixed(2)} s  |  τ = ${tau.toFixed(2)} s  |  المتفككة N_d(t) = ${(n0 - nCur).toFixed(2)}×10⁶`,
    },
  ];

  return {
    unitId: '3as-u5-nuclear',
    decayMode,
    isotope,
    activeCurveKey,
    availableCurves,
    tHalf,
    tau,
    lambda,
    geigerCps: geiger.cps,
    geigerClickPulse: geiger.pulse,
    maxSimTime,
    currentX: tClamped,
    currentY,
    xMin: 0,
    xMax: maxSimTime,
    yMin,
    yMax,
    series,
    asymptoteY,
    asymptoteLabel,
    markers,
    readouts,
    equations,
    examExpectedValue: tHalf,
    examChallengePrompt:
      'استنتج زمن نصف العمر t₁/₂ (بوحدة s) من منحنى التناقص N(t) عند بلوغ N₀/2:',
    examMetricUnit: 's',
    summaryBadges: [
      { label: 'نوع التفكك', value: isotope.emittedParticle, accent: 'amber' },
      { label: 'المتبقي N/N₀', value: `${(remainingRatio * 100).toFixed(1)}%`, accent: 'sky' },
      { label: 'عداد غايغر', value: `${geiger.cps} CPS`, accent: 'rose' },
      { label: 'زمن نصف العمر', value: `${tHalf.toFixed(1)} s`, accent: 'emerald' },
    ],
    visualState: {
      decayModeIdx:
        decayMode === 'alpha' ? 0 : decayMode === 'beta_minus' ? 1 : 2,
      remainingRatio,
      activityNorm: Math.min(1, aCur / Math.max(a0, 1e-4)),
      geigerCps: geiger.cps,
      geigerPulse: geiger.pulse,
      nCur,
      aCur,
      tHalf,
      tCur: tClamped,
    },
  };
}

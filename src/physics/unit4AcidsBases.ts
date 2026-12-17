import { PRECISION_CONFIG, PrecisionTier } from '../data/curriculum';
import { DataPoint, deterministicNoise, interpolateY, memoizeTrajectory } from './rk4';
import {
  ChartMarker,
  EquationRow,
  LiveReadout,
  ProgressTableData,
  SimulationSnapshot,
  solveWeakAcidStrongBasePH,
} from './simulationEngine';

export type Unit4TitrationMode = 'acid_by_base' | 'base_by_acid';
export type Unit4IndicatorKey = 'phenolphthalein' | 'bbt' | 'methyl_orange';
export type Unit4CurveKey = 'ph' | 'deriv';

export interface IndicatorSpec {
  key: Unit4IndicatorKey;
  arabicName: string;
  pHLow: number;
  pHHigh: number;
  acidHex: number;
  midHex: number;
  baseHex: number;
  acidColorName: string;
  midColorName: string;
  baseColorName: string;
}

export const INDICATORS_MAP: Record<Unit4IndicatorKey, IndicatorSpec> = {
  phenolphthalein: {
    key: 'phenolphthalein',
    arabicName: 'الفينولفتالين (8.2 – 10.0)',
    pHLow: 8.2,
    pHHigh: 10.0,
    acidHex: 0xeef5f8,
    midHex: 0xf4a9c9,
    baseHex: 0xc22570,
    acidColorName: 'عديم اللون (وسط حمضي/معتدل)',
    midColorName: 'وردي باهت (مجال التغير اللوني)',
    baseColorName: 'وردي بنفسجي داكن (وسط أساسي)',
  },
  bbt: {
    key: 'bbt',
    arabicName: 'أزرق البروموتيمول BBT (6.0 – 7.6)',
    pHLow: 6.0,
    pHHigh: 7.6,
    acidHex: 0xeab308,
    midHex: 0x2e9e5b,
    baseHex: 0x2458b8,
    acidColorName: 'أصفر (وسط حمضي pH < 6.0)',
    midColorName: 'أخضر (مجال التغير اللوني)',
    baseColorName: 'أزرق (وسط أساسي pH > 7.6)',
  },
  methyl_orange: {
    key: 'methyl_orange',
    arabicName: 'الهليانتين (3.1 – 4.4)',
    pHLow: 3.1,
    pHHigh: 4.4,
    acidHex: 0xd13838,
    midHex: 0xe07a24,
    baseHex: 0xeab308,
    acidColorName: 'أحمر (وسط حمضي قوي pH < 3.1)',
    midColorName: 'برتقالي (مجال التغير اللوني)',
    baseColorName: 'أصفر (وسط pH > 4.4)',
  },
};

export interface IndicatorColorEval {
  hex: number;
  cssHex: string;
  arabicName: string;
  suitableForEquivalence: boolean;
}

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

export function evaluateIndicatorColor(
  pH: number,
  indicatorKey: Unit4IndicatorKey,
  pHEquiv: number,
): IndicatorColorEval {
  const ind = INDICATORS_MAP[indicatorKey];
  const suitableForEquivalence =
    pHEquiv >= ind.pHLow - 0.6 && pHEquiv <= ind.pHHigh + 0.6;

  let hex: number;
  let arabicName: string;

  if (pH <= ind.pHLow) {
    hex = ind.acidHex;
    arabicName = ind.acidColorName;
  } else if (pH >= ind.pHHigh) {
    hex = ind.baseHex;
    arabicName = ind.baseColorName;
  } else {
    const mid = (ind.pHLow + ind.pHHigh) / 2;
    if (pH < mid) {
      hex = lerpHexColor(
        ind.acidHex,
        ind.midHex,
        (pH - ind.pHLow) / (mid - ind.pHLow),
      );
    } else {
      hex = lerpHexColor(
        ind.midHex,
        ind.baseHex,
        (pH - mid) / (ind.pHHigh - mid),
      );
    }
    arabicName = ind.midColorName;
  }

  return {
    hex,
    cssHex: `#${hex.toString(16).padStart(6, '0')}`,
    arabicName,
    suitableForEquivalence,
  };
}

/**
 * Exact weak-base (NH3, pKa of conjugate acid NH4+) + strong-acid (HCl) pH via charge balance bisection.
 * Charge balance: [H3O+] + [BH+] = [OH-] + [Cl-]
 * where [BH+] = Cb_eff * [H+] / ([H+] + Ka), [Cl-] = Ca_eff.
 */
export function solveWeakBaseStrongAcidPH(
  cb: number,
  vbMl: number,
  ca: number,
  vaMl: number,
  pka: number,
): number {
  const Kw = 1e-14;
  const Ka = Math.pow(10, -pka);
  const vTot = Math.max(vbMl + vaMl, 1e-6);
  const cbEff = (cb * vbMl) / vTot;
  const caEff = (ca * vaMl) / vTot;

  // f(pH) = H + cbEff * H/(H + Ka) - Kw/H - caEff = 0
  // Strictly decreasing in pH
  const f = (pH: number) => {
    const H = Math.pow(10, -pH);
    return H + (cbEff * H) / (H + Ka) - Kw / H - caEff;
  };

  let lo = 0.5;
  let hi = 13.8;
  for (let i = 0; i < 48; i++) {
    const mid = 0.5 * (lo + hi);
    if (f(mid) > 0) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

export interface Unit4ParamDef {
  key: string;
  label: string;
  symbol: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
}

export interface Unit4ExtendedSnapshot extends SimulationSnapshot {
  mode: Unit4TitrationMode;
  indicatorKey: Unit4IndicatorKey;
  activeCurveKey: Unit4CurveKey;
  availableCurves: {
    key: Unit4CurveKey;
    label: string;
    xAxisLabel: string;
    xAxisUnit: string;
    yAxisLabel: string;
    yAxisUnit: string;
    slopeLabel: string;
    slopeUnit: string;
  }[];
  indicatorColor: IndicatorColorEval;
  vEquivMl: number;
  pHEquiv: number;
  vHalfEquivMl: number;
  pKa: number;
  tauFInitial: number;
  maxVolumeMl: number;
  examChallengePrompt: string;
  examMetricUnit: string;
  summaryBadges: {
    label: string;
    value: string;
    accent: 'sky' | 'amber' | 'emerald' | 'rose';
  }[];
}

export const UNIT4_PARAMS: Record<Unit4TitrationMode, Unit4ParamDef[]> = {
  acid_by_base: [
    {
      key: 'u4_cAnalyte',
      label: 'تركيز الحمض الضعيف CH₃COOH',
      symbol: 'C_a',
      unit: 'mol/L',
      min: 0.04,
      max: 0.2,
      step: 0.01,
      defaultValue: 0.1,
    },
    {
      key: 'u4_vAnalyte',
      label: 'حجم الحمض المعاير',
      symbol: 'V_a',
      unit: 'mL',
      min: 10,
      max: 30,
      step: 5,
      defaultValue: 20,
    },
    {
      key: 'u4_cTitrant',
      label: 'تركيز الأساس القوي NaOH',
      symbol: 'C_b',
      unit: 'mol/L',
      min: 0.05,
      max: 0.25,
      step: 0.01,
      defaultValue: 0.1,
    },
    {
      key: 'u4_pKa',
      label: 'ثابت الحموضة pK_a للثنائية',
      symbol: 'pK_a',
      unit: '',
      min: 3.2,
      max: 6.5,
      step: 0.05,
      defaultValue: 4.75,
    },
  ],
  base_by_acid: [
    {
      key: 'u4_cAnalyte',
      label: 'تركيز الأساس الضعيف NH₃',
      symbol: 'C_b',
      unit: 'mol/L',
      min: 0.04,
      max: 0.2,
      step: 0.01,
      defaultValue: 0.1,
    },
    {
      key: 'u4_vAnalyte',
      label: 'حجم الأساس المعاير',
      symbol: 'V_b',
      unit: 'mL',
      min: 10,
      max: 30,
      step: 5,
      defaultValue: 20,
    },
    {
      key: 'u4_cTitrant',
      label: 'تركيز الحمض القوي HCl',
      symbol: 'C_a',
      unit: 'mol/L',
      min: 0.05,
      max: 0.25,
      step: 0.01,
      defaultValue: 0.1,
    },
    {
      key: 'u4_pKaBase',
      label: 'ثابت الحموضة pK_a (NH₄⁺/NH₃)',
      symbol: 'pK_a',
      unit: '',
      min: 7.5,
      max: 10.8,
      step: 0.05,
      defaultValue: 9.25,
    },
  ],
};

export function getDefaultUnit4Params(): Record<string, number> {
  return {
    u4_cAnalyte: 0.1,
    u4_vAnalyte: 20,
    u4_cTitrant: 0.1,
    u4_pKa: 4.75,
    u4_pKaBase: 9.25,
  };
}

/**
 * Pure exact acid-base titration engine for 3AS Unit 4.
 * Supports Weak Acid + Strong Base (pH = f(Vb)) AND Weak Base + Strong Acid (pH = f(Va)),
 * exact numerical derivative dpH/dV, colored indicators, and final advancement ratio tau_f.
 */
export function computeUnit4Simulation(
  mode: Unit4TitrationMode,
  indicatorKey: Unit4IndicatorKey,
  params: Record<string, number>,
  addedVolMl: number,
  precisionTier: PrecisionTier,
  requestedCurve: Unit4CurveKey,
): Unit4ExtendedSnapshot {
  const noiseScale = PRECISION_CONFIG[precisionTier].noiseAmplitude;
  const cAnalyte = params.u4_cAnalyte ?? 0.1;
  const vAnalyte = params.u4_vAnalyte ?? 20;
  const cTitrant = params.u4_cTitrant ?? 0.1;
  const pKa =
    mode === 'acid_by_base'
      ? (params.u4_pKa ?? 4.75)
      : (params.u4_pKaBase ?? 9.25);

  const vEquivMl = (cAnalyte * vAnalyte) / Math.max(cTitrant, 1e-4);
  const vHalfEquivMl = vEquivMl / 2;
  const maxVolumeMl = Math.max(30, Math.min(50, Math.ceil(vEquivMl * 1.75 / 5) * 5));
  const vClamped = Math.max(0, Math.min(maxVolumeMl, addedVolMl));

  const solvePH = (v: number) =>
    mode === 'acid_by_base'
      ? solveWeakAcidStrongBasePH(cAnalyte, vAnalyte, cTitrant, v, pKa)
      : solveWeakBaseStrongAcidPH(cAnalyte, vAnalyte, cTitrant, v, pKa);

  const curveKey = `u4|${mode}|${cAnalyte}|${vAnalyte}|${cTitrant}|${pKa}|${maxVolumeMl}`;
  const {
    pH0,
    pHEquiv,
    pHHalf,
    phSeries,
    derivSeries,
    derivScaledOverlay,
    maxDeriv,
  } = memoizeTrajectory(curveKey, () => {
    const ph0Val = solvePH(0);
    const phEqVal = solvePH(vEquivMl);
    const phHalfVal = solvePH(vHalfEquivMl);

    const steps = 160;
    const dv = maxVolumeMl / steps;
    const phArr: DataPoint[] = [];
    const derivArr: DataPoint[] = [];
    const derivOverlayArr: DataPoint[] = [];

    for (let i = 0; i <= steps; i++) {
      const v = i * dv;
      const ph = solvePH(v);
      phArr.push({ x: v, y: ph });
      const h = 0.08;
      const dph =
        (solvePH(Math.min(maxVolumeMl, v + h)) - solvePH(Math.max(0, v - h))) /
        (Math.min(maxVolumeMl, v + h) - Math.max(0, v - h));
      derivArr.push({ x: v, y: Math.abs(dph) });
    }

    const maxDerivVal = Math.max(
      1,
      derivArr.reduce((acc, p) => Math.max(acc, p.y), 0),
    );
    for (const pt of derivArr) {
      derivOverlayArr.push({
        x: pt.x,
        y: (pt.y / maxDerivVal) * 12.5,
      });
    }

    return {
      pH0: ph0Val,
      pHEquiv: phEqVal,
      pHHalf: phHalfVal,
      phSeries: phArr,
      derivSeries: derivArr,
      derivScaledOverlay: derivOverlayArr,
      maxDeriv: maxDerivVal,
    };
  });

  const pHCur = solvePH(vClamped);

  // Final advancement ratio tau_f of weak acid/base initial dissociation in water (< 1 proves equilibrium)
  const tauFInitial =
    mode === 'acid_by_base'
      ? Math.min(1, Math.pow(10, -pH0) / cAnalyte)
      : Math.min(1, Math.pow(10, pH0 - 14) / cAnalyte);

  const derivCur = interpolateY(derivSeries, vClamped);
  const pHNoisy = Math.max(
    0,
    Math.min(
      14,
      pHCur + deterministicNoise(vClamped * 3.1 + pKa, noiseScale) * 0.4,
    ),
  );

  const indicatorColor = evaluateIndicatorColor(pHCur, indicatorKey, pHEquiv);

  const xAxisSym = mode === 'acid_by_base' ? 'V_b' : 'V_a';
  const availableCurves = [
    {
      key: 'ph' as const,
      label: `pH = f(${xAxisSym})`,
      xAxisLabel:
        mode === 'acid_by_base' ? 'حجم الأساس المضاف V_b' : 'حجم الحمض المضاف V_a',
      xAxisUnit: 'mL',
      yAxisLabel: 'درجة الحموضة pH',
      yAxisUnit: 'pH',
      slopeLabel: `المشتقة dpH/d${xAxisSym}`,
      slopeUnit: 'mL⁻¹',
    },
    {
      key: 'deriv' as const,
      label: `المشتقة |dpH/d${xAxisSym}|`,
      xAxisLabel:
        mode === 'acid_by_base' ? 'حجم الأساس المضاف V_b' : 'حجم الحمض المضاف V_a',
      xAxisUnit: 'mL',
      yAxisLabel: `المشتقة |dpH/d${xAxisSym}|`,
      yAxisUnit: 'mL⁻¹',
      slopeLabel: 'معدل تغير المشتقة',
      slopeUnit: 'mL⁻²',
    },
  ];

  const activeCurveKey: Unit4CurveKey =
    requestedCurve === 'deriv' ? 'deriv' : 'ph';

  const series = activeCurveKey === 'ph' ? phSeries : derivSeries;
  const currentY = activeCurveKey === 'ph' ? pHCur : derivCur;
  const yMax = activeCurveKey === 'ph' ? 14 : maxDeriv * 1.15;

  const markers: ChartMarker[] =
    activeCurveKey === 'ph'
      ? [
          {
            x: vHalfEquivMl,
            y: pHHalf,
            label: `نصف التكافؤ (pH ≈ pK_a = ${pKa.toFixed(2)})`,
            color: '#f59e0b',
          },
          {
            x: vEquivMl,
            y: pHEquiv,
            label: `التكافؤ E(${vEquivMl.toFixed(1)} mL, pH=${pHEquiv.toFixed(1)})`,
            color: '#10b981',
          },
        ]
      : [
          {
            x: vEquivMl,
            y: interpolateY(derivSeries, vEquivMl),
            label: `ذروة المشتقة عند V_E = ${vEquivMl.toFixed(1)} mL`,
            color: '#10b981',
          },
        ];

  const nAnalyteMmol = cAnalyte * vAnalyte;
  const nTitrantAddedMmol = cTitrant * vClamped;
  const xMmol = Math.min(nAnalyteMmol, nTitrantAddedMmol);

  const progressTable: ProgressTableData =
    mode === 'acid_by_base'
      ? {
          reactionEquation: 'CH₃COOH(aq) + HO⁻(aq)  →  CH₃COO⁻(aq) + H₂O(l)',
          xLabel: 'x (mmol)',
          xCurrent: xMmol.toFixed(2),
          xMax: nAnalyteMmol.toFixed(2),
          columns: [
            {
              species: 'CH₃COOH',
              coeff: '1',
              initial: nAnalyteMmol.toFixed(2),
              intermediate: Math.max(0, nAnalyteMmol - xMmol).toFixed(2),
              final: '0.00',
            },
            {
              species: 'HO⁻',
              coeff: '1',
              initial: nTitrantAddedMmol.toFixed(2),
              intermediate: Math.max(0, nTitrantAddedMmol - xMmol).toFixed(2),
              final: '0.00 (عند E)',
            },
            {
              species: 'CH₃COO⁻',
              coeff: '1',
              initial: '0.00',
              intermediate: xMmol.toFixed(2),
              final: nAnalyteMmol.toFixed(2),
            },
          ],
          limitingNote: `عند التكافؤ (V_bE = ${vEquivMl.toFixed(2)} mL) يتحقق C_a·V_a = C_b·V_bE، والوسط أساسي (pH_E = ${pHEquiv.toFixed(2)} > 7) بسبب وجود الأساس المرافق CH₃COO⁻.`,
        }
      : {
          reactionEquation: 'NH₃(aq) + H₃O⁺(aq)  →  NH₄⁺(aq) + H₂O(l)',
          xLabel: 'x (mmol)',
          xCurrent: xMmol.toFixed(2),
          xMax: nAnalyteMmol.toFixed(2),
          columns: [
            {
              species: 'NH₃',
              coeff: '1',
              initial: nAnalyteMmol.toFixed(2),
              intermediate: Math.max(0, nAnalyteMmol - xMmol).toFixed(2),
              final: '0.00',
            },
            {
              species: 'H₃O⁺',
              coeff: '1',
              initial: nTitrantAddedMmol.toFixed(2),
              intermediate: Math.max(0, nTitrantAddedMmol - xMmol).toFixed(2),
              final: '0.00 (عند E)',
            },
            {
              species: 'NH₄⁺',
              coeff: '1',
              initial: '0.00',
              intermediate: xMmol.toFixed(2),
              final: nAnalyteMmol.toFixed(2),
            },
          ],
          limitingNote: `عند التكافؤ (V_aE = ${vEquivMl.toFixed(2)} mL) يتحقق C_b·V_b = C_a·V_aE، والوسط حمضي (pH_E = ${pHEquiv.toFixed(2)} < 7) بسبب وجود الحمض المرافق NH₄⁺.`,
        };

  const readouts: LiveReadout[] = [
    {
      label: 'قراءة مقياس الـ pH اللحظية',
      symbol: 'pH',
      value: pHNoisy,
      unit: '',
      decimals: 2,
      emphasis: 'primary',
    },
    {
      label: `حجم التكافؤ ${xAxisSym}E`,
      symbol: `${xAxisSym}E`,
      value: vEquivMl,
      unit: 'mL',
      decimals: 2,
      emphasis: 'secondary',
    },
    {
      label: 'pH عند نقطة التكافؤ pH_E',
      symbol: 'pH_E',
      value: pHEquiv,
      unit: '',
      decimals: 2,
    },
    {
      label: `نقطة نصف التكافؤ (pH = pK_a)`,
      symbol: 'pK_a',
      value: pHHalf,
      unit: '',
      decimals: 2,
      emphasis: 'secondary',
    },
    {
      label: 'نسبة التقدم النهائي للانحلال τ_f',
      symbol: 'τ_f',
      value: tauFInitial * 100,
      unit: '%',
      decimals: 2,
      emphasis: 'warning',
    },
    {
      label: `المشتقة |dpH/d${xAxisSym}|`,
      symbol: 'dpH/dV',
      value: derivCur,
      unit: 'mL⁻¹',
      decimals: 2,
    },
  ];

  const equations: EquationRow[] = [
    {
      title: 'علاقة التكافؤ ونقطة نصف التكافؤ (علاقة أندرسون)',
      symbolic:
        'C_a·V_a = C_b·V_bE   |   pH = pK_a + log([الأساس] / [الحمض])',
      substituted: `V_E = ${vEquivMl.toFixed(2)} mL (pH_E = ${pHEquiv.toFixed(2)})  |  عند V_E/2 = ${vHalfEquivMl.toFixed(2)} mL: pH = pK_a = ${pKa.toFixed(2)}`,
    },
    {
      title: 'نسبة التقدم النهائي τ_f للانحلال الابتدائي في الماء',
      symbolic:
        mode === 'acid_by_base'
          ? 'τ_f = x_f / x_max = [H₃O⁺]_f / C_a = 10^(−pH₀) / C_a'
          : 'τ_f = x_f / x_max = [HO⁻]_f / C_b = 10^(pH₀ − 14) / C_b',
      substituted: `pH₀ = ${pH0.toFixed(2)} ⇒ τ_f = ${tauFInitial.toFixed(4)} (${(tauFInitial * 100).toFixed(2)}%) < 1 (تحول غير تام — توازن كيميائي)`,
    },
    {
      title: 'اختيار الكاشف الملون المناسب للمعايرة',
      symbolic: 'يشترط أن ينتمي pH_E إلى مجال التغير اللوني للكاشف',
      substituted: `الكاشف الحالي: ${INDICATORS_MAP[indicatorKey].arabicName} — ${indicatorColor.suitableForEquivalence ? 'مناسب جداً لهذه المعايرة ✓' : 'غير مناسب لهذه المعايرة (pH_E خارج مجاله)'}`,
    },
  ];

  return {
    unitId: '3as-u4-acids-bases',
    mode,
    indicatorKey,
    activeCurveKey,
    availableCurves,
    indicatorColor,
    vEquivMl,
    pHEquiv,
    vHalfEquivMl,
    pKa,
    tauFInitial,
    maxVolumeMl,
    currentX: vClamped,
    currentY,
    xMin: 0,
    xMax: maxVolumeMl,
    yMin: 0,
    yMax,
    series,
    secondarySeries: activeCurveKey === 'ph' ? derivScaledOverlay : undefined,
    secondaryLabel: activeCurveKey === 'ph' ? 'منحنى المشتقة dpH/dV' : undefined,
    asymptoteY: activeCurveKey === 'ph' ? pKa : undefined,
    asymptoteLabel:
      activeCurveKey === 'ph' ? `pK_a = ${pKa.toFixed(2)}` : undefined,
    markers,
    readouts,
    progressTable,
    equations,
    examExpectedValue: vEquivMl,
    examChallengePrompt: `حدد حجم التكافؤ ${xAxisSym}E (بوحدة mL) من ذروة منحنى المشتقة أو طريقة المماسات المتوازية:`,
    examMetricUnit: 'mL',
    summaryBadges: [
      {
        label: 'نقطة التكافؤ E',
        value: `(${vEquivMl.toFixed(1)} mL ; pH ${pHEquiv.toFixed(1)})`,
        accent: 'emerald',
      },
      {
        label: 'نصف التكافؤ',
        value: `pH = pK_a = ${pKa.toFixed(2)}`,
        accent: 'amber',
      },
      {
        label: 'نسبة التقدم τ_f',
        value: `${(tauFInitial * 100).toFixed(2)}%`,
        accent: 'rose',
      },
      {
        label: 'ملاءمة الكاشف',
        value: indicatorColor.suitableForEquivalence ? 'مناسب ✓' : 'غير مناسب ✗',
        accent: 'sky',
      },
    ],
    visualState: {
      vbRatio: vClamped / maxVolumeMl,
      vAddedMl: vClamped,
      vEquivMl,
      phVal: pHCur,
      phNorm: pHCur / 14,
      liquidHex: indicatorColor.hex,
      isDripping: vClamped > 0.2 && vClamped < maxVolumeMl - 0.2 ? 1 : 0,
      stirSpeed: 2.8,
      nearEquiv: Math.abs(vClamped - vEquivMl) < 1.2 ? 1 : 0,
      modeIdx: mode === 'acid_by_base' ? 0 : 1,
    },
  };
}

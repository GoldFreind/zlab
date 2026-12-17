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

export type Unit2SubSim = 'vertical_fall' | 'projectile' | 'inclined_plane';
export type Unit2CurveKey =
  | 'v'
  | 'a'
  | 'yx'
  | 'vy'
  | 'vx'
  | 's';

export interface Unit2ParamDef {
  key: string;
  label: string;
  symbol: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  options?: { value: number; label: string }[];
}

export interface Unit2CurveOption {
  key: Unit2CurveKey;
  label: string;
  yAxisLabel: string;
  yAxisUnit: string;
  xAxisLabel: string;
  xAxisUnit: string;
  slopeLabel: string;
  slopeUnit: string;
}

export interface Unit2ExtendedSnapshot extends SimulationSnapshot {
  subSim: Unit2SubSim;
  activeCurveKey: Unit2CurveKey;
  availableCurves: Unit2CurveOption[];
  xAxisLabel: string;
  xAxisUnit: string;
  yAxisLabel: string;
  yAxisUnit: string;
  slopeLabel: string;
  slopeUnit: string;
  maxSimTime: number;
  examChallengePrompt: string;
  examMetricUnit: string;
  summaryBadges: { label: string; value: string; accent: 'sky' | 'amber' | 'emerald' | 'rose' }[];
}

export type Unit2BodyType = 0 | 1 | 2; // 0: بالون خفيف | 1: قمع ورقي / مظلة | 2: كرية فولاذية ثقيلة

export const UNIT2_BODY_PRESETS: Record<
  Unit2BodyType,
  {
    id: Unit2BodyType;
    label: string;
    shortLabel: string;
    params: {
      u2_bodyType: Unit2BodyType;
      u2_massG: number;
      u2_volumeL: number;
      u2_rhoAir: number;
      u2_kAir: number;
      u2_dragMode: number;
      u2_archimedes: number;
    };
  }
> = {
  0: {
    id: 0,
    label: 'بالون خفيف مملوء بالهواء',
    shortLabel: 'بالون خفيف',
    params: {
      u2_bodyType: 0,
      u2_massG: 5,
      u2_volumeL: 1.5,
      u2_rhoAir: 1.3,
      u2_kAir: 0.015,
      u2_dragMode: 1,
      u2_archimedes: 1,
    },
  },
  1: {
    id: 1,
    label: 'قمع ورقي / مظلة صغيرة',
    shortLabel: 'قمع ورقي / مظلة',
    params: {
      u2_bodyType: 1,
      u2_massG: 12,
      u2_volumeL: 0.08,
      u2_rhoAir: 1.3,
      u2_kAir: 0.008,
      u2_dragMode: 2,
      u2_archimedes: 1,
    },
  },
  2: {
    id: 2,
    label: 'كرية فولاذية ثقيلة (سقوط حر)',
    shortLabel: 'كرية فولاذية',
    params: {
      u2_bodyType: 2,
      u2_massG: 200,
      u2_volumeL: 0.025,
      u2_rhoAir: 1.3,
      u2_kAir: 0.002,
      u2_dragMode: 0,
      u2_archimedes: 0,
    },
  },
};

export const UNIT2_SUBSIM_PARAMS: Record<Unit2SubSim, Unit2ParamDef[]> = {
  vertical_fall: [
    {
      key: 'u2_bodyType',
      label: 'الجسم الساقط في الهواء',
      symbol: 'Body',
      unit: '',
      min: 0,
      max: 2,
      step: 1,
      defaultValue: 0,
      options: [
        { value: 0, label: 'بالون خفيف' },
        { value: 1, label: 'قمع ورقي / مظلة' },
        { value: 2, label: 'كرية فولاذية' },
      ],
    },
    {
      key: 'u2_dragMode',
      label: 'نموذج احتكاك الهواء',
      symbol: 'f',
      unit: '',
      min: 0,
      max: 2,
      step: 1,
      defaultValue: 1,
      options: [
        { value: 1, label: 'السرعات الصغيرة f=k·v' },
        { value: 2, label: 'السرعات الكبيرة f=k·v²' },
        { value: 0, label: 'السقوط الحر (f=0, Π=0)' },
      ],
    },
    {
      key: 'u2_archimedes',
      label: 'دافعة أرخميدس في الهواء (Π = ρ_air·V·g)',
      symbol: 'Π',
      unit: '',
      min: 0,
      max: 1,
      step: 1,
      defaultValue: 1,
      options: [
        { value: 1, label: 'مُفعّلة (Π ≠ 0)' },
        { value: 0, label: 'مُهملة (Π = 0)' },
      ],
    },
    {
      key: 'u2_massG',
      label: 'كتلة الجسم الصلب',
      symbol: 'm',
      unit: 'g',
      min: 4,
      max: 300,
      step: 1,
      defaultValue: 5,
    },
    {
      key: 'u2_volumeL',
      label: 'حجم الجسم (1 L = 10⁻³ m³)',
      symbol: 'V',
      unit: 'L',
      min: 0.02,
      max: 2.5,
      step: 0.02,
      defaultValue: 1.5,
    },
    {
      key: 'u2_rhoAir',
      label: 'الكتلة الحجمية للهواء',
      symbol: 'ρ_air',
      unit: 'kg/m³',
      min: 1.0,
      max: 1.5,
      step: 0.05,
      defaultValue: 1.3,
    },
    {
      key: 'u2_kAir',
      label: 'معامل احتكاك الهواء',
      symbol: 'k',
      unit: 'SI',
      min: 0.002,
      max: 0.06,
      step: 0.001,
      defaultValue: 0.015,
    },
  ],
  projectile: [
    {
      key: 'u2_projAngle',
      label: 'زاوية القذف',
      symbol: 'α',
      unit: '°',
      min: 10,
      max: 80,
      step: 1,
      defaultValue: 45,
    },
    {
      key: 'u2_projV0',
      label: 'السرعة الابتدائية',
      symbol: 'v₀',
      unit: 'm/s',
      min: 4,
      max: 20,
      step: 0.5,
      defaultValue: 12,
    },
    {
      key: 'u2_projH0',
      label: 'الارتفاع الابتدائي',
      symbol: 'h₀',
      unit: 'm',
      min: 0,
      max: 4,
      step: 0.2,
      defaultValue: 1.2,
    },
    {
      key: 'u2_gravity',
      label: 'تسارع الجاذبية الأرضية',
      symbol: 'g',
      unit: 'm/s²',
      min: 9.7,
      max: 10.0,
      step: 0.01,
      defaultValue: 9.81,
    },
  ],
  inclined_plane: [
    {
      key: 'u2_incAngle',
      label: 'زاوية ميل المستوي',
      symbol: 'α',
      unit: '°',
      min: 5,
      max: 45,
      step: 1,
      defaultValue: 25,
    },
    {
      key: 'u2_friction',
      label: 'شدة قوة الاحتكاك',
      symbol: 'f',
      unit: 'N',
      min: 0,
      max: 3.5,
      step: 0.1,
      defaultValue: 0.8,
    },
    {
      key: 'u2_cartMass',
      label: 'كتلة العربة',
      symbol: 'm',
      unit: 'kg',
      min: 0.2,
      max: 2.0,
      step: 0.1,
      defaultValue: 0.5,
    },
    {
      key: 'u2_inclineLen',
      label: 'طول المستوي المائل',
      symbol: 'L',
      unit: 'm',
      min: 1.0,
      max: 4.0,
      step: 0.2,
      defaultValue: 2.0,
    },
  ],
};

export function getDefaultUnit2Params(): Record<string, number> {
  const out: Record<string, number> = {};
  (Object.keys(UNIT2_SUBSIM_PARAMS) as Unit2SubSim[]).forEach((sub) => {
    for (const p of UNIT2_SUBSIM_PARAMS[sub]) {
      out[p.key] = p.defaultValue;
    }
  });
  return out;
}

export function getDefaultCurveForUnit2SubSim(sub: Unit2SubSim): Unit2CurveKey {
  if (sub === 'projectile') return 'yx';
  return 'v';
}

const G_DEFAULT = 9.81;

/**
 * Pure RK4 physics engine for all 3 sub-simulators of 3AS Unit 2 (تطور جملة ميكانيكية):
 * 1. Vertical Fall of a Solid Body in Air (السقوط الشاقولي لجسم صلب في الهواء)
 * 2. Projectile Motion in Uniform Gravity (حركة القذيفة في حقل الجاذبية الأرضي)
 * 3. Inclined & Horizontal Plane Motion (حركة جسم على مستوي مائل وأفقي)
 */
export function computeUnit2Simulation(
  subSim: Unit2SubSim,
  params: Record<string, number>,
  simTime: number,
  precisionTier: PrecisionTier,
  requestedCurveKey: Unit2CurveKey,
): Unit2ExtendedSnapshot {
  const noiseScale = PRECISION_CONFIG[precisionTier].noiseAmplitude;

  // =========================================================================
  // 1. VERTICAL FALL OF A SOLID BODY IN AIR (WITH / WITHOUT ARCHIMEDES & DRAG)
  // =========================================================================
  if (subSim === 'vertical_fall') {
    const bodyType = Math.max(0, Math.min(2, Math.round(params.u2_bodyType ?? 0))) as Unit2BodyType;
    const dragMode = Math.max(0, Math.min(2, Math.round(params.u2_dragMode ?? 1))); // 1: f=kv, 2: f=kv^2, 0: free fall
    const isFreeFall = dragMode === 0;
    const archimedesOn = !isFreeFall && (params.u2_archimedes ?? 1) >= 0.5;

    const massKg = Math.max(0.004, (params.u2_massG ?? 5) / 1000);
    const volumeM3 = Math.max(0.00001, (params.u2_volumeL ?? 1.5) / 1000);
    const rhoAir = Math.max(0.5, params.u2_rhoAir ?? 1.3);
    const kAir = isFreeFall ? 0 : Math.max(0.001, params.u2_kAir ?? 0.015);

    const weightN = massKg * G_DEFAULT;
    // Cap displaced air mass strictly below 0.90*m so downward vertical fall remains well-defined
    const rawBuoyancyN = archimedesOn ? rhoAir * volumeM3 * G_DEFAULT : 0;
    const buoyancyN = Math.min(rawBuoyancyN, weightN * 0.88);
    const a0 = archimedesOn
      ? Math.max(0.15, (weightN - buoyancyN) / massKg)
      : G_DEFAULT;

    const vLim = isFreeFall
      ? 0
      : dragMode === 1
        ? (weightN - buoyancyN) / Math.max(kAir, 1e-6)
        : Math.sqrt((weightN - buoyancyN) / Math.max(kAir, 1e-6));

    // Characteristic time τ = v_lim / a0 (equals m/k for linear drag)
    const tau = isFreeFall ? 0 : vLim / Math.max(a0, 1e-6);
    const fiveTau = 5 * tau;

    // For free fall over a 3.0m classroom stand, t_max ≈ 0.78 s; for air drag, 6τ shows both transition and steady state clearly
    const maxSimTime = isFreeFall
      ? 0.78
      : Math.max(1.0, Math.min(8.0, +(tau * 6.0).toFixed(2)));
    const tClamped = Math.max(0, Math.min(maxSimTime, simTime));

    // RK4 integration of state = [v, z] with v(0)=0, z(0)=0 (memoized per parameter set)
    const { vSeries, aSeries, zSeries } = memoizeTrajectory(
      `u2-fall|${dragMode}|${archimedesOn ? 1 : 0}|${massKg}|${volumeM3}|${rhoAir}|${kAir}|${maxSimTime}`,
      () => {
        const steps = 180;
        const dt = maxSimTime / steps;
        const trajectory = integrateRK4(
          0,
          maxSimTime,
          [0, 0],
          dt,
          (_t, y) => {
            const v = Math.max(0, y[0]);
            const drag = isFreeFall ? 0 : dragMode === 1 ? kAir * v : kAir * v * v;
            const dvdt = (weightN - buoyancyN - drag) / massKg;
            return [dvdt, v];
          },
        );
        const vs: DataPoint[] = [];
        const as: DataPoint[] = [];
        const zs: DataPoint[] = [];
        for (const pt of trajectory) {
          const v = pt.y[0];
          const z = pt.y[1];
          const drag = isFreeFall ? 0 : dragMode === 1 ? kAir * v : kAir * v * v;
          const a = (weightN - buoyancyN - drag) / massKg;
          vs.push({ x: pt.t, y: v });
          as.push({ x: pt.t, y: a });
          zs.push({ x: pt.t, y: z });
        }
        return { vSeries: vs, aSeries: as, zSeries: zs };
      },
    );

    const vCur = interpolateY(vSeries, tClamped);
    const aCur = interpolateY(aSeries, tClamped);
    const zCur = interpolateY(zSeries, tClamped);
    const zMax = Math.max(zSeries[zSeries.length - 1]?.y ?? 1, 1e-4);
    const dragCurN = isFreeFall
      ? 0
      : dragMode === 1
        ? kAir * vCur
        : kAir * vCur * vCur;
    const vTau = !isFreeFall ? interpolateY(vSeries, Math.min(tau, maxSimTime)) : 0;

    // 10 evenly-spaced stroboscopy snapshots (Δt = maxSimTime / 10)
    const strobeCount = 10;
    const strobeProgress: Record<string, number> = {};
    for (let sIdx = 1; sIdx <= strobeCount; sIdx++) {
      const ts = (sIdx / strobeCount) * maxSimTime;
      if (tClamped + 1e-6 >= ts) {
        const zs = interpolateY(zSeries, ts);
        strobeProgress[`strobe${sIdx}`] = Math.min(1, zs / zMax);
      } else {
        strobeProgress[`strobe${sIdx}`] = -1;
      }
    }

    const vNoisy = Math.max(
      0,
      vCur * (1 + deterministicNoise(tClamped * 4.1 + kAir * 100, noiseScale)),
    );
    const aNoisy = Math.max(
      0,
      aCur * (1 + deterministicNoise(tClamped * 5.3 + rhoAir, noiseScale)),
    );

    const availableCurves: Unit2CurveOption[] = [
      {
        key: 'v',
        label: 'v(t)',
        yAxisLabel: 'السرعة v(t)',
        yAxisUnit: 'm/s',
        xAxisLabel: 'الزمن t',
        xAxisUnit: 's',
        slopeLabel: 'التسارع اللحظي a(t)',
        slopeUnit: 'm/s²',
      },
      {
        key: 'a',
        label: 'a(t)',
        yAxisLabel: 'التسارع a(t)',
        yAxisUnit: 'm/s²',
        xAxisLabel: 'الزمن t',
        xAxisUnit: 's',
        slopeLabel: 'مشتق التسارع da/dt',
        slopeUnit: 'm/s³',
      },
    ];

    const activeCurveKey: Unit2CurveKey = requestedCurveKey === 'a' ? 'a' : 'v';
    const activeCurve = availableCurves.find((c) => c.key === activeCurveKey)!;
    const isV = activeCurveKey === 'v';

    const series = isV ? vSeries : aSeries;
    const vPeak = Math.max(vSeries[vSeries.length - 1]?.y ?? 1, vLim);
    const yMaxVal = isV ? Math.max(vPeak * 1.18, 0.4) : Math.max(a0 * 1.18, 10.5);

    const markers: ChartMarker[] = isFreeFall
      ? []
      : isV
        ? [
            {
              x: tau,
              y: vTau,
              label: `τ = ${tau.toFixed(2)} s`,
              color: '#f59e0b',
            },
          ]
        : [
            {
              x: tau,
              y: interpolateY(aSeries, Math.min(tau, maxSimTime)),
              label: `a(τ)`,
              color: '#f59e0b',
            },
          ];

    const readouts: LiveReadout[] = [
      {
        label: 'السرعة اللحظية v(t)',
        symbol: 'v',
        value: vNoisy,
        unit: 'm/s',
        decimals: 3,
        emphasis: 'primary',
      },
      {
        label: 'التسارع اللحظي a(t)',
        symbol: 'a',
        value: aNoisy,
        unit: 'm/s²',
        decimals: 2,
      },
      {
        label: 'التسارع الابتدائي a₀ (t=0)',
        symbol: 'a₀',
        value: a0,
        unit: 'm/s²',
        decimals: 2,
        emphasis: 'secondary',
      },
      {
        label: isFreeFall ? 'المسافة الساقطة z(t)' : 'السرعة الحدية v_lim',
        symbol: isFreeFall ? 'z' : 'v_lim',
        value: isFreeFall ? zCur : vLim,
        unit: isFreeFall ? 'm' : 'm/s',
        decimals: 3,
        emphasis: 'secondary',
      },
      {
        label: isFreeFall ? 'دافعة أرخميدس Π (مهملة)' : 'الزمن المميز للسقوط τ',
        symbol: isFreeFall ? 'Π' : 'τ',
        value: isFreeFall ? 0 : tau,
        unit: isFreeFall ? 'mN' : 's',
        decimals: isFreeFall ? 1 : 3,
      },
      {
        label: 'شدة الثقل P (نحو الأسفل)',
        symbol: 'P',
        value: weightN * 1000,
        unit: 'mN',
        decimals: 1,
        emphasis: 'warning',
      },
    ];

    const equations: EquationRow[] = isFreeFall
      ? [
          {
            title: 'حالة السقوط الحر (إهمال احتكاك الهواء f = 0 ودافعة أرخميدس Π = 0)',
            symbolic: 'P = m · a  ⇒  dv/dt = g   (ثابت، لا يتعلق بالكتلة m)',
            substituted: `m = ${(massKg * 1000).toFixed(1)} g | a₀ = a(t) = g = ${G_DEFAULT.toFixed(2)} m/s² | v(t) = g·t`,
          },
          {
            title: 'المعادلة الزمنية للموضع والحركة المستقيمة المتسارعة بانتظام',
            symbolic: 'z(t) = ½·g·t²   |   v(t) = g·t',
            substituted: `عند t = ${tClamped.toFixed(2)} s : v = ${vCur.toFixed(2)} m/s | z = ${zCur.toFixed(2)} m`,
          },
        ]
      : [
          {
            title: 'القانون الثاني لنيوتن في الهواء (محور شاقولي Oz موجه نحو الأسفل)',
            symbolic: archimedesOn
              ? 'P − Π − f = m · (dv / dt)   مع   Π = ρ_air · V · g'
              : 'P − f = m · (dv / dt)   (دافعة أرخميدس Π مُهملة)',
            substituted: `m = ${(massKg * 1000).toFixed(1)} g | P = ${(weightN * 1000).toFixed(1)} mN | Π = ${(buoyancyN * 1000).toFixed(1)} mN | f(t) = ${(dragCurN * 1000).toFixed(1)} mN`,
          },
          {
            title:
              dragMode === 1
                ? 'المعادلة التفاضلية للسرعة (السرعات الصغيرة: n = 1 ، f = k·v)'
                : 'المعادلة التفاضلية للسرعة (السرعات الكبيرة: n = 2 ، f = k·v²)',
            symbolic: archimedesOn
              ? dragMode === 1
                ? 'dv/dt = g·(1 − ρ_air·V / m) − (k / m)·v'
                : 'dv/dt = g·(1 − ρ_air·V / m) − (k / m)·v²'
              : dragMode === 1
                ? 'dv/dt = g − (k / m)·v'
                : 'dv/dt = g − (k / m)·v²',
            substituted: `a₀ = ${a0.toFixed(2)} m/s² ${archimedesOn ? '(< g بسبب Π)' : '(= g لإهمال Π)'} | k = ${kAir.toFixed(3)} SI | τ = ${tau.toFixed(3)} s`,
          },
          {
            title: 'النظام الدائم والسرعة الحدية (عندما يصبح a = 0 و P = Π + f_lim)',
            symbolic:
              dragMode === 1
                ? 'v_lim = [g·(1 − ρ_air·V/m)] · (m/k) = a₀ · τ'
                : 'v_lim = √[ (m·g − ρ_air·V·g) / k ]',
            substituted: `v_lim = ${vLim.toFixed(3)} m/s  |  نهاية النظام الانتقالي وبداية الدائم عند 5τ = ${fiveTau.toFixed(2)} s`,
          },
        ];

    const inSteadyState = !isFreeFall && tClamped >= fiveTau * 0.96;

    return {
      unitId: '3as-u2-mechanics',
      subSim,
      activeCurveKey,
      availableCurves,
      xAxisLabel: activeCurve.xAxisLabel,
      xAxisUnit: activeCurve.xAxisUnit,
      yAxisLabel: activeCurve.yAxisLabel,
      yAxisUnit: activeCurve.yAxisUnit,
      slopeLabel: activeCurve.slopeLabel,
      slopeUnit: activeCurve.slopeUnit,
      maxSimTime,
      currentX: tClamped,
      currentY: isV ? vCur : aCur,
      xMin: 0,
      xMax: maxSimTime,
      yMin: 0,
      yMax: yMaxVal,
      series,
      asymptoteY: isFreeFall ? undefined : isV ? vLim : 0,
      asymptoteLabel: isFreeFall
        ? undefined
        : isV
          ? `v_lim = ${vLim.toFixed(2)} m/s`
          : 'a = 0 (نظام دائم)',
      regimeBoundaryX: !isFreeFall ? fiveTau : undefined,
      regimeLeftLabel: !isFreeFall ? 'النظام الانتقالي' : undefined,
      regimeRightLabel: !isFreeFall ? 'النظام الدائم' : undefined,
      markers,
      readouts,
      equations,
      examExpectedValue: isFreeFall ? G_DEFAULT : vLim,
      examChallengePrompt: isFreeFall
        ? 'استنتج من ميل منحنى السرعة v(t) قيمة تسارع السقوط الحر g (بوحدة m/s²):'
        : 'استنتج من منحنى السرعة v(t) قيمة السرعة الحدية v_lim (بوحدة m/s):',
      examMetricUnit: isFreeFall ? 'm/s²' : 'm/s',
      summaryBadges: [
        {
          label: 'التسارع الابتدائي a₀',
          value: `${a0.toFixed(2)} m/s²`,
          accent: 'amber',
        },
        {
          label: isFreeFall ? 'النظام' : 'السرعة الحدية v_lim',
          value: isFreeFall ? 'سقوط حر (v = g·t)' : `${vLim.toFixed(2)} m/s`,
          accent: 'sky',
        },
        {
          label: 'الاحتكاك f / الدافعة Π',
          value: `${(dragCurN * 1000).toFixed(1)} / ${(buoyancyN * 1000).toFixed(1)} mN`,
          accent: 'emerald',
        },
        {
          label: isFreeFall ? 'الثقل P' : 'حالة النظام (5τ)',
          value: isFreeFall
            ? `${(weightN * 1000).toFixed(0)} mN`
            : inSteadyState
              ? `نظام دائم (≥ ${fiveTau.toFixed(2)}s)`
              : `نظام انتقالي (τ=${tau.toFixed(2)}s)`,
          accent: 'rose',
        },
      ],
      visualState: {
        subSimIndex: 0,
        bodyType,
        dragMode,
        isFreeFall: isFreeFall ? 1 : 0,
        archimedesOn: archimedesOn ? 1 : 0,
        isReleased: tClamped > 0.002 ? 1 : 0,
        fallProgress: Math.min(1, zCur / zMax),
        zCurM: Math.min(3.0, (zCur / zMax) * 3.0),
        weightN,
        buoyancyN,
        dragCurN,
        buoyancyRatio: buoyancyN / Math.max(weightN, 1e-6),
        dragRatio: dragCurN / Math.max(weightN, 1e-6),
        volumeNorm: Math.max(0, Math.min(1, (params.u2_volumeL ?? 1.5) / 2.5)),
        massNorm: Math.max(0, Math.min(1, (params.u2_massG ?? 5) / 300)),
        a0,
        vCur,
        vLim,
        aCur,
        tau,
        fiveTau,
        ...strobeProgress,
      },
    };
  }

  // =========================================================================
  // 2. PROJECTILE MOTION IN UNIFORM GRAVITY FIELD
  // =========================================================================
  if (subSim === 'projectile') {
    const angleDeg = params.u2_projAngle ?? 45;
    const angleRad = (angleDeg * Math.PI) / 180;
    const v0 = params.u2_projV0 ?? 12;
    const h0 = params.u2_projH0 ?? 1.2;
    const g = params.u2_gravity ?? 9.81;

    const vx0 = v0 * Math.cos(angleRad);
    const vy0 = v0 * Math.sin(angleRad);

    // Exact flight time, apex, and horizontal range
    const tApex = vy0 / g;
    const xApex = vx0 * tApex;
    const yApex = h0 + (vy0 * vy0) / (2 * g);

    const tFlight = (vy0 + Math.sqrt(vy0 * vy0 + 2 * g * h0)) / g;
    const xRange = vx0 * tFlight;

    const maxSimTime = Math.max(0.4, +tFlight.toFixed(3));
    const tClamped = Math.max(0, Math.min(maxSimTime, simTime));

    // RK4 integration of state = [x, y, vx, vy] (memoized per parameter set)
    const { yxSeries, vySeries, vxSeries, xtSeries, ytSeries } = memoizeTrajectory(
      `u2-proj|${angleDeg}|${v0}|${h0}|${g}|${maxSimTime}`,
      () => {
        const steps = 140;
        const dt = maxSimTime / steps;
        const trajectory = integrateRK4(
          0,
          maxSimTime,
          [0, h0, vx0, vy0],
          dt,
          (_t, st) => [st[2], st[3], 0, -g],
        );
        const yxs: DataPoint[] = [];
        const vys: DataPoint[] = [];
        const vxs: DataPoint[] = [];
        const xts: DataPoint[] = [];
        const yts: DataPoint[] = [];
        for (const pt of trajectory) {
          const x = pt.y[0];
          const y = Math.max(0, pt.y[1]);
          const vx = pt.y[2];
          const vy = pt.y[3];
          yxs.push({ x, y });
          vys.push({ x: pt.t, y: vy });
          vxs.push({ x: pt.t, y: vx });
          xts.push({ x: pt.t, y: x });
          yts.push({ x: pt.t, y });
        }
        return {
          yxSeries: yxs,
          vySeries: vys,
          vxSeries: vxs,
          xtSeries: xts,
          ytSeries: yts,
        };
      },
    );

    const xCur = interpolateY(xtSeries, tClamped);
    const yCur = Math.max(0, interpolateY(ytSeries, tClamped));
    const vxCur = vx0;
    const vyCur = vy0 - g * tClamped;
    const vMagCur = Math.hypot(vxCur, vyCur);

    const availableCurves: Unit2CurveOption[] = [
      {
        key: 'yx',
        label: 'المسار y(x)',
        yAxisLabel: 'الارتفاع y',
        yAxisUnit: 'm',
        xAxisLabel: 'الفاصلة x',
        xAxisUnit: 'm',
        slopeLabel: 'ميل المسار dy/dx',
        slopeUnit: '—',
      },
      {
        key: 'vy',
        label: 'v_y(t)',
        yAxisLabel: 'المركبة الشاقولية v_y',
        yAxisUnit: 'm/s',
        xAxisLabel: 'الزمن t',
        xAxisUnit: 's',
        slopeLabel: 'التسارع الشاقولي a_y',
        slopeUnit: 'm/s²',
      },
      {
        key: 'vx',
        label: 'v_x(t)',
        yAxisLabel: 'المركبة الأفقية v_x',
        yAxisUnit: 'm/s',
        xAxisLabel: 'الزمن t',
        xAxisUnit: 's',
        slopeLabel: 'التسارع الأفقي a_x',
        slopeUnit: 'm/s²',
      },
    ];

    const activeCurveKey: Unit2CurveKey =
      requestedCurveKey === 'vy' || requestedCurveKey === 'vx'
        ? requestedCurveKey
        : 'yx';
    const activeCurve = availableCurves.find((c) => c.key === activeCurveKey)!;

    let series = yxSeries;
    let currentX = xCur;
    let currentY = yCur;
    let xMax = Math.max(xRange * 1.06, 1);
    let yMin = 0;
    let yMax = Math.max(yApex * 1.18, 1);
    let markers: ChartMarker[] = [
      {
        x: xApex,
        y: yApex,
        label: `الذروة S(${xApex.toFixed(1)}, ${yApex.toFixed(1)})`,
        color: '#f59e0b',
      },
      {
        x: xRange,
        y: 0,
        label: `المدى x_P = ${xRange.toFixed(1)} m`,
        color: '#10b981',
      },
    ];

    if (activeCurveKey === 'vy') {
      series = vySeries;
      currentX = tClamped;
      currentY = vyCur;
      xMax = maxSimTime;
      const vyEnd = vy0 - g * maxSimTime;
      yMin = Math.min(vyEnd * 1.15, -2);
      yMax = Math.max(vy0 * 1.15, 2);
      markers = [
        {
          x: tApex,
          y: 0,
          label: `t_S = ${tApex.toFixed(2)} s`,
          color: '#f59e0b',
        },
      ];
    } else if (activeCurveKey === 'vx') {
      series = vxSeries;
      currentX = tClamped;
      currentY = vxCur;
      xMax = maxSimTime;
      yMin = 0;
      yMax = Math.max(v0 * 1.15, 2);
      markers = [];
    }

    const vMagNoisy = Math.max(
      0,
      vMagCur * (1 + deterministicNoise(tClamped * 3.1 + angleDeg, noiseScale)),
    );

    const readouts: LiveReadout[] = [
      {
        label: 'السرعة اللحظية ||v||',
        symbol: 'v',
        value: vMagNoisy,
        unit: 'm/s',
        decimals: 2,
        emphasis: 'primary',
      },
      {
        label: 'المركبة الأفقية v_x (ثابتة)',
        symbol: 'v_x',
        value: vxCur,
        unit: 'm/s',
        decimals: 2,
        emphasis: 'secondary',
      },
      {
        label: 'المركبة الشاقولية v_y(t)',
        symbol: 'v_y',
        value: vyCur,
        unit: 'm/s',
        decimals: 2,
      },
      {
        label: 'المدى الأفقي x_P',
        symbol: 'x_P',
        value: xRange,
        unit: 'm',
        decimals: 2,
        emphasis: 'primary',
      },
      {
        label: 'فاصلة الذروة x_S',
        symbol: 'x_S',
        value: xApex,
        unit: 'm',
        decimals: 2,
      },
      {
        label: 'أقصى ارتفاع (الذروة y_S)',
        symbol: 'y_S',
        value: yApex,
        unit: 'm',
        decimals: 2,
        emphasis: 'secondary',
      },
    ];

    const equations: EquationRow[] = [
      {
        title: 'المعادلتان الزمنيتان للسرعة (حركة مستقيمة منتظمة على Ox ومتغيرة بانتظام على Oy)',
        symbolic: 'v_x(t) = v₀·cos(α)   |   v_y(t) = −g·t + v₀·sin(α)',
        substituted: `v_x = ${vx0.toFixed(2)} m/s   |   v_y(${tClamped.toFixed(2)}s) = ${vyCur.toFixed(2)} m/s`,
      },
      {
        title: 'معادلة المسار القطعي y(x) (بإقصاء الزمن t = x / (v₀·cos α))',
        symbolic: 'y(x) = − [g / (2·v₀²·cos²α)]·x² + tan(α)·x + h₀',
        substituted: `y(x) = −${(g / (2 * vx0 * vx0)).toFixed(4)}·x² + ${Math.tan(angleRad).toFixed(3)}·x + ${h0.toFixed(2)}`,
      },
      {
        title: 'إحداثيات الذروة S (عند v_y = 0) والمدى الأفقي P (عند y = 0)',
        symbolic: 'x_S = v₀²·sin(2α)/(2g)  |  y_S = h₀ + (v₀·sin α)²/(2g)',
        substituted: `S(${xApex.toFixed(2)} m ; ${yApex.toFixed(2)} m) عند t_S = ${tApex.toFixed(2)} s  |  x_P = ${xRange.toFixed(2)} m عند t_P = ${tFlight.toFixed(2)} s`,
      },
    ];

    // Normalized spatial ratios for 3D laboratory bench scaling
    const maxRefDist = Math.max(xRange, 4.0);
    const maxRefHeight = Math.max(yApex, 2.0);

    return {
      unitId: '3as-u2-mechanics',
      subSim,
      activeCurveKey,
      availableCurves,
      xAxisLabel: activeCurve.xAxisLabel,
      xAxisUnit: activeCurve.xAxisUnit,
      yAxisLabel: activeCurve.yAxisLabel,
      yAxisUnit: activeCurve.yAxisUnit,
      slopeLabel: activeCurve.slopeLabel,
      slopeUnit: activeCurve.slopeUnit,
      maxSimTime,
      currentX,
      currentY,
      xMin: 0,
      xMax,
      yMin,
      yMax,
      series,
      asymptoteY: activeCurveKey === 'vx' ? vx0 : undefined,
      asymptoteLabel: activeCurveKey === 'vx' ? `v_x = ${vx0.toFixed(2)} m/s` : undefined,
      markers,
      readouts,
      equations,
      examExpectedValue: xRange,
      examChallengePrompt:
        'احسب أو اقرأ قيمة المدى الأفقي x_P للقذيفة عند بلوغها سطح الأرض (بوحدة m):',
      examMetricUnit: 'm',
      summaryBadges: [
        {
          label: 'الذروة S',
          value: `(${xApex.toFixed(2)} ; ${yApex.toFixed(2)}) m`,
          accent: 'amber',
        },
        {
          label: 'المدى الأفقي x_P',
          value: `${xRange.toFixed(2)} m`,
          accent: 'emerald',
        },
        {
          label: 'v_x / v_y',
          value: `${vxCur.toFixed(1)} / ${vyCur.toFixed(1)} m/s`,
          accent: 'sky',
        },
        {
          label: 'مدة الطيران',
          value: `${tFlight.toFixed(2)} s`,
          accent: 'rose',
        },
      ],
      visualState: {
        subSimIndex: 1,
        angleDeg,
        v0,
        h0,
        g,
        tCur: tClamped,
        tFlight,
        xCur,
        yCur,
        vxCur,
        vyCur,
        xApex,
        yApex,
        xRange,
        maxRefDist,
        maxRefHeight,
      },
    };
  }

  // =========================================================================
  // 3. MOTION ON AN INCLINED AND HORIZONTAL PLANE
  // =========================================================================
  const angleDeg = params.u2_incAngle ?? 25;
  const angleRad = (angleDeg * Math.PI) / 180;
  const frictionN = params.u2_friction ?? 0.8;
  const massKg = params.u2_cartMass ?? 0.5;
  const inclineLen = params.u2_inclineLen ?? 2.0;

  const weightN = massKg * G_DEFAULT;
  const pParallel = weightN * Math.sin(angleRad);
  const pPerp = weightN * Math.cos(angleRad);

  const canSlide = pParallel > frictionN + 1e-4;
  const aIncline = canSlide ? (pParallel - frictionN) / massKg : 0;
  const aHoriz = frictionN > 1e-4 ? -frictionN / massKg : 0;

  // Time to reach bottom B of incline, speed at B, and stopping time on horizontal plane
  const tBottom = canSlide ? Math.sqrt((2 * inclineLen) / aIncline) : 0;
  const vBottom = canSlide ? aIncline * tBottom : 0;
  const tHorizDecel =
    canSlide && frictionN > 1e-4
      ? vBottom / (frictionN / massKg)
      : canSlide
        ? 2.2 / Math.max(vBottom, 0.5)
        : 0;
  const tStop = canSlide ? tBottom + tHorizDecel : 2.5;
  const maxSimTime = Math.max(1.8, Math.min(9.0, +(tStop * 1.15).toFixed(2)));
  const tClamped = Math.max(0, Math.min(maxSimTime, simTime));

  // RK4 piecewise integration for state = [s, v] (memoized per parameter set)
  const { vSeries, aSeries, sSeries } = memoizeTrajectory(
    `u2-inc|${angleDeg}|${frictionN}|${massKg}|${inclineLen}|${maxSimTime}`,
    () => {
      const steps = 180;
      const dt = maxSimTime / steps;
      const trajectory = integrateRK4(
        0,
        maxSimTime,
        [0, 0],
        dt,
        (_t, st) => {
          const s = st[0];
          const v = st[1];
          if (!canSlide) return [0, 0];
          if (s < inclineLen) {
            return [Math.max(0, v), aIncline];
          }
          if (v <= 1e-4 && frictionN > 1e-4) {
            return [0, 0];
          }
          return [Math.max(0, v), aHoriz];
        },
      );
      const vs: DataPoint[] = [];
      const as: DataPoint[] = [];
      const ss: DataPoint[] = [];
      for (const pt of trajectory) {
        const s = pt.y[0];
        const v = Math.max(0, pt.y[1]);
        let a = 0;
        if (canSlide) {
          if (s < inclineLen) a = aIncline;
          else if (v > 1e-3 || frictionN <= 1e-4) a = aHoriz;
          else a = 0;
        }
        vs.push({ x: pt.t, y: v });
        as.push({ x: pt.t, y: a });
        ss.push({ x: pt.t, y: s });
      }
      return { vSeries: vs, aSeries: as, sSeries: ss };
    },
  );

  const sCur = interpolateY(sSeries, tClamped);
  const vCur = Math.max(0, interpolateY(vSeries, tClamped));
  const onIncline = sCur < inclineLen;
  const isStopped = !canSlide || (!onIncline && vCur <= 0.01 && frictionN > 1e-4);

  const aCur = !canSlide
    ? 0
    : onIncline
      ? aIncline
      : isStopped
        ? 0
        : aHoriz;
  const normalCurN = onIncline ? pPerp : weightN;
  const activeFrictionN = !canSlide
    ? pParallel
    : isStopped
      ? 0
      : frictionN;

  const totalHorizDist = Math.max(
    0.1,
    (sSeries[sSeries.length - 1]?.y ?? inclineLen) - inclineLen,
  );
  const horizProgress = onIncline
    ? 0
    : Math.min(1, (sCur - inclineLen) / Math.max(totalHorizDist, 1.5));
  const inclineProgress = Math.min(1, sCur / inclineLen);

  const vNoisy = Math.max(
    0,
    vCur * (1 + deterministicNoise(tClamped * 3.7 + angleDeg, noiseScale)),
  );

  const availableCurves: Unit2CurveOption[] = [
    {
      key: 'v',
      label: 'مخطط السرعة v(t)',
      yAxisLabel: 'السرعة v(t)',
      yAxisUnit: 'm/s',
      xAxisLabel: 'الزمن t',
      xAxisUnit: 's',
      slopeLabel: 'التسارع التجريبي a = Δv/Δt',
      slopeUnit: 'm/s²',
    },
    {
      key: 'a',
      label: 'التسارع a(t)',
      yAxisLabel: 'التسارع a(t)',
      yAxisUnit: 'm/s²',
      xAxisLabel: 'الزمن t',
      xAxisUnit: 's',
      slopeLabel: 'معدل تغير التسارع',
      slopeUnit: 'm/s³',
    },
    {
      key: 's',
      label: 'المسافة s(t)',
      yAxisLabel: 'المسافة المقطوعة s',
      yAxisUnit: 'm',
      xAxisLabel: 'الزمن t',
      xAxisUnit: 's',
      slopeLabel: 'السرعة اللحظية v',
      slopeUnit: 'm/s',
    },
  ];

  const activeCurveKey: Unit2CurveKey =
    requestedCurveKey === 'a' || requestedCurveKey === 's'
      ? requestedCurveKey
      : 'v';
  const activeCurve = availableCurves.find((c) => c.key === activeCurveKey)!;

  let series = vSeries;
  let currentY = vCur;
  let yMin = 0;
  let yMax = Math.max(vBottom * 1.2, 1.5);
  let markers: ChartMarker[] = canSlide
    ? [
        {
          x: tBottom,
          y: vBottom,
          label: `نهاية المائل B (${tBottom.toFixed(2)}s)`,
          color: '#f59e0b',
        },
        ...(frictionN > 1e-4 && tStop <= maxSimTime
          ? [
              {
                x: tStop,
                y: 0,
                label: `التوقف (${tStop.toFixed(2)}s)`,
                color: '#10b981',
              },
            ]
          : []),
      ]
    : [];

  if (activeCurveKey === 'a') {
    series = aSeries;
    currentY = aCur;
    yMin = Math.min(aHoriz * 1.25, -1.5);
    yMax = Math.max(aIncline * 1.25, 1.5);
    markers = canSlide
      ? [{ x: tBottom, y: aIncline, label: 'الانتقال للأفقي', color: '#f59e0b' }]
      : [];
  } else if (activeCurveKey === 's') {
    series = sSeries;
    currentY = sCur;
    yMin = 0;
    yMax = Math.max((sSeries[sSeries.length - 1]?.y ?? inclineLen) * 1.15, 2.0);
    markers = canSlide
      ? [{ x: tBottom, y: inclineLen, label: `L = ${inclineLen.toFixed(1)}m`, color: '#f59e0b' }]
      : [];
  }

  const readouts: LiveReadout[] = [
    {
      label: 'السرعة اللحظية v(t)',
      symbol: 'v',
      value: vNoisy,
      unit: 'm/s',
      decimals: 2,
      emphasis: 'primary',
    },
    {
      label: 'التسارع اللحظي a(t)',
      symbol: 'a',
      value: aCur,
      unit: 'm/s²',
      decimals: 2,
      emphasis: 'secondary',
    },
    {
      label: 'تسارع المرحلة المائلة a₁',
      symbol: 'a₁',
      value: aIncline,
      unit: 'm/s²',
      decimals: 2,
    },
    {
      label: 'تسارع المرحلة الأفقية a₂',
      symbol: 'a₂',
      value: aHoriz,
      unit: 'm/s²',
      decimals: 2,
    },
    {
      label: 'رد فعل السطح R_n',
      symbol: 'R_n',
      value: normalCurN,
      unit: 'N',
      decimals: 2,
    },
    {
      label: 'المسافة المقطوعة s(t)',
      symbol: 's',
      value: sCur,
      unit: 'm',
      decimals: 2,
    },
  ];

  const equations: EquationRow[] = [
    {
      title: 'المرحلة 1 (المستوي المائل بزاوية α): تطبيق القانون الثاني لنيوتن',
      symbolic: 'P·sin(α) − f = m·a₁  ⇒  a₁ = g·sin(α) − f/m',
      substituted: canSlide
        ? `P·sin(${angleDeg}°) = ${pParallel.toFixed(2)} N | f = ${frictionN.toFixed(2)} N ⇒ a₁ = ${aIncline.toFixed(2)} m/s²`
        : `P·sin(${angleDeg}°) = ${pParallel.toFixed(2)} N ≤ f = ${frictionN.toFixed(2)} N (الجسم ساكن لا ينزلق)`,
    },
    {
      title: 'المرحلة 2 (المستوي الأفقي بعد النقطة B): حركة مستقيمة متباطئة بانتظام',
      symbolic: '−f = m·a₂  ⇒  a₂ = −f / m   و   R_n = P = m·g',
      substituted: `a₂ = ${aHoriz.toFixed(2)} m/s² | السرعة عند B: v_B = ${vBottom.toFixed(2)} m/s | R_n = ${weightN.toFixed(2)} N`,
    },
    {
      title: 'الاستنتاج التجريبي للتسارع من مخطط السرعة v(t)',
      symbolic: 'a = Δv / Δt  (ميل المستقيم في مخطط السرعة)',
      substituted: `استخدم أداة المماس على المنحنى v(t) قبل t_B = ${tBottom.toFixed(2)} s لإيجاد a₁ = ${aIncline.toFixed(2)} m/s² وبعده لإيجاد a₂ = ${aHoriz.toFixed(2)} m/s²`,
    },
  ];

  const phaseLabel = !canSlide
    ? 'ساكن (احتكاك أكبر من P·sin α)'
    : onIncline
      ? 'المرحلة 1: مستوي مائل (متسارعة)'
      : isStopped
        ? 'توقفت العربة على المستوي الأفقي'
        : frictionN > 1e-4
          ? 'المرحلة 2: مستوي أفقي (متباطئة)'
          : 'المرحلة 2: مستوي أفقي (منتظمة)';

  return {
    unitId: '3as-u2-mechanics',
    subSim,
    activeCurveKey,
    availableCurves,
    xAxisLabel: activeCurve.xAxisLabel,
    xAxisUnit: activeCurve.xAxisUnit,
    yAxisLabel: activeCurve.yAxisLabel,
    yAxisUnit: activeCurve.yAxisUnit,
    slopeLabel: activeCurve.slopeLabel,
    slopeUnit: activeCurve.slopeUnit,
    maxSimTime,
    currentX: tClamped,
    currentY,
    xMin: 0,
    xMax: maxSimTime,
    yMin,
    yMax,
    series,
    asymptoteY: activeCurveKey === 'v' && canSlide ? vBottom : undefined,
    asymptoteLabel:
      activeCurveKey === 'v' && canSlide
        ? `v_B = ${vBottom.toFixed(2)} m/s`
        : undefined,
    markers,
    readouts,
    equations,
    examExpectedValue: aIncline,
    examChallengePrompt:
      'استنتج من ميل مخطط السرعة v(t) في المرحلة المائلة قيمة التسارع a₁ (بوحدة m/s²):',
    examMetricUnit: 'm/s²',
    summaryBadges: [
      { label: 'المرحلة الحالية', value: phaseLabel, accent: 'amber' },
      { label: 'التسارع a₁ (مائل)', value: `${aIncline.toFixed(2)} m/s²`, accent: 'sky' },
      { label: 'التسارع a₂ (أفقي)', value: `${aHoriz.toFixed(2)} m/s²`, accent: 'emerald' },
      { label: 'الثقل P / رد الفعل R_n', value: `${weightN.toFixed(1)} / ${normalCurN.toFixed(1)} N`, accent: 'rose' },
    ],
    visualState: {
      subSimIndex: 2,
      angleDeg,
      inclineProgress,
      horizProgress,
      onIncline: onIncline ? 1 : 0,
      isStopped: isStopped ? 1 : 0,
      canSlide: canSlide ? 1 : 0,
      weightN,
      normalCurN,
      activeFrictionN,
      vCur,
      aCur,
      sCur,
    },
  };
}

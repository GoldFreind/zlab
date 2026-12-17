import {
  PRECISION_CONFIG,
  PrecisionTier,
  UNITS_MAP,
  UnitId,
} from '../data/curriculum';
import {
  DataPoint,
  deterministicNoise,
  integrateRK4,
  interpolateY,
  memoizeTrajectory,
  rk4Step,
} from './rk4';

export interface LiveReadout {
  label: string;
  symbol: string;
  value: number;
  unit: string;
  decimals: number;
  emphasis?: 'primary' | 'secondary' | 'warning';
}

export interface ProgressTableColumn {
  species: string;
  coeff: string;
  initial: string;
  intermediate: string;
  final: string;
}

export interface ProgressTableData {
  reactionEquation: string;
  xLabel: string;
  xCurrent: string;
  xMax: string;
  columns: ProgressTableColumn[];
  limitingNote: string;
}

export interface EquationRow {
  title: string;
  symbolic: string;
  substituted: string;
}

export interface ChartMarker {
  x: number;
  y: number;
  label: string;
  color: string;
}

export interface SimulationSnapshot {
  unitId: UnitId;
  currentX: number;
  currentY: number;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  series: DataPoint[];
  secondarySeries?: DataPoint[];
  secondaryLabel?: string;
  asymptoteY?: number;
  asymptoteLabel?: string;
  regimeBoundaryX?: number;
  regimeLeftLabel?: string;
  regimeRightLabel?: string;
  markers: ChartMarker[];
  readouts: LiveReadout[];
  progressTable?: ProgressTableData;
  equations: EquationRow[];
  examExpectedValue: number;
  visualState: Record<string, number>;
}

const G = 9.81;
const MU0 = 4 * Math.PI * 1e-7;

/**
 * Exact weak-acid (CH3COOH) + strong-base (NaOH) pH via charge balance cubic solver.
 * Solves [H+]^3 + (Ka + Cb_eff)[H+]^2 + (Ka(Cb_eff - Ca_eff) - Kw)[H+] - Ka*Kw = 0
 * by bisection on pH in [0.5, 13.8] for guaranteed monotonic convergence.
 */
export function solveWeakAcidStrongBasePH(
  ca: number,
  vaMl: number,
  cb: number,
  vbMl: number,
  pka: number,
): number {
  const Kw = 1e-14;
  const Ka = Math.pow(10, -pka);
  const vTot = Math.max(vaMl + vbMl, 1e-6);
  const caEff = (ca * vaMl) / vTot;
  const cbEff = (cb * vbMl) / vTot;

  // f(H) = H + cbEff - Kw/H - caEff * Ka / (H + Ka) = 0
  // Note: as pH increases, H decreases, f(H) decreases monotonically.
  const f = (pH: number) => {
    const H = Math.pow(10, -pH);
    return H + cbEff - Kw / H - (caEff * Ka) / (H + Ka);
  };

  let lo = 0.5;
  let hi = 13.8;
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    if (f(mid) > 0) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

/**
 * Main physics & chemistry simulation engine for all 11 Algerian 2026-2027 curriculum units.
 */
export function computeSimulation(
  unitId: UnitId,
  params: Record<string, number>,
  simTime: number,
  precisionTier: PrecisionTier,
): SimulationSnapshot {
  const unit = UNITS_MAP[unitId];
  const noiseAmp = PRECISION_CONFIG[precisionTier].noiseAmplitude;
  const tClamped = Math.max(0, Math.min(unit.maxTime, simTime));

  const noisy = (val: number, seedOffset: number, scale = 1) =>
    val + deterministicNoise(tClamped * 13.7 + seedOffset, noiseAmp * scale);

  switch (unitId) {
    // =========================================================================
    // 3AS UNIT 1: Chemical Kinetics (S2O8^2- + 2I- -> 2SO4^2- + I2)
    // =========================================================================
    case '3as-u1-kinetics': {
      const c1 = params.c1 ?? 0.1; // mol/L in 50 mL
      const c2 = params.c2 ?? 0.3; // mol/L in 50 mL
      const temp = params.temp ?? 25;
      const catalyst = params.catalyst ?? 0;

      const v1 = 0.05; // 50 mL
      const v2 = 0.05; // 50 mL
      const vTot = v1 + v2; // 0.1 L

      const n10 = c1 * v1 * 1000; // mmol of S2O8^2-
      const n20 = c2 * v2 * 1000; // mmol of I-
      const xMax = Math.min(n10, n20 / 2); // mmol

      // Rate constant (temperature + catalyst acceleration)
      const kBase = 0.0115;
      const tempFactor = Math.pow(1.065, temp - 25);
      const catFactor = catalyst >= 0.5 ? 2.4 : 1.0;
      const kEff = kBase * tempFactor * catFactor; // L/(mol*min) scaled to mmol

      // dx/dt = kEff * (n10 - x) * (n20 - 2x) / (vTot * 1000)
      const traj = integrateRK4(0, unit.maxTime, [0], 0.15, (_t, y) => {
        const x = Math.min(xMax, Math.max(0, y[0]));
        const r1 = Math.max(0, n10 - x);
        const r2 = Math.max(0, n20 - 2 * x);
        return [kEff * r1 * r2 * 0.5];
      });

      const series: DataPoint[] = traj.map((p) => ({ x: p.t, y: p.y[0] }));
      const xNow = interpolateY(series, tClamped);

      // Find t_1/2 where x = xMax / 2
      let tHalf = unit.maxTime;
      const halfTarget = xMax * 0.5;
      for (let i = 1; i < series.length; i++) {
        if (series[i].y >= halfTarget) {
          const p0 = series[i - 1];
          const p1 = series[i];
          const frac = (halfTarget - p0.y) / Math.max(p1.y - p0.y, 1e-9);
          tHalf = p0.x + frac * (p1.x - p0.x);
          break;
        }
      }

      const dxDtNow =
        kEff * Math.max(0, n10 - xNow) * Math.max(0, n20 - 2 * xNow) * 0.5;
      const vVolNow = dxDtNow / vTot; // mmol / (L * min)
      const i2ConcMmolL = xNow / vTot;

      const limitingNote =
        n10 < n20 / 2
          ? 'المتفاعل المحد هو شوارد البيروكسوديكبريتات S₂O₈²⁻.'
          : n10 > n20 / 2
            ? 'المتفاعل المحد هو شوارد اليود I⁻.'
            : 'المزيج التفاعلي في شروط ستوكيومترية.';

      return {
        unitId,
        currentX: tClamped,
        currentY: xNow,
        xMin: 0,
        xMax: unit.maxTime,
        yMin: 0,
        yMax: Math.max(xMax * 1.18, 1),
        series,
        asymptoteY: xMax,
        asymptoteLabel: `x_max = ${xMax.toFixed(2)} mmol`,
        markers: [
          {
            x: tHalf,
            y: halfTarget,
            label: `t₁/₂ = ${tHalf.toFixed(2)} min`,
            color: '#F59E0B',
          },
        ],
        readouts: [
          {
            label: 'التقدم اللحظي x(t)',
            symbol: 'x(t)',
            value: noisy(xNow, 1, 0.2),
            unit: 'mmol',
            decimals: 2,
            emphasis: 'primary',
          },
          {
            label: 'السرعة الحجمية للتفاعل',
            symbol: 'v_vol',
            value: Math.max(0, noisy(vVolNow, 2, 0.5)),
            unit: 'mmol/L·min',
            decimals: 2,
          },
          {
            label: 'تركيز ثنائي اليود المتشكل',
            symbol: '[I₂]',
            value: Math.max(0, noisy(i2ConcMmolL, 3, 0.3)),
            unit: 'mmol/L',
            decimals: 2,
          },
          {
            label: 'زمن نصف التفاعل',
            symbol: 't₁/₂',
            value: tHalf,
            unit: 'min',
            decimals: 2,
            emphasis: 'secondary',
          },
        ],
        progressTable: {
          reactionEquation: 'S₂O₈²⁻(aq) + 2 I⁻(aq)  →  2 SO₄²⁻(aq) + I₂(aq)',
          xLabel: 'التقدم (mmol)',
          xCurrent: xNow.toFixed(2),
          xMax: xMax.toFixed(2),
          columns: [
            {
              species: 'S₂O₈²⁻',
              coeff: '1',
              initial: n10.toFixed(2),
              intermediate: Math.max(0, n10 - xNow).toFixed(2),
              final: Math.max(0, n10 - xMax).toFixed(2),
            },
            {
              species: 'I⁻',
              coeff: '2',
              initial: n20.toFixed(2),
              intermediate: Math.max(0, n20 - 2 * xNow).toFixed(2),
              final: Math.max(0, n20 - 2 * xMax).toFixed(2),
            },
            {
              species: 'SO₄²⁻',
              coeff: '2',
              initial: '0.00',
              intermediate: (2 * xNow).toFixed(2),
              final: (2 * xMax).toFixed(2),
            },
            {
              species: 'I₂',
              coeff: '1',
              initial: '0.00',
              intermediate: xNow.toFixed(2),
              final: xMax.toFixed(2),
            },
          ],
          limitingNote,
        },
        equations: [
          {
            title: 'تعريف السرعة الحجمية للتفاعل',
            symbolic: 'v_vol(t) = (1 / V_T) · (dx / dt)',
            substituted: `v_vol(${tClamped.toFixed(1)} min) = (1 / ${vTot.toFixed(2)} L) · ${dxDtNow.toFixed(3)} = ${vVolNow.toFixed(2)} mmol·L⁻¹·min⁻¹`,
          },
          {
            title: 'التقدم الأعظمي x_max',
            symbolic: 'x_max = min(n₀(S₂O₈²⁻), n₀(I⁻)/2)',
            substituted: `x_max = min(${n10.toFixed(2)}, ${(n20 / 2).toFixed(2)}) = ${xMax.toFixed(2)} mmol`,
          },
        ],
        examExpectedValue: tHalf,
        visualState: {
          progressRatio: xMax > 0 ? xNow / xMax : 0,
          tempNorm: (temp - 15) / 45,
          stirSpeed: 1 + (temp - 15) / 30,
          catalystOn: catalyst,
        },
      };
    }

    // =========================================================================
    // 3AS UNIT 2: Vertical Fall in Viscous Fluid (RK4)
    // =========================================================================
    case '3as-u2-mechanics': {
      const mKg = (params.mass ?? 40) / 1000; // kg
      const k = params.kDrag ?? 0.08;
      const rhoFluid = params.fluidDensity ?? 1260;
      const dragMode = params.dragMode ?? 1; // 1 = linear kv, 2 = quadratic kv^2
      const rhoSteel = 7800; // kg/m^3

      const volSphere = mKg / rhoSteel;
      const weightP = mKg * G;
      const archimedes = rhoFluid * volSphere * G;
      const a0 = G * (1 - rhoFluid / rhoSteel);

      const vLim =
        dragMode === 1
          ? (weightP - archimedes) / Math.max(k, 1e-4)
          : Math.sqrt(Math.max(0, weightP - archimedes) / Math.max(k, 1e-4));

      const tau =
        dragMode === 1
          ? mKg / Math.max(k, 1e-4)
          : vLim / Math.max(a0, 1e-4);

      const traj = integrateRK4(0, unit.maxTime, [0, 0], 0.025, (_t, y) => {
        const v = y[0];
        const fDrag = dragMode === 1 ? k * v : k * v * Math.abs(v);
        const dvdt = a0 - fDrag / mKg;
        return [dvdt, v];
      });

      const series: DataPoint[] = traj.map((p) => ({ x: p.t, y: p.y[0] }));
      const distSeries: DataPoint[] = traj.map((p) => ({ x: p.t, y: p.y[1] }));
      const vNow = interpolateY(series, tClamped);
      const zNow = interpolateY(distSeries, tClamped);
      const fDragNow = dragMode === 1 ? k * vNow : k * vNow * vNow;
      const aNow = a0 - fDragNow / mKg;
      const zMax = Math.max(distSeries[distSeries.length - 1]?.y ?? 1, 0.5);

      return {
        unitId,
        currentX: tClamped,
        currentY: vNow,
        xMin: 0,
        xMax: unit.maxTime,
        yMin: 0,
        yMax: Math.max(vLim * 1.2, 0.5),
        series,
        asymptoteY: vLim,
        asymptoteLabel: `v_lim = ${vLim.toFixed(2)} m/s`,
        markers: [
          {
            x: Math.min(tau, unit.maxTime),
            y: interpolateY(series, Math.min(tau, unit.maxTime)),
            label: `τ = ${tau.toFixed(2)} s`,
            color: '#F59E0B',
          },
        ],
        readouts: [
          {
            label: 'السرعة اللحظية v(t)',
            symbol: 'v(t)',
            value: Math.max(0, noisy(vNow, 1, 0.15)),
            unit: 'm/s',
            decimals: 2,
            emphasis: 'primary',
          },
          {
            label: 'السرعة الحدية',
            symbol: 'v_lim',
            value: vLim,
            unit: 'm/s',
            decimals: 2,
            emphasis: 'secondary',
          },
          {
            label: 'التسارع اللحظي a(t)',
            symbol: 'a(t)',
            value: noisy(aNow, 2, 0.2),
            unit: 'm/s²',
            decimals: 2,
          },
          {
            label: 'الزمن المميز للحركة',
            symbol: 'τ',
            value: tau,
            unit: 's',
            decimals: 2,
          },
        ],
        equations: [
          {
            title: 'القانون الثاني لنيوتن على المحور Oz',
            symbolic:
              dragMode === 1
                ? 'dv/dt + (k/m)·v = g·(1 - ρ_f/ρ_s)'
                : 'dv/dt + (k/m)·v² = g·(1 - ρ_f/ρ_s)',
            substituted: `a₀ = ${a0.toFixed(2)} m/s²  |  P = ${weightP.toFixed(3)} N  |  Π = ${archimedes.toFixed(3)} N`,
          },
          {
            title: 'السرعة الحدية في النظام الدائم (dv/dt = 0)',
            symbolic:
              dragMode === 1
                ? 'v_lim = m·a₀ / k'
                : 'v_lim = √(m·a₀ / k)',
            substituted: `v_lim = ${vLim.toFixed(2)} m/s  |  f(t) = ${fDragNow.toFixed(3)} N`,
          },
        ],
        examExpectedValue: vLim,
        visualState: {
          fallProgress: Math.min(1, zNow / zMax),
          vRatio: vLim > 0 ? Math.min(1, vNow / vLim) : 0,
          weightScale: Math.min(1.4, Math.max(0.5, weightP / 0.5)),
          buoyancyRatio: archimedes / Math.max(weightP, 1e-5),
          dragRatio: fDragNow / Math.max(weightP, 1e-5),
        },
      };
    }

    // =========================================================================
    // 3AS UNIT 3: RC & RL Electric Dipoles (RK4)
    // =========================================================================
    case '3as-u3-rc-rl': {
      const isRL = (params.circuitType ?? 0) >= 0.5;
      const isDischarge = (params.phase ?? 0) >= 0.5;
      const E = params.emf ?? 12; // V
      const R = params.resistance ?? 200; // Ohm
      const reactive = params.reactiveVal ?? 100; // uF or mH

      if (!isRL) {
        // RC dipole: C in uF, tau = R * C in seconds -> ms = R * C_uF * 1e-3
        const C = reactive * 1e-6; // F
        const tauS = R * C;
        const tauMs = tauS * 1000;
        const tMaxMs = unit.maxTime; // 100 ms

        const u0 = isDischarge ? E : 0;
        const uTarget = isDischarge ? 0 : E;

        // Solve in ms: duC / dt_ms = (uTarget - uC) / tauMs
        const traj = integrateRK4(0, tMaxMs, [u0], 0.5, (_t, y) => [
          (uTarget - y[0]) / Math.max(tauMs, 0.1),
        ]);

        const series: DataPoint[] = traj.map((p) => ({ x: p.t, y: p.y[0] }));
        const uNow = interpolateY(series, tClamped);
        const iNowMa = ((uTarget - uNow) / R) * 1000; // mA
        const ecMj = 0.5 * C * uNow * uNow * 1000; // mJ

        const uAtTau = interpolateY(series, Math.min(tauMs, tMaxMs));

        return {
          unitId,
          currentX: tClamped,
          currentY: uNow,
          xMin: 0,
          xMax: tMaxMs,
          yMin: 0,
          yMax: Math.max(E * 1.18, 2),
          series,
          asymptoteY: uTarget,
          asymptoteLabel: isDischarge
            ? 'المقارب u_C = 0 V'
            : `المقارب E = ${E.toFixed(1)} V`,
          markers: [
            {
              x: Math.min(tauMs, tMaxMs),
              y: uAtTau,
              label: `τ = ${tauMs.toFixed(1)} ms`,
              color: '#F59E0B',
            },
          ],
          readouts: [
            {
              label: 'التوتر بين طرفي المكثفة',
              symbol: 'u_C(t)',
              value: Math.max(0, noisy(uNow, 1, 0.1)),
              unit: 'V',
              decimals: 2,
              emphasis: 'primary',
            },
            {
              label: 'شدة التيار اللحظي',
              symbol: 'i(t)',
              value: noisy(iNowMa, 2, 0.3),
              unit: 'mA',
              decimals: 2,
            },
            {
              label: 'ثابت الزمن RC',
              symbol: 'τ',
              value: tauMs,
              unit: 'ms',
              decimals: 2,
              emphasis: 'secondary',
            },
            {
              label: 'الطاقة الكهربائية المخزنة',
              symbol: 'E_c',
              value: Math.max(0, ecMj),
              unit: 'mJ',
              decimals: 2,
            },
          ],
          equations: [
            {
              title: 'المعادلة التفاضلية للتوتر u_C(t)',
              symbolic: isDischarge
                ? 'R·C · (du_C/dt) + u_C = 0'
                : 'R·C · (du_C/dt) + u_C = E',
              substituted: `τ = R·C = ${R} × ${reactive} µF = ${tauMs.toFixed(2)} ms`,
            },
            {
              title: 'الطاقة المخزنة في المكثفة',
              symbolic: 'E_c(t) = ½ · C · u_C²(t)',
              substituted: `E_c(${tClamped.toFixed(1)} ms) = ${ecMj.toFixed(2)} mJ  |  E_c(max) = ${(0.5 * C * E * E * 1000).toFixed(2)} mJ`,
            },
          ],
          examExpectedValue: tauMs,
          visualState: {
            isRL: 0,
            isDischarge: isDischarge ? 1 : 0,
            chargeRatio: E > 0 ? uNow / E : 0,
            currentRatio: Math.abs(iNowMa) / Math.max((E / R) * 1000, 1),
            switchClosed: isDischarge ? 0 : 1,
          },
        };
      } else {
        // RL dipole: L in mH (scaled x10 for crisp ms observation), r_coil = 10 Ohm
        const rCoil = 10;
        const rTot = R + rCoil;
        const L = reactive * 0.01; // 0.2 H to 2.5 H (gives tau in 1..40 ms)
        const tauMs = (L / rTot) * 1000;
        const iMaxMa = (E / rTot) * 1000;
        const tMaxMs = unit.maxTime;

        const i0 = isDischarge ? iMaxMa : 0;
        const iTarget = isDischarge ? 0 : iMaxMa;

        const traj = integrateRK4(0, tMaxMs, [i0], 0.5, (_t, y) => [
          (iTarget - y[0]) / Math.max(tauMs, 0.1),
        ]);

        const series: DataPoint[] = traj.map((p) => ({ x: p.t, y: p.y[0] }));
        const iNowMa = interpolateY(series, tClamped);
        const iNowA = iNowMa / 1000;
        const uLNow = isDischarge
          ? -R * iNowA
          : E - R * iNowA;
        const elMj = 0.5 * L * iNowA * iNowA * 1000;
        const iAtTau = interpolateY(series, Math.min(tauMs, tMaxMs));

        return {
          unitId,
          currentX: tClamped,
          currentY: iNowMa,
          xMin: 0,
          xMax: tMaxMs,
          yMin: 0,
          yMax: Math.max(iMaxMa * 1.18, 5),
          series,
          asymptoteY: iTarget,
          asymptoteLabel: isDischarge
            ? 'المقارب i = 0 mA'
            : `I₀ = ${iMaxMa.toFixed(1)} mA`,
          markers: [
            {
              x: Math.min(tauMs, tMaxMs),
              y: iAtTau,
              label: `τ = ${tauMs.toFixed(2)} ms`,
              color: '#F59E0B',
            },
          ],
          readouts: [
            {
              label: 'شدة التيار في الوشيعة',
              symbol: 'i(t)',
              value: Math.max(0, noisy(iNowMa, 1, 0.2)),
              unit: 'mA',
              decimals: 2,
              emphasis: 'primary',
            },
            {
              label: 'التوتر بين طرفي الوشيعة',
              symbol: 'u_b(t)',
              value: noisy(uLNow, 2, 0.1),
              unit: 'V',
              decimals: 2,
            },
            {
              label: 'ثابت الزمن RL',
              symbol: 'τ',
              value: tauMs,
              unit: 'ms',
              decimals: 2,
              emphasis: 'secondary',
            },
            {
              label: 'الطاقة المغناطيسية المخزنة',
              symbol: 'E_L',
              value: Math.max(0, elMj),
              unit: 'mJ',
              decimals: 3,
            },
          ],
          equations: [
            {
              title: 'المعادلة التفاضلية لشدة التيار i(t)',
              symbolic: isDischarge
                ? 'L · (di/dt) + (R + r)·i = 0'
                : 'L · (di/dt) + (R + r)·i = E',
              substituted: `τ = L/(R+r) = ${L.toFixed(2)} H / ${rTot} Ω = ${tauMs.toFixed(2)} ms`,
            },
            {
              title: 'الطاقة المغناطيسية المخزنة في الوشيعة',
              symbolic: 'E_L(t) = ½ · L · i²(t)',
              substituted: `I₀ = E/(R+r) = ${iMaxMa.toFixed(1)} mA  |  E_L = ${elMj.toFixed(3)} mJ`,
            },
          ],
          examExpectedValue: tauMs,
          visualState: {
            isRL: 1,
            isDischarge: isDischarge ? 1 : 0,
            chargeRatio: iMaxMa > 0 ? iNowMa / iMaxMa : 0,
            currentRatio: iMaxMa > 0 ? iNowMa / iMaxMa : 0,
            switchClosed: isDischarge ? 0 : 1,
          },
        };
      }
    }

    // =========================================================================
    // 3AS UNIT 4: Acid-Base Equilibrium & pH-metric Titration
    // =========================================================================
    case '3as-u4-acids-bases': {
      const ca = params.ca ?? 0.1;
      const va = params.va ?? 20;
      const cb = params.cb ?? 0.15;
      const pka = params.pka ?? 4.75;

      const vbMax = unit.maxTime; // 25 mL
      const vbEq = (ca * va) / cb;
      const phEq = solveWeakAcidStrongBasePH(ca, va, cb, vbEq, pka);
      const ph0 = solveWeakAcidStrongBasePH(ca, va, cb, 0, pka);
      const tauF0 = Math.pow(10, -ph0) / Math.max(ca, 1e-6);

      const series: DataPoint[] = [];
      const derivSeries: DataPoint[] = [];
      const steps = 125;
      for (let i = 0; i <= steps; i++) {
        const vb = (i / steps) * vbMax;
        const ph = solveWeakAcidStrongBasePH(ca, va, cb, vb, pka);
        series.push({ x: vb, y: ph });
      }
      for (let i = 0; i < series.length; i++) {
        const prev = series[Math.max(0, i - 1)];
        const next = series[Math.min(series.length - 1, i + 1)];
        const d = (next.y - prev.y) / Math.max(next.x - prev.x, 1e-6);
        derivSeries.push({ x: series[i].x, y: Math.min(13.5, d * 0.65) });
      }

      const vbNow = tClamped;
      const phNow = solveWeakAcidStrongBasePH(ca, va, cb, vbNow, pka);

      // Stoichiometry in mmol at current vbNow
      const nAcid0 = ca * va; // mmol
      const nBaseAdded = cb * vbNow; // mmol
      const xEq = nAcid0;
      const xNow = Math.min(nAcid0, nBaseAdded);

      const markers: ChartMarker[] = [];
      if (vbEq <= vbMax) {
        markers.push({
          x: vbEq,
          y: phEq,
          label: `E (${vbEq.toFixed(1)} mL, pH=${phEq.toFixed(2)})`,
          color: '#F59E0B',
        });
        markers.push({
          x: vbEq * 0.5,
          y: pka,
          label: `نصف التكافؤ pH=pKa=${pka.toFixed(2)}`,
          color: '#38BDF8',
        });
      }

      return {
        unitId,
        currentX: vbNow,
        currentY: phNow,
        xMin: 0,
        xMax: vbMax,
        yMin: 0,
        yMax: 14,
        series,
        secondarySeries: derivSeries,
        secondaryLabel: 'المنحنى المشتق dpH/dV_b (مُعاير)',
        markers,
        readouts: [
          {
            label: 'الـ pH المقاس لحظياً',
            symbol: 'pH',
            value: Math.min(14, Math.max(0, noisy(phNow, 1, 0.05))),
            unit: '',
            decimals: 2,
            emphasis: 'primary',
          },
          {
            label: 'حجم الأساس المسكوب',
            symbol: 'V_b',
            value: vbNow,
            unit: 'mL',
            decimals: 2,
          },
          {
            label: 'حجم التكافؤ النظري',
            symbol: 'V_bE',
            value: vbEq,
            unit: 'mL',
            decimals: 2,
            emphasis: 'secondary',
          },
          {
            label: 'نسبة التقدم الابتدائي للحمض',
            symbol: 'τ_f0',
            value: tauF0 * 100,
            unit: '%',
            decimals: 2,
          },
        ],
        progressTable: {
          reactionEquation: 'CH₃COOH(aq) + HO⁻(aq)  →  CH₃COO⁻(aq) + H₂O(l)',
          xLabel: 'كمية المادة (mmol)',
          xCurrent: xNow.toFixed(2),
          xMax: xEq.toFixed(2),
          columns: [
            {
              species: 'CH₃COOH',
              coeff: '1',
              initial: nAcid0.toFixed(2),
              intermediate: Math.max(0, nAcid0 - xNow).toFixed(2),
              final: '0.00 (عند E)',
            },
            {
              species: 'HO⁻',
              coeff: '1',
              initial: nBaseAdded.toFixed(2),
              intermediate: Math.max(0, nBaseAdded - xNow).toFixed(2),
              final: '0.00 (عند E)',
            },
            {
              species: 'CH₃COO⁻',
              coeff: '1',
              initial: '0.00',
              intermediate: xNow.toFixed(2),
              final: xEq.toFixed(2),
            },
          ],
          limitingNote:
            vbNow < vbEq - 0.1
              ? 'قبل التكافؤ: المتفاعل المحد هو الشوارد المضافة HO⁻.'
              : vbNow > vbEq + 0.1
                ? 'بعد التكافؤ: الحمض استُهلك كلياً والوسط قاعدي بوجود فائض HO⁻.'
                : 'عند نقطة التكافؤ E: المزيج ستوكيومتري و pH_E > 7 (الكاشف الأنسب: الفينول فتالين).',
        },
        equations: [
          {
            title: 'علاقة التكافؤ الحمضي-الأساسي',
            symbolic: 'C_a · V_a = C_b · V_bE',
            substituted: `V_bE = (${ca.toFixed(2)} × ${va}) / ${cb.toFixed(2)} = ${vbEq.toFixed(2)} mL  |  pH_E = ${phEq.toFixed(2)}`,
          },
          {
            title: 'علاقة هندرسون في مجال المحلول المنظم',
            symbolic: 'pH = pK_a + log([A⁻] / [AH])',
            substituted: `عند V_bE/2 = ${(vbEq / 2).toFixed(2)} mL  ⇒  pH = pK_a = ${pka.toFixed(2)}`,
          },
        ],
        examExpectedValue: vbEq,
        visualState: {
          vbRatio: vbNow / vbMax,
          phNorm: phNow / 14,
          isPastEquivalence: phNow > 8.2 ? 1 : 0,
          isDripping: vbNow > 0.05 && vbNow < vbMax ? 1 : 0,
        },
      };
    }

    // =========================================================================
    // 3AS UNIT 5: Nuclear Radioactive Decay (RK4)
    // =========================================================================
    case '3as-u5-nuclear': {
      const n0 = params.n0 ?? 80; // x10^3 nuclei
      const tHalf = params.tHalf ?? 12; // s
      const decayMode = params.decayMode ?? 0;

      const lambda = Math.LN2 / Math.max(tHalf, 0.5);
      const tau = 1 / lambda;

      const traj = integrateRK4(0, unit.maxTime, [n0], 0.25, (_t, y) => [
        -lambda * y[0],
      ]);

      const series: DataPoint[] = traj.map((p) => ({ x: p.t, y: p.y[0] }));
      const nNow = interpolateY(series, tClamped);
      const aNow = lambda * nNow; // x10^3 Bq
      const decayedNow = n0 - nNow;

      const modeEq =
        decayMode === 0
          ? '²³⁸₉₂U → ²³⁴₉₀Th + ⁴₂He (إشعاع α)'
          : decayMode === 1
            ? '¹⁴₆C → ¹⁴₇N + ⁰₋₁e (إشعاع β⁻)'
            : '³⁰₁₅P → ³⁰₁₄Si + ⁰₊₁e (إشعاع β⁺)';

      return {
        unitId,
        currentX: tClamped,
        currentY: nNow,
        xMin: 0,
        xMax: unit.maxTime,
        yMin: 0,
        yMax: n0 * 1.15,
        series,
        asymptoteY: 0,
        asymptoteLabel: 'المقارب N = 0',
        markers: [
          {
            x: Math.min(tHalf, unit.maxTime),
            y: n0 * 0.5,
            label: `t₁/₂ = ${tHalf.toFixed(1)} s`,
            color: '#F59E0B',
          },
          {
            x: Math.min(tau, unit.maxTime),
            y: n0 * Math.exp(-1),
            label: `τ = ${tau.toFixed(2)} s`,
            color: '#38BDF8',
          },
        ],
        readouts: [
          {
            label: 'الأنوية غير المتفككة N(t)',
            symbol: 'N(t)',
            value: Math.max(0, noisy(nNow, 1, 0.6)),
            unit: '×10³',
            decimals: 2,
            emphasis: 'primary',
          },
          {
            label: 'النشاط الإشعاعي A(t)',
            symbol: 'A(t)',
            value: Math.max(0, noisy(aNow, 2, 0.15)),
            unit: 'kBq',
            decimals: 2,
          },
          {
            label: 'ثابت الزمن الإشعاعي',
            symbol: 'τ',
            value: tau,
            unit: 's',
            decimals: 2,
            emphasis: 'secondary',
          },
          {
            label: 'الأنوية المتفككة N_d(t)',
            symbol: 'N_d',
            value: Math.max(0, decayedNow),
            unit: '×10³',
            decimals: 2,
          },
        ],
        equations: [
          {
            title: 'معادلة التفكك النووي (قانونا صودي)',
            symbolic: modeEq,
            substituted: `λ = ln(2)/t₁/₂ = ${lambda.toFixed(4)} s⁻¹  |  τ = 1/λ = ${tau.toFixed(2)} s`,
          },
          {
            title: 'قانون التناقص الإشعاعي والنشاط',
            symbolic: 'N(t) = N₀ · e^(-λt)   |   A(t) = λ · N(t)',
            substituted: `N(${tClamped.toFixed(1)} s) = ${nNow.toFixed(2)}×10³  |  A = ${aNow.toFixed(2)} kBq`,
          },
        ],
        examExpectedValue: tau,
        visualState: {
          remainingRatio: n0 > 0 ? nNow / n0 : 0,
          activityRatio: n0 > 0 ? nNow / n0 : 0,
          decayMode,
        },
      };
    }

    // =========================================================================
    // 3AS UNIT 6: Esterification Equilibrium Control (RK4)
    // =========================================================================
    case '3as-u6-esterification': {
      const nA = params.nAcid ?? 1.0;
      const nB = params.nAlcohol ?? 1.0;
      const alcoholClass = Math.round(params.alcoholClass ?? 0); // 0 primary (67%), 1 secondary (60%), 2 tertiary (~8%)
      const catalystOn = (params.catalyst ?? 1) >= 0.5;
      const heatingOn = (params.heating ?? 1) >= 0.5;
      const waterRemoval = (params.waterRemoval ?? 0) >= 0.5;

      const K = alcoholClass === 0 ? 4.0 : alcoholClass === 1 ? 2.25 : 0.008;
      const theoreticalEquimolarPct =
        alcoholClass === 0 ? 66.7 : alcoholClass === 1 ? 60.0 : 8.2;
      const kineticFactor =
        (catalystOn ? 2.0 : 0.55) * (heatingOn ? 1.55 : 0.5);
      const k1 = 0.042 * kineticFactor;
      const k2 = waterRemoval ? 0.002 * kineticFactor : k1 / K;

      const xMax = Math.min(nA, nB);

      const kEff = k1 / k2;
      const A = kEff - 1;
      const B = -kEff * (nA + nB);
      const C = kEff * nA * nB;
      const disc = Math.max(0, B * B - 4 * A * C);
      const xEq = Math.abs(A) < 1e-6 ? -C / B : (-B - Math.sqrt(disc)) / (2 * A);
      const yieldPercent = (xEq / Math.max(xMax, 1e-6)) * 100;

      const series = memoizeTrajectory(
        `sim-3as-u6|${nA}|${nB}|${alcoholClass}|${catalystOn ? 1 : 0}|${heatingOn ? 1 : 0}|${waterRemoval ? 1 : 0}|${unit.maxTime}`,
        () => {
          const traj = integrateRK4(0, unit.maxTime, [0], 0.25, (_t, y) => {
            const x = Math.max(0, Math.min(xMax, y[0]));
            const dx = k1 * (nA - x) * (nB - x) - k2 * x * x;
            return [dx];
          });
          return traj.map((p) => ({ x: p.t, y: p.y[0] }));
        },
      );
      const xNow = interpolateY(series, tClamped);
      const liveYieldPct = (xNow / Math.max(xMax, 1e-6)) * 100;
      const qNow =
        (nA - xNow) * (nB - xNow) > 1e-6
          ? (xNow * xNow) / ((nA - xNow) * (nB - xNow))
          : K;

      const alcoholLabel =
        alcoholClass === 0
          ? 'كحول أولي (مردود نظري 67%)'
          : alcoholClass === 1
            ? 'كحول ثانوي (مردود نظري 60%)'
            : 'كحول ثالثي (مردود نظري 5–10%)';

      return {
        unitId,
        currentX: tClamped,
        currentY: xNow,
        xMin: 0,
        xMax: unit.maxTime,
        yMin: 0,
        yMax: Math.max(xMax * 1.18, 0.5),
        series,
        asymptoteY: xEq,
        asymptoteLabel: `x_f = ${xEq.toFixed(2)} mol (r=${yieldPercent.toFixed(1)}%)`,
        markers: [
          {
            x: unit.maxTime * 0.8,
            y: xEq,
            label: `التوازن r = ${yieldPercent.toFixed(1)}%`,
            color: '#F59E0B',
          },
        ],
        readouts: [
          {
            label: 'كمية الأستر المتشكل n(E)',
            symbol: 'n(E)',
            value: Math.max(0, noisy(xNow, 1, 0.015)),
            unit: 'mol',
            decimals: 2,
            emphasis: 'primary',
          },
          {
            label: 'مردود الأسترة النهائي r',
            symbol: 'r',
            value: yieldPercent,
            unit: '%',
            decimals: 1,
            emphasis: 'secondary',
          },
          {
            label: 'المردود النظري (متساوي المولات)',
            symbol: 'r_th',
            value: theoreticalEquimolarPct,
            unit: '%',
            decimals: 1,
          },
          {
            label: 'المردود اللحظي r(t)',
            symbol: 'r(t)',
            value: liveYieldPct,
            unit: '%',
            decimals: 1,
          },
          {
            label: 'كسر التفاعل اللحظي Q_r',
            symbol: 'Q_r',
            value: Math.min(99, Math.max(0, qNow)),
            unit: '',
            decimals: 2,
          },
          {
            label: 'ثابت التوازن K',
            symbol: 'K',
            value: K,
            unit: '',
            decimals: 3,
          },
        ],
        progressTable: {
          reactionEquation: 'R-COOH + R′-OH  ⇌  R-COO-R′ (أستر) + H₂O',
          xLabel: 'كمية المادة (mol)',
          xCurrent: xNow.toFixed(2),
          xMax: xMax.toFixed(2),
          columns: [
            {
              species: 'الحمض R-COOH',
              coeff: '1',
              initial: nA.toFixed(2),
              intermediate: Math.max(0, nA - xNow).toFixed(2),
              final: Math.max(0, nA - xEq).toFixed(2),
            },
            {
              species: 'الكحول R′-OH',
              coeff: '1',
              initial: nB.toFixed(2),
              intermediate: Math.max(0, nB - xNow).toFixed(2),
              final: Math.max(0, nB - xEq).toFixed(2),
            },
            {
              species: 'الأستر E',
              coeff: '1',
              initial: '0.00',
              intermediate: xNow.toFixed(2),
              final: xEq.toFixed(2),
            },
            {
              species: 'الماء H₂O',
              coeff: '1',
              initial: '0.00',
              intermediate: waterRemoval ? 'مسحوب' : xNow.toFixed(2),
              final: waterRemoval ? 'مسحوب' : xEq.toFixed(2),
            },
          ],
          limitingNote: waterRemoval
            ? 'سحب الماء بالتقطير يمنع التفاعل العكسي ويرفع المردود ليقارب 100%.'
            : `${alcoholLabel}. ${catalystOn ? 'حمض الكبريت H₂SO₄' : 'غياب الوسيط'} و${heatingOn ? 'التسخين المرتد' : 'الحرارة العادية'} يؤثران على السرعة دون تغيير المردود النهائي r.`,
        },
        equations: [
          {
            title: 'مقارنة مردود الأسترة التجريبي بالمردود النظري حسب صنف الكحول',
            symbolic: 'r = (x_f / x_max) × 100   |   أولي 67% · ثانوي 60% · ثالثي 5–10%',
            substituted: `r = (${xEq.toFixed(3)} / ${xMax.toFixed(2)}) × 100 = ${yieldPercent.toFixed(1)}% (المرجع المتساوي المولات: ${theoreticalEquimolarPct.toFixed(1)}%)`,
          },
          {
            title: 'ثابت التوازن الكيميائي K وعوامل السرعة (التسخين + H₂SO₄)',
            symbolic: 'K = x_f² / [(n_A - x_f)(n_B - x_f)]',
            substituted: `K = ${K.toFixed(3)}  |  Q_r(${tClamped.toFixed(1)} min) = ${Math.min(99, qNow).toFixed(2)}`,
          },
        ],
        examExpectedValue: yieldPercent,
        visualState: {
          esterRatio: xMax > 0 ? xNow / xMax : 0,
          heatingOn: heatingOn ? 1 : 0.15,
          catalystOn: catalystOn ? 1 : 0,
          waterRemoval: waterRemoval ? 1 : 0,
        },
      };
    }

    // =========================================================================
    // 2AS UNIT 1: Work, Kinetic Energy & Elastic Potential Energy (RK4)
    // =========================================================================
    case '2as-u1-work-energy': {
      const k = params.stiffness ?? 120; // N/m
      const x0M = (params.compression ?? 15) / 100; // m
      const m = params.mass ?? 0.5; // kg
      const alphaRad = ((params.angleDeg ?? 15) * Math.PI) / 180;
      const friction = params.friction ?? 0.2; // N

      const epe0 = 0.5 * k * x0M * x0M;

      const { ecSeries, epeSeries, sSeries, vSeries, sMax } = memoizeTrajectory(
        `sim-2as-u1|${k}|${x0M}|${m}|${alphaRad}|${friction}|${unit.maxTime}`,
        () => {
          const dt = 0.015;
          const steps = Math.max(1, Math.ceil(unit.maxTime / dt));
          const h = unit.maxTime / steps;
          const deriv = (_t: number, y: number[]) => {
            const s = y[0];
            const v = y[1];
            const fSpring = s < 0 ? -k * s : 0; // pushes forward while compressed
            const fGrav = -m * G * Math.sin(alphaRad);
            const fDrive = fSpring + fGrav;
            if (Math.abs(v) < 1e-6 && Math.abs(fDrive) <= friction) {
              return [0, 0];
            }
            const fFric =
              friction > 0
                ? -(Math.abs(v) < 1e-6 ? Math.sign(fDrive) : Math.tanh(v / 2e-3)) *
                  friction
                : 0;
            const a = (fDrive + fFric) / m;
            return [v, a];
          };

          const traj: { t: number; y: number[] }[] = [{ t: 0, y: [-x0M, 0] }];
          let curY = [-x0M, 0];
          for (let stepIdx = 0; stepIdx < steps; stepIdx++) {
            const tCur = stepIdx * h;
            const nextY = rk4Step(tCur, curY, h, deriv);
            const prevV = curY[1];
            const nextV = nextY[1];
            const fSpringNext = nextY[0] < 0 ? -k * nextY[0] : 0;
            const fDriveNext = fSpringNext - m * G * Math.sin(alphaRad);
            if (
              prevV * nextV <= 0 &&
              Math.abs(prevV - nextV) > 0 &&
              Math.abs(fDriveNext) <= friction
            ) {
              nextY[1] = 0;
            }
            curY = nextY;
            traj.push({ t: (stepIdx + 1) * h, y: curY });
          }

          const ecs: DataPoint[] = [];
          const epes: DataPoint[] = [];
          const ss: DataPoint[] = [];
          const vs: DataPoint[] = [];
          let maxS = 0.4;

          for (const p of traj) {
            const s = p.y[0];
            const v = p.y[1];
            const ec = 0.5 * m * v * v;
            const epe = s < 0 ? 0.5 * k * s * s : 0;
            if (s > maxS) maxS = s;
            ecs.push({ x: p.t, y: ec });
            epes.push({ x: p.t, y: epe });
            ss.push({ x: p.t, y: s });
            vs.push({ x: p.t, y: v });
          }

          return {
            ecSeries: ecs,
            epeSeries: epes,
            sSeries: ss,
            vSeries: vs,
            sMax: maxS,
          };
        },
      );

      const ecNow = interpolateY(ecSeries, tClamped);
      const epeNow = interpolateY(epeSeries, tClamped);
      const sNow = interpolateY(sSeries, tClamped);
      const vNow = interpolateY(vSeries, tClamped);
      const hNow = Math.max(0, (sNow + x0M) * Math.sin(alphaRad));
      const eppNow = m * G * hNow;
      const emNow = ecNow + epeNow + eppNow;
      const workFric = emNow - epe0;

      return {
        unitId,
        currentX: tClamped,
        currentY: ecNow,
        xMin: 0,
        xMax: unit.maxTime,
        yMin: 0,
        yMax: Math.max(epe0 * 1.2, 0.5),
        series: ecSeries,
        secondarySeries: epeSeries,
        secondaryLabel: 'الطاقة الكامنة المرونية E_pe(t)',
        asymptoteY: epe0,
        asymptoteLabel: `E_pe0 = ${epe0.toFixed(2)} J`,
        markers: [
          {
            x: 0,
            y: epe0,
            label: `E_pe0 = ${epe0.toFixed(2)} J`,
            color: '#F59E0B',
          },
        ],
        readouts: [
          {
            label: 'الطاقة الحركية E_c',
            symbol: 'E_c',
            value: Math.max(0, noisy(ecNow, 1, 0.02)),
            unit: 'J',
            decimals: 2,
            emphasis: 'primary',
          },
          {
            label: 'الطاقة الكامنة المرونية',
            symbol: 'E_pe',
            value: Math.max(0, epeNow),
            unit: 'J',
            decimals: 2,
            emphasis: 'secondary',
          },
          {
            label: 'الطاقة الكامنة الثقالية',
            symbol: 'E_pp',
            value: Math.max(0, eppNow),
            unit: 'J',
            decimals: 2,
          },
          {
            label: 'سرعة الجسم المنزلق',
            symbol: 'v(t)',
            value: noisy(vNow, 2, 0.05),
            unit: 'm/s',
            decimals: 2,
          },
        ],
        equations: [
          {
            title: 'معادلة انحفاظ الطاقة (الجملة: جسم + نابض + أرض)',
            symbolic: 'E_c + E_pe + E_pp = E_pe0 + W(f)',
            substituted: `${ecNow.toFixed(2)} + ${epeNow.toFixed(2)} + ${eppNow.toFixed(2)} = ${emNow.toFixed(2)} J  (W(f) = ${workFric.toFixed(2)} J)`,
          },
          {
            title: 'الطاقة الكامنة المرونية الابتدائية',
            symbolic: 'E_pe0 = ½ · k · x₀²',
            substituted: `E_pe0 = 0.5 × ${k} × (${x0M.toFixed(2)})² = ${epe0.toFixed(2)} J`,
          },
        ],
        examExpectedValue: epe0,
        visualState: {
          sNorm: (sNow + x0M) / Math.max(sMax + x0M, 0.5),
          springCompressionRatio: sNow < 0 ? Math.abs(sNow) / Math.max(x0M, 0.01) : 0,
          angleDeg: params.angleDeg ?? 15,
          speedNorm: Math.min(1, Math.abs(vNow) / 4),
          ecNow,
          epeNow,
          eppNow,
          epe0,
          emNow,
          workFric,
        },
      };
    }

    // =========================================================================
    // 2AS UNIT 2: Conductimetric Titration (Kohlrausch Law)
    // =========================================================================
    case '2as-u2-conductimetry': {
      const ca = params.ca ?? 10; // mmol/L (= mol/m^3)
      const va = params.va ?? 200; // mL
      const cb = params.cb ?? 200; // mmol/L

      // Ionic molar conductivities (mS*m^2/mol)
      const lamH3O = 35.0;
      const lamCl = 7.63;
      const lamNa = 5.01;
      const lamOH = 19.9;

      const vbMax = unit.maxTime; // 25 mL
      const vbEq = (ca * va) / cb; // mL

      // sigma in mS/cm = 0.01 * sum(lambda_i [mS*m^2/mol] * C_i [mol/m^3])
      const calcSigma = (vb: number) => {
        const vTot = va + vb;
        const nH3O0 = ca * va; // umol
        const nCl = ca * va;
        const nNa = cb * vb;
        const nH3O = Math.max(0, nH3O0 - nNa);
        const nOH = Math.max(0, nNa - nH3O0);

        const cH3O = nH3O / vTot; // mol/m^3
        const cCl = nCl / vTot;
        const cNa = nNa / vTot;
        const cOH = nOH / vTot;

        const sigmaMSm =
          lamH3O * cH3O + lamCl * cCl + lamNa * cNa + lamOH * cOH; // mS/m
        return sigmaMSm * 0.01; // mS/cm
      };

      const series: DataPoint[] = [];
      for (let i = 0; i <= 100; i++) {
        const vb = (i / 100) * vbMax;
        series.push({ x: vb, y: calcSigma(vb) });
      }

      const vbNow = tClamped;
      const sigmaNow = calcSigma(vbNow);
      const sigmaEq = calcSigma(vbEq);
      const kCell = 1.0; // cm (1 cm^-1 -> G(mS) = sigma(mS/cm) * 1)
      const gNow = sigmaNow * kCell;
      const yMax = Math.max(...series.map((p) => p.y)) * 1.18;

      const nAcid0 = (ca * va) / 1000; // mmol
      const nBaseNow = (cb * vbNow) / 1000; // mmol
      const xNow = Math.min(nAcid0, nBaseNow);

      // Two intersecting straight guide lines highlighting the graphical V_bE intersection
      const g0 = calcSigma(0) * kCell;
      const gEq = sigmaEq * kCell;
      const gEnd = calcSigma(vbMax) * kCell;
      const intersectionLines: DataPoint[] = [
        { x: 0, y: g0 },
        { x: vbEq, y: gEq },
        { x: vbMax, y: gEnd },
      ];

      return {
        unitId,
        currentX: vbNow,
        currentY: gNow,
        xMin: 0,
        xMax: vbMax,
        yMin: 0,
        yMax,
        series,
        secondarySeries: intersectionLines,
        secondaryLabel: 'تقاطع المستقيمين عند V_bE',
        markers:
          vbEq <= vbMax
            ? [
                {
                  x: vbEq,
                  y: gEq,
                  label: `نقطة التكافؤ V_bE = ${vbEq.toFixed(1)} mL`,
                  color: '#F59E0B',
                },
              ]
            : [],
        readouts: [
          {
            label: 'الناقلية النوعية σ',
            symbol: 'σ',
            value: Math.max(0, noisy(sigmaNow, 1, 0.03)),
            unit: 'mS/cm',
            decimals: 2,
            emphasis: 'primary',
          },
          {
            label: 'الناقلية الكهربائية G',
            symbol: 'G',
            value: Math.max(0, noisy(gNow, 2, 0.03)),
            unit: 'mS',
            decimals: 2,
          },
          {
            label: 'حجم NaOH المسكوب',
            symbol: 'V_b',
            value: vbNow,
            unit: 'mL',
            decimals: 2,
          },
          {
            label: 'حجم التكافؤ V_bE',
            symbol: 'V_bE',
            value: vbEq,
            unit: 'mL',
            decimals: 2,
            emphasis: 'secondary',
          },
        ],
        progressTable: {
          reactionEquation: 'H₃O⁺(aq) + HO⁻(aq)  →  2 H₂O(l)   (Cl⁻, Na⁺ متفرجة)',
          xLabel: 'كمية المادة (mmol)',
          xCurrent: xNow.toFixed(2),
          xMax: nAcid0.toFixed(2),
          columns: [
            {
              species: 'H₃O⁺',
              coeff: '1',
              initial: nAcid0.toFixed(2),
              intermediate: Math.max(0, nAcid0 - xNow).toFixed(2),
              final: '0.00 (عند E)',
            },
            {
              species: 'HO⁻',
              coeff: '1',
              initial: nBaseNow.toFixed(2),
              intermediate: Math.max(0, nBaseNow - xNow).toFixed(2),
              final: '0.00 (عند E)',
            },
            {
              species: 'Na⁺ (متفرجة)',
              coeff: '—',
              initial: nBaseNow.toFixed(2),
              intermediate: nBaseNow.toFixed(2),
              final: nAcid0.toFixed(2),
            },
            {
              species: 'Cl⁻ (متفرجة)',
              coeff: '—',
              initial: nAcid0.toFixed(2),
              intermediate: nAcid0.toFixed(2),
              final: nAcid0.toFixed(2),
            },
          ],
          limitingNote:
            'قبل التكافؤ تتناقص σ لأن λ(H₃O⁺)=35 > λ(Na⁺)=5.01، وبعد التكافؤ تتزايد بظهور HO⁻ (λ=19.9).',
        },
        equations: [
          {
            title: 'قانون كولروش للناقلية النوعية',
            symbolic: 'σ = Σ λ_i · [X_i]',
            substituted: `σ(${vbNow.toFixed(1)} mL) = ${sigmaNow.toFixed(2)} mS/cm  |  σ_min(E) = ${sigmaEq.toFixed(2)} mS/cm`,
          },
          {
            title: 'حساب التركيز المجهول عند التكافؤ',
            symbolic: 'C_a = (C_b · V_bE) / V_a',
            substituted: `C_a = (${cb} × ${vbEq.toFixed(2)}) / ${va} = ${ca.toFixed(1)} mmol/L`,
          },
        ],
        examExpectedValue: vbEq,
        visualState: {
          vbRatio: vbNow / vbMax,
          vbNow,
          gVal: gNow,
          sigmaVal: sigmaNow,
          sigmaNorm: Math.min(1, sigmaNow / Math.max(yMax, 1)),
          isDripping: vbNow > 0.05 && vbNow < vbMax ? 1 : 0,
        },
      };
    }

    // =========================================================================
    // 2AS UNIT 3: Solenoid Magnetic Field
    // =========================================================================
    case '2as-u3-magnetic-field': {
      const iSet = params.current ?? 2.0; // A
      const turns = params.turns ?? 500;
      const lengthM = (params.lengthCm ?? 40) / 100;
      const polarity = (params.polarity ?? 1) >= 0.5 ? 1 : -1;
      const sourceType = Math.round(params.sourceType ?? 2); // 0: straight wire, 1: flat coil, 2: long solenoid

      const nDensity = turns / lengthM; // turns/m
      const wireDistM = 0.02; // 2 cm distance from straight wire
      const flatCoilRadiusM = 0.08; // 8 cm flat coil radius
      const flatTurns = Math.round(turns / 10);
      const bEarthMt = 0.02; // 20 uT = 0.02 mT

      const activeI = tClamped > 0.05 ? Math.min(5, tClamped) : iSet;
      const bAt = (iVal: number) => {
        if (sourceType === 0) {
          // Straight wire: B = mu0 * I / (2*pi*d)
          return ((MU0 * iVal) / (2 * Math.PI * wireDistM)) * 1000 * 10; // scaled clearly in 0.1 mT lab probe
        }
        if (sourceType === 1) {
          // Flat circular coil: B = mu0 * N * I / (2*R)
          return ((MU0 * flatTurns * iVal) / (2 * flatCoilRadiusM)) * 1000;
        }
        // Long solenoid: B = mu0 * (N/L) * I
        return MU0 * nDensity * iVal * 1000; // mT
      };

      const series: DataPoint[] = [];
      for (let k = 0; k <= 50; k++) {
        const iVal = (k / 50) * 5;
        series.push({ x: iVal, y: bAt(iVal) });
      }

      const bNowMt = bAt(activeI);
      const bSetMt = bAt(iSet);
      const deflectionDeg =
        (Math.atan2(polarity * bNowMt, bEarthMt * 15) * 180) / Math.PI;

      const eqTitle =
        sourceType === 0
          ? 'الحقل المغناطيسي المتولد عن سلك مستقيم طويل'
          : sourceType === 1
            ? 'الحقل المغناطيسي في مركز وشيعة مسطحة'
            : 'شدة الحقل المغناطيسي داخل وشيعة حلزونية طويلة';
      const eqSym =
        sourceType === 0
          ? 'B = (μ₀ · I) / (2π · d)   (خطوط الحقل دائرية متحدة المركز)'
          : sourceType === 1
            ? 'B = (μ₀ · N · I) / (2 · R)'
            : 'B = μ₀ · (N / L) · I';

      return {
        unitId,
        currentX: activeI,
        currentY: bNowMt,
        xMin: 0,
        xMax: 5,
        yMin: 0,
        yMax: Math.max(bAt(5) * 1.15, 0.2),
        series,
        markers: [
          {
            x: activeI,
            y: bNowMt,
            label: `B = ${bNowMt.toFixed(2)} mT`,
            color: '#F59E0B',
          },
        ],
        readouts: [
          {
            label: 'شدة الحقل المغناطيسي B',
            symbol: 'B',
            value: Math.max(0, noisy(bNowMt, 1, 0.02)),
            unit: 'mT',
            decimals: 2,
            emphasis: 'primary',
          },
          {
            label: 'شدة التيار الكهربائي',
            symbol: 'I',
            value: activeI,
            unit: 'A',
            decimals: 2,
          },
          {
            label: sourceType === 0 ? 'البعد عن السلك d' : 'عدد اللفات في المتر',
            symbol: sourceType === 0 ? 'd' : 'n = N/L',
            value: sourceType === 0 ? wireDistM * 100 : nDensity,
            unit: sourceType === 0 ? 'cm' : 'm⁻¹',
            decimals: sourceType === 0 ? 1 : 0,
            emphasis: 'secondary',
          },
          {
            label: 'زاوية انحراف الإبرة الممغنطة',
            symbol: 'θ',
            value: deflectionDeg,
            unit: '°',
            decimals: 1,
          },
        ],
        equations: [
          {
            title: eqTitle,
            symbolic: eqSym,
            substituted: `عند I = ${activeI.toFixed(2)} A ⇒ B = ${bNowMt.toFixed(2)} mT (انحراف الإبرة θ = ${deflectionDeg.toFixed(1)}°)`,
          },
          {
            title: 'قاعدة اليد اليمنى وتحديد جهة خطوط الحقل',
            symbolic: 'ينعكس اتجاه الإبرة الممغنطة فوراً عند عكس جهة التيار I',
            substituted: `الجهة الحالية: ${polarity > 0 ? 'مباشرة (+I)' : 'معكوسة (-I)'}`,
          },
        ],
        examExpectedValue: bSetMt,
        visualState: {
          fieldStrengthNorm: Math.min(1, bNowMt / Math.max(bAt(5), 0.1)),
          polarity,
          deflectionRad: (deflectionDeg * Math.PI) / 180,
          turnsNorm: (turns - 200) / 1000,
          sourceType,
        },
      };
    }

    // =========================================================================
    // 1AS UNIT 1: Curved Motion & Principle of Inertia (Projectile RK4)
    // =========================================================================
    case '1as-u1-curved-motion': {
      const motionType = Math.round(params.motionType ?? 0); // 0: projectile, 1: uniform circular motion
      const v0 = params.v0 ?? 9.0;
      const angleRad = ((params.angleDeg ?? 45) * Math.PI) / 180;
      const h0 = params.h0 ?? 0.4;

      if (motionType === 1) {
        // Uniform Circular Motion (Stroboscopic markers + tangent v + centripetal Delta-v)
        const radius = 1.6; // m
        const omega = v0 / (radius * 2.2);
        const thetaCur = omega * tClamped;
        const xNow = radius * Math.cos(thetaCur);
        const yNow = radius * Math.sin(thetaCur);
        const aCentripetal = (v0 * v0) / radius;

        const series: DataPoint[] = [];
        for (let k = 0; k <= 80; k++) {
          const t = (k / 80) * unit.maxTime;
          series.push({ x: t, y: radius * Math.sin(omega * t) });
        }

        return {
          unitId,
          currentX: tClamped,
          currentY: yNow,
          xMin: 0,
          xMax: unit.maxTime,
          yMin: -radius * 1.2,
          yMax: radius * 1.2,
          series,
          markers: [
            {
              x: tClamped,
              y: yNow,
              label: `M(t) | v = ${v0.toFixed(1)} m/s`,
              color: '#F59E0B',
            },
          ],
          readouts: [
            {
              label: 'السرعة الخطية الثابتة v',
              symbol: 'v',
              value: v0,
              unit: 'm/s',
              decimals: 2,
              emphasis: 'primary',
            },
            {
              label: 'التسارع الناظمي (جهة Δv⃗)',
              symbol: 'a_n',
              value: aCentripetal,
              unit: 'm/s²',
              decimals: 2,
              emphasis: 'secondary',
            },
            {
              label: 'نصف قطر المسار الدائري R',
              symbol: 'R',
              value: radius,
              unit: 'm',
              decimals: 2,
            },
            {
              label: 'الزاوية الممسوحة θ',
              symbol: 'θ',
              value: ((thetaCur * 180) / Math.PI) % 360,
              unit: '°',
              decimals: 1,
            },
          ],
          equations: [
            {
              title: 'خصائص الحركة الدائرية المنتظمة بالتصوير المتعاقب',
              symbolic: 'طويلة السرعة v = ثابتة  |  شعاع تغير السرعة Δv⃗ موجه دوماً نحو المركز O',
              substituted: `v = ${v0.toFixed(2)} m/s  |  R = ${radius.toFixed(2)} m  |  a_n = v²/R = ${aCentripetal.toFixed(2)} m/s²`,
            },
            {
              title: 'القوة المركزية الجاذبة F⃗ (نفس خصائص Δv⃗)',
              symbolic: 'القوة F⃗ عمودية على شعاع السرعة v⃗ ومتجهة نحو مركز الدائرة O',
              substituted: 'المسافات القوسية بين المواضع المتعاقبة M₀, M₁, M₂... متساوية تماماً.',
            },
          ],
          examExpectedValue: aCentripetal,
          visualState: {
            motionType: 1,
            thetaRad: thetaCur,
            vNorm: v0 / 14,
          },
        };
      }

      const vx0 = v0 * Math.cos(angleRad);
      const vy0 = v0 * Math.sin(angleRad);

      // Total flight time to ground y = 0
      const tFlight = (vy0 + Math.sqrt(vy0 * vy0 + 2 * G * h0)) / G;
      const rangeX = vx0 * tFlight;
      const peakY = h0 + (vy0 * vy0) / (2 * G);

      // RK4 integration [x, y, vx, vy]
      const traj = integrateRK4(
        0,
        tFlight,
        [0, h0, vx0, vy0],
        tFlight / 100,
        (_t, s) => [s[2], s[3], 0, -G],
      );

      const series: DataPoint[] = traj.map((p) => ({
        x: p.y[0],
        y: Math.max(0, p.y[1]),
      }));

      const tEff = Math.min(tClamped, tFlight);
      const xNow = vx0 * tEff;
      const yNow = Math.max(0, h0 + vy0 * tEff - 0.5 * G * tEff * tEff);
      const vyNow = vy0 - G * tEff;
      const vMagNow = Math.hypot(vx0, vyNow);
      const xPeak = vx0 * (vy0 / G);

      return {
        unitId,
        currentX: xNow,
        currentY: yNow,
        xMin: 0,
        xMax: Math.max(rangeX * 1.12, 2),
        yMin: 0,
        yMax: Math.max(peakY * 1.25, 1.5),
        series,
        markers: [
          {
            x: xPeak,
            y: peakY,
            label: `الذروة S (${xPeak.toFixed(2)}m, ${peakY.toFixed(2)}m)`,
            color: '#F59E0B',
          },
          {
            x: rangeX,
            y: 0,
            label: `المدى x_max = ${rangeX.toFixed(2)} m`,
            color: '#38BDF8',
          },
        ],
        readouts: [
          {
            label: 'الموضع الأفقي x(t)',
            symbol: 'x',
            value: Math.max(0, noisy(xNow, 1, 0.03)),
            unit: 'm',
            decimals: 2,
            emphasis: 'primary',
          },
          {
            label: 'الارتفاع الشاقولي y(t)',
            symbol: 'y',
            value: Math.max(0, noisy(yNow, 2, 0.03)),
            unit: 'm',
            decimals: 2,
          },
          {
            label: 'المركبة الأفقية للسرعة (ثابتة)',
            symbol: 'v_x',
            value: vx0,
            unit: 'm/s',
            decimals: 2,
            emphasis: 'secondary',
          },
          {
            label: 'طويلة السرعة اللحظية',
            symbol: 'v',
            value: vMagNow,
            unit: 'm/s',
            decimals: 2,
          },
        ],
        equations: [
          {
            title: 'مبدأ العطالة على المحور الأفقي Ox',
            symbolic: 'v_x = v₀·cos(α) = ثابت  ⇒  x(t) = v_x · t',
            substituted: `v_x = ${vx0.toFixed(2)} m/s  |  المدى x_max = ${rangeX.toFixed(2)} m`,
          },
          {
            title: 'تأثير الثقل على المحور الشاقولي Oy',
            symbolic: 'Δv⃗ شاقولي نحو الأسفل (ثابت الطويلة)  |  y(x) قطع مكافئ',
            substituted: `v_y(${tEff.toFixed(2)} s) = ${vyNow.toFixed(2)} m/s  |  الذروة y_S = ${peakY.toFixed(2)} m`,
          },
        ],
        examExpectedValue: rangeX,
        visualState: {
          motionType: 0,
          progress: tFlight > 0 ? tEff / tFlight : 0,
          xNorm: rangeX > 0 ? xNow / rangeX : 0,
          yNorm: peakY > 0 ? yNow / peakY : 0,
          angleDeg: params.angleDeg ?? 45,
          vxNorm: vx0 / 14,
          vyNorm: vyNow / 14,
          h0Norm: h0 / 2,
        },
      };
    }

    // =========================================================================
    // 1AS UNIT 2: Snell-Descartes Refraction & Total Internal Reflection
    // =========================================================================
    case '1as-u2-refraction': {
      const i1Set = params.i1Deg ?? 35;
      const n1 = params.n1 ?? 1.0;
      const n2 = params.n2 ?? 1.48;

      // If simulation time is running (Demo/Play), sweep i1Deg; else use slider directly
      const i1Deg = tClamped > 0.2 ? Math.min(85, tClamped) : i1Set;
      const i1Rad = (i1Deg * Math.PI) / 180;
      const sinI2 = (n1 / n2) * Math.sin(i1Rad);
      const isTIR = sinI2 > 1.0;
      const i2Deg = isTIR ? 90 : (Math.asin(Math.min(1, sinI2)) * 180) / Math.PI;
      const iLimDeg = n1 > n2 ? (Math.asin(n2 / n1) * 180) / Math.PI : null;

      const series: DataPoint[] = [];
      for (let deg = 0; deg <= 85; deg += 1) {
        const s2 = (n1 / n2) * Math.sin((deg * Math.PI) / 180);
        if (s2 <= 1.0) {
          series.push({ x: deg, y: (Math.asin(s2) * 180) / Math.PI });
        }
      }

      // Compute expected exam value for the parameter slider setting
      const sinI2Set = (n1 / n2) * Math.sin((i1Set * Math.PI) / 180);
      const expectedAngle =
        sinI2Set > 1.0 && iLimDeg !== null
          ? iLimDeg
          : (Math.asin(Math.min(1, sinI2Set)) * 180) / Math.PI;

      const markers: ChartMarker[] = [];
      if (iLimDeg !== null && iLimDeg <= 85) {
        markers.push({
          x: iLimDeg,
          y: 90,
          label: `الزاوية الحدية i_lim = ${iLimDeg.toFixed(1)}°`,
          color: '#EF4444',
        });
      }

      return {
        unitId,
        currentX: i1Deg,
        currentY: isTIR ? 90 : i2Deg,
        xMin: 0,
        xMax: 85,
        yMin: 0,
        yMax: 95,
        series,
        markers,
        readouts: [
          {
            label: 'زاوية الورود i₁',
            symbol: 'i₁',
            value: i1Deg,
            unit: '°',
            decimals: 1,
          },
          {
            label: isTIR ? 'حالة انعكاس كلي (r = i₁)' : 'زاوية الانكسار i₂',
            symbol: isTIR ? 'r' : 'i₂',
            value: isTIR ? i1Deg : Math.max(0, noisy(i2Deg, 1, 0.08)),
            unit: '°',
            decimals: 2,
            emphasis: isTIR ? 'warning' : 'primary',
          },
          {
            label: 'النسبة sin(i₁) / sin(i₂)',
            symbol: 'n₂/n₁',
            value: n2 / n1,
            unit: '',
            decimals: 2,
            emphasis: 'secondary',
          },
          {
            label: 'الزاوية الحدية i_lim',
            symbol: 'i_lim',
            value: iLimDeg ?? 90,
            unit: '°',
            decimals: 1,
          },
        ],
        equations: [
          {
            title: 'قانون ديكارت الثاني للانكسار',
            symbolic: 'n₁ · sin(i₁) = n₂ · sin(i₂)',
            substituted: isTIR
              ? `n₁·sin(${i1Deg.toFixed(1)}°) = ${(n1 * Math.sin(i1Rad)).toFixed(3)} > n₂ (${n2.toFixed(2)}) ⇒ انعكاس كلي!`
              : `${n1.toFixed(2)} × sin(${i1Deg.toFixed(1)}°) = ${n2.toFixed(2)} × sin(${i2Deg.toFixed(2)}°)`,
          },
          {
            title: 'شرط الانعكاس الكلي والزاوية الحدية',
            symbolic: 'sin(i_lim) = n₂ / n₁   (بشرط n₁ > n₂)',
            substituted:
              iLimDeg !== null
                ? `i_lim = arcsin(${n2.toFixed(2)}/${n1.toFixed(2)}) = ${iLimDeg.toFixed(2)}°`
                : 'لا يحدث انعكاس كلي لأن n₁ ≤ n₂ (الضوء ينتقل نحو وسط أكثر كسراً).',
          },
        ],
        examExpectedValue: expectedAngle,
        visualState: {
          i1Rad,
          i2Rad: (i2Deg * Math.PI) / 180,
          isTIR: isTIR ? 1 : 0,
          n1,
          n2,
        },
      };
    }
  }
}

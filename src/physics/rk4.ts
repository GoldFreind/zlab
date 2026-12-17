/**
 * 4th-order Runge-Kutta (RK4) ODE solver and numerical curve analysis utilities.
 * Pure TypeScript — zero external dependencies, deterministic, unit-tested.
 */

export type DerivativeFn = (t: number, y: number[]) => number[];

export interface DataPoint {
  x: number;
  y: number;
}

export interface TangentResult {
  x0: number;
  y0: number;
  slope: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  asymptoteInterceptX: number | null;
}

/**
 * Performs a single classical 4th-order Runge-Kutta step for a vector state y(t).
 */
export function rk4Step(
  t: number,
  y: number[],
  dt: number,
  deriv: DerivativeFn,
): number[] {
  const n = y.length;
  const k1 = deriv(t, y);

  const y2 = new Array<number>(n);
  for (let i = 0; i < n; i++) y2[i] = y[i] + 0.5 * dt * k1[i];
  const k2 = deriv(t + 0.5 * dt, y2);

  const y3 = new Array<number>(n);
  for (let i = 0; i < n; i++) y3[i] = y[i] + 0.5 * dt * k2[i];
  const k3 = deriv(t + 0.5 * dt, y3);

  const y4 = new Array<number>(n);
  for (let i = 0; i < n; i++) y4[i] = y[i] + dt * k3[i];
  const k4 = deriv(t + dt, y4);

  const next = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    next[i] = y[i] + (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
  }
  return next;
}

/**
 * Integrates an ODE system over [t0, tEnd] with step size dt using RK4.
 */
export function integrateRK4(
  t0: number,
  tEnd: number,
  y0: number[],
  dt: number,
  deriv: DerivativeFn,
): { t: number; y: number[] }[] {
  const results: { t: number; y: number[] }[] = [{ t: t0, y: [...y0] }];
  const steps = Math.max(1, Math.ceil((tEnd - t0) / dt));
  const h = (tEnd - t0) / steps;
  let t = t0;
  let y = [...y0];

  for (let s = 0; s < steps; s++) {
    y = rk4Step(t, y, h, deriv);
    t = t0 + (s + 1) * h;
    results.push({ t, y });
  }
  return results;
}

/**
 * Linearly interpolates y(x) on a sorted series of DataPoints.
 */
export function interpolateY(points: DataPoint[], xTarget: number): number {
  if (points.length === 0) return 0;
  if (xTarget <= points[0].x) return points[0].y;
  const last = points[points.length - 1];
  if (xTarget >= last.x) return last.y;

  let lo = 0;
  let hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid].x <= xTarget) lo = mid;
    else hi = mid;
  }
  const p0 = points[lo];
  const p1 = points[hi];
  const span = p1.x - p0.x;
  if (span <= 1e-12) return p0.y;
  const alpha = (xTarget - p0.x) / span;
  return p0.y + alpha * (p1.y - p0.y);
}

/**
 * Computes tangent line, exact numerical slope dy/dx, and optional intersection with y = asymptoteY.
 */
export function computeTangentAt(
  points: DataPoint[],
  xTarget: number,
  asymptoteY?: number,
): TangentResult | null {
  if (points.length < 2) return null;
  const xMin = points[0].x;
  const xMax = points[points.length - 1].x;
  const span = xMax - xMin;
  if (span <= 1e-9) return null;

  const x0 = Math.max(xMin, Math.min(xMax, xTarget));
  const y0 = interpolateY(points, x0);

  const eps = Math.max(span * 0.004, 1e-4);
  let slope: number;

  if (x0 - eps < xMin) {
    // Forward difference at left boundary (crucial for t = 0 tangent -> tau)
    const xa = xMin;
    const xb = Math.min(xMax, xMin + eps);
    const xc = Math.min(xMax, xMin + 2 * eps);
    const ya = interpolateY(points, xa);
    const yb = interpolateY(points, xb);
    const yc = interpolateY(points, xc);
    const h = xb - xa;
    if (h > 1e-9 && xc - xb > 1e-9) {
      // Second-order forward difference: (-3y0 + 4y1 - y2) / (2h)
      slope = (-3 * ya + 4 * yb - yc) / (2 * h);
    } else {
      slope = (yb - ya) / Math.max(h, 1e-9);
    }
  } else if (x0 + eps > xMax) {
    // Second-order backward difference at right boundary
    const xc = xMax;
    const xb = Math.max(xMin, xMax - eps);
    const xa = Math.max(xMin, xMax - 2 * eps);
    const ya = interpolateY(points, xa);
    const yb = interpolateY(points, xb);
    const yc = interpolateY(points, xc);
    const h = xc - xb;
    if (h > 1e-9 && xb - xa > 1e-9) {
      slope = (3 * yc - 4 * yb + ya) / (2 * h);
    } else {
      slope = (yc - yb) / Math.max(h, 1e-9);
    }
  } else {
    // Central difference
    const yLeft = interpolateY(points, x0 - eps);
    const yRight = interpolateY(points, x0 + eps);
    slope = (yRight - yLeft) / (2 * eps);
  }

  const halfLen = span * 0.28;
  const x1 = Math.max(xMin, x0 - halfLen);
  const x2 = Math.min(xMax, x0 + halfLen);
  const y1 = y0 + slope * (x1 - x0);
  const y2 = y0 + slope * (x2 - x0);

  let asymptoteInterceptX: number | null = null;
  if (
    typeof asymptoteY === 'number' &&
    Number.isFinite(asymptoteY) &&
    Math.abs(slope) > 1e-6
  ) {
    const xInt = x0 + (asymptoteY - y0) / slope;
    if (xInt >= xMin - span * 0.1 && xInt <= xMax * 1.5) {
      asymptoteInterceptX = xInt;
    }
  }

  return { x0, y0, slope, x1, y1, x2, y2, asymptoteInterceptX };
}

/**
 * Deterministic sensor jitter (zero mean) for realistic laboratory/exam readings.
 */
export function deterministicNoise(seed: number, amplitude: number): number {
  if (amplitude <= 0) return 0;
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  const frac = s - Math.floor(s); // [0, 1)
  return (frac * 2 - 1) * amplitude;
}

/**
 * Evaluates a student's measured numeric answer against the exact physics value
 * using the selected evaluation precision tier tolerance.
 */
export function evaluateExamAnswer(
  userValue: number,
  expectedValue: number,
  tolerance: number,
): {
  passed: boolean;
  absError: number;
  relErrorPercent: number;
} {
  const absError = Math.abs(userValue - expectedValue);
  const denom = Math.max(Math.abs(expectedValue), 1e-6);
  const relErrorPercent = (absError / denom) * 100;
  // For exam tier (±0.02), enforce strict absolute tolerance or <= 2% for large values (>10)
  const effectiveTol =
    Math.abs(expectedValue) > 10 && tolerance <= 0.05
      ? Math.max(tolerance, Math.abs(expectedValue) * 0.005)
      : tolerance;
  return {
    passed: absError <= effectiveTol,
    absError,
    relErrorPercent,
  };
}

const trajectoryMemoCache = new Map<string, unknown>();
const MAX_TRAJ_CACHE_ENTRIES = 48;

/**
 * Bounded memoization helper for parameter-only ODE / titration series computations,
 * avoiding redundant RK4/bisection re-integration on every 55ms animation tick.
 */
export function memoizeTrajectory<T>(key: string, compute: () => T): T {
  const existing = trajectoryMemoCache.get(key);
  if (existing !== undefined) {
    return existing as T;
  }
  const value = compute();
  if (trajectoryMemoCache.size >= MAX_TRAJ_CACHE_ENTRIES) {
    const oldestKey = trajectoryMemoCache.keys().next().value;
    if (oldestKey !== undefined) {
      trajectoryMemoCache.delete(oldestKey);
    }
  }
  trajectoryMemoCache.set(key, value);
  return value;
}

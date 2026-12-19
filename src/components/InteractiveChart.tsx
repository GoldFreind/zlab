import React, { useMemo, useRef, useState } from 'react';
import { Ruler, CheckCircle2, AlertCircle } from 'lucide-react';
import { UnitSpec } from '../data/curriculum';
import { DataPoint, computeTangentAt, interpolateY } from '../physics/rk4';
import { SimulationSnapshot } from '../physics/simulationEngine';

export interface RecordedCurvePoint extends DataPoint {
  sampleIndex?: number;
  label?: string;
}

export interface TangentSummarySnapshot {
  x0: number;
  slope: number;
  asymptoteInterceptX: number | null;
  studentSlope?: number;
  studentTauOrHalf?: number;
}

interface InteractiveChartProps {
  unit: UnitSpec;
  snapshot: SimulationSnapshot;
  xAxisLabelOverride?: string;
  xAxisUnitOverride?: string;
  yAxisLabelOverride?: string;
  yAxisUnitOverride?: string;
  slopeLabelOverride?: string;
  slopeUnitOverride?: string;
  recordedPoints?: RecordedCurvePoint[];
  highlightedSampleIndex?: number | null;
  onTangentChange?: (summary: TangentSummarySnapshot) => void;
}

export function InteractiveChart({
  unit,
  snapshot,
  xAxisLabelOverride,
  xAxisUnitOverride,
  yAxisLabelOverride,
  yAxisUnitOverride,
  slopeLabelOverride,
  slopeUnitOverride,
  recordedPoints,
  highlightedSampleIndex = null,
  onTangentChange,
}: InteractiveChartProps) {
  const activeXLabel = xAxisLabelOverride ?? unit.xAxisLabel;
  const activeXUnit = xAxisUnitOverride ?? unit.xAxisUnit;
  const activeYLabel = yAxisLabelOverride ?? unit.yAxisLabel;
  const activeYUnit = yAxisUnitOverride ?? unit.yAxisUnit;
  const activeSlopeLabel = slopeLabelOverride ?? unit.slopeLabel;
  const activeSlopeUnit = slopeUnitOverride ?? unit.slopeUnit;
  const [tangentEnabled, setTangentEnabled] = useState(true);
  const [tangentX, setTangentX] = useState<number>(0);
  const [rulerMode, setRulerMode] = useState<'auto' | 'manual'>('auto');
  const [rulerP1, setRulerP1] = useState<{ x: number; y: number } | null>(null);
  const [rulerP2, setRulerP2] = useState<{ x: number; y: number } | null>(null);
  const [studentHalfInput, setStudentHalfInput] = useState('');
  const [studentSlopeInput, setStudentSlopeInput] = useState('');
  const [evalResult, setEvalResult] = useState<{
    slopeErrPct: number | null;
    halfErrPct: number | null;
    passed: boolean;
  } | null>(null);
  const dragTargetRef = useRef<'tangent' | 'p1' | 'p2' | null>(null);

  const clampedTangentX = Math.max(
    snapshot.xMin,
    Math.min(snapshot.xMax, tangentX),
  );

  const tangent = useMemo(() => {
    if (!tangentEnabled) return null;
    return computeTangentAt(snapshot.series, clampedTangentX, snapshot.asymptoteY);
  }, [tangentEnabled, snapshot.series, clampedTangentX, snapshot.asymptoteY]);

  const W = 440;
  const H = 250;
  const padL = 48;
  const padR = 18;
  const padT = 18;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xSpan = Math.max(snapshot.xMax - snapshot.xMin, 1e-6);
  const ySpan = Math.max(snapshot.yMax - snapshot.yMin, 1e-6);

  const toSvgX = (x: number) => padL + ((x - snapshot.xMin) / xSpan) * plotW;
  const toSvgY = (y: number) =>
    padT + plotH - ((y - snapshot.yMin) / ySpan) * plotH;

  const primaryPath = useMemo(() => {
    if (snapshot.series.length === 0) return '';
    return snapshot.series
      .map(
        (p, idx) =>
          `${idx === 0 ? 'M' : 'L'}${toSvgX(p.x).toFixed(1)},${toSvgY(p.y).toFixed(1)}`,
      )
      .join(' ');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot.series, snapshot.xMin, snapshot.xMax, snapshot.yMin, snapshot.yMax]);

  const secondaryPath = useMemo(() => {
    if (!snapshot.secondarySeries || snapshot.secondarySeries.length === 0)
      return '';
    return snapshot.secondarySeries
      .map(
        (p, idx) =>
          `${idx === 0 ? 'M' : 'L'}${toSvgX(p.x).toFixed(1)},${toSvgY(p.y).toFixed(1)}`,
      )
      .join(' ');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    snapshot.secondarySeries,
    snapshot.xMin,
    snapshot.xMax,
    snapshot.yMin,
    snapshot.yMax,
  ]);

  const manualHandle1 = rulerP1 ?? {
    x: snapshot.xMin,
    y: interpolateY(snapshot.series, snapshot.xMin),
  };
  const manualHandle2 = rulerP2 ?? {
    x: snapshot.xMin + xSpan * 0.35,
    y: Math.min(snapshot.yMax, snapshot.yMin + ySpan * 0.72),
  };

  const manualDx = manualHandle2.x - manualHandle1.x;
  const manualSlope =
    Math.abs(manualDx) > 1e-6 ? (manualHandle2.y - manualHandle1.y) / manualDx : 0;
  const manualInterceptX =
    typeof snapshot.asymptoteY === 'number' && Math.abs(manualSlope) > 1e-6
      ? manualHandle1.x + (snapshot.asymptoteY - manualHandle1.y) / manualSlope
      : null;

  const clientToData = (e: React.PointerEvent<SVGSVGElement>): { x: number; y: number } => {
    const rect = e.currentTarget.getBoundingClientRect();
    const rx = (e.clientX - rect.left) / Math.max(1, rect.width);
    const ry = (e.clientY - rect.top) / Math.max(1, rect.height);
    const svgX = rx * W;
    const svgY = ry * H;
    const dataX = snapshot.xMin + ((svgX - padL) / plotW) * xSpan;
    const dataY = snapshot.yMin + ((padT + plotH - svgY) / plotH) * ySpan;
    return {
      x: Math.max(snapshot.xMin, Math.min(snapshot.xMax, dataX)),
      y: Math.max(snapshot.yMin, Math.min(snapshot.yMax, dataY)),
    };
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = clientToData(e);
    setTangentEnabled(true);
    if (rulerMode === 'manual') {
      const dist1 = Math.hypot(toSvgX(d.x) - toSvgX(manualHandle1.x), toSvgY(d.y) - toSvgY(manualHandle1.y));
      const dist2 = Math.hypot(toSvgX(d.x) - toSvgX(manualHandle2.x), toSvgY(d.y) - toSvgY(manualHandle2.y));
      const target = dist1 <= dist2 ? 'p1' : 'p2';
      dragTargetRef.current = target;
      if (target === 'p1') setRulerP1(d);
      else setRulerP2(d);
    } else {
      dragTargetRef.current = 'tangent';
      setTangentX(d.x);
    }
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if unsupported
    }
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragTargetRef.current) return;
    const d = clientToData(e);
    if (dragTargetRef.current === 'p1') {
      setRulerP1(d);
    } else if (dragTargetRef.current === 'p2') {
      setRulerP2(d);
    } else {
      setTangentX(d.x);
    }
  };

  const handleSvgPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    dragTargetRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    if (tangent && onTangentChange) {
      onTangentChange({
        x0: tangent.x0,
        slope: tangent.slope,
        asymptoteInterceptX: tangent.asymptoteInterceptX,
        studentSlope: rulerMode === 'manual' ? manualSlope : undefined,
        studentTauOrHalf: studentHalfInput ? parseFloat(studentHalfInput) : undefined,
      });
    }
  };

  const theoreticalMarkerX = snapshot.markers[0]?.x ?? snapshot.examExpectedValue;

  const evaluateStudentReadings = () => {
    const activeSlope =
      studentSlopeInput.trim() !== ''
        ? parseFloat(studentSlopeInput.replace(',', '.'))
        : rulerMode === 'manual'
          ? manualSlope
          : NaN;
    const activeHalf =
      studentHalfInput.trim() !== ''
        ? parseFloat(studentHalfInput.replace(',', '.'))
        : rulerMode === 'manual' && manualInterceptX !== null
          ? manualInterceptX
          : NaN;

    const refSlope = tangent?.slope ?? 0;
    const slopeErrPct =
      !Number.isNaN(activeSlope) && Math.abs(refSlope) > 1e-5
        ? (Math.abs(activeSlope - refSlope) / Math.abs(refSlope)) * 100
        : null;
    const halfErrPct =
      !Number.isNaN(activeHalf) && Math.abs(theoreticalMarkerX) > 1e-5
        ? (Math.abs(activeHalf - theoreticalMarkerX) / Math.abs(theoreticalMarkerX)) * 100
        : null;

    const passed =
      (slopeErrPct === null || slopeErrPct <= 8) &&
      (halfErrPct === null || halfErrPct <= 8) &&
      (slopeErrPct !== null || halfErrPct !== null);
    setEvalResult({ slopeErrPct, halfErrPct, passed });
    if (tangent && onTangentChange) {
      onTangentChange({
        x0: tangent.x0,
        slope: tangent.slope,
        asymptoteInterceptX: tangent.asymptoteInterceptX,
        studentSlope: Number.isNaN(activeSlope) ? undefined : activeSlope,
        studentTauOrHalf: Number.isNaN(activeHalf) ? undefined : activeHalf,
      });
    }
  };

  const ticks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="flex flex-col gap-3" data-testid="interactive-chart-panel">
      {/* Tangent Tool Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTangentEnabled((v) => !v)}
            aria-pressed={tangentEnabled}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              tangentEnabled
                ? 'bg-amber-50 text-amber-900 border-amber-300'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Ruler className="w-3.5 h-3.5 text-amber-600" />
            <span>أداة المماس</span>
          </button>

          {tangentEnabled && (
            <>
              <button
                type="button"
                data-testid="toggle-manual-ruler-btn"
                onClick={() => setRulerMode((m) => (m === 'auto' ? 'manual' : 'auto'))}
                aria-pressed={rulerMode === 'manual'}
                className={`px-2 py-1.5 text-[11px] font-semibold rounded-lg border whitespace-nowrap transition-colors ${
                  rulerMode === 'manual'
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                }`}
              >
                {rulerMode === 'manual' ? 'مسطرة التلميذ اليدوية ✓' : 'سحب مسطرة يدوياً'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRulerMode('auto');
                  setTangentX(snapshot.xMin);
                }}
                className="px-2 py-1.5 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg whitespace-nowrap"
              >
                عند t = 0
              </button>
            </>
          )}
        </div>

        <span className="text-[11px] text-slate-500">
          {rulerMode === 'manual'
            ? 'اسحب النقطتين P₁ و P₂ لمحاذاة المماس'
            : 'انقر أو اسحب على المنحنى لتحريك التماس'}
        </span>
      </div>

      {/* Scientific SVG Coordinate Plot */}
      <div
        dir="ltr"
        className="rounded-xl border border-slate-200 bg-[#f8fafc] p-2 overflow-hidden"
      >
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-auto cursor-crosshair block touch-none select-none"
          onPointerDown={handleSvgPointerDown}
          onPointerMove={handleSvgPointerMove}
          onPointerUp={handleSvgPointerUp}
          onPointerCancel={handleSvgPointerUp}
          role="img"
          aria-label={`منحنى ${activeYLabel} بدلالة ${activeXLabel}`}
        >
          {/* Coordinate Grid */}
          {ticks.map((f, i) => {
            const gx = padL + f * plotW;
            const gy = padT + plotH - f * plotH;
            const xv = snapshot.xMin + f * xSpan;
            const yv = snapshot.yMin + f * ySpan;
            return (
              <g key={i}>
                <line
                  x1={gx}
                  y1={padT}
                  x2={gx}
                  y2={padT + plotH}
                  stroke="#e2e8f0"
                  strokeWidth="1"
                />
                <line
                  x1={padL}
                  y1={gy}
                  x2={padL + plotW}
                  y2={gy}
                  stroke="#e2e8f0"
                  strokeWidth="1"
                />
                <text
                  x={gx}
                  y={padT + plotH + 14}
                  textAnchor="middle"
                  fill="#64748b"
                  fontSize="9.5"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {xv.toFixed(xSpan < 10 ? 1 : 0)}
                </text>
                <text
                  x={padL - 7}
                  y={gy + 3}
                  textAnchor="end"
                  fill="#64748b"
                  fontSize="9.5"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {yv.toFixed(ySpan < 5 ? 2 : 1)}
                </text>
              </g>
            );
          })}

          {/* Axes */}
          <line
            x1={padL}
            y1={padT + plotH}
            x2={padL + plotW}
            y2={padT + plotH}
            stroke="#94a3b8"
            strokeWidth="1.5"
          />
          <line
            x1={padL}
            y1={padT}
            x2={padL}
            y2={padT + plotH}
            stroke="#94a3b8"
            strokeWidth="1.5"
          />

          {/* Axis Labels */}
          <text
            x={padL + plotW / 2}
            y={H - 4}
            textAnchor="middle"
            fill="#334155"
            fontSize="10"
            fontWeight="600"
          >
            {activeXLabel} ({activeXUnit})
          </text>
          <text
            x={12}
            y={padT + plotH / 2}
            textAnchor="middle"
            fill="#334155"
            fontSize="10"
            fontWeight="600"
            transform={`rotate(-90 12 ${padT + plotH / 2})`}
          >
            {activeYLabel} ({activeYUnit})
          </text>

          {/* Transition vs Steady-State Regime Boundary (t ≈ 5τ) */}
          {typeof snapshot.regimeBoundaryX === 'number' &&
            snapshot.regimeBoundaryX > snapshot.xMin &&
            snapshot.regimeBoundaryX < snapshot.xMax && (
              <g data-testid="regime-boundary-5tau">
                <rect
                  x={toSvgX(snapshot.regimeBoundaryX)}
                  y={padT}
                  width={Math.max(0, padL + plotW - toSvgX(snapshot.regimeBoundaryX))}
                  height={plotH}
                  fill="#10b981"
                  opacity="0.06"
                />
                <line
                  x1={toSvgX(snapshot.regimeBoundaryX)}
                  y1={padT}
                  x2={toSvgX(snapshot.regimeBoundaryX)}
                  y2={padT + plotH}
                  stroke="#059669"
                  strokeWidth="1.4"
                  strokeDasharray="4 3"
                />
                <text
                  x={toSvgX(snapshot.regimeBoundaryX) - 5}
                  y={padT + 11}
                  textAnchor="end"
                  fill="#0369a1"
                  fontSize="8.5"
                  fontWeight="700"
                >
                  {snapshot.regimeLeftLabel ?? 'النظام الانتقالي'}
                </text>
                <text
                  x={toSvgX(snapshot.regimeBoundaryX) + 5}
                  y={padT + 11}
                  textAnchor="start"
                  fill="#047857"
                  fontSize="8.5"
                  fontWeight="700"
                >
                  {snapshot.regimeRightLabel ?? 'النظام الدائم'} (5τ)
                </text>
              </g>
            )}

          {/* Horizontal Asymptote */}
          {typeof snapshot.asymptoteY === 'number' &&
            snapshot.asymptoteY >= snapshot.yMin &&
            snapshot.asymptoteY <= snapshot.yMax && (
              <g>
                <line
                  x1={padL}
                  y1={toSvgY(snapshot.asymptoteY)}
                  x2={padL + plotW}
                  y2={toSvgY(snapshot.asymptoteY)}
                  stroke="#94a3b8"
                  strokeWidth="1.2"
                  strokeDasharray="5 4"
                />
                {snapshot.asymptoteLabel && (
                  <text
                    x={padL + plotW - 4}
                    y={Math.max(padT + 22, toSvgY(snapshot.asymptoteY) - 4)}
                    textAnchor="end"
                    fill="#475569"
                    fontSize="9"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {snapshot.asymptoteLabel}
                  </text>
                )}
              </g>
            )}

          {/* Secondary Curve */}
          {secondaryPath && (
            <path
              d={secondaryPath}
              fill="none"
              stroke="#7c3aed"
              strokeWidth="1.5"
              strokeDasharray="4 3"
              opacity="0.8"
            />
          )}

          {/* Primary Physics/Chemistry Curve */}
          <path
            d={primaryPath}
            fill="none"
            stroke="#0284c7"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />

          {/* Recorded Experimental Titration Points */}
          {recordedPoints &&
            recordedPoints.map((pt, idx) => {
              const rx = toSvgX(pt.x);
              const ry = toSvgY(pt.y);
              if (rx < padL || rx > padL + plotW || ry < padT || ry > padT + plotH) {
                return null;
              }
              const isHighlighted =
                highlightedSampleIndex !== null &&
                pt.sampleIndex === highlightedSampleIndex;
              return (
                <g key={`rec-${idx}`}>
                  {isHighlighted && (
                    <circle
                      cx={rx}
                      cy={ry}
                      r="9"
                      fill="#0284c7"
                      opacity="0.22"
                    />
                  )}
                  <polygon
                    points={`${rx},${ry - (isHighlighted ? 6.5 : 5)} ${rx + (isHighlighted ? 6.5 : 5)},${ry} ${rx},${ry + (isHighlighted ? 6.5 : 5)} ${rx - (isHighlighted ? 6.5 : 5)},${ry}`}
                    fill={isHighlighted ? '#0284c7' : '#059669'}
                    stroke="#ffffff"
                    strokeWidth="1.2"
                  />
                  {pt.label && (
                    <text
                      x={rx}
                      y={Math.max(padT + 9, ry - 7)}
                      textAnchor="middle"
                      fill={isHighlighted ? '#0284c7' : '#065f46'}
                      fontSize={isHighlighted ? '9.5' : '8'}
                      fontWeight="700"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {pt.label}
                    </text>
                  )}
                </g>
              );
            })}

          {/* Key Pedagogical Markers */}
          {snapshot.markers.map((m, idx) => {
            const mx = toSvgX(m.x);
            const my = toSvgY(m.y);
            if (mx < padL || mx > padL + plotW || my < padT || my > padT + plotH) {
              return null;
            }
            return (
              <g key={idx}>
                <line
                  x1={mx}
                  y1={my}
                  x2={mx}
                  y2={padT + plotH}
                  stroke={m.color}
                  strokeWidth="1"
                  strokeDasharray="2 2"
                  opacity="0.7"
                />
                <circle cx={mx} cy={my} r="3.5" fill={m.color} />
              </g>
            );
          })}

          {/* Tangent Line Overlay */}
          {tangent && rulerMode === 'auto' && (
            <g>
              <line
                x1={toSvgX(tangent.x1)}
                y1={Math.max(padT, Math.min(padT + plotH, toSvgY(tangent.y1)))}
                x2={toSvgX(tangent.x2)}
                y2={Math.max(padT, Math.min(padT + plotH, toSvgY(tangent.y2)))}
                stroke="#d97706"
                strokeWidth="2"
              />
              {tangent.asymptoteInterceptX !== null &&
                tangent.asymptoteInterceptX >= snapshot.xMin &&
                tangent.asymptoteInterceptX <= snapshot.xMax &&
                typeof snapshot.asymptoteY === 'number' && (
                  <g>
                    <line
                      x1={toSvgX(tangent.asymptoteInterceptX)}
                      y1={toSvgY(snapshot.asymptoteY)}
                      x2={toSvgX(tangent.asymptoteInterceptX)}
                      y2={padT + plotH}
                      stroke="#d97706"
                      strokeWidth="1.2"
                      strokeDasharray="3 3"
                    />
                    <circle
                      cx={toSvgX(tangent.asymptoteInterceptX)}
                      cy={toSvgY(snapshot.asymptoteY)}
                      r="3.5"
                      fill="#d97706"
                    />
                  </g>
                )}
              <circle
                cx={toSvgX(tangent.x0)}
                cy={toSvgY(tangent.y0)}
                r="5.5"
                fill="#ffffff"
                stroke="#d97706"
                strokeWidth="2.2"
              />
            </g>
          )}

          {/* Student Draggable 2-Handle Manual Tangent Ruler */}
          {tangentEnabled && rulerMode === 'manual' && (
            <g data-testid="manual-tangent-ruler">
              <line
                x1={toSvgX(manualHandle1.x)}
                y1={toSvgY(manualHandle1.y)}
                x2={toSvgX(manualHandle2.x)}
                y2={toSvgY(manualHandle1.y)}
                stroke="#94a3b8"
                strokeWidth="1.1"
                strokeDasharray="3 2"
              />
              <line
                x1={toSvgX(manualHandle2.x)}
                y1={toSvgY(manualHandle1.y)}
                x2={toSvgX(manualHandle2.x)}
                y2={toSvgY(manualHandle2.y)}
                stroke="#94a3b8"
                strokeWidth="1.1"
                strokeDasharray="3 2"
              />
              <line
                x1={toSvgX(manualHandle1.x)}
                y1={toSvgY(manualHandle1.y)}
                x2={toSvgX(manualHandle2.x)}
                y2={toSvgY(manualHandle2.y)}
                stroke="#ea580c"
                strokeWidth="2.4"
              />
              <circle
                cx={toSvgX(manualHandle1.x)}
                cy={toSvgY(manualHandle1.y)}
                r="6"
                fill="#ffffff"
                stroke="#ea580c"
                strokeWidth="2.4"
              />
              <text
                x={toSvgX(manualHandle1.x)}
                y={toSvgY(manualHandle1.y) - 9}
                textAnchor="middle"
                fill="#c2410c"
                fontSize="8.5"
                fontWeight="700"
              >
                P₁
              </text>
              <circle
                cx={toSvgX(manualHandle2.x)}
                cy={toSvgY(manualHandle2.y)}
                r="6"
                fill="#ffffff"
                stroke="#0284c7"
                strokeWidth="2.4"
              />
              <text
                x={toSvgX(manualHandle2.x)}
                y={toSvgY(manualHandle2.y) - 9}
                textAnchor="middle"
                fill="#0369a1"
                fontSize="8.5"
                fontWeight="700"
              >
                P₂
              </text>
            </g>
          )}

          {/* Current live simulation point */}
          <circle
            cx={toSvgX(snapshot.currentX)}
            cy={toSvgY(snapshot.currentY)}
            r="4.5"
            fill="#0284c7"
            stroke="#ffffff"
            strokeWidth="1.5"
          />
        </svg>
      </div>

      {/* Tangent Scrubber & Calculated Slope Readout */}
      {tangentEnabled && tangent && (
        <div
          className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 flex flex-col gap-2"
          data-testid="tangent-readout"
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <label htmlFor="tangent-x-slider" className="text-amber-900 font-medium">
              موضع نقطة التماس ({activeXLabel})
            </label>
            <span dir="ltr" className="font-mono tabular-nums text-amber-700 font-semibold">
              {tangent.x0.toFixed(2)} {activeXUnit}
            </span>
          </div>
          <input
            id="tangent-x-slider"
            type="range"
            min={snapshot.xMin}
            max={snapshot.xMax}
            step={xSpan / 100}
            value={clampedTangentX}
            onChange={(e) => setTangentX(parseFloat(e.target.value))}
            className="w-full lab-slider"
          />
          <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
            <div className="rounded-lg bg-white border border-slate-200 px-2.5 py-1.5">
              <span className="block text-[11px] text-slate-500">
                {rulerMode === 'manual' ? `ميل مسطرتك (${activeSlopeLabel})` : `ميل المماس (${activeSlopeLabel})`}
              </span>
              <span
                dir="ltr"
                className="block font-mono tabular-nums text-sm font-bold text-amber-700 mt-0.5"
              >
                {(rulerMode === 'manual' ? manualSlope : tangent.slope).toFixed(3)} {activeSlopeUnit}
              </span>
            </div>
            <div className="rounded-lg bg-white border border-slate-200 px-2.5 py-1.5">
              <span className="block text-[11px] text-slate-500">
                {(rulerMode === 'manual' ? manualInterceptX : tangent.asymptoteInterceptX) !== null
                  ? 'تقاطع المماس مع المقارب'
                  : 'إحداثية النقطة y(x₀)'}
              </span>
              <span
                dir="ltr"
                className="block font-mono tabular-nums text-sm font-bold text-sky-700 mt-0.5"
              >
                {(rulerMode === 'manual' ? manualInterceptX : tangent.asymptoteInterceptX) !== null
                  ? `${((rulerMode === 'manual' ? manualInterceptX : tangent.asymptoteInterceptX) ?? 0).toFixed(2)} ${activeXUnit}`
                  : `${tangent.y0.toFixed(2)} ${activeYUnit}`}
              </span>
            </div>
          </div>

          {/* Student Graphical Extraction Verification (Slope dx/dt & t1/2 or tau) */}
          <div
            className="pt-2 border-t border-amber-200/80 flex flex-col gap-1.5"
            data-testid="student-graphical-check"
          >
            <span className="text-[11px] font-bold text-amber-950">
              مقارنة قراءتك البيانية مع القيمة النظرية الدقيقة:
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="number"
                step="any"
                value={studentSlopeInput}
                onChange={(e) => setStudentSlopeInput(e.target.value)}
                placeholder={`ميل المماس (${activeSlopeUnit})`}
                className="px-2 py-1 text-[11px] font-mono bg-white border border-slate-300 rounded text-slate-900"
              />
              <input
                type="number"
                step="any"
                value={studentHalfInput}
                onChange={(e) => setStudentHalfInput(e.target.value)}
                placeholder={`t₁/₂ أو τ (${activeXUnit})`}
                className="px-2 py-1 text-[11px] font-mono bg-white border border-slate-300 rounded text-slate-900"
              />
            </div>
            <button
              type="button"
              data-testid="evaluate-graphical-reading-btn"
              onClick={evaluateStudentReadings}
              className="self-start px-2.5 py-1 text-[11px] font-bold rounded bg-amber-600 hover:bg-amber-500 text-white"
            >
              تقييم القراءة البيانية
            </button>
            {evalResult && (
              <div
                className={`flex items-start gap-1.5 rounded-md p-2 text-[11px] border ${
                  evalResult.passed
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : 'bg-rose-50 border-rose-300 text-rose-900'
                }`}
              >
                {evalResult.passed ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                )}
                <div>
                  {evalResult.slopeErrPct !== null && (
                    <div>
                      نسبة خطأ الميل:{' '}
                      <strong dir="ltr">{evalResult.slopeErrPct.toFixed(1)}%</strong> (النظري:{' '}
                      <span dir="ltr">{tangent.slope.toFixed(3)}</span>)
                    </div>
                  )}
                  {evalResult.halfErrPct !== null && (
                    <div>
                      نسبة خطأ t₁/₂ أو τ:{' '}
                      <strong dir="ltr">{evalResult.halfErrPct.toFixed(1)}%</strong> (النظري:{' '}
                      <span dir="ltr">{theoreticalMarkerX.toFixed(2)} {activeXUnit}</span>)
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

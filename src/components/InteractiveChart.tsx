import React, { useMemo, useState } from 'react';
import { Ruler } from 'lucide-react';
import { UnitSpec } from '../data/curriculum';
import { DataPoint, computeTangentAt } from '../physics/rk4';
import { SimulationSnapshot } from '../physics/simulationEngine';

export interface RecordedCurvePoint extends DataPoint {
  sampleIndex?: number;
  label?: string;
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
}: InteractiveChartProps) {
  const activeXLabel = xAxisLabelOverride ?? unit.xAxisLabel;
  const activeXUnit = xAxisUnitOverride ?? unit.xAxisUnit;
  const activeYLabel = yAxisLabelOverride ?? unit.yAxisLabel;
  const activeYUnit = yAxisUnitOverride ?? unit.yAxisUnit;
  const activeSlopeLabel = slopeLabelOverride ?? unit.slopeLabel;
  const activeSlopeUnit = slopeUnitOverride ?? unit.slopeUnit;
  const [tangentEnabled, setTangentEnabled] = useState(true);
  const [tangentX, setTangentX] = useState<number>(0);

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

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickRatio = (e.clientX - rect.left) / rect.width;
    const svgX = clickRatio * W;
    const dataX = snapshot.xMin + ((svgX - padL) / plotW) * xSpan;
    const bounded = Math.max(snapshot.xMin, Math.min(snapshot.xMax, dataX));
    setTangentEnabled(true);
    setTangentX(bounded);
  };

  const ticks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="flex flex-col gap-3" data-testid="interactive-chart-panel">
      {/* Tangent Tool Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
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
            <span>أداة رسم المماس وحساب الميل</span>
          </button>

          {tangentEnabled && (
            <button
              type="button"
              onClick={() => setTangentX(snapshot.xMin)}
              className="px-2 py-1.5 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg whitespace-nowrap"
            >
              مماس عند البداية
            </button>
          )}
        </div>

        <span className="text-[11px] text-slate-500">
          انقر على المنحنى لتحريك نقطة التماس
        </span>
      </div>

      {/* Scientific SVG Coordinate Plot */}
      <div
        dir="ltr"
        className="rounded-xl border border-slate-200 bg-[#f8fafc] p-2 overflow-hidden"
      >
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-auto cursor-crosshair block"
          onClick={handleSvgClick}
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
          {tangent && (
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
                r="5"
                fill="#ffffff"
                stroke="#d97706"
                strokeWidth="2"
              />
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
                ميل المماس ({activeSlopeLabel})
              </span>
              <span
                dir="ltr"
                className="block font-mono tabular-nums text-sm font-bold text-amber-700 mt-0.5"
              >
                {tangent.slope.toFixed(3)} {activeSlopeUnit}
              </span>
            </div>
            <div className="rounded-lg bg-white border border-slate-200 px-2.5 py-1.5">
              <span className="block text-[11px] text-slate-500">
                {tangent.asymptoteInterceptX !== null
                  ? 'تقاطع المماس مع المقارب'
                  : 'إحداثية النقطة y(x₀)'}
              </span>
              <span
                dir="ltr"
                className="block font-mono tabular-nums text-sm font-bold text-sky-700 mt-0.5"
              >
                {tangent.asymptoteInterceptX !== null
                  ? `${tangent.asymptoteInterceptX.toFixed(2)} ${activeXUnit}`
                  : `${tangent.y0.toFixed(2)} ${activeYUnit}`}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

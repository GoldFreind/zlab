import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  SlidersHorizontal,
  LineChart,
  Table2,
  Gauge,
  Download,
  Printer,
  Trophy,
} from 'lucide-react';
import {
  BAC_CHALLENGES,
  loadAllUnitProgress,
  saveUnitChallengeResult,
  subscribeUnitProgress,
} from '../data/bacChallenges';
import { exportLabReportCsv, printLabReportPdf } from '../utils/labReportExport';
import {
  LabMode,
  PRECISION_CONFIG,
  PrecisionTier,
  UnitSpec,
} from '../data/curriculum';
import { evaluateExamAnswer } from '../physics/rk4';
import { SimulationSnapshot } from '../physics/simulationEngine';
import {
  ProgressTableDisplayMode,
  TitrationWorkflowState,
  Unit1CurveKey,
  Unit1ExtendedSnapshot,
  Unit1Method,
} from '../physics/unit1Kinetics';
import {
  UNIT2_SUBSIM_PARAMS,
  Unit2CurveKey,
  Unit2ExtendedSnapshot,
  Unit2SubSim,
} from '../physics/unit2Mechanics';
import {
  UNIT3_PARAMS,
  Unit3CircuitType,
  Unit3CurveKey,
  Unit3ExtendedSnapshot,
  Unit3SwitchPos,
} from '../physics/unit3Electric';
import {
  UNIT4_PARAMS,
  Unit4CurveKey,
  Unit4ExtendedSnapshot,
  Unit4IndicatorKey,
  Unit4TitrationMode,
} from '../physics/unit4AcidsBases';
import {
  UNIT5_PARAMS,
  Unit5CurveKey,
  Unit5DecayMode,
  Unit5ExtendedSnapshot,
} from '../physics/unit5Nuclear';
import { InteractiveChart, TangentSummarySnapshot } from './InteractiveChart';
import {
  Unit1ControlPanel,
  Unit1TitrationActions,
} from './Unit1ControlPanel';
import { Unit2ControlPanel } from './Unit2ControlPanel';
import {
  Unit3ControlPanel,
  Unit4ControlPanel,
  Unit5ControlPanel,
} from './Trimester2ControlPanels';
import { EnergyBalanceDiagram } from './EnergyBalanceDiagram';

export type ResultsTab = 'measurements' | 'chart' | 'equations';

export interface Unit1PanelBridge {
  method: Unit1Method;
  onMethodChange: (m: Unit1Method) => void;
  curveKey: Unit1CurveKey;
  onCurveChange: (k: Unit1CurveKey) => void;
  snapshot: Unit1ExtendedSnapshot;
  workflow: TitrationWorkflowState;
  actions: Unit1TitrationActions;
}

export interface Unit2PanelBridge {
  subSim: Unit2SubSim;
  onSubSimChange: (s: Unit2SubSim) => void;
  curveKey: Unit2CurveKey;
  onCurveChange: (k: Unit2CurveKey) => void;
  snapshot: Unit2ExtendedSnapshot;
}

export interface Unit3PanelBridge {
  circuitType: Unit3CircuitType;
  onCircuitTypeChange: (c: Unit3CircuitType) => void;
  switchPos: Unit3SwitchPos;
  onSwitchPosChange: (pos: Unit3SwitchPos) => void;
  curveKey: Unit3CurveKey;
  onCurveChange: (k: Unit3CurveKey) => void;
  snapshot: Unit3ExtendedSnapshot;
  wireMask?: number;
  onChangeWireMask?: (mask: number) => void;
}

export interface Unit4PanelBridge {
  mode: Unit4TitrationMode;
  onModeChange: (m: Unit4TitrationMode) => void;
  indicatorKey: Unit4IndicatorKey;
  onIndicatorChange: (k: Unit4IndicatorKey) => void;
  curveKey: Unit4CurveKey;
  onCurveChange: (k: Unit4CurveKey) => void;
  snapshot: Unit4ExtendedSnapshot;
  phCal?: { cal7: boolean; cal4: boolean; immersed: boolean };
  onPhCalAction?: (step: 'cal7' | 'cal4' | 'immerse' | 'reset') => void;
}

export interface Unit5PanelBridge {
  decayMode: Unit5DecayMode;
  onDecayModeChange: (m: Unit5DecayMode) => void;
  curveKey: Unit5CurveKey;
  onCurveChange: (k: Unit5CurveKey) => void;
  snapshot: Unit5ExtendedSnapshot;
}

interface ResultsPanelProps {
  unit: UnitSpec;
  params: Record<string, number>;
  snapshot: SimulationSnapshot;
  precisionTier: PrecisionTier;
  labMode: LabMode;
  activeTab: ResultsTab;
  onTabChange: (tab: ResultsTab) => void;
  onParamChange: (key: string, value: number) => void;
  unit1Bridge?: Unit1PanelBridge;
  unit2Bridge?: Unit2PanelBridge;
  unit3Bridge?: Unit3PanelBridge;
  unit4Bridge?: Unit4PanelBridge;
  unit5Bridge?: Unit5PanelBridge;
}

export function ResultsPanel({
  unit,
  params,
  snapshot,
  precisionTier,
  labMode,
  activeTab,
  onTabChange,
  onParamChange,
  unit1Bridge,
  unit2Bridge,
  unit3Bridge,
  unit4Bridge,
  unit5Bridge,
}: ResultsPanelProps) {
  const [userAnswer, setUserAnswer] = useState('');
  const [tableMode, setTableMode] =
    useState<ProgressTableDisplayMode>('values');
  const [highlightedSampleIdx, setHighlightedSampleIdx] = useState<number | null>(
    null,
  );
  const [tangentSummary, setTangentSummary] = useState<TangentSummarySnapshot | undefined>(
    undefined,
  );
  const [unitProgress, setUnitProgress] = useState(() => loadAllUnitProgress()[unit.id]);
  const [checkFeedback, setCheckFeedback] = useState<{
    passed: boolean;
    absError: number;
    expected: number;
    scorePct?: number;
  } | null>(null);

  useEffect(() => {
    setUserAnswer('');
    setCheckFeedback(null);
    setTangentSummary(undefined);
    setUnitProgress(loadAllUnitProgress()[unit.id]);
    return subscribeUnitProgress((all) => setUnitProgress(all[unit.id]));
  }, [unit.id]);

  const precisionInfo = PRECISION_CONFIG[precisionTier];
  const challengeSpec = BAC_CHALLENGES[unit.id];

  const handleExamCheck = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseFloat(userAnswer.replace(',', '.'));
    if (Number.isNaN(parsed)) return;
    const res = evaluateExamAnswer(
      parsed,
      snapshot.examExpectedValue,
      precisionInfo.tolerance,
    );
    const saved = saveUnitChallengeResult(
      unit.id,
      parsed,
      snapshot.examExpectedValue,
      challengeSpec?.tolerancePct ?? 5,
    );
    setCheckFeedback({
      passed: res.passed || saved.passed,
      absError: res.absError,
      expected: snapshot.examExpectedValue,
      scorePct: saved.scorePct,
    });
  };

  const activeProgressTable = unit1Bridge
    ? unit1Bridge.snapshot.tableModes[tableMode]
    : snapshot.progressTable;

  const activeUnit1Curve = unit1Bridge?.snapshot.availableCurves.find(
    (c) => c.key === unit1Bridge.snapshot.activeCurveKey,
  );
  const activeUnit2Curve = unit2Bridge?.snapshot.availableCurves.find(
    (c) => c.key === unit2Bridge.snapshot.activeCurveKey,
  );
  const activeUnit3Curve = unit3Bridge?.snapshot.availableCurves.find(
    (c) => c.key === unit3Bridge.snapshot.activeCurveKey,
  );
  const activeUnit4Curve = unit4Bridge?.snapshot.availableCurves.find(
    (c) => c.key === unit4Bridge.snapshot.activeCurveKey,
  );
  const activeUnit5Curve = unit5Bridge?.snapshot.availableCurves.find(
    (c) => c.key === unit5Bridge.snapshot.activeCurveKey,
  );
  const activeExamPrompt =
    unit2Bridge?.snapshot.examChallengePrompt ??
    unit3Bridge?.snapshot.examChallengePrompt ??
    unit4Bridge?.snapshot.examChallengePrompt ??
    unit5Bridge?.snapshot.examChallengePrompt ??
    unit.examChallengePrompt;
  const activeExamUnit =
    unit2Bridge?.snapshot.examMetricUnit ??
    unit3Bridge?.snapshot.examMetricUnit ??
    unit4Bridge?.snapshot.examMetricUnit ??
    unit5Bridge?.snapshot.examMetricUnit ??
    unit.examMetricUnit;
  const activeParamsList = unit2Bridge
    ? UNIT2_SUBSIM_PARAMS[unit2Bridge.subSim]
    : unit3Bridge
      ? UNIT3_PARAMS[unit3Bridge.circuitType]
      : unit4Bridge
        ? UNIT4_PARAMS[unit4Bridge.mode]
        : unit5Bridge
          ? UNIT5_PARAMS
          : unit.parameters;

  const getParamDisplayLabel = (pKey: string, defaultLabel: string) => {
    if (!unit1Bridge) return defaultLabel;
    if (unit1Bridge.method === 'titration') {
      if (pKey === 'c1') return 'تركيز الماء الأكسجيني [H₂O₂]';
      if (pKey === 'c2') return 'تركيز يود البوتاسيوم [I⁻]';
    } else if (unit1Bridge.method === 'conductimetry') {
      if (pKey === 'c1') return 'تركيز R-Cl (ممدد ×0.1)';
    } else if (unit1Bridge.method === 'pressure') {
      if (pKey === 'c1') return 'كتلة شريط المغنيزيوم Mg (×1g)';
      if (pKey === 'c2') return 'تركيز حمض كلور الماء [H₃O⁺]';
    } else if (unit1Bridge.method === 'gas_volume') {
      if (pKey === 'c1') return 'كتلة شريط المغنيزيوم Mg (×1g)';
      if (pKey === 'c2') return 'تركيز حمض كلور الماء [H₃O⁺]';
      if (pKey === 'vm') return 'الحجم المولي للغاز V_M';
    }
    return defaultLabel;
  };

  return (
    <aside
      aria-label="لوحة استغلال النتائج وضبط المعطيات"
      className="flex flex-col h-full bg-white text-slate-900 overflow-y-auto"
    >
      {/* Dedicated 3-Method Monitoring Switcher & Colorimetric Workbench for 3AS Unit 1 */}
      {unit1Bridge && (
        <Unit1ControlPanel
          method={unit1Bridge.method}
          onMethodChange={unit1Bridge.onMethodChange}
          snapshot={unit1Bridge.snapshot}
          workflow={unit1Bridge.workflow}
          actions={unit1Bridge.actions}
          params={params}
          onParamChange={onParamChange}
        />
      )}

      {/* Dedicated 3-Simulator Mechanics Switcher & Vector Legend for 3AS Unit 2 */}
      {unit2Bridge && (
        <Unit2ControlPanel
          subSim={unit2Bridge.subSim}
          onSubSimChange={(next) => {
            setCheckFeedback(null);
            unit2Bridge.onSubSimChange(next);
          }}
          snapshot={unit2Bridge.snapshot}
        />
      )}

      {/* Dedicated RC/RL & 3-Position Switch K Panel for 3AS Unit 3 */}
      {unit3Bridge && (
        <Unit3ControlPanel
          circuitType={unit3Bridge.circuitType}
          onCircuitTypeChange={(next) => {
            setCheckFeedback(null);
            unit3Bridge.onCircuitTypeChange(next);
          }}
          switchPos={unit3Bridge.switchPos}
          onSwitchPosChange={(pos) => {
            setCheckFeedback(null);
            unit3Bridge.onSwitchPosChange(pos);
          }}
          snapshot={unit3Bridge.snapshot}
          wireMask={unit3Bridge.wireMask}
          onChangeWireMask={unit3Bridge.onChangeWireMask}
        />
      )}

      {/* Dedicated Acid-Base Titration & Colored Indicators Panel for 3AS Unit 4 */}
      {unit4Bridge && (
        <Unit4ControlPanel
          mode={unit4Bridge.mode}
          onModeChange={(next) => {
            setCheckFeedback(null);
            unit4Bridge.onModeChange(next);
          }}
          indicatorKey={unit4Bridge.indicatorKey}
          onIndicatorChange={unit4Bridge.onIndicatorChange}
          snapshot={unit4Bridge.snapshot}
          phCal={unit4Bridge.phCal}
          onPhCalAction={unit4Bridge.onPhCalAction}
        />
      )}

      {/* Dedicated Alpha/Beta-/Beta+ Nuclear Decay & Geiger Counter Panel for 3AS Unit 5 */}
      {unit5Bridge && (
        <Unit5ControlPanel
          decayMode={unit5Bridge.decayMode}
          onDecayModeChange={(next) => {
            setCheckFeedback(null);
            unit5Bridge.onDecayModeChange(next);
          }}
          snapshot={unit5Bridge.snapshot}
        />
      )}

      {/* Dedicated Live Energy Balance Diagram for 2AS Unit 1 */}
      {unit.id === '2as-u1-work-energy' && (
        <EnergyBalanceDiagram visualState={snapshot.visualState} />
      )}

      {/* Quick Optical Medium / TIR Preset Strip for 1AS Unit 2 */}
      {unit.id === '1as-u2-refraction' && (
        <div
          className="p-4 border-b border-slate-200 bg-slate-50/70 flex flex-col gap-2"
          data-testid="refraction-presets"
        >
          <span className="text-xs font-bold text-slate-900">
            أوساط سريعة (الماء / الزجاج / الانعكاس الكلي)
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { label: 'هواء ← ماء (1.33)', n1: 1.0, n2: 1.33, i1: 40 },
                { label: 'هواء ← زجاج (1.48)', n1: 1.0, n2: 1.48, i1: 40 },
                { label: 'ماء ← هواء (انعكاس كلي)', n1: 1.33, n2: 1.0, i1: 55 },
                { label: 'زجاج ← هواء (انعكاس كلي)', n1: 1.48, n2: 1.0, i1: 50 },
              ] as const
            ).map((preset, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  onParamChange('n1', preset.n1);
                  onParamChange('n2', preset.n2);
                  onParamChange('i1Deg', preset.i1);
                  setCheckFeedback(null);
                }}
                className="px-2 py-1.5 text-[11px] font-semibold rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 transition-colors whitespace-nowrap truncate"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Experiment Parameter Controls (auto-collapses when full 10-sample results are shown so table & curves fit immediately) */}
      <details
        key={`params-${unit.id}-${unit1Bridge?.workflow.recordedPoints.length === 10 ? 'full' : 'open'}`}
        open={!unit1Bridge || unit1Bridge.workflow.recordedPoints.length < 10}
        className="group p-3.5 border-b border-slate-200"
      >
        <summary className="flex items-center justify-between cursor-pointer list-none select-none">
          <h2 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5 text-sky-600" />
            <span>ضبط معطيات التجربة</span>
          </h2>
          <div className="flex items-center gap-2">
            {labMode === 'demo' && (
              <span className="text-[11px] font-medium text-amber-700">
                وضع العرض التلقائي نشط
              </span>
            )}
            <span className="text-[10.5px] font-semibold text-sky-700 group-open:hidden">
              إظهار المعطيات ▾
            </span>
            <span className="text-[10.5px] font-semibold text-slate-500 hidden group-open:inline">
              طي ▴
            </span>
          </div>
        </summary>

        <div className="flex flex-col gap-3 mt-3">
          {activeParamsList
            .filter((p) => {
              if (unit1Bridge?.method === 'conductimetry' && p.key === 'c2') {
                return false;
              }
              if (unit1Bridge && unit1Bridge.method !== 'gas_volume' && p.key === 'vm') {
                return false;
              }
              if (
                unit2Bridge?.subSim === 'vertical_fall' &&
                Math.round(params.u2_dragMode ?? 1) === 0 &&
                (p.key === 'u2_archimedes' ||
                  p.key === 'u2_kAir' ||
                  p.key === 'u2_volumeL')
              ) {
                return false;
              }
              return true;
            })
            .map((p) => {
              const val = params[p.key] ?? p.defaultValue;
              const labelText = getParamDisplayLabel(p.key, p.label);

              const paramOptions =
                'options' in p && Array.isArray(p.options)
                  ? (p.options as { label: string; value: number }[])
                  : undefined;

              if (paramOptions && paramOptions.length > 0) {
                return (
                  <div key={p.key} className="flex flex-col gap-1.5">
                    <span className="text-xs text-slate-700 font-medium">
                      {labelText}
                    </span>
                    <div
                      className={`grid gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200 ${
                        paramOptions.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
                      }`}
                    >
                      {paramOptions.map((opt) => {
                        const selected = Math.abs(val - opt.value) < 0.01;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => {
                              onParamChange(p.key, opt.value);
                              setCheckFeedback(null);
                            }}
                            className={`px-2 py-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap truncate ${
                              selected
                                ? 'bg-sky-600 text-white font-semibold shadow-sm'
                                : 'text-slate-700 hover:bg-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              }

              return (
                <div key={p.key} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <label
                      htmlFor={`param-${p.key}`}
                      className="text-slate-700 truncate font-medium"
                    >
                      {labelText}
                    </label>
                    <span
                      dir="ltr"
                      className="font-mono tabular-nums text-sky-700 font-semibold shrink-0"
                    >
                      {p.symbol} ={' '}
                      {val.toFixed(p.step < 0.1 ? 2 : p.step < 1 ? 1 : 0)}{' '}
                      {p.unit}
                    </span>
                  </div>
                  <input
                    id={`param-${p.key}`}
                    type="range"
                    min={p.min}
                    max={p.max}
                    step={p.step}
                    value={val}
                    onChange={(e) => {
                      onParamChange(p.key, parseFloat(e.target.value));
                      setCheckFeedback(null);
                    }}
                    className="w-full lab-slider"
                  />
                </div>
              );
            })}
        </div>
      </details>

      {/* Results Exploitation Tab Bar */}
      <div className="px-4 pt-3 pb-2 border-b border-slate-200">
        <div
          role="tablist"
          aria-label="تبويبات استغلال النتائج"
          className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'measurements'}
            onClick={() => onTabChange('measurements')}
            className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'measurements'
                ? 'bg-white text-sky-800 shadow-sm font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Gauge className="w-3.5 h-3.5 shrink-0" />
            <span>القياسات</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'chart'}
            onClick={() => onTabChange('chart')}
            className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'chart'
                ? 'bg-white text-sky-800 shadow-sm font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LineChart className="w-3.5 h-3.5 shrink-0" />
            <span>المنحنى والمماس</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'equations'}
            onClick={() => onTabChange('equations')}
            className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'equations'
                ? 'bg-white text-sky-800 shadow-sm font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Table2 className="w-3.5 h-3.5 shrink-0" />
            <span>الجدول والمعادلات</span>
          </button>
        </div>
      </div>

      {/* Tab Content */}
      <div className="p-4 flex-1">
        {activeTab === 'measurements' && (
          <div className="flex flex-col gap-4">
            {/* Live Precision Digital Readouts */}
            <div className="grid grid-cols-2 gap-2.5">
              {snapshot.readouts.map((r, idx) => (
                <div
                  key={idx}
                  className={`rounded-xl border p-3 bg-slate-50 ${
                    r.emphasis === 'primary'
                      ? 'border-sky-300 bg-sky-50/40'
                      : r.emphasis === 'warning'
                        ? 'border-rose-300 bg-rose-50/40'
                        : 'border-slate-200'
                  }`}
                >
                  <span className="block text-[11px] text-slate-600 truncate">
                    {r.label}
                  </span>
                  <div
                    dir="ltr"
                    className="mt-1.5 flex items-baseline justify-end gap-1.5"
                  >
                    <span
                      className={`font-mono tabular-nums text-xl font-bold ${
                        r.emphasis === 'primary'
                          ? 'text-sky-700'
                          : r.emphasis === 'secondary'
                            ? 'text-amber-700'
                            : r.emphasis === 'warning'
                              ? 'text-rose-700'
                              : 'text-slate-900'
                      }`}
                    >
                      {r.value.toFixed(r.decimals)}
                    </span>
                    {r.unit && (
                      <span className="font-mono text-[11px] text-slate-500">
                        {r.unit}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Recorded 10-Sample Titration Table + Linked Curves x(t) & [I2](t) */}
            {unit1Bridge &&
              unit1Bridge.method === 'titration' && (() => {
                const pts = unit1Bridge.workflow.recordedPoints;
                const ptBySample = new Map(pts.map((p) => [p.sampleIndex, p]));
                const maxXPt = Math.max(1, ...pts.map((p) => p.xMmol));
                const maxI2Pt = Math.max(1, ...pts.map((p) => p.i2ConcMmolL));
                const renderMiniCurve = (
                  title: string,
                  unitStr: string,
                  strokeHex: string,
                  maxY: number,
                  getY: (p: (typeof pts)[number]) => number,
                  testId: string,
                ) => {
                  const W = 220;
                  const H = 118;
                  const pL = 30;
                  const pR = 10;
                  const pT = 16;
                  const pB = 22;
                  const cw = W - pL - pR;
                  const ch = H - pT - pB;
                  const yCap = maxY * 1.15;
                  const sortedPts = [...pts].sort((a, b) => a.timeMin - b.timeMin);
                  const pathD = sortedPts
                    .map((p, i) => {
                      const sx = pL + (p.timeMin / 30) * cw;
                      const sy = pT + ch - (getY(p) / yCap) * ch;
                      return `${i === 0 ? 'M' : 'L'}${sx.toFixed(1)},${sy.toFixed(1)}`;
                    })
                    .join(' ');
                  return (
                    <div
                      key={testId}
                      data-testid={testId}
                      dir="ltr"
                      className="rounded-xl border border-slate-200 bg-[#f8fafc] p-2"
                    >
                      <div className="flex items-center justify-between text-[11px] font-bold px-1 mb-1">
                        <span style={{ color: strokeHex }}>
                          {title}
                        </span>
                        <span className="text-slate-500 font-mono text-[10px]">
                          {unitStr}
                        </span>
                      </div>
                      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block">
                        <line x1={pL} y1={pT + ch} x2={pL + cw} y2={pT + ch} stroke="#cbd5e1" strokeWidth="1" />
                        <line x1={pL} y1={pT} x2={pL} y2={pT + ch} stroke="#cbd5e1" strokeWidth="1" />
                        <text x={pL - 3} y={pT + 6} textAnchor="end" fill="#64748b" fontSize="8" fontFamily="monospace">
                          {yCap.toFixed(1)}
                        </text>
                        <text x={pL + cw} y={H - 5} textAnchor="end" fill="#64748b" fontSize="8" fontFamily="monospace">
                          30m
                        </text>
                        {sortedPts.length >= 2 && (
                          <path d={pathD} fill="none" stroke={strokeHex} strokeWidth="2" strokeLinejoin="round" />
                        )}
                        {sortedPts.map((p) => {
                          const sx = pL + (p.timeMin / 30) * cw;
                          const sy = pT + ch - (getY(p) / yCap) * ch;
                          const isHi = highlightedSampleIdx === p.sampleIndex;
                          return (
                            <g
                              key={p.sampleIndex}
                              className="cursor-pointer"
                              onMouseEnter={() => setHighlightedSampleIdx(p.sampleIndex)}
                              onMouseLeave={() => setHighlightedSampleIdx(null)}
                            >
                              {isHi && (
                                <circle cx={sx} cy={sy} r="6.5" fill="#0284c7" opacity="0.22" />
                              )}
                              <circle
                                cx={sx}
                                cy={sy}
                                r={isHi ? '3.8' : '2.8'}
                                fill={isHi ? '#0284c7' : '#059669'}
                                stroke="#ffffff"
                                strokeWidth="0.9"
                              />
                              <text
                                x={sx}
                                y={Math.max(pT + 7, sy - 5)}
                                textAnchor="middle"
                                fill={isHi ? '#0284c7' : '#065f46'}
                                fontSize={isHi ? '8.5' : '6.8'}
                                fontWeight="700"
                                fontFamily="monospace"
                              >
                                {p.sampleIndex + 1}
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                    </div>
                  );
                };

                return (
                  <div className="flex flex-col gap-2.5">
                    {/* Explicit Total Progress Stoichiometry Formula Banner */}
                    <div
                      className="rounded-xl border border-sky-200 bg-sky-50/70 px-3 py-2 flex flex-col gap-1"
                      data-testid="titration-progress-formula"
                    >
                      <span className="text-[11px] font-bold text-sky-900">
                        علاقة التقدم في المزيج الكلي (حيث V₀ = V_total / 10):
                      </span>
                      <div
                        dir="ltr"
                        className="font-mono text-xs font-bold text-sky-950 bg-white border border-sky-200 rounded-md px-2 py-1 text-center"
                      >
                        x(t) = 10 × n(I₂)_عينة = 5 × Ct × VE
                      </div>
                    </div>

                    <div
                      className="rounded-xl border border-emerald-200 bg-white overflow-hidden"
                      data-testid="recorded-titration-table"
                    >
                      <div className="px-3 py-2 border-b border-emerald-100 bg-emerald-50/60 text-xs font-bold text-emerald-900 flex items-center justify-between">
                        <span>جدول قياسات العينات العشر (1 – 10)</span>
                        <span dir="ltr" className="font-mono text-[11px] text-emerald-700">
                          {pts.length}/10
                        </span>
                      </div>
                      <div className="overflow-x-auto max-h-64 overflow-y-auto">
                        <table className="w-full text-[11px] font-mono tabular-nums text-center">
                          <thead className="sticky top-0 bg-slate-50">
                            <tr className="border-b border-slate-200 text-slate-600">
                              <th className="py-1.5 px-1.5">العينة</th>
                              <th className="py-1.5 px-1.5">t (min)</th>
                              <th className="py-1.5 px-1.5">V_E (mL)</th>
                              <th className="py-1.5 px-1.5">n(I₂)_عينة</th>
                              <th className="py-1.5 px-1.5">x (mmol)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-slate-800">
                            {Array.from({ length: 10 }, (_, idx) => {
                              const pt = ptBySample.get(idx);
                              const isActive =
                                unit1Bridge.workflow.activeSampleIndex === idx;
                              const isHighlighted = highlightedSampleIdx === idx;
                              return (
                                <tr
                                  key={idx}
                                  onMouseEnter={() =>
                                    pt ? setHighlightedSampleIdx(idx) : undefined
                                  }
                                  onMouseLeave={() => setHighlightedSampleIdx(null)}
                                  className={
                                    isHighlighted
                                      ? 'bg-sky-100/80'
                                      : isActive
                                        ? 'bg-amber-50'
                                        : pt
                                          ? 'bg-emerald-50/25 hover:bg-sky-50 cursor-pointer'
                                          : 'text-slate-400'
                                  }
                                >
                                  <td className="py-1.5 px-1.5 font-bold">
                                    {pt ? (
                                      <span className="text-emerald-700">
                                        {idx + 1} ✓
                                      </span>
                                    ) : isActive ? (
                                      <span className="text-sky-700">
                                        {idx + 1} …
                                      </span>
                                    ) : (
                                      <span>{idx + 1}</span>
                                    )}
                                  </td>
                                  <td className="py-1.5 px-1.5">
                                    {pt ? pt.timeMin.toFixed(1) : '—'}
                                  </td>
                                  <td className="py-1.5 px-1.5 text-amber-700 font-semibold">
                                    {pt ? pt.veRecordedMl.toFixed(2) : '—'}
                                  </td>
                                  <td className="py-1.5 px-1.5 text-sky-700 font-semibold">
                                    {pt ? pt.nI2SampleMmol.toFixed(3) : '—'}
                                  </td>
                                  <td className="py-1.5 px-1.5 text-emerald-700 font-semibold">
                                    {pt ? pt.xMmol.toFixed(2) : '—'}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {pts.length > 0 && (
                      <div
                        className="grid grid-cols-2 gap-2"
                        data-testid="instant-dual-curves"
                      >
                        {renderMiniCurve(
                          'x(t) = 10×n(I₂)_عينة',
                          'mmol',
                          '#0284c7',
                          maxXPt,
                          (p) => p.xMmol,
                          'mini-curve-x',
                        )}
                        {renderMiniCurve(
                          '[I₂](t)',
                          'mmol/L',
                          '#d97706',
                          maxI2Pt,
                          (p) => p.i2ConcMmolL,
                          'mini-curve-i2',
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

            {/* Practical Baccalauréat Challenge & LocalStorage Progress */}
            <form
              onSubmit={handleExamCheck}
              data-testid="bac-challenge-card"
              className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex flex-col gap-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <Trophy className="w-3.5 h-3.5 text-amber-500" />
                  <span>{challengeSpec ? challengeSpec.title : `التحقق بدقة التقييم: ${precisionInfo.shortLabel}`}</span>
                </span>
                {unitProgress && (
                  <span
                    data-testid="unit-progress-badge"
                    className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full border ${
                      unitProgress.completed
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                        : 'bg-amber-50 text-amber-800 border-amber-300'
                    }`}
                  >
                    {unitProgress.completed
                      ? `✓ مكتمل (${unitProgress.bestScorePct}%)`
                      : `محاولات: ${unitProgress.attempts} (${unitProgress.bestScorePct}%)`}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {challengeSpec ? challengeSpec.scenarioAr : activeExamPrompt}
              </p>
              {challengeSpec && (
                <div className="text-[11px] font-semibold text-sky-900 bg-sky-50 border border-sky-200 rounded-md px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2">
                  <span>المطلوب: {activeExamPrompt}</span>
                  {challengeSpec.mysteryParams && (
                    <button
                      type="button"
                      data-testid="launch-mystery-challenge-btn"
                      onClick={() => {
                        Object.entries(challengeSpec.mysteryParams!).forEach(([k, v]) => {
                          onParamChange(k, v);
                        });
                        setCheckFeedback(null);
                      }}
                      className="px-2 py-0.5 text-[10.5px] font-bold rounded bg-sky-600 hover:bg-sky-500 text-white"
                    >
                      تشغيل عينة الامتحان المجهولة
                    </button>
                  )}
                </div>
              )}
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="any"
                  value={userAnswer}
                  onChange={(e) => setUserAnswer(e.target.value)}
                  placeholder={`أدخل القيمة (${activeExamUnit})`}
                  aria-label="أدخل النتيجة التجريبية للتحقق"
                  className="flex-1 min-w-0 px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-sky-500"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  تحقق واحفظ
                </button>
              </div>

              {checkFeedback && (
                <div
                  className={`flex items-start gap-2 rounded-lg p-2.5 text-xs border ${
                    checkFeedback.passed
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                      : 'bg-rose-50 border-rose-300 text-rose-900'
                  }`}
                >
                  {checkFeedback.passed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <div className="leading-relaxed">
                    {checkFeedback.passed ? (
                      <span>
                        إجابة دقيقة ومقبولة! تم حفظ تقدمك في دفتر التلميذ ({checkFeedback.scorePct ?? 100}%).
                      </span>
                    ) : (
                      <span>
                        خارج هامش الخطأ المطلوب (الفارق{' '}
                        <span dir="ltr" className="font-mono tabular-nums">
                          ±{checkFeedback.absError.toFixed(3)}
                        </span>
                        ). القيمة المرجعية:{' '}
                        <strong dir="ltr" className="font-mono tabular-nums">
                          {checkFeedback.expected.toFixed(2)} {activeExamUnit}
                        </strong>
                        .
                      </span>
                    )}
                  </div>
                </div>
              )}
            </form>

            {/* Lab Notebook Export Bar (CSV & Printable PDF Worksheet) */}
            <div
              data-testid="lab-notebook-export-bar"
              className="rounded-xl border border-slate-200 bg-white p-3 flex flex-wrap items-center justify-between gap-2"
            >
              <span className="text-xs font-bold text-slate-800">
                دفتر المخبر وتصدير التقرير:
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="export-csv-btn"
                  onClick={() =>
                    exportLabReportCsv({
                      unit,
                      params,
                      snapshot,
                      recordedTitrationPoints: unit1Bridge?.workflow.recordedPoints,
                      tangentSummary,
                    })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>تصدير CSV</span>
                </button>
                <button
                  type="button"
                  data-testid="export-pdf-btn"
                  onClick={() =>
                    printLabReportPdf({
                      unit,
                      params,
                      snapshot,
                      recordedTitrationPoints: unit1Bridge?.workflow.recordedPoints,
                      tangentSummary,
                    })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-300"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>طباعة / PDF</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'chart' && (
          <div className="flex flex-col gap-3">
            {unit1Bridge && (
              <div
                role="group"
                aria-label="اختيار المنحنى البياني"
                className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200"
              >
                {unit1Bridge.snapshot.availableCurves.map((c) => {
                  const active =
                    c.key === unit1Bridge.snapshot.activeCurveKey;
                  return (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() => unit1Bridge.onCurveChange(c.key)}
                      aria-pressed={active}
                      className={`flex-1 px-2.5 py-1.5 text-xs font-mono font-semibold rounded-md transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-sky-600 text-white shadow-sm'
                          : 'text-slate-700 hover:bg-white'
                      }`}
                    >
                      {c.label}
                    </button>
                  );
                })}
              </div>
            )}

            {unit2Bridge && (
              <div
                role="group"
                aria-label="اختيار منحنى الوحدة الثانية"
                className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200"
              >
                {unit2Bridge.snapshot.availableCurves.map((c) => {
                  const active = c.key === unit2Bridge.snapshot.activeCurveKey;
                  return (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() => unit2Bridge.onCurveChange(c.key)}
                      aria-pressed={active}
                      className={`flex-1 px-2 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-sky-600 text-white shadow-sm'
                          : 'text-slate-700 hover:bg-white'
                      }`}
                    >
                      {c.label}
                    </button>
                  );
                })}
              </div>
            )}

            {unit3Bridge && (
              <div
                role="group"
                aria-label="اختيار منحنى الوحدة الثالثة"
                className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200"
              >
                {unit3Bridge.snapshot.availableCurves.map((c) => {
                  const active = c.key === unit3Bridge.snapshot.activeCurveKey;
                  return (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() => unit3Bridge.onCurveChange(c.key)}
                      aria-pressed={active}
                      className={`flex-1 px-2 py-1.5 text-xs font-mono font-semibold rounded-md transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-sky-600 text-white shadow-sm'
                          : 'text-slate-700 hover:bg-white'
                      }`}
                    >
                      {c.label}
                    </button>
                  );
                })}
              </div>
            )}

            {unit4Bridge && (
              <div
                role="group"
                aria-label="اختيار منحنى الوحدة الرابعة"
                className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200"
              >
                {unit4Bridge.snapshot.availableCurves.map((c) => {
                  const active = c.key === unit4Bridge.snapshot.activeCurveKey;
                  return (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() => unit4Bridge.onCurveChange(c.key)}
                      aria-pressed={active}
                      className={`flex-1 px-2 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-sky-600 text-white shadow-sm'
                          : 'text-slate-700 hover:bg-white'
                      }`}
                    >
                      {c.label}
                    </button>
                  );
                })}
              </div>
            )}

            {unit5Bridge && (
              <div
                role="group"
                aria-label="اختيار منحنى الوحدة الخامسة"
                className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200"
              >
                {unit5Bridge.snapshot.availableCurves.map((c) => {
                  const active = c.key === unit5Bridge.snapshot.activeCurveKey;
                  return (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() => unit5Bridge.onCurveChange(c.key)}
                      aria-pressed={active}
                      className={`flex-1 px-2 py-1.5 text-xs font-mono font-semibold rounded-md transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-sky-600 text-white shadow-sm'
                          : 'text-slate-700 hover:bg-white'
                      }`}
                    >
                      {c.label}
                    </button>
                  );
                })}
              </div>
            )}

            {unit1Bridge && unit1Bridge.method === 'titration' && (
              <div className="rounded-lg border border-sky-200 bg-sky-50/70 px-2.5 py-1.5 text-[11px] font-mono text-sky-900 flex items-center justify-between gap-2">
                <span className="font-sans font-bold">علاقة التقدم (V₀ = V_total/10):</span>
                <span dir="ltr" className="font-bold">x(t) = 10 × n(I₂)_عينة = 5 × Ct × VE</span>
              </div>
            )}

            <InteractiveChart
              unit={unit}
              snapshot={snapshot}
              xAxisLabelOverride={
                activeUnit2Curve?.xAxisLabel ?? activeUnit4Curve?.xAxisLabel
              }
              xAxisUnitOverride={
                activeUnit2Curve?.xAxisUnit ?? activeUnit4Curve?.xAxisUnit
              }
              yAxisLabelOverride={
                activeUnit1Curve?.label ??
                activeUnit2Curve?.yAxisLabel ??
                activeUnit3Curve?.yAxisLabel ??
                activeUnit4Curve?.yAxisLabel ??
                activeUnit5Curve?.yAxisLabel
              }
              yAxisUnitOverride={
                activeUnit1Curve?.unit ??
                activeUnit2Curve?.yAxisUnit ??
                activeUnit3Curve?.yAxisUnit ??
                activeUnit4Curve?.yAxisUnit ??
                activeUnit5Curve?.yAxisUnit
              }
              slopeLabelOverride={
                activeUnit2Curve?.slopeLabel ??
                activeUnit3Curve?.slopeLabel ??
                activeUnit4Curve?.slopeLabel ??
                activeUnit5Curve?.slopeLabel
              }
              slopeUnitOverride={
                activeUnit2Curve?.slopeUnit ??
                activeUnit3Curve?.slopeUnit ??
                activeUnit4Curve?.slopeUnit ??
                activeUnit5Curve?.slopeUnit
              }
              recordedPoints={unit1Bridge?.snapshot.recordedCurvePoints}
              highlightedSampleIndex={highlightedSampleIdx}
              onTangentChange={setTangentSummary}
            />
          </div>
        )}

        {activeTab === 'equations' && (
          <div className="flex flex-col gap-4" data-testid="equations-panel">
            {activeProgressTable && (
              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="px-3 py-2.5 border-b border-slate-200 bg-slate-50 flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-slate-900">
                      جدول التقدم للتفاعل الكيميائي
                    </h3>

                    {unit1Bridge && (
                      <div
                        role="group"
                        aria-label="نمط عرض جدول التقدم"
                        className="inline-flex items-center gap-0.5 p-0.5 rounded-md bg-slate-100 border border-slate-200"
                      >
                        {(
                          [
                            { id: 'symbols', label: 'بالرموز' },
                            { id: 'withX', label: 'بدلالة x' },
                            { id: 'values', label: 'بالقيم' },
                          ] as const
                        ).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setTableMode(m.id)}
                            aria-pressed={tableMode === m.id}
                            className={`px-2 py-0.5 text-[10.5px] font-semibold rounded transition-colors whitespace-nowrap ${
                              tableMode === m.id
                                ? 'bg-sky-600 text-white'
                                : 'text-slate-700 hover:bg-white'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <p
                    dir="ltr"
                    className="font-mono text-xs text-sky-800 font-semibold text-center"
                  >
                    {activeProgressTable.reactionEquation}
                  </p>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-right border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-600 bg-slate-50/70">
                        <th className="py-2 px-2.5 font-medium">حالة الجملة</th>
                        <th className="py-2 px-2 font-medium">التقدم</th>
                        {activeProgressTable.columns.map((c, idx) => (
                          <th
                            key={idx}
                            dir="ltr"
                            className="py-2 px-2 font-mono font-semibold text-slate-800 text-center"
                          >
                            {c.species}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                      <tr>
                        <td className="py-2 px-2.5 font-sans text-slate-700">
                          الابتدائية
                        </td>
                        <td className="py-2 px-2 text-slate-500">0</td>
                        {activeProgressTable.columns.map((c, idx) => (
                          <td key={idx} className="py-2 px-2 text-center text-slate-800">
                            {c.initial}
                          </td>
                        ))}
                      </tr>
                      <tr className="bg-sky-50">
                        <td className="py-2 px-2.5 font-sans font-semibold text-sky-900">
                          الانتقالية (t)
                        </td>
                        <td className="py-2 px-2 text-sky-700 font-semibold">
                          {activeProgressTable.xCurrent}
                        </td>
                        {activeProgressTable.columns.map((c, idx) => (
                          <td
                            key={idx}
                            className="py-2 px-2 text-center text-sky-900 font-semibold"
                          >
                            {c.intermediate}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2 px-2.5 font-sans text-slate-700">
                          النهائية
                        </td>
                        <td className="py-2 px-2 text-amber-700 font-semibold">
                          {activeProgressTable.xMax}
                        </td>
                        {activeProgressTable.columns.map((c, idx) => (
                          <td key={idx} className="py-2 px-2 text-center text-amber-800">
                            {c.final}
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="px-3 py-2 border-t border-slate-200 text-[11px] text-slate-600 leading-relaxed bg-slate-50/40">
                  {activeProgressTable.limitingNote}
                </div>
              </div>
            )}

            {/* Physical & Chemical Differential / Conservation Equations */}
            <div className="flex flex-col gap-2.5">
              <h3 className="text-xs font-bold text-slate-900">
                المعادلات والعلاقات الرياضية المطبقة
              </h3>
              {snapshot.equations.map((eq, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 flex flex-col gap-1.5"
                >
                  <span className="text-xs font-semibold text-slate-900">
                    {eq.title}
                  </span>
                  <div
                    dir="auto"
                    className="font-mono text-xs text-sky-900 bg-white border border-slate-200 rounded-lg px-2.5 py-2 overflow-x-auto"
                  >
                    {eq.symbolic}
                  </div>
                  <div
                    dir="auto"
                    className="font-mono tabular-nums text-[11px] text-amber-800 px-1 overflow-x-auto leading-relaxed"
                  >
                    {eq.substituted}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}

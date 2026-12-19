import {
  Droplets,
  Snowflake,
  FlaskConical,
  Gauge,
  Activity,
  BookmarkCheck,
  Sparkles,
  Beaker,
  Zap,
  Wind,
  CheckCircle2,
  ThermometerSnowflake,
  SkipForward,
  AlertTriangle,
  RotateCcw,
} from 'lucide-react';
import { AnalyticalBalanceWidget } from './AnalyticalBalanceWidget';
import {
  TitrationWorkflowState,
  UNIT1_SAMPLE_COUNT,
  Unit1ExtendedSnapshot,
  Unit1Method,
} from '../physics/unit1Kinetics';
import {
  ICE_COOLING_SEC,
  computeIceCoolingState,
} from '../physics/titrationAnimation';

export interface Unit1TitrationActions {
  onZeroBurette: () => void;
  onTitrationAddR1?: () => void;
  onTitrationAddR2?: () => void;
  onMixAndStart: () => void;
  onSkipDistribution: () => void;
  onSampleToIceBath: (sampleIndex?: number) => void;
  onTransferToFlask: () => void;
  onToggleContinuousDrip: () => void;
  onAddDrop: (deltaMl: number) => void;
  onAddStarch: () => void;
  onRecordEquivalence: () => void;
  onBypassQuenchAndTransfer?: () => void;
  onRetryCurrentSample?: () => void;
  onToggleStopperLoose?: () => void;
  onInstantResults: () => void;
  onConductRinseProbe: () => void;
  onConductAddSolvent?: () => void;
  onConductImmerseProbe: () => void;
  onConductStartReaction: () => void;
  onPressureAddAcid?: () => void;
  onPressureAddMg?: () => void;
  onPressureAddReactants: () => void;
  onPressureSealAndStart: () => void;
  onGasZeroCylinder: () => void;
  onGasAddAcid?: () => void;
  onGasAddMg?: () => void;
  onGasSealAndStart: () => void;
}

interface Unit1ControlPanelProps {
  method: Unit1Method;
  onMethodChange: (m: Unit1Method) => void;
  snapshot: Unit1ExtendedSnapshot;
  workflow: TitrationWorkflowState;
  actions: Unit1TitrationActions;
  params?: Record<string, number>;
  onParamChange?: (key: string, value: number) => void;
}

export function Unit1ControlPanel({
  method,
  onMethodChange,
  snapshot,
  workflow,
  actions,
  params,
  onParamChange,
}: Unit1ControlPanelProps) {
  const titratedSet = new Set(
    workflow.recordedPoints.map((pt) => pt.sampleIndex),
  );
  const nextSampleIdx = Array.from(
    { length: UNIT1_SAMPLE_COUNT },
    (_, i) => i,
  ).find((i) => !titratedSet.has(i));
  const inIceBath = (snapshot.visualState.sampleInIceBath ?? 0) > 0.5;
  const isDistributing = Boolean(workflow.pipetteDistributing);
  const isTransitToIce = Boolean(workflow.sampleToIceAnim);
  const isCooling = Boolean(workflow.isCoolingInIceBath);
  const isTransferringToFlask = Boolean(workflow.transferToFlaskAnim);
  const isAddingStarch = Boolean(workflow.starchAddingAnim);
  const distributedCount =
    workflow.pipetteDistributedCount ??
    (workflow.reactantsMixed ? UNIT1_SAMPLE_COUNT : 0);
  const liveIceTempC =
    workflow.iceBathTempC ?? (inIceBath ? 0.0 : 25.0);
  const coolingState =
    isCooling && workflow.iceCoolingStartEpochMs
      ? computeIceCoolingState(
          (Date.now() - workflow.iceCoolingStartEpochMs) / 1000,
        )
      : {
          tempC: liveIceTempC,
          remainingSec: ICE_COOLING_SEC,
          progress: 0,
          isDone: !isCooling,
        };

  return (
    <div
      className="flex flex-col gap-2.5 p-3 border-b border-slate-200 bg-slate-50/70"
      data-testid="unit1-method-panel"
    >
      {/* 4 Monitoring Methods Switcher for 3AS Unit 1 */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] font-bold text-slate-700">
          طريقة المتابعة الزمنية (الوحدة 01)
        </span>
        <div
          role="tablist"
          aria-label="طرق المتابعة الزمنية للتحول الكيميائي"
          className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200"
        >
          <button
            type="button"
            role="tab"
            aria-selected={method === 'titration'}
            onClick={() => onMethodChange('titration')}
            className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
              method === 'titration'
                ? 'bg-sky-600 text-white shadow-sm'
                : 'text-slate-700 hover:bg-white'
            }`}
          >
            <Droplets className="w-3.5 h-3.5 shrink-0" />
            <span>المعايرة اللونية</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={method === 'conductimetry'}
            onClick={() => onMethodChange('conductimetry')}
            className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
              method === 'conductimetry'
                ? 'bg-sky-600 text-white shadow-sm'
                : 'text-slate-700 hover:bg-white'
            }`}
          >
            <Activity className="w-3.5 h-3.5 shrink-0" />
            <span>قياس الناقلية</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={method === 'pressure'}
            onClick={() => onMethodChange('pressure')}
            className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
              method === 'pressure'
                ? 'bg-sky-600 text-white shadow-sm'
                : 'text-slate-700 hover:bg-white'
            }`}
          >
            <Gauge className="w-3.5 h-3.5 shrink-0" />
            <span>قياس الضغط</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={method === 'gas_volume'}
            onClick={() => onMethodChange('gas_volume')}
            className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
              method === 'gas_volume'
                ? 'bg-sky-600 text-white shadow-sm'
                : 'text-slate-700 hover:bg-white'
            }`}
          >
            <Wind className="w-3.5 h-3.5 shrink-0" />
            <span>قياس حجم الغاز</span>
          </button>
        </div>
      </div>

      {/* Interactive Step-by-Step Colorimetric Titration Workbench (10 Pre-Divided Samples) */}
      {method === 'titration' && (
        <div
          className="rounded-xl border border-slate-200 bg-white p-3 flex flex-col gap-2.5"
          data-testid="colorimetric-workbench"
        >
          {/* Live Beer-Lambert Color & Ice Bath Readout Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-4 h-4 rounded-full border border-slate-300 shrink-0"
                style={{ backgroundColor: snapshot.flaskColor.cssHex }}
                aria-hidden="true"
              />
              <span className="text-xs font-semibold text-slate-800 truncate">
                لون الدورق: {snapshot.flaskColor.arabicName}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10.5px] font-mono tabular-nums font-bold ${
                  inIceBath || isCooling
                    ? 'bg-sky-50 text-sky-800 border-sky-300'
                    : 'bg-slate-50 text-slate-600 border-slate-200'
                }`}
              >
                <ThermometerSnowflake className="w-3 h-3 shrink-0" />
                <span dir="ltr">{liveIceTempC.toFixed(1)} °C</span>
              </span>
              <span
                dir="ltr"
                className="font-mono tabular-nums text-xs font-bold text-sky-700"
              >
                V_b = {workflow.buretteVolumeAddedMl.toFixed(2)} mL
              </span>
            </div>
          </div>

          {/* Live Pipette Distribution Progress + Skip Control */}
          {isDistributing && (
            <div
              className="rounded-lg border border-sky-200 bg-sky-50/90 px-2.5 py-2 flex items-center justify-between gap-2"
              data-testid="panel-pipette-status"
            >
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="text-[11px] font-bold text-sky-900">
                  {distributedCount >= UNIT1_SAMPLE_COUNT
                    ? '✓ تم تقسيم 10 / 10 عينات'
                    : `تم تقسيم ${distributedCount} / 10 عينات`}
                </span>
                <span className="text-[10px] text-sky-700">
                  {distributedCount >= UNIT1_SAMPLE_COUNT
                    ? 'ابدأ بسقي ومعايرة العينة 1'
                    : 'سحب 10 mL بالماصة العيارية وتوزيعها على الكؤوس...'}
                </span>
              </div>
              {distributedCount < UNIT1_SAMPLE_COUNT && (
                <button
                  type="button"
                  data-testid="panel-skip-distribution-btn"
                  onClick={actions.onSkipDistribution}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded-md bg-white hover:bg-sky-100 text-sky-800 border border-sky-300 shrink-0 whitespace-nowrap"
                >
                  <SkipForward className="w-3 h-3" />
                  <span>تخطي التوزيع</span>
                </button>
              )}
            </div>
          )}

          {/* Live Transit / Ice-Bath Cooling / Pouring Status Banner */}
          {isTransitToIce && (
            <div className="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] font-semibold text-sky-800">
              جاري نقل العينة {(workflow.activeSampleIndex ?? 0) + 1} إلى الحمام الجليدي...
            </div>
          )}

          {isCooling && (
            <div
              className="rounded-lg border border-cyan-300 bg-cyan-50/90 px-2.5 py-2 flex flex-col gap-1.5"
              data-testid="panel-cooling-status"
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1 font-bold text-cyan-950">
                  <Snowflake className="w-3.5 h-3.5 text-cyan-600 animate-spin" />
                  <span>جاري التبريد لتوقيف التفاعل...</span>
                </span>
                <span dir="ltr" className="font-mono tabular-nums font-bold text-cyan-800">
                  {liveIceTempC.toFixed(1)} °C · {coolingState.remainingSec.toFixed(1)}s
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-cyan-200/70 overflow-hidden">
                <div
                  className="h-full bg-cyan-600 transition-all duration-100"
                  style={{ width: `${Math.round(coolingState.progress * 100)}%` }}
                />
              </div>
              {actions.onBypassQuenchAndTransfer && (
                <button
                  type="button"
                  data-testid="bypass-quench-btn"
                  onClick={actions.onBypassQuenchAndTransfer}
                  className="self-start text-[10px] font-semibold text-amber-800 hover:text-amber-950 underline"
                >
                  تجربة خطأ: إفراغ العينة مباشرة دون إتمام السقي الجليدي
                </button>
              )}
            </div>
          )}

          {workflow.quenchBypassed && workflow.sampleInFlask && (
            <div
              data-testid="quench-bypassed-warning"
              className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-2 text-[11px] text-rose-900 flex items-start gap-1.5"
            >
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>
                <strong>تنبيه علمي:</strong> لم يتم إيقاف التفاعل بالسقي الجليدي الكافي — التفاعل ما زال مستمراً داخل العينة وحجم التكافؤ <span dir="ltr">V_E = {snapshot.currentSampleTrueVeMl.toFixed(2)} mL</span> يزداد مع الزمن!
              </span>
            </div>
          )}

          {workflow.sampleInFlask &&
            snapshot.currentSampleTrueVeMl > 0.05 &&
            workflow.buretteVolumeAddedMl > snapshot.currentSampleTrueVeMl + 0.15 && (
              <div
                data-testid="burette-overshoot-warning"
                className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-2 text-[11px] text-rose-900 flex flex-col gap-1.5"
              >
                <div className="flex items-start gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>تجاوزت نقطة التكافؤ (Overshoot):</strong> الحجم المضاف ({workflow.buretteVolumeAddedMl.toFixed(2)} mL) أكبر من <span dir="ltr">V_E = {snapshot.currentSampleTrueVeMl.toFixed(2)} mL</span>. أعد المعايرة بحذر قطرة بقطرة (+0.05 mL).
                  </span>
                </div>
                {actions.onRetryCurrentSample && (
                  <button
                    type="button"
                    data-testid="retry-sample-btn"
                    onClick={actions.onRetryCurrentSample}
                    className="self-start inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-bold rounded bg-white hover:bg-rose-100 text-rose-800 border border-rose-300"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>إعادة تصفير السحاحة لهذه العينة</span>
                  </button>
                )}
              </div>
            )}

          {isTransferringToFlask && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900">
              جاري سكب العينة المبرّدة في بيشر المعايرة...
            </div>
          )}

          {isAddingStarch && (
            <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-900">
              جاري إضافة قطرات من صمغ النشاء لمراقبة المعقد الأزرق النيلي...
            </div>
          )}

          {/* Pre-mixing Step: Two separate reactant beakers poured into Master Reaction Beaker */}
          <div className="rounded-lg border border-sky-200/80 bg-sky-50/70 px-2.5 py-2 flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2 text-[10.5px]">
              <span className="font-bold text-sky-950">
                تحضير المزيج الابتدائي (اسحب الكأسين 3D نحو البيشر الرئيسي أو اضغط):
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                data-testid="titration-add-r1-btn"
                onClick={actions.onTitrationAddR1}
                disabled={Boolean(workflow.titrationR1Added || workflow.reactantsMixed)}
                className={`inline-flex items-center justify-center gap-1 px-2 py-1 text-[10.5px] font-semibold rounded-md border transition-colors whitespace-nowrap disabled:opacity-75 ${
                  workflow.titrationR1Added || workflow.reactantsMixed
                    ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                    : 'bg-white hover:bg-sky-100 text-sky-900 border-sky-300'
                }`}
              >
                <Beaker className="w-3 h-3 shrink-0 text-sky-600" />
                <span>
                  {workflow.titrationR1Added || workflow.reactantsMixed
                    ? '✓ سكب محلول S₂O₈²⁻'
                    : '1أ. سكب كأس S₂O₈²⁻'}
                </span>
              </button>
              <button
                type="button"
                data-testid="titration-add-r2-btn"
                onClick={actions.onTitrationAddR2}
                disabled={Boolean(workflow.titrationR2Added || workflow.reactantsMixed)}
                className={`inline-flex items-center justify-center gap-1 px-2 py-1 text-[10.5px] font-semibold rounded-md border transition-colors whitespace-nowrap disabled:opacity-75 ${
                  workflow.titrationR2Added || workflow.reactantsMixed
                    ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                    : 'bg-white hover:bg-sky-100 text-sky-900 border-sky-300'
                }`}
              >
                <Beaker className="w-3 h-3 shrink-0 text-amber-600" />
                <span>
                  {workflow.titrationR2Added || workflow.reactantsMixed
                    ? '✓ سكب محلول KI'
                    : '1ب. سكب كأس KI'}
                </span>
              </button>
            </div>
          </div>

          {/* Protocol Steps 1 -> 4 */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={actions.onZeroBurette}
              disabled={
                workflow.buretteZeroingAnim ||
                isDistributing ||
                isTransitToIce ||
                isCooling ||
                isTransferringToFlask
              }
              className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium rounded-lg border transition-colors whitespace-nowrap disabled:opacity-40 ${
                workflow.buretteFilledAndZeroed
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
              }`}
            >
              <Beaker className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
              <span>1. ملء وتصفير السحاحة</span>
            </button>

            <button
              type="button"
              onClick={actions.onMixAndStart}
              disabled={
                !workflow.buretteFilledAndZeroed ||
                workflow.buretteZeroingAnim ||
                isDistributing
              }
              className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium rounded-lg border transition-colors whitespace-nowrap disabled:opacity-40 ${
                workflow.reactantsMixed
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                  : 'bg-sky-50 hover:bg-sky-100 text-sky-900 border-sky-300'
              }`}
            >
              <FlaskConical className="w-3.5 h-3.5 shrink-0 text-sky-600" />
              <span>2. تحضير وتقسيم المزيج (t = 0)</span>
            </button>

            <button
              type="button"
              onClick={() => actions.onSampleToIceBath()}
              disabled={
                !workflow.reactantsMixed ||
                Boolean(workflow.preMixReacting) ||
                isDistributing ||
                distributedCount < UNIT1_SAMPLE_COUNT ||
                isTransitToIce ||
                isCooling ||
                isTransferringToFlask ||
                workflow.sampleInIceBath ||
                workflow.sampleInFlask ||
                nextSampleIdx === undefined
              }
              className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium rounded-lg border transition-colors whitespace-nowrap disabled:opacity-40 ${
                workflow.sampleInIceBath
                  ? 'bg-sky-50 text-sky-900 border-sky-300'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
              }`}
            >
              <Snowflake className="w-3.5 h-3.5 text-sky-600 shrink-0" />
              <span>
                {nextSampleIdx !== undefined
                  ? nextSampleIdx === 0
                    ? '3. ابدأ بسقي ومعايرة العينة 1'
                    : `3. الكأس ${nextSampleIdx + 1} للحمام الجليدي`
                  : 'تمت معايرة جميع العينات'}
              </span>
            </button>

            <button
              type="button"
              onClick={actions.onTransferToFlask}
              disabled={
                !workflow.sampleInIceBath ||
                isCooling ||
                isTransferringToFlask ||
                workflow.sampleInFlask
              }
              className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium rounded-lg border transition-colors whitespace-nowrap disabled:opacity-40 ${
                workflow.sampleInFlask
                  ? 'bg-amber-50 text-amber-900 border-amber-300'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
              }`}
            >
              <FlaskConical className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>4. إفراغ في الدورق المخروطي</span>
            </button>
          </div>

          {/* 10 Equal Pre-Divided Sample Beakers Selector (1..10 in 2x5 rows) */}
          <div className="flex flex-col gap-1.5 pt-1 border-t border-slate-100">
            <div className="flex items-center justify-between text-[10.5px]">
              <span className="font-bold text-slate-700">
                كؤوس العينات العشر المتساوية (V₀ = V_total / 10):
              </span>
              <span dir="ltr" className="font-mono font-bold text-emerald-700">
                {titratedSet.size}/10
              </span>
            </div>
            <div
              className="grid grid-cols-5 gap-1"
              data-testid="sample-beakers-grid"
            >
              {Array.from({ length: UNIT1_SAMPLE_COUNT }, (_, idx) => {
                const isTitrated = titratedSet.has(idx);
                const isActive = workflow.activeSampleIndex === idx;
                const canPick =
                  workflow.reactantsMixed &&
                  !workflow.preMixReacting &&
                  !isDistributing &&
                  distributedCount >= UNIT1_SAMPLE_COUNT &&
                  !isTransitToIce &&
                  !isCooling &&
                  !isTransferringToFlask &&
                  !workflow.sampleInIceBath &&
                  !workflow.sampleInFlask &&
                  !isTitrated;
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={!canPick}
                    onClick={() => actions.onSampleToIceBath(idx)}
                    title={
                      isTitrated
                        ? `العينة ${idx + 1} ✓ تمّت معايرته`
                        : `اختيار العينة ${idx + 1} للتبريد والمعايرة`
                    }
                    className={`px-1 py-1 text-[10px] font-bold rounded-md border transition-colors whitespace-nowrap ${
                      isTitrated
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300 cursor-not-allowed'
                        : isActive
                          ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                          : canPick
                            ? 'bg-white hover:bg-sky-50 text-slate-800 border-slate-300'
                            : 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                    }`}
                  >
                    {isTitrated ? `${idx + 1} ✓` : `${idx + 1}`}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 5: Precision Drip, Starch Indicator & Record VE */}
          <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-slate-100">
            <button
              type="button"
              onClick={actions.onToggleContinuousDrip}
              disabled={!workflow.sampleInFlask || isTransferringToFlask || isAddingStarch}
              aria-pressed={workflow.continuousDrip}
              className={`px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors whitespace-nowrap disabled:opacity-40 ${
                workflow.continuousDrip
                  ? 'bg-sky-600 text-white border-sky-600'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
              }`}
            >
              {workflow.continuousDrip
                ? 'إيقاف التنقيط'
                : workflow.starchAdded
                  ? 'مواصلة التقطير'
                  : 'تنقيط مستمر'}
            </button>

            <button
              type="button"
              onClick={() => actions.onAddDrop(0.05)}
              disabled={!workflow.sampleInFlask || isTransferringToFlask || isAddingStarch}
              className="px-2 py-1.5 text-[11px] font-semibold rounded-lg bg-slate-50 hover:bg-slate-100 text-sky-800 border border-slate-200 disabled:opacity-40 whitespace-nowrap"
            >
              قطرة واحدة (+0.05 mL)
            </button>

            <button
              type="button"
              onClick={() => actions.onAddDrop(0.5)}
              disabled={!workflow.sampleInFlask || isTransferringToFlask || isAddingStarch}
              className="px-2 py-1.5 text-[11px] font-mono tabular-nums font-semibold rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200 disabled:opacity-40 whitespace-nowrap"
            >
              +0.50 mL
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={actions.onAddStarch}
              disabled={
                !workflow.sampleInFlask ||
                isTransferringToFlask ||
                workflow.starchAdded
              }
              className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors whitespace-nowrap disabled:opacity-45 ${
                workflow.starchAdded
                  ? 'bg-indigo-50 text-indigo-900 border-indigo-300'
                  : snapshot.flaskColor.starchRecommended
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-slate-50 hover:bg-slate-100 text-indigo-800 border-indigo-200'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>
                {workflow.starchAdded ? 'تم إضافة صمغ النشاء' : 'إضافة صمغ النشاء'}
              </span>
            </button>

            <button
              type="button"
              onClick={actions.onRecordEquivalence}
              disabled={!workflow.sampleInFlask || isTransferringToFlask || Boolean(workflow.discardToSinkAnim)}
              className="inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-bold rounded-lg bg-amber-500 hover:bg-amber-400 text-white disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <BookmarkCheck className="w-3.5 h-3.5 shrink-0" />
              <span>تسجيل V_E ورمي العينة في الحوض</span>
            </button>
          </div>

          {/* Instant Full Results Button */}
          <button
            type="button"
            data-testid="instant-results-btn"
            onClick={actions.onInstantResults}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-bold rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 transition-colors whitespace-nowrap"
          >
            <Zap className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>عرض النتائج الفورية (10 قياسات + المنحنيات)</span>
          </button>

          {/* Recorded VE points strip */}
          {workflow.recordedPoints.length > 0 && (
            <div className="pt-1.5 border-t border-slate-100 text-[11px] text-emerald-700 flex flex-wrap items-center justify-between gap-1">
              <span>
                العينات المعايرة: {workflow.recordedPoints.length}/10
              </span>
              <span dir="ltr" className="font-mono tabular-nums text-slate-600">
                {workflow.recordedPoints[workflow.recordedPoints.length - 1].sampleIndex + 1}: t={workflow.recordedPoints[workflow.recordedPoints.length - 1].timeMin.toFixed(1)}m · V_E={workflow.recordedPoints[workflow.recordedPoints.length - 1].veRecordedMl.toFixed(2)}mL
              </span>
            </div>
          )}
        </div>
      )}

      {/* Strict Step-by-Step Protocol for Method 2: Conductimetry */}
      {method === 'conductimetry' && (
        <div
          className="rounded-xl border border-slate-200 bg-white p-3 flex flex-col gap-2"
          data-testid="conductimetry-workbench"
        >
          <span className="text-[11px] font-bold text-slate-800">
            البروتوكول التجريبي لقياس الناقلية (اسحب الكؤوس والمسبار في المشهد 3D أو اضغط):
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={actions.onConductRinseProbe}
              className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors ${
                workflow.conductProbeRinsed
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                  : 'bg-sky-50 hover:bg-sky-100 text-sky-900 border-sky-300'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>1. شطف وتجفيف المسبار</span>
            </button>
            <button
              type="button"
              data-testid="conduct-add-solvent-btn"
              onClick={actions.onConductAddSolvent}
              className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors ${
                workflow.conductSolventAdded || workflow.conductReactionStarted
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                  : 'bg-sky-50 hover:bg-sky-100 text-sky-900 border-sky-300'
              }`}
            >
              <Beaker className="w-3.5 h-3.5 shrink-0" />
              <span>2. سكب المذيب (ماء + أسيتون)</span>
            </button>
            <button
              type="button"
              onClick={actions.onConductImmerseProbe}
              disabled={!workflow.conductProbeRinsed}
              className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors disabled:opacity-40 ${
                workflow.conductProbeImmersed
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
              }`}
            >
              <Activity className="w-3.5 h-3.5 shrink-0" />
              <span>3. غمر الخلية شاقولياً</span>
            </button>
            <button
              type="button"
              onClick={actions.onConductStartReaction}
              disabled={!workflow.conductProbeImmersed}
              className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors disabled:opacity-40 ${
                workflow.conductReactionStarted
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                  : 'bg-sky-600 hover:bg-sky-500 text-white border-sky-600'
              }`}
            >
              <FlaskConical className="w-3.5 h-3.5 shrink-0" />
              <span>4. سكب المتفاعل R-Cl (t = 0)</span>
            </button>
          </div>
        </div>
      )}

      {/* Strict Step-by-Step Protocol for Method 3: Gas Pressure */}
      {method === 'pressure' && (
        <div
          className="rounded-xl border border-slate-200 bg-white p-3 flex flex-col gap-2"
          data-testid="pressure-workbench"
        >
          <span className="text-[11px] font-bold text-slate-800">
            البروتوكول التجريبي لقياس ضغط الغاز P(t) (اسحب HCl ثم شريط Mg ثم السدادة في 3D):
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
            <button
              type="button"
              data-testid="pressure-add-acid-btn"
              onClick={actions.onPressureAddAcid ?? actions.onPressureAddReactants}
              className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors ${
                workflow.pressureAcidAdded || workflow.pressureReactantsAdded
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                  : 'bg-sky-50 hover:bg-sky-100 text-sky-900 border-sky-300'
              }`}
            >
              <Beaker className="w-3.5 h-3.5 shrink-0" />
              <span>1. سكب محلول HCl</span>
            </button>
            <button
              type="button"
              data-testid="pressure-add-mg-btn"
              onClick={actions.onPressureAddMg ?? actions.onPressureAddReactants}
              className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors ${
                workflow.pressureMgAdded || workflow.pressureReactantsAdded
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                  : 'bg-sky-50 hover:bg-sky-100 text-sky-900 border-sky-300'
              }`}
            >
              <FlaskConical className="w-3.5 h-3.5 shrink-0" />
              <span>2. إدخال شريط Mg الصلب</span>
            </button>
            <button
              type="button"
              onClick={actions.onPressureSealAndStart}
              disabled={!workflow.pressureReactantsAdded}
              className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors disabled:opacity-40 ${
                workflow.pressureSealedAndStarted
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                  : 'bg-sky-600 hover:bg-sky-500 text-white border-sky-600'
              }`}
            >
              <Gauge className="w-3.5 h-3.5 shrink-0" />
              <span>3. إحكام السدادة (t = 0)</span>
            </button>
          </div>
          {actions.onToggleStopperLoose && (
            <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-slate-100">
              <button
                type="button"
                data-testid="pressure-stopper-leak-toggle"
                onClick={actions.onToggleStopperLoose}
                className={`inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-semibold rounded border transition-colors ${
                  workflow.gasStopperLoose
                    ? 'bg-rose-50 text-rose-800 border-rose-300'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                <AlertTriangle className="w-3 h-3 text-rose-500" />
                <span>{workflow.gasStopperLoose ? 'إحكام السدادة الآن' : 'محاكاة سدادة غير محكمة (تسرب H₂)'}</span>
              </button>
              {workflow.gasStopperLoose && (
                <span className="text-[10.5px] font-semibold text-rose-700">
                  ⚠️ تسرب H₂: الضغط لا يرتفع!
                </span>
              )}
            </div>
          )}
          {params && onParamChange && (
            <AnalyticalBalanceWidget
              currentMassG={params.c1 ?? 0.1}
              onApplyMassG={(m) => onParamChange('c1', m)}
              onTransferMgToFlask={() => (actions.onPressureAddMg ?? actions.onPressureAddReactants)()}
              alreadyTransferred={Boolean(workflow.pressureMgAdded || workflow.pressureReactantsAdded)}
            />
          )}
        </div>
      )}

      {/* Strict Step-by-Step Protocol for Method 4: Gas Volume */}
      {method === 'gas_volume' && (
        <div
          className="rounded-xl border border-slate-200 bg-white p-3 flex flex-col gap-2"
          data-testid="gas-volume-workbench"
        >
          <span className="text-[11px] font-bold text-slate-800">
            البروتوكول التجريبي لقياس حجم الغاز V_gaz(t) (اسحب HCl ثم شريط Mg ثم السدادة في 3D):
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={actions.onGasZeroCylinder}
              className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors ${
                workflow.gasCylFilledZeroed
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                  : 'bg-sky-50 hover:bg-sky-100 text-sky-900 border-sky-300'
              }`}
            >
              <Beaker className="w-3.5 h-3.5 shrink-0" />
              <span>1. ملء ونكس المخبار (V₀ = 0)</span>
            </button>
            <button
              type="button"
              data-testid="gas-add-acid-btn"
              onClick={actions.onGasAddAcid}
              className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors ${
                workflow.gasAcidAdded || workflow.gasSealedAndStarted
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                  : 'bg-sky-50 hover:bg-sky-100 text-sky-900 border-sky-300'
              }`}
            >
              <Beaker className="w-3.5 h-3.5 shrink-0" />
              <span>2. سكب محلول HCl</span>
            </button>
            <button
              type="button"
              data-testid="gas-add-mg-btn"
              onClick={actions.onGasAddMg}
              className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors ${
                workflow.gasMgAdded || workflow.gasSealedAndStarted
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                  : 'bg-sky-50 hover:bg-sky-100 text-sky-900 border-sky-300'
              }`}
            >
              <FlaskConical className="w-3.5 h-3.5 shrink-0" />
              <span>3. إدخال شريط Mg الصلب</span>
            </button>
            <button
              type="button"
              onClick={actions.onGasSealAndStart}
              disabled={!workflow.gasCylFilledZeroed}
              className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors disabled:opacity-40 ${
                workflow.gasSealedAndStarted
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                  : 'bg-sky-600 hover:bg-sky-500 text-white border-sky-600'
              }`}
            >
              <Wind className="w-3.5 h-3.5 shrink-0" />
              <span>4. إحكام السدادة والبدء (t = 0)</span>
            </button>
          </div>
          {actions.onToggleStopperLoose && (
            <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-slate-100">
              <button
                type="button"
                data-testid="gas-stopper-leak-toggle"
                onClick={actions.onToggleStopperLoose}
                className={`inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-semibold rounded border transition-colors ${
                  workflow.gasStopperLoose
                    ? 'bg-rose-50 text-rose-800 border-rose-300'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                <AlertTriangle className="w-3 h-3 text-rose-500" />
                <span>{workflow.gasStopperLoose ? 'إحكام السدادة الآن' : 'محاكاة سدادة غير محكمة (تسرب H₂)'}</span>
              </button>
              {workflow.gasStopperLoose && (
                <span className="text-[10.5px] font-semibold text-rose-700">
                  ⚠️ تسرب H₂: الحجم لا يرتفع!
                </span>
              )}
            </div>
          )}
          {params && onParamChange && (
            <AnalyticalBalanceWidget
              currentMassG={params.c1 ?? 0.1}
              onApplyMassG={(m) => onParamChange('c1', m)}
              onTransferMgToFlask={() => actions.onGasAddMg?.()}
              alreadyTransferred={Boolean(workflow.gasMgAdded || workflow.gasSealedAndStarted)}
            />
          )}
        </div>
      )}
    </div>
  );
}

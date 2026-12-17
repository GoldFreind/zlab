import { useState } from 'react';
import {
  AlertTriangle,
  Beaker,
  CheckCircle2,
  ClipboardList,
  FlaskConical,
  Layers,
  Play,
  Target,
  X,
} from 'lucide-react';
import { LevelCode } from '../data/curriculum';
import {
  CurriculumProgressionUnit,
  STREAMS_META,
  StreamId,
  TP_CARDS,
  TP_DOMAIN_LABELS,
  TpCardSpec,
} from '../data/curriculumLabs';

interface TpGuideDrawerProps {
  open: boolean;
  onClose: () => void;
  levelCode: LevelCode;
  streamId: StreamId;
  availableTpCards: TpCardSpec[];
  progressionUnits: CurriculumProgressionUnit[];
  selectedTp: TpCardSpec;
  onSelectTp: (tp: TpCardSpec, applyToLab?: boolean) => void;
  onLaunchTpSimulation: (tp: TpCardSpec) => void;
}

export function TpGuideDrawer({
  open,
  onClose,
  levelCode,
  streamId,
  availableTpCards,
  progressionUnits,
  selectedTp,
  onSelectTp,
  onLaunchTpSimulation,
}: TpGuideDrawerProps) {
  const [activeTab, setActiveTab] = useState<'tp_card' | 'progression'>('tp_card');

  if (!open) return null;

  const streamMeta = STREAMS_META[streamId];
  const totalLevelTps = TP_CARDS.filter((t) => t.levelCode === levelCode).length;
  const hiddenByStreamCount = totalLevelTps - availableTpCards.length;

  return (
    <aside
      dir="rtl"
      data-testid="tp-guide-drawer"
      aria-label="دليل العمل المخبري (TP)"
      className="fixed top-12 bottom-0 right-0 z-40 w-full sm:w-[480px] bg-white border-l border-slate-200 shadow-2xl flex flex-col text-slate-900"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-start justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-bold rounded bg-sky-700 text-white">
              {levelCode}
            </span>
            <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded bg-slate-200 text-slate-800">
              {streamMeta.shortLabel}
            </span>
            <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded bg-emerald-100 text-emerald-800">
              {TP_DOMAIN_LABELS[selectedTp.domain]}
            </span>
          </div>
          <h2 className="text-sm font-extrabold text-slate-900 mt-1.5 leading-snug">
            دليل العمل المخبري (TP)
          </h2>
          <p className="text-[11px] text-slate-600 mt-0.5">
            {availableTpCards.length} بطاقة متاحة للشعبة · {progressionUnits.length} وحدة تدرج
            {hiddenByStreamCount > 0 && (
              <span className="text-amber-700 font-semibold">
                {' '}
                (حُجبت {hiddenByStreamCount} بطاقات خاصة بشعب أخرى)
              </span>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          data-testid="close-tp-drawer-btn"
          aria-label="إغلاق دليل العمل المخبري"
          className="p-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Sub-Tabs */}
      <div className="px-4 py-2 border-b border-slate-200 bg-white flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('tp_card')}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 h-8 px-3 text-xs font-bold rounded-lg border transition-colors ${
            activeTab === 'tp_card'
              ? 'bg-sky-600 text-white border-sky-600'
              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
          }`}
        >
          <ClipboardList className="w-3.5 h-3.5" />
          <span>بطاقة العمل المخبري</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('progression')}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 h-8 px-3 text-xs font-bold rounded-lg border transition-colors ${
            activeTab === 'progression'
              ? 'bg-sky-600 text-white border-sky-600'
              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>التدرج السنوي ({progressionUnits.length})</span>
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
        {activeTab === 'tp_card' ? (
          <>
            {/* TP Card Picker */}
            <div className="space-y-1.5">
              <label
                htmlFor="drawer-tp-select"
                className="block text-[11px] font-bold text-slate-600"
              >
                اختيار بطاقة العمل المخبري ({availableTpCards.length} بطاقة في {levelCode})
              </label>
              <select
                id="drawer-tp-select"
                value={selectedTp.id}
                onChange={(e) => {
                  const found = availableTpCards.find((t) => t.id === e.target.value);
                  if (found) onSelectTp(found, true);
                }}
                className="w-full h-9 px-2.5 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-sky-600"
              >
                {availableTpCards.map((tp) => (
                  <option key={tp.id} value={tp.id}>
                    {tp.unitCode} — {tp.title}
                  </option>
                ))}
              </select>
            </div>

            {/* Title Card + Launch 3D Button */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-600">
                <span>{selectedTp.unitTitle}</span>
                <span className="shrink-0 text-sky-700">{selectedTp.trimester}</span>
              </div>
              <h3 className="text-sm font-extrabold text-slate-900 leading-relaxed">
                {selectedTp.title}
              </h3>

              <div className="flex items-center justify-between gap-2 pt-1">
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold rounded ${
                    selectedTp.simulationMatch === 'exact'
                      ? 'bg-emerald-100 text-emerald-800'
                      : selectedTp.simulationMatch === 'related'
                        ? 'bg-sky-100 text-sky-800'
                        : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  <FlaskConical className="w-3 h-3" />
                  {selectedTp.simulationMatch === 'exact'
                    ? 'محاكاة ثلاثية الأبعاد مطابقة'
                    : selectedTp.simulationMatch === 'related'
                      ? 'بيئة مخبرية ثلاثية الأبعاد مرافقة'
                      : 'بروتوكول مخبري تطبيقي'}
                </span>

                <button
                  type="button"
                  data-testid="launch-tp-sim-btn"
                  onClick={() => onLaunchTpSimulation(selectedTp)}
                  className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-bold rounded-lg bg-sky-600 hover:bg-sky-700 text-white shadow-sm transition-colors"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>تشغيل التجربة في المخبر</span>
                </button>
              </div>
            </div>

            {/* Section 1: مؤشرات الكفاءة */}
            <section className="rounded-xl border border-sky-200 bg-white p-3.5 space-y-2">
              <header className="flex items-center gap-2 text-xs font-extrabold text-sky-800">
                <Target className="w-4 h-4 text-sky-600 shrink-0" />
                <span>مؤشرات الكفاءة</span>
              </header>
              <ul className="space-y-1.5 text-xs text-slate-700 leading-relaxed">
                {selectedTp.competencies.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>

            {/* Section 2: الأجهزة والمواد */}
            <section className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2">
              <header className="flex items-center gap-2 text-xs font-extrabold text-slate-800">
                <Beaker className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>الأجهزة والمواد</span>
              </header>
              <ul className="space-y-1.5 text-xs text-slate-700 leading-relaxed list-disc pr-4">
                {selectedTp.apparatusAndMaterials.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </section>

            {/* Section 3: خطوات البروتوكول */}
            <section className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2">
              <header className="flex items-center gap-2 text-xs font-extrabold text-slate-800">
                <ClipboardList className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>خطوات البروتوكول التجريبي</span>
              </header>
              <ol className="space-y-2 text-xs text-slate-700 leading-relaxed">
                {selectedTp.protocolSteps.map((step, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="inline-flex items-center justify-center w-5 h-5 rounded bg-indigo-50 text-indigo-700 font-bold text-[11px] shrink-0 mt-0.5 border border-indigo-200">
                      {idx + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </section>

            {/* Section 4: تنبيهات الأستاذ والقيود المنهجية */}
            <section className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 space-y-2">
              <header className="flex items-center gap-2 text-xs font-extrabold text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>تنبيهات الأستاذ والقيود المنهجية</span>
              </header>
              <ul className="space-y-1.5 text-xs text-amber-950 leading-relaxed">
                {selectedTp.teacherAlerts.map((alert, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="text-amber-700 font-bold mt-0.5">•</span>
                    <span>{alert}</span>
                  </li>
                ))}
              </ul>
            </section>
          </>
        ) : (
          /* Progression Units Tab */
          <div className="space-y-2.5">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700">
              <span className="font-bold text-slate-900">{streamMeta.label}:</span>{' '}
              {streamMeta.description}
            </div>

            {progressionUnits.map((prog) => {
              const linkedTp = availableTpCards.find((t) =>
                prog.relatedTpIds.includes(t.id),
              );
              const isSelected = linkedTp?.id === selectedTp.id;
              return (
                <div
                  key={prog.id}
                  className={`rounded-xl border p-3 transition-colors ${
                    isSelected
                      ? 'border-sky-500 bg-sky-50/70'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[10.5px] font-bold text-slate-500">
                    <span>
                      {prog.code} · {prog.domain}
                    </span>
                    <span className="text-slate-600">
                      {prog.trimester} ({prog.hours})
                    </span>
                  </div>
                  <div className="text-xs font-extrabold text-slate-900 mt-1">
                    {prog.order}. {prog.title}
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                    {prog.summary}
                  </p>
                  {linkedTp && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectTp(linkedTp, true);
                        setActiveTab('tp_card');
                      }}
                      className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-sky-700 hover:text-sky-900"
                    >
                      <FlaskConical className="w-3 h-3" />
                      <span>فتح {linkedTp.shortTitle} (TP #{linkedTp.tpNumber})</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}

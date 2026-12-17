import {
  Zap,
  FlaskConical,
  Radiation,
  ToggleLeft,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import {
  Unit3CircuitType,
  Unit3ExtendedSnapshot,
  Unit3SwitchPos,
} from '../physics/unit3Electric';
import {
  INDICATORS_MAP,
  Unit4ExtendedSnapshot,
  Unit4IndicatorKey,
  Unit4TitrationMode,
} from '../physics/unit4AcidsBases';
import {
  UNIT5_ISOTOPES,
  Unit5DecayMode,
  Unit5ExtendedSnapshot,
} from '../physics/unit5Nuclear';

const ACCENT_CLS: Record<'sky' | 'amber' | 'emerald' | 'rose', string> = {
  sky: 'text-sky-800 border-sky-200',
  amber: 'text-amber-800 border-amber-200',
  emerald: 'text-emerald-800 border-emerald-200',
  rose: 'text-rose-800 border-rose-200',
};

// =============================================================================
// 3AS UNIT 3: RC & RL Electric Dipoles Control Panel (3-Position Switch K)
// =============================================================================
interface Unit3ControlPanelProps {
  circuitType: Unit3CircuitType;
  onCircuitTypeChange: (c: Unit3CircuitType) => void;
  switchPos: Unit3SwitchPos;
  onSwitchPosChange: (pos: Unit3SwitchPos) => void;
  snapshot: Unit3ExtendedSnapshot;
}

export function Unit3ControlPanel({
  circuitType,
  onCircuitTypeChange,
  switchPos,
  onSwitchPosChange,
  snapshot,
}: Unit3ControlPanelProps) {
  return (
    <div
      className="p-4 border-b border-slate-200 bg-slate-50/70 flex flex-col gap-3"
      data-testid="unit3-control-panel"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
          <Zap className="w-3.5 h-3.5 text-amber-600" />
          <span>ثنائي القطب الكهربائي والبادلة K</span>
        </h2>
        <span dir="ltr" className="text-[11px] font-mono font-semibold text-sky-700">
          τ = {snapshot.tauMs.toFixed(2)} ms
        </span>
      </div>

      {/* Circuit Type Switcher: RC vs RL */}
      <div
        role="group"
        aria-label="اختيار نوع الدارة الكهربائية"
        className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200"
      >
        <button
          type="button"
          onClick={() => onCircuitTypeChange('rc')}
          aria-pressed={circuitType === 'rc'}
          className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
            circuitType === 'rc'
              ? 'bg-sky-600 text-white shadow-sm'
              : 'text-slate-700 hover:bg-white'
          }`}
        >
          ثنائي القطب RC (مكثفة)
        </button>
        <button
          type="button"
          onClick={() => onCircuitTypeChange('rl')}
          aria-pressed={circuitType === 'rl'}
          className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
            circuitType === 'rl'
              ? 'bg-sky-600 text-white shadow-sm'
              : 'text-slate-700 hover:bg-white'
          }`}
        >
          ثنائي القطب RL (وشيعة)
        </button>
      </div>

      {/* 3-Position Switch K */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] font-semibold text-slate-700 flex items-center gap-1.5">
          <ToggleLeft className="w-3.5 h-3.5 text-sky-600" />
          <span>البادلة الثلاثية K:</span>
        </span>
        <div
          role="group"
          aria-label="وضعية البادلة الثلاثية K"
          className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200"
        >
          {(
            [
              {
                pos: 1 as const,
                label: circuitType === 'rc' ? '1: شحن' : '1: إقامة التيار',
              },
              { pos: 0 as const, label: '0: مفتوحة' },
              {
                pos: 2 as const,
                label: circuitType === 'rc' ? '2: تفريغ' : '2: انقطاع التيار',
              },
            ] as const
          ).map((item) => {
            const active = switchPos === item.pos;
            return (
              <button
                key={item.pos}
                type="button"
                onClick={() => onSwitchPosChange(item.pos)}
                aria-pressed={active}
                className={`px-2 py-1.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                  active
                    ? item.pos === 1
                      ? 'bg-emerald-600 text-white'
                      : item.pos === 2
                        ? 'bg-amber-500 text-white'
                        : 'bg-slate-600 text-white'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Summary Badges */}
      <div className="grid grid-cols-2 gap-1.5">
        {snapshot.summaryBadges.map((b, i) => (
          <div
            key={i}
            className={`rounded-lg border px-2.5 py-1.5 bg-white flex flex-col gap-0.5 ${ACCENT_CLS[b.accent]}`}
          >
            <span className="text-[10px] text-slate-500 truncate">
              {b.label}
            </span>
            <span
              dir="auto"
              className="text-[11px] font-mono tabular-nums font-bold truncate"
            >
              {b.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// =============================================================================
// 3AS UNIT 4: Acid-Base pH Titration & Colored Indicators Control Panel
// =============================================================================
interface Unit4ControlPanelProps {
  mode: Unit4TitrationMode;
  onModeChange: (m: Unit4TitrationMode) => void;
  indicatorKey: Unit4IndicatorKey;
  onIndicatorChange: (k: Unit4IndicatorKey) => void;
  snapshot: Unit4ExtendedSnapshot;
}

export function Unit4ControlPanel({
  mode,
  onModeChange,
  indicatorKey,
  onIndicatorChange,
  snapshot,
}: Unit4ControlPanelProps) {
  const indicatorList: Unit4IndicatorKey[] = [
    'phenolphthalein',
    'bbt',
    'methyl_orange',
  ];

  return (
    <div
      className="p-4 border-b border-slate-200 bg-slate-50/70 flex flex-col gap-3"
      data-testid="unit4-control-panel"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
          <FlaskConical className="w-3.5 h-3.5 text-sky-600" />
          <span>المعايرة الـ pH-مترية والكواشف الملونة</span>
        </h2>
        <span dir="ltr" className="text-[11px] font-mono font-semibold text-emerald-700">
          V_E = {snapshot.vEquivMl.toFixed(1)} mL
        </span>
      </div>

      {/* Titration Direction Switcher */}
      <div
        role="group"
        aria-label="نوع المعايرة الحمضية الأساسية"
        className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200"
      >
        <button
          type="button"
          onClick={() => onModeChange('acid_by_base')}
          aria-pressed={mode === 'acid_by_base'}
          className={`px-2 py-1.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
            mode === 'acid_by_base'
              ? 'bg-sky-600 text-white shadow-sm'
              : 'text-slate-700 hover:bg-white'
          }`}
        >
          حمض ضعيف + أساس قوي
        </button>
        <button
          type="button"
          onClick={() => onModeChange('base_by_acid')}
          aria-pressed={mode === 'base_by_acid'}
          className={`px-2 py-1.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
            mode === 'base_by_acid'
              ? 'bg-sky-600 text-white shadow-sm'
              : 'text-slate-700 hover:bg-white'
          }`}
        >
          أساس ضعيف + حمض قوي
        </button>
      </div>

      {/* Colored Indicator Selector */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] font-semibold text-slate-700">
          الكاشف الملون المضاف في البيشر:
        </span>
        <div
          role="group"
          aria-label="اختيار الكاشف الملون"
          className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200"
        >
          {indicatorList.map((k) => {
            const spec = INDICATORS_MAP[k];
            const active = indicatorKey === k;
            const shortLabel =
              k === 'phenolphthalein'
                ? 'الفينولفتالين'
                : k === 'bbt'
                  ? 'أزرق BBT'
                  : 'الهليانتين';
            return (
              <button
                key={k}
                type="button"
                onClick={() => onIndicatorChange(k)}
                aria-pressed={active}
                title={spec.arabicName}
                className={`px-2 py-1.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-amber-500 text-white shadow-sm'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                {shortLabel}
              </button>
            );
          })}
        </div>

        {/* Live Color Swatch + Equivalence Suitability */}
        <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-4 h-4 rounded-full border border-slate-300 shrink-0"
              style={{ backgroundColor: snapshot.indicatorColor.cssHex }}
              aria-hidden="true"
            />
            <span className="text-[11px] font-medium text-slate-800 truncate">
              {snapshot.indicatorColor.arabicName}
            </span>
          </div>
          <span
            className={`inline-flex items-center gap-1 text-[10.5px] font-semibold shrink-0 ${
              snapshot.indicatorColor.suitableForEquivalence
                ? 'text-emerald-700'
                : 'text-amber-700'
            }`}
          >
            {snapshot.indicatorColor.suitableForEquivalence ? (
              <>
                <CheckCircle2 className="w-3 h-3" />
                <span>مناسب</span>
              </>
            ) : (
              <>
                <AlertTriangle className="w-3 h-3" />
                <span>خارج المجال</span>
              </>
            )}
          </span>
        </div>
      </div>

      {/* Live Summary Badges */}
      <div className="grid grid-cols-2 gap-1.5">
        {snapshot.summaryBadges.map((b, i) => (
          <div
            key={i}
            className={`rounded-lg border px-2.5 py-1.5 bg-white flex flex-col gap-0.5 ${ACCENT_CLS[b.accent]}`}
          >
            <span className="text-[10px] text-slate-500 truncate">
              {b.label}
            </span>
            <span
              dir="auto"
              className="text-[11px] font-mono tabular-nums font-bold truncate"
            >
              {b.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// =============================================================================
// 3AS UNIT 5: Nuclear Decay (Alpha / Beta- / Beta+) & Geiger Counter Panel
// =============================================================================
interface Unit5ControlPanelProps {
  decayMode: Unit5DecayMode;
  onDecayModeChange: (m: Unit5DecayMode) => void;
  snapshot: Unit5ExtendedSnapshot;
}

export function Unit5ControlPanel({
  decayMode,
  onDecayModeChange,
  snapshot,
}: Unit5ControlPanelProps) {
  const modes: { id: Unit5DecayMode; label: string }[] = [
    { id: 'alpha', label: 'ألفا α (⁴₂He)' },
    { id: 'beta_minus', label: 'بيتا سالب β⁻' },
    { id: 'beta_plus', label: 'بيتا موجب β⁺' },
  ];

  return (
    <div
      className="p-4 border-b border-slate-200 bg-slate-50/70 flex flex-col gap-3"
      data-testid="unit5-control-panel"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
          <Radiation className="w-3.5 h-3.5 text-amber-600" />
          <span>نمط التفكك الإشعاعي وعدّاد غايغر</span>
        </h2>
        <span dir="ltr" className="text-[11px] font-mono font-semibold text-rose-700">
          {snapshot.geigerCps} CPS
        </span>
      </div>

      {/* Decay Mode Switcher */}
      <div
        role="group"
        aria-label="اختيار نمط التفكك الإشعاعي"
        className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200"
      >
        {modes.map((m) => {
          const active = decayMode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => onDecayModeChange(m.id)}
              aria-pressed={active}
              className={`px-2 py-1.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                active
                  ? 'bg-amber-500 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-white'
              }`}
            >
              {m.label}
            </button>
          );
        })}
      </div>

      {/* Soddy Conservation Equation Banner */}
      <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 flex flex-col gap-1">
        <div
          dir="ltr"
          className="font-mono text-xs font-bold text-center text-slate-900"
          style={{ color: UNIT5_ISOTOPES[decayMode].particleColorCss }}
        >
          {snapshot.isotope.equation}
        </div>
        <p className="text-[11px] text-slate-600 leading-relaxed text-center">
          {snapshot.isotope.mechanismNote}
        </p>
      </div>

      {/* Live Summary Badges */}
      <div className="grid grid-cols-2 gap-1.5">
        {snapshot.summaryBadges.map((b, i) => (
          <div
            key={i}
            className={`rounded-lg border px-2.5 py-1.5 bg-white flex flex-col gap-0.5 ${ACCENT_CLS[b.accent]}`}
          >
            <span className="text-[10px] text-slate-500 truncate">
              {b.label}
            </span>
            <span
              dir="auto"
              className="text-[11px] font-mono tabular-nums font-bold truncate"
            >
              {b.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

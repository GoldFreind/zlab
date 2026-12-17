import { ArrowDownToLine, Crosshair, TrendingDown } from 'lucide-react';
import {
  Unit2ExtendedSnapshot,
  Unit2SubSim,
} from '../physics/unit2Mechanics';

interface Unit2ControlPanelProps {
  subSim: Unit2SubSim;
  onSubSimChange: (sub: Unit2SubSim) => void;
  snapshot: Unit2ExtendedSnapshot;
}

const SUBSIM_TABS: {
  id: Unit2SubSim;
  title: string;
  subtitle: string;
  icon: typeof ArrowDownToLine;
}[] = [
  {
    id: 'vertical_fall',
    title: 'السقوط الشاقولي',
    subtitle: 'في الهواء (P⃗, Π⃗, f⃗)',
    icon: ArrowDownToLine,
  },
  {
    id: 'projectile',
    title: 'حركة القذيفة',
    subtitle: 'مسار قطعي (vₓ, vᵧ)',
    icon: Crosshair,
  },
  {
    id: 'inclined_plane',
    title: 'المستوي المائل والأفقي',
    subtitle: 'سكة وعربة (P, Rₙ, f)',
    icon: TrendingDown,
  },
];

const VECTOR_LEGENDS: Record<
  Unit2SubSim,
  { symbol: string; label: string; colorClass: string }[]
> = {
  vertical_fall: [
    { symbol: 'P⃗', label: 'الثقل (نحو الأسفل)', colorClass: 'bg-rose-500' },
    { symbol: 'Π⃗', label: 'دافعة أرخميدس في الهواء', colorClass: 'bg-sky-500' },
    { symbol: 'f⃗', label: 'قوة احتكاك الهواء', colorClass: 'bg-emerald-500' },
  ],
  projectile: [
    { symbol: 'v⃗', label: 'شعاع السرعة المحصل', colorClass: 'bg-sky-500' },
    { symbol: 'v⃗ₓ', label: 'المركبة الأفقية (ثابتة)', colorClass: 'bg-amber-500' },
    { symbol: 'v⃗ᵧ', label: 'المركبة الشاقولية', colorClass: 'bg-emerald-500' },
  ],
  inclined_plane: [
    { symbol: 'P⃗', label: 'الثقل الشاقولي', colorClass: 'bg-rose-500' },
    { symbol: 'R⃗ₙ', label: 'رد فعل السطح العمودي', colorClass: 'bg-sky-500' },
    { symbol: 'f⃗', label: 'قوة الاحتكاك المعيقة', colorClass: 'bg-emerald-500' },
  ],
};

export function Unit2ControlPanel({
  subSim,
  onSubSimChange,
  snapshot,
}: Unit2ControlPanelProps) {
  const legend = VECTOR_LEGENDS[subSim];

  return (
    <div
      className="p-4 border-b border-slate-200 bg-slate-50/70 flex flex-col gap-3"
      data-testid="unit2-control-panel"
    >
      {/* 3-Sub-Simulator Switcher */}
      <div>
        <span className="block text-[11px] font-semibold text-slate-600 mb-2">
          محاكيات الوحدة الثانية (تطور جملة ميكانيكية 3D):
        </span>
        <div
          role="tablist"
          aria-label="اختيار محاكي الوحدة الثانية"
          className="grid grid-cols-3 gap-1.5"
        >
          {SUBSIM_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = subSim === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSubSimChange(tab.id)}
                className={`flex flex-col items-center text-center px-2 py-2 rounded-xl border transition-colors ${
                  active
                    ? 'bg-sky-50 border-sky-400 text-sky-900 shadow-sm'
                    : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <Icon
                  className={`w-4 h-4 mb-1 ${
                    active ? 'text-sky-600' : 'text-slate-500'
                  }`}
                />
                <span className="text-[11px] font-bold leading-tight">
                  {tab.title}
                </span>
                <span className="text-[9.5px] text-slate-500 mt-0.5 leading-tight">
                  {tab.subtitle}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Compact 3D Vector Color Legend */}
      <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[10.5px] font-semibold text-slate-500">
          دليل الأشعة 3D:
        </span>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {legend.map((item) => (
            <div key={item.symbol} className="inline-flex items-center gap-1.5 text-[11px]">
              <span
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${item.colorClass}`}
                aria-hidden="true"
              />
              <span dir="ltr" className="font-mono font-bold text-slate-900">
                {item.symbol}
              </span>
              <span className="text-slate-600">{item.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Live Kinematic Summary Grid */}
      <div className="grid grid-cols-2 gap-1.5">
        {snapshot.summaryBadges.map((b, idx) => (
          <div
            key={idx}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 flex items-center justify-between gap-2"
          >
            <span className="text-[10.5px] text-slate-500 truncate">
              {b.label}
            </span>
            <span
              dir="auto"
              className={`text-[11px] font-mono tabular-nums font-semibold shrink-0 ${
                b.accent === 'sky'
                  ? 'text-sky-700'
                  : b.accent === 'amber'
                    ? 'text-amber-700'
                    : b.accent === 'emerald'
                      ? 'text-emerald-700'
                      : 'text-rose-700'
              }`}
            >
              {b.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

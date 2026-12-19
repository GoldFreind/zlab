import React, { useState } from 'react';
import { Scale, Check, RotateCcw } from 'lucide-react';
import { labAudio } from '../utils/labAudio';

interface AnalyticalBalanceWidgetProps {
  currentMassG: number;
  onApplyMassG: (massG: number) => void;
  onTransferMgToFlask: () => void;
  alreadyTransferred: boolean;
}

const WATCH_GLASS_MASS_G = 12.45;

/**
 * Interactive 0.001 g electronic laboratory analytical balance for weighing solid Mg(s) ribbon:
 * Place watch glass -> TARE (0.000 g) -> add/remove Mg increments -> transfer weighed mass to flask.
 */
export function AnalyticalBalanceWidget({
  currentMassG,
  onApplyMassG,
  onTransferMgToFlask,
  alreadyTransferred,
}: AnalyticalBalanceWidgetProps) {
  const [expanded, setExpanded] = useState(false);
  const [watchGlassOn, setWatchGlassOn] = useState(true);
  const [tared, setTared] = useState(false);

  const clampedMg = Math.max(0.05, Math.min(0.25, +currentMassG.toFixed(3)));
  const rawTotalG = (watchGlassOn ? WATCH_GLASS_MASS_G : 0) + (tared || !watchGlassOn ? clampedMg : 0);
  const displayedG = tared
    ? watchGlassOn
      ? clampedMg
      : -WATCH_GLASS_MASS_G
    : rawTotalG;

  const adjustMg = (delta: number) => {
    if (!watchGlassOn || !tared) {
      setWatchGlassOn(true);
      setTared(true);
    }
    const next = Math.max(0.05, Math.min(0.25, +(clampedMg + delta).toFixed(3)));
    onApplyMassG(next);
    labAudio.playBalanceBeep(delta >= 0);
  };

  return (
    <div
      className="rounded-lg border border-slate-200 bg-slate-50/90 p-2 flex flex-col gap-1.5"
      data-testid="analytical-balance-widget"
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-800 hover:text-sky-700"
      >
        <span className="inline-flex items-center gap-1.5">
          <Scale className="w-3.5 h-3.5 text-emerald-600" />
          <span>الميزان الإلكتروني الحساس (0.001 g)</span>
        </span>
        <span dir="ltr" className="font-mono text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
          {clampedMg.toFixed(3)} g · {expanded ? '▴' : '▾'}
        </span>
      </button>

      {expanded && (
        <div className="flex flex-col gap-2 pt-1.5 border-t border-slate-200">
          {/* Backlit 0.001 g Digital LCD Display */}
          <div
            dir="ltr"
            className="rounded-md bg-[#0a231c] border border-emerald-700/60 px-3 py-2 flex items-center justify-between shadow-inner"
          >
            <div className="flex flex-col text-[9px] font-mono text-emerald-300/80">
              <span>PREC: 0.001 g</span>
              <span>{tared ? 'NET · TARE ON' : 'GROSS'}</span>
            </div>
            <span
              data-testid="balance-lcd-readout"
              className="font-mono tabular-nums text-lg font-bold text-emerald-300 tracking-wider"
            >
              {displayedG.toFixed(3)} g
            </span>
          </div>

          {/* Watch Glass & TARE Step */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                setWatchGlassOn(true);
                labAudio.playBalanceBeep(false);
              }}
              className={`px-2 py-1 text-[10.5px] font-semibold rounded border transition-colors ${
                watchGlassOn
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                  : 'bg-white text-slate-700 border-slate-300'
              }`}
            >
              {watchGlassOn ? '✓ زجاجة الساعة موضوعة' : '1. وضع زجاجة الساعة'}
            </button>
            <button
              type="button"
              data-testid="balance-tare-btn"
              disabled={!watchGlassOn}
              onClick={() => {
                setTared(true);
                labAudio.playBalanceBeep(true);
              }}
              className={`inline-flex items-center justify-center gap-1 px-2 py-1 text-[10.5px] font-bold rounded border transition-colors disabled:opacity-40 ${
                tared
                  ? 'bg-amber-50 text-amber-900 border-amber-300'
                  : 'bg-sky-600 hover:bg-sky-500 text-white border-sky-600'
              }`}
            >
              <RotateCcw className="w-3 h-3" />
              <span>{tared ? '✓ TARE (0.000 g)' : '2. تصفير (TARE)'}</span>
            </button>
          </div>

          {/* Precision Solid Mass Adjustments */}
          <div className="grid grid-cols-5 gap-1" dir="ltr">
            {[
              { label: '-5mg', d: -0.005 },
              { label: '+1mg', d: 0.001 },
              { label: '+5mg', d: 0.005 },
              { label: '+10mg', d: 0.01 },
              { label: '+50mg', d: 0.05 },
            ].map((b) => (
              <button
                key={b.label}
                type="button"
                onClick={() => adjustMg(b.d)}
                className="px-1 py-1 text-[10px] font-mono font-bold rounded bg-white hover:bg-sky-50 text-slate-800 border border-slate-300"
              >
                {b.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            data-testid="balance-transfer-mg-btn"
            disabled={!tared || alreadyTransferred}
            onClick={() => {
              labAudio.playStopwatchBeep();
              onTransferMgToFlask();
            }}
            className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-bold rounded-md bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-45 transition-colors"
          >
            <Check className="w-3.5 h-3.5" />
            <span>
              {alreadyTransferred
                ? `✓ تم نقل ${clampedMg.toFixed(3)} g من Mg إلى الدورق`
                : `3. نقل ${clampedMg.toFixed(3)} g من Mg إلى الدورق`}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}

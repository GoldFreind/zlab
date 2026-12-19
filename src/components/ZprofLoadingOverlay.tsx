import React from 'react';

export interface ZprofLoadingOverlayProps {
  visible: boolean;
  title?: string;
  subtitle?: string;
  status?: string;
  itemsLoaded?: number;
  itemsTotal?: number;
}

/**
 * Branded Zprof / Zad El-Ostadh orbiting-atom loading overlay displayed while
 * 3D Blender (.glb) rooms, benches, and glassware finish streaming & decoding.
 */
export function ZprofLoadingOverlay({
  visible,
  title = 'المختبر الافتراضي — زاد الأستاذ',
  subtitle = 'منصة المحاكاة ثلاثية الأبعاد للعلوم الفيزيائية',
  status = 'جاري تحميل الأجهزة والزجاجيات ثلاثية الأبعاد...',
  itemsLoaded = 0,
  itemsTotal = 0,
}: ZprofLoadingOverlayProps) {
  if (!visible) return null;

  const hasProgress = itemsTotal > 0;
  const pct = hasProgress
    ? Math.max(8, Math.min(100, Math.round((itemsLoaded / itemsTotal) * 100)))
    : 0;

  return (
    <div
      dir="rtl"
      data-testid="zprof-loading-overlay"
      className="zprof-loader-backdrop pointer-events-auto absolute inset-0 z-30 flex items-center justify-center p-6 text-center overflow-hidden"
    >
      <div className="zprof-grid-bg pointer-events-none absolute inset-0 opacity-15" />

      <div className="zprof-card relative z-10 flex w-full max-w-[440px] flex-col items-center gap-3 px-6 py-8">
        <div className="zprof-atom-stage">
          <div className="zprof-shockwave" />
          <div className="zprof-shockwave zprof-shockwave-2" />
          <div className="zprof-orbit zprof-orbit-1" />
          <div className="zprof-orbit zprof-orbit-2" />
          <div className="zprof-orbit zprof-orbit-3" />
          <div className="zprof-logo-wrap">
            <img
              src="/icons/zprof-icon.png"
              alt="شعار منصة زاد الأستاذ"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = '/icon-192.png';
              }}
            />
          </div>
        </div>

        <h2 className="zprof-launch-title m-0 text-xl sm:text-2xl font-extrabold">
          {title}
        </h2>

        <div className="zprof-welcome-msg rounded-full px-4 py-1 text-xs sm:text-sm font-bold">
          {subtitle}
        </div>

        {hasProgress ? (
          <div className="w-[240px] flex flex-col items-center gap-1.5">
            <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-sky-400 via-indigo-400 to-emerald-400 transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
            <span dir="ltr" className="font-mono text-[11px] font-bold text-sky-300">
              {itemsLoaded} / {itemsTotal} · {pct}%
            </span>
          </div>
        ) : (
          <div className="zprof-bar">
            <span />
          </div>
        )}

        <p className="m-0 text-xs sm:text-sm font-semibold text-slate-300 leading-relaxed">
          {status}
        </p>
      </div>
    </div>
  );
}

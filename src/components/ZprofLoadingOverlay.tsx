import React, { useEffect, useState } from 'react';
import {
  GlbLoadStatus,
  getGlbLoadStatus,
  subscribeGlbLoading,
} from '../lab3d/glbLoader';

export interface ZprofLoadingOverlayProps {
  visible: boolean;
  title?: string;
  subtitle?: string;
  status?: string;
  progressPct?: number;
  itemsLoaded?: number;
  itemsTotal?: number;
  loadedBytes?: number;
  totalBytes?: number;
}

/**
 * Box-free AAA 3D game-style Zprof loading screen with orbiting atom crest,
 * real download percentage readout (0%..100%), and sleek glowing progress bar.
 */
export function ZprofLoadingOverlay({
  visible,
  title = 'المختبر الافتراضي — زاد الأستاذ',
  subtitle = 'منصة المحاكاة ثلاثية الأبعاد للعلوم الفيزيائية',
  status = 'جاري تحميل الأجهزة والزجاجيات ثلاثية الأبعاد...',
  progressPct,
  itemsLoaded,
  itemsTotal,
  loadedBytes,
  totalBytes,
}: ZprofLoadingOverlayProps) {
  const [liveStatus, setLiveStatus] = useState<GlbLoadStatus>(() => getGlbLoadStatus());

  useEffect(() => {
    if (!visible) return;
    return subscribeGlbLoading((st) => setLiveStatus(st));
  }, [visible]);

  if (!visible) return null;

  const effTotal = itemsTotal ?? liveStatus.itemsTotal;
  const effLoaded = itemsLoaded ?? liveStatus.itemsLoaded;
  const effBytes = loadedBytes ?? liveStatus.loadedBytes;
  const effTotalBytes = totalBytes ?? liveStatus.totalBytes;

  const rawPct =
    typeof progressPct === 'number'
      ? progressPct
      : liveStatus.progressPct > 0
        ? liveStatus.progressPct
        : effTotal > 0
          ? Math.round((effLoaded / effTotal) * 100)
          : 15;
  const pct = Math.max(4, Math.min(100, rawPct));

  const formatMb = (bytes: number) => `${(bytes / 1_048_576).toFixed(2)} MB`;

  return (
    <div
      dir="rtl"
      data-testid="zprof-loading-overlay"
      className="zprof-loader-backdrop pointer-events-auto absolute inset-0 z-30 flex flex-col items-center justify-center p-6 text-center overflow-hidden"
    >
      <div className="zprof-grid-bg pointer-events-none absolute inset-0 opacity-15" />
      <div className="zprof-ambient-glow pointer-events-none absolute w-[420px] h-[420px] rounded-full blur-2xl" />

      <div className="relative z-10 flex w-full max-w-[540px] flex-col items-center gap-3.5">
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

        <h2 className="zprof-launch-title m-0 text-2xl sm:text-3xl font-extrabold">
          {title}
        </h2>

        <p className="m-0 text-xs sm:text-sm font-semibold text-slate-300">
          {subtitle}
        </p>

        {/* Sleek Game-Style Percentage + Progress Bar (No Box) */}
        <div className="w-[min(420px,84vw)] mt-2 flex flex-col items-center gap-2.5">
          <div className="flex items-baseline justify-between w-full px-1">
            <span className="text-xs sm:text-sm font-semibold text-slate-300 truncate">
              {status}
            </span>
            <span
              dir="ltr"
              data-testid="zprof-loading-pct"
              className="font-mono text-2xl sm:text-3xl font-extrabold text-sky-300 drop-shadow-[0_0_14px_rgba(56,189,248,0.65)] tabular-nums shrink-0"
            >
              {pct}%
            </span>
          </div>

          <div className="zprof-progress-track w-full">
            <div
              className="zprof-progress-fill"
              style={{ width: `${pct}%` }}
            />
          </div>

          {(effTotal > 0 || effBytes > 0) && (
            <div
              dir="ltr"
              className="flex items-center justify-center gap-3 font-mono text-[11px] font-semibold text-slate-400"
            >
              {effTotal > 0 && (
                <span>
                  Assets {effLoaded}/{effTotal}
                </span>
              )}
              {effTotalBytes > 0 ? (
                <span>
                  {formatMb(effBytes)} / {formatMb(effTotalBytes)}
                </span>
              ) : effBytes > 0 ? (
                <span>{formatMb(effBytes)}</span>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

import { UnitSpec } from '../data/curriculum';
import { SimulationSnapshot } from '../physics/simulationEngine';
import { RecordedTitrationPoint } from '../physics/unit1Kinetics';

export interface LabReportPayload {
  unit: UnitSpec;
  params: Record<string, number>;
  snapshot: SimulationSnapshot;
  recordedTitrationPoints?: RecordedTitrationPoint[];
  tangentSummary?: {
    x0: number;
    slope: number;
    asymptoteInterceptX: number | null;
    studentSlope?: number;
    studentTauOrHalf?: number;
  };
  challengeScore?: {
    passed: boolean;
    errorPct: number;
  } | null;
}

function escapeCsvCell(v: string | number): string {
  const s = String(v);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Exports a UTF-8 BOM Arabic-compatible CSV file containing the experiment parameters,
 * readouts, recorded titration table or sampled curve points, and student tangent summary.
 */
export function exportLabReportCsv(payload: LabReportPayload): void {
  if (typeof window === 'undefined') return;
  const rows: string[][] = [];
  rows.push(['تقرير دفتر المخبر الافتراضي - المختبر التفاعلي', payload.unit.title]);
  rows.push(['المستوى / الوحدة', `${payload.unit.levelCode} - ${payload.unit.shortTitle}`]);
  rows.push(['تاريخ التصدير', new Date().toLocaleString('ar-DZ')]);
  rows.push([]);

  rows.push(['المعطيات التجريبية', 'القيمة', 'الوحدة']);
  for (const p of payload.unit.parameters) {
    rows.push([p.label, (payload.params[p.key] ?? p.defaultValue).toString(), p.unit]);
  }
  rows.push([]);

  rows.push(['القياسات اللحظية', 'القيمة', 'الوحدة']);
  for (const r of payload.snapshot.readouts) {
    rows.push([r.label, r.value.toFixed(r.decimals), r.unit]);
  }

  if (payload.tangentSummary) {
    rows.push([]);
    rows.push(['استغلال المنحنى والمماس', 'القيمة']);
    rows.push(['نقطة التماس x0', payload.tangentSummary.x0.toFixed(3)]);
    rows.push(['ميل المماس النظري', payload.tangentSummary.slope.toFixed(4)]);
    if (payload.tangentSummary.asymptoteInterceptX !== null) {
      rows.push(['تقاطع المماس مع المقارب', payload.tangentSummary.asymptoteInterceptX.toFixed(3)]);
    }
    if (payload.tangentSummary.studentSlope !== undefined) {
      rows.push(['ميل مسطرة التلميذ', payload.tangentSummary.studentSlope.toFixed(4)]);
    }
    if (payload.tangentSummary.studentTauOrHalf !== undefined) {
      rows.push(['قراءة التلميذ (t1/2 أو τ)', payload.tangentSummary.studentTauOrHalf.toFixed(3)]);
    }
  }

  if (payload.recordedTitrationPoints && payload.recordedTitrationPoints.length > 0) {
    rows.push([]);
    rows.push(['العينة', 't (min)', 'VE المسجل (mL)', 'VE النظري (mL)', 'n(I2)_عينة (mmol)', 'x (mmol)']);
    for (const pt of payload.recordedTitrationPoints) {
      rows.push([
        String(pt.sampleIndex + 1),
        pt.timeMin.toFixed(2),
        pt.veRecordedMl.toFixed(2),
        pt.veTrueMl.toFixed(2),
        pt.nI2SampleMmol.toFixed(3),
        pt.xMmol.toFixed(3),
      ]);
    }
  } else {
    rows.push([]);
    rows.push([payload.unit.xAxisLabel, payload.unit.yAxisLabel]);
    const step = Math.max(1, Math.floor(payload.snapshot.series.length / 25));
    for (let i = 0; i < payload.snapshot.series.length; i += step) {
      const pt = payload.snapshot.series[i];
      rows.push([pt.x.toFixed(3), pt.y.toFixed(4)]);
    }
  }

  const csvContent =
    '\uFEFF' + rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `lab-notebook-${payload.unit.id}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Opens a clean print-ready Arabic RTL laboratory report worksheet (printable to PDF via browser).
 */
export function printLabReportPdf(payload: LabReportPayload): void {
  if (typeof window === 'undefined') return;
  const win = window.open('', '_blank', 'width=940,height=780');
  if (!win) return;

  const { snapshot, unit } = payload;
  const W = 540;
  const H = 220;
  const pL = 44;
  const pR = 16;
  const pT = 16;
  const pB = 28;
  const cw = W - pL - pR;
  const ch = H - pT - pB;
  const xSpan = Math.max(1e-6, snapshot.xMax - snapshot.xMin);
  const ySpan = Math.max(1e-6, snapshot.yMax - snapshot.yMin);
  const sx = (x: number) => pL + ((x - snapshot.xMin) / xSpan) * cw;
  const sy = (y: number) => pT + ch - ((y - snapshot.yMin) / ySpan) * ch;

  const pathD = snapshot.series
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`)
    .join(' ');

  const titrationRows =
    payload.recordedTitrationPoints && payload.recordedTitrationPoints.length > 0
      ? `<h3>جدول قياسات العينات (${payload.recordedTitrationPoints.length}/10)</h3>
         <table><thead><tr><th>العينة</th><th>t (min)</th><th>V_E المسجل (mL)</th><th>n(I₂)_عينة (mmol)</th><th>x (mmol)</th></tr></thead><tbody>
         ${payload.recordedTitrationPoints
           .map(
             (pt) =>
               `<tr><td>${pt.sampleIndex + 1}</td><td>${pt.timeMin.toFixed(1)}</td><td>${pt.veRecordedMl.toFixed(2)}</td><td>${pt.nI2SampleMmol.toFixed(3)}</td><td>${pt.xMmol.toFixed(2)}</td></tr>`,
           )
           .join('')}
         </tbody></table>`
      : '';

  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<title>دفتر المخبر - ${unit.title}</title>
<style>
  body { font-family: "Cairo", "Tajawal", system-ui, sans-serif; color: #0f172a; margin: 24px; line-height: 1.5; }
  header { border-bottom: 2px solid #0284c7; padding-bottom: 10px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: baseline; }
  h1 { font-size: 18px; margin: 0; color: #0369a1; }
  h3 { font-size: 14px; margin: 14px 0 6px; color: #1e293b; border-right: 4px solid #0284c7; padding-right: 8px; }
  .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
  .card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; background: #f8fafc; font-size: 12px; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 12px; }
  th, td { border: 1px solid #cbd5e1; padding: 5px 8px; text-align: center; }
  th { background: #f1f5f9; }
  svg { border: 1px solid #cbd5e1; border-radius: 8px; background: #f8fafc; width: 100%; max-width: 640px; display: block; margin-top: 8px; }
  @media print { body { margin: 12mm; } .no-print { display: none; } }
</style>
</head>
<body>
  <header>
    <div>
      <h1>دفتر المخبر الافتراضي — ${unit.levelCode} · ${unit.shortTitle}</h1>
      <div style="font-size:12px;color:#475569">${unit.title}</div>
    </div>
    <div style="font-size:11px;color:#64748b">${new Date().toLocaleString('ar-DZ')}</div>
  </header>

  <h3>القياسات والمعطيات المسجلة</h3>
  <div class="grid">
    ${snapshot.readouts
      .map(
        (r) =>
          `<div class="card"><strong>${r.label}:</strong> <span dir="ltr">${r.value.toFixed(r.decimals)} ${r.unit}</span></div>`,
      )
      .join('')}
  </div>

  ${
    payload.tangentSummary
      ? `<h3>استغلال المنحنى وحسابات المماس</h3>
         <div class="grid">
           <div class="card"><strong>نقطة التماس x₀:</strong> <span dir="ltr">${payload.tangentSummary.x0.toFixed(2)}</span></div>
           <div class="card"><strong>ميل المماس النظري:</strong> <span dir="ltr">${payload.tangentSummary.slope.toFixed(4)}</span></div>
           ${
             payload.tangentSummary.studentSlope !== undefined
               ? `<div class="card"><strong>ميل مسطرة التلميذ:</strong> <span dir="ltr">${payload.tangentSummary.studentSlope.toFixed(4)}</span></div>`
               : ''
           }
           ${
             payload.tangentSummary.studentTauOrHalf !== undefined
               ? `<div class="card"><strong>قراءة التلميذ (t₁/₂ أو τ):</strong> <span dir="ltr">${payload.tangentSummary.studentTauOrHalf.toFixed(2)}</span></div>`
               : ''
           }
         </div>`
      : ''
  }

  ${titrationRows}

  <h3>المنحنى البياني</h3>
  <svg viewBox="0 0 ${W} ${H}" dir="ltr">
    <line x1="${pL}" y1="${pT + ch}" x2="${pL + cw}" y2="${pT + ch}" stroke="#64748b" stroke-width="1.4" />
    <line x1="${pL}" y1="${pT}" x2="${pL}" y2="${pT + ch}" stroke="#64748b" stroke-width="1.4" />
    <path d="${pathD}" fill="none" stroke="#0284c7" stroke-width="2.2" />
    ${
      payload.recordedTitrationPoints
        ?.map((pt) => `<circle cx="${sx(pt.timeMin).toFixed(1)}" cy="${sy(pt.xMmol).toFixed(1)}" r="3.2" fill="#059669" />`)
        .join('') ?? ''
    }
  </svg>

  <h3>المعادلات والعلاقات المطبقة</h3>
  ${snapshot.equations
    .map(
      (eq) =>
        `<div class="card" style="margin-bottom:6px"><strong>${eq.title}</strong><div dir="ltr" style="font-family:monospace;margin-top:2px">${eq.symbolic}</div><div dir="ltr" style="font-family:monospace;color:#b45309">${eq.substituted}</div></div>`,
    )
    .join('')}

  <div class="no-print" style="margin-top:14px">
    <button onclick="window.print()" style="padding:8px 16px;background:#0284c7;color:#fff;border:none;border-radius:6px;cursor:pointer;font-weight:bold">طباعة / حفظ PDF</button>
  </div>
  <script>window.onload = () => { setTimeout(() => window.print(), 250); };</script>
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
}

import { Flame } from 'lucide-react';

interface EnergyBalanceDiagramProps {
  visualState: Record<string, number>;
}

/**
 * Interactive SVG Algerian Curriculum Energy Balance Diagram (مخطط الحصيلة الطاقوية)
 * for 2AS Unit 1 (Work, Kinetic Energy & Elastic Potential Energy).
 */
export function EnergyBalanceDiagram({
  visualState,
}: EnergyBalanceDiagramProps) {
  const epe0 = Math.max(visualState.epe0 ?? 1.35, 0.05);
  const ec = Math.max(0, visualState.ecNow ?? 0);
  const epe = Math.max(0, visualState.epeNow ?? epe0);
  const epp = Math.max(0, visualState.eppNow ?? 0);
  const em = Math.max(0, visualState.emNow ?? epe0);
  const workFric = visualState.workFric ?? 0;
  const hasFrictionLoss = Math.abs(workFric) > 0.01;

  const scaleH = (val: number) =>
    Math.max(4, Math.min(82, (val / epe0) * 82));

  const epeH = scaleH(epe);
  const ecH = scaleH(ec);
  const eppH = scaleH(epp);
  const baseY = 128;

  return (
    <div
      className="p-4 border-b border-slate-200 bg-slate-50/70 flex flex-col gap-2.5"
      data-testid="energy-balance-diagram"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
          <Flame className="w-3.5 h-3.5 text-amber-600" />
          <span>مخطط الحصيلة الطاقوية اللحظية</span>
        </h2>
        <span dir="ltr" className="text-[11px] font-mono font-semibold text-emerald-700">
          E_m = {em.toFixed(2)} J
        </span>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-2.5">
        <svg
          viewBox="0 0 360 164"
          className="w-full h-auto block"
          role="img"
          aria-label="مخطط الحصيلة الطاقوية للجملة جسم ونابض وأرض"
        >
          <ellipse
            cx="150"
            cy="84"
            rx="128"
            ry="71"
            fill="#f8fafc"
            stroke="#0284c7"
            strokeWidth="2"
          />

          {/* Column 1: E_pe */}
          <rect
            x="66"
            y="42"
            width="36"
            height="82"
            rx="4"
            fill="#e2e8f0"
            stroke="#cbd5e1"
            strokeWidth="1"
          />
          <rect
            x="66"
            y={baseY - 4 - epeH}
            width="36"
            height={epeH}
            rx="3"
            fill="#d97706"
            fillOpacity="0.9"
          />
          <line
            x1="62"
            y1="42"
            x2="106"
            y2="42"
            stroke="#b45309"
            strokeWidth="1.2"
            strokeDasharray="3 2"
          />
          <text
            x="84"
            y="34"
            textAnchor="middle"
            fill="#b45309"
            fontSize="10"
            fontFamily="monospace"
            fontWeight="bold"
          >
            E_pe
          </text>
          <text
            x="84"
            y="137"
            textAnchor="middle"
            fill="#334155"
            fontSize="9.5"
            fontFamily="monospace"
            direction="ltr"
          >
            {epe.toFixed(2)} J
          </text>

          {/* Column 2: E_c */}
          <rect
            x="132"
            y="42"
            width="36"
            height="82"
            rx="4"
            fill="#e2e8f0"
            stroke="#cbd5e1"
            strokeWidth="1"
          />
          <rect
            x="132"
            y={baseY - 4 - ecH}
            width="36"
            height={ecH}
            rx="3"
            fill="#0284c7"
            fillOpacity="0.9"
          />
          <text
            x="150"
            y="34"
            textAnchor="middle"
            fill="#0369a1"
            fontSize="10"
            fontFamily="monospace"
            fontWeight="bold"
          >
            E_c
          </text>
          <text
            x="150"
            y="137"
            textAnchor="middle"
            fill="#334155"
            fontSize="9.5"
            fontFamily="monospace"
            direction="ltr"
          >
            {ec.toFixed(2)} J
          </text>

          {/* Column 3: E_pp */}
          <rect
            x="198"
            y="42"
            width="36"
            height="82"
            rx="4"
            fill="#e2e8f0"
            stroke="#cbd5e1"
            strokeWidth="1"
          />
          <rect
            x="198"
            y={baseY - 4 - eppH}
            width="36"
            height={eppH}
            rx="3"
            fill="#059669"
            fillOpacity="0.9"
          />
          <text
            x="216"
            y="34"
            textAnchor="middle"
            fill="#047857"
            fontSize="10"
            fontFamily="monospace"
            fontWeight="bold"
          >
            E_pp
          </text>
          <text
            x="216"
            y="137"
            textAnchor="middle"
            fill="#334155"
            fontSize="9.5"
            fontFamily="monospace"
            direction="ltr"
          >
            {epp.toFixed(2)} J
          </text>

          <text
            x="150"
            y="163"
            textAnchor="middle"
            fill="#475569"
            fontSize="10"
            fontWeight="600"
          >
            الجملة: (جسم + نابض + أرض)
          </text>

          <line
            x1="278"
            y1="84"
            x2="334"
            y2="84"
            stroke={hasFrictionLoss ? '#dc2626' : '#cbd5e1'}
            strokeWidth="2.5"
          />
          <polygon
            points="334,78 346,84 334,90"
            fill={hasFrictionLoss ? '#dc2626' : '#cbd5e1'}
          />
          <text
            x="312"
            y="72"
            textAnchor="middle"
            fill={hasFrictionLoss ? '#b91c1c' : '#64748b'}
            fontSize="10"
            fontFamily="monospace"
            fontWeight="bold"
            direction="ltr"
          >
            |W(f)|
          </text>
          <text
            x="312"
            y="102"
            textAnchor="middle"
            fill={hasFrictionLoss ? '#b91c1c' : '#64748b'}
            fontSize="9.5"
            fontFamily="monospace"
            direction="ltr"
          >
            {Math.abs(workFric).toFixed(2)} J
          </text>
        </svg>
      </div>
    </div>
  );
}

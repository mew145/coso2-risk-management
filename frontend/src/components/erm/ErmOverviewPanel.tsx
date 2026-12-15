import { Layers, MinusCircle, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ErmOverview, ErmOverviewCategory, ObjectiveCategory } from '../../types/index.js';

const CATEGORY_LABEL: Record<ObjectiveCategory, string> = {
  ESTRATEGICO: 'Estratégico',
  OPERATIVO: 'Operativo',
  REPORTE: 'Reporte',
  CUMPLIMIENTO: 'Cumplimiento',
};

function OverviewBadge({ c }: { c: ErmOverviewCategory }) {
  if (c.projectsWithAppetite === 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11.5px] font-medium text-slate-600 dark:bg-slate-800/50 dark:text-slate-400">
        <MinusCircle className="size-3" /> Sin apetito
      </span>
    );
  }
  return c.projectsOverAppetite > 0 ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-[11.5px] font-medium text-red-700 dark:bg-red-900/30 dark:text-red-400">
      <ShieldAlert className="size-3" /> {c.projectsOverAppetite} sobre apetito
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11.5px] font-medium text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
      <ShieldCheck className="size-3" /> Dentro de apetito
    </span>
  );
}

function OverviewCard({ c }: { c: ErmOverviewCategory }) {
  const over = c.projectsWithAppetite > 0 && c.projectsOverAppetite > 0;
  const accent = c.projectsWithAppetite === 0 ? '#64748b' : over ? '#dc2626' : '#10b981';
  return (
    <Link
      to="/erm"
      title={`Ver portafolio ERM · ${CATEGORY_LABEL[c.category]}`}
      className="block cursor-pointer rounded-xl border p-4 transition-colors hover:border-[var(--ds-primary)] hover:bg-[var(--ds-hover)]"
      style={{
        background: 'var(--ds-bg-elev)',
        borderColor: 'var(--ds-border)',
        boxShadow: 'var(--ds-shadow-sm)',
      }}
    >
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-semibold text-[var(--ds-fg)]">
          {CATEGORY_LABEL[c.category]}
        </span>
        <OverviewBadge c={c} />
      </div>
      <div className="mt-3 flex items-end gap-2">
        <span className="font-mono text-[24px] font-bold leading-none" style={{ color: accent }}>
          {c.maxResidualScore}
        </span>
        <span className="mb-0.5 text-[12px] text-[var(--ds-fg-muted)]">/ 25 máx residual</span>
      </div>
      {/* Barra 1-25 */}
      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--ds-bg-sunken)]">
        <div
          className="h-full rounded-full"
          style={{
            width: `${Math.min(100, (c.maxResidualScore / 25) * 100)}%`,
            background: accent,
          }}
        />
      </div>
      <p className="mt-2 text-[11.5px] text-[var(--ds-fg-muted)]">
        {c.totalProjects} proyecto(s) · {c.totalRisks} riesgo(s) · {c.countOverTolerance} sobre
        tolerancia
      </p>
    </Link>
  );
}

export function ErmOverviewPanel({ data }: { data: ErmOverview | null }) {
  if (!data || data.byCategory.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-12 text-[var(--ds-fg-muted)]">
        <Layers className="size-10 opacity-30" />
        <p className="text-[13px]">Sin exposición ERM por categoría.</p>
        <p className="max-w-md text-center text-[11.5px] text-[var(--ds-fg-subtle)]">
          Vincula riesgos a objetivos (con categoría) y define el apetito del cliente para ver la
          comparación residual vs apetito por categoría en el portafolio.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {data.byCategory.map((c) => (
        <OverviewCard key={c.category} c={c} />
      ))}
    </div>
  );
}

import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { api } from '@lib/api';
import { Layers, MinusCircle, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  ApiResponse,
  ErmCategoryComparison,
  ErmPortfolio,
  ObjectiveCategory,
} from '../../types/index.js';

const CATEGORY_LABEL: Record<ObjectiveCategory, string> = {
  ESTRATEGICO: 'Estratégico',
  OPERATIVO: 'Operativo',
  REPORTE: 'Reporte',
  CUMPLIMIENTO: 'Cumplimiento',
};

function AppetiteBadge({ within }: { within: boolean | null }) {
  if (within == null) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11.5px] font-medium text-slate-600 dark:bg-slate-800/50 dark:text-slate-400">
        <MinusCircle className="size-3" /> Sin apetito
      </span>
    );
  }
  return within ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11.5px] font-medium text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
      <ShieldCheck className="size-3" /> Dentro de apetito
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-[11.5px] font-medium text-red-700 dark:bg-red-900/30 dark:text-red-400">
      <ShieldAlert className="size-3" /> Sobre apetito
    </span>
  );
}

function CategoryCard({ c }: { c: ErmCategoryComparison }) {
  const over = c.withinAppetite === false;
  const accent = c.withinAppetite == null ? '#64748b' : over ? '#dc2626' : '#10b981';
  return (
    <div
      className="rounded-xl border p-4"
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
        <AppetiteBadge within={c.withinAppetite} />
      </div>
      <div className="mt-3 flex items-end gap-2">
        <span className="font-mono text-[24px] font-bold leading-none" style={{ color: accent }}>
          {c.maxResidualScore}
        </span>
        <span className="mb-0.5 text-[12px] text-[var(--ds-fg-muted)]">
          / {c.appetiteMaxExposureScore != null ? c.appetiteMaxExposureScore : '—'} apetito (máx
          residual, escala 1-25)
        </span>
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
        {c.countOverTolerance} de {c.totalRisks} riesgo(s) sobre tolerancia ({c.pctOverTolerance}%)
      </p>
    </div>
  );
}

export function ErmPortfolioPanel({ projectId }: { projectId: string }) {
  const [data, setData] = useState<ErmPortfolio | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    (async () => {
      try {
        const { data: res } = await api.get<ApiResponse<ErmPortfolio>>(
          `/dashboard/${projectId}/erm-portfolio`,
        );
        if (res.success && res.data) setData(res.data);
      } catch {
        setData(null);
      } finally {
        setLoading(false);
      }
    })();
  }, [projectId]);

  if (loading)
    return (
      <div className="flex justify-center py-12">
        <LoadingSpinner size="lg" />
      </div>
    );

  if (!data || data.byCategory.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-[var(--ds-fg-muted)]">
        <Layers className="size-10 opacity-30" />
        <p className="text-[13px]">Sin exposición ERM por categoría.</p>
        <p className="max-w-md text-center text-[11.5px] text-[var(--ds-fg-subtle)]">
          Vincula riesgos a objetivos (con categoría) y define el apetito del cliente para ver la
          comparación residual vs apetito por categoría.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {data.byCategory.map((c) => (
        <CategoryCard key={c.category} c={c} />
      ))}
    </div>
  );
}

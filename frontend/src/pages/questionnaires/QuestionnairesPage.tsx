import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, ArrowRight } from 'lucide-react';
import { api } from '@lib/api';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import { PageHead } from '@components/ui/PageHead';
import { KpiCard } from '@components/ui/KpiCard';
import { Button } from '@components/ui/button';
import type { ApiResponse, QuestionnaireTemplateSummary } from '../../types/index.js';

export default function QuestionnairesPage() {
  const [templates, setTemplates] = useState<QuestionnaireTemplateSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const { data } = await api.get<ApiResponse<QuestionnaireTemplateSummary[]>>('/questionnaires/templates');
        if (data.success && data.data) setTemplates(data.data);
      } catch {
        setError('Error al cargar cuestionarios');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const totalQuestions = templates.reduce((sum, t) => sum + t.stats.questions, 0);
  const totalFactors = templates.reduce((sum, t) => sum + t.stats.factors, 0);

  return (
    <div className="space-y-6">
      <PageHead
        title="Cuestionarios COSO"
        sub={`${templates.length} formulario${templates.length !== 1 ? 's' : ''} disponible${templates.length !== 1 ? 's' : ''}`}
        actions={
          <Link to="/questionnaires/instances">
            <Button size="sm" className="bg-[var(--ds-primary)] text-white hover:opacity-90">
              Ver Instancias
              <ArrowRight className="size-4" />
            </Button>
          </Link>
        }
      />

      {/* KPI cards */}
      {!loading && templates.length > 0 && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <KpiCard label="Formularios" value={templates.length} />
          <KpiCard label="Preguntas totales" value={totalQuestions} />
          <KpiCard label="Factores" value={totalFactors} />
          <KpiCard
            label="Componentes"
            value={templates[0]?.stats.components ?? 0}
            delta="Estándar COSO II"
          />
        </div>
      )}

      {error && <ErrorMessage message={error} />}

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <LoadingSpinner size="lg" />
        </div>
      ) : templates.length === 0 ? (
        <div
          className="rounded-[var(--ds-radius-card,14px)] border bg-card py-12 text-center text-[13px] text-[var(--ds-fg-muted)]"
          style={{ borderColor: 'var(--ds-border)' }}
        >
          No hay cuestionarios disponibles
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {templates.map((t) => (
            <Link key={t.id} to={`/questionnaires/${t.formCode}`} className="block group">
              <div
                className="h-full rounded-[var(--ds-radius-card,14px)] border bg-card p-5 transition-all hover:shadow-md group-hover:border-[var(--ds-primary)]"
                style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
              >
                <div className="flex items-start gap-3">
                  <div
                    className="rounded-lg p-2.5 shrink-0"
                    style={{ background: 'rgb(27 58 92 / 0.08)' }}
                  >
                    <FileText className="size-5" style={{ color: 'var(--ds-primary)' }} />
                  </div>
                  <div className="min-w-0">
                    <div
                      className="text-[20px] font-bold leading-none tracking-[-0.02em]"
                      style={{ color: 'var(--ds-primary)' }}
                    >
                      {t.formCode}
                    </div>
                    <h3 className="mt-1 text-[13px] font-semibold leading-snug text-[var(--ds-fg)]">
                      {t.name}
                    </h3>
                  </div>
                </div>

                {t.description && (
                  <p className="mt-3 text-[12.5px] leading-relaxed text-[var(--ds-fg-muted)] line-clamp-2">
                    {t.description}
                  </p>
                )}

                <div className="mt-4 flex flex-wrap gap-1.5">
                  {[
                    `${t.stats.components} componentes`,
                    `${t.stats.factors} factores`,
                    `${t.stats.questions} preguntas`,
                  ].map((s) => (
                    <span
                      key={s}
                      className="rounded-full px-2 py-0.5 text-[11.5px] font-medium"
                      style={{ background: 'var(--ds-bg-sunken)', color: 'var(--ds-fg-muted)' }}
                    >
                      {s}
                    </span>
                  ))}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

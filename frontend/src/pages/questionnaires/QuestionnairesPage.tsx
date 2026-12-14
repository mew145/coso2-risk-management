import { ErrorMessage } from '@components/shared/ErrorMessage';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { PageHead } from '@components/ui/PageHead';
import { api } from '@lib/api';
import { ArrowRight, ClipboardList, FileText, Layers } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type {
  ApiResponse,
  ApprovalStatus,
  QuestionnaireInstanceSummary,
  QuestionnaireTemplateSummary,
} from '../../types/index.js';

export default function QuestionnairesPage() {
  const [templates, setTemplates] = useState<QuestionnaireTemplateSummary[]>([]);
  const [instances, setInstances] = useState<QuestionnaireInstanceSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const [tpl, ins] = await Promise.all([
          api.get<ApiResponse<QuestionnaireTemplateSummary[]>>('/questionnaires/templates'),
          api
            .get<ApiResponse<{ items: QuestionnaireInstanceSummary[] }>>(
              '/questionnaires/instances?limit=100',
            )
            .catch(() => null),
        ]);
        if (tpl.data.success && tpl.data.data) setTemplates(tpl.data.data);
        if (ins?.data.success && ins.data.data) setInstances(ins.data.data.items);
      } catch {
        setError('Error al cargar cuestionarios');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const totalQuestions = templates.reduce((sum, t) => sum + t.stats.questions, 0);
  const totalFactors = templates.reduce((sum, t) => sum + t.stats.factors, 0);
  const totalComponents = templates[0]?.stats.components ?? 0;

  // Conteo de instancias por estado para el banner
  const countBy = (...st: ApprovalStatus[]) =>
    instances.filter((i) => st.includes(i.status)).length;
  const insTotal = instances.length;
  const insEnProgreso = countBy('EN_PROGRESO');
  const insPorRevisar = countBy('PENDIENTE_REVISION', 'PENDIENTE_APROBACION', 'OBSERVADO');
  const insAprobadas = countBy('APROBADO');

  return (
    <div className="space-y-6">
      <PageHead
        title="Cuestionarios COSO"
        sub="Catálogo de formularios y evaluaciones por proyecto"
      />

      {error && <ErrorMessage message={error} />}

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <LoadingSpinner size="lg" />
        </div>
      ) : (
        <>
          {/* ── CTA protagonista: Instancias (donde ocurre el trabajo) ──── */}
          <Link to="/questionnaires/instances" className="block group">
            <div
              className="relative overflow-hidden rounded-[16px] p-6 text-white transition-all hover:shadow-lg sm:p-7"
              style={{
                background: 'linear-gradient(120deg, #1B3A5C 0%, #244b73 60%, #2c5a8a 100%)',
                boxShadow: 'var(--ds-shadow-sm)',
              }}
            >
              {/* Decorative grid */}
              <div
                className="pointer-events-none absolute inset-0 opacity-[0.07]"
                style={{
                  backgroundImage:
                    'linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)',
                  backgroundSize: '28px 28px',
                }}
              />
              <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-4">
                  <div className="rounded-xl bg-white/10 p-3 backdrop-blur-sm">
                    <ClipboardList className="size-7" />
                  </div>
                  <div>
                    <h2 className="text-[20px] font-semibold tracking-[-0.02em]">
                      Evaluaciones en curso
                    </h2>
                    <p className="mt-1 max-w-[460px] text-[13px] leading-relaxed text-white/70">
                      Responde, revisa y aprueba los cuestionarios COSO asignados a cada proyecto de
                      auditoría.
                    </p>

                    {/* Status breakdown pills */}
                    <div className="mt-4 flex flex-wrap gap-2">
                      {insTotal === 0 ? (
                        <span className="rounded-full bg-white/10 px-3 py-1 text-[12px] font-medium text-white/80">
                          Aún no hay evaluaciones · crea la primera
                        </span>
                      ) : (
                        <>
                          <StatPill dot="#E8A838" label="En progreso" value={insEnProgreso} />
                          <StatPill dot="#60a5fa" label="Por revisar" value={insPorRevisar} />
                          <StatPill dot="#34d399" label="Aprobadas" value={insAprobadas} />
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-4 sm:flex-col sm:items-end">
                  {insTotal > 0 && (
                    <div className="text-right">
                      <div className="text-[32px] font-bold leading-none tabular-nums">
                        {insTotal}
                      </div>
                      <div className="text-[11px] uppercase tracking-[0.06em] text-white/60">
                        instancia{insTotal !== 1 ? 's' : ''}
                      </div>
                    </div>
                  )}
                  <span className="inline-flex items-center gap-2 rounded-lg bg-[#E8A838] px-5 py-2.5 text-[14px] font-semibold text-[#1B3A5C] transition-transform group-hover:translate-x-0.5">
                    Ver Instancias
                    <ArrowRight className="size-4" />
                  </span>
                </div>
              </div>
            </div>
          </Link>

          {/* ── Stats strip compacto (referencia del catálogo) ──────────── */}
          {templates.length > 0 && (
            <div
              className="flex flex-wrap items-stretch divide-x rounded-[12px] border bg-card"
              style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
            >
              <StatItem label="Formularios" value={templates.length} />
              <StatItem label="Preguntas" value={totalQuestions} />
              <StatItem label="Factores" value={totalFactors} />
              <StatItem label="Componentes" value={totalComponents} note="COSO II" />
            </div>
          )}

          {/* ── Catálogo de formularios ─────────────────────────────────── */}
          <div>
            <div className="mb-3 flex items-center gap-2">
              <Layers className="size-4 text-[var(--ds-fg-muted)]" />
              <h3 className="text-[13px] font-semibold uppercase tracking-[0.04em] text-[var(--ds-fg-muted)]">
                Catálogo de formularios · Referencia COSO II
              </h3>
            </div>

            {templates.length === 0 ? (
              <div
                className="rounded-[14px] border bg-card py-12 text-center text-[13px] text-[var(--ds-fg-muted)]"
                style={{ borderColor: 'var(--ds-border)' }}
              >
                No hay cuestionarios disponibles
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {templates.map((t) => (
                  <Link key={t.id} to={`/questionnaires/${t.formCode}`} className="block group">
                    <div
                      className="flex h-full flex-col rounded-[14px] border bg-card p-5 transition-all hover:shadow-md group-hover:border-[var(--ds-primary)]"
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
                            className="text-[18px] font-bold leading-none tracking-[-0.02em]"
                            style={{ color: 'var(--ds-primary)' }}
                          >
                            {t.formCode}
                          </div>
                          <h4 className="mt-1 text-[13px] font-semibold leading-snug text-[var(--ds-fg)]">
                            {t.name}
                          </h4>
                        </div>
                        <ArrowRight className="ml-auto size-4 shrink-0 text-[var(--ds-fg-subtle)] opacity-0 transition-opacity group-hover:opacity-100" />
                      </div>

                      {t.description && (
                        <p className="mt-3 text-[12.5px] leading-relaxed text-[var(--ds-fg-muted)] line-clamp-2">
                          {t.description}
                        </p>
                      )}

                      <div className="mt-auto flex flex-wrap gap-1.5 pt-4">
                        {[
                          `${t.stats.components} comp.`,
                          `${t.stats.factors} factores`,
                          `${t.stats.questions} preguntas`,
                        ].map((s) => (
                          <span
                            key={s}
                            className="rounded-full px-2 py-0.5 text-[11.5px] font-medium"
                            style={{
                              background: 'var(--ds-bg-sunken)',
                              color: 'var(--ds-fg-muted)',
                            }}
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
        </>
      )}
    </div>
  );
}

function StatPill({ dot, label, value }: { dot: string; label: string; value: number }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[12px] font-medium">
      <span className="inline-block size-2 rounded-full" style={{ background: dot }} />
      <span className="tabular-nums">{value}</span>
      <span className="text-white/70">{label}</span>
    </span>
  );
}

function StatItem({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div className="flex-1 px-5 py-3.5" style={{ borderColor: 'var(--ds-border)' }}>
      <div className="text-[11px] font-medium uppercase tracking-[0.04em] text-[var(--ds-fg-muted)]">
        {label}
      </div>
      <div className="mt-0.5 flex items-baseline gap-1.5">
        <span className="text-[22px] font-semibold tracking-[-0.025em] tabular-nums text-[var(--ds-fg)]">
          {value}
        </span>
        {note && <span className="text-[11px] text-[var(--ds-fg-subtle)]">{note}</span>}
      </div>
    </div>
  );
}

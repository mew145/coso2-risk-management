import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { Button } from '@components/ui/button';
import {
  BarChart3,
  BookOpen,
  Eye,
  FileDown,
  FileSpreadsheet,
  Layers,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import type { QuestionnaireInstanceSummary, Role } from '../../types/index.js';
import {
  canUse,
  DIAGNOSIS_ROLES,
  REPORT_CATALOG,
  RESPONSES_ROLES,
  type ReportDef,
  ReportMiniature,
} from './reportCatalog';

const APPROVAL_LABELS: Record<string, string> = {
  EN_PROGRESO: 'En progreso',
  PENDIENTE_REVISION: 'Pend. revisión',
  OBSERVADO: 'Observado',
  PENDIENTE_APROBACION: 'Pend. aprobación',
  APROBADO: 'Aprobado',
};

function GroupHeader({
  icon: Icon,
  title,
  hint,
}: {
  icon: React.ElementType;
  title: string;
  hint?: string;
}) {
  return (
    <div className="mb-2.5 flex items-center gap-2">
      <Icon className="size-4 text-[var(--ds-fg-muted)]" />
      <h3 className="text-[12.5px] font-semibold uppercase tracking-[0.04em] text-[var(--ds-fg-muted)]">
        {title}
      </h3>
      {hint && (
        <span className="hidden text-[11px] text-[var(--ds-fg-subtle)] lg:inline">· {hint}</span>
      )}
    </div>
  );
}

function ReportTile({ def, busy, onOpen }: { def: ReportDef; busy: boolean; onOpen: () => void }) {
  const isPdf = def.format === 'PDF';
  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={busy}
      className="group flex flex-col rounded-xl border bg-card p-3 text-left transition-all hover:-translate-y-0.5 hover:shadow-md disabled:opacity-60"
      style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <span className="rounded-lg p-1.5" style={{ background: 'var(--ds-bg-sunken)' }}>
          <ReportMiniature kind={def.miniature} />
        </span>
        <div className="flex flex-col items-end gap-1">
          {def.official && (
            <span
              className="rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider"
              style={{ background: 'rgb(232 168 56 / 0.15)', color: '#1B3A5C' }}
            >
              Oficial CGR
            </span>
          )}
          <span
            className="rounded px-1.5 py-0.5 text-[9px] font-bold"
            style={{
              background: isPdf ? 'rgb(220 38 38 / 0.1)' : 'rgb(22 163 74 / 0.1)',
              color: isPdf ? '#dc2626' : '#16a34a',
            }}
          >
            {def.format}
          </span>
        </div>
      </div>
      <h4 className="text-[13px] font-semibold text-[var(--ds-fg)]">{def.title}</h4>
      <p className="mt-0.5 flex-1 text-[11px] leading-relaxed text-[var(--ds-fg-muted)]">
        {def.desc}
      </p>
      <span
        className="mt-2 inline-flex items-center gap-1.5 text-[11.5px] font-medium"
        style={{ color: 'var(--ds-primary)' }}
      >
        {busy ? (
          <Loader2 className="size-3.5 animate-spin" />
        ) : isPdf ? (
          <Eye className="size-3.5" />
        ) : (
          <FileDown className="size-3.5" />
        )}
        {busy ? 'Generando…' : isPdf ? 'Vista previa' : 'Descargar'}
      </span>
    </button>
  );
}

interface Props {
  /** Rol del usuario actual: filtra reportes según requireRole del backend. */
  role: Role | undefined;
  hasClient: boolean;
  busyKey: string | null;
  onOpen: (def: ReportDef) => void;
  instances: QuestionnaireInstanceSummary[];
  loadingInstances: boolean;
  onPreviewDiagnosis: (inst: QuestionnaireInstanceSummary) => void;
  onDownloadResponses: (inst: QuestionnaireInstanceSummary) => void;
}

/** Galería de reportes agrupada del panel derecho. */
export function ReportGallery({
  role,
  hasClient,
  busyKey,
  onOpen,
  instances,
  loadingInstances,
  onPreviewDiagnosis,
  onDownloadResponses,
}: Props) {
  const allowed = REPORT_CATALOG.filter((d) => canUse(d.roles, role));
  const groups: Array<{
    id: string;
    icon: React.ElementType;
    title: string;
    hint?: string;
    defs: ReportDef[];
  }> = [
    {
      id: 'stat',
      icon: BarChart3,
      title: 'Reportes estadísticos',
      hint: 'PDF con gráficas',
      defs: allowed.filter((d) => d.group === 'stat' && (!d.needsClient || hasClient)),
    },
    {
      id: 'cgr',
      icon: ShieldCheck,
      title: 'Informes oficiales CGR',
      hint: 'G/CE-018 v2',
      defs: allowed.filter((d) => d.group === 'cgr'),
    },
    {
      id: 'export',
      icon: FileDown,
      title: 'Exportes del proyecto',
      defs: allowed.filter((d) => d.group === 'export'),
    },
  ].filter((g) => g.defs.length > 0);
  const canDiagnosis = canUse(DIAGNOSIS_ROLES, role);
  const canResponses = canUse(RESPONSES_ROLES, role);

  return (
    <div className="space-y-6">
      {groups.map((g) => (
        <div key={g.id}>
          <GroupHeader icon={g.icon} title={g.title} hint={g.hint} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {g.defs.map((def) => (
              <ReportTile
                key={def.key}
                def={def}
                busy={busyKey === def.key}
                onOpen={() => onOpen(def)}
              />
            ))}
          </div>
          {g.id === 'stat' && canResponses && (
            <Link
              to="/reportes/constructor"
              className="mt-3 inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-[12.5px] font-medium text-[#1B3A5C] transition-colors hover:bg-[#1B3A5C]/5 dark:text-[#E8A838]"
              style={{ borderColor: 'var(--ds-border)' }}
            >
              <Layers className="size-4" /> Crear un reporte personalizado en el Constructor →
            </Link>
          )}
        </div>
      ))}

      {/* Por cuestionario */}
      {(canDiagnosis || canResponses) && (
        <div>
          <GroupHeader
            icon={BookOpen}
            title="Por cuestionario"
            hint="diagnóstico PDF + respuestas Excel"
          />
          <div
            className="overflow-hidden rounded-xl border bg-card"
            style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
          >
            {loadingInstances ? (
              <div className="flex justify-center py-8">
                <LoadingSpinner size="sm" />
              </div>
            ) : instances.length === 0 ? (
              <p className="py-6 text-center text-[12.5px] text-[var(--ds-fg-muted)]">
                No hay cuestionarios en este proyecto.
              </p>
            ) : (
              <ul className="divide-y" style={{ borderColor: 'var(--ds-border)' }}>
                {instances.map((inst) => {
                  const pct =
                    inst.progress.total > 0
                      ? Math.round((inst.progress.answered / inst.progress.total) * 100)
                      : 0;
                  return (
                    <li
                      key={inst.id}
                      className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-[var(--ds-hover)]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className="text-[12.5px] font-semibold"
                            style={{ color: 'var(--ds-primary)' }}
                          >
                            {inst.template.formCode}
                          </span>
                          <span
                            className="rounded-full px-1.5 py-0.5 text-[10px] font-medium"
                            style={{
                              background: 'var(--ds-bg-sunken)',
                              color: 'var(--ds-fg-muted)',
                            }}
                          >
                            {APPROVAL_LABELS[inst.status] ?? inst.status}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-2">
                          <span className="truncate text-[11px] text-[var(--ds-fg-muted)]">
                            {inst.template.name}
                          </span>
                          <span className="shrink-0 text-[10.5px] text-[var(--ds-fg-subtle)]">
                            {inst.progress.answered}/{inst.progress.total} · {pct}%
                          </span>
                        </div>
                      </div>
                      <div className="hidden h-1.5 w-20 shrink-0 rounded-full bg-[var(--ds-bg-sunken)] sm:block">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${pct}%`, background: 'var(--ds-accent)' }}
                        />
                      </div>
                      {canDiagnosis && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 gap-1 px-2 text-[11.5px]"
                          aria-label={`Diagnóstico PDF de ${inst.template.formCode}`}
                          onClick={() => onPreviewDiagnosis(inst)}
                        >
                          <Eye className="size-3" /> PDF
                        </Button>
                      )}
                      {canResponses && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 gap-1 px-2 text-[11.5px]"
                          aria-label={`Respuestas Excel de ${inst.template.formCode}`}
                          onClick={() => onDownloadResponses(inst)}
                        >
                          <FileSpreadsheet className="size-3" /> Excel
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

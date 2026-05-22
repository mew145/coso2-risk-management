import { useCallback, useEffect, useState } from 'react';
import { FileDown, FileSpreadsheet, FileText, Layers, Loader2, Clock } from 'lucide-react';
import { api } from '@lib/api';
import { downloadFile, downloadFilePost } from '@lib/download';
import { toast, toastError } from '@lib/toast';
import { Button } from '@components/ui/button';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import { PageHead } from '@components/ui/PageHead';
import type { ApiResponse, AuditProject, PaginatedResult, QuestionnaireInstanceSummary } from '../../types/index.js';

type DownloadKey = `pdf-${string}` | `resp-${string}` | 'risks' | 'consolidated' | `exec-${string}`;

const APPROVAL_LABELS: Record<string, string> = {
  EN_PROGRESO:          'En progreso',
  PENDIENTE_REVISION:   'Pend. revisión',
  OBSERVADO:            'Observado',
  PENDIENTE_APROBACION: 'Pend. aprobación',
  APROBADO:             'Aprobado',
};

const APPROVAL_CSS: Record<string, { bg: string; color: string }> = {
  EN_PROGRESO:          { bg: 'rgb(100 116 139 / 0.12)', color: 'var(--color-status-slate)' },
  PENDIENTE_REVISION:   { bg: 'rgb(59 130 246 / 0.12)',  color: 'var(--color-status-blue)' },
  OBSERVADO:            { bg: 'rgb(245 158 11 / 0.12)',  color: 'var(--color-status-yellow)' },
  PENDIENTE_APROBACION: { bg: 'rgb(139 92 246 / 0.12)',  color: '#7c3aed' },
  APROBADO:             { bg: 'rgb(16 185 129 / 0.12)',  color: 'var(--color-status-green)' },
};

function ApprovalBadge({ status }: { status: string }) {
  const css = APPROVAL_CSS[status] ?? { bg: 'var(--ds-bg-sunken)', color: 'var(--ds-fg-muted)' };
  return (
    <span
      className="inline-flex items-center rounded-full px-2 py-0.5 text-[11.5px] font-medium"
      style={{ background: css.bg, color: css.color }}
    >
      {APPROVAL_LABELS[status] ?? status}
    </span>
  );
}

function SectionCard({
  icon: Icon,
  title,
  children,
}: {
  icon: React.ElementType;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className="rounded-[var(--ds-radius-card,14px)] border bg-card overflow-hidden"
      style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
    >
      <div
        className="flex items-center gap-2 px-5 py-3.5"
        style={{ background: 'var(--ds-primary)', color: 'white' }}
      >
        <Icon className="size-4" />
        <span className="text-[14px] font-semibold">{title}</span>
      </div>
      {children}
    </div>
  );
}

export default function ReportesPage() {
  const [projects, setProjects] = useState<AuditProject[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [projectsError, setProjectsError] = useState<string | null>(null);

  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [instances, setInstances] = useState<QuestionnaireInstanceSummary[]>([]);
  const [loadingInstances, setLoadingInstances] = useState(false);
  const [instancesError, setInstancesError] = useState<string | null>(null);

  const [downloading, setDownloading] = useState<DownloadKey | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const [consolidatedIds, setConsolidatedIds] = useState<string[]>([]);
  const toggleConsolidated = (id: string) => {
    setConsolidatedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 20) return prev;
      return [...prev, id];
    });
  };

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get<ApiResponse<PaginatedResult<AuditProject>>>('/projects?limit=100');
        if (data.success && data.data) setProjects(data.data.items);
      } catch {
        setProjectsError('Error al cargar proyectos.');
      } finally {
        setLoadingProjects(false);
      }
    })();
  }, []);

  const loadInstances = useCallback(async (projectId: string) => {
    setLoadingInstances(true);
    setInstancesError(null);
    setInstances([]);
    try {
      const { data } = await api.get<ApiResponse<PaginatedResult<QuestionnaireInstanceSummary>>>(
        `/questionnaires/instances?projectId=${projectId}&limit=50`,
      );
      if (data.success && data.data) setInstances(data.data.items);
    } catch {
      setInstancesError('Error al cargar instancias del proyecto.');
    } finally {
      setLoadingInstances(false);
    }
  }, []);

  const handleProjectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const pid = e.target.value;
    setSelectedProjectId(pid);
    setDownloadError(null);
    if (pid) loadInstances(pid);
    else setInstances([]);
  };

  const handleDownload = useCallback(
    async (key: DownloadKey, url: string, filename: string) => {
      if (downloading) return;
      setDownloadError(null);
      setDownloading(key);
      try {
        await downloadFile(url, filename);
        toast.success('Descarga completada');
      } catch (err) {
        setDownloadError('Error al descargar el archivo. Intente nuevamente.');
        toastError(err, 'Error al descargar el archivo');
      } finally {
        setDownloading(null);
      }
    },
    [downloading],
  );

  const selectedProject = projects.find((p) => p.id === selectedProjectId) ?? null;

  const generateConsolidated = useCallback(async () => {
    if (consolidatedIds.length === 0 || downloading) return;
    setDownloadError(null);
    setDownloading('consolidated');
    try {
      const stamp = new Date().toISOString().slice(0, 10);
      await downloadFilePost(
        '/reports/consolidated.pdf',
        { projectIds: consolidatedIds },
        `consolidado-${consolidatedIds.length}proyectos-${stamp}.pdf`,
      );
      toast.success('Reporte consolidado generado');
    } catch (err) {
      const resp = err as { response?: { data?: { message?: string } } };
      const msg = resp.response?.data?.message ?? 'Error al generar el reporte consolidado.';
      setDownloadError(msg);
      toastError(err, msg);
    } finally {
      setDownloading(null);
    }
  }, [consolidatedIds, downloading]);

  return (
    <div className="space-y-6">
      <PageHead
        title="Reportes"
        sub="Exportar diagnósticos, respuestas y riesgos por proyecto"
      />

      {/* Project selector card */}
      <div
        className="rounded-[var(--ds-radius-card,14px)] border bg-card p-5"
        style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
      >
        <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.05em] text-[var(--ds-fg-subtle)]">
          Seleccionar proyecto
        </p>
        {loadingProjects ? (
          <LoadingSpinner size="sm" />
        ) : projectsError ? (
          <ErrorMessage message={projectsError} />
        ) : (
          <select
            value={selectedProjectId}
            onChange={handleProjectChange}
            className="w-full max-w-xl rounded-lg border px-3 py-2 text-[13px] text-[var(--ds-fg)] bg-card outline-none focus:ring-2 focus:ring-[var(--ds-primary)]"
            style={{ borderColor: 'var(--ds-border)' }}
          >
            <option value="">— Seleccione un proyecto —</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.client?.businessName ? `${p.client.businessName} · ` : ''}
                {p.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {downloadError && (
        <div
          className="rounded-lg border px-4 py-3 text-[13px]"
          style={{
            borderColor: 'rgb(239 68 68 / 0.3)',
            background: 'rgb(239 68 68 / 0.06)',
            color: 'var(--color-status-red)',
          }}
        >
          {downloadError}
        </div>
      )}

      {!selectedProjectId && !loadingProjects && (
        <div
          className="rounded-[var(--ds-radius-card,14px)] border bg-card p-8 text-center"
          style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
        >
          <Clock className="mx-auto mb-3 size-8 text-[var(--ds-fg-subtle)]" />
          <h3 className="text-[15px] font-semibold text-[var(--ds-fg)]">
            Selecciona un proyecto para ver reportes disponibles
          </h3>
          <p className="mx-auto mt-2 max-w-md text-[12.5px] text-[var(--ds-fg-muted)]">
            Una vez seleccionado, podrás generar: diagnóstico PDF por cuestionario,
            respuestas Excel detalladas, matriz de riesgos, resumen ejecutivo y reporte consolidado multi-proyecto.
          </p>
        </div>
      )}

      {selectedProjectId && (
        <>
          {/* Instances + Downloads */}
          <SectionCard icon={FileDown} title="Diagnósticos e Instancias">
            {loadingInstances ? (
              <div className="flex items-center justify-center py-10">
                <LoadingSpinner size="sm" />
              </div>
            ) : instancesError ? (
              <div className="p-5"><ErrorMessage message={instancesError} /></div>
            ) : instances.length === 0 ? (
              <div className="py-10 text-center text-[13px] text-[var(--ds-fg-muted)]">
                No hay instancias de cuestionario para este proyecto.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead>
                    <tr
                      className="border-b text-left text-[11px] uppercase tracking-[0.04em] text-[var(--ds-fg-subtle)]"
                      style={{ borderColor: 'var(--ds-border)', background: 'var(--ds-bg-sunken)' }}
                    >
                      <th className="px-4 py-3 font-medium">Cuestionario</th>
                      <th className="px-4 py-3 font-medium">Estado</th>
                      <th className="px-4 py-3 font-medium">Progreso</th>
                      <th className="px-4 py-3 text-right font-medium">Descargar</th>
                    </tr>
                  </thead>
                  <tbody>
                    {instances.map((inst) => {
                      const pdfKey: DownloadKey = `pdf-${inst.id}`;
                      const respKey: DownloadKey = `resp-${inst.id}`;
                      const pct = inst.progress.total > 0
                        ? Math.round((inst.progress.answered / inst.progress.total) * 100)
                        : 0;
                      return (
                        <tr
                          key={inst.id}
                          className="border-b last:border-0 transition-colors hover:bg-[var(--ds-hover)]"
                          style={{ borderColor: 'var(--ds-border)' }}
                        >
                          <td className="px-4 py-3">
                            <div
                              className="font-semibold text-[13px]"
                              style={{ color: 'var(--ds-primary)' }}
                            >
                              {inst.template.formCode}
                            </div>
                            <div className="text-[11.5px] text-[var(--ds-fg-muted)]">{inst.template.name}</div>
                          </td>
                          <td className="px-4 py-3"><ApprovalBadge status={inst.status} /></td>
                          <td className="px-4 py-3 min-w-[160px]">
                            <div className="mb-1 text-[11.5px] text-[var(--ds-fg-muted)]">
                              {inst.progress.answered}/{inst.progress.total} · {pct}%
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-[var(--ds-bg-sunken)]">
                              <div
                                className="h-full rounded-full transition-all"
                                style={{ width: `${pct}%`, background: 'var(--ds-accent)' }}
                              />
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={downloading !== null}
                                onClick={() =>
                                  handleDownload(pdfKey, `/reports/instances/${inst.id}/diagnosis.pdf`, `diagnostico-${inst.template.formCode}.pdf`)
                                }
                                title="Diagnóstico PDF"
                              >
                                {downloading === pdfKey ? <Loader2 className="size-3.5 animate-spin" /> : <FileDown className="size-3.5" />}
                                <span className="ml-1.5 hidden sm:inline">PDF</span>
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={downloading !== null}
                                onClick={() =>
                                  handleDownload(respKey, `/reports/instances/${inst.id}/responses.xlsx`, `respuestas-${inst.template.formCode}.xlsx`)
                                }
                                title="Respuestas Excel"
                              >
                                {downloading === respKey ? <Loader2 className="size-3.5 animate-spin" /> : <FileSpreadsheet className="size-3.5" />}
                                <span className="ml-1.5 hidden sm:inline">Excel</span>
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>

          {/* Risks export */}
          <SectionCard icon={FileSpreadsheet} title="Riesgos del Proyecto">
            <div className="flex items-center justify-between gap-4 px-5 py-5">
              <div>
                <p className="text-[13px] font-medium text-[var(--ds-fg)]">
                  {selectedProject?.name ?? 'Proyecto seleccionado'}
                </p>
                <p className="text-[12.5px] text-[var(--ds-fg-muted)]">
                  Exporta todos los riesgos registrados con nivel, categoría y planes de mitigación.
                </p>
              </div>
              <Button
                disabled={downloading !== null}
                onClick={() =>
                  handleDownload('risks', `/reports/projects/${selectedProjectId}/risks.xlsx`, `riesgos-${selectedProject?.name ?? selectedProjectId}.xlsx`)
                }
                className="shrink-0 hover:opacity-90"
                style={{ background: 'var(--ds-accent)', color: '#0F2440' }}
              >
                {downloading === 'risks' ? (
                  <Loader2 className="mr-2 size-4 animate-spin" />
                ) : (
                  <FileSpreadsheet className="mr-2 size-4" />
                )}
                Exportar riesgos
              </Button>
            </div>
          </SectionCard>

          {/* Executive Summary export */}
          <SectionCard icon={FileText} title="Resumen Ejecutivo">
            <div className="flex items-center justify-between gap-4 px-5 py-5">
              <div>
                <p className="text-[13px] font-medium text-[var(--ds-fg)]">
                  {selectedProject?.name ?? 'Proyecto seleccionado'}
                </p>
                <p className="text-[12.5px] text-[var(--ds-fg-muted)]">
                  PDF consolidado: componentes, riesgos, KRIs y recomendaciones.
                </p>
              </div>
              <Button
                disabled={downloading !== null}
                onClick={() =>
                  handleDownload(
                    `exec-${selectedProjectId}`,
                    `/reports/projects/${selectedProjectId}/executive-summary.pdf`,
                    `resumen-${selectedProject?.name ?? selectedProjectId}.pdf`,
                  )
                }
                className="shrink-0 hover:opacity-90"
                style={{ background: 'var(--ds-primary)', color: 'white' }}
              >
                {downloading === `exec-${selectedProjectId}` ? (
                  <Loader2 className="mr-2 size-4 animate-spin" />
                ) : (
                  <FileText className="mr-2 size-4" />
                )}
                Resumen ejecutivo
              </Button>
            </div>
          </SectionCard>
        </>
      )}

      {/* Consolidado multi-proyecto */}
      <SectionCard icon={Layers} title="Reporte Consolidado (multi-proyecto)">
        <div className="space-y-4 px-5 py-5">
          <p className="text-[12.5px] text-[var(--ds-fg-muted)]">
            Selecciona hasta 20 proyectos para generar un PDF agregado con componentes, riesgos y KRIs de cada uno.
          </p>
          {loadingProjects ? (
            <LoadingSpinner size="sm" />
          ) : projects.length === 0 ? (
            <p className="text-[12.5px] text-[var(--ds-fg-muted)]">No hay proyectos disponibles.</p>
          ) : (
            <div className="max-h-[280px] overflow-y-auto rounded-lg border" style={{ borderColor: 'var(--ds-border)' }}>
              {projects.map((p) => {
                const checked = consolidatedIds.includes(p.id);
                const disabled = !checked && consolidatedIds.length >= 20;
                return (
                  <label
                    key={p.id}
                    className={`flex items-center gap-3 border-b px-3 py-2 text-[13px] cursor-pointer last:border-0 ${disabled ? 'opacity-50 cursor-not-allowed' : 'hover:bg-[var(--ds-hover)]'}`}
                    style={{ borderColor: 'var(--ds-border)' }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={disabled}
                      onChange={() => toggleConsolidated(p.id)}
                      className="size-4"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-[var(--ds-fg)] truncate">{p.name}</div>
                      <div className="text-[11.5px] text-[var(--ds-fg-muted)] truncate">
                        {p.client?.businessName ?? '—'}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <span className="text-[12px] text-[var(--ds-fg-muted)]">
              {consolidatedIds.length} de {Math.min(projects.length, 20)} seleccionados
            </span>
            <Button
              disabled={consolidatedIds.length === 0 || downloading !== null}
              onClick={generateConsolidated}
              className="hover:opacity-90"
              style={{ background: 'var(--ds-primary)', color: 'white' }}
            >
              {downloading === 'consolidated' ? (
                <Loader2 className="mr-2 size-4 animate-spin" />
              ) : (
                <Layers className="mr-2 size-4" />
              )}
              Generar PDF consolidado
            </Button>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}

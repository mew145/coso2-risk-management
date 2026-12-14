import { ProjectPicker } from '@components/reports/ProjectPicker';
import { QualityChecklist } from '@components/reports/QualityChecklist';
import { ReportGallery } from '@components/reports/ReportGallery';
import { type PreviewState, ReportPreview } from '@components/reports/ReportPreview';
import {
  canUse,
  HISTORY_ROLES,
  PORTFOLIO_ROLES,
  REPORT_CATALOG,
  type ReportDef,
} from '@components/reports/reportCatalog';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { Button } from '@components/ui/button';
import { PageHead } from '@components/ui/PageHead';
import { useCursorList } from '@hooks/useCursorList';
import { api } from '@lib/api';
import { blobErrorMessage, downloadFile, downloadFilePost } from '@lib/download';
import { toast } from '@lib/toast';
import { useAuthStore } from '@stores/authStore';
import { Clock, FileBarChart2, FileDown, GitCompareArrows, Layers, Loader2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type {
  ApiResponse,
  AuditProject,
  PaginatedResult,
  QuestionnaireInstanceSummary,
} from '../../types/index.js';

interface ReportRecordItem {
  id: string;
  projectId: string | null;
  type: string;
  format: string;
  fileName: string;
  sizeBytes: number;
  checksum: string;
  createdAt: string;
}

const REPORT_TYPE_LABEL: Record<string, string> = {
  'cgr-executive': 'CGR Ejecutivo (PDF)',
  'cgr-analytical': 'CGR Analítico (PDF)',
  'executive-summary': 'Resumen Ejecutivo (PDF)',
  'planilla-disenio': 'Planilla Diseño (XLSX)',
  'planilla-funcionamiento': 'Planilla Funcionamiento (XLSX)',
  risks: 'Riesgos (XLSX)',
  responses: 'Respuestas (XLSX)',
  consolidated: 'Consolidado (PDF)',
};

interface CachedBlob {
  blob: Blob;
  url: string;
  at: Date;
}

export default function ReportesPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const role = useAuthStore((st) => st.user?.role);
  const canHistory = canUse(HISTORY_ROLES, role);
  const canPortfolio = canUse(PORTFOLIO_ROLES, role);

  // Proyectos paginados por cursor ("Cargar más"): no se cortan en limit=100.
  const {
    items: projects,
    loading: loadingProjects,
    error: projectsListError,
    hasMore: hasMoreProjects,
    loadingMore: loadingMoreProjects,
    loadMore: loadMoreProjects,
  } = useCursorList<AuditProject>('/projects', 50);
  const projectsError = projectsListError ? 'Error al cargar proyectos.' : null;

  const selectedProjectId = searchParams.get('projectId') ?? '';
  const selectedProject = projects.find((p) => p.id === selectedProjectId) ?? null;

  const [instances, setInstances] = useState<QuestionnaireInstanceSummary[]>([]);
  const [loadingInstances, setLoadingInstances] = useState(false);

  const [history, setHistory] = useState<ReportRecordItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Caché de blobs por reporte (capa 1 de mitigación): primer click genera,
  // siguientes abren instantáneo; Exportar reutiliza el blob sin regenerar.
  const cacheRef = useRef<Map<string, CachedBlob>>(new Map());

  const clearCache = useCallback(() => {
    for (const c of cacheRef.current.values()) URL.revokeObjectURL(c.url);
    cacheRef.current.clear();
  }, []);

  useEffect(() => () => clearCache(), [clearCache]);

  const fetchHistory = useCallback(
    async (projectId: string) => {
      // /reports/history no está permitido para CONSULTOR (403): no pedirlo.
      if (!canHistory) {
        setHistory([]);
        return;
      }
      setLoadingHistory(true);
      try {
        const { data } = await api.get<ApiResponse<PaginatedResult<ReportRecordItem>>>(
          `/reports/history?projectId=${projectId}&limit=50`,
        );
        setHistory(data.data?.items ?? []);
      } catch {
        setHistory([]);
      } finally {
        setLoadingHistory(false);
      }
    },
    [canHistory],
  );

  useEffect(() => {
    setPreview(null);
    clearCache();
    if (!selectedProjectId) {
      setInstances([]);
      setHistory([]);
      return;
    }
    setLoadingInstances(true);
    (async () => {
      try {
        const { data } = await api.get<ApiResponse<PaginatedResult<QuestionnaireInstanceSummary>>>(
          `/questionnaires/instances?projectId=${selectedProjectId}&limit=50`,
        );
        if (data.success && data.data) setInstances(data.data.items);
      } catch {
        setInstances([]);
        toast.error('Error al cargar cuestionarios del proyecto');
      } finally {
        setLoadingInstances(false);
      }
    })();
    fetchHistory(selectedProjectId);
  }, [selectedProjectId, fetchHistory, clearCache]);

  const selectProject = (p: AuditProject) => {
    setSearchParams(p.id === selectedProjectId ? {} : { projectId: p.id });
  };

  /** Genera (o sirve del caché) un PDF y lo abre en el visor. */
  const openPdfPreview = useCallback(
    async (
      key: string,
      title: string,
      url: string,
      filename: string,
      opts?: { force?: boolean; fromHistory?: boolean },
    ) => {
      const cached = !opts?.force && !opts?.fromHistory ? cacheRef.current.get(key) : undefined;
      if (cached) {
        setPreview({
          key,
          title,
          filename,
          blob: cached.blob,
          blobUrl: cached.url,
          loading: false,
          error: null,
          generatedAt: cached.at,
        });
        return;
      }
      setBusyKey(key);
      setPreview({
        key,
        title,
        filename,
        blob: null,
        blobUrl: null,
        loading: true,
        error: null,
        generatedAt: null,
        fromHistory: opts?.fromHistory,
      });
      try {
        const response = await api.get(url, { responseType: 'blob' });
        const blob = response.data as Blob;
        const blobUrl = URL.createObjectURL(blob);
        const at = new Date();
        if (!opts?.fromHistory) {
          const prev = cacheRef.current.get(key);
          if (prev) URL.revokeObjectURL(prev.url);
          cacheRef.current.set(key, { blob, url: blobUrl, at });
        }
        setPreview({
          key,
          title,
          filename,
          blob,
          blobUrl,
          loading: false,
          error: null,
          generatedAt: at,
          fromHistory: opts?.fromHistory,
        });
        if (!opts?.fromHistory) fetchHistory(selectedProjectId);
      } catch (err) {
        setPreview({
          key,
          title,
          filename,
          blob: null,
          blobUrl: null,
          loading: false,
          error: await blobErrorMessage(err),
          generatedAt: null,
        });
      } finally {
        setBusyKey(null);
      }
    },
    [fetchHistory, selectedProjectId],
  );

  const openReport = useCallback(
    async (def: ReportDef) => {
      if (!selectedProject) return;
      const url = def.url(selectedProject.id, selectedProject.client?.id);
      const filename = def.filename(selectedProject.name);
      if (def.format === 'XLSX') {
        setBusyKey(def.key);
        try {
          await downloadFile(url, filename);
          toast.success('Descarga completada');
          fetchHistory(selectedProject.id);
        } catch (err) {
          toast.error(await blobErrorMessage(err, 'Error al descargar el archivo'));
        } finally {
          setBusyKey(null);
        }
        return;
      }
      await openPdfPreview(def.key, def.title, url, filename);
    },
    [selectedProject, openPdfPreview, fetchHistory],
  );

  /** Última emisión archivada del mismo tipo (capa 3: ver sin regenerar). */
  const historyHint = useMemo(() => {
    if (!preview) return null;
    const def = preview.key.startsWith('diag-') ? null : findDef(preview.key);
    if (!def?.historyType) return null;
    const last = history.find((h) => h.type === def.historyType);
    if (!last) return null;
    return {
      createdAt: last.createdAt,
      onViewLast: () =>
        openPdfPreview(
          preview.key,
          preview.title,
          `/reports/history/${last.id}/download`,
          last.fileName,
          { fromHistory: true },
        ),
    };
  }, [preview, history, openPdfPreview]);

  const regenerate = useCallback(() => {
    if (!preview || !selectedProject) return;
    if (preview.key.startsWith('diag-')) {
      const instId = preview.key.slice(5);
      openPdfPreview(
        preview.key,
        preview.title,
        `/reports/instances/${instId}/diagnosis.pdf`,
        preview.filename,
        { force: true },
      );
      return;
    }
    const def = findDef(preview.key);
    if (def)
      openPdfPreview(
        def.key,
        def.title,
        def.url(selectedProject.id, selectedProject.client?.id),
        def.filename(selectedProject.name),
        { force: true },
      );
  }, [preview, selectedProject, openPdfPreview]);

  // ── Consolidado multi-proyecto ──
  const [consolidatedIds, setConsolidatedIds] = useState<string[]>([]);
  const [generatingConsolidated, setGeneratingConsolidated] = useState(false);
  const toggleConsolidated = (id: string) =>
    setConsolidatedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= 20 ? prev : [...prev, id],
    );

  const generateConsolidated = async () => {
    if (consolidatedIds.length === 0 || generatingConsolidated) return;
    setGeneratingConsolidated(true);
    try {
      const stamp = new Date().toISOString().slice(0, 10);
      await downloadFilePost(
        '/reports/consolidated.pdf',
        { projectIds: consolidatedIds },
        `consolidado-${consolidatedIds.length}proyectos-${stamp}.pdf`,
      );
      toast.success('Reporte consolidado generado');
    } catch (err) {
      toast.error(await blobErrorMessage(err, 'Error al generar el reporte consolidado'));
    } finally {
      setGeneratingConsolidated(false);
    }
  };

  // ── Comparativo de portafolio (POST /reports/comparativo-portafolio.pdf, body { projectIds }) ──
  const [generatingComparativo, setGeneratingComparativo] = useState(false);
  const generateComparativo = async () => {
    if (consolidatedIds.length === 0 || generatingComparativo) return;
    setGeneratingComparativo(true);
    try {
      const stamp = new Date().toISOString().slice(0, 10);
      await downloadFilePost(
        '/reports/comparativo-portafolio.pdf',
        { projectIds: consolidatedIds },
        `comparativo-portafolio-${consolidatedIds.length}proyectos-${stamp}.pdf`,
      );
      toast.success('Comparativo de portafolio generado');
    } catch (err) {
      toast.error(await blobErrorMessage(err, 'Error al generar el comparativo de portafolio'));
    } finally {
      setGeneratingComparativo(false);
    }
  };

  return (
    <div className="flex h-[calc(100vh-7.5rem)] min-h-0 flex-col gap-4">
      <PageHead title="Reportes" sub="Vista previa y exportación de informes por proyecto" />

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[290px_1fr]">
        {/* Panel izquierdo */}
        <div
          className="hidden min-h-0 rounded-[var(--ds-radius-card,14px)] border bg-card p-3 lg:block"
          style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
        >
          <ProjectPicker
            projects={projects}
            loading={loadingProjects}
            error={projectsError}
            selectedId={selectedProjectId}
            onSelect={selectProject}
            hasMore={hasMoreProjects}
            loadingMore={loadingMoreProjects}
            onLoadMore={loadMoreProjects}
          />
        </div>

        {/* Selector móvil */}
        <div className="space-y-2 lg:hidden">
          <label htmlFor="reportes-proyecto-movil" className="sr-only">
            Proyecto
          </label>
          <select
            id="reportes-proyecto-movil"
            value={selectedProjectId}
            onChange={(e) => setSearchParams(e.target.value ? { projectId: e.target.value } : {})}
            className="w-full rounded-lg border bg-card px-3 py-2 text-[13px]"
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
          {hasMoreProjects && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full text-[12px]"
              disabled={loadingMoreProjects}
              onClick={loadMoreProjects}
            >
              {loadingMoreProjects
                ? 'Cargando…'
                : `Cargar más proyectos (${projects.length} cargados)`}
            </Button>
          )}
        </div>

        {/* Panel derecho */}
        <div className="min-h-0 overflow-y-auto pr-1">
          {preview ? (
            <div className="h-full min-h-[480px]">
              <ReportPreview
                state={preview}
                historyHint={historyHint}
                onRegenerate={regenerate}
                onClose={() => setPreview(null)}
              />
            </div>
          ) : !selectedProjectId ? (
            <div
              className="flex h-full min-h-[320px] flex-col items-center justify-center rounded-[var(--ds-radius-card,14px)] border bg-card p-8 text-center"
              style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
            >
              <FileBarChart2 className="mb-3 size-9 text-[var(--ds-fg-subtle)]" />
              <h3 className="text-[15px] font-semibold text-[var(--ds-fg)]">
                Selecciona un proyecto
              </h3>
              <p className="mx-auto mt-2 max-w-md text-[12.5px] text-[var(--ds-fg-muted)]">
                Elige un proyecto a la izquierda para previsualizar y exportar sus reportes:
                estadísticos con gráficas, informes oficiales CGR, planillas y diagnósticos por
                cuestionario.
              </p>
            </div>
          ) : (
            <div className="space-y-6 pb-4">
              <ReportGallery
                role={role}
                hasClient={!!selectedProject?.client?.id}
                busyKey={busyKey}
                onOpen={openReport}
                instances={instances}
                loadingInstances={loadingInstances}
                onPreviewDiagnosis={(inst) =>
                  openPdfPreview(
                    `diag-${inst.id}`,
                    `Diagnóstico ${inst.template.formCode}`,
                    `/reports/instances/${inst.id}/diagnosis.pdf`,
                    `diagnostico-${inst.template.formCode}.pdf`,
                  )
                }
                onDownloadResponses={async (inst) => {
                  try {
                    await downloadFile(
                      `/reports/instances/${inst.id}/responses.xlsx`,
                      `respuestas-${inst.template.formCode}.xlsx`,
                    );
                    toast.success('Descarga completada');
                  } catch (err) {
                    toast.error(await blobErrorMessage(err, 'Error al descargar respuestas'));
                  }
                }}
              />

              {/* Historial (no disponible para CONSULTOR) */}
              {canHistory && (
                <div>
                  <div className="mb-2.5 flex items-center gap-2">
                    <Clock className="size-4 text-[var(--ds-fg-muted)]" />
                    <h3 className="text-[12.5px] font-semibold uppercase tracking-[0.04em] text-[var(--ds-fg-muted)]">
                      Historial de informes emitidos
                    </h3>
                  </div>
                  <div
                    className="overflow-hidden rounded-xl border bg-card"
                    style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
                  >
                    {loadingHistory ? (
                      <div className="flex justify-center py-6">
                        <LoadingSpinner size="sm" />
                      </div>
                    ) : history.length === 0 ? (
                      <p className="py-5 text-center text-[12.5px] text-[var(--ds-fg-muted)]">
                        Aún no se ha generado ningún informe para este proyecto.
                      </p>
                    ) : (
                      <ul className="divide-y" style={{ borderColor: 'var(--ds-border)' }}>
                        {history.map((r) => (
                          <li
                            key={r.id}
                            className="flex items-center justify-between gap-4 px-4 py-2.5"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-[12.5px] font-medium text-[var(--ds-fg)]">
                                  {REPORT_TYPE_LABEL[r.type] ?? r.type}
                                </span>
                                <span
                                  className="rounded-full px-1.5 py-0.5 text-[9.5px] font-medium uppercase"
                                  style={{
                                    background: 'var(--ds-bg-sunken)',
                                    color: 'var(--ds-fg-muted)',
                                  }}
                                >
                                  {r.format}
                                </span>
                              </div>
                              <div className="mt-0.5 text-[11px] text-[var(--ds-fg-muted)]">
                                {new Date(r.createdAt).toLocaleString('es-BO')} ·{' '}
                                {(r.sizeBytes / 1024).toFixed(0)} KB · sha256{' '}
                                <span className="font-mono">{r.checksum.slice(0, 12)}…</span>
                              </div>
                            </div>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 shrink-0 gap-1.5 text-[11.5px]"
                              aria-label={`Descargar ${r.fileName}`}
                              onClick={() =>
                                downloadFile(`/reports/history/${r.id}/download`, r.fileName).catch(
                                  async (err) =>
                                    toast.error(
                                      await blobErrorMessage(err, 'Error al descargar el informe'),
                                    ),
                                )
                              }
                            >
                              <FileDown className="size-3" /> Descargar
                            </Button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}

              {/* Consolidado / comparativo multi-proyecto (ADMIN/GERENTE) */}
              {canPortfolio && (
                <div>
                  <div className="mb-2.5 flex items-center gap-2">
                    <Layers className="size-4 text-[var(--ds-fg-muted)]" />
                    <h3 className="text-[12.5px] font-semibold uppercase tracking-[0.04em] text-[var(--ds-fg-muted)]">
                      Consolidado multi-proyecto
                    </h3>
                  </div>
                  <div
                    className="rounded-xl border bg-card p-4"
                    style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
                  >
                    <p className="text-[12px] text-[var(--ds-fg-muted)]">
                      Selecciona hasta 20 proyectos para un PDF agregado (componentes, riesgos y
                      KRIs) o un comparativo de portafolio lado a lado.
                    </p>
                    <div
                      className="mt-3 max-h-[200px] overflow-y-auto rounded-lg border"
                      style={{ borderColor: 'var(--ds-border)' }}
                    >
                      {projects.map((p) => {
                        const checked = consolidatedIds.includes(p.id);
                        const disabled = !checked && consolidatedIds.length >= 20;
                        return (
                          <label
                            key={p.id}
                            className={`flex items-center gap-3 border-b px-3 py-2 text-[12.5px] last:border-0 ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:bg-[var(--ds-hover)]'}`}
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
                              <div className="truncate font-medium text-[var(--ds-fg)]">
                                {p.name}
                              </div>
                              <div className="truncate text-[11px] text-[var(--ds-fg-muted)]">
                                {p.client?.businessName ?? '—'}
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-3">
                      <span className="text-[11.5px] text-[var(--ds-fg-muted)]">
                        {consolidatedIds.length} de {Math.min(projects.length, 20)} seleccionados
                      </span>
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button
                          variant="outline"
                          disabled={consolidatedIds.length === 0 || generatingComparativo}
                          onClick={generateComparativo}
                        >
                          {generatingComparativo ? (
                            <Loader2 className="mr-2 size-4 animate-spin" />
                          ) : (
                            <GitCompareArrows className="mr-2 size-4" />
                          )}
                          Comparativo de portafolio
                        </Button>
                        <Button
                          disabled={consolidatedIds.length === 0 || generatingConsolidated}
                          onClick={generateConsolidated}
                          className="hover:opacity-90"
                          style={{ background: 'var(--ds-primary)', color: 'white' }}
                        >
                          {generatingConsolidated ? (
                            <Loader2 className="mr-2 size-4 animate-spin" />
                          ) : (
                            <Layers className="mr-2 size-4" />
                          )}
                          Generar PDF consolidado
                        </Button>
                      </div>
                    </div>
                    {hasMoreProjects && (
                      <button
                        type="button"
                        onClick={loadMoreProjects}
                        disabled={loadingMoreProjects}
                        className="mt-2 text-[11.5px] font-medium text-[var(--ds-primary)] hover:underline disabled:opacity-50"
                      >
                        {loadingMoreProjects ? 'Cargando…' : 'Cargar más proyectos'}
                      </button>
                    )}
                  </div>
                </div>
              )}

              <QualityChecklist storageKey={selectedProjectId} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function findDef(key: string): ReportDef | undefined {
  return REPORT_CATALOG.find((d) => d.key === key);
}

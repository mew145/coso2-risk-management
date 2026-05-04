import { useCallback, useEffect, useState } from 'react';
import { FileDown, FileSpreadsheet, FileText, Loader2 } from 'lucide-react';
import { api } from '@lib/api';
import { downloadFile } from '@lib/download';
import { Button } from '@components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@components/ui/card';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import type { ApiResponse, AuditProject, PaginatedResult, QuestionnaireInstanceSummary } from '../../types/index.js';

type DownloadKey = `pdf-${string}` | `resp-${string}` | 'risks';

const APPROVAL_LABELS: Record<string, string> = {
  EN_PROGRESO: 'En progreso',
  PENDIENTE_REVISION: 'Pend. revisión',
  OBSERVADO: 'Observado',
  PENDIENTE_APROBACION: 'Pend. aprobación',
  APROBADO: 'Aprobado',
};

const APPROVAL_COLORS: Record<string, string> = {
  EN_PROGRESO: 'bg-blue-100 text-blue-700',
  PENDIENTE_REVISION: 'bg-amber-100 text-amber-700',
  OBSERVADO: 'bg-orange-100 text-orange-700',
  PENDIENTE_APROBACION: 'bg-purple-100 text-purple-700',
  APROBADO: 'bg-emerald-100 text-emerald-700',
};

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

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get<ApiResponse<PaginatedResult<AuditProject>>>(
          '/projects?limit=100',
        );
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
      } catch {
        setDownloadError('Error al descargar el archivo. Intente nuevamente.');
      } finally {
        setDownloading(null);
      }
    },
    [downloading],
  );

  const selectedProject = projects.find((p) => p.id === selectedProjectId) ?? null;

  return (
    <div className="flex flex-col gap-6 p-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="flex size-10 items-center justify-center rounded-lg bg-[#1B3A5C]">
          <FileText className="size-5 text-white" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-[#1B3A5C]">Reportes</h1>
          <p className="text-sm text-muted-foreground">
            Exportar diagnósticos, respuestas y registros de riesgos por proyecto
          </p>
        </div>
      </div>

      {/* Project selector */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Seleccionar proyecto</CardTitle>
        </CardHeader>
        <CardContent>
          {loadingProjects ? (
            <LoadingSpinner size="sm" />
          ) : projectsError ? (
            <ErrorMessage message={projectsError} />
          ) : (
            <select
              value={selectedProjectId}
              onChange={handleProjectChange}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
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
        </CardContent>
      </Card>

      {downloadError && (
        <div className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-700 border border-red-200">
          {downloadError}
        </div>
      )}

      {selectedProjectId && (
        <>
          {/* Instances section */}
          <Card>
            <CardHeader className="rounded-t-lg bg-[#1B3A5C] py-4">
              <CardTitle className="flex items-center gap-2 text-base text-white">
                <FileDown className="size-4" />
                Diagnósticos e Instancias
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {loadingInstances ? (
                <div className="flex items-center justify-center py-10">
                  <LoadingSpinner size="sm" />
                </div>
              ) : instancesError ? (
                <div className="p-4">
                  <ErrorMessage message={instancesError} />
                </div>
              ) : instances.length === 0 ? (
                <div className="py-10 text-center text-sm text-muted-foreground">
                  No hay instancias de cuestionario para este proyecto.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/40">
                        <th className="px-4 py-3 text-left font-medium text-muted-foreground">
                          Cuestionario
                        </th>
                        <th className="px-4 py-3 text-left font-medium text-muted-foreground">
                          Estado
                        </th>
                        <th className="px-4 py-3 text-left font-medium text-muted-foreground">
                          Progreso
                        </th>
                        <th className="px-4 py-3 text-right font-medium text-muted-foreground">
                          Descargar
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {instances.map((inst) => {
                        const pdfKey: DownloadKey = `pdf-${inst.id}`;
                        const respKey: DownloadKey = `resp-${inst.id}`;
                        const pct =
                          inst.progress.total > 0
                            ? Math.round((inst.progress.answered / inst.progress.total) * 100)
                            : 0;
                        return (
                          <tr key={inst.id} className="hover:bg-muted/30 transition-colors">
                            <td className="px-4 py-3">
                              <div className="font-medium">{inst.template.name}</div>
                              <div className="text-xs text-muted-foreground">
                                {inst.template.formCode}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${APPROVAL_COLORS[inst.status] ?? 'bg-gray-100 text-gray-600'}`}
                              >
                                {APPROVAL_LABELS[inst.status] ?? inst.status}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                <div className="h-1.5 w-20 rounded-full bg-muted overflow-hidden">
                                  <div
                                    className="h-1.5 rounded-full bg-[#E8A838]"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                                <span className="text-xs text-muted-foreground">
                                  {inst.progress.answered}/{inst.progress.total}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center justify-end gap-2">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={downloading !== null}
                                  onClick={() =>
                                    handleDownload(
                                      pdfKey,
                                      `/reports/instances/${inst.id}/diagnosis.pdf`,
                                      `diagnostico-${inst.template.formCode}.pdf`,
                                    )
                                  }
                                  title="Diagnóstico PDF"
                                >
                                  {downloading === pdfKey ? (
                                    <Loader2 className="size-3.5 animate-spin" />
                                  ) : (
                                    <FileDown className="size-3.5" />
                                  )}
                                  <span className="ml-1.5 hidden sm:inline">PDF</span>
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={downloading !== null}
                                  onClick={() =>
                                    handleDownload(
                                      respKey,
                                      `/reports/instances/${inst.id}/responses.xlsx`,
                                      `respuestas-${inst.template.formCode}.xlsx`,
                                    )
                                  }
                                  title="Respuestas Excel"
                                >
                                  {downloading === respKey ? (
                                    <Loader2 className="size-3.5 animate-spin" />
                                  ) : (
                                    <FileSpreadsheet className="size-3.5" />
                                  )}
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
            </CardContent>
          </Card>

          {/* Risks section */}
          <Card>
            <CardHeader className="rounded-t-lg bg-[#1B3A5C] py-4">
              <CardTitle className="flex items-center gap-2 text-base text-white">
                <FileSpreadsheet className="size-4" />
                Riesgos del Proyecto
              </CardTitle>
            </CardHeader>
            <CardContent className="flex items-center justify-between gap-4 py-5">
              <div>
                <p className="text-sm font-medium">
                  {selectedProject?.name ?? 'Proyecto seleccionado'}
                </p>
                <p className="text-xs text-muted-foreground">
                  Exporta todos los riesgos registrados con su nivel, categoría y planes de
                  mitigación.
                </p>
              </div>
              <Button
                disabled={downloading !== null}
                onClick={() =>
                  handleDownload(
                    'risks',
                    `/reports/projects/${selectedProjectId}/risks.xlsx`,
                    `riesgos-${selectedProject?.name ?? selectedProjectId}.xlsx`,
                  )
                }
                className="shrink-0 bg-[#E8A838] text-white hover:bg-[#d4962e]"
              >
                {downloading === 'risks' ? (
                  <Loader2 className="mr-2 size-4 animate-spin" />
                ) : (
                  <FileSpreadsheet className="mr-2 size-4" />
                )}
                Exportar riesgos
              </Button>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

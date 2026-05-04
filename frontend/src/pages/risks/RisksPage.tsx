import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Loader2, Plus, Search, Pencil, Trash2, X, Eye, LayoutGrid, FileSpreadsheet } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '@lib/api';
import { downloadFile } from '@lib/download';
import { useAuthStore } from '@stores/authStore';
import { Button } from '@components/ui/button';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import { Card, CardContent } from '@components/ui/card';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import { RiskMatrix } from './RiskMatrix';
import type {
  ApiResponse,
  PaginatedResult,
  Risk,
  RiskLevel,
  RiskStatus,
  RiskMatrix as RiskMatrixData,
  AuditProject,
  QuestionnaireTemplateSummary,
  ComponentNode,
  QuestionnaireTemplateDetail,
} from '../../types/index.js';

const RISK_LEVELS: RiskLevel[] = ['BAJO', 'MEDIO', 'ALTO', 'CRITICO'];
const RISK_STATUSES: RiskStatus[] = ['ABIERTO', 'EN_MITIGACION', 'CERRADO'];

const LEVEL_COLORS: Record<RiskLevel, string> = {
  BAJO: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200',
  MEDIO: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-200',
  ALTO: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200',
  CRITICO: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200',
};

const STATUS_LABELS: Record<RiskStatus, string> = {
  ABIERTO: 'Abierto',
  EN_MITIGACION: 'En mitigación',
  CERRADO: 'Cerrado',
};

const riskSchema = z.object({
  projectId: z.string().uuid('Seleccione un proyecto'),
  componentId: z.string().uuid('Seleccione un componente'),
  description: z.string().min(5, 'Mínimo 5 caracteres').max(2000),
  probability: z.string().regex(/^[1-5]$/, 'Valor entre 1 y 5'),
  impact: z.string().regex(/^[1-5]$/, 'Valor entre 1 y 5'),
  category: z.string().max(100).optional().or(z.literal('')),
  status: z.enum(['ABIERTO', 'EN_MITIGACION', 'CERRADO']).optional(),
});
type RiskInput = z.infer<typeof riskSchema>;

export function RiskLevelBadge({ level }: { level: RiskLevel }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${LEVEL_COLORS[level]}`}>
      {level}
    </span>
  );
}

export default function RisksPage() {
  const { user } = useAuthStore();
  const canManage = user?.role === 'ADMIN' || user?.role === 'GERENTE';
  const navigate = useNavigate();

  const [risks, setRisks] = useState<Risk[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const [currentPage, setCurrentPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  const [levelFilter, setLevelFilter] = useState<RiskLevel | ''>('');
  const [statusFilter, setStatusFilter] = useState<RiskStatus | ''>('');

  const [projects, setProjects] = useState<AuditProject[]>([]);
  const [matrix, setMatrix] = useState<RiskMatrixData | null>(null);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingRisk, setEditingRisk] = useState<Risk | null>(null);
  const [deletingRisk, setDeletingRisk] = useState<Risk | null>(null);
  const [exporting, setExporting] = useState(false);

  const PAGE_SIZE = 25;

  // Load project list once (for filter dropdown)
  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get<ApiResponse<PaginatedResult<AuditProject>>>('/projects?limit=100');
        if (data.success && data.data) setProjects(data.data.items);
      } catch {
        // ignore — filter just won't populate
      }
    })();
  }, []);

  const fetchRisks = useCallback(async (cursor?: string) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (cursor) params.set('cursor', cursor);
      params.set('limit', String(PAGE_SIZE));
      if (search.trim()) params.set('search', search.trim());
      if (projectFilter) params.set('projectId', projectFilter);
      if (levelFilter) params.set('riskLevel', levelFilter);
      if (statusFilter) params.set('status', statusFilter);

      const { data } = await api.get<ApiResponse<PaginatedResult<Risk>>>(`/risks?${params}`);
      if (data.success && data.data) {
        setRisks(data.data.items);
        setTotalCount(data.data.totalCount);
        setNextCursor(data.data.nextCursor);
      }
    } catch {
      setError('Error al cargar los riesgos');
    } finally {
      setLoading(false);
    }
  }, [search, projectFilter, levelFilter, statusFilter]);

  useEffect(() => {
    setCursors([undefined]);
    setCurrentPage(0);
    fetchRisks();
  }, [fetchRisks]);

  // Matrix — only loads when a project is selected
  useEffect(() => {
    if (!projectFilter) {
      setMatrix(null);
      return;
    }
    (async () => {
      try {
        const { data } = await api.get<ApiResponse<RiskMatrixData>>(
          `/risks/matrix?projectId=${projectFilter}`,
        );
        if (data.success && data.data) setMatrix(data.data);
      } catch {
        setMatrix(null);
      }
    })();
  }, [projectFilter, risks]);

  const goNextPage = () => {
    if (!nextCursor) return;
    const newCursors = [...cursors];
    if (!newCursors[currentPage + 1]) newCursors[currentPage + 1] = nextCursor;
    setCursors(newCursors);
    setCurrentPage((p) => p + 1);
    fetchRisks(nextCursor);
  };

  const goPrevPage = () => {
    if (currentPage === 0) return;
    const prev = currentPage - 1;
    setCurrentPage(prev);
    fetchRisks(cursors[prev]);
  };

  const handleDelete = async () => {
    if (!deletingRisk) return;
    try {
      await api.delete(`/risks/${deletingRisk.id}`);
      setDeletingRisk(null);
      fetchRisks(cursors[currentPage]);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Error al eliminar el riesgo';
      setError(msg);
      setDeletingRisk(null);
    }
  };

  const handleExport = async () => {
    if (!projectFilter) return;
    setExporting(true);
    setError(null);
    try {
      await downloadFile(`/reports/projects/${projectFilter}/risks.xlsx`, `riesgos-${projectFilter}.xlsx`);
    } catch (err: unknown) {
      const resp = (err as { response?: { data?: { message?: string } } })?.response?.data;
      setError(resp?.message ?? 'Error al exportar los riesgos');
    } finally {
      setExporting(false);
    }
  };

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);
  const selectedProject = projects.find((p) => p.id === projectFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Riesgos</h1>
          <p className="text-sm text-muted-foreground">
            Registro y seguimiento de riesgos identificados ({totalCount} total)
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {projectFilter && (
            <Button
              onClick={handleExport}
              disabled={exporting}
              className="bg-[#E8A838] text-white hover:bg-[#E8A838]/90"
              size="lg"
              title={selectedProject ? `Exportar riesgos de ${selectedProject.name}` : 'Exportar'}
            >
              {exporting ? <Loader2 className="size-4 animate-spin" /> : <FileSpreadsheet className="size-4" />}
              Exportar Matriz
            </Button>
          )}
          {canManage && (
            <Button
              onClick={() => setShowCreateModal(true)}
              className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90"
              size="lg"
            >
              <Plus className="size-4" />
              Nuevo Riesgo
            </Button>
          )}
        </div>
      </div>

      {/* Filtros */}
      <Card>
        <CardContent className="pt-6">
          <div className="grid gap-3 lg:grid-cols-4">
            <div>
              <Label htmlFor="search">Buscar</Label>
              <div className="relative mt-1">
                <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="search"
                  placeholder="Descripción o categoría..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9"
                />
              </div>
            </div>
            <div>
              <Label htmlFor="project">Proyecto</Label>
              <select
                id="project"
                value={projectFilter}
                onChange={(e) => setProjectFilter(e.target.value)}
                className="mt-1 flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm shadow-xs dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
              >
                <option value="">Todos los proyectos</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="level">Nivel</Label>
              <select
                id="level"
                value={levelFilter}
                onChange={(e) => setLevelFilter(e.target.value as RiskLevel | '')}
                className="mt-1 flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm shadow-xs dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
              >
                <option value="">Todos los niveles</option>
                {RISK_LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
            <div>
              <Label htmlFor="status">Estado</Label>
              <select
                id="status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as RiskStatus | '')}
                className="mt-1 flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm shadow-xs dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
              >
                <option value="">Todos los estados</option>
                {RISK_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Matriz (solo cuando hay proyecto filtrado) */}
      {projectFilter && matrix && (
        <Card>
          <CardContent className="pt-6">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
              <LayoutGrid className="size-4" />
              Matriz de riesgos — {matrix.projectName}
            </div>
            <RiskMatrix cells={matrix.cells} />
          </CardContent>
        </Card>
      )}

      {error && <ErrorMessage message={error} />}

      {/* Tabla */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <LoadingSpinner size="lg" />
            </div>
          ) : risks.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground">
              No se encontraron riesgos
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="px-4 py-3 text-left font-medium text-muted-foreground">Descripción</th>
                    <th className="px-4 py-3 text-left font-medium text-muted-foreground">Proyecto</th>
                    <th className="px-4 py-3 text-left font-medium text-muted-foreground">Componente</th>
                    <th className="px-4 py-3 text-center font-medium text-muted-foreground">P × I</th>
                    <th className="px-4 py-3 text-left font-medium text-muted-foreground">Nivel</th>
                    <th className="px-4 py-3 text-left font-medium text-muted-foreground">Estado</th>
                    <th className="px-4 py-3 text-right font-medium text-muted-foreground">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {risks.map((r) => (
                    <tr key={r.id} className="border-b last:border-b-0 hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3 font-medium text-foreground max-w-md truncate" title={r.description}>
                        {r.description}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{r.project?.name ?? '—'}</td>
                      <td className="px-4 py-3 text-muted-foreground">{r.component?.name ?? '—'}</td>
                      <td className="px-4 py-3 text-center text-muted-foreground">
                        {r.probability} × {r.impact}
                      </td>
                      <td className="px-4 py-3"><RiskLevelBadge level={r.riskLevel} /></td>
                      <td className="px-4 py-3 text-muted-foreground">{STATUS_LABELS[r.status] ?? r.status}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            title="Ver detalle"
                            onClick={() => navigate(`/risks/${r.id}`)}
                          >
                            <Eye className="size-4" />
                          </Button>
                          {canManage && (
                            <>
                              <Button variant="ghost" size="icon-sm" title="Editar" onClick={() => setEditingRisk(r)}>
                                <Pencil className="size-4" />
                              </Button>
                              <Button variant="ghost" size="icon-sm" title="Eliminar" onClick={() => setDeletingRisk(r)}>
                                <Trash2 className="size-4 text-red-500" />
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {totalCount > 0 && (
            <div className="flex items-center justify-between border-t px-4 py-3">
              <span className="text-sm text-muted-foreground">
                Página {currentPage + 1} de {totalPages || 1}
              </span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={goPrevPage} disabled={currentPage === 0}>
                  Anterior
                </Button>
                <Button variant="outline" size="sm" onClick={goNextPage} disabled={!nextCursor}>
                  Siguiente
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {showCreateModal && (
        <RiskFormModal
          projects={projects}
          onClose={() => setShowCreateModal(false)}
          onSuccess={() => {
            setShowCreateModal(false);
            setCursors([undefined]);
            setCurrentPage(0);
            fetchRisks();
          }}
        />
      )}
      {editingRisk && (
        <RiskFormModal
          projects={projects}
          risk={editingRisk}
          onClose={() => setEditingRisk(null)}
          onSuccess={() => {
            setEditingRisk(null);
            fetchRisks(cursors[currentPage]);
          }}
        />
      )}
      {deletingRisk && (
        <ConfirmModal
          title="Eliminar riesgo"
          message={`¿Está seguro de eliminar este riesgo? Esta acción no se puede deshacer.`}
          confirmLabel="Eliminar"
          onConfirm={handleDelete}
          onCancel={() => setDeletingRisk(null)}
        />
      )}
    </div>
  );
}

function RiskFormModal({
  risk,
  projects,
  onClose,
  onSuccess,
}: {
  risk?: Risk;
  projects: AuditProject[];
  onClose: () => void;
  onSuccess: () => void;
}) {
  const isEdit = !!risk;
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [components, setComponents] = useState<{ id: string; name: string }[]>([]);
  const [loadingComponents, setLoadingComponents] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<RiskInput>({
    resolver: zodResolver(riskSchema),
    defaultValues: risk
      ? {
          projectId: risk.projectId,
          componentId: risk.componentId,
          description: risk.description,
          probability: String(risk.probability),
          impact: String(risk.impact),
          category: risk.category ?? '',
          status: risk.status,
        }
      : { probability: '3', impact: '3', status: 'ABIERTO' },
  });

  const projectId = watch('projectId');
  const probability = Number(watch('probability') ?? 3);
  const impact = Number(watch('impact') ?? 3);

  // Load components (from any active template — the Component model is shared)
  useEffect(() => {
    (async () => {
      setLoadingComponents(true);
      try {
        const { data } = await api.get<ApiResponse<PaginatedResult<QuestionnaireTemplateSummary>>>(
          '/questionnaires?limit=10',
        );
        if (data.success && data.data && data.data.items.length > 0) {
          const firstCode = data.data.items[0]?.formCode;
          if (!firstCode) return;
          const { data: detail } = await api.get<ApiResponse<QuestionnaireTemplateDetail>>(
            `/questionnaires/${firstCode}`,
          );
          if (detail.success && detail.data) {
            const comps: ComponentNode[] = detail.data.components;
            setComponents(comps.map((c) => ({ id: c.id, name: c.name })));
          }
        }
      } catch {
        // silent
      } finally {
        setLoadingComponents(false);
      }
    })();
  }, []);

  // Preselect project when only one
  useEffect(() => {
    if (!risk && !projectId && projects.length === 1 && projects[0]) {
      setValue('projectId', projects[0].id);
    }
  }, [projects, risk, projectId, setValue]);

  const previewLevel =
    probability * impact >= 20 ? 'CRITICO'
    : probability * impact >= 12 ? 'ALTO'
    : probability * impact >= 6 ? 'MEDIO'
    : 'BAJO';

  const onSubmit = async (dto: RiskInput) => {
    setSubmitting(true);
    setApiError(null);
    try {
      const payload = {
        projectId: dto.projectId,
        componentId: dto.componentId,
        description: dto.description,
        probability: Number(dto.probability),
        impact: Number(dto.impact),
        category: dto.category?.trim() || undefined,
        status: dto.status,
      };
      if (isEdit) {
        const { projectId: _pid, ...updatePayload } = payload;
        void _pid;
        await api.put(`/risks/${risk.id}`, updatePayload);
      } else {
        await api.post('/risks', payload);
      }
      onSuccess();
    } catch (err: unknown) {
      const resp = (err as { response?: { data?: { message?: string; errors?: { field?: string; message: string }[] } } })?.response?.data;
      const fieldErrors = resp?.errors;
      if (fieldErrors && fieldErrors.length > 0) {
        setApiError(fieldErrors.map((e) => e.field ? `${e.field}: ${e.message}` : e.message).join(', '));
      } else {
        setApiError(resp?.message ?? 'Error al guardar el riesgo');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalBackdrop onClose={onClose}>
      <div className="w-full max-w-2xl rounded-xl border bg-card p-6 shadow-lg max-h-[90vh] overflow-y-auto">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-foreground">
            {isEdit ? 'Editar Riesgo' : 'Nuevo Riesgo'}
          </h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground" aria-label="Cerrar">
            <X className="size-5" />
          </button>
        </div>

        {apiError && <ErrorMessage message={apiError} className="mb-4" />}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="projectId">Proyecto *</Label>
              <select
                id="projectId"
                {...register('projectId')}
                disabled={isEdit}
                className="mt-1 flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm shadow-xs disabled:opacity-60 dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
              >
                <option value="">Seleccione...</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              {errors.projectId && <p className="mt-1 text-xs text-red-600">{errors.projectId.message}</p>}
            </div>

            <div>
              <Label htmlFor="componentId">Componente COSO *</Label>
              <select
                id="componentId"
                {...register('componentId')}
                className="mt-1 flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm shadow-xs dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
              >
                <option value="">{loadingComponents ? 'Cargando...' : 'Seleccione...'}</option>
                {components.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              {errors.componentId && <p className="mt-1 text-xs text-red-600">{errors.componentId.message}</p>}
            </div>
          </div>

          <div>
            <Label htmlFor="description">Descripción del riesgo *</Label>
            <textarea
              id="description"
              {...register('description')}
              rows={3}
              className="mt-1 flex w-full rounded-md border border-input bg-white px-3 py-2 text-sm shadow-xs resize-none dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
              placeholder="Describa el riesgo identificado..."
            />
            {errors.description && <p className="mt-1 text-xs text-red-600">{errors.description.message}</p>}
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <Label htmlFor="probability">Probabilidad (1-5) *</Label>
              <select id="probability" {...register('probability')} className="mt-1 flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm shadow-xs dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100">
                {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
            <div>
              <Label htmlFor="impact">Impacto (1-5) *</Label>
              <select id="impact" {...register('impact')} className="mt-1 flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm shadow-xs dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100">
                {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
            <div>
              <Label>Nivel calculado</Label>
              <div className="mt-1 flex h-9 items-center rounded-md border border-input px-3 bg-muted/30">
                <RiskLevelBadge level={previewLevel as RiskLevel} />
                <span className="ml-2 text-xs text-muted-foreground">({probability * impact})</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="category">Categoría</Label>
              <Input id="category" {...register('category')} className="mt-1" placeholder="Operativo, Financiero, TI..." />
            </div>
            <div>
              <Label htmlFor="status">Estado</Label>
              <select id="status" {...register('status')} className="mt-1 flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm shadow-xs dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100">
                {RISK_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={submitting} className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90">
              {submitting && <Loader2 className="size-4 animate-spin" />}
              {isEdit ? 'Guardar Cambios' : 'Crear Riesgo'}
            </Button>
          </div>
        </form>
      </div>
    </ModalBackdrop>
  );
}

function ConfirmModal({
  title,
  message,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const handleConfirm = async () => {
    setLoading(true);
    await onConfirm();
    setLoading(false);
  };
  return (
    <ModalBackdrop onClose={onCancel}>
      <div className="w-full max-w-md rounded-xl border bg-card p-6 shadow-lg">
        <h2 className="text-lg font-semibold text-foreground">{title}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{message}</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="outline" onClick={onCancel}>Cancelar</Button>
          <Button variant="destructive" onClick={handleConfirm} disabled={loading}>
            {loading && <Loader2 className="size-4 animate-spin" />}
            {confirmLabel}
          </Button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

function ModalBackdrop({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      role="dialog"
      aria-modal="true"
    >
      {children}
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Loader2, Plus, Search, Pencil, Trash2, X, Eye } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '@lib/api';
import { useAuthStore } from '@stores/authStore';
import { Button } from '@components/ui/button';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import { Card, CardContent } from '@components/ui/card';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import { KRIStatusBadge } from './KRIStatusBadge';
import type {
  ApiResponse,
  PaginatedResult,
  KRI,
  KRIStatus,
  KRIFrequency,
  AuditProject,
  QuestionnaireTemplateSummary,
  QuestionnaireTemplateDetail,
  ComponentNode,
} from '../../types/index.js';

const FREQUENCIES: KRIFrequency[] = ['DIARIA', 'SEMANAL', 'MENSUAL', 'TRIMESTRAL', 'ANUAL'];
const FREQ_LABELS: Record<KRIFrequency, string> = {
  DIARIA: 'Diaria',
  SEMANAL: 'Semanal',
  MENSUAL: 'Mensual',
  TRIMESTRAL: 'Trimestral',
  ANUAL: 'Anual',
};
const STATUSES: KRIStatus[] = ['GREEN', 'YELLOW', 'RED'];

const kriSchema = z
  .object({
    projectId: z.string().uuid('Seleccione un proyecto'),
    componentId: z.string().uuid('Seleccione un componente'),
    name: z.string().min(1, 'El nombre es requerido').max(200),
    description: z.string().max(1000).optional().or(z.literal('')),
    formula: z.string().min(1, 'La fórmula es requerida').max(500),
    unit: z.string().max(50).optional().or(z.literal('')),
    frequency: z.enum(['DIARIA', 'SEMANAL', 'MENSUAL', 'TRIMESTRAL', 'ANUAL']),
    greenMax: z.string().regex(/^-?\d+(\.\d+)?$/, 'Número inválido'),
    yellowMax: z.string().regex(/^-?\d+(\.\d+)?$/, 'Número inválido'),
    isActive: z.boolean().optional(),
  })
  .refine((d) => Number(d.greenMax) < Number(d.yellowMax), {
    message: 'greenMax debe ser menor que yellowMax',
    path: ['greenMax'],
  });
type KRIInput = z.infer<typeof kriSchema>;

export default function KRIsPage() {
  const { user } = useAuthStore();
  const canManage = user?.role === 'ADMIN' || user?.role === 'GERENTE';
  const navigate = useNavigate();

  const [kris, setKris] = useState<KRI[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const [currentPage, setCurrentPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<KRIStatus | ''>('');
  const [activeFilter, setActiveFilter] = useState<'' | 'true' | 'false'>('');

  const [projects, setProjects] = useState<AuditProject[]>([]);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingKri, setEditingKri] = useState<KRI | null>(null);
  const [deletingKri, setDeletingKri] = useState<KRI | null>(null);

  const PAGE_SIZE = 25;

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get<ApiResponse<PaginatedResult<AuditProject>>>('/projects?limit=100');
        if (data.success && data.data) setProjects(data.data.items);
      } catch {
        // ignore
      }
    })();
  }, []);

  const fetchKris = useCallback(
    async (cursor?: string) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (cursor) params.set('cursor', cursor);
        params.set('limit', String(PAGE_SIZE));
        if (search.trim()) params.set('search', search.trim());
        if (projectFilter) params.set('projectId', projectFilter);
        if (statusFilter) params.set('status', statusFilter);
        if (activeFilter) params.set('isActive', activeFilter);

        const { data } = await api.get<ApiResponse<PaginatedResult<KRI>>>(`/kri?${params}`);
        if (data.success && data.data) {
          setKris(data.data.items);
          setTotalCount(data.data.totalCount);
          setNextCursor(data.data.nextCursor);
        }
      } catch {
        setError('Error al cargar los KRIs');
      } finally {
        setLoading(false);
      }
    },
    [search, projectFilter, statusFilter, activeFilter],
  );

  useEffect(() => {
    setCursors([undefined]);
    setCurrentPage(0);
    fetchKris();
  }, [fetchKris]);

  const goNextPage = () => {
    if (!nextCursor) return;
    const newCursors = [...cursors];
    if (!newCursors[currentPage + 1]) newCursors[currentPage + 1] = nextCursor;
    setCursors(newCursors);
    setCurrentPage((p) => p + 1);
    fetchKris(nextCursor);
  };

  const goPrevPage = () => {
    if (currentPage === 0) return;
    const prev = currentPage - 1;
    setCurrentPage(prev);
    fetchKris(cursors[prev]);
  };

  const handleDelete = async () => {
    if (!deletingKri) return;
    try {
      await api.delete(`/kri/${deletingKri.id}`);
      setDeletingKri(null);
      fetchKris(cursors[currentPage]);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Error al eliminar el KRI';
      setError(msg);
      setDeletingKri(null);
    }
  };

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">KRI — Indicadores Clave de Riesgo</h1>
          <p className="text-sm text-muted-foreground">
            Monitoreo cuantitativo por proyecto ({totalCount} total)
          </p>
        </div>
        {canManage && (
          <Button
            onClick={() => setShowCreateModal(true)}
            className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90"
            size="lg"
          >
            <Plus className="size-4" />
            Nuevo KRI
          </Button>
        )}
      </div>

      <Card>
        <CardContent className="pt-6">
          <div className="grid gap-3 lg:grid-cols-4">
            <div>
              <Label htmlFor="search">Buscar</Label>
              <div className="relative mt-1">
                <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="search"
                  placeholder="Nombre o descripción..."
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
              <Label htmlFor="status">Status</Label>
              <select
                id="status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as KRIStatus | '')}
                className="mt-1 flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm shadow-xs dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
              >
                <option value="">Todos</option>
                {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <Label htmlFor="active">Activos</Label>
              <select
                id="active"
                value={activeFilter}
                onChange={(e) => setActiveFilter(e.target.value as '' | 'true' | 'false')}
                className="mt-1 flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm shadow-xs dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
              >
                <option value="">Todos</option>
                <option value="true">Solo activos</option>
                <option value="false">Solo inactivos</option>
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      {error && <ErrorMessage message={error} />}

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <LoadingSpinner size="lg" />
            </div>
          ) : kris.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground">
              No se encontraron KRIs
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="px-4 py-3 text-left font-medium text-muted-foreground">Nombre</th>
                    <th className="px-4 py-3 text-left font-medium text-muted-foreground">Proyecto</th>
                    <th className="px-4 py-3 text-left font-medium text-muted-foreground">Componente</th>
                    <th className="px-4 py-3 text-left font-medium text-muted-foreground">Frecuencia</th>
                    <th className="px-4 py-3 text-right font-medium text-muted-foreground">Último valor</th>
                    <th className="px-4 py-3 text-left font-medium text-muted-foreground">Status</th>
                    <th className="px-4 py-3 text-right font-medium text-muted-foreground">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {kris.map((k) => (
                    <tr key={k.id} className="border-b last:border-b-0 hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3 font-medium text-foreground">
                        <div>
                          {k.name}
                          {!k.isActive && (
                            <span className="ml-2 rounded bg-gray-200 px-1.5 py-0.5 text-xs text-gray-700 dark:bg-gray-700 dark:text-gray-200">
                              inactivo
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{k.project?.name ?? '—'}</td>
                      <td className="px-4 py-3 text-muted-foreground">{k.component?.name ?? '—'}</td>
                      <td className="px-4 py-3 text-muted-foreground">{FREQ_LABELS[k.frequency]}</td>
                      <td className="px-4 py-3 text-right text-foreground tabular-nums">
                        {k.latestMeasurement ? (
                          <>
                            {k.latestMeasurement.value}
                            {k.unit && <span className="ml-1 text-xs text-muted-foreground">{k.unit}</span>}
                          </>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {k.latestMeasurement ? (
                          <KRIStatusBadge status={k.latestMeasurement.status} />
                        ) : (
                          <span className="text-xs text-muted-foreground">Sin datos</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            title="Ver detalle"
                            onClick={() => navigate(`/kri/${k.id}`)}
                          >
                            <Eye className="size-4" />
                          </Button>
                          {canManage && (
                            <>
                              <Button variant="ghost" size="icon-sm" title="Editar" onClick={() => setEditingKri(k)}>
                                <Pencil className="size-4" />
                              </Button>
                              <Button variant="ghost" size="icon-sm" title="Eliminar" onClick={() => setDeletingKri(k)}>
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
        <KRIFormModal
          projects={projects}
          onClose={() => setShowCreateModal(false)}
          onSuccess={() => {
            setShowCreateModal(false);
            setCursors([undefined]);
            setCurrentPage(0);
            fetchKris();
          }}
        />
      )}
      {editingKri && (
        <KRIFormModal
          projects={projects}
          kri={editingKri}
          onClose={() => setEditingKri(null)}
          onSuccess={() => {
            setEditingKri(null);
            fetchKris(cursors[currentPage]);
          }}
        />
      )}
      {deletingKri && (
        <ConfirmModal
          title="Eliminar KRI"
          message={`¿Está seguro de eliminar "${deletingKri.name}"? Esta acción no se puede deshacer.`}
          confirmLabel="Eliminar"
          onConfirm={handleDelete}
          onCancel={() => setDeletingKri(null)}
        />
      )}
    </div>
  );
}

function KRIFormModal({
  kri,
  projects,
  onClose,
  onSuccess,
}: {
  kri?: KRI;
  projects: AuditProject[];
  onClose: () => void;
  onSuccess: () => void;
}) {
  const isEdit = !!kri;
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [components, setComponents] = useState<{ id: string; name: string }[]>([]);
  const [loadingComponents, setLoadingComponents] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<KRIInput>({
    resolver: zodResolver(kriSchema),
    defaultValues: kri
      ? {
          projectId: kri.projectId,
          componentId: kri.componentId,
          name: kri.name,
          description: kri.description ?? '',
          formula: kri.formula,
          unit: kri.unit ?? '',
          frequency: kri.frequency,
          greenMax: String(kri.greenMax),
          yellowMax: String(kri.yellowMax),
          isActive: kri.isActive,
        }
      : {
          frequency: 'MENSUAL',
          greenMax: '0',
          yellowMax: '100',
          isActive: true,
        },
  });

  const projectId = watch('projectId');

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

  useEffect(() => {
    if (!kri && !projectId && projects.length === 1 && projects[0]) {
      setValue('projectId', projects[0].id);
    }
  }, [projects, kri, projectId, setValue]);

  const onSubmit = async (dto: KRIInput) => {
    setSubmitting(true);
    setApiError(null);
    try {
      const payload = {
        projectId: dto.projectId,
        componentId: dto.componentId,
        name: dto.name,
        description: dto.description?.trim() || undefined,
        formula: dto.formula,
        unit: dto.unit?.trim() || undefined,
        frequency: dto.frequency,
        greenMax: Number(dto.greenMax),
        yellowMax: Number(dto.yellowMax),
      };
      if (isEdit) {
        const { projectId: _pid, ...updatePayload } = payload;
        void _pid;
        await api.put(`/kri/${kri.id}`, { ...updatePayload, isActive: dto.isActive });
      } else {
        await api.post('/kri', payload);
      }
      onSuccess();
    } catch (err: unknown) {
      const resp = (err as { response?: { data?: { message?: string; errors?: { field?: string; message: string }[] } } })?.response?.data;
      const fieldErrors = resp?.errors;
      if (fieldErrors && fieldErrors.length > 0) {
        setApiError(fieldErrors.map((e) => e.field ? `${e.field}: ${e.message}` : e.message).join(', '));
      } else {
        setApiError(resp?.message ?? 'Error al guardar el KRI');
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
            {isEdit ? 'Editar KRI' : 'Nuevo KRI'}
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
            <Label htmlFor="name">Nombre *</Label>
            <Input id="name" {...register('name')} className="mt-1" placeholder="Ej: Tasa de incidentes por mes" />
            {errors.name && <p className="mt-1 text-xs text-red-600">{errors.name.message}</p>}
          </div>

          <div>
            <Label htmlFor="description">Descripción</Label>
            <textarea
              id="description"
              {...register('description')}
              rows={2}
              className="mt-1 flex w-full rounded-md border border-input bg-white px-3 py-2 text-sm shadow-xs resize-none dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="formula">Fórmula *</Label>
              <Input
                id="formula"
                {...register('formula')}
                className="mt-1"
                placeholder="Ej: (incidentes / usuarios) * 100"
              />
              {errors.formula && <p className="mt-1 text-xs text-red-600">{errors.formula.message}</p>}
            </div>
            <div>
              <Label htmlFor="unit">Unidad</Label>
              <Input id="unit" {...register('unit')} className="mt-1" placeholder="%, horas, Bs..." />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <Label htmlFor="frequency">Frecuencia *</Label>
              <select
                id="frequency"
                {...register('frequency')}
                className="mt-1 flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm shadow-xs dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
              >
                {FREQUENCIES.map((f) => <option key={f} value={f}>{FREQ_LABELS[f]}</option>)}
              </select>
            </div>
            <div>
              <Label htmlFor="greenMax">Umbral verde (≤) *</Label>
              <Input id="greenMax" type="number" step="any" {...register('greenMax')} className="mt-1" />
              {errors.greenMax && <p className="mt-1 text-xs text-red-600">{errors.greenMax.message}</p>}
            </div>
            <div>
              <Label htmlFor="yellowMax">Umbral amarillo (≤) *</Label>
              <Input id="yellowMax" type="number" step="any" {...register('yellowMax')} className="mt-1" />
              {errors.yellowMax && <p className="mt-1 text-xs text-red-600">{errors.yellowMax.message}</p>}
            </div>
          </div>

          <p className="text-xs text-muted-foreground">
            Valor ≤ umbral verde → verde · valor ≤ umbral amarillo → amarillo · valor &gt; umbral amarillo → rojo
          </p>

          {isEdit && (
            <div className="flex items-center gap-2">
              <input
                id="isActive"
                type="checkbox"
                {...register('isActive')}
                className="size-4 rounded border-input"
              />
              <Label htmlFor="isActive" className="cursor-pointer">KRI activo</Label>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={submitting} className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90">
              {submitting && <Loader2 className="size-4 animate-spin" />}
              {isEdit ? 'Guardar Cambios' : 'Crear KRI'}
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

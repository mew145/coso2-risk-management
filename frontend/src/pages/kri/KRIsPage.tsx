import { ErrorMessage } from '@components/shared/ErrorMessage';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { Button } from '@components/ui/button';
import { FilterBar } from '@components/ui/FilterBar';
import { Input } from '@components/ui/input';
import { KpiCard } from '@components/ui/KpiCard';
import { KriGauge } from '@components/ui/KriGauge';
import { Label } from '@components/ui/label';
import { PageHead } from '@components/ui/PageHead';
import { zodResolver } from '@hookform/resolvers/zod';
import { useProjectComponents } from '@hooks/useProjectComponents';
import { api } from '@lib/api';
import { useAuthStore } from '@stores/authStore';
import { Eye, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import type {
  ApiResponse,
  AuditProject,
  KRI,
  KRIFrequency,
  KRIStatus,
  PaginatedResult,
} from '../../types/index.js';
import { KRIStatusBadge } from './KRIStatusBadge';

const PAGE_SIZE = 25;
const FREQUENCIES: KRIFrequency[] = ['DIARIA', 'SEMANAL', 'MENSUAL', 'TRIMESTRAL', 'ANUAL'];
const FREQ_LABELS: Record<KRIFrequency, string> = {
  DIARIA: 'Diaria',
  SEMANAL: 'Semanal',
  MENSUAL: 'Mensual',
  TRIMESTRAL: 'Trimestral',
  ANUAL: 'Anual',
};
const STATUSES: KRIStatus[] = ['GREEN', 'YELLOW', 'RED'];
const STATUS_LABEL: Record<KRIStatus, string> = {
  GREEN: 'Normal',
  YELLOW: 'Alerta',
  RED: 'Crítico',
};

const kriSchema = z
  .object({
    projectId: z.string().uuid('Seleccione un proyecto'),
    componentId: z.string().uuid('Seleccione un componente'),
    riskId: z.string().uuid().optional().or(z.literal('')),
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

  const [projects, setProjects] = useState<AuditProject[]>([]);
  const [statusCounts, setStatusCounts] = useState<Partial<Record<KRIStatus, number>>>({});
  const [kriTotal, setKriTotal] = useState(0);
  const [sinMedicion, setSinMedicion] = useState(0);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingKri, setEditingKri] = useState<KRI | null>(null);
  const [deletingKri, setDeletingKri] = useState<KRI | null>(null);

  useEffect(() => {
    api
      .get<ApiResponse<PaginatedResult<AuditProject>>>('/projects?limit=100')
      .then((r) => {
        if (r.data.success && r.data.data) setProjects(r.data.data.items);
      })
      .catch(() => {});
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
    [search, projectFilter, statusFilter],
  );

  useEffect(() => {
    setCursors([undefined]);
    setCurrentPage(0);
    fetchKris();
  }, [fetchKris]);

  // Status counts for KPI cards — endpoint dedicado (cuenta sobre TODOS los KRIs)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `kris` es disparador intencional: recalcula los conteos del KPI cada vez que se recarga la lista
  useEffect(() => {
    const qs = projectFilter ? `?projectId=${projectFilter}` : '';
    api
      .get<
        ApiResponse<{
          total: number;
          GREEN: number;
          YELLOW: number;
          RED: number;
          SIN_MEDICION: number;
        }>
      >(`/kri/stats${qs}`)
      .then((r) => {
        const d = r.data.data;
        if (!d) return;
        setStatusCounts({ GREEN: d.GREEN, YELLOW: d.YELLOW, RED: d.RED });
        setKriTotal(d.total);
        setSinMedicion(d.SIN_MEDICION);
      })
      .catch(() => {});
  }, [projectFilter, kris]);

  const goNextPage = () => {
    if (!nextCursor || loading) return; // lock contra doble-click
    const newCursors = [...cursors];
    if (!newCursors[currentPage + 1]) newCursors[currentPage + 1] = nextCursor;
    setCursors(newCursors);
    setCurrentPage((p) => p + 1);
    fetchKris(nextCursor);
  };

  const goPrevPage = () => {
    if (currentPage === 0 || loading) return; // lock contra doble-click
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
      setError(
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
          'Error al eliminar',
      );
      setDeletingKri(null);
    }
  };

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);

  const statusChips = [
    { label: 'Todos', value: '' },
    ...STATUSES.map((s) => ({
      label: STATUS_LABEL[s],
      value: s,
      count: statusCounts[s] ?? undefined,
    })),
  ];

  return (
    <div className="space-y-6">
      <PageHead
        title="KRI — Indicadores Clave de Riesgo"
        sub={`${totalCount} indicadore${totalCount !== 1 ? 's' : ''} bajo monitoreo`}
        actions={
          canManage ? (
            <Button
              onClick={() => setShowCreateModal(true)}
              size="sm"
              className="bg-[var(--ds-primary)] text-white hover:opacity-90"
            >
              <Plus className="size-4" />
              Nuevo KRI
            </Button>
          ) : undefined
        }
      />

      {/* KPI cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Total KRIs" value={kriTotal} />
        <KpiCard
          label="Normal"
          value={statusCounts['GREEN'] ?? 0}
          valueColor="var(--color-status-green)"
        />
        <KpiCard
          label="Alerta"
          value={statusCounts['YELLOW'] ?? 0}
          valueColor="var(--color-status-yellow)"
        />
        <KpiCard
          label="Crítico"
          value={statusCounts['RED'] ?? 0}
          valueColor={(statusCounts['RED'] ?? 0) > 0 ? 'var(--color-status-red)' : undefined}
        />
      </div>

      {/* FilterBar + project select */}
      <div className="flex flex-wrap gap-3">
        <div className="flex-1">
          <FilterBar
            search={search}
            onSearch={setSearch}
            placeholder="Buscar por nombre o descripción…"
            chips={statusChips}
            activeChip={statusFilter}
            onChip={(v) => setStatusFilter(v as KRIStatus | '')}
          />
        </div>
        <select
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
          className="h-[42px] self-start rounded-xl border px-3 text-[13px] text-[var(--ds-fg)] bg-card outline-none focus:ring-2 focus:ring-[var(--ds-primary)]"
          style={{ borderColor: 'var(--ds-border)' }}
        >
          <option value="">Todos los proyectos</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      {error && <ErrorMessage message={error} />}

      {/* Table */}
      <div
        className="rounded-[var(--ds-radius-card,14px)] border bg-card overflow-hidden"
        style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
      >
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <LoadingSpinner size="lg" />
          </div>
        ) : kris.length === 0 ? (
          <div className="py-12 text-center text-[13px] text-[var(--ds-fg-muted)]">
            No se encontraron KRIs
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr
                  className="border-b text-left text-[11px] uppercase tracking-[0.04em] text-[var(--ds-fg-subtle)]"
                  style={{ borderColor: 'var(--ds-border)', background: 'var(--ds-bg-sunken)' }}
                >
                  <th className="px-4 py-3 font-medium">Indicador</th>
                  <th className="px-4 py-3 font-medium">Proyecto</th>
                  <th className="px-4 py-3 font-medium">Frecuencia</th>
                  <th className="px-4 py-3 font-medium min-w-[180px]">Gauge</th>
                  <th className="px-4 py-3 text-right font-medium">Valor</th>
                  <th className="px-4 py-3 font-medium">Estado</th>
                  <th className="px-4 py-3 text-right font-medium">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {kris.map((k) => {
                  const status = k.latestMeasurement?.status ?? 'GREEN';
                  const value = k.latestMeasurement?.value ?? 0;
                  const maxVal = Math.max(value, k.yellowMax * 1.5);
                  return (
                    <tr
                      key={k.id}
                      className="border-b last:border-0 transition-colors hover:bg-[var(--ds-hover)]"
                      style={{ borderColor: 'var(--ds-border)' }}
                    >
                      <td className="px-4 py-3">
                        <div className="font-medium text-[var(--ds-fg)]">
                          {k.name}
                          {!k.isActive && (
                            <span
                              className="ml-2 rounded-full px-1.5 py-0.5 text-[11px]"
                              style={{
                                background: 'var(--ds-bg-sunken)',
                                color: 'var(--ds-fg-muted)',
                              }}
                            >
                              inactivo
                            </span>
                          )}
                        </div>
                        {k.component?.name && (
                          <div className="text-[11.5px] text-[var(--ds-fg-subtle)]">
                            {k.component.name}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[var(--ds-fg-muted)]">
                        {k.project?.name ?? '—'}
                      </td>
                      <td className="px-4 py-3 text-[var(--ds-fg-muted)]">
                        {FREQ_LABELS[k.frequency]}
                      </td>
                      <td className="px-4 py-3">
                        {k.latestMeasurement ? (
                          <KriGauge
                            value={value}
                            greenThreshold={k.greenMax}
                            yellowThreshold={k.yellowMax}
                            redThreshold={maxVal}
                            status={status}
                          />
                        ) : (
                          <span className="text-[12px] text-[var(--ds-fg-subtle)]">
                            Sin medición
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-[var(--ds-fg)]">
                        {k.latestMeasurement ? (
                          <>
                            {value}
                            {k.unit && (
                              <span className="ml-1 text-[11.5px] font-normal text-[var(--ds-fg-muted)]">
                                {k.unit}
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="font-normal text-[var(--ds-fg-muted)]">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {k.latestMeasurement ? (
                          <KRIStatusBadge status={k.latestMeasurement.status} />
                        ) : (
                          <span className="text-[12px] text-[var(--ds-fg-subtle)]">Sin datos</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            title="Ver detalle"
                            onClick={() => navigate(`/kri/${k.id}`)}
                            className="rounded-md p-1.5 text-[var(--ds-fg-muted)] hover:bg-[var(--ds-hover)] hover:text-[var(--ds-fg)] transition-colors"
                          >
                            <Eye className="size-4" />
                          </button>
                          {canManage && (
                            <>
                              <button
                                type="button"
                                title="Editar"
                                onClick={() => setEditingKri(k)}
                                className="rounded-md p-1.5 text-[var(--ds-fg-muted)] hover:bg-[var(--ds-hover)] hover:text-[var(--ds-fg)] transition-colors"
                              >
                                <Pencil className="size-4" />
                              </button>
                              <button
                                type="button"
                                title="Eliminar"
                                onClick={() => setDeletingKri(k)}
                                className="rounded-md p-1.5 hover:bg-[var(--ds-hover)] transition-colors"
                                style={{ color: 'var(--color-status-red)' }}
                              >
                                <Trash2 className="size-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalCount > 0 && (
          <div
            className="flex items-center justify-between border-t px-4 py-3"
            style={{ borderColor: 'var(--ds-border)' }}
          >
            <span className="text-[12px] text-[var(--ds-fg-muted)]">
              Página {currentPage + 1} de {totalPages || 1}
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={goPrevPage}
                disabled={currentPage === 0 || loading}
              >
                Anterior
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={goNextPage}
                disabled={!nextCursor || loading}
              >
                Siguiente
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Modales */}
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

// ─── KRI Form Modal ───────────────────────────────────────────────────────────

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
  const [projectRisks, setProjectRisks] = useState<
    { id: string; description: string; riskLevel: string }[]
  >([]);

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
          riskId: kri.riskId ?? '',
          name: kri.name,
          description: kri.description ?? '',
          formula: kri.formula,
          unit: kri.unit ?? '',
          frequency: kri.frequency,
          greenMax: String(kri.greenMax),
          yellowMax: String(kri.yellowMax),
          isActive: kri.isActive,
        }
      : { frequency: 'MENSUAL', greenMax: '0', yellowMax: '100', isActive: true },
  });

  const projectId = watch('projectId');

  // Componentes COSO del proyecto seleccionado (fallback: todos los templates activos)
  const { groups: componentGroups, loading: loadingComponents } = useProjectComponents(
    projectId || undefined,
  );
  const currentComponentId = watch('componentId');
  const componentIds = new Set(componentGroups.flatMap((g) => g.components.map((c) => c.id)));
  // Al cambiar de proyecto, limpiar un componente que ya no corresponde (salvo el original al editar)
  // biome-ignore lint/correctness/useExhaustiveDependencies: Debe correr solo al cambiar los componentes del proyecto; incluir el componentId actual borraría la selección del usuario
  useEffect(() => {
    if (loadingComponents || !currentComponentId) return;
    if (
      componentGroups.length > 0 &&
      !componentIds.has(currentComponentId) &&
      currentComponentId !== kri?.componentId
    ) {
      setValue('componentId', '');
    }
  }, [componentGroups, loadingComponents]);

  useEffect(() => {
    if (!kri && !projectId && projects.length === 1 && projects[0]) {
      setValue('projectId', projects[0].id);
    }
  }, [projects, kri, projectId, setValue]);

  // Ciclo COSO — riesgos del proyecto para vincular (opcional)
  useEffect(() => {
    if (!projectId) {
      setProjectRisks([]);
      return;
    }
    api
      .get<ApiResponse<PaginatedResult<{ id: string; description: string; riskLevel: string }>>>(
        `/risks?projectId=${projectId}&limit=100`,
      )
      .then((r) => {
        if (r.data.success && r.data.data) setProjectRisks(r.data.data.items);
      })
      .catch(() => setProjectRisks([]));
  }, [projectId]);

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
        // riskId: '' → null (desvincular); valor → vincular
        await api.put(`/kri/${kri.id}`, {
          ...updatePayload,
          riskId: dto.riskId || null,
          isActive: dto.isActive,
        });
      } else {
        await api.post('/kri', { ...payload, ...(dto.riskId ? { riskId: dto.riskId } : {}) });
      }
      onSuccess();
    } catch (err: unknown) {
      const resp = (
        err as {
          response?: {
            data?: { message?: string; errors?: { field?: string; message: string }[] };
          };
        }
      )?.response?.data;
      setApiError(
        resp?.errors?.map((e) => (e.field ? `${e.field}: ${e.message}` : e.message)).join(', ') ??
          resp?.message ??
          'Error al guardar',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const selectCls =
    'mt-1 flex h-9 w-full rounded-lg border px-3 py-1 text-[13px] bg-card text-[var(--ds-fg)] outline-none focus:ring-2 focus:ring-[var(--ds-primary)] disabled:opacity-60';

  return (
    <ModalBackdrop onClose={onClose}>
      <div
        className="w-full max-w-2xl rounded-xl border bg-card p-6 shadow-xl max-h-[90vh] overflow-y-auto"
        style={{ borderColor: 'var(--ds-border)' }}
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-[16px] font-semibold text-[var(--ds-fg)]">
            {isEdit ? 'Editar KRI' : 'Nuevo KRI'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)]"
            aria-label="Cerrar"
          >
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
                className={selectCls}
                style={{ borderColor: 'var(--ds-border)' }}
              >
                <option value="">Seleccione...</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              {errors.projectId && (
                <p className="mt-1 text-[11.5px] text-[var(--color-status-red)]">
                  {errors.projectId.message}
                </p>
              )}
            </div>
            <div>
              <Label htmlFor="componentId">Componente COSO *</Label>
              <select
                id="componentId"
                {...register('componentId')}
                className={selectCls}
                style={{ borderColor: 'var(--ds-border)' }}
              >
                <option value="">{loadingComponents ? 'Cargando...' : 'Seleccione...'}</option>
                {kri?.componentId && !componentIds.has(kri.componentId) && (
                  <option value={kri.componentId}>
                    {kri.component?.name ?? 'Componente actual'}
                  </option>
                )}
                {componentGroups.map((g) => (
                  <optgroup key={g.formCode} label={`${g.formCode} — ${g.templateName}`}>
                    {g.components.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              {errors.componentId && (
                <p className="mt-1 text-[11.5px] text-[var(--color-status-red)]">
                  {errors.componentId.message}
                </p>
              )}
            </div>
          </div>

          {/* Ciclo COSO — vincular a un riesgo (opcional) */}
          <div>
            <Label htmlFor="riskId">Riesgo monitoreado (opcional)</Label>
            <select
              id="riskId"
              {...register('riskId')}
              className={selectCls}
              style={{ borderColor: 'var(--ds-border)' }}
            >
              <option value="">Sin vincular</option>
              {projectRisks.map((r) => (
                <option key={r.id} value={r.id}>
                  [{r.riskLevel}] {r.description.slice(0, 70)}
                  {r.description.length > 70 ? '…' : ''}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-[var(--ds-fg-subtle)]">
              Vincula este KRI al riesgo que monitorea (cierra el ciclo riesgo → indicador).
            </p>
          </div>

          <div>
            <Label htmlFor="name">Nombre *</Label>
            <Input
              id="name"
              {...register('name')}
              className="mt-1"
              placeholder="Ej: Tasa de incidentes por mes"
            />
            {errors.name && (
              <p className="mt-1 text-[11.5px] text-[var(--color-status-red)]">
                {errors.name.message}
              </p>
            )}
          </div>

          <div>
            <Label htmlFor="description">Descripción</Label>
            <textarea
              id="description"
              {...register('description')}
              rows={2}
              className="mt-1 flex w-full rounded-lg border px-3 py-2 text-[13px] bg-card text-[var(--ds-fg)] resize-none outline-none focus:ring-2 focus:ring-[var(--ds-primary)]"
              style={{ borderColor: 'var(--ds-border)' }}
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
              {errors.formula && (
                <p className="mt-1 text-[11.5px] text-[var(--color-status-red)]">
                  {errors.formula.message}
                </p>
              )}
            </div>
            <div>
              <Label htmlFor="unit">Unidad</Label>
              <Input
                id="unit"
                {...register('unit')}
                className="mt-1"
                placeholder="%, horas, Bs..."
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <Label htmlFor="frequency">Frecuencia *</Label>
              <select
                id="frequency"
                {...register('frequency')}
                className={selectCls}
                style={{ borderColor: 'var(--ds-border)' }}
              >
                {FREQUENCIES.map((f) => (
                  <option key={f} value={f}>
                    {FREQ_LABELS[f]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="greenMax">Umbral Normal (≤) *</Label>
              <Input
                id="greenMax"
                type="number"
                step="any"
                {...register('greenMax')}
                className="mt-1"
              />
              {errors.greenMax && (
                <p className="mt-1 text-[11.5px] text-[var(--color-status-red)]">
                  {errors.greenMax.message}
                </p>
              )}
            </div>
            <div>
              <Label htmlFor="yellowMax">Umbral Alerta (≤) *</Label>
              <Input
                id="yellowMax"
                type="number"
                step="any"
                {...register('yellowMax')}
                className="mt-1"
              />
              {errors.yellowMax && (
                <p className="mt-1 text-[11.5px] text-[var(--color-status-red)]">
                  {errors.yellowMax.message}
                </p>
              )}
            </div>
          </div>

          <p className="text-[11.5px] text-[var(--ds-fg-muted)]">
            Valor ≤ umbral Normal → Normal · valor ≤ umbral Alerta → Alerta · valor &gt; umbral
            Alerta → Crítico
          </p>

          {isEdit && (
            <div className="flex items-center gap-2">
              <input
                id="isActive"
                type="checkbox"
                {...register('isActive')}
                className="size-4 rounded"
              />
              <Label htmlFor="isActive" className="cursor-pointer">
                KRI activo
              </Label>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={submitting}
              className="bg-[var(--ds-primary)] text-white hover:opacity-90"
            >
              {submitting && <Loader2 className="size-4 animate-spin" />}
              {isEdit ? 'Guardar Cambios' : 'Crear KRI'}
            </Button>
          </div>
        </form>
      </div>
    </ModalBackdrop>
  );
}

// ─── Confirm + Backdrop ───────────────────────────────────────────────────────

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
  return (
    <ModalBackdrop onClose={onCancel}>
      <div
        className="w-full max-w-md rounded-xl border bg-card p-6 shadow-xl"
        style={{ borderColor: 'var(--ds-border)' }}
      >
        <h2 className="text-[16px] font-semibold text-[var(--ds-fg)]">{title}</h2>
        <p className="mt-2 text-[13px] text-[var(--ds-fg-muted)]">{message}</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
          <Button
            variant="destructive"
            onClick={async () => {
              setLoading(true);
              await onConfirm();
              setLoading(false);
            }}
            disabled={loading}
          >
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
    // biome-ignore lint/a11y/useKeyWithClickEvents: Backdrop de modal: el clic fuera es atajo de mouse; el cierre por teclado está en los botones Cancelar/Cerrar del diálogo
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
    >
      {children}
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Loader2, Plus, Pencil, Trash2, X, Eye, FileSpreadsheet } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import { api } from '@lib/api';
import { downloadFile } from '@lib/download';
import { useAuthStore } from '@stores/authStore';
import { Button } from '@components/ui/button';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import { PageHead } from '@components/ui/PageHead';
import { FilterBar } from '@components/ui/FilterBar';
import { KpiCard } from '@components/ui/KpiCard';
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

const PAGE_SIZE = 25;
const RISK_LEVELS: RiskLevel[] = ['BAJO', 'MEDIO', 'ALTO', 'CRITICO'];
const RISK_STATUSES: RiskStatus[] = ['ABIERTO', 'EN_MITIGACION', 'CERRADO'];

const LEVEL_COLORS_CSS: Record<RiskLevel, { bg: string; color: string }> = {
  BAJO:    { bg: 'rgb(16 185 129 / 0.12)',  color: 'var(--color-risk-low)' },
  MEDIO:   { bg: 'rgb(245 158 11 / 0.12)',  color: 'var(--color-risk-med)' },
  ALTO:    { bg: 'rgb(249 115 22 / 0.12)',  color: 'var(--color-risk-high)' },
  CRITICO: { bg: 'rgb(220 38 38 / 0.12)',   color: 'var(--color-risk-crit)' },
};

const DONUT_COLORS: Record<RiskLevel, string> = {
  BAJO:    '#10b981',
  MEDIO:   '#f59e0b',
  ALTO:    '#f97316',
  CRITICO: '#dc2626',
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

// ─── Exports ──────────────────────────────────────────────────────────────────

export function RiskLevelBadge({ level }: { level: RiskLevel }) {
  const { bg, color } = LEVEL_COLORS_CSS[level];
  return (
    <span
      className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[12px] font-medium"
      style={{ background: bg, color }}
    >
      {level}
    </span>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────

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
  const [exporting, setExporting] = useState(false);

  const [search, setSearch] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  const [levelFilter, setLevelFilter] = useState<RiskLevel | ''>('');
  const [statusFilter, setStatusFilter] = useState<RiskStatus | ''>('');

  const [projects, setProjects] = useState<AuditProject[]>([]);
  const [matrix, setMatrix] = useState<RiskMatrixData | null>(null);
  const [levelCounts, setLevelCounts] = useState<Partial<Record<RiskLevel, number>>>({});

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingRisk, setEditingRisk] = useState<Risk | null>(null);
  const [deletingRisk, setDeletingRisk] = useState<Risk | null>(null);

  useEffect(() => {
    api.get<ApiResponse<PaginatedResult<AuditProject>>>('/projects?limit=100')
      .then((r) => { if (r.data.success && r.data.data) setProjects(r.data.data.items); })
      .catch(() => {});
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

  // Load level counts for KPI cards (runs when project filter changes)
  useEffect(() => {
    const base = projectFilter ? `?projectId=${projectFilter}&limit=1` : '?limit=1';
    Promise.all(
      RISK_LEVELS.map((lvl) =>
        api.get<ApiResponse<PaginatedResult<Risk>>>(`/risks${base}&riskLevel=${lvl}`)
          .then((r) => ({ lvl, count: r.data.data?.totalCount ?? 0 }))
          .catch(() => ({ lvl, count: 0 }))
      )
    ).then((results) => {
      const counts: Partial<Record<RiskLevel, number>> = {};
      for (const { lvl, count } of results) counts[lvl] = count;
      setLevelCounts(counts);
    });
  }, [projectFilter, risks]);

  // Risk matrix (when project is selected)
  useEffect(() => {
    if (!projectFilter) { setMatrix(null); return; }
    api.get<ApiResponse<RiskMatrixData>>(`/risks/matrix?projectId=${projectFilter}`)
      .then((r) => { if (r.data.success && r.data.data) setMatrix(r.data.data); })
      .catch(() => setMatrix(null));
  }, [projectFilter, risks]);

  const goNextPage = () => {
    if (!nextCursor || loading) return; // lock contra doble-click
    const newCursors = [...cursors];
    if (!newCursors[currentPage + 1]) newCursors[currentPage + 1] = nextCursor;
    setCursors(newCursors);
    setCurrentPage((p) => p + 1);
    fetchRisks(nextCursor);
  };

  const goPrevPage = () => {
    if (currentPage === 0 || loading) return; // lock contra doble-click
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
      setError((err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'Error al eliminar');
      setDeletingRisk(null);
    }
  };

  const handleExport = async () => {
    if (!projectFilter) return;
    setExporting(true);
    try {
      await downloadFile(`/reports/projects/${projectFilter}/risks.xlsx`, `riesgos-${projectFilter}.xlsx`);
    } catch (err: unknown) {
      setError((err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'Error al exportar');
    } finally {
      setExporting(false);
    }
  };

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);
  const selectedProject = projects.find((p) => p.id === projectFilter);

  const levelChips = [
    { label: 'Todos', value: '' },
    ...RISK_LEVELS.map((l) => ({ label: l, value: l })),
  ];

  const donutData = RISK_LEVELS
    .map((l) => ({ name: l, value: levelCounts[l] ?? 0, color: DONUT_COLORS[l] }))
    .filter((d) => d.value > 0);

  return (
    <div className="space-y-6">
      <PageHead
        title="Riesgos"
        sub={`${totalCount} riesgo${totalCount !== 1 ? 's' : ''} registrado${totalCount !== 1 ? 's' : ''}`}
        actions={
          <div className="flex gap-2">
            {projectFilter && (
              <Button
                onClick={handleExport}
                disabled={exporting}
                size="sm"
                className="bg-[var(--ds-accent)] text-[#0F2440] hover:opacity-90"
                title={selectedProject ? `Exportar riesgos de ${selectedProject.name}` : 'Exportar'}
              >
                {exporting ? <Loader2 className="size-4 animate-spin" /> : <FileSpreadsheet className="size-4" />}
                Exportar
              </Button>
            )}
            {canManage && (
              <Button
                onClick={() => setShowCreateModal(true)}
                size="sm"
                className="bg-[var(--ds-primary)] text-white hover:opacity-90"
              >
                <Plus className="size-4" />
                Nuevo Riesgo
              </Button>
            )}
          </div>
        }
      />

      {/* KPI cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Total riesgos" value={totalCount} />
        <KpiCard
          label="Críticos"
          value={levelCounts['CRITICO'] ?? 0}
          valueColor={(levelCounts['CRITICO'] ?? 0) > 0 ? 'var(--color-risk-crit)' : undefined}
        />
        <KpiCard
          label="Altos"
          value={levelCounts['ALTO'] ?? 0}
          valueColor={(levelCounts['ALTO'] ?? 0) > 0 ? 'var(--color-risk-high)' : undefined}
        />
        <KpiCard
          label="Medios"
          value={levelCounts['MEDIO'] ?? 0}
          valueColor={(levelCounts['MEDIO'] ?? 0) > 0 ? 'var(--color-risk-med)' : undefined}
        />
      </div>

      {/* FilterBar + project select */}
      <div className="flex flex-wrap gap-3">
        <div className="flex-1">
          <FilterBar
            search={search}
            onSearch={setSearch}
            placeholder="Buscar por descripción o categoría…"
            chips={levelChips}
            activeChip={levelFilter}
            onChip={(v) => setLevelFilter(v as RiskLevel | '')}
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
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </div>

      {/* Matrix + donut chart when project selected */}
      {projectFilter && matrix && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div
            className="lg:col-span-7 rounded-[var(--ds-radius-card,14px)] border bg-card p-5"
            style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
          >
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ds-fg-subtle)]">
              Matriz P × I — {matrix.projectName}
            </p>
            <RiskMatrix cells={matrix.cells} />
          </div>

          {donutData.length > 0 && (
            <div
              className="lg:col-span-5 rounded-[var(--ds-radius-card,14px)] border bg-card p-5"
              style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
            >
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ds-fg-subtle)]">
                Distribución por nivel
              </p>
              <ResponsiveContainer width="100%" height={160}>
                <PieChart>
                  <Pie
                    data={donutData}
                    cx="50%"
                    cy="50%"
                    innerRadius={45}
                    outerRadius={68}
                    paddingAngle={2}
                    dataKey="value"
                  >
                    {donutData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(v, n) => [v, String(n)]}
                    contentStyle={{
                      background: 'var(--ds-bg-elev)',
                      border: '1px solid var(--ds-border)',
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                {donutData.map((d) => (
                  <div key={d.name} className="flex items-center gap-2 text-[12px]">
                    <span className="inline-block size-2.5 shrink-0 rounded-full" style={{ background: d.color }} />
                    <span className="text-[var(--ds-fg-muted)]">{d.name}</span>
                    <span className="ml-auto font-semibold tabular-nums text-[var(--ds-fg)]">{d.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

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
        ) : risks.length === 0 ? (
          <div className="py-12 text-center text-[13px] text-[var(--ds-fg-muted)]">
            No se encontraron riesgos
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr
                  className="border-b text-left text-[11px] uppercase tracking-[0.04em] text-[var(--ds-fg-subtle)]"
                  style={{ borderColor: 'var(--ds-border)', background: 'var(--ds-bg-sunken)' }}
                >
                  <th className="px-4 py-3 font-medium">Descripción</th>
                  <th className="px-4 py-3 font-medium">Proyecto</th>
                  <th className="px-4 py-3 font-medium">Componente</th>
                  <th className="px-4 py-3 text-center font-medium">P × I</th>
                  <th className="px-4 py-3 font-medium">Nivel</th>
                  <th className="px-4 py-3 font-medium">Estado</th>
                  <th className="px-4 py-3 text-right font-medium">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {risks.map((r) => (
                  <tr
                    key={r.id}
                    className="border-b last:border-0 transition-colors hover:bg-[var(--ds-hover)]"
                    style={{ borderColor: 'var(--ds-border)' }}
                  >
                    <td className="px-4 py-3 max-w-sm font-medium text-[var(--ds-fg)]" title={r.description}>
                      <span className="line-clamp-2">{r.description}</span>
                    </td>
                    <td className="px-4 py-3 text-[var(--ds-fg-muted)]">{r.project?.name ?? '—'}</td>
                    <td className="px-4 py-3 text-[var(--ds-fg-muted)]">{r.component?.name ?? '—'}</td>
                    <td className="px-4 py-3 text-center font-mono text-[var(--ds-fg-muted)]">
                      {r.probability} × {r.impact}
                    </td>
                    <td className="px-4 py-3"><RiskLevelBadge level={r.riskLevel} /></td>
                    <td className="px-4 py-3 text-[var(--ds-fg-muted)]">{STATUS_LABELS[r.status] ?? r.status}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          title="Ver detalle"
                          onClick={() => navigate(`/risks/${r.id}`)}
                          className="rounded-md p-1.5 text-[var(--ds-fg-muted)] hover:bg-[var(--ds-hover)] hover:text-[var(--ds-fg)] transition-colors"
                        >
                          <Eye className="size-4" />
                        </button>
                        {canManage && (
                          <>
                            <button
                              title="Editar"
                              onClick={() => setEditingRisk(r)}
                              className="rounded-md p-1.5 text-[var(--ds-fg-muted)] hover:bg-[var(--ds-hover)] hover:text-[var(--ds-fg)] transition-colors"
                            >
                              <Pencil className="size-4" />
                            </button>
                            <button
                              title="Eliminar"
                              onClick={() => setDeletingRisk(r)}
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
                ))}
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
              <Button variant="outline" size="sm" onClick={goPrevPage} disabled={currentPage === 0 || loading}>Anterior</Button>
              <Button variant="outline" size="sm" onClick={goNextPage} disabled={!nextCursor || loading}>Siguiente</Button>
            </div>
          </div>
        )}
      </div>

      {/* Modales */}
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
          message="¿Está seguro de eliminar este riesgo? Esta acción no se puede deshacer."
          confirmLabel="Eliminar"
          onConfirm={handleDelete}
          onCancel={() => setDeletingRisk(null)}
        />
      )}
    </div>
  );
}

// ─── Risk Form Modal ──────────────────────────────────────────────────────────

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

  const { register, handleSubmit, watch, setValue, formState: { errors } } = useForm<RiskInput>({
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

  const probability = Number(watch('probability') ?? 3);
  const impact = Number(watch('impact') ?? 3);
  const projectId = watch('projectId');

  useEffect(() => {
    (async () => {
      setLoadingComponents(true);
      try {
        const { data } = await api.get<ApiResponse<PaginatedResult<QuestionnaireTemplateSummary>>>('/questionnaires?limit=10');
        if (data.success && data.data && data.data.items.length > 0) {
          const firstCode = data.data.items[0]?.formCode;
          if (!firstCode) return;
          const { data: detail } = await api.get<ApiResponse<QuestionnaireTemplateDetail>>(`/questionnaires/${firstCode}`);
          if (detail.success && detail.data) {
            setComponents((detail.data.components as ComponentNode[]).map((c) => ({ id: c.id, name: c.name })));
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
      setApiError(resp?.errors?.map((e) => e.field ? `${e.field}: ${e.message}` : e.message).join(', ') ?? resp?.message ?? 'Error al guardar');
    } finally {
      setSubmitting(false);
    }
  };

  const selectCls = 'mt-1 flex h-9 w-full rounded-lg border px-3 py-1 text-[13px] bg-card text-[var(--ds-fg)] outline-none focus:ring-2 focus:ring-[var(--ds-primary)] disabled:opacity-60';

  return (
    <ModalBackdrop onClose={onClose}>
      <div
        className="w-full max-w-2xl rounded-xl border bg-card p-6 shadow-xl max-h-[90vh] overflow-y-auto"
        style={{ borderColor: 'var(--ds-border)' }}
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-[16px] font-semibold text-[var(--ds-fg)]">{isEdit ? 'Editar Riesgo' : 'Nuevo Riesgo'}</h2>
          <button onClick={onClose} className="rounded-md p-1 text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)]" aria-label="Cerrar">
            <X className="size-5" />
          </button>
        </div>

        {apiError && <ErrorMessage message={apiError} className="mb-4" />}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="projectId">Proyecto *</Label>
              <select id="projectId" {...register('projectId')} disabled={isEdit} className={selectCls} style={{ borderColor: 'var(--ds-border)' }}>
                <option value="">Seleccione...</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              {errors.projectId && <p className="mt-1 text-[11.5px] text-[var(--color-status-red)]">{errors.projectId.message}</p>}
            </div>
            <div>
              <Label htmlFor="componentId">Componente COSO *</Label>
              <select id="componentId" {...register('componentId')} className={selectCls} style={{ borderColor: 'var(--ds-border)' }}>
                <option value="">{loadingComponents ? 'Cargando...' : 'Seleccione...'}</option>
                {components.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              {errors.componentId && <p className="mt-1 text-[11.5px] text-[var(--color-status-red)]">{errors.componentId.message}</p>}
            </div>
          </div>

          <div>
            <Label htmlFor="description">Descripción del riesgo *</Label>
            <textarea
              id="description"
              {...register('description')}
              rows={3}
              className="mt-1 flex w-full rounded-lg border px-3 py-2 text-[13px] bg-card text-[var(--ds-fg)] resize-none outline-none focus:ring-2 focus:ring-[var(--ds-primary)]"
              style={{ borderColor: 'var(--ds-border)' }}
              placeholder="Describa el riesgo identificado..."
            />
            {errors.description && <p className="mt-1 text-[11.5px] text-[var(--color-status-red)]">{errors.description.message}</p>}
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <Label htmlFor="probability">Probabilidad (1-5) *</Label>
              <select id="probability" {...register('probability')} className={selectCls} style={{ borderColor: 'var(--ds-border)' }}>
                {[1,2,3,4,5].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
            <div>
              <Label htmlFor="impact">Impacto (1-5) *</Label>
              <select id="impact" {...register('impact')} className={selectCls} style={{ borderColor: 'var(--ds-border)' }}>
                {[1,2,3,4,5].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
            <div>
              <Label>Nivel calculado</Label>
              <div className="mt-1 flex h-9 items-center rounded-lg border px-3" style={{ borderColor: 'var(--ds-border)' }}>
                <RiskLevelBadge level={previewLevel as RiskLevel} />
                <span className="ml-2 text-[11.5px] text-[var(--ds-fg-muted)]">({probability * impact})</span>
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
              <select id="status" {...register('status')} className={selectCls} style={{ borderColor: 'var(--ds-border)' }}>
                {RISK_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={submitting} className="bg-[var(--ds-primary)] text-white hover:opacity-90">
              {submitting && <Loader2 className="size-4 animate-spin" />}
              {isEdit ? 'Guardar Cambios' : 'Crear Riesgo'}
            </Button>
          </div>
        </form>
      </div>
    </ModalBackdrop>
  );
}

// ─── Confirm + Backdrop ───────────────────────────────────────────────────────

function ConfirmModal({
  title, message, confirmLabel, onConfirm, onCancel,
}: {
  title: string; message: string; confirmLabel: string;
  onConfirm: () => void; onCancel: () => void;
}) {
  const [loading, setLoading] = useState(false);
  return (
    <ModalBackdrop onClose={onCancel}>
      <div className="w-full max-w-md rounded-xl border bg-card p-6 shadow-xl" style={{ borderColor: 'var(--ds-border)' }}>
        <h2 className="text-[16px] font-semibold text-[var(--ds-fg)]">{title}</h2>
        <p className="mt-2 text-[13px] text-[var(--ds-fg-muted)]">{message}</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="outline" onClick={onCancel}>Cancelar</Button>
          <Button variant="destructive" onClick={async () => { setLoading(true); await onConfirm(); setLoading(false); }} disabled={loading}>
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
      role="dialog" aria-modal="true"
    >
      {children}
    </div>
  );
}

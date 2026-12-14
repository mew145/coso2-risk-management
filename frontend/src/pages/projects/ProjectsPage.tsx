import { ErrorMessage } from '@components/shared/ErrorMessage';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { Button } from '@components/ui/button';
import { FilterBar } from '@components/ui/FilterBar';
import { Input } from '@components/ui/input';
import { KpiCard } from '@components/ui/KpiCard';
import { Label } from '@components/ui/label';
import { PageHead } from '@components/ui/PageHead';
import { zodResolver } from '@hookform/resolvers/zod';
import { api } from '@lib/api';
import { fetchAssignableUsers } from '@lib/assignable';
import { ROLE_LABELS, TEAM_ROLES } from '@lib/roles';
import { useAuthStore } from '@stores/authStore';
import { Eye, Loader2, Pencil, Plus, Trash2, Users, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import type {
  ApiResponse,
  AssignableUser,
  AuditProject,
  Client,
  DashboardStats,
  PaginatedResult,
  ProjectStatus,
} from '../../types/index.js';
import { ReportFieldsEditor, reportFieldsFrom, reportFieldsPayload } from './ReportFields';

// ─── Constantes ───────────────────────────────────────────────────────────────

const STATUS_LABELS: Record<ProjectStatus, string> = {
  PLANIFICACION: 'Planificación',
  EN_PROGRESO: 'En Progreso',
  EN_REVISION: 'En Revisión',
  APROBADO: 'Aprobado',
  CERRADO: 'Cerrado',
};

const STATUS_COLORS: Record<ProjectStatus, { bg: string; color: string }> = {
  PLANIFICACION: { bg: 'rgb(100 116 139 / 0.12)', color: 'var(--color-status-slate)' },
  EN_PROGRESO: { bg: 'rgb(59 130 246 / 0.12)', color: 'var(--color-status-blue)' },
  EN_REVISION: { bg: 'rgb(245 158 11 / 0.12)', color: 'var(--color-status-yellow)' },
  APROBADO: { bg: 'rgb(16 185 129 / 0.12)', color: 'var(--color-status-green)' },
  CERRADO: { bg: 'rgb(100 116 139 / 0.08)', color: 'var(--ds-fg-subtle, #8a94a4)' },
};

const ALL_STATUSES: ProjectStatus[] = [
  'PLANIFICACION',
  'EN_PROGRESO',
  'EN_REVISION',
  'APROBADO',
  'CERRADO',
];

const PAGE_SIZE = 25;

// ─── Schemas ──────────────────────────────────────────────────────────────────

const projectSchema = z
  .object({
    clientId: z.string().min(1, 'Seleccione una empresa cliente'),
    name: z.string().trim().min(2, 'El nombre debe tener al menos 2 caracteres').max(200),
    evaluationPeriodStart: z.string().min(1, 'La fecha de inicio es requerida'),
    evaluationPeriodEnd: z.string().min(1, 'La fecha de fin es requerida'),
    scope: z.string().trim().max(2000).optional(),
    managerId: z.string().min(1, 'Seleccione un gerente'),
    supervisorId: z.string().min(1, 'Seleccione un supervisor'),
    auditorIds: z.array(z.string()).max(50).optional(),
  })
  .refine((d) => new Date(d.evaluationPeriodStart) < new Date(d.evaluationPeriodEnd), {
    message: 'La fecha de inicio debe ser anterior a la fecha de fin',
    path: ['evaluationPeriodStart'],
  });

type ProjectInput = z.infer<typeof projectSchema>;

// ─── Status Badge ─────────────────────────────────────────────────────────────

export function StatusBadge({ status }: { status: ProjectStatus }) {
  const { bg, color } = STATUS_COLORS[status];
  return (
    <span
      className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[12px] font-medium"
      style={{ background: bg, color }}
    >
      {STATUS_LABELS[status]}
    </span>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function ProjectsPage() {
  const { user } = useAuthStore();
  const canManage = user?.role === 'ADMIN' || user?.role === 'GERENTE';
  const navigate = useNavigate();

  const [projects, setProjects] = useState<AuditProject[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const [currentPage, setCurrentPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<DashboardStats | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<ProjectStatus | ''>('');

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingProject, setEditingProject] = useState<AuditProject | null>(null);
  const [deletingProject, setDeletingProject] = useState<AuditProject | null>(null);

  useEffect(() => {
    api
      .get<ApiResponse<DashboardStats>>('/stats/dashboard')
      .then((r) => {
        if (r.data.success && r.data.data) setStats(r.data.data);
      })
      .catch(() => {});
  }, []);

  const fetchProjects = useCallback(
    async (cursor?: string) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (cursor) params.set('cursor', cursor);
        params.set('limit', String(PAGE_SIZE));
        if (search.trim()) params.set('search', search.trim());
        if (statusFilter) params.set('status', statusFilter);

        const { data } = await api.get<ApiResponse<PaginatedResult<AuditProject>>>(
          `/projects?${params}`,
        );
        if (data.success && data.data) {
          setProjects(data.data.items);
          setTotalCount(data.data.totalCount);
          setNextCursor(data.data.nextCursor);
        }
      } catch {
        setError('Error al cargar los proyectos');
      } finally {
        setLoading(false);
      }
    },
    [search, statusFilter],
  );

  useEffect(() => {
    setCursors([undefined]);
    setCurrentPage(0);
    fetchProjects();
  }, [fetchProjects]);

  const goNextPage = () => {
    if (!nextCursor || loading) return; // lock contra doble-click
    const newCursors = [...cursors];
    if (!newCursors[currentPage + 1]) newCursors[currentPage + 1] = nextCursor;
    setCursors(newCursors);
    setCurrentPage((p) => p + 1);
    fetchProjects(nextCursor);
  };

  const goPrevPage = () => {
    if (currentPage === 0 || loading) return; // lock contra doble-click
    const prevPage = currentPage - 1;
    setCurrentPage(prevPage);
    fetchProjects(cursors[prevPage]);
  };

  const handleDelete = async () => {
    if (!deletingProject) return;
    try {
      await api.delete(`/projects/${deletingProject.id}`);
      setDeletingProject(null);
      fetchProjects(cursors[currentPage]);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Error al eliminar el proyecto';
      setError(msg);
      setDeletingProject(null);
    }
  };

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);

  const statusChips = [
    { label: 'Todos', value: '' },
    ...ALL_STATUSES.map((s) => ({
      label: STATUS_LABELS[s],
      value: s,
      count: stats?.projectsByStatus[s] ?? undefined,
    })),
  ];

  return (
    <div className="space-y-6">
      <PageHead
        title="Proyectos de Auditoría"
        sub={`${totalCount} proyectos en total`}
        actions={
          canManage ? (
            <Button
              onClick={() => setShowCreateModal(true)}
              className="bg-[var(--ds-primary)] text-white hover:opacity-90"
              size="sm"
            >
              <Plus className="size-4" />
              Nuevo Proyecto
            </Button>
          ) : undefined
        }
      />

      {/* KPI cards */}
      {stats && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <KpiCard label="Total proyectos" value={stats.projectsTotal} />
          <KpiCard
            label="En planificación"
            value={stats.projectsByStatus['PLANIFICACION'] ?? 0}
            valueColor="var(--color-status-slate)"
          />
          <KpiCard
            label="En progreso"
            value={stats.projectsByStatus['EN_PROGRESO'] ?? 0}
            valueColor="var(--color-status-blue)"
          />
          <KpiCard
            label="Cerrados"
            value={
              (stats.projectsByStatus['CERRADO'] ?? 0) + (stats.projectsByStatus['APROBADO'] ?? 0)
            }
            valueColor="var(--color-status-green)"
          />
        </div>
      )}

      {/* Filter bar */}
      <FilterBar
        search={search}
        onSearch={setSearch}
        placeholder="Buscar por nombre de proyecto…"
        chips={statusChips}
        activeChip={statusFilter}
        onChip={(v) => setStatusFilter(v as ProjectStatus | '')}
      />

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
        ) : projects.length === 0 ? (
          <div className="py-12 text-center text-[13px] text-[var(--ds-fg-muted)]">
            No se encontraron proyectos
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr
                  className="border-b text-left text-[11px] uppercase tracking-[0.04em] text-[var(--ds-fg-subtle)]"
                  style={{ borderColor: 'var(--ds-border)', background: 'var(--ds-bg-sunken)' }}
                >
                  <th className="px-4 py-3 font-medium">Proyecto</th>
                  <th className="px-4 py-3 font-medium">Empresa</th>
                  <th className="px-4 py-3 font-medium">Período</th>
                  <th className="px-4 py-3 font-medium">Estado</th>
                  <th className="px-4 py-3 text-right font-medium">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {projects.map((p) => (
                  <tr
                    key={p.id}
                    className="border-b last:border-0 transition-colors hover:bg-[var(--ds-hover)]"
                    style={{ borderColor: 'var(--ds-border)' }}
                  >
                    <td className="px-4 py-3 font-medium text-[var(--ds-fg)]">{p.name}</td>
                    <td className="px-4 py-3 text-[var(--ds-fg-muted)]">
                      {p.client?.businessName ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-[var(--ds-fg-muted)]">
                      {new Date(p.evaluationPeriodStart).toLocaleDateString('es-BO', {
                        year: 'numeric',
                        month: 'short',
                      })}
                      {' — '}
                      {new Date(p.evaluationPeriodEnd).toLocaleDateString('es-BO', {
                        year: 'numeric',
                        month: 'short',
                      })}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={p.status} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          title="Ver detalle"
                          onClick={() => navigate(`/projects/${p.id}`)}
                          className="rounded-md p-1.5 text-[var(--ds-fg-muted)] hover:bg-[var(--ds-hover)] hover:text-[var(--ds-fg)] transition-colors"
                        >
                          <Eye className="size-4" />
                        </button>
                        {canManage && (
                          <>
                            <button
                              type="button"
                              title="Editar"
                              onClick={() => setEditingProject(p)}
                              className="rounded-md p-1.5 text-[var(--ds-fg-muted)] hover:bg-[var(--ds-hover)] hover:text-[var(--ds-fg)] transition-colors"
                            >
                              <Pencil className="size-4" />
                            </button>
                            <button
                              type="button"
                              title="Eliminar"
                              onClick={() => setDeletingProject(p)}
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
        <ProjectFormModal
          onClose={() => setShowCreateModal(false)}
          onSuccess={() => {
            setShowCreateModal(false);
            setCursors([undefined]);
            setCurrentPage(0);
            fetchProjects();
          }}
        />
      )}
      {editingProject && (
        <ProjectFormModal
          project={editingProject}
          onClose={() => setEditingProject(null)}
          onSuccess={() => {
            setEditingProject(null);
            fetchProjects(cursors[currentPage]);
          }}
        />
      )}
      {deletingProject && (
        <ConfirmModal
          title="Eliminar proyecto"
          message={`¿Está seguro de que desea eliminar "${deletingProject.name}"? Esta acción no se puede deshacer.`}
          confirmLabel="Eliminar"
          onConfirm={handleDelete}
          onCancel={() => setDeletingProject(null)}
        />
      )}
    </div>
  );
}

// ─── Project Form Modal ───────────────────────────────────────────────────────

function ProjectFormModal({
  project,
  onClose,
  onSuccess,
}: {
  project?: AuditProject;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const isEdit = !!project;
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [users, setUsers] = useState<AssignableUser[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [selectedAuditors, setSelectedAuditors] = useState<string[]>(
    project?.auditors?.map((a) => a.auditorId) ?? [],
  );
  // §7.2.1 — encabezado del informe (fecha de corte, origen, categorías, informes de responsabilidad)
  const [reportFields, setReportFields] = useState(() => reportFieldsFrom(project));

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ProjectInput>({
    resolver: zodResolver(projectSchema),
    defaultValues: project
      ? {
          clientId: project.clientId,
          name: project.name,
          evaluationPeriodStart: project.evaluationPeriodStart.split('T')[0],
          evaluationPeriodEnd: project.evaluationPeriodEnd.split('T')[0],
          scope: project.scope ?? '',
          managerId: project.managerId,
          supervisorId: project.supervisorId,
          auditorIds: project.auditors?.map((a) => a.auditorId) ?? [],
        }
      : { auditorIds: [] },
  });

  useEffect(() => {
    const loadData = async () => {
      setLoadingData(true);
      // Cargas independientes: un fallo (p.ej. 403) no debe tumbar el formulario completo.
      const [clientsRes, usersRes] = await Promise.allSettled([
        api.get<ApiResponse<PaginatedResult<Client>>>('/clients?limit=100'),
        fetchAssignableUsers(),
      ]);
      const errs: string[] = [];
      if (clientsRes.status === 'fulfilled') {
        if (clientsRes.value.data.success && clientsRes.value.data.data)
          setClients(clientsRes.value.data.data.items);
      } else {
        errs.push('clientes');
      }
      if (usersRes.status === 'fulfilled') setUsers(usersRes.value);
      else errs.push('usuarios asignables');
      if (errs.length > 0) setApiError(`Error al cargar ${errs.join(' y ')} del formulario`);
      setLoadingData(false);
    };
    loadData();
  }, []);

  // Criterio unificado (lib/roles). Si el proyecto ya tiene asignado a alguien
  // fuera del criterio, se conserva como opción para no perder el valor al editar.
  const byRoles = (roles: string[], keepIds: string[] = []) =>
    users.filter((u) => roles.includes(u.role) || keepIds.includes(u.id));
  const managers = byRoles(TEAM_ROLES.manager, project ? [project.managerId] : []);
  const supervisors = byRoles(TEAM_ROLES.supervisor, project ? [project.supervisorId] : []);
  const auditorOptions = byRoles(
    TEAM_ROLES.auditor,
    project?.auditors?.map((a) => a.auditorId) ?? [],
  );

  const toggleAuditor = (id: string) => {
    setSelectedAuditors((prev) =>
      prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id],
    );
  };

  const onSubmit = async (data: ProjectInput) => {
    setSubmitting(true);
    setApiError(null);
    try {
      const payload = {
        ...data,
        auditorIds: selectedAuditors,
        ...reportFieldsPayload(reportFields),
      };
      if (isEdit) {
        await api.put(`/projects/${project.id}`, payload);
        await api.put(`/projects/${project.id}/team`, {
          managerId: data.managerId,
          supervisorId: data.supervisorId,
          auditorIds: selectedAuditors,
        });
      } else {
        await api.post('/projects', payload);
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
      const fieldErrors = resp?.errors;
      if (fieldErrors && fieldErrors.length > 0) {
        setApiError(
          fieldErrors.map((e) => (e.field ? `${e.field}: ${e.message}` : e.message)).join(', '),
        );
      } else {
        setApiError(resp?.message ?? 'Error al guardar el proyecto');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const selectCls =
    'mt-1 flex h-9 w-full rounded-lg border px-3 py-1 text-[13px] bg-card text-[var(--ds-fg)] outline-none focus:ring-2 focus:ring-[var(--ds-primary)]';

  return (
    <ModalBackdrop onClose={onClose}>
      <div
        className="w-full max-w-2xl rounded-xl border bg-card p-6 shadow-xl max-h-[90vh] overflow-y-auto"
        style={{ borderColor: 'var(--ds-border)' }}
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-[16px] font-semibold text-[var(--ds-fg)]">
            {isEdit ? 'Editar Proyecto' : 'Nuevo Proyecto de Auditoría'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)] transition-colors"
            aria-label="Cerrar"
          >
            <X className="size-5" />
          </button>
        </div>

        {apiError && <ErrorMessage message={apiError} className="mb-4" />}

        {loadingData ? (
          <div className="flex items-center justify-center py-8">
            <LoadingSpinner size="lg" />
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div>
              <Label htmlFor="clientId">Empresa Cliente *</Label>
              <select
                id="clientId"
                {...register('clientId')}
                className={selectCls}
                style={{ borderColor: 'var(--ds-border)' }}
              >
                <option value="">Seleccione una empresa...</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.businessName} — {c.nit}
                  </option>
                ))}
              </select>
              {errors.clientId && (
                <p className="mt-1 text-[11.5px] text-[var(--color-status-red)]">
                  {errors.clientId.message}
                </p>
              )}
            </div>

            <div>
              <Label htmlFor="name">Nombre del Proyecto *</Label>
              <Input id="name" {...register('name')} className="mt-1" />
              {errors.name && (
                <p className="mt-1 text-[11.5px] text-[var(--color-status-red)]">
                  {errors.name.message}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="periodStart">Inicio del Período *</Label>
                <Input
                  id="periodStart"
                  type="date"
                  {...register('evaluationPeriodStart')}
                  className="mt-1"
                />
                {errors.evaluationPeriodStart && (
                  <p className="mt-1 text-[11.5px] text-[var(--color-status-red)]">
                    {errors.evaluationPeriodStart.message}
                  </p>
                )}
              </div>
              <div>
                <Label htmlFor="periodEnd">Fin del Período *</Label>
                <Input
                  id="periodEnd"
                  type="date"
                  {...register('evaluationPeriodEnd')}
                  className="mt-1"
                />
                {errors.evaluationPeriodEnd && (
                  <p className="mt-1 text-[11.5px] text-[var(--color-status-red)]">
                    {errors.evaluationPeriodEnd.message}
                  </p>
                )}
              </div>
            </div>

            <div>
              <Label htmlFor="scope">Alcance</Label>
              <textarea
                id="scope"
                {...register('scope')}
                rows={3}
                className="mt-1 flex w-full rounded-lg border px-3 py-2 text-[13px] bg-card text-[var(--ds-fg)] resize-none outline-none focus:ring-2 focus:ring-[var(--ds-primary)]"
                style={{ borderColor: 'var(--ds-border)' }}
                placeholder="Descripción del alcance del proyecto..."
              />
            </div>

            <div className="border-t pt-4" style={{ borderColor: 'var(--ds-border)' }}>
              <div className="mb-3 text-[13px] font-medium text-[var(--ds-fg)]">
                Encabezado del informe (G/CE-018 v2 §7.2.1)
              </div>
              <ReportFieldsEditor
                value={reportFields}
                onChange={setReportFields}
                idPrefix="pf-rf"
              />
            </div>

            <div className="border-t pt-4" style={{ borderColor: 'var(--ds-border)' }}>
              <div className="mb-3 flex items-center gap-2 text-[13px] font-medium text-[var(--ds-fg)]">
                <Users className="size-4" />
                Asignación de Equipo
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="managerId">Gerente *</Label>
                  <select
                    id="managerId"
                    {...register('managerId')}
                    className={selectCls}
                    style={{ borderColor: 'var(--ds-border)' }}
                  >
                    <option value="">Seleccione...</option>
                    {managers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.fullName} ({ROLE_LABELS[u.role]})
                      </option>
                    ))}
                  </select>
                  {errors.managerId && (
                    <p className="mt-1 text-[11.5px] text-[var(--color-status-red)]">
                      {errors.managerId.message}
                    </p>
                  )}
                </div>

                <div>
                  <Label htmlFor="supervisorId">Supervisor *</Label>
                  <select
                    id="supervisorId"
                    {...register('supervisorId')}
                    className={selectCls}
                    style={{ borderColor: 'var(--ds-border)' }}
                  >
                    <option value="">Seleccione...</option>
                    {supervisors.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.fullName} ({ROLE_LABELS[u.role]})
                      </option>
                    ))}
                  </select>
                  {errors.supervisorId && (
                    <p className="mt-1 text-[11.5px] text-[var(--color-status-red)]">
                      {errors.supervisorId.message}
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-4">
                <Label>Auditores</Label>
                <div
                  className="mt-2 max-h-40 overflow-y-auto rounded-lg border p-2 space-y-1"
                  style={{ borderColor: 'var(--ds-border)' }}
                >
                  {auditorOptions.length === 0 ? (
                    <p className="text-[12px] text-[var(--ds-fg-muted)] py-2 text-center">
                      No hay auditores disponibles
                    </p>
                  ) : (
                    auditorOptions.map((u) => (
                      <label
                        key={u.id}
                        className="flex items-center gap-2 cursor-pointer rounded px-2 py-1 hover:bg-[var(--ds-hover)]"
                      >
                        <input
                          type="checkbox"
                          checked={selectedAuditors.includes(u.id)}
                          onChange={() => toggleAuditor(u.id)}
                          className="size-4 rounded border-gray-300"
                        />
                        <span className="text-[13px] text-[var(--ds-fg)]">{u.fullName}</span>
                        <span className="text-[11.5px] text-[var(--ds-fg-muted)]">
                          ({ROLE_LABELS[u.role]})
                        </span>
                      </label>
                    ))
                  )}
                </div>
              </div>
            </div>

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
                {isEdit ? 'Guardar Cambios' : 'Crear Proyecto'}
              </Button>
            </div>
          </form>
        )}
      </div>
    </ModalBackdrop>
  );
}

// ─── Confirm Modal ────────────────────────────────────────────────────────────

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
  onConfirm: () => void | Promise<void>;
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
          <Button variant="destructive" onClick={handleConfirm} disabled={loading}>
            {loading && <Loader2 className="size-4 animate-spin" />}
            {confirmLabel}
          </Button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

// ─── Modal Backdrop ───────────────────────────────────────────────────────────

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

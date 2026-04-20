import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Loader2, Plus, Search, Pencil, Trash2, X, Eye, Users } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '@lib/api';
import { useAuthStore } from '@stores/authStore';
import { Button } from '@components/ui/button';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import { Card, CardContent } from '@components/ui/card';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import type { ApiResponse, PaginatedResult, AuditProject, Client, User, ProjectStatus } from '../../types/index.js';

// ─── Constantes ───────────────────────────────────────────────────────────────

const STATUS_LABELS: Record<ProjectStatus, string> = {
  PLANIFICACION: 'Planificación',
  EN_PROGRESO: 'En Progreso',
  EN_REVISION: 'En Revisión',
  APROBADO: 'Aprobado',
  CERRADO: 'Cerrado',
};

const STATUS_COLORS: Record<ProjectStatus, string> = {
  PLANIFICACION: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  EN_PROGRESO: 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300',
  EN_REVISION: 'bg-amber-100 text-amber-700 dark:bg-amber-900 dark:text-amber-300',
  APROBADO: 'bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300',
  CERRADO: 'bg-rose-100 text-rose-700 dark:bg-rose-900 dark:text-rose-300',
};

const ALL_STATUSES: ProjectStatus[] = ['PLANIFICACION', 'EN_PROGRESO', 'EN_REVISION', 'APROBADO', 'CERRADO'];

// ─── Schemas ──────────────────────────────────────────────────────────────────

const projectSchema = z.object({
  clientId: z.string().min(1, 'Seleccione una empresa cliente'),
  name: z.string().min(2, 'El nombre debe tener al menos 2 caracteres'),
  evaluationPeriodStart: z.string().min(1, 'La fecha de inicio es requerida'),
  evaluationPeriodEnd: z.string().min(1, 'La fecha de fin es requerida'),
  scope: z.string().optional(),
  managerId: z.string().min(1, 'Seleccione un gerente'),
  supervisorId: z.string().min(1, 'Seleccione un supervisor'),
  auditorIds: z.array(z.string()).optional(),
});

type ProjectInput = z.infer<typeof projectSchema>;

// ─── Status Badge ─────────────────────────────────────────────────────────────

export function StatusBadge({ status }: { status: ProjectStatus }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_COLORS[status]}`}>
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

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<ProjectStatus | ''>('');

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingProject, setEditingProject] = useState<AuditProject | null>(null);
  const [deletingProject, setDeletingProject] = useState<AuditProject | null>(null);

  const PAGE_SIZE = 25;

  const fetchProjects = useCallback(async (cursor?: string) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (cursor) params.set('cursor', cursor);
      params.set('limit', String(PAGE_SIZE));
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter) params.set('status', statusFilter);

      const { data } = await api.get<ApiResponse<PaginatedResult<AuditProject>>>(`/projects?${params}`);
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
  }, [search, statusFilter]);

  useEffect(() => {
    setCursors([undefined]);
    setCurrentPage(0);
    fetchProjects();
  }, [fetchProjects]);

  const goNextPage = () => {
    if (!nextCursor) return;
    const newCursors = [...cursors];
    if (!newCursors[currentPage + 1]) newCursors[currentPage + 1] = nextCursor;
    setCursors(newCursors);
    setCurrentPage((p) => p + 1);
    fetchProjects(nextCursor);
  };

  const goPrevPage = () => {
    if (currentPage === 0) return;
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Proyectos de Auditoría</h1>
          <p className="text-sm text-muted-foreground">
            Gestión de proyectos de auditoría ({totalCount} total)
          </p>
        </div>
        {canManage && (
          <Button
            onClick={() => setShowCreateModal(true)}
            className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90"
            size="lg"
          >
            <Plus className="size-4" />
            Nuevo Proyecto
          </Button>
        )}
      </div>

      {/* Filtros */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
            <div className="flex-1">
              <Label htmlFor="search">Buscar</Label>
              <div className="relative mt-1">
                <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="search"
                  placeholder="Buscar por nombre de proyecto..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9"
                />
              </div>
            </div>
            <div className="w-full lg:w-52">
              <Label htmlFor="status-filter">Estado</Label>
              <select
                id="status-filter"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as ProjectStatus | '')}
                className="mt-1 flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm shadow-xs dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
              >
                <option value="">Todos los estados</option>
                {ALL_STATUSES.map((s) => (
                  <option key={s} value={s}>{STATUS_LABELS[s]}</option>
                ))}
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      {error && <ErrorMessage message={error} />}

      {/* Tabla */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <LoadingSpinner size="lg" />
            </div>
          ) : projects.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground">
              No se encontraron proyectos
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="px-4 py-3 text-left font-medium text-muted-foreground">Proyecto</th>
                    <th className="px-4 py-3 text-left font-medium text-muted-foreground">Empresa</th>
                    <th className="px-4 py-3 text-left font-medium text-muted-foreground">Período</th>
                    <th className="px-4 py-3 text-left font-medium text-muted-foreground">Estado</th>
                    <th className="px-4 py-3 text-right font-medium text-muted-foreground">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {projects.map((p) => (
                    <tr key={p.id} className="border-b last:border-b-0 hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3 font-medium text-foreground">{p.name}</td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {p.client?.businessName ?? '—'}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {new Date(p.evaluationPeriodStart).toLocaleDateString('es-BO', { year: 'numeric', month: 'short' })}
                        {' — '}
                        {new Date(p.evaluationPeriodEnd).toLocaleDateString('es-BO', { year: 'numeric', month: 'short' })}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={p.status} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            title="Ver detalle"
                            onClick={() => navigate(`/projects/${p.id}`)}
                          >
                            <Eye className="size-4" />
                          </Button>
                          {canManage && (
                            <>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                title="Editar"
                                onClick={() => setEditingProject(p)}
                              >
                                <Pencil className="size-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                title="Eliminar"
                                onClick={() => setDeletingProject(p)}
                              >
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
  const [users, setUsers] = useState<User[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [selectedAuditors, setSelectedAuditors] = useState<string[]>(
    project?.auditors?.map((a) => a.auditorId) ?? []
  );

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
      try {
        const [clientsRes, usersRes] = await Promise.all([
          api.get<ApiResponse<PaginatedResult<Client>>>('/clients?limit=100'),
          api.get<ApiResponse<PaginatedResult<User>>>('/users?limit=100&isActive=true'),
        ]);
        if (clientsRes.data.success && clientsRes.data.data) {
          setClients(clientsRes.data.data.items);
        }
        if (usersRes.data.success && usersRes.data.data) {
          setUsers(usersRes.data.data.items);
        }
      } catch {
        setApiError('Error al cargar datos del formulario');
      } finally {
        setLoadingData(false);
      }
    };
    loadData();
  }, []);

  const managers = users.filter((u) => u.role === 'GERENTE' || u.role === 'ADMIN');
  const supervisors = users.filter((u) => u.role === 'SUPERVISOR' || u.role === 'GERENTE' || u.role === 'ADMIN');
  const auditorOptions = users.filter((u) => u.role === 'AUDITOR' || u.role === 'SUPERVISOR');

  const toggleAuditor = (id: string) => {
    setSelectedAuditors((prev) =>
      prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]
    );
  };

  const onSubmit = async (data: ProjectInput) => {
    setSubmitting(true);
    setApiError(null);
    try {
      const payload = { ...data, auditorIds: selectedAuditors };
      if (isEdit) {
        await api.put(`/projects/${project.id}`, payload);
        // Asignar equipo por separado
        await api.post(`/projects/${project.id}/team`, {
          managerId: data.managerId,
          supervisorId: data.supervisorId,
          auditorIds: selectedAuditors,
        });
      } else {
        await api.post('/projects', payload);
      }
      onSuccess();
    } catch (err: unknown) {
      const resp = (err as { response?: { data?: { message?: string; errors?: { field?: string; message: string }[] } } })?.response?.data;
      const fieldErrors = resp?.errors;
      if (fieldErrors && fieldErrors.length > 0) {
        setApiError(fieldErrors.map((e) => e.field ? `${e.field}: ${e.message}` : e.message).join(', '));
      } else {
        setApiError(resp?.message ?? 'Error al guardar el proyecto');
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
            {isEdit ? 'Editar Proyecto' : 'Nuevo Proyecto de Auditoría'}
          </h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground" aria-label="Cerrar">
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
            {/* Empresa */}
            <div>
              <Label htmlFor="clientId">Empresa Cliente *</Label>
              <select
                id="clientId"
                {...register('clientId')}
                className="mt-1 flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm shadow-xs dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
              >
                <option value="">Seleccione una empresa...</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>{c.businessName} — {c.nit}</option>
                ))}
              </select>
              {errors.clientId && <p className="mt-1 text-xs text-red-600">{errors.clientId.message}</p>}
            </div>

            {/* Nombre */}
            <div>
              <Label htmlFor="name">Nombre del Proyecto *</Label>
              <Input id="name" {...register('name')} className="mt-1" />
              {errors.name && <p className="mt-1 text-xs text-red-600">{errors.name.message}</p>}
            </div>

            {/* Período */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="periodStart">Inicio del Período *</Label>
                <Input id="periodStart" type="date" {...register('evaluationPeriodStart')} className="mt-1" />
                {errors.evaluationPeriodStart && <p className="mt-1 text-xs text-red-600">{errors.evaluationPeriodStart.message}</p>}
              </div>
              <div>
                <Label htmlFor="periodEnd">Fin del Período *</Label>
                <Input id="periodEnd" type="date" {...register('evaluationPeriodEnd')} className="mt-1" />
                {errors.evaluationPeriodEnd && <p className="mt-1 text-xs text-red-600">{errors.evaluationPeriodEnd.message}</p>}
              </div>
            </div>

            {/* Alcance */}
            <div>
              <Label htmlFor="scope">Alcance</Label>
              <textarea
                id="scope"
                {...register('scope')}
                rows={3}
                className="mt-1 flex w-full rounded-md border border-input bg-white px-3 py-2 text-sm shadow-xs resize-none dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
                placeholder="Descripción del alcance del proyecto..."
              />
            </div>

            {/* Equipo */}
            <div className="border-t pt-4">
              <div className="mb-3 flex items-center gap-2 text-sm font-medium text-foreground">
                <Users className="size-4" />
                Asignación de Equipo
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="managerId">Gerente *</Label>
                  <select
                    id="managerId"
                    {...register('managerId')}
                    className="mt-1 flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm shadow-xs dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
                  >
                    <option value="">Seleccione...</option>
                    {managers.map((u) => (
                      <option key={u.id} value={u.id}>{u.fullName}</option>
                    ))}
                  </select>
                  {errors.managerId && <p className="mt-1 text-xs text-red-600">{errors.managerId.message}</p>}
                </div>

                <div>
                  <Label htmlFor="supervisorId">Supervisor *</Label>
                  <select
                    id="supervisorId"
                    {...register('supervisorId')}
                    className="mt-1 flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm shadow-xs dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
                  >
                    <option value="">Seleccione...</option>
                    {supervisors.map((u) => (
                      <option key={u.id} value={u.id}>{u.fullName}</option>
                    ))}
                  </select>
                  {errors.supervisorId && <p className="mt-1 text-xs text-red-600">{errors.supervisorId.message}</p>}
                </div>
              </div>

              {/* Auditores */}
              <div className="mt-4">
                <Label>Auditores</Label>
                <div className="mt-2 max-h-40 overflow-y-auto rounded-md border border-input p-2 space-y-1">
                  {auditorOptions.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-2 text-center">No hay auditores disponibles</p>
                  ) : (
                    auditorOptions.map((u) => (
                      <label key={u.id} className="flex items-center gap-2 cursor-pointer rounded px-2 py-1 hover:bg-muted/50">
                        <input
                          type="checkbox"
                          checked={selectedAuditors.includes(u.id)}
                          onChange={() => toggleAuditor(u.id)}
                          className="size-4 rounded border-gray-300"
                        />
                        <span className="text-sm text-foreground">{u.fullName}</span>
                        <span className="text-xs text-muted-foreground">({u.role})</span>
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
                className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90"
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

// ─── Modal Backdrop ───────────────────────────────────────────────────────────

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

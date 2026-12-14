import { ErrorMessage } from '@components/shared/ErrorMessage';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { Button } from '@components/ui/button';
import { ConfirmDialog } from '@components/ui/ConfirmDialog';
import { FilterBar } from '@components/ui/FilterBar';
import { KpiCard } from '@components/ui/KpiCard';
import { Label } from '@components/ui/label';
import { PageHead } from '@components/ui/PageHead';
import { api } from '@lib/api';
import { fetchAssignableUsers } from '@lib/assignable';
import { ROLE_LABELS, TEAM_ROLES } from '@lib/roles';
import { toast, toastError } from '@lib/toast';
import { useAuthStore } from '@stores/authStore';
import { CalendarClock, Eye, Loader2, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type {
  ApiResponse,
  ApprovalStatus,
  AssignableUser,
  AuditProject,
  PaginatedResult,
  QuestionnaireInstanceSummary,
  QuestionnaireTemplateSummary,
} from '../../types/index.js';

const STATUS_LABELS: Record<ApprovalStatus, string> = {
  EN_PROGRESO: 'En Progreso',
  PENDIENTE_REVISION: 'Pendiente Revisión',
  OBSERVADO: 'Observado',
  PENDIENTE_APROBACION: 'Pend. Aprobación',
  APROBADO: 'Aprobado',
};

const STATUS_COLORS_CSS: Record<ApprovalStatus, { bg: string; color: string }> = {
  EN_PROGRESO: { bg: 'rgb(100 116 139 / 0.12)', color: 'var(--color-status-slate)' },
  PENDIENTE_REVISION: { bg: 'rgb(59 130 246 / 0.12)', color: 'var(--color-status-blue)' },
  OBSERVADO: { bg: 'rgb(245 158 11 / 0.12)', color: 'var(--color-status-yellow)' },
  PENDIENTE_APROBACION: { bg: 'rgb(139 92 246 / 0.12)', color: '#7c3aed' },
  APROBADO: { bg: 'rgb(16 185 129 / 0.12)', color: 'var(--color-status-green)' },
};

const ALL_STATUSES: ApprovalStatus[] = [
  'EN_PROGRESO',
  'PENDIENTE_REVISION',
  'OBSERVADO',
  'PENDIENTE_APROBACION',
  'APROBADO',
];

export function StatusBadge({ status }: { status: ApprovalStatus }) {
  const { bg, color } = STATUS_COLORS_CSS[status];
  return (
    <span
      className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[12px] font-medium"
      style={{ background: bg, color }}
    >
      {STATUS_LABELS[status]}
    </span>
  );
}

// ─── Reapertura (ISA 230 ¶16) — ADMIN sobre instancia APROBADO ───────────────

const REOPEN_MIN = 20;

export function ReopenInstanceDialog({
  open,
  instanceId,
  instanceLabel,
  onClose,
  onReopened,
}: {
  open: boolean;
  instanceId: string;
  instanceLabel: string;
  onClose: () => void;
  onReopened: () => void;
}) {
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setReason('');
      setError(null);
    }
  }, [open]);

  if (!open) return null;

  const submit = async () => {
    if (reason.trim().length < REOPEN_MIN) {
      setError(`El motivo debe tener al menos ${REOPEN_MIN} caracteres`);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await api.post(`/questionnaires/instances/${instanceId}/reopen`, { reason: reason.trim() });
      toast.success('Instancia reabierta: pasa a "Observado" para corrección');
      onReopened();
    } catch (err: unknown) {
      const resp = (err as { response?: { data?: { message?: string } } })?.response?.data;
      setError(resp?.message ?? 'Error al reabrir la instancia');
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    // biome-ignore lint/a11y/useKeyWithClickEvents: Backdrop de modal: el clic fuera es atajo de mouse; el cierre por teclado está en los botones Cancelar/Cerrar del diálogo
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="reopen-title"
    >
      <div className="w-full max-w-lg rounded-xl border bg-card p-6 shadow-xl">
        <h2
          id="reopen-title"
          className="text-[16px] font-semibold text-[#1B3A5C] dark:text-[#E8A838]"
        >
          Reabrir instancia aprobada
        </h2>
        <p className="mt-1 text-[12.5px] text-muted-foreground">{instanceLabel}</p>
        <p className="mt-3 text-[12.5px] text-muted-foreground">
          La reapertura es excepcional (ISA 230 ¶16): queda registrado el motivo, quién y cuándo. La
          instancia vuelve a <strong>Observado</strong> y deberá recorrer nuevamente revisión y
          aprobación.
        </p>
        <label htmlFor="reopen-reason" className="mt-4 block text-xs font-medium">
          Motivo de la reapertura *
        </label>
        <textarea
          id="reopen-reason"
          rows={4}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="mt-1 w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#1B3A5C]"
          placeholder="Describa por qué se reabre (mínimo 20 caracteres)"
        />
        <p className="mt-1 text-[11px] text-muted-foreground">
          {reason.trim().length}/{REOPEN_MIN} caracteres mínimos
        </p>
        {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button
            onClick={submit}
            disabled={submitting || reason.trim().length < REOPEN_MIN}
            className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90"
          >
            {submitting && <Loader2 className="size-4 animate-spin" />}
            Reabrir
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// ─── Editar fecha de vencimiento ──────────────────────────────────────────────

function DueDateDialog({
  instance,
  onClose,
  onSaved,
}: {
  instance: QuestionnaireInstanceSummary;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [value, setValue] = useState(instance.dueDate ? instance.dueDate.slice(0, 10) : '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (clear = false) => {
    setSubmitting(true);
    setError(null);
    try {
      let dueDate: string | null = null;
      if (!clear && value) {
        const d = new Date(`${value}T23:59:59`);
        dueDate = d.toISOString();
      }
      await api.patch(`/questionnaires/instances/${instance.id}/due-date`, { dueDate });
      toast.success('Fecha de vencimiento actualizada');
      onSaved();
    } catch (err: unknown) {
      const resp = (err as { response?: { data?: { message?: string } } })?.response?.data;
      setError(resp?.message ?? 'Error al actualizar la fecha');
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    // biome-ignore lint/a11y/useKeyWithClickEvents: Backdrop de modal: el clic fuera es atajo de mouse; el cierre por teclado está en los botones Cancelar/Cerrar del diálogo
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="due-title"
    >
      <div className="w-full max-w-sm rounded-xl border bg-card p-6 shadow-xl">
        <h2 id="due-title" className="text-[16px] font-semibold text-[#1B3A5C] dark:text-[#E8A838]">
          Fecha de vencimiento
        </h2>
        <p className="mt-1 text-[12.5px] text-muted-foreground">
          {instance.template.formCode} — {instance.project?.name ?? ''}
        </p>
        <label htmlFor="due-input" className="mt-4 block text-xs font-medium">
          Vence el
        </label>
        <input
          id="due-input"
          type="date"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="mt-1 flex h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-[#1B3A5C]"
        />
        {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
        <div className="mt-4 flex justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => save(true)}
            disabled={submitting || !instance.dueDate}
          >
            Quitar fecha
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={onClose} disabled={submitting}>
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={() => save(false)}
              disabled={submitting || !value}
              className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90"
            >
              {submitting && <Loader2 className="size-4 animate-spin" />}
              Guardar
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default function InstancesPage() {
  const { user } = useAuthStore();
  const canManage =
    user?.role === 'ADMIN' || user?.role === 'GERENTE' || user?.role === 'SUPERVISOR';
  const canDelete = user?.role === 'ADMIN' || user?.role === 'GERENTE';
  const isAdmin = user?.role === 'ADMIN';
  const [dueTarget, setDueTarget] = useState<QuestionnaireInstanceSummary | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<QuestionnaireInstanceSummary | null>(null);
  const [reopenTarget, setReopenTarget] = useState<QuestionnaireInstanceSummary | null>(null);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const projectIdFilter = searchParams.get('projectId') ?? undefined;

  const [items, setItems] = useState<QuestionnaireInstanceSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<ApprovalStatus | ''>('');

  const fetchInstances = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (projectIdFilter) params.set('projectId', projectIdFilter);
      const { data } = await api.get<ApiResponse<{ items: QuestionnaireInstanceSummary[] }>>(
        `/questionnaires/instances${params.toString() ? `?${params}` : ''}`,
      );
      if (data.success && data.data) setItems(data.data.items);
    } catch {
      setError('Error al cargar las instancias');
    } finally {
      setLoading(false);
    }
  }, [projectIdFilter]);

  useEffect(() => {
    fetchInstances();
  }, [fetchInstances]);

  // Derived stats from loaded items
  const aprobados = items.filter((i) => i.status === 'APROBADO').length;
  const enProgreso = items.filter((i) => i.status === 'EN_PROGRESO').length;
  const avgPct =
    items.length > 0
      ? Math.round(
          items.reduce(
            (s, i) =>
              s +
              (i.progress.total > 0
                ? Math.round((i.progress.answered / i.progress.total) * 100)
                : 0),
            0,
          ) / items.length,
        )
      : 0;

  // Filter items by search + status
  const filtered = items.filter((i) => {
    const matchSearch =
      !search.trim() ||
      i.template.name.toLowerCase().includes(search.toLowerCase()) ||
      (i.project?.name ?? '').toLowerCase().includes(search.toLowerCase());
    const matchStatus = !statusFilter || i.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const statusChips = [
    { label: 'Todos', value: '' },
    ...ALL_STATUSES.map((s) => ({ label: STATUS_LABELS[s], value: s })),
  ];

  return (
    <div className="space-y-6">
      <PageHead
        title="Instancias de Cuestionarios"
        sub={`${items.length} instancia${items.length !== 1 ? 's' : ''} asignada${items.length !== 1 ? 's' : ''}`}
        actions={
          <div className="flex gap-2">
            <Link to="/questionnaires">
              <Button variant="outline" size="sm">
                Ver Catálogo
              </Button>
            </Link>
            {canManage && (
              <Button
                onClick={() => setShowCreate(true)}
                size="sm"
                className="bg-[var(--ds-primary)] text-white hover:opacity-90"
              >
                <Plus className="size-4" />
                Nueva Instancia
              </Button>
            )}
          </div>
        }
      />

      {/* KPI cards */}
      {!loading && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <KpiCard label="Total instancias" value={items.length} />
          <KpiCard label="Aprobadas" value={aprobados} valueColor="var(--color-status-green)" />
          <KpiCard label="En progreso" value={enProgreso} valueColor="var(--color-status-blue)" />
          <KpiCard label="Completitud promedio" value={`${avgPct}%`} />
        </div>
      )}

      {/* FilterBar */}
      <FilterBar
        search={search}
        onSearch={setSearch}
        placeholder="Buscar por cuestionario o proyecto…"
        chips={statusChips}
        activeChip={statusFilter}
        onChip={(v) => setStatusFilter(v as ApprovalStatus | '')}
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
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center text-[13px] text-[var(--ds-fg-muted)]">
            No hay instancias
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
                  <th className="px-4 py-3 font-medium">Proyecto</th>
                  <th className="px-4 py-3 font-medium">Auditor / Supervisor</th>
                  <th className="px-4 py-3 font-medium">Estado</th>
                  <th className="px-4 py-3 font-medium">Vence</th>
                  <th className="px-4 py-3 font-medium min-w-[160px]">Completitud</th>
                  <th className="px-4 py-3 text-right font-medium">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((ins) => {
                  const pct =
                    ins.progress.total > 0
                      ? Math.round((ins.progress.answered / ins.progress.total) * 100)
                      : 0;
                  return (
                    <tr
                      key={ins.id}
                      className="border-b last:border-0 transition-colors hover:bg-[var(--ds-hover)]"
                      style={{ borderColor: 'var(--ds-border)' }}
                    >
                      <td className="px-4 py-3">
                        <div
                          className="text-[13px] font-semibold"
                          style={{ color: 'var(--ds-primary)' }}
                        >
                          {ins.template.formCode}
                        </div>
                        <div className="text-[11.5px] text-[var(--ds-fg-muted)]">
                          {ins.template.name}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-[var(--ds-fg)]">
                          {ins.project?.name ?? '—'}
                        </div>
                        <div className="text-[11.5px] text-[var(--ds-fg-muted)]">
                          {ins.project?.client?.businessName ?? ''}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-[var(--ds-fg)]">{ins.auditor?.fullName ?? '—'}</div>
                        <div className="text-[11.5px] text-[var(--ds-fg-muted)]">
                          Sup.: {ins.supervisor?.fullName ?? '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={ins.status} />
                        {ins.reopenedAt && (
                          <div className="mt-0.5 text-[11px] text-amber-700 dark:text-amber-400">
                            Reabierta
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-[var(--ds-fg-muted)]">
                        {ins.dueDate ? new Date(ins.dueDate).toLocaleDateString('es-BO') : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-[11.5px] text-[var(--ds-fg-muted)] mb-1">
                          {ins.progress.answered}/{ins.progress.total} preguntas ({pct}%)
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[var(--ds-bg-sunken)]">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${pct}%`,
                              background:
                                pct === 100 ? 'var(--color-status-green)' : 'var(--ds-primary)',
                            }}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            title="Ver"
                            onClick={() => navigate(`/questionnaires/instances/${ins.id}`)}
                            className="rounded-md p-1.5 text-[var(--ds-fg-muted)] hover:bg-[var(--ds-hover)] hover:text-[var(--ds-fg)] transition-colors"
                          >
                            <Eye className="size-4" />
                          </button>
                          {canManage && ins.status !== 'APROBADO' && (
                            <button
                              type="button"
                              title="Editar fecha de vencimiento"
                              aria-label="Editar fecha de vencimiento"
                              onClick={() => setDueTarget(ins)}
                              className="rounded-md p-1.5 text-[var(--ds-fg-muted)] hover:bg-[var(--ds-hover)] hover:text-[var(--ds-fg)] transition-colors"
                            >
                              <CalendarClock className="size-4" />
                            </button>
                          )}
                          {isAdmin && ins.status === 'APROBADO' && (
                            <button
                              type="button"
                              title="Reabrir instancia aprobada"
                              aria-label="Reabrir instancia aprobada"
                              onClick={() => setReopenTarget(ins)}
                              className="rounded-md p-1.5 text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-900/20 transition-colors"
                            >
                              <RotateCcw className="size-4" />
                            </button>
                          )}
                          {canDelete && ins.status !== 'APROBADO' && (
                            <button
                              type="button"
                              title="Eliminar instancia"
                              aria-label="Eliminar instancia"
                              onClick={() => setDeleteTarget(ins)}
                              className="rounded-md p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                            >
                              <Trash2 className="size-4" />
                            </button>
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
      </div>

      {dueTarget && (
        <DueDateDialog
          instance={dueTarget}
          onClose={() => setDueTarget(null)}
          onSaved={() => {
            setDueTarget(null);
            fetchInstances();
          }}
        />
      )}

      <ReopenInstanceDialog
        open={!!reopenTarget}
        instanceId={reopenTarget?.id ?? ''}
        instanceLabel={
          reopenTarget
            ? `${reopenTarget.template.formCode} — ${reopenTarget.project?.name ?? ''}`
            : ''
        }
        onClose={() => setReopenTarget(null)}
        onReopened={() => {
          setReopenTarget(null);
          fetchInstances();
        }}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        title="Eliminar instancia"
        message={
          deleteTarget
            ? `¿Eliminar la instancia ${deleteTarget.template.formCode} del proyecto "${deleteTarget.project?.name ?? ''}"? Quedará registrada en la auditoría (eliminación lógica).`
            : ''
        }
        confirmLabel="Eliminar"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await api.delete(`/questionnaires/instances/${deleteTarget.id}`);
            toast.success('Instancia eliminada');
            setDeleteTarget(null);
            fetchInstances();
          } catch (err) {
            toastError(err, 'Error al eliminar la instancia');
          }
        }}
      />

      {showCreate && (
        <CreateInstanceModal
          onClose={() => setShowCreate(false)}
          onSuccess={(id) => {
            setShowCreate(false);
            navigate(`/questionnaires/instances/${id}`);
          }}
        />
      )}
    </div>
  );
}

// ─── Create Instance Modal ────────────────────────────────────────────────────

function CreateInstanceModal({
  onClose,
  onSuccess,
}: {
  onClose: () => void;
  onSuccess: (id: string) => void;
}) {
  const [projects, setProjects] = useState<AuditProject[]>([]);
  const [templates, setTemplates] = useState<QuestionnaireTemplateSummary[]>([]);
  const [users, setUsers] = useState<AssignableUser[]>([]);
  const [supervisors, setSupervisors] = useState<AssignableUser[]>([]);
  const [supervisorId, setSupervisorId] = useState('');
  const [loadingData, setLoadingData] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [projectId, setProjectId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [auditorId, setAuditorId] = useState('');
  const [dueDate, setDueDate] = useState('');

  useEffect(() => {
    (async () => {
      setLoadingData(true);
      try {
        // Cargas independientes: un fallo puntual no bloquea el resto del formulario.
        const [pRes, tRes, uRes, sRes] = await Promise.allSettled([
          api.get<ApiResponse<PaginatedResult<AuditProject>>>('/projects?limit=100'),
          api.get<ApiResponse<QuestionnaireTemplateSummary[]>>('/questionnaires/templates'),
          fetchAssignableUsers(TEAM_ROLES.instanceAuditor),
          fetchAssignableUsers(['SUPERVISOR', 'GERENTE']),
        ]);
        if (sRes.status === 'fulfilled') setSupervisors(sRes.value);
        const errs: string[] = [];
        if (pRes.status === 'fulfilled') {
          if (pRes.value.data.success && pRes.value.data.data)
            setProjects(pRes.value.data.data.items);
        } else errs.push('proyectos');
        if (tRes.status === 'fulfilled') {
          if (tRes.value.data.success && tRes.value.data.data) setTemplates(tRes.value.data.data);
        } else errs.push('cuestionarios');
        if (uRes.status === 'fulfilled') setUsers(uRes.value);
        else errs.push('auditores');
        if (errs.length > 0) setApiError(`Error al cargar ${errs.join(', ')} del formulario`);
      } finally {
        setLoadingData(false);
      }
    })();
  }, []);

  // Solo rol AUDITOR (no CONSULTOR) puede ser responsable de una instancia.
  const auditorOptions = users;

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId || !templateId || !auditorId) {
      setApiError('Todos los campos son requeridos');
      return;
    }
    // Cross-field: dueDate (si existe) debe ser hoy o futuro
    if (dueDate) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (new Date(dueDate) < today) {
        setApiError('La fecha de vencimiento debe ser hoy o futuro');
        return;
      }
    }
    setSubmitting(true);
    setApiError(null);
    try {
      const payload: {
        projectId: string;
        templateId: string;
        auditorId: string;
        dueDate?: string;
        supervisorId?: string;
      } = {
        projectId,
        templateId,
        auditorId,
      };
      if (supervisorId) payload.supervisorId = supervisorId;
      if (dueDate) {
        // Setea 23:59:59 del día seleccionado en TZ local del usuario
        const d = new Date(dueDate);
        d.setHours(23, 59, 59, 999);
        payload.dueDate = d.toISOString();
      }
      const { data } = await api.post<ApiResponse<{ id: string }>>(
        '/questionnaires/instances',
        payload,
      );
      if (data.success && data.data) onSuccess(data.data.id);
    } catch (err: unknown) {
      const resp = (err as { response?: { data?: { message?: string } } })?.response?.data;
      setApiError(resp?.message ?? 'Error al crear la instancia');
    } finally {
      setSubmitting(false);
    }
  };

  const selectCls =
    'mt-1 flex h-9 w-full rounded-lg border px-3 py-1 text-[13px] bg-card text-[var(--ds-fg)] outline-none focus:ring-2 focus:ring-[var(--ds-primary)]';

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
      <div
        className="w-full max-w-xl rounded-xl border bg-card p-6 shadow-xl max-h-[90vh] overflow-y-auto"
        style={{ borderColor: 'var(--ds-border)' }}
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-[16px] font-semibold text-[var(--ds-fg)]">
            Nueva Instancia de Cuestionario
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

        {loadingData ? (
          <div className="flex items-center justify-center py-8">
            <LoadingSpinner size="lg" />
          </div>
        ) : (
          <form onSubmit={onSubmit} className="space-y-4">
            <div>
              <Label htmlFor="projectId">Proyecto *</Label>
              <select
                id="projectId"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className={selectCls}
                style={{ borderColor: 'var(--ds-border)' }}
              >
                <option value="">Seleccione...</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {p.client?.businessName ?? ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <Label htmlFor="templateId">Cuestionario *</Label>
              <select
                id="templateId"
                value={templateId}
                onChange={(e) => setTemplateId(e.target.value)}
                className={selectCls}
                style={{ borderColor: 'var(--ds-border)' }}
              >
                <option value="">Seleccione...</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.formCode} — {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <Label htmlFor="auditorId">Auditor *</Label>
              <select
                id="auditorId"
                value={auditorId}
                onChange={(e) => setAuditorId(e.target.value)}
                className={selectCls}
                style={{ borderColor: 'var(--ds-border)' }}
              >
                <option value="">Seleccione...</option>
                {auditorOptions.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName} ({ROLE_LABELS[u.role]})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <Label htmlFor="supervisorId">Supervisado por (opcional)</Label>
              <select
                id="supervisorId"
                value={supervisorId}
                onChange={(e) => setSupervisorId(e.target.value)}
                className={selectCls}
                style={{ borderColor: 'var(--ds-border)' }}
              >
                <option value="">Supervisor del proyecto (por defecto)</option>
                {supervisors
                  .filter((u) => {
                    // Solo quienes están asignados al proyecto (validado también en backend)
                    const p = projects.find((x) => x.id === projectId);
                    if (!p) return true;
                    return (
                      u.id === p.supervisorId ||
                      u.id === p.managerId ||
                      !!p.auditors?.some((a) => a.auditorId === u.id)
                    );
                  })
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName} ({ROLE_LABELS[u.role]})
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <Label htmlFor="dueDate">Fecha de vencimiento (opcional)</Label>
              <input
                id="dueDate"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className={selectCls}
                style={{ borderColor: 'var(--ds-border)' }}
              />
              <p className="mt-1 text-[11px] text-[var(--ds-fg-muted)]">
                Sin fecha no se enviarán recordatorios automáticos
              </p>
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
                Crear
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

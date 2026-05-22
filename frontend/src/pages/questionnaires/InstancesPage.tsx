import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { Eye, Loader2, Plus, X } from 'lucide-react';
import { api } from '@lib/api';
import { useAuthStore } from '@stores/authStore';
import { Button } from '@components/ui/button';
import { Label } from '@components/ui/label';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import { PageHead } from '@components/ui/PageHead';
import { FilterBar } from '@components/ui/FilterBar';
import { KpiCard } from '@components/ui/KpiCard';
import type {
  ApiResponse,
  ApprovalStatus,
  AuditProject,
  PaginatedResult,
  QuestionnaireInstanceSummary,
  QuestionnaireTemplateSummary,
  User,
} from '../../types/index.js';

const STATUS_LABELS: Record<ApprovalStatus, string> = {
  EN_PROGRESO:          'En Progreso',
  PENDIENTE_REVISION:   'Pendiente Revisión',
  OBSERVADO:            'Observado',
  PENDIENTE_APROBACION: 'Pend. Aprobación',
  APROBADO:             'Aprobado',
};

const STATUS_COLORS_CSS: Record<ApprovalStatus, { bg: string; color: string }> = {
  EN_PROGRESO:          { bg: 'rgb(100 116 139 / 0.12)', color: 'var(--color-status-slate)' },
  PENDIENTE_REVISION:   { bg: 'rgb(59 130 246 / 0.12)',  color: 'var(--color-status-blue)' },
  OBSERVADO:            { bg: 'rgb(245 158 11 / 0.12)',  color: 'var(--color-status-yellow)' },
  PENDIENTE_APROBACION: { bg: 'rgb(139 92 246 / 0.12)',  color: '#7c3aed' },
  APROBADO:             { bg: 'rgb(16 185 129 / 0.12)',  color: 'var(--color-status-green)' },
};

const ALL_STATUSES: ApprovalStatus[] = ['EN_PROGRESO', 'PENDIENTE_REVISION', 'OBSERVADO', 'PENDIENTE_APROBACION', 'APROBADO'];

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

export default function InstancesPage() {
  const { user } = useAuthStore();
  const canManage = user?.role === 'ADMIN' || user?.role === 'GERENTE' || user?.role === 'SUPERVISOR';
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

  useEffect(() => { fetchInstances(); }, [fetchInstances]);

  // Derived stats from loaded items
  const aprobados = items.filter((i) => i.status === 'APROBADO').length;
  const enProgreso = items.filter((i) => i.status === 'EN_PROGRESO').length;
  const avgPct = items.length > 0
    ? Math.round(items.reduce((s, i) => s + (i.progress.total > 0 ? Math.round((i.progress.answered / i.progress.total) * 100) : 0), 0) / items.length)
    : 0;

  // Filter items by search + status
  const filtered = items.filter((i) => {
    const matchSearch = !search.trim() ||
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
              <Button variant="outline" size="sm">Ver Catálogo</Button>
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
          <KpiCard
            label="Aprobadas"
            value={aprobados}
            valueColor="var(--color-status-green)"
          />
          <KpiCard
            label="En progreso"
            value={enProgreso}
            valueColor="var(--color-status-blue)"
          />
          <KpiCard
            label="Completitud promedio"
            value={`${avgPct}%`}
          />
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
                  <th className="px-4 py-3 font-medium">Estado</th>
                  <th className="px-4 py-3 font-medium min-w-[160px]">Completitud</th>
                  <th className="px-4 py-3 text-right font-medium">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((ins) => {
                  const pct = ins.progress.total > 0 ? Math.round((ins.progress.answered / ins.progress.total) * 100) : 0;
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
                        <div className="text-[11.5px] text-[var(--ds-fg-muted)]">{ins.template.name}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-[var(--ds-fg)]">{ins.project?.name ?? '—'}</div>
                        <div className="text-[11.5px] text-[var(--ds-fg-muted)]">{ins.project?.client?.businessName ?? ''}</div>
                      </td>
                      <td className="px-4 py-3"><StatusBadge status={ins.status} /></td>
                      <td className="px-4 py-3">
                        <div className="text-[11.5px] text-[var(--ds-fg-muted)] mb-1">
                          {ins.progress.answered}/{ins.progress.total} preguntas ({pct}%)
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[var(--ds-bg-sunken)]">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${pct}%`,
                              background: pct === 100 ? 'var(--color-status-green)' : 'var(--ds-primary)',
                            }}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            title="Ver"
                            onClick={() => navigate(`/questionnaires/instances/${ins.id}`)}
                            className="rounded-md p-1.5 text-[var(--ds-fg-muted)] hover:bg-[var(--ds-hover)] hover:text-[var(--ds-fg)] transition-colors"
                          >
                            <Eye className="size-4" />
                          </button>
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

      {showCreate && (
        <CreateInstanceModal
          onClose={() => setShowCreate(false)}
          onSuccess={(id) => { setShowCreate(false); navigate(`/questionnaires/instances/${id}`); }}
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
  const [users, setUsers] = useState<User[]>([]);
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
        const [pRes, tRes, uRes] = await Promise.all([
          api.get<ApiResponse<PaginatedResult<AuditProject>>>('/projects?limit=100'),
          api.get<ApiResponse<QuestionnaireTemplateSummary[]>>('/questionnaires/templates'),
          api.get<ApiResponse<PaginatedResult<User>>>('/users?limit=100&isActive=true'),
        ]);
        if (pRes.data.success && pRes.data.data) setProjects(pRes.data.data.items);
        if (tRes.data.success && tRes.data.data) setTemplates(tRes.data.data);
        if (uRes.data.success && uRes.data.data) setUsers(uRes.data.data.items);
      } catch {
        setApiError('Error al cargar datos del formulario');
      } finally {
        setLoadingData(false);
      }
    })();
  }, []);

  const auditorOptions = users.filter((u) => u.role === 'AUDITOR' || u.role === 'CONSULTOR');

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
      const payload: { projectId: string; templateId: string; auditorId: string; dueDate?: string } = {
        projectId, templateId, auditorId,
      };
      if (dueDate) {
        // Setea 23:59:59 del día seleccionado en TZ local del usuario
        const d = new Date(dueDate);
        d.setHours(23, 59, 59, 999);
        payload.dueDate = d.toISOString();
      }
      const { data } = await api.post<ApiResponse<{ id: string }>>('/questionnaires/instances', payload);
      if (data.success && data.data) onSuccess(data.data.id);
    } catch (err: unknown) {
      const resp = (err as { response?: { data?: { message?: string } } })?.response?.data;
      setApiError(resp?.message ?? 'Error al crear la instancia');
    } finally {
      setSubmitting(false);
    }
  };

  const selectCls = 'mt-1 flex h-9 w-full rounded-lg border px-3 py-1 text-[13px] bg-card text-[var(--ds-fg)] outline-none focus:ring-2 focus:ring-[var(--ds-primary)]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-xl rounded-xl border bg-card p-6 shadow-xl max-h-[90vh] overflow-y-auto"
        style={{ borderColor: 'var(--ds-border)' }}
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-[16px] font-semibold text-[var(--ds-fg)]">Nueva Instancia de Cuestionario</h2>
          <button
            onClick={onClose}
            className="rounded-md p-1 text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)]"
            aria-label="Cerrar"
          >
            <X className="size-5" />
          </button>
        </div>

        {apiError && <ErrorMessage message={apiError} className="mb-4" />}

        {loadingData ? (
          <div className="flex items-center justify-center py-8"><LoadingSpinner size="lg" /></div>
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
                  <option key={p.id} value={p.id}>{p.name} — {p.client?.businessName ?? ''}</option>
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
                  <option key={t.id} value={t.id}>{t.formCode} — {t.name}</option>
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
                  <option key={u.id} value={u.id}>{u.fullName} ({u.role})</option>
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
              <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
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

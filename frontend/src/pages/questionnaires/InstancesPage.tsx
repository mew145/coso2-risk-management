import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { Eye, Loader2, Plus, X } from 'lucide-react';
import { api } from '@lib/api';
import { useAuthStore } from '@stores/authStore';
import { Button } from '@components/ui/button';
import { Label } from '@components/ui/label';
import { Card, CardContent } from '@components/ui/card';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { ErrorMessage } from '@components/shared/ErrorMessage';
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
  EN_PROGRESO: 'En Progreso',
  PENDIENTE_REVISION: 'Pendiente Revisión',
  OBSERVADO: 'Observado',
  PENDIENTE_APROBACION: 'Pend. Aprobación',
  APROBADO: 'Aprobado',
};

const STATUS_COLORS: Record<ApprovalStatus, string> = {
  EN_PROGRESO: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  PENDIENTE_REVISION: 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300',
  OBSERVADO: 'bg-amber-100 text-amber-700 dark:bg-amber-900 dark:text-amber-300',
  PENDIENTE_APROBACION: 'bg-violet-100 text-violet-700 dark:bg-violet-900 dark:text-violet-300',
  APROBADO: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300',
};

export function StatusBadge({ status }: { status: ApprovalStatus }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_COLORS[status]}`}>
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

  const fetchInstances = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const params = new URLSearchParams();
      if (projectIdFilter) params.set('projectId', projectIdFilter);
      const { data } = await api.get<ApiResponse<{ items: QuestionnaireInstanceSummary[] }>>(
        `/questionnaires/instances${params.toString() ? `?${params}` : ''}`,
      );
      if (data.success && data.data) setItems(data.data.items);
    } catch { setError('Error al cargar las instancias'); }
    finally { setLoading(false); }
  }, [projectIdFilter]);

  useEffect(() => { fetchInstances(); }, [fetchInstances]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Instancias de Cuestionarios</h1>
          <p className="text-sm text-muted-foreground">Cuestionarios asignados a auditores por proyecto ({items.length})</p>
        </div>
        <div className="flex gap-2">
          <Link to="/questionnaires"><Button variant="outline">Ver Catálogo</Button></Link>
          {canManage && (
            <Button onClick={() => setShowCreate(true)} className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90">
              <Plus className="size-4" />
              Nueva Instancia
            </Button>
          )}
        </div>
      </div>

      {error && <ErrorMessage message={error} />}

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center py-12"><LoadingSpinner size="lg" /></div>
          ) : items.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground">No hay instancias creadas</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="px-4 py-3 text-left font-medium text-muted-foreground">Cuestionario</th>
                    <th className="px-4 py-3 text-left font-medium text-muted-foreground">Proyecto</th>
                    <th className="px-4 py-3 text-left font-medium text-muted-foreground">Estado</th>
                    <th className="px-4 py-3 text-left font-medium text-muted-foreground">Progreso</th>
                    <th className="px-4 py-3 text-right font-medium text-muted-foreground">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((ins) => {
                    const pct = ins.progress.total > 0 ? Math.round((ins.progress.answered / ins.progress.total) * 100) : 0;
                    return (
                      <tr key={ins.id} className="border-b last:border-b-0 hover:bg-muted/30 transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-medium text-[#1B3A5C] dark:text-[#E8A838]">{ins.template.formCode}</div>
                          <div className="text-xs text-muted-foreground">{ins.template.name}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-foreground">{ins.project?.name ?? '—'}</div>
                          <div className="text-xs text-muted-foreground">{ins.project?.client?.businessName ?? ''}</div>
                        </td>
                        <td className="px-4 py-3"><StatusBadge status={ins.status} /></td>
                        <td className="px-4 py-3 min-w-[160px]">
                          <div className="text-xs text-muted-foreground">{ins.progress.answered}/{ins.progress.total}</div>
                          <div className="mt-1 h-2 w-full rounded-full bg-muted">
                            <div className="h-2 rounded-full bg-[#1B3A5C] dark:bg-[#E8A838]" style={{ width: `${pct}%` }} />
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <Button variant="ghost" size="icon-sm" title="Ver" onClick={() => navigate(`/questionnaires/instances/${ins.id}`)}>
                              <Eye className="size-4" />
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

      {showCreate && (
        <CreateInstanceModal
          onClose={() => setShowCreate(false)}
          onSuccess={(id) => { setShowCreate(false); navigate(`/questionnaires/instances/${id}`); }}
        />
      )}
    </div>
  );
}

function CreateInstanceModal({ onClose, onSuccess }: { onClose: () => void; onSuccess: (id: string) => void }) {
  const [projects, setProjects] = useState<AuditProject[]>([]);
  const [templates, setTemplates] = useState<QuestionnaireTemplateSummary[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [projectId, setProjectId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [auditorId, setAuditorId] = useState('');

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
      } catch { setApiError('Error al cargar datos del formulario'); }
      finally { setLoadingData(false); }
    })();
  }, []);

  const auditorOptions = users.filter((u) => u.role === 'AUDITOR' || u.role === 'CONSULTOR');

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId || !templateId || !auditorId) {
      setApiError('Todos los campos son requeridos');
      return;
    }
    setSubmitting(true); setApiError(null);
    try {
      const { data } = await api.post<ApiResponse<{ id: string }>>('/questionnaires/instances', {
        projectId, templateId, auditorId,
      });
      if (data.success && data.data) onSuccess(data.data.id);
    } catch (err: unknown) {
      const resp = (err as { response?: { data?: { message?: string } } })?.response?.data;
      setApiError(resp?.message ?? 'Error al crear la instancia');
    } finally { setSubmitting(false); }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      role="dialog" aria-modal="true"
    >
      <div className="w-full max-w-xl rounded-xl border bg-card p-6 shadow-lg max-h-[90vh] overflow-y-auto">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-foreground">Nueva Instancia de Cuestionario</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground" aria-label="Cerrar">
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
                className="mt-1 flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm shadow-xs dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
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
                className="mt-1 flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm shadow-xs dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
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
                className="mt-1 flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm shadow-xs dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
              >
                <option value="">Seleccione...</option>
                {auditorOptions.map((u) => (
                  <option key={u.id} value={u.id}>{u.fullName} ({u.role})</option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
              <Button type="submit" disabled={submitting} className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90">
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

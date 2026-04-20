import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Loader2, Users, Info, BookOpen, ShieldAlert, BarChart3, ChevronDown, Pencil, X, Check } from 'lucide-react';
import { api } from '@lib/api';
import { useAuthStore } from '@stores/authStore';
import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import { StatusBadge } from './ProjectsPage';
import type { ApiResponse, AuditProject, ProjectStatus, User } from '../../types/index.js';

// ─── Constantes ───────────────────────────────────────────────────────────────

const VALID_TRANSITIONS: Record<ProjectStatus, ProjectStatus[]> = {
  PLANIFICACION: ['EN_PROGRESO'],
  EN_PROGRESO: ['EN_REVISION'],
  EN_REVISION: ['APROBADO', 'EN_PROGRESO'],
  APROBADO: ['CERRADO'],
  CERRADO: [],
};

const STATUS_LABELS: Record<ProjectStatus, string> = {
  PLANIFICACION: 'Planificación',
  EN_PROGRESO: 'En Progreso',
  EN_REVISION: 'En Revisión',
  APROBADO: 'Aprobado',
  CERRADO: 'Cerrado',
};

type Tab = 'info' | 'team' | 'questionnaires' | 'risks' | 'kri';

const TABS: { id: Tab; label: string; icon: React.ElementType }[] = [
  { id: 'info', label: 'Información General', icon: Info },
  { id: 'team', label: 'Equipo', icon: Users },
  { id: 'questionnaires', label: 'Cuestionarios', icon: BookOpen },
  { id: 'risks', label: 'Riesgos', icon: ShieldAlert },
  { id: 'kri', label: 'KRI', icon: BarChart3 },
];

// ─── Main Component ───────────────────────────────────────────────────────────

export default function ProjectDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const canManage = user?.role === 'ADMIN' || user?.role === 'GERENTE';

  const [project, setProject] = useState<AuditProject | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>('info');
  const [changingStatus, setChangingStatus] = useState(false);
  const [showStatusMenu, setShowStatusMenu] = useState(false);

  const fetchProject = async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get<ApiResponse<AuditProject>>(`/projects/${id}`);
      if (data.success && data.data) {
        setProject(data.data);
      }
    } catch {
      setError('Error al cargar el proyecto');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProject();
  }, [id]);

  const handleStatusChange = async (newStatus: ProjectStatus) => {
    if (!project) return;
    setChangingStatus(true);
    setShowStatusMenu(false);
    try {
      await api.patch(`/projects/${project.id}/status`, { status: newStatus });
      await fetchProject();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Error al cambiar el estado';
      setError(msg);
    } finally {
      setChangingStatus(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (error || !project) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" onClick={() => navigate('/projects')} className="gap-2">
          <ArrowLeft className="size-4" /> Volver a Proyectos
        </Button>
        <ErrorMessage message={error ?? 'Proyecto no encontrado'} />
      </div>
    );
  }

  const allowedTransitions = VALID_TRANSITIONS[project.status] ?? [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <Button variant="ghost" size="icon-sm" onClick={() => navigate('/projects')} title="Volver">
            <ArrowLeft className="size-4" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold text-foreground">{project.name}</h1>
            <p className="text-sm text-muted-foreground">
              {project.client?.businessName ?? 'Empresa no disponible'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <StatusBadge status={project.status} />
          {canManage && allowedTransitions.length > 0 && (
            <div className="relative">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowStatusMenu((v) => !v)}
                disabled={changingStatus}
                className="gap-1"
              >
                {changingStatus && <Loader2 className="size-3 animate-spin" />}
                Cambiar Estado
                <ChevronDown className="size-3" />
              </Button>
              {showStatusMenu && (
                <div className="absolute right-0 top-full z-10 mt-1 w-48 rounded-md border bg-card shadow-lg">
                  {allowedTransitions.map((s) => (
                    <button
                      key={s}
                      onClick={() => handleStatusChange(s)}
                      className="flex w-full items-center gap-2 px-4 py-2 text-sm text-foreground hover:bg-muted/50 first:rounded-t-md last:rounded-b-md"
                    >
                      → {STATUS_LABELS[s]}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {error && <ErrorMessage message={error} />}

      {/* Tabs */}
      <div className="border-b border-border">
        <nav className="-mb-px flex gap-1 overflow-x-auto">
          {TABS.map(({ id: tabId, label, icon: Icon }) => (
            <button
              key={tabId}
              onClick={() => setActiveTab(tabId)}
              className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
                activeTab === tabId
                  ? 'border-[#1B3A5C] text-[#1B3A5C] dark:border-[#E8A838] dark:text-[#E8A838]'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <Icon className="size-4" />
              {label}
            </button>
          ))}
        </nav>
      </div>

      {/* Tab Content */}
      <div>
        {activeTab === 'info' && <InfoTab project={project} />}
        {activeTab === 'team' && <TeamTab project={project} canManage={canManage} onUpdated={fetchProject} />}
        {activeTab === 'questionnaires' && <PlaceholderTab label="Cuestionarios" icon={BookOpen} />}
        {activeTab === 'risks' && <PlaceholderTab label="Riesgos" icon={ShieldAlert} />}
        {activeTab === 'kri' && <PlaceholderTab label="KRI" icon={BarChart3} />}
      </div>
    </div>
  );
}

// ─── Info Tab ─────────────────────────────────────────────────────────────────

function InfoTab({ project }: { project: AuditProject }) {
  const formatDate = (d: string) =>
    new Date(d).toLocaleDateString('es-BO', { year: 'numeric', month: 'long', day: 'numeric' });

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardContent className="pt-6 space-y-4">
          <h3 className="font-semibold text-foreground">Datos del Proyecto</h3>
          <InfoRow label="Nombre" value={project.name} />
          <InfoRow label="Empresa Cliente" value={project.client?.businessName ?? '—'} />
          <InfoRow label="Estado" value={<StatusBadge status={project.status} />} />
          <InfoRow
            label="Período de Evaluación"
            value={`${formatDate(project.evaluationPeriodStart)} — ${formatDate(project.evaluationPeriodEnd)}`}
          />
          {project.scope && (
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Alcance</p>
              <p className="mt-1 text-sm text-foreground whitespace-pre-wrap">{project.scope}</p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-6 space-y-4">
          <h3 className="font-semibold text-foreground">Fechas del Sistema</h3>
          <InfoRow label="Creado" value={formatDate(project.createdAt)} />
          <InfoRow label="Última actualización" value={formatDate(project.updatedAt)} />
        </CardContent>
      </Card>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{label}</p>
      <div className="mt-1 text-sm text-foreground">{value}</div>
    </div>
  );
}

// ─── Team Tab ─────────────────────────────────────────────────────────────────

function TeamTab({
  project,
  canManage,
  onUpdated,
}: {
  project: AuditProject;
  canManage: boolean;
  onUpdated: () => void | Promise<void>;
}) {
  const [users, setUsers] = useState<Record<string, User>>({});
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get<ApiResponse<{ items: User[] }>>('/users?limit=200&isActive=true');
        if (data.success && data.data) {
          const map: Record<string, User> = {};
          for (const u of data.data.items) map[u.id] = u;
          setUsers(map);
        }
      } catch {
        // silencioso
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  const manager = users[project.managerId];
  const supervisor = users[project.supervisorId];
  const auditors = project.auditors?.map((a) => users[a.auditorId]).filter(Boolean) ?? [];
  const userList = Object.values(users);

  return (
    <div className="space-y-4">
      {canManage && (
        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={() => setEditing(true)} className="gap-2">
            <Pencil className="size-4" /> Editar Equipo
          </Button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <TeamMemberCard role="Gerente" user={manager} />
        <TeamMemberCard role="Supervisor" user={supervisor} />
        <Card>
          <CardContent className="pt-6">
            <h3 className="font-semibold text-foreground mb-4">Auditores</h3>
            {auditors.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin auditores asignados</p>
            ) : (
              <ul className="space-y-3">
                {auditors.map((u) => u && (
                  <li key={u.id} className="flex items-center gap-3">
                    <div className="flex size-8 items-center justify-center rounded-full bg-[#1B3A5C]/10 text-[#1B3A5C] dark:bg-[#1B3A5C]/30 dark:text-blue-300 text-xs font-bold">
                      {u.fullName.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-foreground">{u.fullName}</p>
                      <p className="text-xs text-muted-foreground">{u.email}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {editing && (
        <AssignTeamModal
          project={project}
          users={userList}
          onClose={() => setEditing(false)}
          onSuccess={async () => {
            setEditing(false);
            await onUpdated();
          }}
        />
      )}
    </div>
  );
}

function AssignTeamModal({
  project,
  users,
  onClose,
  onSuccess,
}: {
  project: AuditProject;
  users: User[];
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [managerId, setManagerId] = useState(project.managerId);
  const [supervisorId, setSupervisorId] = useState(project.supervisorId);
  const [auditorIds, setAuditorIds] = useState<string[]>(
    project.auditors?.map((a) => a.auditorId) ?? [],
  );
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const managers = users.filter((u) => u.role === 'GERENTE' || u.role === 'ADMIN');
  const supervisors = users.filter(
    (u) => u.role === 'SUPERVISOR' || u.role === 'GERENTE' || u.role === 'ADMIN',
  );
  const auditorOptions = users.filter((u) => u.role === 'AUDITOR' || u.role === 'CONSULTOR');

  const toggleAuditor = (id: string) => {
    setAuditorIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    setErr(null);
    try {
      await api.put(`/projects/${project.id}/team`, { managerId, supervisorId, auditorIds });
      onSuccess();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErr(msg ?? 'Error al asignar equipo');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg rounded-xl border bg-card p-6 shadow-lg max-h-[90vh] overflow-y-auto">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Editar Equipo del Proyecto</h2>
          <button onClick={onClose} aria-label="Cerrar"><X className="size-5" /></button>
        </div>

        {err && <ErrorMessage message={err} className="mb-4" />}

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Gerente *</label>
            <select
              value={managerId}
              onChange={(e) => setManagerId(e.target.value)}
              className="w-full rounded-md border bg-background px-3 py-2 text-sm"
            >
              {managers.map((u) => (
                <option key={u.id} value={u.id}>{u.fullName} ({u.role})</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Supervisor *</label>
            <select
              value={supervisorId}
              onChange={(e) => setSupervisorId(e.target.value)}
              className="w-full rounded-md border bg-background px-3 py-2 text-sm"
            >
              {supervisors.map((u) => (
                <option key={u.id} value={u.id}>{u.fullName} ({u.role})</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium mb-2">
              Auditores ({auditorIds.length} seleccionados)
            </label>
            {auditorOptions.length === 0 ? (
              <p className="text-sm text-muted-foreground">No hay auditores disponibles</p>
            ) : (
              <ul className="max-h-48 overflow-y-auto rounded-md border divide-y">
                {auditorOptions.map((u) => {
                  const checked = auditorIds.includes(u.id);
                  return (
                    <li key={u.id}>
                      <button
                        type="button"
                        onClick={() => toggleAuditor(u.id)}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-sm hover:bg-muted/30"
                      >
                        <span>
                          <span className="font-medium">{u.fullName}</span>{' '}
                          <span className="text-muted-foreground">({u.email})</span>
                        </span>
                        {checked && <Check className="size-4 text-emerald-600" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={submitting}>Cancelar</Button>
          <Button
            onClick={handleSubmit}
            disabled={submitting}
            className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90 gap-2"
          >
            {submitting && <Loader2 className="size-4 animate-spin" />}
            Guardar
          </Button>
        </div>
      </div>
    </div>
  );
}

function TeamMemberCard({ role, user }: { role: string; user?: User }) {
  return (
    <Card>
      <CardContent className="pt-6">
        <h3 className="font-semibold text-foreground mb-4">{role}</h3>
        {!user ? (
          <p className="text-sm text-muted-foreground">No asignado</p>
        ) : (
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-full bg-[#1B3A5C]/10 text-[#1B3A5C] dark:bg-[#1B3A5C]/30 dark:text-blue-300 font-bold">
              {user.fullName.charAt(0).toUpperCase()}
            </div>
            <div>
              <p className="text-sm font-medium text-foreground">{user.fullName}</p>
              <p className="text-xs text-muted-foreground">{user.email}</p>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Placeholder Tab ──────────────────────────────────────────────────────────

function PlaceholderTab({ label, icon: Icon }: { label: string; icon: React.ElementType }) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center justify-center py-16 gap-3">
        <Icon className="size-12 text-muted-foreground/40" />
        <p className="text-lg font-medium text-muted-foreground">{label}</p>
        <p className="text-sm text-muted-foreground/70">Esta sección estará disponible próximamente</p>
      </CardContent>
    </Card>
  );
}

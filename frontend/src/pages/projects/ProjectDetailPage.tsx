import { CGRDashboardPanel } from '@components/cgr/CGRDashboardPanel';
import { CosoCyclePanel } from '@components/cgr/CosoCyclePanel';
import { ObjectivesPanel } from '@components/erm/ObjectivesPanel';
import { RiskEventsPanel } from '@components/erm/RiskEventsPanel';
import { FileAttachments } from '@components/files/FileAttachments';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { Button } from '@components/ui/button';
import { ConfirmDialog } from '@components/ui/ConfirmDialog';
import { KpiCard } from '@components/ui/KpiCard';
import { api } from '@lib/api';
import { fetchAssignableUsers } from '@lib/assignable';
import { ROLE_LABELS, TEAM_ROLES } from '@lib/roles';
import { toast, toastError } from '@lib/toast';
import { useAuthStore } from '@stores/authStore';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  BookOpen,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  FileSignature,
  Info,
  Loader2,
  Paperclip,
  Pencil,
  Plus,
  Save,
  ShieldAlert,
  Target,
  Trash2,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type {
  ApiResponse,
  AssignableUser,
  AuditProject,
  EntityProfile,
  KRI,
  PaginatedResult,
  ProjectStatus,
  QuestionnaireInstanceSummary,
  ReportStage,
  Risk,
  Role,
} from '../../types/index.js';
import { StatusBadge } from './ProjectsPage';
import {
  CATEGORIA_LABELS,
  ReportFieldsEditor,
  reportFieldsFrom,
  reportFieldsPayload,
} from './ReportFields';

interface TeamMember {
  id: string;
  fullName: string;
  email: string;
  role: Role;
  avatarUrl?: string | null;
  isActive?: boolean;
}
interface ProjectTeam {
  manager: TeamMember | null;
  supervisor: TeamMember | null;
  auditors: TeamMember[];
}

// ─── Constants ────────────────────────────────────────────────────────────────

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

const APPROVAL_LABELS: Record<string, string> = {
  EN_PROGRESO: 'En progreso',
  PENDIENTE_REVISION: 'Pend. revisión',
  OBSERVADO: 'Observado',
  PENDIENTE_APROBACION: 'Pend. aprobación',
  APROBADO: 'Aprobado',
};

const APPROVAL_CSS: Record<string, { bg: string; color: string }> = {
  EN_PROGRESO: { bg: 'rgb(100 116 139 / 0.12)', color: 'var(--color-status-slate)' },
  PENDIENTE_REVISION: { bg: 'rgb(59 130 246 / 0.12)', color: 'var(--color-status-blue)' },
  OBSERVADO: { bg: 'rgb(245 158 11 / 0.12)', color: 'var(--color-status-yellow)' },
  PENDIENTE_APROBACION: { bg: 'rgb(139 92 246 / 0.12)', color: '#7c3aed' },
  APROBADO: { bg: 'rgb(16 185 129 / 0.12)', color: 'var(--color-status-green)' },
};

const RISK_LEVEL_CSS: Record<string, { bg: string; color: string }> = {
  BAJO: { bg: 'rgb(16 185 129 / 0.12)', color: 'var(--color-risk-low)' },
  MEDIO: { bg: 'rgb(245 158 11 / 0.12)', color: 'var(--color-risk-med)' },
  ALTO: { bg: 'rgb(249 115 22 / 0.12)', color: 'var(--color-risk-high)' },
  CRITICO: { bg: 'rgb(220 38 38 / 0.12)', color: 'var(--color-risk-crit)' },
};

const KRI_STATUS_CSS: Record<string, { bg: string; color: string; label: string }> = {
  GREEN: { bg: 'rgb(16 185 129 / 0.12)', color: 'var(--color-status-green)', label: 'Verde' },
  YELLOW: { bg: 'rgb(245 158 11 / 0.12)', color: 'var(--color-status-yellow)', label: 'Amarillo' },
  RED: { bg: 'rgb(239 68 68 / 0.12)', color: 'var(--color-status-red)', label: 'Rojo' },
};

type Tab =
  | 'info'
  | 'team'
  | 'objectives'
  | 'events'
  | 'questionnaires'
  | 'risks'
  | 'kri'
  | 'cycle'
  | 'files'
  | 'entity'
  | 'report';

const TABS: { id: Tab; label: string; icon: React.ElementType }[] = [
  { id: 'info', label: 'Información', icon: Info },
  { id: 'team', label: 'Equipo', icon: Users },
  { id: 'objectives', label: 'Objetivos', icon: Target },
  { id: 'events', label: 'Eventos', icon: Zap },
  { id: 'questionnaires', label: 'Cuestionarios', icon: BookOpen },
  { id: 'risks', label: 'Riesgos', icon: ShieldAlert },
  { id: 'kri', label: 'KRI', icon: BarChart3 },
  { id: 'cycle', label: 'Ciclo COSO', icon: Activity },
  { id: 'files', label: 'Evidencias', icon: Paperclip },
  { id: 'entity', label: 'Perfil entidad', icon: Building2 },
  { id: 'report', label: 'Informe', icon: FileSignature },
];

// ─── KPI data ─────────────────────────────────────────────────────────────────

interface KpiData {
  instancesTotal: number;
  instancesApproved: number;
  avgProgress: number;
  risksTotal: number;
  risksCritical: number;
  risksHigh: number;
  krisTotal: number;
  krisRed: number;
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function ProjectDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const canManage = user?.role === 'ADMIN' || user?.role === 'GERENTE';
  // Backend (project.routes): estado del proyecto y etapa del informe → ADMIN/GERENTE/SUPERVISOR (asignado)
  const canAdvance = canManage || user?.role === 'SUPERVISOR';
  // Backend (files.routes): subida de archivos → ADMIN/GERENTE/SUPERVISOR/AUDITOR
  const canUpload = canAdvance || user?.role === 'AUDITOR';

  const [project, setProject] = useState<AuditProject | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>('info');
  const [changingStatus, setChangingStatus] = useState(false);
  const [showStatusMenu, setShowStatusMenu] = useState(false);
  const [kpis, setKpis] = useState<KpiData | null>(null);

  const fetchProject = async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get<ApiResponse<AuditProject>>(`/projects/${id}`);
      if (data.success && data.data) setProject(data.data);
    } catch {
      setError('Error al cargar el proyecto');
    } finally {
      setLoading(false);
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: fetchProject se recrea en cada render; la recarga debe depender solo del id de la ruta
  useEffect(() => {
    fetchProject();
  }, [id]);

  useEffect(() => {
    if (!id) return;
    (async () => {
      try {
        const [instResp, totResp, critResp, highResp, kriResp, kriRedResp] = await Promise.all([
          api.get<ApiResponse<PaginatedResult<QuestionnaireInstanceSummary>>>(
            `/questionnaires/instances?projectId=${id}&limit=50`,
          ),
          api.get<ApiResponse<PaginatedResult<Risk>>>(`/risks?projectId=${id}&limit=1`),
          api.get<ApiResponse<PaginatedResult<Risk>>>(
            `/risks?projectId=${id}&riskLevel=CRITICO&limit=1`,
          ),
          api.get<ApiResponse<PaginatedResult<Risk>>>(
            `/risks?projectId=${id}&riskLevel=ALTO&limit=1`,
          ),
          api.get<ApiResponse<PaginatedResult<KRI>>>(`/kri?projectId=${id}&limit=1`),
          api.get<ApiResponse<PaginatedResult<KRI>>>(`/kri?projectId=${id}&status=RED&limit=1`),
        ]);
        const instances = instResp.data.data?.items ?? [];
        const totalProgress = instances.reduce((sum, inst) => {
          const pct =
            inst.progress.total > 0 ? (inst.progress.answered / inst.progress.total) * 100 : 0;
          return sum + pct;
        }, 0);
        setKpis({
          instancesTotal: instResp.data.data?.totalCount ?? instances.length,
          instancesApproved: instances.filter((i) => i.status === 'APROBADO').length,
          avgProgress: instances.length > 0 ? Math.round(totalProgress / instances.length) : 0,
          risksTotal: totResp.data.data?.totalCount ?? 0,
          risksCritical: critResp.data.data?.totalCount ?? 0,
          risksHigh: highResp.data.data?.totalCount ?? 0,
          krisTotal: kriResp.data.data?.totalCount ?? 0,
          krisRed: kriRedResp.data.data?.totalCount ?? 0,
        });
      } catch {
        /* ignore */
      }
    })();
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

  if (error && !project) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" onClick={() => navigate('/projects')}>
          <ArrowLeft className="size-4" /> Volver a Proyectos
        </Button>
        <ErrorMessage message={error ?? 'Proyecto no encontrado'} />
      </div>
    );
  }

  if (!project) return null;

  const allowedTransitions = VALID_TRANSITIONS[project.status] ?? [];

  return (
    <div className="space-y-6">
      {/* Breadcrumb + back */}
      <div className="flex items-center gap-2 text-[12.5px] text-[var(--ds-fg-muted)]">
        <Link to="/projects" className="hover:text-[var(--ds-primary)] transition-colors">
          Proyectos
        </Link>
        <ChevronRight className="size-3.5" />
        <span className="text-[var(--ds-fg)]">{project.name}</span>
      </div>

      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => navigate('/projects')}
            className="mt-0.5 text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)] transition-colors"
          >
            <ArrowLeft className="size-4.5" />
          </button>
          <div>
            <h1 className="text-[22px] font-bold tracking-tight text-[var(--ds-fg)]">
              {project.name}
            </h1>
            <p className="text-[13px] text-[var(--ds-fg-muted)]">
              {project.client?.businessName ?? 'Empresa no disponible'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <StatusBadge status={project.status} />
          {canAdvance && allowedTransitions.length > 0 && (
            <div className="relative">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowStatusMenu((v) => !v)}
                disabled={changingStatus}
              >
                {changingStatus && <Loader2 className="size-3 animate-spin" />}
                Cambiar Estado
                <ChevronDown className="size-3" />
              </Button>
              {showStatusMenu && (
                <div
                  className="absolute right-0 top-full z-20 mt-1 w-52 rounded-xl border bg-card py-1 shadow-lg"
                  style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
                >
                  {allowedTransitions.map((s) => (
                    <button
                      type="button"
                      key={s}
                      onClick={() => handleStatusChange(s)}
                      className="flex w-full items-center gap-2 px-4 py-2.5 text-[13px] text-[var(--ds-fg)] hover:bg-[var(--ds-hover)] transition-colors"
                    >
                      <span className="text-[var(--ds-fg-subtle)]">→</span>
                      {STATUS_LABELS[s]}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {error && <ErrorMessage message={error} />}

      {/* KPI grid */}
      {kpis && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <KpiCard
            label="Avance cuestionarios"
            value={
              <div className="flex items-center gap-3">
                <ProgressRing pct={kpis.avgProgress} />
                <span>{kpis.avgProgress}%</span>
              </div>
            }
            delta={`${kpis.instancesApproved}/${kpis.instancesTotal} aprobados`}
          />
          <KpiCard
            label="Riesgos identificados"
            value={kpis.risksTotal}
            delta={
              <span className="flex items-center gap-1.5">
                {kpis.risksCritical > 0 && (
                  <span
                    className="rounded-full px-1.5 text-[10.5px] font-medium"
                    style={{
                      background: RISK_LEVEL_CSS.CRITICO.bg,
                      color: RISK_LEVEL_CSS.CRITICO.color,
                    }}
                  >
                    {kpis.risksCritical} crítico{kpis.risksCritical !== 1 ? 's' : ''}
                  </span>
                )}
                {kpis.risksHigh > 0 && (
                  <span
                    className="rounded-full px-1.5 text-[10.5px] font-medium"
                    style={{ background: RISK_LEVEL_CSS.ALTO.bg, color: RISK_LEVEL_CSS.ALTO.color }}
                  >
                    {kpis.risksHigh} alto{kpis.risksHigh !== 1 ? 's' : ''}
                  </span>
                )}
                {kpis.risksCritical === 0 && kpis.risksHigh === 0 && 'Sin críticos ni altos'}
              </span>
            }
            valueColor={kpis.risksCritical > 0 ? 'var(--color-risk-crit)' : undefined}
          />
          <KpiCard
            label="KRIs monitoreados"
            value={kpis.krisTotal}
            delta={kpis.krisRed > 0 ? `${kpis.krisRed} en rojo` : 'Todos en control'}
            valueColor={kpis.krisRed > 0 ? 'var(--color-status-red)' : undefined}
          />
          <KpiCard
            label="Período de evaluación"
            value={
              <span className="text-[14px] font-semibold">
                {new Date(project.evaluationPeriodStart).toLocaleDateString('es-BO', {
                  month: 'short',
                  year: 'numeric',
                })}
              </span>
            }
            delta={`al ${new Date(project.evaluationPeriodEnd).toLocaleDateString('es-BO', { month: 'short', year: 'numeric' })}`}
          />
        </div>
      )}

      {/* Tabs */}
      <div style={{ borderBottom: '1px solid var(--ds-border)' }}>
        <nav className="-mb-px flex gap-1 overflow-x-auto">
          {TABS.map(({ id: tabId, label, icon: Icon }) => (
            <button
              type="button"
              key={tabId}
              onClick={() => setActiveTab(tabId)}
              className="flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-3 text-[13px] font-medium transition-colors"
              style={
                activeTab === tabId
                  ? { borderColor: 'var(--ds-accent)', color: 'var(--ds-fg)' }
                  : { borderColor: 'transparent', color: 'var(--ds-fg-muted)' }
              }
            >
              <Icon className="size-3.5" />
              {label}
            </button>
          ))}
        </nav>
      </div>

      {/* Tab Content */}
      <div>
        {activeTab === 'info' && (
          <InfoTab project={project} canManage={canManage} onUpdated={fetchProject} />
        )}
        {activeTab === 'team' && (
          <TeamTab project={project} canManage={canManage} onUpdated={fetchProject} />
        )}
        {activeTab === 'objectives' && (
          <ObjectivesPanel projectId={project.id} canManage={canManage} />
        )}
        {activeTab === 'events' && (
          <RiskEventsPanel
            projectId={project.id}
            canWrite={canManage || user?.role === 'AUDITOR'}
          />
        )}
        {activeTab === 'questionnaires' && <QuestionnaireTab projectId={project.id} />}
        {activeTab === 'risks' && <RisksTab projectId={project.id} />}
        {activeTab === 'kri' && <KRITab projectId={project.id} />}
        {activeTab === 'cycle' && <CosoCyclePanel projectId={project.id} />}
        {activeTab === 'files' && <FilesTab projectId={project.id} canManage={canUpload} />}
        {activeTab === 'entity' && (
          <EntityProfileTab project={project} canManage={canManage} onUpdated={fetchProject} />
        )}
        {activeTab === 'report' && (
          <ReportStageTab
            project={project}
            canManage={canManage}
            canAdvance={canAdvance}
            onUpdated={fetchProject}
          />
        )}
      </div>
    </div>
  );
}

// ─── Progress Ring ────────────────────────────────────────────────────────────

function ProgressRing({ pct }: { pct: number }) {
  const r = 18;
  const circ = 2 * Math.PI * r;
  const dash = (pct / 100) * circ;
  return (
    <div className="relative size-10 shrink-0">
      <svg className="size-10 -rotate-90" viewBox="0 0 44 44" aria-hidden="true">
        <circle cx="22" cy="22" r={r} fill="none" stroke="var(--ds-bg-sunken)" strokeWidth="4" />
        <circle
          cx="22"
          cy="22"
          r={r}
          fill="none"
          stroke="var(--ds-accent)"
          strokeWidth="4"
          strokeDasharray={`${dash} ${circ}`}
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

// ─── Info Tab ─────────────────────────────────────────────────────────────────

function ReportHeaderCard({
  project,
  canManage,
  onUpdated,
}: {
  project: AuditProject;
  canManage: boolean;
  onUpdated: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(() => reportFieldsFrom(project));
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!editing) setValue(reportFieldsFrom(project));
  }, [project, editing]);

  const save = async () => {
    setSaving(true);
    try {
      await api.put(`/projects/${project.id}`, reportFieldsPayload(value));
      toast.success('Datos del informe actualizados');
      setEditing(false);
      onUpdated();
    } catch (err) {
      toastError(err, 'Error al guardar los datos del informe');
    } finally {
      setSaving(false);
    }
  };

  const fmtDate = (d?: string | null) =>
    d
      ? new Date(d).toLocaleDateString('es-BO', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
          timeZone: 'UTC',
        })
      : '—';

  return (
    <SectionCard title="Encabezado del informe (G/CE-018 v2 §7.2.1)">
      {editing ? (
        <div className="space-y-4">
          <ReportFieldsEditor value={value} onChange={setValue} idPrefix="pd-rf" />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => setEditing(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={save}
              disabled={saving}
              className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90"
            >
              {saving && <Loader2 className="size-3.5 animate-spin" />}
              Guardar
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <InfoRow label="Fecha de corte" value={fmtDate(project.fechaCorte)} />
          <InfoRow label="Origen de la orden" value={project.origenOrden || '—'} />
          <InfoRow
            label="Categorías de objetivos"
            value={
              (project.categoriasObjetivos ?? []).length > 0
                ? (project.categoriasObjetivos ?? [])
                    .map((c) => CATEGORIA_LABELS[c] ?? c)
                    .join(', ')
                : '—'
            }
          />
          <InfoRow
            label="Informes de responsabilidad"
            value={
              (project.informesResponsabilidad ?? []).length > 0 ? (
                <ul className="list-disc pl-4">
                  {(project.informesResponsabilidad ?? []).map((s, i) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: Lista de solo lectura sin id estable; no se reordena ni mantiene estado por ítem
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              ) : (
                '—'
              )
            }
          />
          {canManage && (
            <div className="flex justify-end">
              <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
                Editar
              </Button>
            </div>
          )}
        </div>
      )}
    </SectionCard>
  );
}

function InfoTab({
  project,
  canManage,
  onUpdated,
}: {
  project: AuditProject;
  canManage: boolean;
  onUpdated: () => void;
}) {
  const fmt = (d: string) =>
    new Date(d).toLocaleDateString('es-BO', { year: 'numeric', month: 'long', day: 'numeric' });

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <SectionCard title="Datos del Proyecto">
        <div className="space-y-4">
          <InfoRow label="Nombre" value={project.name} />
          <InfoRow label="Empresa cliente" value={project.client?.businessName ?? '—'} />
          <InfoRow label="Estado" value={<StatusBadge status={project.status} />} />
          <InfoRow
            label="Período de evaluación"
            value={`${fmt(project.evaluationPeriodStart)} — ${fmt(project.evaluationPeriodEnd)}`}
          />
          {project.scope && (
            <InfoRow
              label="Alcance"
              value={<span className="whitespace-pre-wrap">{project.scope}</span>}
            />
          )}
        </div>
      </SectionCard>

      <SectionCard title="Fechas del sistema">
        <div className="space-y-4">
          <InfoRow label="Fecha de creación" value={fmt(project.createdAt)} />
          <InfoRow label="Última actualización" value={fmt(project.updatedAt)} />
        </div>
      </SectionCard>

      <div className="lg:col-span-2">
        <ReportHeaderCard project={project} canManage={canManage} onUpdated={onUpdated} />
      </div>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--ds-fg-subtle)]">
        {label}
      </p>
      <div className="mt-1 text-[13px] text-[var(--ds-fg)]">{value}</div>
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
  const [team, setTeam] = useState<ProjectTeam | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);

  // GET /projects/:id/team es legible por todos los roles con acceso al proyecto
  // (incl. AUDITOR); /users es solo ADMIN y no debe usarse para mostrar el equipo.
  // biome-ignore lint/correctness/useExhaustiveDependencies: managerId/supervisorId/auditors son disparadores intencionales: recargar el equipo cuando cambia su composición
  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get<ApiResponse<ProjectTeam>>(`/projects/${project.id}/team`);
        if (data.success && data.data) setTeam(data.data);
      } catch (e) {
        toastError(e, 'Error al cargar el equipo del proyecto');
      } finally {
        setLoading(false);
      }
    })();
  }, [project.id, project.managerId, project.supervisorId, project.auditors]);

  if (loading)
    return (
      <div className="flex justify-center py-12">
        <LoadingSpinner size="lg" />
      </div>
    );

  const manager = team?.manager ?? undefined;
  const supervisor = team?.supervisor ?? undefined;
  const auditors = team?.auditors ?? [];

  return (
    <div className="space-y-4">
      {canManage && (
        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
            <Pencil className="size-3.5" /> Editar Equipo
          </Button>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <MemberCard roleLabel="Gerente" user={manager} />
        <MemberCard roleLabel="Supervisor" user={supervisor} />
        <SectionCard title="Auditores">
          {auditors.length === 0 ? (
            <p className="text-[13px] text-[var(--ds-fg-muted)]">Sin auditores asignados</p>
          ) : (
            <ul className="space-y-3">
              {auditors.map(
                (u) =>
                  u && (
                    <li key={u.id} className="flex items-center gap-2.5">
                      <AvatarChip name={u.fullName} size="sm" />
                      <div>
                        <p className="text-[13px] font-medium text-[var(--ds-fg)]">{u.fullName}</p>
                        <p className="text-[11.5px] text-[var(--ds-fg-muted)]">{u.email}</p>
                      </div>
                    </li>
                  ),
              )}
            </ul>
          )}
        </SectionCard>
      </div>

      {editing && (
        <AssignTeamModal
          project={project}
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

function MemberCard({ roleLabel, user }: { roleLabel: string; user?: TeamMember }) {
  return (
    <SectionCard title={roleLabel}>
      {!user ? (
        <p className="text-[13px] text-[var(--ds-fg-muted)]">No asignado</p>
      ) : (
        <div className="flex items-center gap-3">
          <AvatarChip name={user.fullName} size="lg" />
          <div>
            <p className="text-[13px] font-semibold text-[var(--ds-fg)]">{user.fullName}</p>
            <p className="text-[11.5px] text-[var(--ds-fg-muted)]">{user.email}</p>
          </div>
        </div>
      )}
    </SectionCard>
  );
}

function AvatarChip({ name, size = 'sm' }: { name: string; size?: 'sm' | 'lg' }) {
  const initials = name
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0] ?? '')
    .join('')
    .toUpperCase();
  const dim = size === 'lg' ? 'size-10 text-[13px]' : 'size-8 text-[11.5px]';
  return (
    <div
      className={`${dim} shrink-0 rounded-full flex items-center justify-center font-bold text-white`}
      style={{ background: 'var(--ds-primary)' }}
    >
      {initials}
    </div>
  );
}

// ─── Questionnaire Tab ────────────────────────────────────────────────────────

function QuestionnaireTab({ projectId }: { projectId: string }) {
  const [instances, setInstances] = useState<QuestionnaireInstanceSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get<ApiResponse<PaginatedResult<QuestionnaireInstanceSummary>>>(
          `/questionnaires/instances?projectId=${projectId}&limit=50`,
        );
        if (data.success && data.data) setInstances(data.data.items);
      } catch {
        /* ignore */
      } finally {
        setLoading(false);
      }
    })();
  }, [projectId]);

  if (loading)
    return (
      <div className="flex justify-center py-12">
        <LoadingSpinner size="lg" />
      </div>
    );

  if (instances.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-[var(--ds-fg-muted)]">
        <BookOpen className="size-10 opacity-30" />
        <p className="text-[13px]">No hay cuestionarios asignados a este proyecto</p>
      </div>
    );
  }

  return (
    <div
      className="rounded-[var(--ds-radius-card,14px)] border bg-card overflow-hidden"
      style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
    >
      <table className="w-full text-[13px]">
        <thead>
          <tr
            className="border-b text-left text-[11px] uppercase tracking-[0.04em] text-[var(--ds-fg-subtle)]"
            style={{ borderColor: 'var(--ds-border)', background: 'var(--ds-bg-sunken)' }}
          >
            <th className="px-4 py-3 font-medium">Cuestionario</th>
            <th className="px-4 py-3 font-medium">Estado</th>
            <th className="px-4 py-3 font-medium">Progreso</th>
          </tr>
        </thead>
        <tbody>
          {instances.map((inst) => {
            const pct =
              inst.progress.total > 0
                ? Math.round((inst.progress.answered / inst.progress.total) * 100)
                : 0;
            const css = APPROVAL_CSS[inst.status] ?? {
              bg: 'var(--ds-bg-sunken)',
              color: 'var(--ds-fg-muted)',
            };
            return (
              <tr
                key={inst.id}
                className="border-b last:border-0 hover:bg-[var(--ds-hover)] transition-colors"
                style={{ borderColor: 'var(--ds-border)' }}
              >
                <td className="px-4 py-3">
                  <div className="font-semibold text-[13px]" style={{ color: 'var(--ds-primary)' }}>
                    {inst.template.formCode}
                  </div>
                  <div className="text-[11.5px] text-[var(--ds-fg-muted)]">
                    {inst.template.name}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <span
                    className="inline-flex items-center rounded-full px-2 py-0.5 text-[11.5px] font-medium"
                    style={{ background: css.bg, color: css.color }}
                  >
                    {APPROVAL_LABELS[inst.status] ?? inst.status}
                  </span>
                </td>
                <td className="px-4 py-3 min-w-[160px]">
                  <div className="mb-1 text-[11.5px] text-[var(--ds-fg-muted)]">
                    {inst.progress.answered}/{inst.progress.total} · {pct}%
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[var(--ds-bg-sunken)]">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${pct}%`,
                        background: pct === 100 ? 'var(--color-status-green)' : 'var(--ds-accent)',
                      }}
                    />
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ─── Risks Tab ────────────────────────────────────────────────────────────────

function RisksTab({ projectId }: { projectId: string }) {
  const [risks, setRisks] = useState<Risk[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get<ApiResponse<PaginatedResult<Risk>>>(
          `/risks?projectId=${projectId}&limit=50`,
        );
        if (data.success && data.data) setRisks(data.data.items);
      } catch {
        /* ignore */
      } finally {
        setLoading(false);
      }
    })();
  }, [projectId]);

  if (loading)
    return (
      <div className="flex justify-center py-12">
        <LoadingSpinner size="lg" />
      </div>
    );

  if (risks.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-[var(--ds-fg-muted)]">
        <ShieldAlert className="size-10 opacity-30" />
        <p className="text-[13px]">No hay riesgos registrados para este proyecto</p>
      </div>
    );
  }

  return (
    <div
      className="rounded-[var(--ds-radius-card,14px)] border bg-card overflow-hidden"
      style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
    >
      <table className="w-full text-[13px]">
        <thead>
          <tr
            className="border-b text-left text-[11px] uppercase tracking-[0.04em] text-[var(--ds-fg-subtle)]"
            style={{ borderColor: 'var(--ds-border)', background: 'var(--ds-bg-sunken)' }}
          >
            <th className="px-4 py-3 font-medium">Descripción</th>
            <th className="px-4 py-3 font-medium">Nivel</th>
            <th className="px-4 py-3 font-medium">Componente</th>
            <th className="px-4 py-3 font-medium">P×I</th>
          </tr>
        </thead>
        <tbody>
          {risks.map((risk) => {
            const css = RISK_LEVEL_CSS[risk.riskLevel] ?? {
              bg: 'var(--ds-bg-sunken)',
              color: 'var(--ds-fg-muted)',
            };
            return (
              <tr
                key={risk.id}
                className="border-b last:border-0 hover:bg-[var(--ds-hover)] transition-colors"
                style={{ borderColor: 'var(--ds-border)' }}
              >
                <td className="px-4 py-3 max-w-[340px]">
                  <p className="text-[13px] text-[var(--ds-fg)] line-clamp-2">{risk.description}</p>
                </td>
                <td className="px-4 py-3">
                  <span
                    className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11.5px] font-medium"
                    style={{ background: css.bg, color: css.color }}
                  >
                    {risk.riskLevel}
                  </span>
                </td>
                <td className="px-4 py-3 text-[12.5px] text-[var(--ds-fg-muted)]">
                  {risk.component?.name ?? '—'}
                </td>
                <td className="px-4 py-3 text-[12.5px] font-mono text-[var(--ds-fg-muted)]">
                  {risk.probability}×{risk.impact}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ─── KRI Tab ──────────────────────────────────────────────────────────────────

function KRITab({ projectId }: { projectId: string }) {
  const [kris, setKris] = useState<KRI[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get<ApiResponse<PaginatedResult<KRI>>>(
          `/kri?projectId=${projectId}&limit=50`,
        );
        if (data.success && data.data) setKris(data.data.items);
      } catch {
        /* ignore */
      } finally {
        setLoading(false);
      }
    })();
  }, [projectId]);

  if (loading)
    return (
      <div className="flex justify-center py-12">
        <LoadingSpinner size="lg" />
      </div>
    );

  if (kris.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-[var(--ds-fg-muted)]">
        <BarChart3 className="size-10 opacity-30" />
        <p className="text-[13px]">No hay KRIs configurados para este proyecto</p>
      </div>
    );
  }

  return (
    <div
      className="rounded-[var(--ds-radius-card,14px)] border bg-card overflow-hidden"
      style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
    >
      <table className="w-full text-[13px]">
        <thead>
          <tr
            className="border-b text-left text-[11px] uppercase tracking-[0.04em] text-[var(--ds-fg-subtle)]"
            style={{ borderColor: 'var(--ds-border)', background: 'var(--ds-bg-sunken)' }}
          >
            <th className="px-4 py-3 font-medium">Indicador</th>
            <th className="px-4 py-3 font-medium">Componente</th>
            <th className="px-4 py-3 font-medium">Frecuencia</th>
            <th className="px-4 py-3 font-medium">Valor actual</th>
            <th className="px-4 py-3 font-medium">Estado</th>
          </tr>
        </thead>
        <tbody>
          {kris.map((kri) => {
            const latestStatus = kri.latestMeasurement?.status;
            const css = latestStatus ? KRI_STATUS_CSS[latestStatus] : null;
            return (
              <tr
                key={kri.id}
                className="border-b last:border-0 hover:bg-[var(--ds-hover)] transition-colors"
                style={{ borderColor: 'var(--ds-border)' }}
              >
                <td className="px-4 py-3">
                  <div className="font-semibold text-[13px] text-[var(--ds-fg)]">{kri.name}</div>
                  {kri.description && (
                    <div className="text-[11.5px] text-[var(--ds-fg-muted)] line-clamp-1">
                      {kri.description}
                    </div>
                  )}
                </td>
                <td className="px-4 py-3 text-[12.5px] text-[var(--ds-fg-muted)]">
                  {kri.component?.name ?? '—'}
                </td>
                <td className="px-4 py-3 text-[12.5px] text-[var(--ds-fg-muted)]">
                  {kri.frequency}
                </td>
                <td className="px-4 py-3 font-mono text-[13px] text-[var(--ds-fg)]">
                  {kri.latestMeasurement ? (
                    `${kri.latestMeasurement.value}${kri.unit ? ` ${kri.unit}` : ''}`
                  ) : (
                    <span className="text-[var(--ds-fg-subtle)]">—</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  {css ? (
                    <span
                      className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11.5px] font-medium"
                      style={{ background: css.bg, color: css.color }}
                    >
                      {css.label}
                    </span>
                  ) : (
                    <span className="text-[12px] text-[var(--ds-fg-subtle)]">Sin medición</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ─── Files Tab ────────────────────────────────────────────────────────────────

function FilesTab({ projectId, canManage }: { projectId: string; canManage: boolean }) {
  return (
    <div
      className="rounded-[var(--ds-radius-card,14px)] border bg-card p-6"
      style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
    >
      <h3 className="mb-4 text-[13px] font-semibold text-[var(--ds-fg)]">
        Papeles de trabajo y evidencias
      </h3>
      <FileAttachments entityType="AuditProject" entityId={projectId} readOnly={!canManage} />
    </div>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function SectionCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div
      className="rounded-[var(--ds-radius-card,14px)] border bg-card p-5 space-y-4"
      style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
    >
      <h3 className="text-[13px] font-semibold text-[var(--ds-fg)]">{title}</h3>
      {children}
    </div>
  );
}

// ─── Assign Team Modal ────────────────────────────────────────────────────────

function AssignTeamModal({
  project,
  onClose,
  onSuccess,
}: {
  project: AuditProject;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const fieldId = useId();
  const [managerId, setManagerId] = useState(project.managerId);
  const [supervisorId, setSupervisorId] = useState(project.supervisorId);
  const [auditorIds, setAuditorIds] = useState<string[]>(
    project.auditors?.map((a) => a.auditorId) ?? [],
  );
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [users, setUsers] = useState<AssignableUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);

  useEffect(() => {
    fetchAssignableUsers()
      .then(setUsers)
      .catch((e) => {
        setErr('Error al cargar usuarios asignables');
        toastError(e, 'Error al cargar usuarios asignables');
      })
      .finally(() => setLoadingUsers(false));
  }, []);

  // Criterio unificado con ProjectsPage (lib/roles). Se conservan los asignados
  // actuales aunque no cumplan el criterio, para no perder el valor al editar.
  const currentAuditorIds = project.auditors?.map((a) => a.auditorId) ?? [];
  const byRoles = (roles: string[], keepIds: string[]) =>
    users.filter((u) => roles.includes(u.role) || keepIds.includes(u.id));
  const managers = byRoles(TEAM_ROLES.manager, [project.managerId]);
  const supervisors = byRoles(TEAM_ROLES.supervisor, [project.supervisorId]);
  const auditorOptions = byRoles(TEAM_ROLES.auditor, currentAuditorIds);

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

  const selectCls =
    'w-full rounded-lg border px-3 py-2 text-[13px] bg-card text-[var(--ds-fg)] outline-none focus:ring-2 focus:ring-[var(--ds-primary)]';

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
        className="w-full max-w-lg rounded-[var(--ds-radius-card,14px)] border bg-card p-6 shadow-lg max-h-[90vh] overflow-y-auto"
        style={{ borderColor: 'var(--ds-border)' }}
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-[var(--ds-fg)]">
            Editar Equipo del Proyecto
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)]"
            aria-label="Cerrar"
          >
            <X className="size-4.5" />
          </button>
        </div>

        {err && <ErrorMessage message={err} className="mb-4" />}

        <div className="space-y-4">
          <div>
            <label
              htmlFor={`${fieldId}-manager`}
              className="mb-1 block text-[13px] font-medium text-[var(--ds-fg)]"
            >
              Gerente *
            </label>
            <select
              id={`${fieldId}-manager`}
              value={managerId}
              onChange={(e) => setManagerId(e.target.value)}
              className={selectCls}
              style={{ borderColor: 'var(--ds-border)' }}
            >
              {loadingUsers && <option value={managerId}>Cargando...</option>}
              {managers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName} ({ROLE_LABELS[u.role]})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor={`${fieldId}-supervisor`}
              className="mb-1 block text-[13px] font-medium text-[var(--ds-fg)]"
            >
              Supervisor *
            </label>
            <select
              id={`${fieldId}-supervisor`}
              value={supervisorId}
              onChange={(e) => setSupervisorId(e.target.value)}
              className={selectCls}
              style={{ borderColor: 'var(--ds-border)' }}
            >
              {loadingUsers && <option value={supervisorId}>Cargando...</option>}
              {supervisors.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName} ({ROLE_LABELS[u.role]})
                </option>
              ))}
            </select>
          </div>
          <div>
            <p className="mb-2 block text-[13px] font-medium text-[var(--ds-fg)]">
              Auditores ({auditorIds.length} seleccionados)
            </p>
            {auditorOptions.length === 0 ? (
              <p className="text-[13px] text-[var(--ds-fg-muted)]">No hay auditores disponibles</p>
            ) : (
              <ul
                className="max-h-48 overflow-y-auto rounded-xl border divide-y"
                style={{ borderColor: 'var(--ds-border)' }}
              >
                {auditorOptions.map((u) => {
                  const checked = auditorIds.includes(u.id);
                  return (
                    <li key={u.id}>
                      <button
                        type="button"
                        onClick={() => toggleAuditor(u.id)}
                        className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-[13px] hover:bg-[var(--ds-hover)] transition-colors"
                      >
                        <span>
                          <span className="font-medium text-[var(--ds-fg)]">{u.fullName}</span>{' '}
                          <span className="text-[var(--ds-fg-muted)]">({u.email})</span>
                        </span>
                        {checked && (
                          <Check
                            className="size-3.5 shrink-0"
                            style={{ color: 'var(--color-status-green)' }}
                          />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={submitting || loadingUsers || users.length === 0}
            className="text-white hover:opacity-90"
            style={{ background: 'var(--ds-primary)' }}
          >
            {submitting && <Loader2 className="size-4 animate-spin" />}
            Guardar
          </Button>
        </div>
      </div>
    </div>
  );
}

// ─── EntityProfile Tab (CGR § 4) ──────────────────────────────────────────────

const REPORT_STAGE_LABEL: Record<ReportStage, string> = {
  PENDIENTE: 'Pendiente',
  EVALUACION_COMPLETA: 'Evaluación completa',
  INFORME_BORRADOR: 'Informe borrador',
  INFORME_REVISADO: 'Informe revisado',
  INFORME_FINAL: 'Informe final',
  ENTREGADO: 'Entregado',
};

const REPORT_STAGE_TRANSITIONS: Record<ReportStage, ReportStage[]> = {
  PENDIENTE: ['EVALUACION_COMPLETA'],
  EVALUACION_COMPLETA: ['INFORME_BORRADOR'],
  INFORME_BORRADOR: ['INFORME_REVISADO', 'EVALUACION_COMPLETA'],
  INFORME_REVISADO: ['INFORME_FINAL', 'INFORME_BORRADOR'],
  INFORME_FINAL: ['ENTREGADO', 'INFORME_REVISADO'],
  ENTREGADO: [],
};

function EntityProfileTab({
  project,
  canManage,
  onUpdated,
}: {
  project: AuditProject;
  canManage: boolean;
  onUpdated: () => void;
}) {
  const initial = (project.entityProfile ?? {}) as EntityProfile;
  const [naturalezaJuridica, setNaturalezaJuridica] = useState(initial.naturaleza_juridica ?? '');
  const [sectorEconomico, setSectorEconomico] = useState(initial.sector_economico ?? '');
  const [empleados, setEmpleados] = useState<string>(
    String(initial.tamano_operacional?.empleados ?? ''),
  );
  const [presupuesto, setPresupuesto] = useState<string>(
    String(initial.tamano_operacional?.presupuesto ?? ''),
  );
  const [cambios, setCambios] = useState<string[]>(initial.cambios_recientes ?? []);
  const [evaluaciones, setEvaluaciones] = useState<
    Array<{ fecha: string; resultado: string; fuente: string }>
  >(initial.evaluaciones_previas ?? []);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.put(`/projects/${project.id}`, {
        entityProfile: {
          naturaleza_juridica: naturalezaJuridica || undefined,
          sector_economico: sectorEconomico || undefined,
          tamano_operacional: {
            empleados: empleados ? Number(empleados) : undefined,
            presupuesto: presupuesto ? Number(presupuesto) : undefined,
          },
          cambios_recientes: cambios.filter((c) => c.trim().length > 0),
          evaluaciones_previas: evaluaciones,
        },
      });
      toast.success('Perfil de entidad guardado');
      onUpdated();
    } catch (err) {
      toastError(err, 'Error al guardar el perfil de entidad');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div
        className="rounded-[var(--ds-radius-card,14px)] border bg-card p-5"
        style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
      >
        <h3 className="mb-1 text-[14px] font-semibold text-[var(--ds-fg)]">
          Conocimiento de la Entidad (CGR § 4)
        </h3>
        <p className="mb-4 text-[12px] text-[var(--ds-fg-muted)]">
          Información estructurada que sustenta el alcance de la evaluación y los criterios
          aplicados.
        </p>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <label className="block">
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--ds-fg-muted)]">
              Naturaleza jurídica
            </div>
            <input
              value={naturalezaJuridica}
              disabled={!canManage}
              onChange={(e) => setNaturalezaJuridica(e.target.value)}
              className="w-full rounded-lg border bg-card px-3 py-2 text-[13px] outline-none focus:ring-2 focus:ring-[var(--ds-primary)]"
              style={{ borderColor: 'var(--ds-border)' }}
            />
          </label>
          <label className="block">
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--ds-fg-muted)]">
              Sector económico
            </div>
            <input
              value={sectorEconomico}
              disabled={!canManage}
              onChange={(e) => setSectorEconomico(e.target.value)}
              className="w-full rounded-lg border bg-card px-3 py-2 text-[13px] outline-none focus:ring-2 focus:ring-[var(--ds-primary)]"
              style={{ borderColor: 'var(--ds-border)' }}
            />
          </label>
          <label className="block">
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--ds-fg-muted)]">
              Empleados
            </div>
            <input
              type="number"
              min={0}
              value={empleados}
              disabled={!canManage}
              onChange={(e) => setEmpleados(e.target.value)}
              className="w-full rounded-lg border bg-card px-3 py-2 text-[13px] outline-none focus:ring-2 focus:ring-[var(--ds-primary)]"
              style={{ borderColor: 'var(--ds-border)' }}
            />
          </label>
          <label className="block">
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--ds-fg-muted)]">
              Presupuesto anual (BOB)
            </div>
            <input
              type="number"
              min={0}
              value={presupuesto}
              disabled={!canManage}
              onChange={(e) => setPresupuesto(e.target.value)}
              className="w-full rounded-lg border bg-card px-3 py-2 text-[13px] outline-none focus:ring-2 focus:ring-[var(--ds-primary)]"
              style={{ borderColor: 'var(--ds-border)' }}
            />
          </label>
        </div>

        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ds-fg-muted)]">
              Cambios recientes
            </div>
            {canManage && (
              <Button size="sm" variant="outline" onClick={() => setCambios([...cambios, ''])}>
                <Plus className="mr-1 size-3.5" /> Agregar
              </Button>
            )}
          </div>
          <ul className="space-y-2">
            {cambios.map((c, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: Lista editable de strings sin id; una key por contenido remontaría el input en cada tecla
              <li key={i} className="flex items-start gap-2">
                <input
                  value={c}
                  disabled={!canManage}
                  onChange={(e) =>
                    setCambios(cambios.map((x, idx) => (idx === i ? e.target.value : x)))
                  }
                  className="flex-1 rounded-lg border bg-card px-3 py-2 text-[13px] outline-none"
                  style={{ borderColor: 'var(--ds-border)' }}
                />
                {canManage && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setCambios(cambios.filter((_, idx) => idx !== i))}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                )}
              </li>
            ))}
            {cambios.length === 0 && (
              <li className="text-[12.5px] text-[var(--ds-fg-muted)]">Sin cambios registrados.</li>
            )}
          </ul>
        </div>

        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ds-fg-muted)]">
              Evaluaciones previas
            </div>
            {canManage && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setEvaluaciones([...evaluaciones, { fecha: '', resultado: '', fuente: '' }])
                }
              >
                <Plus className="mr-1 size-3.5" /> Agregar
              </Button>
            )}
          </div>
          <div className="space-y-2">
            {evaluaciones.map((ev, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: Lista editable de strings sin id; una key por contenido remontaría el input en cada tecla
              <div key={i} className="grid grid-cols-1 gap-2 md:grid-cols-[140px,1fr,180px,auto]">
                <input
                  placeholder="Fecha"
                  value={ev.fecha}
                  disabled={!canManage}
                  onChange={(e) =>
                    setEvaluaciones(
                      evaluaciones.map((x, idx) =>
                        idx === i ? { ...x, fecha: e.target.value } : x,
                      ),
                    )
                  }
                  className="rounded-lg border bg-card px-3 py-2 text-[13px]"
                  style={{ borderColor: 'var(--ds-border)' }}
                />
                <input
                  placeholder="Resultado"
                  value={ev.resultado}
                  disabled={!canManage}
                  onChange={(e) =>
                    setEvaluaciones(
                      evaluaciones.map((x, idx) =>
                        idx === i ? { ...x, resultado: e.target.value } : x,
                      ),
                    )
                  }
                  className="rounded-lg border bg-card px-3 py-2 text-[13px]"
                  style={{ borderColor: 'var(--ds-border)' }}
                />
                <input
                  placeholder="Fuente"
                  value={ev.fuente}
                  disabled={!canManage}
                  onChange={(e) =>
                    setEvaluaciones(
                      evaluaciones.map((x, idx) =>
                        idx === i ? { ...x, fuente: e.target.value } : x,
                      ),
                    )
                  }
                  className="rounded-lg border bg-card px-3 py-2 text-[13px]"
                  style={{ borderColor: 'var(--ds-border)' }}
                />
                {canManage && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setEvaluaciones(evaluaciones.filter((_, idx) => idx !== i))}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                )}
              </div>
            ))}
            {evaluaciones.length === 0 && (
              <p className="text-[12.5px] text-[var(--ds-fg-muted)]">Sin evaluaciones previas.</p>
            )}
          </div>
        </div>

        {canManage && (
          <div className="mt-5 flex justify-end">
            <Button
              onClick={handleSave}
              disabled={saving}
              style={{ background: 'var(--ds-primary)', color: 'white' }}
            >
              {saving ? (
                <Loader2 className="mr-2 size-4 animate-spin" />
              ) : (
                <Save className="mr-2 size-4" />
              )}
              Guardar perfil
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Report Stage Tab (CGR § 7.3) ─────────────────────────────────────────────

function ReportStageTab({
  project,
  canManage,
  canAdvance,
  onUpdated,
}: {
  project: AuditProject;
  canManage: boolean;
  /** Puede avanzar la etapa del informe (ADMIN/GERENTE/SUPERVISOR) */
  canAdvance: boolean;
  onUpdated: () => void;
}) {
  const current = (project.reportStage ?? 'PENDIENTE') as ReportStage;
  const allowed = REPORT_STAGE_TRANSITIONS[current] ?? [];
  const [strengths, setStrengths] = useState<string[]>(project.strengths ?? []);
  const [emphasis, setEmphasis] = useState<string>(project.paragraphEmphasis ?? '');
  const [saving, setSaving] = useState(false);
  const [transitioning, setTransitioning] = useState<ReportStage | null>(null);
  const [comment, setComment] = useState('');
  const [pendingStage, setPendingStage] = useState<ReportStage | null>(null);

  const handleSaveEditorial = async () => {
    setSaving(true);
    try {
      await api.put(`/projects/${project.id}`, {
        strengths: strengths.filter((s) => s.trim()),
        paragraphEmphasis: emphasis || null,
      });
      toast.success('Contenido editorial guardado');
      onUpdated();
    } catch (err) {
      toastError(err, 'Error al guardar contenido editorial');
    } finally {
      setSaving(false);
    }
  };

  const handleTransition = async (stage: ReportStage) => {
    if (comment.trim().length < 3) {
      toastError(
        new Error('motivo'),
        'Indica el motivo del cambio de etapa (queda en la trazabilidad)',
      );
      setPendingStage(null);
      return;
    }
    setTransitioning(stage);
    try {
      await api.patch(`/projects/${project.id}/report-stage`, { stage, comment: comment.trim() });
      setComment('');
      toast.success(`Informe avanzado a "${REPORT_STAGE_LABEL[stage]}"`);
      onUpdated();
    } catch (err) {
      const r = (err as { response?: { data?: { message?: string } } })?.response?.data;
      toastError(err, r?.message ?? 'Error al cambiar estado del informe');
    } finally {
      setTransitioning(null);
      setPendingStage(null);
    }
  };

  const STAGES: ReportStage[] = [
    'PENDIENTE',
    'EVALUACION_COMPLETA',
    'INFORME_BORRADOR',
    'INFORME_REVISADO',
    'INFORME_FINAL',
    'ENTREGADO',
  ];
  const currentIdx = STAGES.indexOf(current);

  return (
    <div className="space-y-5">
      {/* Panel CGR — CPO, deficiencias, muestreos */}
      <CGRDashboardPanel projectId={project.id} />

      {/* Ciclo informe — stepper */}
      <div
        className="rounded-[var(--ds-radius-card,14px)] border bg-card p-5"
        style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
      >
        <h3 className="mb-1 text-[14px] font-semibold text-[var(--ds-fg)]">
          Ciclo del Informe (CGR § 7.3)
        </h3>
        <p className="mb-4 text-[12px] text-[var(--ds-fg-muted)]">
          Etapa actual:{' '}
          <span className="font-semibold text-[var(--ds-primary)]">
            {REPORT_STAGE_LABEL[current]}
          </span>
        </p>

        <ol className="mb-5 flex flex-wrap gap-2">
          {STAGES.map((s, i) => {
            const passed = i <= currentIdx;
            return (
              <li
                key={s}
                className="flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11.5px] font-medium"
                style={{
                  borderColor: passed ? 'var(--ds-primary)' : 'var(--ds-border)',
                  background: passed ? 'var(--ds-primary)' : 'transparent',
                  color: passed ? 'white' : 'var(--ds-fg-muted)',
                }}
              >
                <span className="font-mono">{i + 1}</span>
                <span>{REPORT_STAGE_LABEL[s]}</span>
              </li>
            );
          })}
        </ol>

        {canAdvance && allowed.length > 0 && (
          <div className="space-y-3">
            <label className="block">
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--ds-fg-muted)]">
                Motivo / Justificación *
              </div>
              <input
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                className="w-full rounded-lg border bg-card px-3 py-2 text-[13px]"
                style={{ borderColor: 'var(--ds-border)' }}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              {allowed.map((stage) => (
                <Button
                  key={stage}
                  onClick={() => setPendingStage(stage)}
                  disabled={transitioning !== null}
                  style={{ background: 'var(--ds-accent)', color: '#0F2440' }}
                >
                  {transitioning === stage ? (
                    <Loader2 className="mr-2 size-4 animate-spin" />
                  ) : (
                    <ChevronRight className="mr-2 size-4" />
                  )}
                  {REPORT_STAGE_LABEL[stage]}
                </Button>
              ))}
            </div>
          </div>
        )}

        <ConfirmDialog
          open={pendingStage !== null}
          title="Cambiar etapa del informe"
          message={
            pendingStage
              ? `¿Avanzar el informe a "${REPORT_STAGE_LABEL[pendingStage]}"? Esta acción queda registrada en la trazabilidad.`
              : ''
          }
          confirmLabel="Avanzar"
          variant="default"
          onConfirm={() => {
            if (pendingStage) return handleTransition(pendingStage);
          }}
          onCancel={() => setPendingStage(null)}
        />

        {allowed.length === 0 && (
          <p className="text-[12.5px] text-[var(--ds-fg-muted)]">
            No hay transiciones disponibles desde este estado.
          </p>
        )}
      </div>

      {/* Editorial: fortalezas + énfasis */}
      <div
        className="rounded-[var(--ds-radius-card,14px)] border bg-card p-5"
        style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
      >
        <h3 className="mb-1 text-[14px] font-semibold text-[var(--ds-fg)]">
          Contenido editorial del Informe Ejecutivo
        </h3>
        <p className="mb-4 text-[12px] text-[var(--ds-fg-muted)]">
          Secciones g) Logros y h) Énfasis del Informe Ejecutivo (G/CE-018 v2 § 7.2.1).
        </p>

        <div className="mb-4">
          <div className="mb-2 flex items-center justify-between">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ds-fg-muted)]">
              Logros / fortalezas (sección g)
            </div>
            {canManage && (
              <Button size="sm" variant="outline" onClick={() => setStrengths([...strengths, ''])}>
                <Plus className="mr-1 size-3.5" /> Agregar
              </Button>
            )}
          </div>
          <ul className="space-y-2">
            {strengths.map((s, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: Lista editable de strings sin id; una key por contenido remontaría el input en cada tecla
              <li key={i} className="flex items-start gap-2">
                <input
                  value={s}
                  disabled={!canManage}
                  onChange={(e) =>
                    setStrengths(strengths.map((x, idx) => (idx === i ? e.target.value : x)))
                  }
                  className="flex-1 rounded-lg border bg-card px-3 py-2 text-[13px]"
                  style={{ borderColor: 'var(--ds-border)' }}
                />
                {canManage && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setStrengths(strengths.filter((_, idx) => idx !== i))}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                )}
              </li>
            ))}
            {strengths.length === 0 && (
              <li className="text-[12.5px] text-[var(--ds-fg-muted)]">
                Sin logros documentados (sección se omitirá del PDF).
              </li>
            )}
          </ul>
        </div>

        <label className="block">
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--ds-fg-muted)]">
            Párrafo de énfasis (sección h)
          </div>
          <textarea
            rows={4}
            value={emphasis}
            disabled={!canManage}
            onChange={(e) => setEmphasis(e.target.value)}
            placeholder="Si se deja vacío, se usa el texto por defecto de la guía."
            className="w-full resize-y rounded-lg border bg-card px-3 py-2 text-[13px]"
            style={{ borderColor: 'var(--ds-border)' }}
          />
        </label>

        {canManage && (
          <div className="mt-4 flex justify-end">
            <Button
              onClick={handleSaveEditorial}
              disabled={saving}
              style={{ background: 'var(--ds-primary)', color: 'white' }}
            >
              {saving ? (
                <Loader2 className="mr-2 size-4 animate-spin" />
              ) : (
                <Save className="mr-2 size-4" />
              )}
              Guardar
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

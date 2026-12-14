import { AppetitePanel } from '@components/erm/AppetitePanel';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
import { api } from '@lib/api';
import { useAuthStore } from '@stores/authStore';
import {
  ArrowLeft,
  Briefcase,
  Building2,
  FolderKanban,
  Gauge,
  Mail,
  MapPin,
  Phone,
  TrendingUp,
  User,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { ApiResponse, ClientWithProjects } from '../../types/index.js';
import { StatusBadge } from '../projects/ProjectsPage';
import { AppetiteComparisonTable } from './AppetiteComparisonTable';

type Tab = 'info' | 'projects' | 'maturity' | 'appetite';

const NIVEL_META: Record<string, { label: string; color: string }> = {
  EFICAZ: { label: 'Eficaz', color: 'var(--color-status-green)' },
  EFICAZ_CON_SALVEDADES: { label: 'Eficaz con salvedades', color: 'var(--color-status-yellow)' },
  INEFICAZ: { label: 'Ineficaz', color: 'var(--color-status-red)' },
};

interface ClientMetrics {
  totalProjects: number;
  evaluatedProjects: number;
  avgCpo: number | null;
  avgNivel: string | null;
  lastEvaluation: string | null;
  byStatus: Record<string, number>;
  perProject: Array<{
    projectId: string;
    name: string;
    status: string;
    reportStage: string;
    date: string;
    cpo: number | null;
    nivel: string | null;
  }>;
}

export default function ClientDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const canManage = user?.role === 'ADMIN' || user?.role === 'GERENTE';
  const [client, setClient] = useState<ClientWithProjects | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('info');

  useEffect(() => {
    if (!id) return;
    (async () => {
      try {
        const { data } = await api.get<ApiResponse<ClientWithProjects>>(`/clients/${id}`);
        if (data.success && data.data) setClient(data.data);
      } catch {
        setError('Error al cargar la empresa');
      } finally {
        setLoading(false);
      }
    })();
  }, [id]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (error || !client) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" onClick={() => navigate('/clients')} className="gap-2">
          <ArrowLeft className="size-4" /> Volver a Empresas
        </Button>
        <ErrorMessage message={error ?? 'Empresa no encontrada'} />
      </div>
    );
  }

  const formatDate = (d: string) =>
    new Date(d).toLocaleDateString('es-BO', { year: 'numeric', month: 'long', day: 'numeric' });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start gap-3">
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => navigate('/clients')}
          title="Volver"
          aria-label="Volver a Empresas"
        >
          <ArrowLeft className="size-4" />
        </Button>
        <div>
          <h1 className="text-2xl font-bold text-foreground">{client.businessName}</h1>
          <p className="text-sm text-muted-foreground">NIT: {client.nit}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-border">
        <nav className="-mb-px flex gap-1">
          <TabBtn
            active={tab === 'info'}
            onClick={() => setTab('info')}
            icon={Building2}
            label="Información"
          />
          <TabBtn
            active={tab === 'projects'}
            onClick={() => setTab('projects')}
            icon={FolderKanban}
            label={`Proyectos (${client.projects.length})`}
          />
          <TabBtn
            active={tab === 'maturity'}
            onClick={() => setTab('maturity')}
            icon={TrendingUp}
            label="Madurez histórica"
          />
          <TabBtn
            active={tab === 'appetite'}
            onClick={() => setTab('appetite')}
            icon={Gauge}
            label="Apetito de riesgo"
          />
        </nav>
      </div>

      {tab === 'maturity' && id && <MaturityTab clientId={id} />}

      {tab === 'appetite' && id && (
        <div className="space-y-6">
          <AppetitePanel clientId={id} canManage={canManage} />
          <AppetiteComparisonTable clientId={id} />
        </div>
      )}

      {tab === 'info' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardContent className="pt-6 space-y-4">
              <h3 className="font-semibold text-foreground">Datos Generales</h3>
              <Row icon={Building2} label="Razón Social" value={client.businessName} />
              <Row icon={Briefcase} label="Sector" value={client.sector ?? '—'} />
              <Row icon={MapPin} label="Dirección" value={client.address ?? '—'} />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6 space-y-4">
              <h3 className="font-semibold text-foreground">Contacto</h3>
              <Row icon={User} label="Persona de contacto" value={client.contactPerson ?? '—'} />
              <Row icon={Mail} label="Email" value={client.email ?? '—'} />
              <Row icon={Phone} label="Teléfono" value={client.phone ?? '—'} />
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardContent className="pt-6 space-y-2">
              <h3 className="font-semibold text-foreground mb-2">Sistema</h3>
              <p className="text-xs text-muted-foreground">
                Creada el {formatDate(client.createdAt)} · Actualizada el{' '}
                {formatDate(client.updatedAt)}
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'projects' && (
        <Card>
          <CardContent className="p-0">
            {client.projects.length === 0 ? (
              <div className="flex flex-col items-center gap-3 py-16">
                <FolderKanban className="size-12 text-muted-foreground/40" />
                <p className="text-sm text-muted-foreground">Esta empresa aún no tiene proyectos</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="px-4 py-3 text-left font-medium text-muted-foreground">
                        Proyecto
                      </th>
                      <th className="px-4 py-3 text-left font-medium text-muted-foreground">
                        Estado
                      </th>
                      <th className="px-4 py-3 text-left font-medium text-muted-foreground">
                        Período
                      </th>
                      <th className="px-4 py-3 text-left font-medium text-muted-foreground">
                        Creado
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {client.projects.map((p) => (
                      <tr key={p.id} className="border-b last:border-b-0 hover:bg-muted/30">
                        <td className="px-4 py-3 font-medium">
                          <Link
                            to={`/projects/${p.id}`}
                            className="hover:underline text-[#1B3A5C] dark:text-[#E8A838]"
                          >
                            {p.name}
                          </Link>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={p.status} />
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {formatDate(p.evaluationPeriodStart)} —{' '}
                          {formatDate(p.evaluationPeriodEnd)}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {formatDate(p.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function MaturityTab({ clientId }: { clientId: string }) {
  const [m, setM] = useState<ClientMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get<ApiResponse<ClientMetrics>>(`/clients/${clientId}/metrics`);
        if (data.success && data.data) setM(data.data);
      } catch {
        setError('Error al cargar las métricas de madurez');
      } finally {
        setLoading(false);
      }
    })();
  }, [clientId]);

  if (loading)
    return (
      <div className="flex justify-center py-12">
        <LoadingSpinner size="md" />
      </div>
    );
  if (error || !m) return <ErrorMessage message={error ?? 'Sin métricas'} />;

  const avgNivel = m.avgNivel ? NIVEL_META[m.avgNivel] : null;
  const cpoMax = Math.max(
    0.01,
    ...m.perProject.filter((p) => p.cpo !== null).map((p) => p.cpo as number),
  );

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card>
          <CardContent className="pt-5">
            <div className="text-xs text-muted-foreground">Auditorías</div>
            <div className="mt-1 text-2xl font-bold text-[#1B3A5C] dark:text-[#E8A838]">
              {m.totalProjects}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <div className="text-xs text-muted-foreground">Evaluadas (motor)</div>
            <div className="mt-1 text-2xl font-bold text-[#1B3A5C] dark:text-[#E8A838]">
              {m.evaluatedProjects}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <div className="text-xs text-muted-foreground">CPO promedio</div>
            <div
              className="mt-1 text-2xl font-bold tabular-nums"
              style={{ color: avgNivel?.color ?? 'inherit' }}
            >
              {m.avgCpo !== null ? m.avgCpo.toFixed(4) : '—'}
            </div>
            {avgNivel && (
              <div className="text-[11px] font-medium" style={{ color: avgNivel.color }}>
                {avgNivel.label}
              </div>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <div className="text-xs text-muted-foreground">Última evaluación</div>
            <div className="mt-1 text-sm font-semibold text-foreground">
              {m.lastEvaluation ? new Date(m.lastEvaluation).toLocaleDateString('es-BO') : '—'}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Tendencia CPO por proyecto (cronológica) */}
      <Card>
        <CardContent className="pt-6">
          <h3 className="mb-4 font-semibold text-foreground">
            Evolución del control interno (CPO por auditoría)
          </h3>
          {m.perProject.filter((p) => p.cpo !== null).length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aún no hay auditorías con diagnóstico del motor para esta empresa.
            </p>
          ) : (
            <div className="space-y-3">
              {m.perProject.map((p) => {
                const meta = p.nivel ? NIVEL_META[p.nivel] : null;
                return (
                  <div key={p.projectId}>
                    <div className="mb-1 flex items-center justify-between gap-2 text-[12.5px]">
                      <Link
                        to={`/projects/${p.projectId}`}
                        className="min-w-0 truncate hover:underline text-foreground"
                      >
                        {p.name}{' '}
                        <span className="text-muted-foreground">
                          · {new Date(p.date).toLocaleDateString('es-BO')}
                        </span>
                      </Link>
                      <span
                        className="shrink-0 font-semibold tabular-nums"
                        style={{ color: meta?.color ?? 'var(--muted-foreground)' }}
                      >
                        {p.cpo !== null ? p.cpo.toFixed(4) : 'sin evaluar'}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${p.cpo !== null ? (p.cpo / cpoMax) * 100 : 0}%`,
                          background: meta?.color ?? 'var(--muted)',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function TabBtn({
  active,
  onClick,
  icon: Icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ElementType;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
        active
          ? 'border-[#1B3A5C] text-[#1B3A5C] dark:border-[#E8A838] dark:text-[#E8A838]'
          : 'border-transparent text-muted-foreground hover:text-foreground'
      }`}
    >
      <Icon className="size-4" />
      {label}
    </button>
  );
}

function Row({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ElementType;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <Icon className="size-4 mt-0.5 text-muted-foreground" />
      <div>
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{label}</p>
        <p className="text-sm text-foreground">{value}</p>
      </div>
    </div>
  );
}

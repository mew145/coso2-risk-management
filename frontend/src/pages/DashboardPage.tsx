import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  Users,
  FolderKanban,
  ClipboardList,
  PlayCircle,
  Eye,
  CheckCircle2,
  Lock,
  ArrowRight,
} from 'lucide-react';
import { api } from '@lib/api';
import { Card, CardContent } from '@components/ui/card';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import { StatusBadge } from './projects/ProjectsPage';
import type { ApiResponse, DashboardStats, ProjectStatus } from '../types/index.js';

const STATUS_META: Record<
  ProjectStatus,
  { label: string; icon: React.ElementType; color: string }
> = {
  PLANIFICACION: { label: 'Planificación', icon: ClipboardList, color: 'text-slate-500' },
  EN_PROGRESO: { label: 'En Progreso', icon: PlayCircle, color: 'text-blue-500' },
  EN_REVISION: { label: 'En Revisión', icon: Eye, color: 'text-amber-500' },
  APROBADO: { label: 'Aprobado', icon: CheckCircle2, color: 'text-emerald-500' },
  CERRADO: { label: 'Cerrado', icon: Lock, color: 'text-zinc-400' },
};

export default function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get<ApiResponse<DashboardStats>>('/stats/dashboard');
        if (data.success && data.data) setStats(data.data);
      } catch {
        setError('Error al cargar estadísticas');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (error || !stats) {
    return <ErrorMessage message={error ?? 'No hay datos'} />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Dashboard</h1>
        <p className="text-sm text-muted-foreground">Resumen general del sistema</p>
      </div>

      {/* KPIs principales */}
      <div className="grid gap-4 md:grid-cols-3">
        <KpiCard
          icon={FolderKanban}
          label="Proyectos Totales"
          value={stats.projectsTotal}
          to="/projects"
          accent="text-[#1B3A5C] dark:text-[#E8A838]"
        />
        <KpiCard
          icon={Building2}
          label="Empresas Activas"
          value={stats.clientsActive}
          to="/clients"
          accent="text-emerald-600 dark:text-emerald-400"
        />
        <KpiCard
          icon={Users}
          label="Usuarios Activos"
          value={stats.usersActive}
          to="/admin/users"
          accent="text-violet-600 dark:text-violet-400"
        />
      </div>

      {/* Proyectos por estado */}
      <Card>
        <CardContent className="pt-6">
          <h2 className="mb-4 font-semibold text-foreground">Proyectos por estado</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {(Object.keys(STATUS_META) as ProjectStatus[]).map((s) => {
              const { label, icon: Icon, color } = STATUS_META[s];
              const count = stats.projectsByStatus[s] ?? 0;
              return (
                <div
                  key={s}
                  className="flex items-center gap-3 rounded-lg border bg-card/50 p-4"
                >
                  <Icon className={`size-6 ${color}`} />
                  <div>
                    <p className="text-2xl font-bold text-foreground">{count}</p>
                    <p className="text-xs text-muted-foreground">{label}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Proyectos recientes */}
      <Card>
        <CardContent className="pt-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold text-foreground">Proyectos recientes</h2>
            <Link
              to="/projects"
              className="flex items-center gap-1 text-xs font-medium text-[#1B3A5C] hover:underline dark:text-[#E8A838]"
            >
              Ver todos <ArrowRight className="size-3" />
            </Link>
          </div>
          {stats.recentProjects.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No hay proyectos aún
            </p>
          ) : (
            <ul className="divide-y">
              {stats.recentProjects.map((p) => (
                <li key={p.id}>
                  <Link
                    to={`/projects/${p.id}`}
                    className="flex items-center justify-between gap-3 py-3 hover:bg-muted/30 -mx-2 px-2 rounded-md transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">{p.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {p.client.businessName}
                      </p>
                    </div>
                    <StatusBadge status={p.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function KpiCard({
  icon: Icon,
  label,
  value,
  to,
  accent,
}: {
  icon: React.ElementType;
  label: string;
  value: number;
  to: string;
  accent: string;
}) {
  return (
    <Link to={to}>
      <Card className="transition-shadow hover:shadow-md">
        <CardContent className="pt-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {label}
              </p>
              <p className={`mt-2 text-3xl font-bold ${accent}`}>{value}</p>
            </div>
            <Icon className={`size-10 ${accent} opacity-30`} />
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}

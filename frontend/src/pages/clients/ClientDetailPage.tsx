import { useEffect, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { ArrowLeft, Building2, Mail, Phone, MapPin, User, Briefcase, FolderKanban } from 'lucide-react';
import { api } from '@lib/api';
import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import { StatusBadge } from '../projects/ProjectsPage';
import type { ApiResponse, ClientWithProjects } from '../../types/index.js';

type Tab = 'info' | 'projects';

export default function ClientDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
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
        <Button variant="ghost" size="icon-sm" onClick={() => navigate('/clients')} title="Volver">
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
          <TabBtn active={tab === 'info'} onClick={() => setTab('info')} icon={Building2} label="Información" />
          <TabBtn
            active={tab === 'projects'}
            onClick={() => setTab('projects')}
            icon={FolderKanban}
            label={`Proyectos (${client.projects.length})`}
          />
        </nav>
      </div>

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
                Creada el {formatDate(client.createdAt)} · Actualizada el {formatDate(client.updatedAt)}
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
                      <th className="px-4 py-3 text-left font-medium text-muted-foreground">Proyecto</th>
                      <th className="px-4 py-3 text-left font-medium text-muted-foreground">Estado</th>
                      <th className="px-4 py-3 text-left font-medium text-muted-foreground">Período</th>
                      <th className="px-4 py-3 text-left font-medium text-muted-foreground">Creado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {client.projects.map((p) => (
                      <tr key={p.id} className="border-b last:border-b-0 hover:bg-muted/30">
                        <td className="px-4 py-3 font-medium">
                          <Link to={`/projects/${p.id}`} className="hover:underline text-[#1B3A5C] dark:text-[#E8A838]">
                            {p.name}
                          </Link>
                        </td>
                        <td className="px-4 py-3"><StatusBadge status={p.status} /></td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {formatDate(p.evaluationPeriodStart)} — {formatDate(p.evaluationPeriodEnd)}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{formatDate(p.createdAt)}</td>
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
      onClick={onClick}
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

function Row({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string }) {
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

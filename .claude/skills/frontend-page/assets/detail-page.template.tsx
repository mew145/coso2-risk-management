// Placeholders:
//   __Resource__         PascalCase singular   (Risk)
//   __resource__         camelCase singular    (risk)
//   __resources__        kebab-case plural URL (risks)
//   __ResourceLabel__    Spanish singular      (Riesgo)
//   __ResourcesLabel__   Spanish plural        (Riesgos)
//
// Detail page pattern: useParams → fetch by id → loading/error guards → header+tabs.
// Remove the tabs block if you only need a single panel.
//
// Default export is required for React Router's lazy() import.

import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
// CUSTOMIZE: swap icons for ones that match the domain (see lucide.dev)
import { ArrowLeft, Info, Link2 } from 'lucide-react';
import { api } from '@lib/api';
import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import type { ApiResponse, __Resource__Detail } from '../../types/index.js';

type Tab = 'info' | 'related';

export default function __Resource__DetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [item, setItem] = useState<__Resource__Detail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('info');

  useEffect(() => {
    if (!id) return;
    (async () => {
      try {
        const { data } = await api.get<ApiResponse<__Resource__Detail>>(`/__resources__/${id}`);
        if (data.success && data.data) setItem(data.data);
      } catch {
        setError('Error al cargar __ResourceLabel__');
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

  if (error || !item) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" onClick={() => navigate('/__resources__')} className="gap-2">
          <ArrowLeft className="size-4" /> Volver a __ResourcesLabel__
        </Button>
        <ErrorMessage message={error ?? '__ResourceLabel__ no encontrado'} />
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
          onClick={() => navigate('/__resources__')}
          title="Volver"
        >
          <ArrowLeft className="size-4" />
        </Button>
        <div>
          {/* CUSTOMIZE: main title field */}
          <h1 className="text-2xl font-bold text-foreground">{item.name}</h1>
          {/* CUSTOMIZE: optional subtitle (code, status, reference, etc.) */}
          <p className="text-sm text-muted-foreground">ID: {item.id}</p>
        </div>
      </div>

      {/* Tabs — remove this block if the page needs only one panel */}
      <div className="border-b border-border">
        <nav className="-mb-px flex gap-1">
          <TabBtn active={tab === 'info'} onClick={() => setTab('info')} icon={Info} label="Información" />
          <TabBtn
            active={tab === 'related'}
            onClick={() => setTab('related')}
            icon={Link2}
            label="Relacionados"
          />
        </nav>
      </div>

      {tab === 'info' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardContent className="pt-6 space-y-4">
              <h3 className="font-semibold text-foreground">Datos Generales</h3>
              {/* CUSTOMIZE: one <Row> per attribute */}
              <Row label="Nombre" value={item.name} />
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardContent className="pt-6 space-y-2">
              <h3 className="font-semibold text-foreground mb-2">Sistema</h3>
              <p className="text-xs text-muted-foreground">
                Creado el {formatDate(item.createdAt)} · Actualizado el {formatDate(item.updatedAt)}
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'related' && (
        <Card>
          <CardContent className="p-0">
            {/* CUSTOMIZE: render the related-entities table, or an empty state if there are none */}
            <div className="flex flex-col items-center gap-3 py-16">
              <Link2 className="size-12 text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground">Sin elementos relacionados</p>
            </div>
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

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start gap-3">
      <div>
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{label}</p>
        <p className="text-sm text-foreground">{value}</p>
      </div>
    </div>
  );
}

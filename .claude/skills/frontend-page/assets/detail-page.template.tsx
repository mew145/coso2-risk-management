// Placeholders:
//   __Resource__         PascalCase singular   (Risk)
//   __resource__         camelCase singular    (risk)
//   __resources__        kebab-case plural URL (risks)
//   __ResourceLabel__    Spanish singular      (Riesgo)
//   __ResourcesLabel__   Spanish plural        (Riesgos)
//
// Detail page pattern: useParams → fetch by id → loading/error guards → PageHead + tabs.
// Remove the tabs block if the page only needs one panel.
//
// Default export is required for React Router's lazy() import.

import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Info, Link2 } from 'lucide-react';
import { api } from '@lib/api';
import { Button } from '@components/ui/button';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { ErrorMessage } from '@components/shared/ErrorMessage';
// CUSTOMIZE: import KpiCard if this detail page shows stats
// import { KpiCard } from '@components/ui/KpiCard';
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
        <LoadingSpinner size="sm" />
      </div>
    );
  }

  if (error || !item) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" onClick={() => navigate('/__resources__')} className="gap-2 text-[13px]">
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
      {/* Back + title */}
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate('/__resources__')}
          className="gap-1.5 text-[13px] text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)]"
        >
          <ArrowLeft className="size-4" />
          __ResourcesLabel__
        </Button>
        <span className="text-[var(--ds-fg-subtle)]">/</span>
        {/* CUSTOMIZE: main title field — replace item.name with item.code, item.title, etc. */}
        <h1 className="text-[18px] font-semibold text-[var(--ds-fg)]">{item.name}</h1>
      </div>

      {/* CUSTOMIZE: KPI row — uncomment if this detail page needs top-level stats
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="..." value={0} />
        <KpiCard label="..." value={0} />
        <KpiCard label="..." value={0} />
        <KpiCard label="..." value={0} />
      </div>
      */}

      {/* Tab nav */}
      <div className="border-b" style={{ borderColor: 'var(--ds-border)' }}>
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
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Card: Datos Generales */}
          <div
            className="rounded-xl border p-5"
            style={{ background: 'var(--ds-bg-elev)', borderColor: 'var(--ds-border)' }}
          >
            <p className="mb-4 text-[12px] font-semibold uppercase tracking-[0.07em] text-[var(--ds-fg-subtle)]">
              Datos Generales
            </p>
            <div className="space-y-3">
              {/* CUSTOMIZE: one <Row> per attribute */}
              <Row label="Nombre" value={item.name} />
            </div>
          </div>

          {/* Card: Sistema */}
          <div
            className="rounded-xl border p-5"
            style={{ background: 'var(--ds-bg-elev)', borderColor: 'var(--ds-border)' }}
          >
            <p className="mb-4 text-[12px] font-semibold uppercase tracking-[0.07em] text-[var(--ds-fg-subtle)]">
              Sistema
            </p>
            <div className="space-y-3">
              <Row label="ID" value={item.id} mono />
              <Row label="Creado" value={formatDate(item.createdAt)} />
              <Row label="Actualizado" value={formatDate(item.updatedAt)} />
            </div>
          </div>
        </div>
      )}

      {tab === 'related' && (
        <div
          className="rounded-xl border"
          style={{ background: 'var(--ds-bg-elev)', borderColor: 'var(--ds-border)' }}
        >
          {/* CUSTOMIZE: render the related-entities table or sub-list here */}
          <div className="flex flex-col items-center gap-3 py-16">
            <Link2 className="size-10 text-[var(--ds-fg-subtle)]" />
            <p className="text-[13px] text-[var(--ds-fg-muted)]">Sin elementos relacionados</p>
          </div>
        </div>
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
      className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-3 text-[13px] font-medium transition-colors ${
        active
          ? 'border-[#E8A838] text-[var(--ds-fg)]'
          : 'border-transparent text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)]'
      }`}
    >
      <Icon className="size-4" />
      {label}
    </button>
  );
}

function Row({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div>
      <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--ds-fg-subtle)]">
        {label}
      </p>
      <p
        className={`mt-0.5 text-[13px] text-[var(--ds-fg)] ${mono ? 'font-mono text-[12px]' : ''}`}
      >
        {value}
      </p>
    </div>
  );
}

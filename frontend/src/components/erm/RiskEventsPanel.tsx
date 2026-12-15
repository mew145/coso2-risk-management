import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { Button } from '@components/ui/button';
import { ConfirmDialog } from '@components/ui/ConfirmDialog';
import { api } from '@lib/api';
import { toast, toastError } from '@lib/toast';
import { Loader2, Pencil, Plus, Trash2, TrendingDown, TrendingUp, X, Zap } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type {
  ApiResponse,
  EventType,
  Objective,
  PaginatedResult,
  RiskEvent,
} from '../../types/index.js';

const TYPE_LABEL: Record<EventType, string> = { AMENAZA: 'Amenaza', OPORTUNIDAD: 'Oportunidad' };
const TYPES = Object.keys(TYPE_LABEL) as EventType[];

function TypeBadge({ type }: { type: EventType }) {
  const amenaza = type === 'AMENAZA';
  const Icon = amenaza ? TrendingDown : TrendingUp;
  const css = amenaza
    ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
    : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium ${css}`}
    >
      <Icon className="size-3" /> {TYPE_LABEL[type]}
    </span>
  );
}

interface FormState {
  title: string;
  type: EventType;
  objectiveId: string;
  source: string;
  description: string;
}
const EMPTY_FORM: FormState = {
  title: '',
  type: 'AMENAZA',
  objectiveId: '',
  source: '',
  description: '',
};

export function RiskEventsPanel({ projectId, canWrite }: { projectId: string; canWrite: boolean }) {
  const [items, setItems] = useState<RiskEvent[]>([]);
  const [objectives, setObjectives] = useState<Objective[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<EventType | ''>('');
  const [objectiveFilter, setObjectiveFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RiskEvent | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<RiskEvent | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ projectId, limit: '100' });
      if (typeFilter) params.set('type', typeFilter);
      if (objectiveFilter) params.set('objectiveId', objectiveFilter);
      const [evRes, objRes] = await Promise.all([
        api.get<ApiResponse<PaginatedResult<RiskEvent>>>(`/risk-events?${params.toString()}`),
        api.get<ApiResponse<PaginatedResult<Objective>>>(
          `/objectives?projectId=${projectId}&limit=100`,
        ),
      ]);
      if (evRes.data.success && evRes.data.data) setItems(evRes.data.data.items);
      if (objRes.data.success && objRes.data.data) setObjectives(objRes.data.data.items);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, [projectId, typeFilter, objectiveFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const objectiveTitle = (id: string | null) =>
    id ? (objectives.find((o) => o.id === id)?.title ?? '—') : '—';

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };
  const openEdit = (e: RiskEvent) => {
    setEditing(e);
    setForm({
      title: e.title,
      type: e.type,
      objectiveId: e.objectiveId ?? '',
      source: e.source ?? '',
      description: e.description ?? '',
    });
    setModalOpen(true);
  };

  const submit = async () => {
    if (form.title.trim().length < 2) {
      toast.error('El título debe tener al menos 2 caracteres');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        type: form.type,
        objectiveId: form.objectiveId || undefined,
        source: form.source.trim() || undefined,
        description: form.description.trim() || undefined,
      };
      if (editing) {
        await api.patch(`/risk-events/${editing.id}`, {
          ...payload,
          objectiveId: form.objectiveId || null,
          source: form.source.trim() || null,
          description: form.description.trim() || null,
          expectedVersion: editing.version,
        });
        toast.success('Evento actualizado');
      } else {
        await api.post('/risk-events', { ...payload, projectId });
        toast.success('Evento creado');
      }
      setModalOpen(false);
      void load();
    } catch (err) {
      const status = (err as { response?: { status?: number } }).response?.status;
      if (editing && status === 409) {
        // Optimistic locking: otro usuario guardó antes → recargar versión fresca y mantener el modal abierto
        toast.error('Otro usuario modificó este evento; se recargaron los datos');
        try {
          const { data } = await api.get<ApiResponse<RiskEvent>>(`/risk-events/${editing.id}`);
          if (data.success && data.data) openEdit(data.data);
        } catch {
          setModalOpen(false);
        }
        void load();
        return;
      }
      toastError(err, 'Error al guardar el evento');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/risk-events/${deleteTarget.id}`);
      toast.success('Evento eliminado');
      setDeleteTarget(null);
      void load();
    } catch (err) {
      toastError(err, 'Error al eliminar el evento');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12.5px] text-[var(--ds-fg-muted)]">
          Eventos que pueden afectar los objetivos (COSO ERM · Identificación de eventos). Amenaza =
          impacto negativo; Oportunidad = positivo.
        </p>
        {canWrite && (
          <Button
            onClick={openCreate}
            className="h-9 gap-2 rounded-lg bg-[#1B3A5C] px-4 text-[13px] text-white hover:bg-[#15304f]"
          >
            <Plus className="size-4" /> Nuevo evento
          </Button>
        )}
      </div>

      {/* Filtros */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setTypeFilter('')}
          className={`rounded-full px-3 py-1 text-[12px] font-medium transition-colors ${typeFilter === '' ? 'bg-[#1B3A5C] text-white' : 'text-[var(--ds-fg-muted)] hover:bg-[var(--ds-hover)]'}`}
        >
          Todos
        </button>
        {TYPES.map((t) => (
          <button
            type="button"
            key={t}
            onClick={() => setTypeFilter(t)}
            className={`rounded-full px-3 py-1 text-[12px] font-medium transition-colors ${typeFilter === t ? 'bg-[#1B3A5C] text-white' : 'text-[var(--ds-fg-muted)] hover:bg-[var(--ds-hover)]'}`}
          >
            {TYPE_LABEL[t]}
          </button>
        ))}
        <select
          value={objectiveFilter}
          onChange={(e) => setObjectiveFilter(e.target.value)}
          className="ml-auto rounded-lg border px-3 py-1.5 text-[12.5px]"
          style={inputStyle}
        >
          <option value="">Todos los objetivos</option>
          {objectives.map((o) => (
            <option key={o.id} value={o.id}>
              {o.title}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <LoadingSpinner size="lg" />
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-16 text-[var(--ds-fg-muted)]">
          <Zap className="size-10 opacity-30" />
          <p className="text-[13px]">No hay eventos registrados para este proyecto</p>
        </div>
      ) : (
        <div
          className="overflow-hidden rounded-xl border"
          style={{ background: 'var(--ds-bg-elev)', borderColor: 'var(--ds-border)' }}
        >
          <table className="w-full text-[13px]">
            <thead>
              <tr
                className="border-b"
                style={{ background: 'var(--ds-bg-sunken)', borderColor: 'var(--ds-border)' }}
              >
                <th className="px-4 py-3 text-left text-[11.5px] font-medium uppercase tracking-[0.05em] text-[var(--ds-fg-subtle)]">
                  Evento
                </th>
                <th className="px-4 py-3 text-left text-[11.5px] font-medium uppercase tracking-[0.05em] text-[var(--ds-fg-subtle)]">
                  Tipo
                </th>
                <th className="px-4 py-3 text-left text-[11.5px] font-medium uppercase tracking-[0.05em] text-[var(--ds-fg-subtle)]">
                  Objetivo
                </th>
                <th className="px-4 py-3 text-left text-[11.5px] font-medium uppercase tracking-[0.05em] text-[var(--ds-fg-subtle)]">
                  Origen
                </th>
                {canWrite && <th className="px-4 py-3" />}
              </tr>
            </thead>
            <tbody>
              {items.map((e) => (
                <tr
                  key={e.id}
                  className="border-b transition-colors last:border-0 hover:bg-[var(--ds-hover)]"
                  style={{ borderColor: 'var(--ds-border)' }}
                >
                  <td className="px-4 py-3 max-w-[320px]">
                    <div className="font-medium text-[var(--ds-fg)]">{e.title}</div>
                    {e.description && (
                      <p className="mt-0.5 line-clamp-1 text-[12px] text-[var(--ds-fg-muted)]">
                        {e.description}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <TypeBadge type={e.type} />
                  </td>
                  <td className="px-4 py-3 text-[12.5px] text-[var(--ds-fg-muted)]">
                    {objectiveTitle(e.objectiveId)}
                  </td>
                  <td className="px-4 py-3 text-[12.5px] text-[var(--ds-fg-muted)]">
                    {e.source ?? '—'}
                  </td>
                  {canWrite && (
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(e)}
                          className="flex size-7 items-center justify-center rounded-lg text-[var(--ds-fg-muted)] hover:bg-[var(--ds-hover)] hover:text-[var(--ds-fg)]"
                          title="Editar"
                        >
                          <Pencil className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(e)}
                          className="flex size-7 items-center justify-center rounded-lg text-[var(--ds-fg-muted)] hover:bg-[var(--ds-hover)] hover:text-[var(--color-status-red)]"
                          title="Eliminar"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        // biome-ignore lint/a11y/useKeyWithClickEvents: Backdrop de modal: el clic fuera es atajo de mouse; el cierre por teclado está en los botones Cancelar/Cerrar del diálogo
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={(ev) => {
            if (ev.target === ev.currentTarget && !saving) setModalOpen(false);
          }}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-lg rounded-xl border shadow-xl"
            style={{ background: 'var(--ds-bg-elev)', borderColor: 'var(--ds-border)' }}
          >
            <div
              className="flex items-center justify-between border-b px-6 py-4"
              style={{ background: '#1B3A5C', borderColor: 'var(--ds-border)' }}
            >
              <h2 className="text-[15px] font-semibold text-white">
                {editing ? 'Editar evento' : 'Nuevo evento'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                disabled={saving}
                className="text-white/80 hover:text-white disabled:opacity-50"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="space-y-3 p-6">
              <Field label="Título *">
                <input
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Evento que afecta un objetivo…"
                  className="w-full rounded-lg border px-3 py-2 text-[13px]"
                  style={inputStyle}
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Tipo">
                  <select
                    value={form.type}
                    onChange={(e) => setForm({ ...form, type: e.target.value as EventType })}
                    className="w-full rounded-lg border px-3 py-2 text-[13px]"
                    style={inputStyle}
                  >
                    {TYPES.map((t) => (
                      <option key={t} value={t}>
                        {TYPE_LABEL[t]}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Objetivo afectado">
                  <select
                    value={form.objectiveId}
                    onChange={(e) => setForm({ ...form, objectiveId: e.target.value })}
                    className="w-full rounded-lg border px-3 py-2 text-[13px]"
                    style={inputStyle}
                  >
                    <option value="">— Ninguno —</option>
                    {objectives.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.title}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field label="Origen / fuente">
                <input
                  value={form.source}
                  onChange={(e) => setForm({ ...form, source: e.target.value })}
                  placeholder="Interno, externo, regulatorio…"
                  className="w-full rounded-lg border px-3 py-2 text-[13px]"
                  style={inputStyle}
                />
              </Field>
              <Field label="Descripción">
                <textarea
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  rows={3}
                  className="w-full rounded-lg border px-3 py-2 text-[13px]"
                  style={inputStyle}
                />
              </Field>
            </div>
            <div
              className="flex justify-end gap-2 border-t px-6 py-4"
              style={{ borderColor: 'var(--ds-border)' }}
            >
              <Button variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
                Cancelar
              </Button>
              <Button
                onClick={submit}
                disabled={saving}
                className="gap-2 bg-[#1B3A5C] text-white hover:bg-[#15304f]"
              >
                {saving && <Loader2 className="size-4 animate-spin" />}
                {editing ? 'Guardar' : 'Crear'}
              </Button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        title="Eliminar evento"
        message={`¿Eliminar el evento "${deleteTarget?.title ?? ''}"? Esta acción queda registrada en la trazabilidad.`}
        confirmLabel="Eliminar"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

const inputStyle = {
  background: 'var(--ds-bg)',
  borderColor: 'var(--ds-border)',
  color: 'var(--ds-fg)',
} as const;

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: Wrapper genérico: el control llega por children y queda anidado dentro del label (asociación implícita)
    <label className="block">
      <span className="mb-1 block text-[11.5px] font-medium text-[var(--ds-fg-muted)]">
        {label}
      </span>
      {children}
    </label>
  );
}

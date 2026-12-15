import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { Button } from '@components/ui/button';
import { ConfirmDialog } from '@components/ui/ConfirmDialog';
import { api } from '@lib/api';
import { toast, toastError } from '@lib/toast';
import { Gauge, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type {
  ApiResponse,
  AppetiteLevel,
  ObjectiveCategory,
  PaginatedResult,
  RiskAppetite,
} from '../../types/index.js';

const CATEGORY_LABEL: Record<ObjectiveCategory, string> = {
  ESTRATEGICO: 'Estratégico',
  OPERATIVO: 'Operativo',
  REPORTE: 'Reporte',
  CUMPLIMIENTO: 'Cumplimiento',
};
const CATEGORIES = Object.keys(CATEGORY_LABEL) as ObjectiveCategory[];

const LEVEL_LABEL: Record<AppetiteLevel, string> = {
  BAJO: 'Bajo',
  MODERADO: 'Moderado',
  ALTO: 'Alto',
};
const LEVELS = Object.keys(LEVEL_LABEL) as AppetiteLevel[];
const LEVEL_CSS: Record<AppetiteLevel, string> = {
  BAJO: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400',
  MODERADO: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
  ALTO: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
};

interface FormState {
  category: ObjectiveCategory;
  level: AppetiteLevel;
  maxExposureScore: string;
  statement: string;
}
const EMPTY_FORM: FormState = {
  category: 'ESTRATEGICO',
  level: 'MODERADO',
  maxExposureScore: '',
  statement: '',
};

export function AppetitePanel({ clientId, canManage }: { clientId: string; canManage: boolean }) {
  const [items, setItems] = useState<RiskAppetite[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RiskAppetite | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<RiskAppetite | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get<ApiResponse<PaginatedResult<RiskAppetite>>>(
        `/appetite?clientId=${clientId}&limit=100`,
      );
      if (data.success && data.data) setItems(data.data.items);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };
  const openEdit = (a: RiskAppetite) => {
    setEditing(a);
    setForm({
      category: a.category,
      level: a.level,
      maxExposureScore: String(a.maxExposureScore),
      statement: a.statement ?? '',
    });
    setModalOpen(true);
  };

  const submit = async () => {
    const score = Number(form.maxExposureScore);
    if (Number.isNaN(score) || score < 1 || score > 25) {
      toast.error('La exposición máxima debe estar entre 1 y 25');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        category: form.category,
        level: form.level,
        maxExposureScore: score,
        statement: form.statement.trim() || undefined,
      };
      if (editing) {
        await api.patch(`/appetite/${editing.id}`, {
          ...payload,
          expectedVersion: editing.version,
        });
        toast.success('Apetito actualizado');
      } else {
        await api.post('/appetite', { ...payload, clientId });
        toast.success('Apetito creado');
      }
      setModalOpen(false);
      void load();
    } catch (err) {
      const status = (err as { response?: { status?: number } }).response?.status;
      if (editing && status === 409) {
        // Optimistic locking: otro usuario guardó antes → recargar versión fresca y mantener el modal abierto
        toast.error('Otro usuario modificó este apetito; se recargaron los datos');
        try {
          const { data } = await api.get<ApiResponse<RiskAppetite>>(`/appetite/${editing.id}`);
          if (data.success && data.data) openEdit(data.data);
        } catch {
          setModalOpen(false);
        }
        void load();
        return;
      }
      toastError(err, 'Error al guardar el apetito');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/appetite/${deleteTarget.id}`);
      toast.success('Apetito eliminado');
      setDeleteTarget(null);
      void load();
    } catch (err) {
      toastError(err, 'Error al eliminar el apetito');
    }
  };

  if (loading)
    return (
      <div className="flex justify-center py-12">
        <LoadingSpinner size="lg" />
      </div>
    );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-[12.5px] text-[var(--ds-fg-muted)]">
          Apetito al riesgo de la entidad (COSO ERM · Ambiente interno). Un apetito por categoría;
          la exposición máxima es el score P×I tolerado (1-25).
        </p>
        {canManage && (
          <Button
            onClick={openCreate}
            className="h-9 gap-2 rounded-lg bg-[#1B3A5C] px-4 text-[13px] text-white hover:bg-[#15304f]"
          >
            <Plus className="size-4" /> Nuevo apetito
          </Button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-16 text-[var(--ds-fg-muted)]">
          <Gauge className="size-10 opacity-30" />
          <p className="text-[13px]">No hay apetito de riesgo definido para esta empresa</p>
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
                  Categoría
                </th>
                <th className="px-4 py-3 text-left text-[11.5px] font-medium uppercase tracking-[0.05em] text-[var(--ds-fg-subtle)]">
                  Nivel
                </th>
                <th className="px-4 py-3 text-left text-[11.5px] font-medium uppercase tracking-[0.05em] text-[var(--ds-fg-subtle)]">
                  Exposición máx
                </th>
                <th className="px-4 py-3 text-left text-[11.5px] font-medium uppercase tracking-[0.05em] text-[var(--ds-fg-subtle)]">
                  Declaración
                </th>
                {canManage && <th className="px-4 py-3" />}
              </tr>
            </thead>
            <tbody>
              {items.map((a) => (
                <tr
                  key={a.id}
                  className="border-b transition-colors last:border-0 hover:bg-[var(--ds-hover)]"
                  style={{ borderColor: 'var(--ds-border)' }}
                >
                  <td className="px-4 py-3 font-medium text-[var(--ds-fg)]">
                    {CATEGORY_LABEL[a.category]}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[11.5px] font-medium ${LEVEL_CSS[a.level]}`}
                    >
                      {LEVEL_LABEL[a.level]}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-[12.5px] text-[var(--ds-fg-muted)]">
                    {a.maxExposureScore} / 25
                  </td>
                  <td className="px-4 py-3 max-w-[280px]">
                    <p className="line-clamp-1 text-[12.5px] text-[var(--ds-fg-muted)]">
                      {a.statement ?? '—'}
                    </p>
                  </td>
                  {canManage && (
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(a)}
                          className="flex size-7 items-center justify-center rounded-lg text-[var(--ds-fg-muted)] hover:bg-[var(--ds-hover)] hover:text-[var(--ds-fg)]"
                          title="Editar"
                        >
                          <Pencil className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(a)}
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
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setModalOpen(false);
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
                {editing ? 'Editar apetito' : 'Nuevo apetito'}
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
              <div className="grid grid-cols-2 gap-3">
                <Field label="Categoría">
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm({ ...form, category: e.target.value as ObjectiveCategory })
                    }
                    className="w-full rounded-lg border px-3 py-2 text-[13px]"
                    style={inputStyle}
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {CATEGORY_LABEL[c]}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Nivel de apetito">
                  <select
                    value={form.level}
                    onChange={(e) => setForm({ ...form, level: e.target.value as AppetiteLevel })}
                    className="w-full rounded-lg border px-3 py-2 text-[13px]"
                    style={inputStyle}
                  >
                    {LEVELS.map((l) => (
                      <option key={l} value={l}>
                        {LEVEL_LABEL[l]}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field label="Exposición máxima tolerada (score P×I, 1-25)">
                <input
                  type="number"
                  min={1}
                  max={25}
                  value={form.maxExposureScore}
                  onChange={(e) => setForm({ ...form, maxExposureScore: e.target.value })}
                  placeholder="p. ej. 12"
                  className="w-full rounded-lg border px-3 py-2 text-[13px]"
                  style={inputStyle}
                />
              </Field>
              <Field label="Declaración de apetito">
                <textarea
                  value={form.statement}
                  onChange={(e) => setForm({ ...form, statement: e.target.value })}
                  rows={3}
                  placeholder="La entidad tolera…"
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
        title="Eliminar apetito"
        message={`¿Eliminar el apetito de la categoría "${deleteTarget ? CATEGORY_LABEL[deleteTarget.category] : ''}"? Esta acción queda registrada en la trazabilidad.`}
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

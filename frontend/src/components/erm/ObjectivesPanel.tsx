import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { Button } from '@components/ui/button';
import { ConfirmDialog } from '@components/ui/ConfirmDialog';
import { api } from '@lib/api';
import { toast, toastError } from '@lib/toast';
import { Loader2, Pencil, Plus, Target, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type {
  ApiResponse,
  Objective,
  ObjectiveCategory,
  PaginatedResult,
} from '../../types/index.js';

const CATEGORY_LABEL: Record<ObjectiveCategory, string> = {
  ESTRATEGICO: 'Estratégico',
  OPERATIVO: 'Operativo',
  REPORTE: 'Reporte',
  CUMPLIMIENTO: 'Cumplimiento',
};

const CATEGORY_CSS: Record<ObjectiveCategory, string> = {
  ESTRATEGICO: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-400',
  OPERATIVO: 'bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-400',
  REPORTE: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
  CUMPLIMIENTO: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400',
};

const CATEGORIES = Object.keys(CATEGORY_LABEL) as ObjectiveCategory[];

interface FormState {
  code: string;
  title: string;
  description: string;
  category: ObjectiveCategory;
  toleranceThreshold: string;
}

const EMPTY_FORM: FormState = {
  code: '',
  title: '',
  description: '',
  category: 'ESTRATEGICO',
  toleranceThreshold: '',
};

export function ObjectivesPanel({
  projectId,
  canManage,
}: {
  projectId: string;
  canManage: boolean;
}) {
  const [items, setItems] = useState<Objective[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Objective | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Objective | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get<ApiResponse<PaginatedResult<Objective>>>(
        `/objectives?projectId=${projectId}&limit=100`,
      );
      if (data.success && data.data) setItems(data.data.items);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };
  const openEdit = (o: Objective) => {
    setEditing(o);
    setForm({
      code: o.code ?? '',
      title: o.title,
      description: o.description ?? '',
      category: o.category,
      toleranceThreshold: o.toleranceThreshold != null ? String(o.toleranceThreshold) : '',
    });
    setModalOpen(true);
  };

  const submit = async () => {
    if (form.title.trim().length < 2) {
      toast.error('El título debe tener al menos 2 caracteres');
      return;
    }
    const tol = form.toleranceThreshold.trim() === '' ? undefined : Number(form.toleranceThreshold);
    if (tol !== undefined && (Number.isNaN(tol) || tol < 1 || tol > 25)) {
      toast.error('La tolerancia debe estar entre 1 y 25');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        code: form.code.trim() || undefined,
        title: form.title.trim(),
        description: form.description.trim() || undefined,
        category: form.category,
        toleranceThreshold: tol,
      };
      if (editing) {
        await api.patch(`/objectives/${editing.id}`, {
          ...payload,
          expectedVersion: editing.version,
        });
        toast.success('Objetivo actualizado');
      } else {
        await api.post('/objectives', { ...payload, projectId });
        toast.success('Objetivo creado');
      }
      setModalOpen(false);
      void load();
    } catch (err) {
      const status = (err as { response?: { status?: number } }).response?.status;
      if (editing && status === 409) {
        // Optimistic locking: otro usuario guardó antes → recargar versión fresca y mantener el modal abierto
        toast.error('Otro usuario modificó este objetivo; se recargaron los datos');
        try {
          const { data } = await api.get<ApiResponse<Objective>>(`/objectives/${editing.id}`);
          if (data.success && data.data) openEdit(data.data);
        } catch {
          setModalOpen(false);
        }
        void load();
        return;
      }
      toastError(err, 'Error al guardar el objetivo');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/objectives/${deleteTarget.id}`);
      toast.success('Objetivo eliminado');
      setDeleteTarget(null);
      void load();
    } catch (err) {
      toastError(err, 'Error al eliminar el objetivo');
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
          Objetivos del proyecto (COSO ERM · Establecimiento de objetivos). La tolerancia es el
          score residual máximo aceptable (1-25).
        </p>
        {canManage && (
          <Button
            onClick={openCreate}
            className="h-9 gap-2 rounded-lg bg-[#1B3A5C] px-4 text-[13px] text-white hover:bg-[#15304f]"
          >
            <Plus className="size-4" /> Nuevo objetivo
          </Button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-16 text-[var(--ds-fg-muted)]">
          <Target className="size-10 opacity-30" />
          <p className="text-[13px]">No hay objetivos definidos para este proyecto</p>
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
                  Objetivo
                </th>
                <th className="px-4 py-3 text-left text-[11.5px] font-medium uppercase tracking-[0.05em] text-[var(--ds-fg-subtle)]">
                  Categoría
                </th>
                <th className="px-4 py-3 text-left text-[11.5px] font-medium uppercase tracking-[0.05em] text-[var(--ds-fg-subtle)]">
                  Tolerancia
                </th>
                {canManage && <th className="px-4 py-3" />}
              </tr>
            </thead>
            <tbody>
              {items.map((o) => (
                <tr
                  key={o.id}
                  className="border-b transition-colors last:border-0 hover:bg-[var(--ds-hover)]"
                  style={{ borderColor: 'var(--ds-border)' }}
                >
                  <td className="px-4 py-3">
                    <div className="font-medium text-[var(--ds-fg)]">
                      {o.code && (
                        <span className="mr-2 font-mono text-[11.5px] text-[var(--ds-fg-subtle)]">
                          {o.code}
                        </span>
                      )}
                      {o.title}
                    </div>
                    {o.description && (
                      <p className="mt-0.5 line-clamp-1 text-[12px] text-[var(--ds-fg-muted)]">
                        {o.description}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[11.5px] font-medium ${CATEGORY_CSS[o.category]}`}
                    >
                      {CATEGORY_LABEL[o.category]}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-[12.5px] text-[var(--ds-fg-muted)]">
                    {o.toleranceThreshold != null ? `${o.toleranceThreshold} / 25` : '—'}
                  </td>
                  {canManage && (
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(o)}
                          className="flex size-7 items-center justify-center rounded-lg text-[var(--ds-fg-muted)] hover:bg-[var(--ds-hover)] hover:text-[var(--ds-fg)]"
                          title="Editar"
                        >
                          <Pencil className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(o)}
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
                {editing ? 'Editar objetivo' : 'Nuevo objetivo'}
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
              <div className="grid grid-cols-[110px_1fr] gap-3">
                <Field label="Código">
                  <input
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value })}
                    placeholder="OBJ-01"
                    className="w-full rounded-lg border px-3 py-2 text-[13px]"
                    style={inputStyle}
                  />
                </Field>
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
              </div>
              <Field label="Título *">
                <input
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Objetivo de control interno…"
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
              <Field label="Tolerancia (score residual máx, 1-25)">
                <input
                  type="number"
                  min={1}
                  max={25}
                  value={form.toleranceThreshold}
                  onChange={(e) => setForm({ ...form, toleranceThreshold: e.target.value })}
                  placeholder="p. ej. 9"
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
        title="Eliminar objetivo"
        message={`¿Eliminar el objetivo "${deleteTarget?.title ?? ''}"? Esta acción queda registrada en la trazabilidad.`}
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

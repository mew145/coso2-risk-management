import { ErrorMessage } from '@components/shared/ErrorMessage';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { Button } from '@components/ui/button';
import { ConfirmDialog } from '@components/ui/ConfirmDialog';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import { PageHead } from '@components/ui/PageHead';
import { api } from '@lib/api';
import { toast, toastError } from '@lib/toast';
import { cn } from '@lib/utils';
import { ChevronRight, FileStack, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type {
  ApiResponse,
  ComponentNode,
  FactorNode,
  MainQuestionNode,
  QuestionnaireTemplateDetail,
  QuestionnaireTemplateSummary,
} from '../../types/index.js';

const NAVY = '#1B3A5C';

// ── Field modal (genérico) ──────────────────────────────────────────────────
type FieldType = 'text' | 'textarea' | 'number';
interface FieldDef {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  min?: number;
  max?: number;
  step?: number;
}
interface ModalState {
  title: string;
  fields: FieldDef[];
  initial: Record<string, string>;
  onSubmit: (values: Record<string, string>) => Promise<void>;
}

function FieldModal({ state, onClose }: { state: ModalState; onClose: () => void }) {
  const [values, setValues] = useState<Record<string, string>>(state.initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async () => {
    for (const f of state.fields) {
      if (f.required && !values[f.name]?.trim()) {
        setErr(`${f.label} es requerido`);
        return;
      }
    }
    setErr(null);
    setBusy(true);
    try {
      await state.onSubmit(values);
      onClose();
    } catch (e) {
      const msg =
        (e as { response?: { data?: { message?: string } } }).response?.data?.message ??
        'Error al guardar';
      setErr(msg);
      toastError(e, msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Backdrop de modal: el clic fuera es atajo de mouse; el cierre por teclado está en los botones Cancelar/Cerrar del diálogo
    // biome-ignore lint/a11y/useKeyWithClickEvents: Backdrop de modal: el clic fuera es atajo de mouse; el cierre por teclado está en los botones Cancelar/Cerrar del diálogo
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => e.target === e.currentTarget && !busy && onClose()}
    >
      <div
        className="w-full max-w-md rounded-xl border bg-card p-6 shadow-xl"
        style={{ borderColor: 'var(--ds-border)' }}
      >
        <h2 className="mb-4 text-[15px] font-semibold text-[var(--ds-fg)]">{state.title}</h2>
        <div className="flex flex-col gap-3">
          {state.fields.map((f) => (
            <div key={f.name} className="flex flex-col gap-1.5">
              <Label className="text-[12px] font-medium text-[var(--ds-fg-muted)]">{f.label}</Label>
              {f.type === 'textarea' ? (
                <textarea
                  className="min-h-[72px] rounded-md border bg-transparent px-3 py-2 text-[13px]"
                  style={{ borderColor: 'var(--ds-border)' }}
                  value={values[f.name] ?? ''}
                  onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
                />
              ) : (
                <Input
                  type={f.type === 'number' ? 'number' : 'text'}
                  min={f.min}
                  max={f.max}
                  step={f.step}
                  className="h-9 text-[13px]"
                  value={values[f.name] ?? ''}
                  onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
                />
              )}
            </div>
          ))}
          {err && <ErrorMessage message={err} />}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button
            onClick={submit}
            disabled={busy}
            className="gap-2 text-white"
            style={{ background: NAVY }}
          >
            {busy && <Loader2 className="size-4 animate-spin" />}Guardar
          </Button>
        </div>
      </div>
    </div>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────────
export default function TemplatesAdminPage() {
  const [templates, setTemplates] = useState<QuestionnaireTemplateSummary[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<QuestionnaireTemplateDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalState | null>(null);
  const [confirm, setConfirm] = useState<{
    message: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const fetchTemplates = useCallback(async () => {
    try {
      const { data } = await api.get<ApiResponse<QuestionnaireTemplateSummary[]>>(
        '/questionnaires/templates',
      );
      if (data.data) setTemplates(data.data);
    } catch {
      setError('Error al cargar los cuestionarios');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchDetail = useCallback(async (formCode: string) => {
    setLoadingDetail(true);
    try {
      const { data } = await api.get<ApiResponse<QuestionnaireTemplateDetail>>(
        `/questionnaires/templates/${formCode}`,
      );
      if (data.data) setDetail(data.data);
    } catch {
      toastError(new Error('detail'), 'Error al cargar la estructura');
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    fetchTemplates();
  }, [fetchTemplates]);
  useEffect(() => {
    if (selected) fetchDetail(selected);
  }, [selected, fetchDetail]);

  // refresca estructura + lista (para stats)
  const reload = useCallback(async () => {
    if (selected) await fetchDetail(selected);
    await fetchTemplates();
  }, [selected, fetchDetail, fetchTemplates]);

  const mutate = async (fn: () => Promise<unknown>, okMsg: string) => {
    await fn();
    toast.success(okMsg);
    await reload();
  };

  // ── acciones ──
  const newTemplate = () =>
    setModal({
      title: 'Nuevo cuestionario',
      fields: [
        { name: 'formCode', label: 'Código (ej. F-6209)', type: 'text', required: true },
        { name: 'name', label: 'Nombre', type: 'text', required: true },
        { name: 'description', label: 'Descripción', type: 'textarea' },
      ],
      initial: {},
      onSubmit: async (v) => {
        const { data } = await api.post<ApiResponse<{ formCode: string }>>(
          '/questionnaires/templates',
          {
            formCode: v.formCode,
            name: v.name,
            description: v.description || undefined,
          },
        );
        toast.success('Cuestionario creado');
        await fetchTemplates();
        if (data.data?.formCode) setSelected(data.data.formCode);
      },
    });

  const editTemplate = (t: QuestionnaireTemplateSummary) =>
    setModal({
      title: 'Editar cuestionario',
      fields: [
        { name: 'name', label: 'Nombre', type: 'text', required: true },
        { name: 'description', label: 'Descripción', type: 'textarea' },
      ],
      initial: { name: t.name, description: t.description ?? '' },
      onSubmit: (v) =>
        mutate(
          () =>
            api.put(`/questionnaires/templates/${t.id}`, {
              name: v.name,
              description: v.description || undefined,
            }),
          'Cuestionario actualizado',
        ),
    });

  const addComponent = () =>
    detail &&
    setModal({
      title: 'Nuevo componente',
      fields: [{ name: 'name', label: 'Nombre del componente', type: 'text', required: true }],
      initial: {},
      onSubmit: (v) =>
        mutate(
          () => api.post(`/questionnaires/templates/${detail.id}/components`, { name: v.name }),
          'Componente creado',
        ),
    });

  const editComponent = (c: ComponentNode) =>
    setModal({
      title: 'Editar componente',
      fields: [{ name: 'name', label: 'Nombre', type: 'text', required: true }],
      initial: { name: c.name },
      onSubmit: (v) =>
        mutate(
          () => api.put(`/questionnaires/components/${c.id}`, { name: v.name }),
          'Componente actualizado',
        ),
    });

  const factorFields: FieldDef[] = [
    { name: 'name', label: 'Nombre del factor', type: 'text', required: true },
    { name: 'code', label: 'Código (opcional)', type: 'text' },
    {
      name: 'optimalScore',
      label: 'Puntaje óptimo (0-5)',
      type: 'number',
      min: 0,
      max: 5,
      step: 0.5,
    },
    { name: 'influence', label: 'Influencia (0-1)', type: 'number', min: 0, max: 1, step: 0.05 },
  ];

  const addFactor = (componentId: string, parentId?: string) =>
    setModal({
      title: parentId ? 'Nuevo sub-factor' : 'Nuevo factor',
      fields: factorFields,
      initial: { optimalScore: '5', influence: '0' },
      onSubmit: (v) =>
        mutate(
          () =>
            api.post(`/questionnaires/components/${componentId}/factors`, {
              name: v.name,
              code: v.code || undefined,
              parentId,
              optimalScore: Number(v.optimalScore || 5),
              influence: Number(v.influence || 0),
            }),
          'Factor creado',
        ),
    });

  const editFactor = (f: FactorNode) =>
    setModal({
      title: 'Editar factor',
      fields: factorFields,
      initial: {
        name: f.name,
        code: f.code ?? '',
        optimalScore: String(f.optimalScore),
        influence: String(f.influence),
      },
      onSubmit: (v) =>
        mutate(
          () =>
            api.put(`/questionnaires/factors/${f.id}`, {
              name: v.name,
              code: v.code || undefined,
              optimalScore: Number(v.optimalScore),
              influence: Number(v.influence),
            }),
          'Factor actualizado',
        ),
    });

  const addQuestion = (factorId: string) =>
    setModal({
      title: 'Nueva pregunta',
      fields: [{ name: 'text', label: 'Texto de la pregunta', type: 'textarea', required: true }],
      initial: {},
      onSubmit: (v) =>
        mutate(
          () => api.post(`/questionnaires/factors/${factorId}/questions`, { text: v.text }),
          'Pregunta creada',
        ),
    });

  const editQuestion = (q: MainQuestionNode) =>
    setModal({
      title: 'Editar pregunta',
      fields: [{ name: 'text', label: 'Texto', type: 'textarea', required: true }],
      initial: { text: q.text },
      onSubmit: (v) =>
        mutate(
          () => api.put(`/questionnaires/questions/${q.id}`, { text: v.text }),
          'Pregunta actualizada',
        ),
    });

  const addSub = (questionId: string) =>
    setModal({
      title: 'Nuevo sub-ítem',
      fields: [{ name: 'text', label: 'Texto del sub-ítem', type: 'textarea', required: true }],
      initial: {},
      onSubmit: (v) =>
        mutate(
          () => api.post(`/questionnaires/questions/${questionId}/subquestions`, { text: v.text }),
          'Sub-ítem creado',
        ),
    });

  const editSub = (s: { id: string; text: string }) =>
    setModal({
      title: 'Editar sub-ítem',
      fields: [{ name: 'text', label: 'Texto', type: 'textarea', required: true }],
      initial: { text: s.text },
      onSubmit: (v) =>
        mutate(
          () => api.put(`/questionnaires/subquestions/${s.id}`, { text: v.text }),
          'Sub-ítem actualizado',
        ),
    });

  const del = (url: string, message: string, okMsg: string) =>
    setConfirm({ message, onConfirm: () => mutate(() => api.delete(url), okMsg) });

  if (loading)
    return (
      <div className="flex justify-center py-12">
        <LoadingSpinner size="lg" />
      </div>
    );
  if (error) return <ErrorMessage message={error} />;

  return (
    <div className="space-y-6">
      <PageHead
        title="Catálogo COSO"
        sub="Autoría de cuestionarios: componentes, factores, preguntas y sub-ítems"
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[300px_1fr]">
        {/* Lista de templates */}
        <div
          className="rounded-xl border"
          style={{ background: 'var(--ds-bg-elev)', borderColor: 'var(--ds-border)' }}
        >
          <div
            className="flex items-center justify-between border-b px-4 py-3"
            style={{ borderColor: 'var(--ds-border)' }}
          >
            <span className="text-[13px] font-semibold text-[var(--ds-fg)]">Cuestionarios</span>
            <Button
              size="sm"
              onClick={newTemplate}
              className="h-7 gap-1 text-[12px] text-white"
              style={{ background: NAVY }}
            >
              <Plus className="size-3.5" />
              Nuevo
            </Button>
          </div>
          <ul className="p-2">
            {templates.length === 0 && (
              <li className="px-2 py-4 text-center text-[12px] text-[var(--ds-fg-muted)]">
                Sin cuestionarios. Crea el primero.
              </li>
            )}
            {templates.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => setSelected(t.formCode)}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors',
                    selected === t.formCode
                      ? 'bg-[var(--ds-active)] text-[var(--ds-fg)]'
                      : 'text-[var(--ds-fg-muted)] hover:bg-[var(--ds-hover)]',
                  )}
                >
                  <span className="min-w-0">
                    <span className="font-mono text-[11px]" style={{ color: NAVY }}>
                      {t.formCode}
                    </span>
                    <span className="block truncate">{t.name}</span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 opacity-50" />
                </button>
              </li>
            ))}
          </ul>
        </div>

        {/* Editor de estructura */}
        <div
          className="rounded-xl border"
          style={{ background: 'var(--ds-bg-elev)', borderColor: 'var(--ds-border)' }}
        >
          {!selected ? (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-[var(--ds-fg-muted)]">
              <FileStack className="size-8 opacity-40" />
              <p className="text-[13px]">Selecciona un cuestionario para editar su estructura.</p>
            </div>
          ) : loadingDetail || !detail ? (
            <div className="flex justify-center py-16">
              <LoadingSpinner size="md" />
            </div>
          ) : (
            <div className="p-5">
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-[16px] font-semibold text-[var(--ds-fg)]">
                    <span className="font-mono text-[13px]" style={{ color: NAVY }}>
                      {detail.formCode}
                    </span>{' '}
                    · {detail.name}
                  </h2>
                  <p className="text-[12px] text-[var(--ds-fg-muted)]">
                    {detail.stats.components} componentes · {detail.stats.factors} factores ·{' '}
                    {detail.stats.questions} preguntas · {detail.stats.subQuestions} sub-ítems
                  </p>
                </div>
                <div className="flex gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 text-[12px]"
                    onClick={() => editTemplate(detail)}
                  >
                    <Pencil className="size-3.5" />
                    Editar
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 text-[12px] text-red-600 border-red-200 hover:bg-red-50"
                    onClick={() =>
                      del(
                        `/questionnaires/templates/${detail.id}`,
                        `¿Eliminar el cuestionario ${detail.formCode}? (solo si no tiene instancias)`,
                        'Cuestionario eliminado',
                      )
                    }
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>

              <Button
                size="sm"
                onClick={addComponent}
                className="mb-3 h-8 gap-1.5 text-[12px] text-white"
                style={{ background: NAVY }}
              >
                <Plus className="size-3.5" />
                Agregar componente
              </Button>

              <div className="space-y-3">
                {detail.components.length === 0 && (
                  <p className="text-[12px] text-[var(--ds-fg-muted)]">Sin componentes aún.</p>
                )}
                {detail.components.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-lg border"
                    style={{ borderColor: 'var(--ds-border)' }}
                  >
                    <div
                      className="flex items-center justify-between gap-2 border-b px-3 py-2"
                      style={{ borderColor: 'var(--ds-border)', background: 'var(--ds-bg)' }}
                    >
                      <span className="text-[14px] font-semibold" style={{ color: NAVY }}>
                        {c.name}
                      </span>
                      <RowActions
                        onAdd={() => addFactor(c.id)}
                        addLabel="Factor"
                        onEdit={() => editComponent(c)}
                        onDelete={() =>
                          del(
                            `/questionnaires/components/${c.id}`,
                            `¿Eliminar el componente "${c.name}"?`,
                            'Componente eliminado',
                          )
                        }
                      />
                    </div>
                    <div className="space-y-2 p-3">
                      {c.factors.length === 0 && (
                        <p className="text-[11.5px] text-[var(--ds-fg-muted)]">Sin factores.</p>
                      )}
                      {c.factors.map((f) => (
                        <FactorEditor
                          key={f.id}
                          factor={f}
                          componentId={c.id}
                          depth={0}
                          onAddFactor={addFactor}
                          onEditFactor={editFactor}
                          onAddQuestion={addQuestion}
                          onEditQuestion={editQuestion}
                          onAddSub={addSub}
                          onEditSub={editSub}
                          onDelete={del}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {modal && <FieldModal state={modal} onClose={() => setModal(null)} />}
      <ConfirmDialog
        open={!!confirm}
        title="Confirmar eliminación"
        message={confirm?.message ?? ''}
        confirmLabel="Eliminar"
        variant="destructive"
        onConfirm={async () => {
          await confirm?.onConfirm();
          setConfirm(null);
        }}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}

// ── Row actions (add/edit/delete) ─────────────────────────────────────────────
function RowActions({
  onAdd,
  addLabel,
  onEdit,
  onDelete,
}: {
  onAdd?: () => void;
  addLabel?: string;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      {onAdd && (
        <Button
          size="sm"
          variant="ghost"
          className="h-6 gap-1 px-1.5 text-[11px] text-[var(--ds-fg-muted)]"
          onClick={onAdd}
        >
          <Plus className="size-3.5" />
          {addLabel}
        </Button>
      )}
      <Button
        size="sm"
        variant="ghost"
        className="size-6 p-0 text-[var(--ds-fg-muted)]"
        onClick={onEdit}
      >
        <Pencil className="size-3.5" />
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className="size-6 p-0 text-red-500 hover:text-red-700"
        onClick={onDelete}
      >
        <Trash2 className="size-3.5" />
      </Button>
    </div>
  );
}

// ── Factor recursivo ──────────────────────────────────────────────────────────
interface FactorEditorProps {
  factor: FactorNode;
  componentId: string;
  depth: number;
  onAddFactor: (componentId: string, parentId?: string) => void;
  onEditFactor: (f: FactorNode) => void;
  onAddQuestion: (factorId: string) => void;
  onEditQuestion: (q: MainQuestionNode) => void;
  onAddSub: (questionId: string) => void;
  onEditSub: (s: { id: string; text: string }) => void;
  onDelete: (url: string, message: string, okMsg: string) => void;
}

function FactorEditor(props: FactorEditorProps) {
  const {
    factor: f,
    componentId,
    depth,
    onAddFactor,
    onEditFactor,
    onAddQuestion,
    onEditQuestion,
    onAddSub,
    onEditSub,
    onDelete,
  } = props;
  return (
    <details
      open={depth < 1}
      className="group rounded-md border"
      style={{ borderColor: 'var(--ds-border)', marginLeft: depth * 12 }}
    >
      <summary className="flex cursor-pointer items-center justify-between gap-2 px-2.5 py-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-[10px] text-[var(--ds-fg-muted)] transition-transform group-open:rotate-90">
            ▶
          </span>
          {f.code && (
            <span
              className="rounded bg-[#1B3A5C]/10 px-1.5 py-0.5 font-mono text-[10px]"
              style={{ color: NAVY }}
            >
              {f.code}
            </span>
          )}
          <span className="truncate text-[13px] font-medium text-[var(--ds-fg)]">{f.name}</span>
          <span className="shrink-0 text-[10.5px] text-[var(--ds-fg-muted)]">
            ópt {f.optimalScore} · infl {f.influence}
          </span>
        </div>
        <RowActions
          onAdd={() => onAddFactor(componentId, f.id)}
          addLabel="Sub"
          onEdit={() => onEditFactor(f)}
          onDelete={() =>
            onDelete(
              `/questionnaires/factors/${f.id}`,
              `¿Eliminar el factor "${f.name}"?`,
              'Factor eliminado',
            )
          }
        />
      </summary>
      <div className="space-y-2 px-3 pb-2 pt-1">
        {/* Preguntas */}
        <div className="flex items-center justify-between">
          <span className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--ds-fg-muted)]">
            Preguntas
          </span>
          <Button
            size="sm"
            variant="ghost"
            className="h-6 gap-1 px-1.5 text-[11px]"
            onClick={() => onAddQuestion(f.id)}
          >
            <Plus className="size-3" />
            Pregunta
          </Button>
        </div>
        {f.questions.map((q, i) => (
          <div
            key={q.id}
            className="rounded border px-2 py-1.5"
            style={{ borderColor: 'var(--ds-border)' }}
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-[12.5px] text-[var(--ds-fg)]">
                <span className="font-semibold" style={{ color: NAVY }}>
                  {i + 1}.
                </span>{' '}
                {q.text}
              </p>
              <RowActions
                onAdd={() => onAddSub(q.id)}
                addLabel="Sub-ítem"
                onEdit={() => onEditQuestion(q)}
                onDelete={() =>
                  onDelete(
                    `/questionnaires/questions/${q.id}`,
                    '¿Eliminar esta pregunta?',
                    'Pregunta eliminada',
                  )
                }
              />
            </div>
            {q.subQuestions.length > 0 && (
              <ul className="ml-4 mt-1 space-y-1">
                {q.subQuestions.map((s) => (
                  <li
                    key={s.id}
                    className="flex items-start justify-between gap-2 text-[12px] text-[var(--ds-fg-muted)]"
                  >
                    <span>• {s.text}</span>
                    <div className="flex shrink-0 gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="size-5 p-0"
                        onClick={() => onEditSub(s)}
                      >
                        <Pencil className="size-3" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="size-5 p-0 text-red-500"
                        onClick={() =>
                          onDelete(
                            `/questionnaires/subquestions/${s.id}`,
                            '¿Eliminar este sub-ítem?',
                            'Sub-ítem eliminado',
                          )
                        }
                      >
                        <Trash2 className="size-3" />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
        {/* Sub-factores */}
        {f.children.map((child) => (
          <FactorEditor key={child.id} {...props} factor={child} depth={depth + 1} />
        ))}
      </div>
    </details>
  );
}

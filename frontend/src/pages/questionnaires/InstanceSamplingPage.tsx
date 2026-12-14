import {
  fmtPct,
  hasRole,
  numOrNull,
  SAMPLING_TYPE_LABEL,
  useRole,
} from '@components/cgr/cgrLabels';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { Button } from '@components/ui/button';
import { ConfirmDialog } from '@components/ui/ConfirmDialog';
import { Input } from '@components/ui/input';
import { PageHead } from '@components/ui/PageHead';
import { api } from '@lib/api';
import { toast, toastError } from '@lib/toast';
import { ArrowLeft, Layers3, Loader2, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type {
  ApiResponse,
  InstanceFactor,
  QuestionnaireInstanceDetail,
} from '../../types/index.js';

type SamplingTypeT = 'CRITERIO' | 'ESTADISTICO';
type Conclusion = 'ACEPTABLE' | 'INACEPTABLE';
type Num = number | string | null;

interface SamplingProcedure {
  id: string;
  instanceId: string;
  type: SamplingTypeT;
  universo: number;
  muestra: number;
  criterio: string | null;
  confianza: Num;
  riesgoAceptacion: Num;
  errorTolerable: Num;
  desvioEsperado: Num;
  numeroDesvios: number | null;
  desvioMuestra: Num;
  limiteSuperior: Num;
  conclusion: Conclusion | null;
  mainQuestionId: string | null;
  control: { id: string; numero: string | null; text: string } | null;
  metodologia: string;
  hallazgos: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

/** Borrador de formulario: todo como string para inputs controlados. */
interface Draft {
  type: SamplingTypeT;
  universo: string;
  muestra: string;
  mainQuestionId: string;
  criterio: string;
  riesgoAceptacion: string;
  errorTolerable: string;
  desvioEsperado: string;
  numeroDesvios: string;
  limiteSuperior: string;
  conclusion: '' | Conclusion;
  metodologia: string;
  hallazgos: string;
}

const EMPTY_DRAFT: Draft = {
  type: 'CRITERIO',
  universo: '',
  muestra: '',
  mainQuestionId: '',
  criterio: '',
  riesgoAceptacion: '',
  errorTolerable: '',
  desvioEsperado: '',
  numeroDesvios: '',
  limiteSuperior: '',
  conclusion: '',
  metodologia: '',
  hallazgos: '',
};

const s = (v: unknown) => (v === null || v === undefined ? '' : String(Number(v)));

function toDraft(sp: SamplingProcedure): Draft {
  const riesgo =
    numOrNull(sp.riesgoAceptacion) ??
    (numOrNull(sp.confianza) !== null ? 100 - Number(sp.confianza) : null);
  return {
    type: sp.type,
    universo: String(sp.universo),
    muestra: String(sp.muestra),
    mainQuestionId: sp.mainQuestionId ?? '',
    criterio: sp.criterio ?? '',
    riesgoAceptacion: riesgo === null ? '' : String(riesgo),
    errorTolerable: s(sp.errorTolerable),
    desvioEsperado: s(sp.desvioEsperado),
    numeroDesvios: sp.numeroDesvios === null ? '' : String(sp.numeroDesvios),
    limiteSuperior: s(sp.limiteSuperior),
    conclusion: sp.conclusion ?? '',
    metodologia: sp.metodologia,
    hallazgos: sp.hallazgos ?? '',
  };
}

/** Derivaciones §6.4.2 — mismas reglas que el backend (normalizeSamplingValues). */
function derive(d: Draft) {
  const muestra = numOrNull(d.muestra);
  const nd = numOrNull(d.numeroDesvios);
  const tol = numOrNull(d.errorTolerable);
  const lim = numOrNull(d.limiteSuperior);
  const riesgo = numOrNull(d.riesgoAceptacion);
  const desvioMuestra = nd !== null && muestra ? Math.round((nd / muestra) * 10000) / 100 : null;
  const conclusion: Conclusion | null =
    lim !== null && tol !== null ? (lim > tol ? 'INACEPTABLE' : 'ACEPTABLE') : null;
  const errors: string[] = [];
  const universo = numOrNull(d.universo);
  if (universo !== null && muestra !== null && muestra > universo)
    errors.push('La muestra no puede ser mayor al universo.');
  if (nd !== null && muestra !== null && nd > muestra)
    errors.push('El número de desvíos no puede ser mayor a la muestra.');
  const esp = numOrNull(d.desvioEsperado);
  if (esp !== null && tol !== null && esp > tol)
    errors.push('El desvío esperado no puede exceder el porcentaje máximo aceptable.');
  if (lim !== null && desvioMuestra !== null && lim < desvioMuestra)
    errors.push('El límite superior no puede ser menor al % de desvío de la muestra.');
  if (d.type === 'ESTADISTICO' && (tol === null || riesgo === null)) {
    errors.push(
      'El muestreo estadístico requiere el riesgo de aceptación incorrecta y el porcentaje máximo aceptable de desvío.',
    );
  }
  for (const [k, v] of [
    ['riesgo', riesgo],
    ['tolerable', tol],
    ['esperado', esp],
    ['límite', lim],
  ] as const) {
    if (v !== null && (v < 0 || v > 100))
      errors.push(`El porcentaje ${k} debe estar entre 0 y 100.`);
  }
  return { desvioMuestra, conclusion, confianza: riesgo === null ? null : 100 - riesgo, errors };
}

function toPayload(d: Draft) {
  const n = (v: string) => (v.trim() === '' ? null : Number(v));
  const { conclusion } = derive(d);
  return {
    type: d.type,
    universo: Number(d.universo),
    muestra: Number(d.muestra),
    mainQuestionId: d.mainQuestionId || null,
    criterio: d.criterio.trim() || null,
    riesgoAceptacion: n(d.riesgoAceptacion),
    confianza: n(d.riesgoAceptacion) === null ? null : 100 - Number(d.riesgoAceptacion),
    errorTolerable: n(d.errorTolerable),
    desvioEsperado: n(d.desvioEsperado),
    numeroDesvios: n(d.numeroDesvios),
    desvioMuestra: null, // lo calcula el backend (nº desvíos / muestra × 100)
    limiteSuperior: n(d.limiteSuperior),
    conclusion: conclusion ?? (d.conclusion || null),
    metodologia: d.metodologia.trim(),
    hallazgos: d.hallazgos.trim() || null,
  };
}

interface ControlOption {
  id: string;
  label: string;
}

function flattenControls(factors: InstanceFactor[], out: ControlOption[] = []): ControlOption[] {
  for (const f of factors) {
    for (const q of f.questions) {
      const txt = q.text.length > 110 ? `${q.text.slice(0, 110)}…` : q.text;
      out.push({ id: q.id, label: `${q.numero ? `${q.numero} · ` : ''}${txt}` });
    }
    flattenControls(f.children ?? [], out);
  }
  return out;
}

function Field({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: string;
  hint?: string;
  htmlFor: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <label
          htmlFor={htmlFor}
          className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ds-fg-muted)]"
        >
          {label}
        </label>
        {hint && <span className="text-[10.5px] text-[var(--ds-fg-subtle)]">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

const selectCls =
  'w-full rounded-lg border bg-card px-3 py-2 text-[13px] outline-none focus:ring-2 focus:ring-[var(--ds-primary)]';
const areaCls =
  'w-full resize-y rounded-lg border bg-card px-3 py-2 text-[13px] outline-none focus:ring-2 focus:ring-[var(--ds-primary)]';

function SamplingForm({
  idPrefix,
  draft,
  onChange,
  controls,
}: {
  idPrefix: string;
  draft: Draft;
  onChange: (d: Draft) => void;
  controls: ControlOption[];
}) {
  const der = derive(draft);
  const set = (patch: Partial<Draft>) => onChange({ ...draft, ...patch });
  const id = (k: string) => `${idPrefix}-${k}`;
  const est = draft.type === 'ESTADISTICO';
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Field label="Tipo de muestreo" htmlFor={id('type')}>
          <select
            id={id('type')}
            value={draft.type}
            onChange={(e) => set({ type: e.target.value as SamplingTypeT })}
            className={selectCls}
            style={{ borderColor: 'var(--ds-border)' }}
          >
            <option value="CRITERIO">{SAMPLING_TYPE_LABEL.CRITERIO}</option>
            <option value="ESTADISTICO">{SAMPLING_TYPE_LABEL.ESTADISTICO}</option>
          </select>
        </Field>
        <Field label="Universo" hint="Unidades de muestreo" htmlFor={id('universo')}>
          <Input
            id={id('universo')}
            type="number"
            min={1}
            value={draft.universo}
            onChange={(e) => set({ universo: e.target.value })}
          />
        </Field>
        <Field label="Muestra" hint="≤ universo" htmlFor={id('muestra')}>
          <Input
            id={id('muestra')}
            type="number"
            min={1}
            value={draft.muestra}
            onChange={(e) => set({ muestra: e.target.value })}
          />
        </Field>
      </div>

      <Field
        label="Control probado (atributo)"
        hint="Pregunta del cuestionario de esta instancia"
        htmlFor={id('control')}
      >
        <select
          id={id('control')}
          value={draft.mainQuestionId}
          onChange={(e) => set({ mainQuestionId: e.target.value })}
          className={selectCls}
          style={{ borderColor: 'var(--ds-border)' }}
        >
          <option value="">— Sin vincular —</option>
          {controls.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </Field>

      {!est && (
        <Field
          label="Criterio aplicado"
          hint="Cómo se determinó el tamaño y se seleccionó la muestra"
          htmlFor={id('criterio')}
        >
          <Input
            id={id('criterio')}
            value={draft.criterio}
            onChange={(e) => set({ criterio: e.target.value })}
          />
        </Field>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Field
          label="Riesgo de aceptación incorrecta (%)"
          hint={der.confianza !== null ? `Confianza ${der.confianza}%` : undefined}
          htmlFor={id('riesgo')}
        >
          <Input
            id={id('riesgo')}
            type="number"
            min={0}
            max={100}
            step="0.01"
            value={draft.riesgoAceptacion}
            onChange={(e) => set({ riesgoAceptacion: e.target.value })}
          />
        </Field>
        <Field label="Desvío máximo aceptable (%)" hint="Tasa tolerable" htmlFor={id('tol')}>
          <Input
            id={id('tol')}
            type="number"
            min={0}
            max={100}
            step="0.01"
            value={draft.errorTolerable}
            onChange={(e) => set({ errorTolerable: e.target.value })}
          />
        </Field>
        <Field label="Desvío esperado (%)" htmlFor={id('esp')}>
          <Input
            id={id('esp')}
            type="number"
            min={0}
            max={100}
            step="0.01"
            value={draft.desvioEsperado}
            onChange={(e) => set({ desvioEsperado: e.target.value })}
          />
        </Field>
        <Field
          label="N° de desvíos"
          hint={der.desvioMuestra !== null ? `${der.desvioMuestra}% de la muestra` : undefined}
          htmlFor={id('nd')}
        >
          <Input
            id={id('nd')}
            type="number"
            min={0}
            value={draft.numeroDesvios}
            onChange={(e) => set({ numeroDesvios: e.target.value })}
          />
        </Field>
        <Field
          label="Límite superior de desvío (%)"
          hint="Desvío muestra + margen"
          htmlFor={id('lim')}
        >
          <Input
            id={id('lim')}
            type="number"
            min={0}
            max={100}
            step="0.01"
            value={draft.limiteSuperior}
            onChange={(e) => set({ limiteSuperior: e.target.value })}
          />
        </Field>
        <Field
          label="Conclusión"
          hint={der.conclusion ? 'Derivada (§6.4.2 d)' : undefined}
          htmlFor={id('concl')}
        >
          <select
            id={id('concl')}
            value={der.conclusion ?? draft.conclusion}
            disabled={der.conclusion !== null}
            onChange={(e) => set({ conclusion: e.target.value as Draft['conclusion'] })}
            className={selectCls}
            style={{ borderColor: 'var(--ds-border)' }}
          >
            <option value="">—</option>
            <option value="ACEPTABLE">Aceptable</option>
            <option value="INACEPTABLE">Inaceptable</option>
          </select>
        </Field>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Field label="Metodología" hint="Diseño y selección de la muestra" htmlFor={id('met')}>
          <textarea
            id={id('met')}
            rows={3}
            value={draft.metodologia}
            onChange={(e) => set({ metodologia: e.target.value })}
            className={areaCls}
            style={{ borderColor: 'var(--ds-border)' }}
          />
        </Field>
        <Field label="Hallazgos" hint="Causas e implicancias de los desvíos" htmlFor={id('hal')}>
          <textarea
            id={id('hal')}
            rows={3}
            value={draft.hallazgos}
            onChange={(e) => set({ hallazgos: e.target.value })}
            className={areaCls}
            style={{ borderColor: 'var(--ds-border)' }}
          />
        </Field>
      </div>

      {der.errors.length > 0 && (
        <ul className="space-y-0.5 text-[12px] text-[var(--color-status-red)]" role="alert">
          {der.errors.map((e) => (
            <li key={e}>• {e}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function isValid(d: Draft) {
  return (
    d.universo !== '' &&
    d.muestra !== '' &&
    d.metodologia.trim().length >= 3 &&
    derive(d).errors.length === 0
  );
}

export default function InstanceSamplingPage() {
  const { id: instanceId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const role = useRole();
  const canDelete = hasRole(role, 'ADMIN', 'GERENTE');
  const canWrite = hasRole(role, 'ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<SamplingProcedure[]>([]);
  const [controls, setControls] = useState<ControlOption[]>([]);
  const [formCode, setFormCode] = useState<string>('');
  const [draft, setDraft] = useState<Draft>({ ...EMPTY_DRAFT });
  const [saving, setSaving] = useState(false);
  const [edits, setEdits] = useState<Record<string, Draft>>({});
  const [savingEdit, setSavingEdit] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<SamplingProcedure | null>(null);

  const load = useCallback(async () => {
    if (!instanceId) return;
    setLoading(true);
    setError(null);
    try {
      const [samp, inst] = await Promise.all([
        api.get<ApiResponse<SamplingProcedure[]>>(`/sampling/instances/${instanceId}`),
        api.get<ApiResponse<QuestionnaireInstanceDetail>>(
          `/questionnaires/instances/${instanceId}`,
        ),
      ]);
      if (samp.data.success && samp.data.data) setItems(samp.data.data);
      if (inst.data.success && inst.data.data) {
        setFormCode(inst.data.data.template.formCode);
        setControls(inst.data.data.components.flatMap((c) => flattenControls(c.factors)));
      }
    } catch {
      setError('Error al cargar los procedimientos de muestreo.');
    } finally {
      setLoading(false);
    }
  }, [instanceId]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Recarga SOLO una fila (tras 409) sin perder los borradores de las demás. */
  const reloadRow = async (id: string) => {
    try {
      const { data } = await api.get<ApiResponse<SamplingProcedure>>(`/sampling/${id}`);
      if (data.success && data.data) {
        const fresh = data.data;
        setItems((prev) => prev.map((x) => (x.id === id ? fresh : x)));
      }
    } catch {
      setItems((prev) => prev.filter((x) => x.id !== id));
    }
    setEdits((prev) => {
      const n = { ...prev };
      delete n[id];
      return n;
    });
  };

  const handleCreate = async () => {
    if (!instanceId || !isValid(draft)) return;
    setSaving(true);
    try {
      const { data } = await api.post<ApiResponse<SamplingProcedure>>('/sampling', {
        instanceId,
        ...toPayload(draft),
      });
      if (data.success && data.data) setItems((prev) => [...prev, data.data!]);
      toast.success('Procedimiento de muestreo registrado');
      setDraft({ ...EMPTY_DRAFT });
    } catch (err) {
      toastError(err, 'Error al registrar el muestreo');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (sp: SamplingProcedure) => {
    const d = edits[sp.id];
    if (!d || !isValid(d)) return;
    setSavingEdit(sp.id);
    try {
      const { data } = await api.put<ApiResponse<SamplingProcedure>>(`/sampling/${sp.id}`, {
        ...toPayload(d),
        expectedVersion: sp.version,
      });
      if (data.success && data.data) {
        const fresh = data.data;
        setItems((prev) => prev.map((x) => (x.id === sp.id ? fresh : x)));
      }
      setEdits((prev) => {
        const n = { ...prev };
        delete n[sp.id];
        return n;
      });
      toast.success('Muestreo actualizado');
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 409) {
        toastError(err, 'Otro usuario modificó este muestreo. Se recargó la versión vigente.');
        await reloadRow(sp.id);
      } else {
        toastError(err, 'Error al actualizar el muestreo');
      }
    } finally {
      setSavingEdit(null);
    }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    try {
      await api.delete(`/sampling/${toDelete.id}`);
      setItems((prev) => prev.filter((x) => x.id !== toDelete.id));
      toast.success('Procedimiento de muestreo eliminado');
    } catch (err) {
      toastError(err, 'Error al eliminar');
    } finally {
      setToDelete(null);
    }
  };

  const controlById = useMemo(() => new Map(controls.map((c) => [c.id, c.label])), [controls]);

  if (loading)
    return (
      <div className="p-6">
        <LoadingSpinner size="lg" />
      </div>
    );
  if (error)
    return (
      <div className="p-6">
        <ErrorMessage message={error} />
      </div>
    );

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={() => navigate(-1)} aria-label="Volver">
          <ArrowLeft className="size-4" /> Volver
        </Button>
      </div>

      <PageHead
        title="Procedimientos de Muestreo"
        sub={`Comprobación del funcionamiento de los controles${formCode ? ` · ${formCode}` : ''} (G/CE-018 v2 §6.4: muestreo a criterio §6.4.1 y estadístico de atributos §6.4.2)`}
      />

      {canWrite && (
        <section
          className="rounded-[var(--ds-radius-card,14px)] border bg-card p-5"
          style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
          aria-labelledby="nuevo-muestreo"
        >
          <h3 id="nuevo-muestreo" className="mb-4 text-[14px] font-semibold text-[var(--ds-fg)]">
            Nuevo procedimiento
          </h3>
          <SamplingForm idPrefix="new" draft={draft} onChange={setDraft} controls={controls} />
          <div className="mt-4 flex justify-end">
            <Button
              onClick={handleCreate}
              disabled={saving || !isValid(draft)}
              style={{ background: 'var(--ds-primary)', color: 'white' }}
              aria-label="Registrar procedimiento de muestreo"
            >
              {saving ? (
                <Loader2 className="mr-2 size-4 animate-spin" />
              ) : (
                <Plus className="mr-2 size-4" />
              )}
              Registrar
            </Button>
          </div>
        </section>
      )}

      {items.length === 0 ? (
        <div
          className="rounded-[var(--ds-radius-card,14px)] border bg-card p-8 text-center"
          style={{ borderColor: 'var(--ds-border)' }}
        >
          <Layers3 className="mx-auto mb-3 size-8 text-[var(--ds-fg-subtle)]" />
          <h3 className="text-[15px] font-semibold text-[var(--ds-fg)]">
            Sin procedimientos de muestreo
          </h3>
          <p className="mx-auto mt-2 max-w-md text-[12.5px] text-[var(--ds-fg-muted)]">
            Registre las muestras diseñadas para comprobar el funcionamiento de los controles; se
            describen en la metodología del Informe Ejecutivo.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((sp) => {
            const editing = edits[sp.id];
            const ctrl = sp.control
              ? `${sp.control.numero ? `${sp.control.numero} · ` : ''}${sp.control.text}`
              : sp.mainQuestionId
                ? controlById.get(sp.mainQuestionId)
                : null;
            return (
              <article
                key={sp.id}
                className="rounded-[var(--ds-radius-card,14px)] border bg-card"
                style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
              >
                <header
                  className="flex items-start justify-between gap-3 border-b px-5 py-3"
                  style={{ borderColor: 'var(--ds-border)' }}
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ds-fg-muted)]">
                      {SAMPLING_TYPE_LABEL[sp.type] ?? sp.type}
                    </div>
                    <div className="truncate text-[13.5px] font-semibold text-[var(--ds-fg)]">
                      {ctrl ?? 'Control no vinculado'}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {sp.conclusion && (
                      <span
                        className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                        style={{
                          background:
                            sp.conclusion === 'ACEPTABLE'
                              ? 'rgb(16 185 129 / 0.12)'
                              : 'rgb(239 68 68 / 0.12)',
                          color:
                            sp.conclusion === 'ACEPTABLE'
                              ? 'var(--color-status-green)'
                              : 'var(--color-status-red)',
                        }}
                      >
                        {sp.conclusion === 'ACEPTABLE' ? 'Aceptable' : 'Inaceptable'}
                      </span>
                    )}
                    {canWrite && !editing && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setEdits((p) => ({ ...p, [sp.id]: toDraft(sp) }))}
                        aria-label="Editar procedimiento de muestreo"
                      >
                        <Pencil className="size-4" />
                      </Button>
                    )}
                    {canDelete && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setToDelete(sp)}
                        aria-label="Eliminar procedimiento de muestreo"
                        className="text-[var(--color-status-red)]"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    )}
                  </div>
                </header>
                {editing ? (
                  <div className="p-5">
                    <SamplingForm
                      idPrefix={`e-${sp.id}`}
                      draft={editing}
                      onChange={(d) => setEdits((p) => ({ ...p, [sp.id]: d }))}
                      controls={controls}
                    />
                    <div className="mt-4 flex justify-end gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setEdits((p) => {
                            const n = { ...p };
                            delete n[sp.id];
                            return n;
                          })
                        }
                        aria-label="Cancelar edición"
                      >
                        <X className="mr-1 size-3.5" /> Cancelar
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => handleSaveEdit(sp)}
                        disabled={savingEdit === sp.id || !isValid(editing)}
                        style={{ background: 'var(--ds-primary)', color: 'white' }}
                        aria-label="Guardar cambios del muestreo"
                      >
                        {savingEdit === sp.id ? (
                          <Loader2 className="mr-2 size-3.5 animate-spin" />
                        ) : (
                          <Save className="mr-2 size-3.5" />
                        )}
                        Guardar
                      </Button>
                    </div>
                  </div>
                ) : (
                  <dl className="grid grid-cols-2 gap-x-6 gap-y-2 px-5 py-4 text-[12.5px] md:grid-cols-4">
                    {[
                      ['Universo', sp.universo.toLocaleString('es-BO')],
                      ['Muestra', sp.muestra.toLocaleString('es-BO')],
                      ['Riesgo de aceptación', fmtPct(sp.riesgoAceptacion)],
                      ['Confianza', fmtPct(sp.confianza)],
                      ['Desvío máx. aceptable', fmtPct(sp.errorTolerable)],
                      ['Desvío esperado', fmtPct(sp.desvioEsperado)],
                      ['N° desvíos', sp.numeroDesvios ?? '—'],
                      ['% desvío muestra', fmtPct(sp.desvioMuestra)],
                      ['Límite superior', fmtPct(sp.limiteSuperior)],
                    ].map(([k, v]) => (
                      <div key={String(k)}>
                        <dt className="text-[10.5px] uppercase tracking-wider text-[var(--ds-fg-subtle)]">
                          {k}
                        </dt>
                        <dd className="font-medium text-[var(--ds-fg)]">{v}</dd>
                      </div>
                    ))}
                    {sp.criterio && (
                      <div className="col-span-2 md:col-span-4">
                        <dt className="text-[10.5px] uppercase tracking-wider text-[var(--ds-fg-subtle)]">
                          Criterio
                        </dt>
                        <dd>{sp.criterio}</dd>
                      </div>
                    )}
                    <div className="col-span-2 md:col-span-4">
                      <dt className="text-[10.5px] uppercase tracking-wider text-[var(--ds-fg-subtle)]">
                        Metodología
                      </dt>
                      <dd className="whitespace-pre-wrap">{sp.metodologia}</dd>
                    </div>
                    {sp.hallazgos && (
                      <div className="col-span-2 md:col-span-4">
                        <dt className="text-[10.5px] uppercase tracking-wider text-[var(--ds-fg-subtle)]">
                          Hallazgos
                        </dt>
                        <dd className="whitespace-pre-wrap">{sp.hallazgos}</dd>
                      </div>
                    )}
                  </dl>
                )}
              </article>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={!!toDelete}
        title="Eliminar procedimiento de muestreo"
        message="¿Eliminar este procedimiento de muestreo? La eliminación queda registrada en la trazabilidad."
        confirmLabel="Eliminar"
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}

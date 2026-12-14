import {
  type DeficiencyType,
  formCodeBase,
  hasRole,
  SIG_META,
  type Significatividad,
  TIPO_DEFICIENCIA_LABEL,
  useRole,
} from '@components/cgr/cgrLabels';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { Button } from '@components/ui/button';
import { ConfirmDialog } from '@components/ui/ConfirmDialog';
import { PageHead } from '@components/ui/PageHead';
import { api } from '@lib/api';
import { toast, toastError } from '@lib/toast';
import {
  ArrowLeft,
  Check,
  Info,
  Loader2,
  Save,
  ShieldAlert,
  ShieldPlus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { ApiResponse } from '../../types/index.js';

interface RiskModalState {
  deficiencyId: string;
  projectId: string;
  componentId: string;
  componentName: string;
  sourceDeficiencyId: string;
  description: string;
  probability: number;
  impact: number;
}

interface SuggestResponse {
  alreadyDerived: boolean;
  existingRiskId: string | null;
  suggestion: {
    projectId: string;
    componentId: string;
    componentName: string;
    description: string;
    probability: number;
    impact: number;
    riskLevel: string;
    sourceDeficiencyId: string;
  };
}

const RISK_LEVEL_META: Record<string, { label: string; color: string }> = {
  BAJO: { label: 'Bajo', color: '#16a34a' },
  MEDIO: { label: 'Medio', color: '#f59e0b' },
  ALTO: { label: 'Alto', color: '#f97316' },
  CRITICO: { label: 'Crítico', color: '#dc2626' },
};

function computeRiskLevel(p: number, i: number): string {
  const s = p * i;
  if (s >= 20) return 'CRITICO';
  if (s >= 12) return 'ALTO';
  if (s >= 6) return 'MEDIO';
  return 'BAJO';
}

interface ControlDeficiency {
  id: string;
  instanceId: string;
  componentId: string;
  factorId: string | null;
  responseId: string | null;
  deficiencyType: DeficiencyType;
  significatividad: Significatividad;
  numero: number | null;
  titulo: string;
  condicion: string;
  criterio: string;
  causa: string;
  efecto: string;
  recomendacion: string | null;
  comentariosResponsables: string | null;
  opinionResponsables: string | null;
  recomendacionAceptada: boolean | null;
  fechaImplantacion: string | null;
  version: number;
  component?: { id: string; name: string };
  factor?: { id: string; name: string; code: string | null } | null;
  response?: {
    id: string;
    workPaperRef?: string | null;
    workPaperRefDesign?: string | null;
    mainQuestion: { id: string; text: string; numero?: string | null };
  } | null;
  instance?: { template?: { formCode: string } } | null;
  auditor?: { id: string; fullName: string } | null;
  updatedAt: string;
}

type EditableField =
  | 'titulo'
  | 'condicion'
  | 'criterio'
  | 'causa'
  | 'efecto'
  | 'recomendacion'
  | 'comentariosResponsables'
  | 'opinionResponsables'
  | 'recomendacionAceptada'
  | 'fechaImplantacion';

function SigBadge({ value }: { value: Significatividad }) {
  const m = SIG_META[value];
  return (
    <span
      className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider"
      style={{ background: m.bg, color: m.color }}
      title="Derivada del CPO del componente en el diagnóstico vigente (Tabla Nº 6) — no editable"
    >
      {m.label}
    </span>
  );
}

function TextArea({
  id,
  label,
  value,
  onChange,
  rows = 3,
  hint,
  required,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  rows?: number;
  hint?: string;
  required?: boolean;
}) {
  const missing = required && !value.trim();
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <label
          htmlFor={id}
          className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ds-fg-muted)]"
        >
          {label}
          {required && <span className="ml-0.5 text-[var(--color-status-red)]">*</span>}
        </label>
        {hint && <span className="text-[10.5px] text-[var(--ds-fg-subtle)]">{hint}</span>}
      </div>
      <textarea
        id={id}
        value={value}
        rows={rows}
        aria-invalid={missing || undefined}
        onChange={(e) => onChange(e.target.value)}
        className="w-full resize-y rounded-lg border bg-card px-3 py-2 text-[13px] text-[var(--ds-fg)] outline-none focus:ring-2 focus:ring-[var(--ds-primary)]"
        style={{ borderColor: missing ? 'var(--color-status-red)' : 'var(--ds-border)' }}
      />
    </div>
  );
}

export default function InstanceDeficienciesPage() {
  const fieldId = useId();
  const { id: instanceId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const role = useRole();
  // Matriz RBAC del backend: DELETE /deficiencies = ADMIN/GERENTE; riesgo derivado requiere
  // suggest (ADMIN/GERENTE/SUPERVISOR) + POST /risks (ADMIN/GERENTE) → solo ADMIN/GERENTE.
  const canDelete = hasRole(role, 'ADMIN', 'GERENTE');
  const canDeriveRisk = hasRole(role, 'ADMIN', 'GERENTE');
  const canWrite = hasRole(role, 'ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<ControlDeficiency[]>([]);
  const [dirty, setDirty] = useState<Record<string, boolean>>({});
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const [saving, setSaving] = useState<string | null>(null);
  const [autoPopulating, setAutoPopulating] = useState(false);
  const [toDelete, setToDelete] = useState<ControlDeficiency | null>(null);

  // Ciclo COSO — generación de riesgo desde deficiencia
  const [derivedIds, setDerivedIds] = useState<Set<string>>(new Set());
  const [riskModal, setRiskModal] = useState<RiskModalState | null>(null);
  const [riskBusy, setRiskBusy] = useState(false);

  /** Carga todas las deficiencias conservando los borradores sin guardar. */
  const load = useCallback(async () => {
    if (!instanceId) return;
    setLoading((prev) => prev && true);
    setError(null);
    try {
      const { data } = await api.get<ApiResponse<ControlDeficiency[]>>(
        `/deficiencies/instances/${instanceId}`,
      );
      if (data.success && data.data) {
        const fresh = data.data;
        setItems((prev) => {
          const local = new Map(prev.filter((d) => dirtyRef.current[d.id]).map((d) => [d.id, d]));
          return fresh.map((d) => local.get(d.id) ?? d);
        });
      }
    } catch {
      setError('Error al cargar las deficiencias.');
    } finally {
      setLoading(false);
    }
  }, [instanceId]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Recarga SOLO una deficiencia (tras 409) descartando su borrador. */
  const reloadRow = async (id: string) => {
    try {
      const { data } = await api.get<ApiResponse<ControlDeficiency>>(`/deficiencies/${id}`);
      if (data.success && data.data) {
        const fresh = data.data;
        setItems((prev) => prev.map((x) => (x.id === id ? fresh : x)));
      }
    } catch {
      setItems((prev) => prev.filter((x) => x.id !== id));
    }
    setDirty((prev) => {
      const n = { ...prev };
      delete n[id];
      return n;
    });
  };

  const handleField = (id: string, field: EditableField, value: string | boolean | null) => {
    setItems((prev) => prev.map((d) => (d.id === id ? { ...d, [field]: value } : d)));
    setDirty((prev) => ({ ...prev, [id]: true }));
  };

  const handleSave = async (d: ControlDeficiency) => {
    setSaving(d.id);
    try {
      const { data } = await api.put<ApiResponse<ControlDeficiency>>(`/deficiencies/${d.id}`, {
        titulo: d.titulo,
        condicion: d.condicion,
        criterio: d.criterio,
        causa: d.causa,
        efecto: d.efecto,
        recomendacion: d.recomendacion ?? null,
        comentariosResponsables: d.comentariosResponsables ?? null,
        opinionResponsables: d.opinionResponsables ?? null,
        recomendacionAceptada: d.recomendacionAceptada,
        fechaImplantacion: d.fechaImplantacion ? d.fechaImplantacion.slice(0, 10) : null,
        expectedVersion: d.version, // optimistic locking (obligatorio)
      });
      if (data.success && data.data) {
        const fresh = data.data;
        setItems((prev) => prev.map((x) => (x.id === d.id ? fresh : x)));
      }
      setDirty((prev) => {
        const n = { ...prev };
        delete n[d.id];
        return n;
      });
      toast.success(`Deficiencia ${d.numero != null ? `H${d.numero} ` : ''}guardada`);
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 409) {
        toastError(
          err,
          'Otro usuario modificó esta deficiencia. Se recargó su versión vigente; los demás borradores se conservan.',
        );
        await reloadRow(d.id);
      } else {
        toastError(err, 'Error al guardar deficiencia');
      }
    } finally {
      setSaving(null);
    }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    try {
      await api.delete(`/deficiencies/${toDelete.id}`);
      setItems((prev) => prev.filter((x) => x.id !== toDelete.id));
      toast.success('Deficiencia eliminada');
    } catch (err) {
      toastError(err, 'Error al eliminar');
    } finally {
      setToDelete(null);
    }
  };

  const handleAutoPopulate = async () => {
    if (!instanceId) return;
    setAutoPopulating(true);
    try {
      const { data } = await api.post<
        ApiResponse<{ created: number; skipped: number; total: number }>
      >(`/deficiencies/instances/${instanceId}/auto-populate`);
      if (data.success) {
        toast.success(data.message ?? 'Deficiencias auto-pobladas');
        await load();
      }
    } catch (err) {
      toastError(err, 'Error al auto-poblar deficiencias');
    } finally {
      setAutoPopulating(false);
    }
  };

  // Ciclo COSO: pedir sugerencia y abrir modal editable
  const openRiskModal = async (d: ControlDeficiency) => {
    setRiskBusy(true);
    try {
      const { data } = await api.get<ApiResponse<SuggestResponse>>(
        `/risks/suggest-from-deficiency/${d.id}`,
      );
      if (!data.success || !data.data) return;
      if (data.data.alreadyDerived) {
        setDerivedIds((prev) => new Set(prev).add(d.id));
        toast.info('Esta deficiencia ya tiene un riesgo derivado');
        return;
      }
      const s = data.data.suggestion;
      setRiskModal({
        deficiencyId: d.id,
        projectId: s.projectId,
        componentId: s.componentId,
        componentName: s.componentName,
        sourceDeficiencyId: s.sourceDeficiencyId,
        description: s.description,
        probability: s.probability,
        impact: s.impact,
      });
    } catch (err) {
      toastError(err, 'No se pudo generar la sugerencia de riesgo');
    } finally {
      setRiskBusy(false);
    }
  };

  const submitRisk = async () => {
    if (!riskModal) return;
    setRiskBusy(true);
    try {
      await api.post('/risks', {
        projectId: riskModal.projectId,
        componentId: riskModal.componentId,
        description: riskModal.description,
        probability: riskModal.probability,
        impact: riskModal.impact,
        nature: 'CONTROL',
        origin: 'DERIVADO_DEFICIENCIA',
        sourceDeficiencyId: riskModal.sourceDeficiencyId,
      });
      setDerivedIds((prev) => new Set(prev).add(riskModal.deficiencyId));
      setRiskModal(null);
      toast.success('Riesgo creado y vinculado a la deficiencia');
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 409) {
        toastError(err, 'Esta deficiencia ya tiene un riesgo derivado');
        setDerivedIds((prev) => new Set(prev).add(riskModal.deficiencyId));
        setRiskModal(null);
      } else {
        toastError(err, 'Error al crear el riesgo');
      }
    } finally {
      setRiskBusy(false);
    }
  };

  const grouped: Record<Significatividad, ControlDeficiency[]> = {
    MUY_SIGNIFICATIVAS: [],
    SIGNIFICATIVAS: [],
    NO_SIGNIFICATIVAS: [],
  };
  for (const d of items) grouped[d.significatividad].push(d);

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
        title="Deficiencias de Control Interno"
        sub="G/CE-018 v2 §7.2.2: Condición · Criterio · Causa · Efecto · Recomendación (H#/R#, Tabla Nº 7) · Comentarios y opinión de los responsables · Seguimiento §7.4"
        actions={
          canWrite ? (
            <Button
              onClick={handleAutoPopulate}
              disabled={autoPopulating}
              className="hover:opacity-90"
              style={{ background: 'var(--ds-accent)', color: '#0F2440' }}
              aria-label="Auto-poblar deficiencias desde las respuestas del cuestionario"
            >
              {autoPopulating ? (
                <Loader2 className="mr-2 size-4 animate-spin" />
              ) : (
                <Sparkles className="mr-2 size-4" />
              )}
              Auto-poblar desde respuestas
            </Button>
          ) : undefined
        }
      />

      <div
        className="flex items-start gap-2 rounded-lg border px-4 py-3 text-[12px] text-[var(--ds-fg-muted)]"
        style={{ borderColor: 'var(--ds-border)', background: 'var(--ds-bg-sunken)' }}
      >
        <Info className="mt-0.5 size-4 shrink-0" />
        <span>
          La significatividad se deriva del CPO del componente en el diagnóstico vigente (Tabla Nº
          6) y no es editable. Ejecute el diagnóstico antes de auto-poblar. Los cinco campos
          marcados con * son obligatorios para aprobar el Informe Final.
        </span>
      </div>

      {items.length === 0 && (
        <div
          className="rounded-[var(--ds-radius-card,14px)] border bg-card p-8 text-center"
          style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
        >
          <ShieldAlert className="mx-auto mb-3 size-8 text-[var(--ds-fg-subtle)]" />
          <h3 className="text-[15px] font-semibold text-[var(--ds-fg)]">
            No hay deficiencias documentadas
          </h3>
          <p className="mx-auto mt-2 max-w-md text-[12.5px] text-[var(--ds-fg-muted)]">
            Usa "Auto-poblar desde respuestas" para generar deficiencias a partir de los controles
            calificados como control inexistente, control no diseñado o control no aplicado o mal
            aplicado (Tabla Nº 5).
          </p>
        </div>
      )}

      {(['MUY_SIGNIFICATIVAS', 'SIGNIFICATIVAS', 'NO_SIGNIFICATIVAS'] as Significatividad[]).map(
        (bucket) => {
          const list = grouped[bucket];
          if (list.length === 0) return null;
          const meta = SIG_META[bucket];
          return (
            <section
              key={bucket}
              className="space-y-3"
              aria-label={`Deficiencias ${meta.label.toLowerCase()}s`}
            >
              <div className="flex items-center gap-3">
                <span
                  className="rounded-full px-3 py-1 text-[11.5px] font-semibold uppercase tracking-[0.05em]"
                  style={{ background: meta.bg, color: meta.color }}
                >
                  {meta.label} ({list.length})
                </span>
              </div>
              {list.map((d) => {
                const h = d.numero != null ? `H${d.numero}` : 'H—';
                const r = d.numero != null ? `R${d.numero}` : 'R—';
                const fid = (k: string) => `def-${d.id}-${k}`;
                const control = d.response?.mainQuestion;
                const fc = formCodeBase(d.instance?.template?.formCode);
                return (
                  <article
                    key={d.id}
                    className="overflow-hidden rounded-[var(--ds-radius-card,14px)] border bg-card"
                    style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
                  >
                    <header
                      className="flex items-center justify-between gap-3 px-5 py-3"
                      style={{ background: 'var(--ds-primary)', color: 'white' }}
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] uppercase tracking-wider opacity-80">
                          <span className="font-bold" style={{ color: '#E8A838' }}>
                            Deficiencia {h}
                          </span>{' '}
                          · {TIPO_DEFICIENCIA_LABEL[d.deficiencyType]}
                        </div>
                        <div className="truncate text-[14px] font-semibold">{d.titulo}</div>
                        <div className="mt-0.5 text-[11.5px] opacity-85">
                          {fc ? `${fc} · ` : ''}
                          {d.component?.name ?? '—'}
                          {d.factor ? ` · ${d.factor.name}` : ''}
                          {control?.numero ? ` · Control ${control.numero}` : ''}
                          {d.response?.workPaperRef ? ` · Ref. P/T ${d.response.workPaperRef}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <SigBadge value={d.significatividad} />
                        {canDelete && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setToDelete(d)}
                            className="text-white hover:bg-white/10"
                            aria-label={`Eliminar deficiencia ${h}`}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        )}
                      </div>
                    </header>

                    <div className="grid grid-cols-1 gap-4 p-5 md:grid-cols-2">
                      <div className="md:col-span-2">
                        <TextArea
                          id={fid('titulo')}
                          label="Título"
                          value={d.titulo}
                          rows={1}
                          onChange={(v) => handleField(d.id, 'titulo', v)}
                        />
                      </div>
                      <TextArea
                        id={fid('condicion')}
                        label="a) Condición"
                        hint="Lo detectado y evidenciado"
                        required
                        value={d.condicion}
                        onChange={(v) => handleField(d.id, 'condicion', v)}
                      />
                      <TextArea
                        id={fid('criterio')}
                        label="b) Criterio"
                        hint="Control / norma de referencia"
                        required
                        value={d.criterio}
                        onChange={(v) => handleField(d.id, 'criterio', v)}
                      />
                      <TextArea
                        id={fid('causa')}
                        label="c) Causa"
                        hint="Inferida y validada por el auditor"
                        required
                        value={d.causa}
                        onChange={(v) => handleField(d.id, 'causa', v)}
                      />
                      <TextArea
                        id={fid('efecto')}
                        label="d) Efecto"
                        hint="Consecuencia real o potencial"
                        required
                        value={d.efecto}
                        onChange={(v) => handleField(d.id, 'efecto', v)}
                      />
                      <div className="md:col-span-2">
                        <TextArea
                          id={fid('rec')}
                          label={`Recomendación ${r}`}
                          hint="Debe corregir la causa (§7.3)"
                          required
                          value={d.recomendacion ?? ''}
                          onChange={(v) => handleField(d.id, 'recomendacion', v)}
                        />
                      </div>
                      <TextArea
                        id={fid('com')}
                        label="Comentarios de los servidores públicos responsables"
                        hint="§7.2.2 f)"
                        value={d.comentariosResponsables ?? ''}
                        onChange={(v) => handleField(d.id, 'comentariosResponsables', v)}
                      />
                      <TextArea
                        id={fid('op')}
                        label="Opinión de los responsables superiores"
                        hint="Tabla Nº 7"
                        value={d.opinionResponsables ?? ''}
                        onChange={(v) => handleField(d.id, 'opinionResponsables', v)}
                      />
                      <div>
                        <label
                          htmlFor={fid('acep')}
                          className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ds-fg-muted)]"
                        >
                          Aceptación de la recomendación
                        </label>
                        <select
                          id={fid('acep')}
                          value={
                            d.recomendacionAceptada === true
                              ? 'SI'
                              : d.recomendacionAceptada === false
                                ? 'NO'
                                : ''
                          }
                          onChange={(e) =>
                            handleField(
                              d.id,
                              'recomendacionAceptada',
                              e.target.value === 'SI'
                                ? true
                                : e.target.value === 'NO'
                                  ? false
                                  : null,
                            )
                          }
                          className="w-full rounded-lg border bg-card px-3 py-2 text-[13px] outline-none focus:ring-2 focus:ring-[var(--ds-primary)]"
                          style={{ borderColor: 'var(--ds-border)' }}
                        >
                          <option value="">Pendiente de pronunciamiento</option>
                          <option value="SI">Aceptada</option>
                          <option value="NO">No aceptada</option>
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor={fid('fecha')}
                          className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ds-fg-muted)]"
                        >
                          Fecha de implantación (cronograma §7.4)
                        </label>
                        <input
                          id={fid('fecha')}
                          type="date"
                          value={d.fechaImplantacion ? d.fechaImplantacion.slice(0, 10) : ''}
                          onChange={(e) =>
                            handleField(d.id, 'fechaImplantacion', e.target.value || null)
                          }
                          className="w-full rounded-lg border bg-card px-3 py-2 text-[13px] outline-none focus:ring-2 focus:ring-[var(--ds-primary)]"
                          style={{ borderColor: 'var(--ds-border)' }}
                        />
                      </div>
                    </div>

                    <footer
                      className="flex items-center justify-between gap-3 border-t px-5 py-3"
                      style={{ borderColor: 'var(--ds-border)', background: 'var(--ds-bg-sunken)' }}
                    >
                      {/* Ciclo COSO: generar riesgo desde la deficiencia (solo roles que el backend permite) */}
                      {derivedIds.has(d.id) ? (
                        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--color-status-green)]">
                          <Check className="size-3.5" /> Riesgo vinculado
                        </span>
                      ) : canDeriveRisk ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => openRiskModal(d)}
                          disabled={riskBusy}
                          className="text-[var(--ds-primary)] hover:bg-[var(--ds-primary)]/10"
                          aria-label={`Generar riesgo a partir de la deficiencia ${h}`}
                        >
                          <ShieldPlus className="mr-1.5 size-3.5" /> Generar riesgo
                        </Button>
                      ) : (
                        <span />
                      )}

                      {canWrite && (
                        <Button
                          size="sm"
                          onClick={() => handleSave(d)}
                          disabled={!dirty[d.id] || saving === d.id}
                          aria-label={`Guardar deficiencia ${h}`}
                          style={{
                            background: dirty[d.id] ? 'var(--ds-primary)' : 'var(--ds-bg-sunken)',
                            color: dirty[d.id] ? 'white' : 'var(--ds-fg-muted)',
                          }}
                        >
                          {saving === d.id ? (
                            <Loader2 className="mr-2 size-3.5 animate-spin" />
                          ) : (
                            <Save className="mr-2 size-3.5" />
                          )}
                          Guardar
                        </Button>
                      )}
                    </footer>
                  </article>
                );
              })}
            </section>
          );
        },
      )}

      <ConfirmDialog
        open={!!toDelete}
        title="Eliminar deficiencia"
        message={`¿Eliminar la deficiencia ${toDelete?.numero != null ? `H${toDelete.numero}` : ''} "${toDelete?.titulo ?? ''}"? Su número no se reutiliza y la eliminación queda registrada en la trazabilidad.`}
        confirmLabel="Eliminar"
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />

      {/* Modal: generar riesgo desde deficiencia (P×I editable) */}
      {riskModal && (
        // biome-ignore lint/a11y/noStaticElementInteractions: Backdrop de modal: el clic fuera es atajo de mouse; el cierre por teclado está en los botones Cancelar/Cerrar del diálogo
        // biome-ignore lint/a11y/useKeyWithClickEvents: Backdrop de modal: el clic fuera es atajo de mouse; el cierre por teclado está en los botones Cancelar/Cerrar del diálogo
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => !riskBusy && setRiskModal(null)}
        >
          {/* biome-ignore lint/a11y/noStaticElementInteractions: Contenedor del diálogo: stopPropagation solo evita que el clic interno cierre el backdrop; no es una acción de usuario */}
          {/* biome-ignore lint/a11y/useKeyWithClickEvents: Contenedor del diálogo: stopPropagation solo evita que el clic interno cierre el backdrop; no es una acción de usuario */}
          <div
            className="w-full max-w-md rounded-[14px] border bg-card p-6"
            style={{ borderColor: 'var(--ds-border)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center gap-2">
              <ShieldPlus className="size-5 text-[var(--ds-primary)]" />
              <h3 className="text-[16px] font-semibold text-[var(--ds-fg)]">Generar riesgo</h3>
            </div>
            <p className="mb-4 text-[12.5px] text-[var(--ds-fg-muted)]">
              Componente: <strong>{riskModal.componentName}</strong> · Naturaleza: Control. Ajusta
              P×I antes de confirmar.
            </p>

            <label
              htmlFor={`${fieldId}-risk-description`}
              className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--ds-fg-muted)]"
            >
              Descripción
            </label>
            <textarea
              id={`${fieldId}-risk-description`}
              value={riskModal.description}
              rows={3}
              onChange={(e) => setRiskModal({ ...riskModal, description: e.target.value })}
              className="mb-4 w-full resize-y rounded-lg border bg-card px-3 py-2 text-[13px] outline-none focus:ring-2 focus:ring-[var(--ds-primary)]"
              style={{ borderColor: 'var(--ds-border)' }}
            />

            <div className="mb-4 grid grid-cols-2 gap-4">
              {(['probability', 'impact'] as const).map((field) => (
                <div key={field}>
                  <label
                    htmlFor={`${fieldId}-risk-${field}`}
                    className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--ds-fg-muted)]"
                  >
                    {field === 'probability' ? 'Probabilidad' : 'Impacto'} (1-5)
                  </label>
                  <select
                    id={`${fieldId}-risk-${field}`}
                    value={riskModal[field]}
                    onChange={(e) =>
                      setRiskModal({ ...riskModal, [field]: Number(e.target.value) })
                    }
                    className="w-full rounded-lg border bg-card px-3 py-2 text-[13px] outline-none focus:ring-2 focus:ring-[var(--ds-primary)]"
                    style={{ borderColor: 'var(--ds-border)' }}
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>

            {(() => {
              const lvl = computeRiskLevel(riskModal.probability, riskModal.impact);
              const m = RISK_LEVEL_META[lvl];
              return (
                <div
                  className="mb-5 flex items-center justify-between rounded-lg px-3 py-2"
                  style={{ background: 'var(--ds-bg-sunken)' }}
                >
                  <span className="text-[12px] text-[var(--ds-fg-muted)]">
                    Nivel resultante (P×I = {riskModal.probability * riskModal.impact})
                  </span>
                  <span
                    className="rounded-full px-2.5 py-0.5 text-[11px] font-bold text-white"
                    style={{ background: m.color }}
                  >
                    {m.label}
                  </span>
                </div>
              );
            })()}

            <div className="flex justify-end gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setRiskModal(null)}
                disabled={riskBusy}
              >
                Cancelar
              </Button>
              <Button
                size="sm"
                onClick={submitRisk}
                disabled={riskBusy}
                style={{ background: 'var(--ds-primary)', color: 'white' }}
              >
                {riskBusy ? (
                  <Loader2 className="mr-2 size-3.5 animate-spin" />
                ) : (
                  <ShieldPlus className="mr-2 size-3.5" />
                )}
                Crear riesgo
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

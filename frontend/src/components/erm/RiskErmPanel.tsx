import { Button } from '@components/ui/button';
import { ConfirmDialog } from '@components/ui/ConfirmDialog';
import { api } from '@lib/api';
import { toast, toastError } from '@lib/toast';
import { Loader2, RefreshCw, Save, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type {
  ApiResponse,
  Objective,
  PaginatedResult,
  RiskDetail,
  RiskEvent,
  RiskExposure,
  RiskResponseStrategy,
} from '../../types/index.js';

const STRATEGY_LABEL: Record<RiskResponseStrategy, string> = {
  EVITAR: 'Evitar',
  ACEPTAR: 'Aceptar',
  REDUCIR: 'Reducir',
  COMPARTIR: 'Compartir',
};
const STRATEGIES = Object.keys(STRATEGY_LABEL) as RiskResponseStrategy[];
const SCALE = [1, 2, 3, 4, 5];

export function RiskErmPanel({
  risk,
  canManage,
  onUpdated,
}: {
  risk: RiskDetail;
  canManage: boolean;
  onUpdated: () => void;
}) {
  const [objectives, setObjectives] = useState<Objective[]>([]);
  const [events, setEvents] = useState<RiskEvent[]>([]);
  const [exposure, setExposure] = useState<RiskExposure | null>(null);

  const [residualP, setResidualP] = useState<string>(
    risk.residualProbability != null ? String(risk.residualProbability) : '',
  );
  const [residualI, setResidualI] = useState<string>(
    risk.residualImpact != null ? String(risk.residualImpact) : '',
  );
  const [strategy, setStrategy] = useState<string>(risk.responseStrategy ?? '');
  const [objectiveId, setObjectiveId] = useState<string>(risk.objectiveId ?? '');
  const [riskEventId, setRiskEventId] = useState<string>(risk.riskEventId ?? '');
  const [saving, setSaving] = useState(false);
  const [confirmRebaseline, setConfirmRebaseline] = useState(false);

  const inherentP = risk.inherentProbability ?? risk.probability;
  const inherentI = risk.inherentImpact ?? risk.impact;

  const loadAux = useCallback(async () => {
    try {
      const [objRes, evRes, expRes] = await Promise.all([
        api.get<ApiResponse<PaginatedResult<Objective>>>(
          `/objectives?projectId=${risk.projectId}&limit=100`,
        ),
        api.get<ApiResponse<PaginatedResult<RiskEvent>>>(
          `/risk-events?projectId=${risk.projectId}&limit=100`,
        ),
        api.get<ApiResponse<RiskExposure>>(`/risks/${risk.id}/exposure`),
      ]);
      if (objRes.data.success && objRes.data.data) setObjectives(objRes.data.data.items);
      if (evRes.data.success && evRes.data.data) setEvents(evRes.data.data.items);
      if (expRes.data.success && expRes.data.data) setExposure(expRes.data.data);
    } catch {
      /* ignore */
    }
  }, [risk.projectId, risk.id]);

  useEffect(() => {
    void loadAux();
  }, [loadAux]);

  const save = async () => {
    const rp = residualP === '' ? null : Number(residualP);
    const ri = residualI === '' ? null : Number(residualI);
    setSaving(true);
    try {
      await api.put(`/risks/${risk.id}`, {
        residualProbability: rp,
        residualImpact: ri,
        responseStrategy: strategy || null,
        objectiveId: objectiveId || null,
        riskEventId: riskEventId || null,
        expectedVersion: risk.version,
      });
      toast.success('Riesgo (ERM) actualizado');
      onUpdated();
    } catch (err) {
      const status = (err as { response?: { status?: number } }).response?.status;
      if (status === 409) {
        toast.error('El riesgo fue modificado por otro usuario. Recargando…');
        onUpdated();
      } else toastError(err, 'Error al guardar la evaluación ERM');
    } finally {
      setSaving(false);
    }
  };

  const rebaseline = async () => {
    try {
      await api.post(`/risks/${risk.id}/rebaseline-inherent`, { expectedVersion: risk.version });
      toast.success('Línea base inherente actualizada');
      setConfirmRebaseline(false);
      onUpdated();
    } catch (err) {
      const status = (err as { response?: { status?: number } }).response?.status;
      if (status === 409) {
        toast.error('El riesgo fue modificado por otro usuario. Recargando…');
        setConfirmRebaseline(false);
        onUpdated();
      } else toastError(err, 'Error al actualizar la línea base');
    }
  };

  const residualScore = exposure?.residualScore ?? null;
  const within = exposure?.withinTolerance;

  return (
    <div
      className="rounded-xl border"
      style={{ background: 'var(--ds-bg-elev)', borderColor: 'var(--ds-border)' }}
    >
      <div
        className="flex items-center justify-between border-b px-5 py-3.5"
        style={{ borderColor: 'var(--ds-border)' }}
      >
        <h3 className="flex items-center gap-2 text-[14px] font-semibold text-[var(--ds-fg)]">
          <ShieldCheck className="size-4 text-[#1B3A5C] dark:text-[#E8A838]" />
          Evaluación ERM — Inherente vs Residual
        </h3>
        {exposure && (
          <div className="flex items-center gap-1.5">
            <TriBadge
              within={within}
              okLabel="Dentro de tolerancia"
              badLabel="Sobre tolerancia"
              nullLabel="Sin tolerancia"
            />
            <TriBadge
              within={exposure.withinAppetite}
              okLabel="Dentro de apetito"
              badLabel="Sobre apetito"
              nullLabel="Sin apetito"
            />
          </div>
        )}
      </div>

      <div className="space-y-4 p-5">
        {/* Scores */}
        <div className="grid grid-cols-3 gap-3">
          <ScoreTile
            label="Inherente (P×I)"
            value={`${inherentP}×${inherentI} = ${inherentP * inherentI}`}
            accent="#1B3A5C"
          />
          <ScoreTile
            label="Residual (P×I)"
            value={
              residualScore != null && risk.residualProbability != null
                ? `${risk.residualProbability}×${risk.residualImpact} = ${residualScore}`
                : '— (usa inherente)'
            }
            accent="#E8A838"
          />
          <ScoreTile
            label="Tolerancia objetivo"
            value={
              exposure?.toleranceThreshold != null ? `${exposure.toleranceThreshold} / 25` : '—'
            }
            accent="#64748b"
          />
        </div>

        {/* Inherente read-only */}
        <div
          className="rounded-lg border p-3"
          style={{ background: 'var(--ds-bg-sunken)', borderColor: 'var(--ds-border)' }}
        >
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11.5px] font-semibold uppercase tracking-wide text-[var(--ds-fg-subtle)]">
                Línea base inherente (solo lectura)
              </p>
              <p className="mt-0.5 font-mono text-[13px] text-[var(--ds-fg-muted)]">
                P {inherentP} · I {inherentI}
              </p>
            </div>
            {canManage && (
              <Button
                variant="outline"
                className="h-8 gap-1.5 text-[12px]"
                onClick={() => setConfirmRebaseline(true)}
              >
                <RefreshCw className="size-3.5" /> Actualizar línea base
              </Button>
            )}
          </div>
          <p className="mt-2 text-[11px] text-[var(--ds-fg-subtle)]">
            La línea base es inmutable: editar P×I no la re-sincroniza. Usa el botón para fijarla al
            P×I actual.
          </p>
        </div>

        {/* Residual + respuesta editable */}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Probabilidad residual">
            <select
              disabled={!canManage}
              value={residualP}
              onChange={(e) => setResidualP(e.target.value)}
              className="w-full rounded-lg border px-3 py-2 text-[13px]"
              style={inputStyle}
            >
              <option value="">—</option>
              {SCALE.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Impacto residual">
            <select
              disabled={!canManage}
              value={residualI}
              onChange={(e) => setResidualI(e.target.value)}
              className="w-full rounded-lg border px-3 py-2 text-[13px]"
              style={inputStyle}
            >
              <option value="">—</option>
              {SCALE.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Respuesta al riesgo">
            <select
              disabled={!canManage}
              value={strategy}
              onChange={(e) => setStrategy(e.target.value)}
              className="w-full rounded-lg border px-3 py-2 text-[13px]"
              style={inputStyle}
            >
              <option value="">— Sin definir —</option>
              {STRATEGIES.map((s) => (
                <option key={s} value={s}>
                  {STRATEGY_LABEL[s]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Objetivo afectado">
            <select
              disabled={!canManage}
              value={objectiveId}
              onChange={(e) => setObjectiveId(e.target.value)}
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
          <Field label="Evento origen">
            <select
              disabled={!canManage}
              value={riskEventId}
              onChange={(e) => setRiskEventId(e.target.value)}
              className="w-full rounded-lg border px-3 py-2 text-[13px] col-span-2"
              style={inputStyle}
            >
              <option value="">— Ninguno —</option>
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.title}
                </option>
              ))}
            </select>
          </Field>
        </div>

        {canManage && (
          <div className="flex justify-end">
            <Button
              onClick={save}
              disabled={saving}
              className="gap-2 bg-[#1B3A5C] text-white hover:bg-[#15304f]"
            >
              {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}{' '}
              Guardar evaluación ERM
            </Button>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmRebaseline}
        variant="default"
        title="Actualizar línea base inherente"
        message={`¿Fijar la línea base inherente al P×I actual (${inherentP}×${inherentI} → ${risk.probability}×${risk.impact})? Esta acción queda registrada en la trazabilidad.`}
        confirmLabel="Actualizar"
        onConfirm={rebaseline}
        onCancel={() => setConfirmRebaseline(false)}
      />
    </div>
  );
}

function TriBadge({
  within,
  okLabel,
  badLabel,
  nullLabel,
}: {
  within: boolean | null | undefined;
  okLabel: string;
  badLabel: string;
  nullLabel: string;
}) {
  if (within == null) {
    return (
      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11.5px] font-medium text-slate-600 dark:bg-slate-800/50 dark:text-slate-400">
        {nullLabel}
      </span>
    );
  }
  return within ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11.5px] font-medium text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
      <ShieldCheck className="size-3" /> {okLabel}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-[11.5px] font-medium text-red-700 dark:bg-red-900/30 dark:text-red-400">
      <ShieldAlert className="size-3" /> {badLabel}
    </span>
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

function ScoreTile({ label, value, accent }: { label: string; value: string; accent: string }) {
  return (
    <div
      className="rounded-lg border p-3"
      style={{ background: 'var(--ds-bg-sunken)', borderColor: 'var(--ds-border)' }}
    >
      <div className="flex items-center gap-1.5">
        <span className="size-2 rounded-full" style={{ background: accent }} />
        <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ds-fg-subtle)]">
          {label}
        </span>
      </div>
      <p className="mt-1 font-mono text-[14px] font-semibold text-[var(--ds-fg)]">{value}</p>
    </div>
  );
}

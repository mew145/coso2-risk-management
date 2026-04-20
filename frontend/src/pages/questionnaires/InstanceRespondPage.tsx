import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Loader2, Sparkles } from 'lucide-react';
import { api } from '@lib/api';
import { useAuthStore } from '@stores/authStore';
import { Button } from '@components/ui/button';
import { Input } from '@components/ui/input';
import { Card, CardContent } from '@components/ui/card';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import type {
  ApiResponse,
  ApprovalStatus,
  DesignAnswer,
  InstanceFactor,
  InstanceMainQuestion,
  QuestionnaireInstanceDetail,
  QuestionResponseData,
} from '../../types/index.js';
import { StatusBadge } from './InstancesPage';

const ALLOWED_TRANSITIONS: Record<ApprovalStatus, ApprovalStatus[]> = {
  EN_PROGRESO: ['PENDIENTE_REVISION'],
  PENDIENTE_REVISION: ['OBSERVADO', 'PENDIENTE_APROBACION'],
  OBSERVADO: ['EN_PROGRESO'],
  PENDIENTE_APROBACION: ['APROBADO', 'OBSERVADO'],
  APROBADO: [],
};

const STATUS_LABELS: Record<ApprovalStatus, string> = {
  EN_PROGRESO: 'En Progreso',
  PENDIENTE_REVISION: 'Pendiente Revisión',
  OBSERVADO: 'Observado',
  PENDIENTE_APROBACION: 'Pend. Aprobación',
  APROBADO: 'Aprobado',
};

interface LocalResponseState {
  designAnswer: DesignAnswer | null;
  complianceScore: number | null;
  workPaperRef: string;
  doneBy: string;
  subChecks: Record<string, boolean>;
  savedAt: number | null;
  saving: boolean;
  error: string | null;
}

function makeInitial(r: QuestionResponseData | null): LocalResponseState {
  return {
    designAnswer: r?.designAnswer ?? null,
    complianceScore: r?.complianceScore ?? null,
    workPaperRef: r?.workPaperRef ?? '',
    doneBy: r?.doneBy ?? '',
    subChecks: r?.subChecks ?? {},
    savedAt: null,
    saving: false,
    error: null,
  };
}

function FactorBlock({
  factor, depth, readOnly, state, setState, onSave,
}: {
  factor: InstanceFactor;
  depth: number;
  readOnly: boolean;
  state: Record<string, LocalResponseState>;
  setState: React.Dispatch<React.SetStateAction<Record<string, LocalResponseState>>>;
  onSave: (questionId: string) => void;
}) {
  return (
    <details open={depth < 1} className="group">
      <summary className="flex cursor-pointer items-center justify-between gap-3 rounded-md border bg-muted/30 px-3 py-2 hover:bg-muted/60" style={{ marginLeft: `${depth * 16}px` }}>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground transition-transform group-open:rotate-90">&#9654;</span>
          {factor.code && <span className="rounded bg-[#1B3A5C]/10 px-1.5 py-0.5 text-xs font-mono text-[#1B3A5C] dark:bg-[#E8A838]/10 dark:text-[#E8A838]">{factor.code}</span>}
          <span className="text-sm font-medium">{factor.name}</span>
        </div>
        <span className="text-xs text-muted-foreground">Optimo: {factor.optimalScore}</span>
      </summary>
      <div className="mt-2 space-y-3" style={{ marginLeft: `${depth * 16 + 16}px` }}>
        {factor.questions.length > 0 && (
          <ol className="space-y-3">
            {factor.questions.map((q, i) => (
              <QuestionRow
                key={q.id} question={q} index={i} readOnly={readOnly}
                local={state[q.id] ?? makeInitial(q.response)}
                update={(patch) => setState((prev) => ({ ...prev, [q.id]: { ...(prev[q.id] ?? makeInitial(q.response)), ...patch } }))}
                onSave={() => onSave(q.id)}
              />
            ))}
          </ol>
        )}
        {factor.children.map((c) => (
          <FactorBlock key={c.id} factor={c} depth={depth + 1} readOnly={readOnly} state={state} setState={setState} onSave={onSave} />
        ))}
      </div>
    </details>
  );
}

function QuestionRow({
  question, index, readOnly, local, update, onSave,
}: {
  question: InstanceMainQuestion;
  index: number;
  readOnly: boolean;
  local: LocalResponseState;
  update: (patch: Partial<LocalResponseState>) => void;
  onSave: () => void;
}) {
  const scoreDisabled = readOnly || local.designAnswer === 'NA';
  const justSaved = local.savedAt && Date.now() - local.savedAt < 4000;

  return (
    <li className="rounded-md border bg-card p-3 space-y-3">
      <div className="text-sm">
        <span className="font-semibold text-[#1B3A5C] dark:text-[#E8A838]">{index + 1}.</span> {question.text}
      </div>
      <div className="flex flex-wrap items-center gap-4">
        {(['SI', 'NO', 'NA'] as DesignAnswer[]).map((opt) => (
          <label key={opt} className="flex items-center gap-1.5 text-sm cursor-pointer">
            <input
              type="radio"
              name={`da-${question.id}`}
              value={opt}
              checked={local.designAnswer === opt}
              disabled={readOnly}
              onChange={() => update({ designAnswer: opt, complianceScore: opt === 'NA' ? null : local.complianceScore })}
              className="size-4"
            />
            {opt === 'NA' ? 'N/A' : opt}
          </label>
        ))}
        <div className="flex items-center gap-1.5 text-sm">
          <span className="text-muted-foreground">Cumplimiento (0-5):</span>
          <Input
            type="number" min={0} max={5}
            value={local.complianceScore ?? ''}
            disabled={scoreDisabled}
            onChange={(e) => {
              const v = e.target.value;
              update({ complianceScore: v === '' ? null : Math.max(0, Math.min(5, Number(v))) });
            }}
            className="h-8 w-20"
          />
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <label className="text-xs text-muted-foreground">Ref PT</label>
          <Input value={local.workPaperRef} disabled={readOnly} onChange={(e) => update({ workPaperRef: e.target.value })} className="h-8" />
        </div>
        <div>
          <label className="text-xs text-muted-foreground">Hecho por</label>
          <Input value={local.doneBy} disabled={readOnly} onChange={(e) => update({ doneBy: e.target.value })} className="h-8" />
        </div>
      </div>
      {question.subQuestions.length > 0 && (
        <ul className="ml-2 space-y-1 border-l-2 border-muted pl-3">
          {question.subQuestions.map((sq) => (
            <li key={sq.id} className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                disabled={readOnly}
                checked={!!local.subChecks[sq.id]}
                onChange={(e) => update({ subChecks: { ...local.subChecks, [sq.id]: e.target.checked } })}
                className="mt-0.5 size-4 rounded border-muted-foreground/40"
              />
              <span className="text-muted-foreground">{sq.text}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center justify-end gap-2">
        {local.error && <span className="text-xs text-red-600">{local.error}</span>}
        {justSaved && !local.saving && (
          <span className="flex items-center gap-1 text-xs text-emerald-600">
            <Check className="size-3.5" /> Guardado
          </span>
        )}
        <Button type="button" size="sm" disabled={readOnly || local.saving} onClick={onSave} className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90">
          {local.saving && <Loader2 className="size-3.5 animate-spin" />}
          Guardar
        </Button>
      </div>
    </li>
  );
}

export default function InstanceRespondPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const canManage = user?.role === 'ADMIN' || user?.role === 'GERENTE' || user?.role === 'SUPERVISOR';

  const [instance, setInstance] = useState<QuestionnaireInstanceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [localState, setLocalState] = useState<Record<string, LocalResponseState>>({});
  const [showStatusMenu, setShowStatusMenu] = useState(false);
  const [changingStatus, setChangingStatus] = useState(false);

  const fetchInstance = useCallback(async () => {
    if (!id) return;
    setLoading(true); setError(null);
    try {
      const { data } = await api.get<ApiResponse<QuestionnaireInstanceDetail>>(`/questionnaires/instances/${id}`);
      if (data.success && data.data) {
        setInstance(data.data);
        const init: Record<string, LocalResponseState> = {};
        for (const c of data.data.components) {
          const walk = (f: InstanceFactor) => {
            for (const q of f.questions) init[q.id] = makeInitial(q.response);
            for (const ch of f.children) walk(ch);
          };
          for (const f of c.factors) walk(f);
        }
        setLocalState(init);
      }
    } catch { setError('Error al cargar la instancia'); }
    finally { setLoading(false); }
  }, [id]);

  useEffect(() => { fetchInstance(); }, [fetchInstance]);

  const readOnly = useMemo(() => instance?.status === 'APROBADO', [instance]);

  const handleSave = useCallback(async (questionId: string) => {
    if (!instance) return;
    const current = localState[questionId];
    if (!current) return;
    setLocalState((p) => ({ ...p, [questionId]: { ...current, saving: true, error: null } }));
    try {
      const payload = {
        designAnswer: current.designAnswer,
        complianceScore: current.complianceScore,
        workPaperRef: current.workPaperRef || undefined,
        doneBy: current.doneBy || undefined,
        subChecks: Object.entries(current.subChecks).map(([subQuestionId, isChecked]) => ({ subQuestionId, isChecked })),
      };
      await api.put(`/questionnaires/instances/${instance.id}/responses/${questionId}`, payload);
      setLocalState((p) => ({ ...p, [questionId]: { ...(p[questionId] ?? current), saving: false, savedAt: Date.now(), error: null } }));
    } catch (err: unknown) {
      const resp = (err as { response?: { data?: { message?: string } } })?.response?.data;
      setLocalState((p) => ({ ...p, [questionId]: { ...(p[questionId] ?? current), saving: false, error: resp?.message ?? 'Error al guardar' } }));
    }
  }, [instance, localState]);

  const handleChangeStatus = async (newStatus: ApprovalStatus) => {
    if (!instance) return;
    setChangingStatus(true); setShowStatusMenu(false);
    try {
      await api.patch(`/questionnaires/instances/${instance.id}/status`, { status: newStatus });
      await fetchInstance();
    } catch (err: unknown) {
      const resp = (err as { response?: { data?: { message?: string } } })?.response?.data;
      setError(resp?.message ?? 'Error al cambiar estado');
    } finally { setChangingStatus(false); }
  };

  if (loading) return <div className="flex items-center justify-center py-12"><LoadingSpinner size="lg" /></div>;
  if (error) return <ErrorMessage message={error} />;
  if (!instance) return <ErrorMessage message="Instancia no encontrada" />;

  const allowedNext = ALLOWED_TRANSITIONS[instance.status] ?? [];
  const pct = instance.progress.total > 0 ? Math.round((instance.progress.answered / instance.progress.total) * 100) : 0;

  return (
    <div className="space-y-6">
      <div>
        <Button variant="ghost" size="sm" className="mb-2" onClick={() => navigate('/questionnaires/instances')}>
          <ArrowLeft className="size-4" />Volver
        </Button>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">
              <span className="text-[#1B3A5C] dark:text-[#E8A838]">{instance.template.formCode}</span> &mdash; {instance.template.name}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {instance.project?.name ?? '—'} {instance.project?.client?.businessName ? `· ${instance.project.client.businessName}` : ''}
            </p>
          </div>
          <div className="flex items-start gap-2">
            <Button size="sm" variant="outline" onClick={() => navigate(`/questionnaires/instances/${instance.id}/diagnosis`)}>
              <Sparkles className="size-3.5" />
              Ver Diagnóstico
            </Button>
            <StatusBadge status={instance.status} />
            {canManage && allowedNext.length > 0 && (
              <div className="relative">
                <Button size="sm" variant="outline" disabled={changingStatus} onClick={() => setShowStatusMenu((v) => !v)}>
                  {changingStatus && <Loader2 className="size-3.5 animate-spin" />}
                  Cambiar Estado
                </Button>
                {showStatusMenu && (
                  <div className="absolute right-0 z-10 mt-1 w-56 rounded-md border bg-card shadow-lg">
                    {allowedNext.map((s) => (
                      <button
                        key={s}
                        onClick={() => handleChangeStatus(s)}
                        className="block w-full px-3 py-2 text-left text-sm hover:bg-muted"
                      >
                        → {STATUS_LABELS[s]}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <Card>
        <CardContent className="p-4">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Progreso</span>
            <span className="font-medium">{instance.progress.answered}/{instance.progress.total} ({pct}%)</span>
          </div>
          <div className="mt-2 h-2 w-full rounded-full bg-muted">
            <div className="h-2 rounded-full bg-[#1B3A5C] dark:bg-[#E8A838]" style={{ width: `${pct}%` }} />
          </div>
        </CardContent>
      </Card>

      <div className="space-y-4">
        {instance.components.map((c) => (
          <Card key={c.id}>
            <CardContent className="p-5">
              <h2 className="mb-4 text-lg font-semibold text-[#1B3A5C] dark:text-[#E8A838]">{c.name}</h2>
              <div className="space-y-2">
                {c.factors.map((f) => (
                  <FactorBlock key={f.id} factor={f} depth={0} readOnly={readOnly} state={localState} setState={setLocalState} onSave={handleSave} />
                ))}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

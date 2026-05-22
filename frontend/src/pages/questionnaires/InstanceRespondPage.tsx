import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, Check, CheckCheck, Loader2, MessageCircle,
  RotateCcw, Send, Sparkles, ChevronDown, ChevronUp,
} from 'lucide-react';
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
  WorkflowTransitionItem,
} from '../../types/index.js';
import { StatusBadge } from './InstancesPage';
import { FileAttachmentsCard } from '@components/files/FileAttachments';

// ─── Workflow config ──────────────────────────────────────────────────────────

const ALLOWED_TRANSITIONS: Record<ApprovalStatus, ApprovalStatus[]> = {
  EN_PROGRESO: ['PENDIENTE_REVISION'],
  PENDIENTE_REVISION: ['OBSERVADO', 'PENDIENTE_APROBACION'],
  OBSERVADO: ['EN_PROGRESO'],
  PENDIENTE_APROBACION: ['APROBADO', 'OBSERVADO'],
  APROBADO: [],
};

interface ActionConfig {
  label: string;
  description: string;
  icon: React.ElementType;
  variant: 'navy' | 'gold' | 'outline' | 'amber' | 'emerald';
  requiresComment: boolean;
  confirmMessage?: string;
}

const ACTION_CONFIG: Record<ApprovalStatus, Partial<Record<ApprovalStatus, ActionConfig>>> = {
  EN_PROGRESO: {
    PENDIENTE_REVISION: {
      label: 'Enviar a Revisión',
      description: 'El cuestionario pasa a revisión por el supervisor.',
      icon: Send,
      variant: 'navy',
      requiresComment: false,
    },
  },
  PENDIENTE_REVISION: {
    PENDIENTE_APROBACION: {
      label: 'Elevar a Aprobación',
      description: 'El cuestionario está listo para aprobación final.',
      icon: CheckCheck,
      variant: 'navy',
      requiresComment: false,
    },
    OBSERVADO: {
      label: 'Marcar como Observado',
      description: 'El cuestionario requiere correcciones por el auditor.',
      icon: MessageCircle,
      variant: 'amber',
      requiresComment: true,
    },
  },
  OBSERVADO: {
    EN_PROGRESO: {
      label: 'Reabrir',
      description: 'El auditor puede continuar respondiendo el cuestionario.',
      icon: RotateCcw,
      variant: 'outline',
      requiresComment: false,
    },
  },
  PENDIENTE_APROBACION: {
    APROBADO: {
      label: 'Aprobar',
      description: 'El cuestionario queda aprobado y las respuestas se bloquean.',
      icon: Check,
      variant: 'emerald',
      requiresComment: false,
      confirmMessage: '¿Aprobar este cuestionario? Esta acción es irreversible — las respuestas quedarán bloqueadas.',
    },
    OBSERVADO: {
      label: 'Marcar como Observado',
      description: 'Devolver al auditor con observaciones antes de aprobar.',
      icon: MessageCircle,
      variant: 'amber',
      requiresComment: true,
    },
  },
  APROBADO: {},
};

const STATUS_LABELS: Record<ApprovalStatus, string> = {
  EN_PROGRESO: 'En Progreso',
  PENDIENTE_REVISION: 'Pendiente Revisión',
  OBSERVADO: 'Observado',
  PENDIENTE_APROBACION: 'Pend. Aprobación',
  APROBADO: 'Aprobado',
};

// ─── Workflow panel ───────────────────────────────────────────────────────────

function WorkflowPanel({
  instance,
  canManage,
  onStatusChanged,
}: {
  instance: QuestionnaireInstanceDetail;
  canManage: boolean;
  onStatusChanged: () => void;
}) {
  const [pending, setPending] = useState<ApprovalStatus | null>(null);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [transitions, setTransitions] = useState<WorkflowTransitionItem[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);

  const allowedNext = ALLOWED_TRANSITIONS[instance.status] ?? [];
  const actions = ACTION_CONFIG[instance.status] ?? {};

  useEffect(() => {
    api
      .get<ApiResponse<WorkflowTransitionItem[]>>(`/questionnaires/instances/${instance.id}/transitions`)
      .then(({ data }) => { if (data.success && data.data) setTransitions(data.data); })
      .catch(() => {});
  }, [instance.id, instance.status]);

  const handleSelect = (target: ApprovalStatus) => {
    const cfg = actions[target];
    if (!cfg) return;
    if (cfg.confirmMessage) {
      if (!window.confirm(cfg.confirmMessage)) return;
    }
    setPending(target);
    setComment('');
    setError(null);
  };

  const handleSubmit = async () => {
    if (!pending) return;
    const cfg = actions[pending];
    if (cfg?.requiresComment && !comment.trim()) {
      setError('El comentario es obligatorio para esta transición.');
      return;
    }
    setSubmitting(true); setError(null);
    try {
      await api.patch(`/questionnaires/instances/${instance.id}/status`, {
        status: pending,
        comment: comment.trim() || undefined,
      });
      setPending(null);
      setComment('');
      onStatusChanged();
    } catch (err: unknown) {
      const resp = (err as { response?: { data?: { message?: string } } })?.response?.data;
      setError(resp?.message ?? 'Error al cambiar estado');
    } finally { setSubmitting(false); }
  };

  const btnClass = (variant: ActionConfig['variant']) => {
    if (variant === 'navy') return 'bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90';
    if (variant === 'gold') return 'bg-[#E8A838] text-white hover:bg-[#E8A838]/90';
    if (variant === 'amber') return 'bg-amber-500 text-white hover:bg-amber-600';
    if (variant === 'emerald') return 'bg-emerald-600 text-white hover:bg-emerald-700';
    return '';
  };

  return (
    <Card>
      <CardContent className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Flujo de Aprobación</h2>
          <StatusBadge status={instance.status} />
        </div>

        {/* State machine visualization */}
        <div className="flex items-center gap-1 overflow-x-auto pb-1">
          {(['EN_PROGRESO', 'PENDIENTE_REVISION', 'PENDIENTE_APROBACION', 'APROBADO'] as ApprovalStatus[]).map((s, i, arr) => {
            const states = ['EN_PROGRESO', 'PENDIENTE_REVISION', 'PENDIENTE_APROBACION', 'APROBADO'] as ApprovalStatus[];
            const currentIdx = states.indexOf(instance.status === 'OBSERVADO' ? 'EN_PROGRESO' : instance.status);
            const thisIdx = states.indexOf(s);
            const isDone = thisIdx < currentIdx || instance.status === 'APROBADO';
            const isCurrent = s === instance.status || (instance.status === 'OBSERVADO' && s === 'EN_PROGRESO');
            return (
              <div key={s} className="flex items-center gap-1 shrink-0">
                <div className={`flex flex-col items-center gap-0.5`}>
                  <div className={`size-6 rounded-full flex items-center justify-center text-xs font-bold border-2 ${
                    isDone ? 'bg-[#1B3A5C] border-[#1B3A5C] text-white'
                    : isCurrent ? 'border-[#1B3A5C] bg-white text-[#1B3A5C] dark:bg-gray-900'
                    : 'border-muted bg-muted text-muted-foreground'
                  }`}>
                    {isDone ? <Check className="size-3" /> : i + 1}
                  </div>
                  <span className="text-[10px] text-muted-foreground whitespace-nowrap">{STATUS_LABELS[s]}</span>
                </div>
                {i < arr.length - 1 && (
                  <div className={`h-0.5 w-8 mt-[-10px] ${isDone ? 'bg-[#1B3A5C]' : 'bg-muted'}`} />
                )}
              </div>
            );
          })}
          {instance.status === 'OBSERVADO' && (
            <span className="ml-2 text-xs text-amber-600 font-medium">(Observado — pendiente corrección)</span>
          )}
        </div>

        {/* Action buttons */}
        {canManage && allowedNext.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {allowedNext.map((target) => {
                const cfg = actions[target];
                if (!cfg) return null;
                const Ic = cfg.icon;
                return (
                  <button
                    key={target}
                    onClick={() => handleSelect(target)}
                    className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${btnClass(cfg.variant)} ${pending === target ? 'ring-2 ring-offset-1 ring-current' : ''}`}
                  >
                    <Ic className="size-3.5" />
                    {cfg.label}
                  </button>
                );
              })}
            </div>

            {pending && (
              <div className="rounded-md border bg-muted/30 p-3 space-y-3">
                {(() => {
                  const cfg = actions[pending];
                  if (!cfg) return null;
                  return (
                    <>
                      <p className="text-sm text-muted-foreground">{cfg.description}</p>
                      <div>
                        <label className="text-xs font-medium text-muted-foreground">
                          Comentario {cfg.requiresComment ? '*' : '(opcional)'}
                        </label>
                        <textarea
                          rows={2}
                          value={comment}
                          onChange={(e) => setComment(e.target.value)}
                          placeholder={cfg.requiresComment ? 'Ingresa las observaciones...' : 'Comentario opcional...'}
                          className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-ring"
                        />
                      </div>
                      {error && <p className="text-xs text-red-600">{error}</p>}
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="outline" onClick={() => { setPending(null); setComment(''); setError(null); }}>
                          Cancelar
                        </Button>
                        <Button size="sm" disabled={submitting} onClick={handleSubmit} className={btnClass(cfg.variant)}>
                          {submitting && <Loader2 className="size-3.5 animate-spin" />}
                          Confirmar: {cfg.label}
                        </Button>
                      </div>
                    </>
                  );
                })()}
              </div>
            )}
          </div>
        )}

        {instance.status === 'APROBADO' && (
          <p className="text-sm text-emerald-700 dark:text-emerald-400 font-medium">
            ✓ Cuestionario aprobado — respuestas bloqueadas.
          </p>
        )}

        {/* Transition history */}
        {transitions.length > 0 && (
          <div>
            <button
              onClick={() => setHistoryOpen((v) => !v)}
              className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              {historyOpen ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
              Historial de transiciones ({transitions.length})
            </button>
            {historyOpen && (
              <div className="mt-2 space-y-2">
                {transitions.map((t) => (
                  <div key={t.id} className="flex gap-3 text-xs">
                    <div className="flex flex-col items-center">
                      <div className="size-2 rounded-full bg-[#1B3A5C] mt-1 shrink-0" />
                      <div className="w-px flex-1 bg-border" />
                    </div>
                    <div className="pb-2">
                      <p className="text-foreground">
                        <span className="font-medium">{t.user.fullName}</span>
                        {' '}cambió de{' '}
                        <span className="font-mono">{STATUS_LABELS[t.fromStatus]}</span>
                        {' '}→{' '}
                        <span className="font-mono font-medium">{STATUS_LABELS[t.toStatus]}</span>
                      </p>
                      {t.comment && <p className="mt-0.5 text-muted-foreground italic">"{t.comment}"</p>}
                      <p className="mt-0.5 text-muted-foreground">{new Date(t.createdAt).toLocaleString()}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Question form ────────────────────────────────────────────────────────────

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

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function InstanceRespondPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const canManage = user?.role === 'ADMIN' || user?.role === 'GERENTE' || user?.role === 'SUPERVISOR';

  const [instance, setInstance] = useState<QuestionnaireInstanceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [localState, setLocalState] = useState<Record<string, LocalResponseState>>({});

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

  if (loading) return <div className="flex items-center justify-center py-12"><LoadingSpinner size="lg" /></div>;
  if (error) return <ErrorMessage message={error} />;
  if (!instance) return <ErrorMessage message="Instancia no encontrada" />;

  const pct = instance.progress.total > 0 ? Math.round((instance.progress.answered / instance.progress.total) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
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
          <Button size="sm" variant="outline" onClick={() => navigate(`/questionnaires/instances/${instance.id}/diagnosis`)}>
            <Sparkles className="size-3.5" />
            Ver Diagnóstico
          </Button>
        </div>
      </div>

      {/* Progress */}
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

      {/* Workflow panel */}
      <WorkflowPanel instance={instance} canManage={canManage} onStatusChanged={fetchInstance} />

      {/* Evidence files */}
      <FileAttachmentsCard
        entityType="QuestionnaireInstance"
        entityId={instance.id}
        readOnly={readOnly}
        title="Evidencias del Cuestionario"
      />

      {/* Questions */}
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

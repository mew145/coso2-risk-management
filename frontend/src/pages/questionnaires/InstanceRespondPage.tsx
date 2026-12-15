import { FileAttachmentsCard } from '@components/files/FileAttachments';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
import { Input } from '@components/ui/input';
import { api } from '@lib/api';
import { blobErrorMessage, downloadFile } from '@lib/download';
import { toast, toastError } from '@lib/toast';
import { useAuthStore } from '@stores/authStore';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCheck,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Layers3,
  Loader2,
  Lock,
  MessageCircle,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Square,
  Upload,
  UserCheck,
} from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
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
import { ReopenInstanceDialog, StatusBadge } from './InstancesPage';

// ─── Workflow config ──────────────────────────────────────────────────────────

const ALLOWED_TRANSITIONS: Record<ApprovalStatus, ApprovalStatus[]> = {
  EN_PROGRESO: ['PENDIENTE_REVISION'],
  PENDIENTE_REVISION: ['OBSERVADO', 'PENDIENTE_APROBACION'],
  OBSERVADO: ['PENDIENTE_REVISION', 'EN_PROGRESO'],
  PENDIENTE_APROBACION: ['APROBADO', 'OBSERVADO'],
  APROBADO: [],
};

/** Estados en los que las respuestas son editables (espejo del backend). */
const WRITABLE_STATUSES: ApprovalStatus[] = ['EN_PROGRESO', 'OBSERVADO'];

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
      label: 'Enviar a revisión',
      description:
        'El cuestionario pasa a revisión por el supervisor. Todos los controles deben estar calificados (los N/A con justificación).',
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
    PENDIENTE_REVISION: {
      label: 'Enviar a revisión',
      description:
        'Reenviar al supervisor tras subsanar las observaciones. Todos los controles deben estar calificados.',
      icon: Send,
      variant: 'navy',
      requiresComment: false,
    },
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
      confirmMessage:
        '¿Aprobar este cuestionario? Esta acción es irreversible — las respuestas quedarán bloqueadas.',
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
  canSubmit,
  canReopen,
  incompleteCount,
  onStatusChanged,
}: {
  instance: QuestionnaireInstanceDetail;
  canManage: boolean;
  /** Auditor asignado (o rol de gestión): puede enviar a revisión */
  canSubmit: boolean;
  /** ADMIN sobre instancia APROBADO con informe no final */
  canReopen: boolean;
  incompleteCount: number;
  onStatusChanged: () => void;
}) {
  const fieldId = useId();
  const [reopenOpen, setReopenOpen] = useState(false);
  const [pending, setPending] = useState<ApprovalStatus | null>(null);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [transitions, setTransitions] = useState<WorkflowTransitionItem[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);

  // AUDITOR: solo "Enviar a revisión" de su propia instancia; gestión: todas las transiciones válidas
  const allowedNext = (ALLOWED_TRANSITIONS[instance.status] ?? []).filter((t) =>
    t === 'PENDIENTE_REVISION' &&
    (instance.status === 'EN_PROGRESO' || instance.status === 'OBSERVADO')
      ? canSubmit
      : canManage,
  );
  const actions = ACTION_CONFIG[instance.status] ?? {};

  // biome-ignore lint/correctness/useExhaustiveDependencies: `instance.status` es disparador intencional: recargar el historial tras cada transición de estado
  useEffect(() => {
    api
      .get<ApiResponse<WorkflowTransitionItem[]>>(
        `/questionnaires/instances/${instance.id}/transitions`,
      )
      .then(({ data }) => {
        if (data.success && data.data) setTransitions(data.data);
      })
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
    // Motivo obligatorio en TODA transición (trazabilidad CGR).
    if (comment.trim().length < 3) {
      setError('El motivo es obligatorio (mínimo 3 caracteres) y queda en la trazabilidad.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await api.patch(`/questionnaires/instances/${instance.id}/status`, {
        status: pending,
        comment: comment.trim(),
      });
      setPending(null);
      setComment('');
      onStatusChanged();
    } catch (err: unknown) {
      const resp = (err as { response?: { data?: { message?: string } } })?.response?.data;
      setError(resp?.message ?? 'Error al cambiar estado');
    } finally {
      setSubmitting(false);
    }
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
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
            Flujo de Aprobación
          </h2>
          <StatusBadge status={instance.status} />
        </div>

        {/* State machine visualization */}
        <div className="flex items-center gap-1 overflow-x-auto pb-1">
          {(
            [
              'EN_PROGRESO',
              'PENDIENTE_REVISION',
              'PENDIENTE_APROBACION',
              'APROBADO',
            ] as ApprovalStatus[]
          ).map((s, i, arr) => {
            const states = [
              'EN_PROGRESO',
              'PENDIENTE_REVISION',
              'PENDIENTE_APROBACION',
              'APROBADO',
            ] as ApprovalStatus[];
            const currentIdx = states.indexOf(
              instance.status === 'OBSERVADO' ? 'EN_PROGRESO' : instance.status,
            );
            const thisIdx = states.indexOf(s);
            const isDone = thisIdx < currentIdx || instance.status === 'APROBADO';
            const isCurrent =
              s === instance.status || (instance.status === 'OBSERVADO' && s === 'EN_PROGRESO');
            return (
              <div key={s} className="flex items-center gap-1 shrink-0">
                <div className={`flex flex-col items-center gap-0.5`}>
                  <div
                    className={`size-6 rounded-full flex items-center justify-center text-xs font-bold border-2 ${
                      isDone
                        ? 'bg-[#1B3A5C] border-[#1B3A5C] text-white'
                        : isCurrent
                          ? 'border-[#1B3A5C] bg-white text-[#1B3A5C] dark:bg-gray-900'
                          : 'border-muted bg-muted text-muted-foreground'
                    }`}
                  >
                    {isDone ? <Check className="size-3" /> : i + 1}
                  </div>
                  <span className="text-[10px] text-muted-foreground whitespace-nowrap">
                    {STATUS_LABELS[s]}
                  </span>
                </div>
                {i < arr.length - 1 && (
                  <div className={`h-0.5 w-8 mt-[-10px] ${isDone ? 'bg-[#1B3A5C]' : 'bg-muted'}`} />
                )}
              </div>
            );
          })}
          {instance.status === 'OBSERVADO' && (
            <span className="ml-2 text-xs text-amber-600 font-medium">
              (Observado — pendiente corrección)
            </span>
          )}
        </div>

        {/* Supervisión / reapertura (Tabla Nº 3; ISA 230 ¶16) */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <UserCheck className="size-3.5" />
            Supervisado por:{' '}
            <span className="font-medium text-foreground">
              {instance.supervisor?.fullName ?? '—'}
            </span>
          </span>
          {instance.auditor && (
            <span>
              Auditor:{' '}
              <span className="font-medium text-foreground">{instance.auditor.fullName}</span>
            </span>
          )}
        </div>
        {instance.reopenedAt && (
          <div className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-800 dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-300">
            Reabierto el {new Date(instance.reopenedAt).toLocaleString('es-BO')}
            {instance.reopenedBy ? ` por ${instance.reopenedBy.fullName}` : ''}
            {instance.reopenReason ? ` — Motivo: "${instance.reopenReason}"` : ''}
          </div>
        )}

        {/* Aviso de completitud antes de enviar a revisión */}
        {allowedNext.includes('PENDIENTE_REVISION') && incompleteCount > 0 && (
          <p className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
            <AlertTriangle className="size-3.5" />
            {incompleteCount} control(es) sin calificar o N/A sin justificar: no se podrá enviar a
            revisión hasta completarlos.
          </p>
        )}

        {/* Action buttons */}
        {allowedNext.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {allowedNext.map((target) => {
                const cfg = actions[target];
                if (!cfg) return null;
                const Ic = cfg.icon;
                return (
                  <button
                    type="button"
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
                        <label
                          htmlFor={`${fieldId}-comment`}
                          className="text-xs font-medium text-muted-foreground"
                        >
                          Motivo / Justificación *
                        </label>
                        <textarea
                          id={`${fieldId}-comment`}
                          rows={2}
                          value={comment}
                          onChange={(e) => setComment(e.target.value)}
                          placeholder="Motivo obligatorio (queda en la trazabilidad)..."
                          className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-ring"
                        />
                      </div>
                      {error && <p className="text-xs text-red-600">{error}</p>}
                      <div className="flex justify-end gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setPending(null);
                            setComment('');
                            setError(null);
                          }}
                        >
                          Cancelar
                        </Button>
                        <Button
                          size="sm"
                          disabled={submitting}
                          onClick={handleSubmit}
                          className={btnClass(cfg.variant)}
                        >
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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-emerald-700 dark:text-emerald-400 font-medium">
              ✓ Cuestionario aprobado — respuestas bloqueadas.
            </p>
            {canReopen && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setReopenOpen(true)}
                className="border-amber-500 text-amber-700 hover:bg-amber-50 dark:text-amber-400"
              >
                <RotateCcw className="size-3.5" />
                Reabrir
              </Button>
            )}
          </div>
        )}
        <ReopenInstanceDialog
          open={reopenOpen}
          instanceLabel={`${instance.template.formCode} — ${instance.template.name}`}
          instanceId={instance.id}
          onClose={() => setReopenOpen(false)}
          onReopened={() => {
            setReopenOpen(false);
            onStatusChanged();
          }}
        />

        {/* Transition history */}
        {transitions.length > 0 && (
          <div>
            <button
              type="button"
              onClick={() => setHistoryOpen((v) => !v)}
              className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              {historyOpen ? (
                <ChevronUp className="size-3.5" />
              ) : (
                <ChevronDown className="size-3.5" />
              )}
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
                        <span className="font-medium">{t.user.fullName}</span> cambió de{' '}
                        <span className="font-mono">{STATUS_LABELS[t.fromStatus]}</span> →{' '}
                        <span className="font-mono font-medium">{STATUS_LABELS[t.toStatus]}</span>
                      </p>
                      {t.comment && (
                        <p className="mt-0.5 text-muted-foreground italic">"{t.comment}"</p>
                      )}
                      <p className="mt-0.5 text-muted-foreground">
                        {new Date(t.createdAt).toLocaleString()}
                      </p>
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
  /** Ref. PT de eficacia */
  workPaperRef: string;
  /** Ref. PT de diseño */
  workPaperRefDesign: string;
  /** Justificación obligatoria si designAnswer = NA */
  naJustification: string;
  doneBy: string;
  /** Último estado persistido (base del indicador de completitud) */
  persisted: {
    designAnswer: DesignAnswer | null;
    complianceScore: number | null;
    naJustification: string;
  };
  // CGR § 6.3 — 3 preguntas estructuradas de pruebas de cumplimiento
  ctAplicaron: string;
  ctComoSeLlevaron: string;
  ctQuienRealizo: string;
  subChecks: Record<string, boolean>;
  savedAt: number | null;
  saving: boolean;
  error: string | null;
}

function makeInitial(r: QuestionResponseData | null): LocalResponseState {
  const ct = r?.complianceTests ?? null;
  return {
    designAnswer: r?.designAnswer ?? null,
    complianceScore: r?.complianceScore ?? null,
    workPaperRef: r?.workPaperRef ?? '',
    workPaperRefDesign: r?.workPaperRefDesign ?? '',
    naJustification: r?.naJustification ?? '',
    doneBy: r?.doneBy ?? '',
    persisted: {
      designAnswer: r?.designAnswer ?? null,
      complianceScore: r?.complianceScore ?? null,
      naJustification: r?.naJustification ?? '',
    },
    ctAplicaron: ct?.aplicaron ?? '',
    ctComoSeLlevaron: ct?.comoSeLlevaron ?? '',
    ctQuienRealizo: ct?.quienRealizo ?? '',
    subChecks: r?.subChecks ?? {},
    savedAt: null,
    saving: false,
    error: null,
  };
}

function FactorBlock({
  factor,
  depth,
  readOnly,
  binaria,
  state,
  setState,
  onSave,
}: {
  factor: InstanceFactor;
  depth: number;
  readOnly: boolean;
  binaria: boolean;
  state: Record<string, LocalResponseState>;
  setState: React.Dispatch<React.SetStateAction<Record<string, LocalResponseState>>>;
  onSave: (questionId: string) => void;
}) {
  return (
    <details open={depth < 1} className="group">
      <summary
        className="flex cursor-pointer items-center justify-between gap-3 rounded-md border bg-muted/30 px-3 py-2 hover:bg-muted/60"
        style={{ marginLeft: `${depth * 16}px` }}
      >
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground transition-transform group-open:rotate-90">
            &#9654;
          </span>
          {factor.code && (
            <span className="rounded bg-[#1B3A5C]/10 px-1.5 py-0.5 text-xs font-mono text-[#1B3A5C] dark:bg-[#E8A838]/10 dark:text-[#E8A838]">
              {factor.code}
            </span>
          )}
          <span className="text-sm font-medium">{factor.name}</span>
        </div>
        <span className="text-xs text-muted-foreground">Optimo: {factor.optimalScore}</span>
      </summary>
      <div className="mt-2 space-y-3" style={{ marginLeft: `${depth * 16 + 16}px` }}>
        {factor.questions.length > 0 && (
          <ol className="space-y-3">
            {factor.questions.map((q, i) => (
              <QuestionRow
                key={q.id}
                question={q}
                index={i}
                readOnly={readOnly}
                binaria={binaria}
                seccionNueva={q.seccion != null && q.seccion !== factor.questions[i - 1]?.seccion}
                local={state[q.id] ?? makeInitial(q.response)}
                update={(patch) =>
                  setState((prev) => ({
                    ...prev,
                    [q.id]: { ...(prev[q.id] ?? makeInitial(q.response)), ...patch },
                  }))
                }
                onSave={() => onSave(q.id)}
              />
            ))}
          </ol>
        )}
        {factor.children.map((c) => (
          <FactorBlock
            key={c.id}
            factor={c}
            depth={depth + 1}
            readOnly={readOnly}
            binaria={binaria}
            state={state}
            setState={setState}
            onSave={onSave}
          />
        ))}
      </div>
    </details>
  );
}

// Badge legible de la respuesta de diseño en modo lectura (readOnly).
function DesignAnswerBadge({ value }: { value: DesignAnswer | null }) {
  if (value == null) return <span className="text-muted-foreground">—</span>;
  const map = {
    SI: {
      label: 'SI',
      cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300',
    },
    NO: { label: 'NO', cls: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300' },
    NA: {
      label: 'N/A',
      cls: 'bg-slate-200 text-slate-700 dark:bg-slate-700/60 dark:text-slate-200',
    },
  } as const;
  const m = map[value];
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${m.cls}`}
    >
      {m.label}
    </span>
  );
}

function QuestionRow({
  question,
  index,
  readOnly,
  binaria,
  seccionNueva,
  local,
  update,
  onSave,
}: {
  question: InstanceMainQuestion;
  index: number;
  readOnly: boolean;
  binaria: boolean;
  seccionNueva: boolean;
  local: LocalResponseState;
  update: (patch: Partial<LocalResponseState>) => void;
  onSave: () => void;
}) {
  const fieldId = useId();
  const scoreDisabled = readOnly || local.designAnswer === 'NA';
  const justSaved = local.savedAt && Date.now() - local.savedAt < 4000;

  return (
    <>
      {seccionNueva && (
        <li className="list-none pt-1 text-xs font-semibold uppercase tracking-wide text-[#1B3A5C] dark:text-[#E8A838]">
          {question.seccion}
        </li>
      )}
      <li className="rounded-md border bg-card p-3 space-y-3">
        <div className="text-sm">
          <span className="font-semibold text-[#1B3A5C] dark:text-[#E8A838]">
            {question.numero ?? `${index + 1}.`}
          </span>{' '}
          {question.text}
        </div>
        <div className="flex flex-wrap items-center gap-4">
          {readOnly ? (
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">Respuesta:</span>
              <DesignAnswerBadge value={local.designAnswer} />
            </div>
          ) : (
            (['SI', 'NO', 'NA'] as DesignAnswer[]).map((opt) => (
              <label key={opt} className="flex items-center gap-1.5 text-sm cursor-pointer">
                <input
                  type="radio"
                  name={`da-${question.id}`}
                  value={opt}
                  checked={local.designAnswer === opt}
                  onChange={() =>
                    update({
                      designAnswer: opt,
                      complianceScore: opt === 'NA' ? null : local.complianceScore,
                    })
                  }
                  className="size-4 accent-[#1B3A5C] dark:accent-[#E8A838]"
                />
                {opt === 'NA' ? 'N/A' : opt}
              </label>
            ))
          )}
          {binaria ? (
            // G/CE-018 v2 §5.16.2 f): la eficacia tiene exclusivamente dos posibilidades, 0 ó 1
            <fieldset className="flex items-center gap-3 text-sm" disabled={scoreDisabled}>
              <legend className="sr-only">Eficacia del control</legend>
              <span className="text-muted-foreground">Eficacia:</span>
              {([1, 0] as const).map((v) => (
                <label key={v} className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="radio"
                    name={`ef-${question.id}`}
                    checked={local.complianceScore === v}
                    onChange={() => update({ complianceScore: v })}
                    className="size-4 accent-[#1B3A5C] dark:accent-[#E8A838]"
                  />
                  {v === 1 ? '1 — funciona' : '0 — no funciona'}
                </label>
              ))}
            </fieldset>
          ) : (
            <div className="flex items-center gap-1.5 text-sm">
              <span className="text-muted-foreground">
                Cumplimiento (0-5, cuestionario anterior):
              </span>
              <Input
                type="number"
                min={0}
                max={5}
                value={local.complianceScore ?? ''}
                disabled={scoreDisabled}
                onChange={(e) => {
                  const v = e.target.value;
                  update({
                    complianceScore: v === '' ? null : Math.max(0, Math.min(5, Number(v))),
                  });
                }}
                className="h-8 w-20"
              />
            </div>
          )}
        </div>
        {local.designAnswer === 'NA' && (
          <div>
            <label
              htmlFor={`na-${question.id}`}
              className="text-xs font-medium text-[#1B3A5C] dark:text-[#E8A838]"
            >
              Justificación N/A *
            </label>
            <textarea
              id={`na-${question.id}`}
              rows={2}
              value={local.naJustification}
              disabled={readOnly}
              onChange={(e) => update({ naJustification: e.target.value })}
              placeholder="Explique por qué el control no es aplicable (queda en papeles de trabajo)"
              className={`w-full resize-y rounded border bg-background px-2 py-1 text-sm outline-none focus:ring-2 focus:ring-[#1B3A5C] ${
                !readOnly && !local.naJustification.trim() ? 'border-amber-500' : 'border-input'
              }`}
            />
          </div>
        )}
        <div className="grid gap-2 sm:grid-cols-3">
          <div>
            <label htmlFor={`ptd-${question.id}`} className="text-xs text-muted-foreground">
              Ref. PT diseño
            </label>
            <Input
              id={`ptd-${question.id}`}
              value={local.workPaperRefDesign}
              disabled={readOnly}
              onChange={(e) => update({ workPaperRefDesign: e.target.value })}
              className="h-8"
            />
          </div>
          <div>
            <label htmlFor={`pte-${question.id}`} className="text-xs text-muted-foreground">
              Ref. PT eficacia
            </label>
            <Input
              id={`pte-${question.id}`}
              value={local.workPaperRef}
              disabled={readOnly}
              onChange={(e) => update({ workPaperRef: e.target.value })}
              className="h-8"
            />
          </div>
          <div>
            <label htmlFor={`hb-${question.id}`} className="text-xs text-muted-foreground">
              Hecho por
            </label>
            <Input
              id={`hb-${question.id}`}
              value={local.doneBy}
              disabled={readOnly}
              onChange={(e) => update({ doneBy: e.target.value })}
              className="h-8"
            />
          </div>
        </div>

        {/* CGR § 6.3 — Pruebas de cumplimiento estructuradas (3 preguntas obligatorias) */}
        <details className="rounded-md border border-dashed border-[#1B3A5C]/30 bg-[#1B3A5C]/5 p-2 dark:border-[#E8A838]/30 dark:bg-[#E8A838]/5">
          <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wider text-[#1B3A5C] dark:text-[#E8A838]">
            Pruebas de cumplimiento (CGR § 6.3)
          </summary>
          <div className="mt-2 space-y-2">
            <div>
              <label htmlFor={`${fieldId}-ct-aplicaron`} className="text-xs text-muted-foreground">
                ¿Se aplicaron las actividades de control? (integridad)
              </label>
              <textarea
                id={`${fieldId}-ct-aplicaron`}
                rows={2}
                value={local.ctAplicaron}
                disabled={readOnly}
                onChange={(e) => update({ ctAplicaron: e.target.value })}
                className="w-full resize-y rounded border border-input bg-background px-2 py-1 text-sm outline-none focus:ring-2 focus:ring-[#1B3A5C]"
              />
            </div>
            <div>
              <label htmlFor={`${fieldId}-ct-como`} className="text-xs text-muted-foreground">
                ¿Cómo se llevaron a cabo? (exactitud / oportunidad)
              </label>
              <textarea
                id={`${fieldId}-ct-como`}
                rows={2}
                value={local.ctComoSeLlevaron}
                disabled={readOnly}
                onChange={(e) => update({ ctComoSeLlevaron: e.target.value })}
                className="w-full resize-y rounded border border-input bg-background px-2 py-1 text-sm outline-none focus:ring-2 focus:ring-[#1B3A5C]"
              />
            </div>
            <div>
              <label htmlFor={`${fieldId}-ct-quien`} className="text-xs text-muted-foreground">
                ¿Quién las realizó? (autorización / separación)
              </label>
              <textarea
                id={`${fieldId}-ct-quien`}
                rows={2}
                value={local.ctQuienRealizo}
                disabled={readOnly}
                onChange={(e) => update({ ctQuienRealizo: e.target.value })}
                className="w-full resize-y rounded border border-input bg-background px-2 py-1 text-sm outline-none focus:ring-2 focus:ring-[#1B3A5C]"
              />
            </div>
          </div>
        </details>
        {question.subQuestions.length > 0 && (
          <ul className="ml-2 space-y-1 border-l-2 border-muted pl-3">
            {question.subQuestions.map((sq) => {
              const checked = !!local.subChecks[sq.id];
              return (
                <li key={sq.id} className="flex items-start gap-2 text-sm">
                  {readOnly ? (
                    checked ? (
                      <CheckSquare className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Square className="mt-0.5 size-4 shrink-0 text-muted-foreground/50" />
                    )
                  ) : (
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        update({ subChecks: { ...local.subChecks, [sq.id]: e.target.checked } })
                      }
                      className="mt-0.5 size-4 rounded border-muted-foreground/40 accent-[#1B3A5C] dark:accent-[#E8A838]"
                    />
                  )}
                  <span
                    className={readOnly && checked ? 'text-foreground' : 'text-muted-foreground'}
                  >
                    {sq.text}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex items-center justify-end gap-2">
          {local.error && <span className="text-xs text-red-600">{local.error}</span>}
          {justSaved && !local.saving && (
            <span className="flex items-center gap-1 text-xs text-emerald-600">
              <Check className="size-3.5" /> Guardado
            </span>
          )}
          <Button
            type="button"
            size="sm"
            disabled={readOnly || local.saving}
            onClick={onSave}
            className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90"
          >
            {local.saving && <Loader2 className="size-3.5 animate-spin" />}
            Guardar
          </Button>
        </div>
      </li>
    </>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function InstanceRespondPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const canManage =
    user?.role === 'ADMIN' || user?.role === 'GERENTE' || user?.role === 'SUPERVISOR';

  const [instance, setInstance] = useState<QuestionnaireInstanceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [localState, setLocalState] = useState<Record<string, LocalResponseState>>({});

  const fetchInstance = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get<ApiResponse<QuestionnaireInstanceDetail>>(
        `/questionnaires/instances/${id}`,
      );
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
    } catch {
      setError('Error al cargar la instancia');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchInstance();
  }, [fetchInstance]);

  const isOwnerAuditor = !!instance && user?.role === 'AUDITOR' && instance.auditorId === user?.id;
  const projectLocked =
    instance?.project?.status === 'CERRADO' ||
    instance?.project?.reportStage === 'INFORME_FINAL' ||
    instance?.project?.reportStage === 'ENTREGADO';

  // Motivo de solo lectura (null = editable). Espejo de las reglas del backend.
  const readOnlyReason = useMemo<string | null>(() => {
    if (!instance) return null;
    if (instance.status === 'APROBADO') return null; // aviso propio en el panel de flujo
    if (!WRITABLE_STATUSES.includes(instance.status)) {
      return `La instancia está en "${STATUS_LABELS[instance.status]}": solo se responde en "En progreso" u "Observado".`;
    }
    if (projectLocked)
      return 'El proyecto está cerrado o el informe ya está en etapa final/entregado.';
    if (user?.role === 'CONSULTOR') return 'Acceso de solo lectura (Consultor).';
    if (user?.role === 'AUDITOR' && !isOwnerAuditor)
      return 'Solo el auditor asignado puede responder esta instancia.';
    return null;
  }, [instance, projectLocked, user?.role, isOwnerAuditor]);

  const readOnly = !instance || !WRITABLE_STATUSES.includes(instance.status) || !!readOnlyReason;

  // Controles incompletos según lo guardado (misma regla que el backend al enviar a revisión)
  const incompleteCount = useMemo(() => {
    if (!instance) return 0;
    const binaria = instance.template.escala === 'BINARIA';
    let n = 0;
    for (const s of Object.values(localState)) {
      const p = s.persisted;
      if (!p.designAnswer) n++;
      else if (p.designAnswer === 'NA') {
        if (!p.naJustification.trim()) n++;
      } else if (p.complianceScore == null) n++;
      else if (binaria && p.complianceScore !== 0 && p.complianceScore !== 1) n++;
    }
    return n;
  }, [instance, localState]);

  const canSubmit = canManage || isOwnerAuditor;
  const canReopen = user?.role === 'ADMIN' && !projectLocked;

  const handleSave = useCallback(
    async (questionId: string) => {
      if (!instance) return;
      const current = localState[questionId];
      if (!current) return;
      if (current.designAnswer === 'NA' && !current.naJustification.trim()) {
        setLocalState((p) => ({
          ...p,
          [questionId]: { ...current, error: 'La justificación N/A es obligatoria' },
        }));
        return;
      }
      setLocalState((p) => ({ ...p, [questionId]: { ...current, saving: true, error: null } }));
      try {
        const ctHasContent = !!(
          current.ctAplicaron ||
          current.ctComoSeLlevaron ||
          current.ctQuienRealizo
        );
        const payload = {
          designAnswer: current.designAnswer,
          complianceScore: current.complianceScore,
          workPaperRef: current.workPaperRef || undefined,
          workPaperRefDesign: current.workPaperRefDesign || undefined,
          naJustification: current.designAnswer === 'NA' ? current.naJustification.trim() : null,
          doneBy: current.doneBy || undefined,
          complianceTests: ctHasContent
            ? {
                aplicaron: current.ctAplicaron || undefined,
                comoSeLlevaron: current.ctComoSeLlevaron || undefined,
                quienRealizo: current.ctQuienRealizo || undefined,
              }
            : null,
          subChecks: Object.entries(current.subChecks).map(([subQuestionId, isChecked]) => ({
            subQuestionId,
            isChecked,
          })),
        };
        await api.put(`/questionnaires/instances/${instance.id}/responses/${questionId}`, payload);
        const persisted = {
          designAnswer: current.designAnswer,
          complianceScore: current.complianceScore,
          naJustification: current.designAnswer === 'NA' ? current.naJustification.trim() : '',
        };
        setLocalState((p) => ({
          ...p,
          [questionId]: {
            ...(p[questionId] ?? current),
            persisted,
            saving: false,
            savedAt: Date.now(),
            error: null,
          },
        }));
      } catch (err: unknown) {
        const resp = (err as { response?: { data?: { message?: string } } })?.response?.data;
        setLocalState((p) => ({
          ...p,
          [questionId]: {
            ...(p[questionId] ?? current),
            saving: false,
            error: resp?.message ?? 'Error al guardar',
          },
        }));
      }
    },
    [instance, localState],
  );

  if (loading)
    return (
      <div className="flex items-center justify-center py-12">
        <LoadingSpinner size="lg" />
      </div>
    );
  if (error) return <ErrorMessage message={error} />;
  if (!instance) return <ErrorMessage message="Instancia no encontrada" />;

  const pct =
    instance.progress.total > 0
      ? Math.round((instance.progress.answered / instance.progress.total) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <Button
          variant="ghost"
          size="sm"
          className="mb-2"
          onClick={() => navigate('/questionnaires/instances')}
        >
          <ArrowLeft className="size-4" />
          Volver
        </Button>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">
              <span className="text-[#1B3A5C] dark:text-[#E8A838]">
                {instance.template.formCode}
              </span>{' '}
              &mdash; {instance.template.name}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {instance.project?.name ?? '—'}{' '}
              {instance.project?.client?.businessName
                ? `· ${instance.project.client.businessName}`
                : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {user?.role !== 'CONSULTOR' && (
              <PlanillaExcelActions
                instanceId={instance.id}
                formCode={instance.template.formCode}
                canImport={!readOnly && canSubmit}
                onImported={fetchInstance}
              />
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate(`/questionnaires/instances/${instance.id}/sampling`)}
            >
              <Layers3 className="size-3.5" />
              Muestreo
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate(`/questionnaires/instances/${instance.id}/deficiencies`)}
            >
              <ShieldAlert className="size-3.5" />
              Deficiencias CGR
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate(`/questionnaires/instances/${instance.id}/diagnosis`)}
            >
              <Sparkles className="size-3.5" />
              Ver Diagnóstico
            </Button>
          </div>
        </div>
      </div>

      {/* Progress */}
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Progreso</span>
            <span className="font-medium">
              {instance.progress.answered}/{instance.progress.total} ({pct}%)
            </span>
          </div>
          <p
            className={`mt-1 text-xs ${incompleteCount > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}`}
          >
            {incompleteCount > 0
              ? `${incompleteCount} controles sin calificar (o N/A sin justificar)`
              : 'Todos los controles calificados'}
          </p>
          <div className="mt-2 h-2 w-full rounded-full bg-muted">
            <div
              className="h-2 rounded-full bg-[#1B3A5C] dark:bg-[#E8A838]"
              style={{ width: `${pct}%` }}
            />
          </div>
        </CardContent>
      </Card>

      {/* Workflow panel */}
      {readOnlyReason && (
        <div className="flex items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          <Lock className="size-4 shrink-0" />
          {readOnlyReason}
        </div>
      )}

      <WorkflowPanel
        instance={instance}
        canManage={canManage}
        canSubmit={canSubmit}
        canReopen={canReopen}
        incompleteCount={incompleteCount}
        onStatusChanged={fetchInstance}
      />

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
              <h2 className="mb-4 text-lg font-semibold text-[#1B3A5C] dark:text-[#E8A838]">
                {c.name}
              </h2>
              <div className="space-y-2">
                {c.factors.map((f) => (
                  <FactorBlock
                    key={f.id}
                    factor={f}
                    depth={0}
                    readOnly={readOnly}
                    binaria={instance.template.escala === 'BINARIA'}
                    state={localState}
                    setState={setLocalState}
                    onSave={handleSave}
                  />
                ))}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

// ─── Planilla Excel: hechos iniciales cargados fuera de línea ───────────────

interface ImportResult {
  filasLeidas: number;
  actualizadas: number;
  sinCambios: number;
  omitidas: number;
}

function PlanillaExcelActions({
  instanceId,
  formCode,
  canImport,
  onImported,
}: {
  instanceId: string;
  formCode: string;
  canImport: boolean;
  onImported: () => void | Promise<void>;
}) {
  const inputId = useId();
  const [busy, setBusy] = useState<'download' | 'import' | null>(null);
  const [errores, setErrores] = useState<string[]>([]);

  const descargar = async () => {
    setBusy('download');
    try {
      await downloadFile(
        `/questionnaires/instances/${instanceId}/planilla.xlsx`,
        `planilla-${formCode}.xlsx`,
      );
    } catch (e) {
      toast.error(await blobErrorMessage(e, 'No se pudo descargar la planilla.'));
    } finally {
      setBusy(null);
    }
  };

  const importar = async (file: File) => {
    setBusy('import');
    setErrores([]);
    try {
      const form = new FormData();
      form.append('file', file);
      const { data } = await api.post<ApiResponse<ImportResult>>(
        `/questionnaires/instances/${instanceId}/planilla`,
        form,
        { headers: { 'Content-Type': 'multipart/form-data' } },
      );
      const r = data.data;
      toast.success(
        r
          ? `Planilla importada: ${r.actualizadas} actualizadas, ${r.sinCambios} sin cambios, ${r.omitidas} vacías`
          : 'Planilla importada',
      );
      await onImported();
    } catch (e) {
      const detalle = (e as { response?: { data?: { errors?: { message: string }[] } } }).response
        ?.data?.errors;
      if (detalle && detalle.length > 1) setErrores(detalle.map((d) => d.message));
      toastError(e, 'No se pudo importar la planilla.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <Button size="sm" variant="outline" onClick={descargar} disabled={busy !== null}>
        {busy === 'download' ? (
          <Loader2 className="size-3.5 animate-spin" />
        ) : (
          <Download className="size-3.5" />
        )}
        Planilla Excel
      </Button>
      {canImport && (
        <>
          <input
            id={inputId}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="hidden"
            onChange={(ev) => {
              const f = ev.target.files?.[0];
              ev.target.value = '';
              if (f) void importar(f);
            }}
          />
          <Button
            size="sm"
            className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90"
            disabled={busy !== null}
            onClick={() => document.getElementById(inputId)?.click()}
          >
            {busy === 'import' ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Upload className="size-3.5" />
            )}
            Importar planilla
          </Button>
        </>
      )}
      {errores.length > 0 && (
        <div className="basis-full rounded-md border border-red-300 bg-red-50 p-3 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-semibold">
              <FileSpreadsheet className="size-3.5" /> No se importó nada. Corrija estas filas:
            </span>
            <button type="button" className="underline" onClick={() => setErrores([])}>
              Cerrar
            </button>
          </div>
          <ul className="max-h-40 list-disc overflow-auto pl-5">
            {errores.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft, Loader2, Plus, Pencil, Trash2, X, Calendar, User as UserIcon, ShieldAlert } from 'lucide-react';
import { api } from '@lib/api';
import { useAuthStore } from '@stores/authStore';
import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import { RiskLevelBadge } from './RisksPage';
import type {
  ApiResponse,
  RiskDetail,
  MitigationPlan,
  MitigationStatus,
} from '../../types/index.js';

const MITIGATION_STATUSES: MitigationStatus[] = ['PENDIENTE', 'EN_CURSO', 'COMPLETADO', 'VENCIDO'];
const MITIGATION_LABELS: Record<MitigationStatus, string> = {
  PENDIENTE: 'Pendiente',
  EN_CURSO: 'En curso',
  COMPLETADO: 'Completado',
  VENCIDO: 'Vencido',
};
const MITIGATION_COLORS: Record<MitigationStatus, string> = {
  PENDIENTE: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  EN_CURSO: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  COMPLETADO: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  VENCIDO: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
};

const planSchema = z.object({
  proposedActions: z.string().min(5, 'Mínimo 5 caracteres').max(2000),
  deadline: z.string().optional().or(z.literal('')),
  expectedResidualRisk: z.string().max(500).optional().or(z.literal('')),
  followUpStatus: z.enum(['PENDIENTE', 'EN_CURSO', 'COMPLETADO', 'VENCIDO']).optional(),
});
type PlanInput = z.infer<typeof planSchema>;

export default function RiskDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const canManage = user?.role === 'ADMIN' || user?.role === 'GERENTE';

  const [risk, setRisk] = useState<RiskDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreatePlan, setShowCreatePlan] = useState(false);
  const [editingPlan, setEditingPlan] = useState<MitigationPlan | null>(null);
  const [deletingPlan, setDeletingPlan] = useState<MitigationPlan | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const { data } = await api.get<ApiResponse<RiskDetail>>(`/risks/${id}`);
      if (data.success && data.data) setRisk(data.data);
    } catch {
      setError('Error al cargar el riesgo');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const handleDeletePlan = async () => {
    if (!deletingPlan) return;
    try {
      await api.delete(`/risks/mitigation-plans/${deletingPlan.id}`);
      setDeletingPlan(null);
      load();
    } catch {
      setError('Error al eliminar el plan');
      setDeletingPlan(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (error || !risk) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" onClick={() => navigate('/risks')} className="gap-2">
          <ArrowLeft className="size-4" /> Volver a Riesgos
        </Button>
        <ErrorMessage message={error ?? 'Riesgo no encontrado'} />
      </div>
    );
  }

  const formatDate = (d?: string | null) =>
    d ? new Date(d).toLocaleDateString('es-BO', { year: 'numeric', month: 'long', day: 'numeric' }) : '—';

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3">
        <Button variant="ghost" size="icon-sm" onClick={() => navigate('/risks')} title="Volver">
          <ArrowLeft className="size-4" />
        </Button>
        <div className="flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-foreground">Riesgo</h1>
            <RiskLevelBadge level={risk.riskLevel} />
          </div>
          <p className="text-sm text-muted-foreground">
            Proyecto: {risk.project.name} · Componente: {risk.component.name}
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardContent className="pt-6 space-y-4">
            <div>
              <h3 className="mb-2 flex items-center gap-2 font-semibold text-foreground">
                <ShieldAlert className="size-4 text-[#1B3A5C] dark:text-[#E8A838]" />
                Descripción
              </h3>
              <p className="whitespace-pre-wrap text-sm text-foreground">{risk.description}</p>
            </div>

            <div className="grid grid-cols-2 gap-4 border-t pt-4 sm:grid-cols-4">
              <Stat label="Probabilidad" value={String(risk.probability)} />
              <Stat label="Impacto" value={String(risk.impact)} />
              <Stat label="Score" value={String(risk.probability * risk.impact)} />
              <Stat label="Categoría" value={risk.category ?? '—'} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6 space-y-3">
            <h3 className="font-semibold text-foreground">Sistema</h3>
            <Stat label="Estado" value={risk.status} />
            <Stat label="Creado" value={formatDate(risk.createdAt)} />
            <Stat label="Actualizado" value={formatDate(risk.updatedAt)} />
          </CardContent>
        </Card>
      </div>

      {/* Planes de mitigación */}
      <Card>
        <CardContent className="pt-6">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-semibold text-foreground">
              Planes de Mitigación ({risk.mitigationPlans.length})
            </h3>
            {canManage && (
              <Button
                onClick={() => setShowCreatePlan(true)}
                size="sm"
                className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90"
              >
                <Plus className="size-4" /> Nuevo plan
              </Button>
            )}
          </div>

          {risk.mitigationPlans.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted-foreground">
              Sin planes de mitigación registrados
            </div>
          ) : (
            <div className="space-y-3">
              {risk.mitigationPlans.map((plan) => (
                <div key={plan.id} className="rounded-md border p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1">
                      <p className="whitespace-pre-wrap text-sm text-foreground">{plan.proposedActions}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                        <span className={`inline-flex items-center rounded-full px-2 py-0.5 font-medium ${MITIGATION_COLORS[plan.followUpStatus]}`}>
                          {MITIGATION_LABELS[plan.followUpStatus]}
                        </span>
                        {plan.deadline && (
                          <span className="flex items-center gap-1">
                            <Calendar className="size-3" />
                            {formatDate(plan.deadline)}
                          </span>
                        )}
                        {plan.expectedResidualRisk && (
                          <span className="flex items-center gap-1">
                            <UserIcon className="size-3" />
                            Residual: {plan.expectedResidualRisk}
                          </span>
                        )}
                      </div>
                    </div>
                    {canManage && (
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="icon-sm" title="Editar" onClick={() => setEditingPlan(plan)}>
                          <Pencil className="size-4" />
                        </Button>
                        <Button variant="ghost" size="icon-sm" title="Eliminar" onClick={() => setDeletingPlan(plan)}>
                          <Trash2 className="size-4 text-red-500" />
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {showCreatePlan && (
        <MitigationPlanFormModal
          riskId={risk.id}
          onClose={() => setShowCreatePlan(false)}
          onSuccess={() => { setShowCreatePlan(false); load(); }}
        />
      )}
      {editingPlan && (
        <MitigationPlanFormModal
          riskId={risk.id}
          plan={editingPlan}
          onClose={() => setEditingPlan(null)}
          onSuccess={() => { setEditingPlan(null); load(); }}
        />
      )}
      {deletingPlan && (
        <ConfirmModal
          title="Eliminar plan de mitigación"
          message="¿Está seguro de eliminar este plan? Esta acción no se puede deshacer."
          confirmLabel="Eliminar"
          onConfirm={handleDeletePlan}
          onCancel={() => setDeletingPlan(null)}
        />
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{label}</p>
      <p className="text-sm text-foreground">{value}</p>
    </div>
  );
}

function MitigationPlanFormModal({
  riskId,
  plan,
  onClose,
  onSuccess,
}: {
  riskId: string;
  plan?: MitigationPlan;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const isEdit = !!plan;
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<PlanInput>({
    resolver: zodResolver(planSchema),
    defaultValues: plan
      ? {
          proposedActions: plan.proposedActions,
          deadline: plan.deadline ? plan.deadline.split('T')[0] : '',
          expectedResidualRisk: plan.expectedResidualRisk ?? '',
          followUpStatus: plan.followUpStatus,
        }
      : { followUpStatus: 'PENDIENTE' },
  });

  const onSubmit = async (dto: PlanInput) => {
    setSubmitting(true);
    setApiError(null);
    try {
      const payload = {
        proposedActions: dto.proposedActions,
        deadline: dto.deadline && dto.deadline.length > 0 ? dto.deadline : undefined,
        expectedResidualRisk: dto.expectedResidualRisk?.trim() || undefined,
        followUpStatus: dto.followUpStatus,
      };
      if (isEdit) {
        await api.put(`/risks/mitigation-plans/${plan.id}`, payload);
      } else {
        await api.post(`/risks/${riskId}/mitigation-plans`, payload);
      }
      onSuccess();
    } catch (err: unknown) {
      const resp = (err as { response?: { data?: { message?: string } } })?.response?.data;
      setApiError(resp?.message ?? 'Error al guardar el plan');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalBackdrop onClose={onClose}>
      <div className="w-full max-w-xl rounded-xl border bg-card p-6 shadow-lg max-h-[90vh] overflow-y-auto">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-foreground">
            {isEdit ? 'Editar Plan de Mitigación' : 'Nuevo Plan de Mitigación'}
          </h2>
          <button onClick={onClose} aria-label="Cerrar" className="text-muted-foreground hover:text-foreground">
            <X className="size-5" />
          </button>
        </div>

        {apiError && <ErrorMessage message={apiError} className="mb-4" />}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <Label htmlFor="proposedActions">Acciones propuestas *</Label>
            <textarea
              id="proposedActions"
              {...register('proposedActions')}
              rows={4}
              className="mt-1 flex w-full rounded-md border border-input bg-white px-3 py-2 text-sm shadow-xs resize-none dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
            />
            {errors.proposedActions && <p className="mt-1 text-xs text-red-600">{errors.proposedActions.message}</p>}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="deadline">Fecha límite</Label>
              <Input id="deadline" type="date" {...register('deadline')} className="mt-1" />
            </div>
            <div>
              <Label htmlFor="followUpStatus">Estado de seguimiento</Label>
              <select
                id="followUpStatus"
                {...register('followUpStatus')}
                className="mt-1 flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm shadow-xs dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
              >
                {MITIGATION_STATUSES.map((s) => (
                  <option key={s} value={s}>{MITIGATION_LABELS[s]}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <Label htmlFor="expectedResidualRisk">Riesgo residual esperado</Label>
            <Input id="expectedResidualRisk" {...register('expectedResidualRisk')} className="mt-1" placeholder="BAJO, MEDIO..." />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={submitting} className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90">
              {submitting && <Loader2 className="size-4 animate-spin" />}
              {isEdit ? 'Guardar' : 'Crear'}
            </Button>
          </div>
        </form>
      </div>
    </ModalBackdrop>
  );
}

function ConfirmModal({
  title,
  message,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const handleConfirm = async () => {
    setLoading(true);
    await onConfirm();
    setLoading(false);
  };
  return (
    <ModalBackdrop onClose={onCancel}>
      <div className="w-full max-w-md rounded-xl border bg-card p-6 shadow-lg">
        <h2 className="text-lg font-semibold text-foreground">{title}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{message}</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="outline" onClick={onCancel}>Cancelar</Button>
          <Button variant="destructive" onClick={handleConfirm} disabled={loading}>
            {loading && <Loader2 className="size-4 animate-spin" />}
            {confirmLabel}
          </Button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

function ModalBackdrop({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      role="dialog"
      aria-modal="true"
    >
      {children}
    </div>
  );
}

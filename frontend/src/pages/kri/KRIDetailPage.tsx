import { ErrorMessage } from '@components/shared/ErrorMessage';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import { zodResolver } from '@hookform/resolvers/zod';
import { api } from '@lib/api';
import { useAuthStore } from '@stores/authStore';
import { Activity, ArrowLeft, Calendar, Loader2, Plus, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate, useParams } from 'react-router-dom';
import { z } from 'zod';
import type { ApiResponse, KRIDetail, KRIFrequency, KRIMeasurement } from '../../types/index.js';
import { KRIStatusBadge } from './KRIStatusBadge';
import { KRITimelineChart } from './KRITimelineChart';

const FREQ_LABELS: Record<KRIFrequency, string> = {
  DIARIA: 'Diaria',
  SEMANAL: 'Semanal',
  MENSUAL: 'Mensual',
  TRIMESTRAL: 'Trimestral',
  ANUAL: 'Anual',
};

const measurementSchema = z.object({
  value: z.string().regex(/^-?\d+(\.\d+)?$/, 'Ingrese un número válido'),
  calculatedAt: z.string().optional().or(z.literal('')),
});
type MeasurementInput = z.infer<typeof measurementSchema>;

interface KRIHistoryPage {
  items: KRIMeasurement[];
  totalCount: number;
  limit: number;
  truncated: boolean;
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('es-BO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function KRIDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const canRecord = user?.role === 'ADMIN' || user?.role === 'GERENTE' || user?.role === 'AUDITOR';

  const [kri, setKri] = useState<KRIDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showRecordModal, setShowRecordModal] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const { data } = await api.get<ApiResponse<KRIDetail>>(`/kri/${id}`);
      if (data.success && data.data) setKri(data.data);
    } catch {
      setError('Error al cargar el KRI');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  // Historial con filtro por rango de fechas (totales calculados en backend)
  const [histFrom, setHistFrom] = useState('');
  const [histTo, setHistTo] = useState('');
  const [hist, setHist] = useState<KRIHistoryPage | null>(null);
  const [histLoading, setHistLoading] = useState(false);
  const [histError, setHistError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    if (!id) return;
    if (histFrom && histTo && histFrom > histTo) {
      setHistError('La fecha "desde" debe ser anterior o igual a "hasta"');
      return;
    }
    setHistLoading(true);
    setHistError(null);
    try {
      const params = new URLSearchParams({ limit: '500' });
      if (histFrom) params.set('from', new Date(`${histFrom}T00:00:00`).toISOString());
      if (histTo) params.set('to', new Date(`${histTo}T23:59:59.999`).toISOString());
      const { data } = await api.get<ApiResponse<KRIHistoryPage>>(`/kri/${id}/history?${params}`);
      if (data.success && data.data) setHist(data.data);
    } catch {
      setHistError('Error al cargar el historial de mediciones');
    } finally {
      setHistLoading(false);
    }
  }, [id, histFrom, histTo]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (!kri) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" onClick={() => navigate('/kri')}>
          <ArrowLeft className="size-4" />
          Volver
        </Button>
        <ErrorMessage message={error ?? 'KRI no encontrado'} />
      </div>
    );
  }

  const latest = kri.history[0] ?? null;
  const histItems: KRIMeasurement[] = hist?.items ?? [];
  const histTotal = hist?.totalCount ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <Button variant="ghost" onClick={() => navigate('/kri')} className="mb-3 -ml-2">
          <ArrowLeft className="size-4" />
          Volver a KRIs
        </Button>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-foreground">{kri.name}</h1>
              {latest && <KRIStatusBadge status={latest.status} />}
              {!kri.isActive && (
                <span className="rounded bg-gray-200 px-2 py-0.5 text-xs text-gray-700 dark:bg-gray-700 dark:text-gray-200">
                  inactivo
                </span>
              )}
            </div>
            {kri.description && (
              <p className="mt-1 text-sm text-muted-foreground">{kri.description}</p>
            )}
          </div>
          {canRecord && kri.isActive && (
            <Button
              onClick={() => setShowRecordModal(true)}
              className="bg-[#E8A838] text-white hover:bg-[#E8A838]/90"
              size="lg"
            >
              <Plus className="size-4" />
              Registrar Medición
            </Button>
          )}
        </div>
      </div>

      {error && <ErrorMessage message={error} />}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardContent className="pt-6">
            <div className="space-y-3 text-sm">
              <Field label="Proyecto" value={kri.project.name} />
              <Field label="Componente" value={kri.component.name} />
              <Field label="Frecuencia" value={FREQ_LABELS[kri.frequency]} />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="space-y-3 text-sm">
              <Field label="Fórmula" value={kri.formula} mono />
              <Field label="Unidad" value={kri.unit ?? '—'} />
              <Field
                label="Umbrales"
                value={`Verde ≤ ${kri.greenMax} · Amarillo ≤ ${kri.yellowMax} · Rojo >`}
              />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex flex-col gap-2">
              <span className="text-xs uppercase tracking-wide text-muted-foreground">
                Último valor
              </span>
              {latest ? (
                <>
                  <span className="text-3xl font-bold text-foreground tabular-nums">
                    {latest.value}
                    {kri.unit && (
                      <span className="ml-1 text-base text-muted-foreground">{kri.unit}</span>
                    )}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {formatDateTime(latest.calculatedAt)}
                  </span>
                </>
              ) : (
                <span className="text-sm text-muted-foreground">Sin mediciones</span>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="pt-6">
          <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-foreground">
            <Activity className="size-4" />
            Tendencia
          </div>
          <KRITimelineChart
            history={histItems}
            greenMax={kri.greenMax}
            yellowMax={kri.yellowMax}
            unit={kri.unit}
          />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Calendar className="size-4" />
              Mediciones registradas ({histTotal})
              {hist?.truncated && (
                <span className="text-xs font-normal text-muted-foreground">
                  · mostrando las {histItems.length} más recientes
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-end gap-2 text-xs">
              <div>
                <Label htmlFor="hist-from" className="text-xs">
                  Desde
                </Label>
                <Input
                  id="hist-from"
                  type="date"
                  value={histFrom}
                  max={histTo || undefined}
                  onChange={(e) => setHistFrom(e.target.value)}
                  className="h-8 w-[150px]"
                />
              </div>
              <div>
                <Label htmlFor="hist-to" className="text-xs">
                  Hasta
                </Label>
                <Input
                  id="hist-to"
                  type="date"
                  value={histTo}
                  min={histFrom || undefined}
                  onChange={(e) => setHistTo(e.target.value)}
                  className="h-8 w-[150px]"
                />
              </div>
              {(histFrom || histTo) && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8"
                  onClick={() => {
                    setHistFrom('');
                    setHistTo('');
                  }}
                >
                  Limpiar
                </Button>
              )}
              {histLoading && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
            </div>
          </div>
          {histError && (
            <div className="px-4 pt-3">
              <ErrorMessage message={histError} />
            </div>
          )}
          {histItems.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted-foreground">
              {histFrom || histTo
                ? 'Sin mediciones en el rango seleccionado'
                : 'Aún no hay mediciones registradas'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/30">
                    <th className="px-4 py-2 text-left font-medium text-muted-foreground">Fecha</th>
                    <th className="px-4 py-2 text-right font-medium text-muted-foreground">
                      Valor
                    </th>
                    <th className="px-4 py-2 text-left font-medium text-muted-foreground">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {histItems.map((m: KRIMeasurement) => (
                    <tr key={m.id} className="border-b last:border-b-0">
                      <td className="px-4 py-2 text-foreground">
                        {formatDateTime(m.calculatedAt)}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums text-foreground">
                        {m.value}
                        {kri.unit && (
                          <span className="ml-1 text-xs text-muted-foreground">{kri.unit}</span>
                        )}
                      </td>
                      <td className="px-4 py-2">
                        <KRIStatusBadge status={m.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {showRecordModal && (
        <MeasurementFormModal
          kriId={kri.id}
          unit={kri.unit}
          onClose={() => setShowRecordModal(false)}
          onSuccess={() => {
            setShowRecordModal(false);
            load();
            void loadHistory();
          }}
        />
      )}
    </div>
  );
}

function Field({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={`mt-0.5 text-foreground ${mono ? 'font-mono text-xs' : ''}`}>{value}</div>
    </div>
  );
}

function MeasurementFormModal({
  kriId,
  unit,
  onClose,
  onSuccess,
}: {
  kriId: string;
  unit: string | null;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<MeasurementInput>({
    resolver: zodResolver(measurementSchema),
    defaultValues: { value: '', calculatedAt: '' },
  });

  const onSubmit = async (dto: MeasurementInput) => {
    setSubmitting(true);
    setApiError(null);
    try {
      const payload: { value: number; calculatedAt?: string } = {
        value: Number(dto.value),
      };
      if (dto.calculatedAt) {
        payload.calculatedAt = new Date(dto.calculatedAt).toISOString();
      }
      await api.post(`/kri/${kriId}/measurements`, payload);
      onSuccess();
    } catch (err: unknown) {
      const resp = (err as { response?: { data?: { message?: string } } })?.response?.data;
      setApiError(resp?.message ?? 'Error al registrar la medición');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalBackdrop onClose={onClose}>
      <div className="w-full max-w-md rounded-xl border bg-card p-6 shadow-lg">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-foreground">Registrar Medición</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground"
            aria-label="Cerrar"
          >
            <X className="size-5" />
          </button>
        </div>

        {apiError && <ErrorMessage message={apiError} className="mb-4" />}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <Label htmlFor="value">
              Valor {unit && <span className="text-muted-foreground">({unit})</span>} *
            </Label>
            <Input
              id="value"
              type="number"
              step="any"
              {...register('value')}
              className="mt-1"
              placeholder="Ej: 42.5"
              autoFocus
            />
            {errors.value && <p className="mt-1 text-xs text-red-600">{errors.value.message}</p>}
          </div>

          <div>
            <Label htmlFor="calculatedAt">
              Fecha de medición <span className="text-muted-foreground">(opcional)</span>
            </Label>
            <Input
              id="calculatedAt"
              type="datetime-local"
              {...register('calculatedAt')}
              className="mt-1"
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Si se deja vacío, se registra con la fecha actual.
            </p>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={submitting}
              className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90"
            >
              {submitting && <Loader2 className="size-4 animate-spin" />}
              Registrar
            </Button>
          </div>
        </form>
      </div>
    </ModalBackdrop>
  );
}

function ModalBackdrop({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Backdrop de modal: el clic fuera es atajo de mouse; el cierre por teclado está en los botones Cancelar/Cerrar del diálogo
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
    >
      {children}
    </div>
  );
}

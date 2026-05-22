import { useCallback, useEffect, useState } from 'react';
import { Check, KeyRound, Laptop2, Loader2, LogOut, Trash2, X } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { api } from '@lib/api';
import { changePasswordSchema, type ChangePasswordInput } from '@lib/validators';
import { toast, toastError } from '@lib/toast';
import { Button } from '@components/ui/button';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@components/ui/tabs';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import { PageHead } from '@components/ui/PageHead';
import { cn } from '@lib/utils';
import type { ApiResponse, Session } from '../../types/index.js';

const PASSWORD_RULES = [
  { label: 'Mínimo 8 caracteres', test: (v: string) => v.length >= 8 },
  { label: 'Al menos una mayúscula', test: (v: string) => /[A-Z]/.test(v) },
  { label: 'Al menos una minúscula', test: (v: string) => /[a-z]/.test(v) },
  { label: 'Al menos un número', test: (v: string) => /[0-9]/.test(v) },
  { label: 'Al menos un carácter especial', test: (v: string) => /[^A-Za-z0-9]/.test(v) },
];

export default function SettingsPage() {
  return (
    <div className="space-y-6">
      <PageHead title="Configuración" sub="Seguridad y sesiones de la cuenta" />

      <Tabs defaultValue="security">
        <TabsList>
          <TabsTrigger value="security">Seguridad</TabsTrigger>
          <TabsTrigger value="sessions">Sesiones activas</TabsTrigger>
        </TabsList>
        <TabsContent value="security" className="mt-4">
          <ChangePasswordCard />
        </TabsContent>
        <TabsContent value="sessions" className="mt-4">
          <SessionsCard />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function ChangePasswordCard() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors: fieldErrors },
  } = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  const newPwd = watch('newPassword') ?? '';

  const onSubmit = async (data: ChangePasswordInput) => {
    setError(null);
    setSuccess(false);
    setLoading(true);
    try {
      await api.put('/auth/change-password', {
        currentPassword: data.currentPassword,
        newPassword: data.newPassword,
      });
      setSuccess(true);
      toast.success('Contraseña actualizada');
      reset();
    } catch (err) {
      const resp = err as { response?: { data?: { message?: string } } };
      const msg = resp.response?.data?.message ?? 'Error al cambiar la contraseña.';
      setError(msg);
      toastError(err, msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="max-w-md rounded-xl border p-6"
      style={{ background: 'var(--ds-bg-elev)', borderColor: 'var(--ds-border)' }}
    >
      <div className="mb-5 flex items-center gap-2">
        <KeyRound className="size-4 text-[var(--ds-fg-muted)]" />
        <span className="text-[14px] font-semibold text-[var(--ds-fg)]">Cambiar contraseña</span>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="current" className="text-[12px] font-medium text-[var(--ds-fg-muted)]">
            Contraseña actual
          </Label>
          <Input
            id="current"
            type="password"
            autoComplete="current-password"
            aria-invalid={!!fieldErrors.currentPassword}
            aria-describedby={fieldErrors.currentPassword ? 'current-error' : undefined}
            className="h-[34px] text-[13px]"
            {...register('currentPassword')}
          />
          {fieldErrors.currentPassword && (
            <p id="current-error" className="text-[11.5px] text-red-600">
              {fieldErrors.currentPassword.message}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="next" className="text-[12px] font-medium text-[var(--ds-fg-muted)]">
            Nueva contraseña
          </Label>
          <Input
            id="next"
            type="password"
            autoComplete="new-password"
            aria-invalid={!!fieldErrors.newPassword}
            aria-describedby={fieldErrors.newPassword ? 'next-error' : undefined}
            className="h-[34px] text-[13px]"
            {...register('newPassword')}
          />
          {fieldErrors.newPassword && (
            <p id="next-error" className="text-[11.5px] text-red-600">
              {fieldErrors.newPassword.message}
            </p>
          )}
        </div>
        <ul className="space-y-1" aria-label="Reglas de contraseña">
          {PASSWORD_RULES.map((rule) => {
            const ok = rule.test(newPwd);
            return (
              <li
                key={rule.label}
                className={cn(
                  'flex items-center gap-2 text-[11.5px]',
                  ok ? 'text-[var(--color-status-green)]' : 'text-[var(--ds-fg-muted)]',
                )}
              >
                {ok ? <Check className="size-3" /> : <X className="size-3" />}
                {rule.label}
              </li>
            );
          })}
        </ul>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="confirm" className="text-[12px] font-medium text-[var(--ds-fg-muted)]">
            Confirmar nueva contraseña
          </Label>
          <Input
            id="confirm"
            type="password"
            autoComplete="new-password"
            aria-invalid={!!fieldErrors.confirmPassword}
            aria-describedby={fieldErrors.confirmPassword ? 'confirm-error' : undefined}
            className="h-[34px] text-[13px]"
            {...register('confirmPassword')}
          />
          {fieldErrors.confirmPassword && (
            <p id="confirm-error" className="text-[11.5px] text-red-600">
              {fieldErrors.confirmPassword.message}
            </p>
          )}
        </div>
        {error && <ErrorMessage message={error} />}
        {success && (
          <p className="text-[13px] font-medium text-emerald-600 dark:text-emerald-400" role="status">
            Contraseña actualizada exitosamente.
          </p>
        )}
        <Button
          type="submit"
          disabled={loading}
          className="h-9 gap-2 rounded-lg bg-[#1B3A5C] text-[13px] text-white hover:bg-[#15304f]"
        >
          {loading && <Loader2 className="size-4 animate-spin" />}
          Actualizar contraseña
        </Button>
      </form>
    </div>
  );
}

function SessionsCard() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [revokingAll, setRevokingAll] = useState(false);

  const fetchSessions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get<ApiResponse<Session[]>>('/auth/sessions');
      if (data.success && data.data) setSessions(data.data);
    } catch {
      setError('Error al cargar las sesiones activas.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSessions();
  }, [fetchSessions]);

  const revokeOne = async (id: string) => {
    setRevoking(id);
    try {
      await api.delete(`/auth/sessions/${id}`);
      setSessions((prev) => prev.filter((s) => s.id !== id));
    } catch {
      setError('Error al revocar la sesión.');
    } finally {
      setRevoking(null);
    }
  };

  const revokeAll = async () => {
    setRevokingAll(true);
    try {
      await api.delete('/auth/sessions');
      await fetchSessions();
    } catch {
      setError('Error al cerrar todas las sesiones.');
    } finally {
      setRevokingAll(false);
    }
  };

  return (
    <div
      className="rounded-xl border"
      style={{ background: 'var(--ds-bg-elev)', borderColor: 'var(--ds-border)' }}
    >
      <div
        className="flex items-center justify-between border-b px-5 py-4"
        style={{ borderColor: 'var(--ds-border)' }}
      >
        <div className="flex items-center gap-2">
          <Laptop2 className="size-4 text-[var(--ds-fg-muted)]" />
          <span className="text-[14px] font-semibold text-[var(--ds-fg)]">Sesiones activas</span>
        </div>
        {sessions.length > 1 && (
          <Button
            size="sm"
            variant="outline"
            disabled={revokingAll}
            onClick={revokeAll}
            className="h-7 gap-1.5 rounded-lg border-red-200 text-[12px] text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-900/20"
          >
            {revokingAll ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <LogOut className="size-3.5" />
            )}
            Cerrar otras sesiones
          </Button>
        )}
      </div>

      <div className="p-5">
        {loading ? (
          <div className="flex justify-center py-8">
            <LoadingSpinner size="sm" />
          </div>
        ) : error ? (
          <ErrorMessage message={error} />
        ) : sessions.length === 0 ? (
          <p className="py-4 text-center text-[13px] text-[var(--ds-fg-muted)]">
            No hay sesiones activas.
          </p>
        ) : (
          <ul className="divide-y" style={{ borderColor: 'var(--ds-border)' }}>
            {sessions.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[13px] font-medium text-[var(--ds-fg)]">
                      {s.device} · {s.browser}
                    </span>
                    {s.isCurrent && (
                      <span className="rounded-full px-2 py-0.5 text-[11px] font-medium bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
                        Esta sesión
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-[11.5px] text-[var(--ds-fg-muted)]">
                    IP: {s.ipAddress} · Última actividad:{' '}
                    {new Date(s.lastActivity).toLocaleString('es-BO')}
                  </div>
                </div>
                {!s.isCurrent && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={revoking === s.id}
                    onClick={() => revokeOne(s.id)}
                    className="shrink-0 text-red-500 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-900/20 dark:text-red-400"
                  >
                    {revoking === s.id ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Trash2 className="size-4" />
                    )}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

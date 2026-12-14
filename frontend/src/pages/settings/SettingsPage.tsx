import { ErrorMessage } from '@components/shared/ErrorMessage';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { Button } from '@components/ui/button';
import { ConfirmDialog } from '@components/ui/ConfirmDialog';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import { PageHead } from '@components/ui/PageHead';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@components/ui/tabs';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTheme } from '@hooks/useTheme';
import { api } from '@lib/api';
import { toast, toastError } from '@lib/toast';
import { cn } from '@lib/utils';
import {
  type ChangePasswordInput,
  changePasswordSchema,
  type SetPasswordInput,
  setPasswordSchema,
} from '@lib/validators';
import {
  Bell,
  Check,
  Copy,
  DatabaseBackup,
  KeyRound,
  Laptop2,
  Loader2,
  Lock,
  LogOut,
  Moon,
  Palette,
  ShieldCheck,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { useAuthStore } from '../../stores/authStore.js';
import type { ApiResponse, PaginatedResult, Session, User } from '../../types/index.js';

const PASSWORD_RULES = [
  { label: 'Mínimo 8 caracteres', test: (v: string) => v.length >= 8 },
  { label: 'Al menos una mayúscula', test: (v: string) => /[A-Z]/.test(v) },
  { label: 'Al menos una minúscula', test: (v: string) => /[a-z]/.test(v) },
  { label: 'Al menos un número', test: (v: string) => /[0-9]/.test(v) },
  { label: 'Al menos un carácter especial', test: (v: string) => /[^A-Za-z0-9]/.test(v) },
];

export default function SettingsPage() {
  const isAdmin = useAuthStore((s) => s.user?.role === 'ADMIN');

  return (
    <div className="space-y-6">
      <PageHead title="Configuración" sub="Cuenta, seguridad, notificaciones y sistema" />
      <p className="text-[12.5px] text-[var(--ds-fg-muted)]">
        Tu nombre, foto de perfil, verificación de correo y la exportación de tus datos están en{' '}
        <Link
          to="/profile"
          className="font-medium text-[#1B3A5C] hover:underline dark:text-[#E8A838]"
        >
          Mi Perfil
        </Link>
        .
      </p>

      <Tabs defaultValue="security">
        <TabsList>
          <TabsTrigger value="security">Seguridad</TabsTrigger>
          <TabsTrigger value="2fa">Autenticación (2FA)</TabsTrigger>
          <TabsTrigger value="notifications">Notificaciones</TabsTrigger>
          <TabsTrigger value="appearance">Apariencia</TabsTrigger>
          <TabsTrigger value="sessions">Sesiones activas</TabsTrigger>
          {isAdmin && <TabsTrigger value="backups">Respaldos</TabsTrigger>}
        </TabsList>
        <TabsContent value="security" className="mt-4">
          <SecurityTab />
        </TabsContent>
        <TabsContent value="2fa" className="mt-4">
          <TwoFactorCard />
        </TabsContent>
        <TabsContent value="notifications" className="mt-4">
          <NotificationPrefsCard />
        </TabsContent>
        <TabsContent value="appearance" className="mt-4">
          <AppearanceCard />
        </TabsContent>
        <TabsContent value="sessions" className="mt-4">
          <SessionsCard />
        </TabsContent>
        {isAdmin && (
          <TabsContent value="backups" className="mt-4">
            <BackupsCard />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

function SecurityTab() {
  const setUser = useAuthStore((s) => s.setUser);
  const [profile, setProfile] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchProfile = useCallback(async () => {
    setError(null);
    try {
      const { data } = await api.get<ApiResponse<User>>('/users/me');
      if (data.success && data.data) {
        setProfile(data.data);
        setUser(data.data);
      }
    } catch {
      setError('Error al cargar la información de la cuenta.');
    } finally {
      setLoading(false);
    }
  }, [setUser]);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  if (loading) {
    return (
      <div className="flex justify-center py-8">
        <LoadingSpinner size="sm" />
      </div>
    );
  }
  if (error) return <ErrorMessage message={error} />;

  // hasPassword === false → cuenta solo-OAuth: ofrecer Establecer contraseña
  if (profile && profile.hasPassword === false) {
    return <SetPasswordCard providers={profile.oauthProviders ?? []} onDone={fetchProfile} />;
  }
  return <ChangePasswordCard />;
}

function SetPasswordCard({ providers, onDone }: { providers: string[]; onDone: () => void }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors: fieldErrors },
  } = useForm<SetPasswordInput>({
    resolver: zodResolver(setPasswordSchema),
    defaultValues: { newPassword: '', confirmPassword: '' },
  });

  const newPwd = watch('newPassword') ?? '';
  const providerLabel = providers.length
    ? providers.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(', ')
    : 'un proveedor externo';

  const onSubmit = async (data: SetPasswordInput) => {
    setError(null);
    setLoading(true);
    try {
      await api.post('/auth/set-password', { newPassword: data.newPassword });
      toast.success('Contraseña establecida');
      reset();
      onDone();
    } catch (err) {
      const resp = err as { response?: { data?: { message?: string } } };
      const msg = resp.response?.data?.message ?? 'Error al establecer la contraseña.';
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
      <div className="mb-2 flex items-center gap-2">
        <KeyRound className="size-4 text-[var(--ds-fg-muted)]" />
        <span className="text-[14px] font-semibold text-[var(--ds-fg)]">Establecer contraseña</span>
      </div>
      <p className="mb-5 text-[12px] text-[var(--ds-fg-muted)]">
        Tu cuenta inició sesión con {providerLabel}. Establece una contraseña para poder ingresar
        también con tu correo electrónico.
      </p>

      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="set-next" className="text-[12px] font-medium text-[var(--ds-fg-muted)]">
            Nueva contraseña
          </Label>
          <Input
            id="set-next"
            type="password"
            autoComplete="new-password"
            aria-invalid={!!fieldErrors.newPassword}
            aria-describedby={fieldErrors.newPassword ? 'set-next-error' : undefined}
            className="h-[34px] text-[13px]"
            {...register('newPassword')}
          />
          {fieldErrors.newPassword && (
            <p id="set-next-error" className="text-[11.5px] text-red-600">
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
          <Label
            htmlFor="set-confirm"
            className="text-[12px] font-medium text-[var(--ds-fg-muted)]"
          >
            Confirmar contraseña
          </Label>
          <Input
            id="set-confirm"
            type="password"
            autoComplete="new-password"
            aria-invalid={!!fieldErrors.confirmPassword}
            aria-describedby={fieldErrors.confirmPassword ? 'set-confirm-error' : undefined}
            className="h-[34px] text-[13px]"
            {...register('confirmPassword')}
          />
          {fieldErrors.confirmPassword && (
            <p id="set-confirm-error" className="text-[11.5px] text-red-600">
              {fieldErrors.confirmPassword.message}
            </p>
          )}
        </div>
        {error && <ErrorMessage message={error} />}
        <Button
          type="submit"
          disabled={loading}
          className="h-9 gap-2 rounded-lg bg-[#1B3A5C] text-[13px] text-white hover:bg-[#15304f]"
        >
          {loading && <Loader2 className="size-4 animate-spin" />}
          Establecer contraseña
        </Button>
      </form>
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
          <p
            className="text-[13px] font-medium text-emerald-600 dark:text-emerald-400"
            role="status"
          >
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
                    aria-label="Cerrar esta sesión"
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

// ─── Shared UI helpers ─────────────────────────────────────────────────────────

function SectionCard({
  icon,
  title,
  desc,
  action,
  children,
}: {
  icon: ReactNode;
  title: string;
  desc?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      className="rounded-xl border"
      style={{ background: 'var(--ds-bg-elev)', borderColor: 'var(--ds-border)' }}
    >
      <div
        className="flex items-center justify-between gap-3 border-b px-5 py-4"
        style={{ borderColor: 'var(--ds-border)' }}
      >
        <div className="flex items-center gap-2">
          <span className="text-[var(--ds-fg-muted)]">{icon}</span>
          <div>
            <span className="text-[14px] font-semibold text-[var(--ds-fg)]">{title}</span>
            {desc && <p className="text-[11.5px] text-[var(--ds-fg-muted)]">{desc}</p>}
          </div>
        </div>
        {action}
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors disabled:opacity-50',
        checked ? 'bg-[#1B3A5C]' : 'bg-gray-300 dark:bg-gray-600',
      )}
    >
      <span
        className={cn(
          'inline-block size-4 transform rounded-full bg-white transition-transform',
          checked ? 'translate-x-4' : 'translate-x-0.5',
        )}
      />
    </button>
  );
}

async function copyToClipboard(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast.success('Copiado al portapapeles');
  } catch {
    toastError(new Error('clipboard'), 'No se pudo copiar');
  }
}

// ─── 2FA ─────────────────────────────────────────────────────────────────────

function BackupCodesPanel({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  return (
    <div className="rounded-lg border border-[#E8A838]/40 bg-[#E8A838]/10 p-4">
      <p className="text-[12.5px] font-medium text-[var(--ds-fg)]">
        Guarda estos códigos de recuperación en un lugar seguro. Se muestran una sola vez y permiten
        ingresar si pierdes tu dispositivo.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2 font-mono text-[12.5px] text-[var(--ds-fg)]">
        {codes.map((c) => (
          <span key={c} className="rounded bg-[var(--ds-bg)] px-2 py-1 text-center">
            {c}
          </span>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        <Button
          size="sm"
          variant="outline"
          className="h-8 gap-1.5 text-[12px]"
          onClick={() => copyToClipboard(codes.join('\n'))}
        >
          <Copy className="size-3.5" /> Copiar todos
        </Button>
        <Button
          size="sm"
          className="h-8 bg-[#1B3A5C] text-[12px] text-white hover:bg-[#15304f]"
          onClick={onDone}
        >
          Ya los guardé
        </Button>
      </div>
    </div>
  );
}

function TwoFactorCard() {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const [enabled, setEnabled] = useState<boolean>(!!user?.totpEnabled);
  const [setup, setSetup] = useState<{ qrDataUrl: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [status, setStatus] = useState<{ total: number; remaining: number } | null>(null);
  const [disableOpen, setDisableOpen] = useState(false);

  const refreshUser = useCallback(async () => {
    try {
      const { data } = await api.get<ApiResponse<User>>('/users/me');
      if (data.data) {
        setUser(data.data);
        setEnabled(!!data.data.totpEnabled);
      }
    } catch {
      /* noop */
    }
  }, [setUser]);

  const loadStatus = useCallback(async () => {
    if (!enabled) return;
    try {
      const { data } = await api.get<ApiResponse<{ total: number; remaining: number }>>(
        '/auth/totp/backup-codes/status',
      );
      if (data.data) setStatus(data.data);
    } catch {
      /* noop */
    }
  }, [enabled]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const errMsg = (err: unknown, fallback: string) =>
    (err as { response?: { data?: { message?: string } } }).response?.data?.message ?? fallback;

  const startSetup = async () => {
    setError(null);
    setBusy(true);
    try {
      const { data } =
        await api.get<ApiResponse<{ qrDataUrl: string; secret: string; otpauthUrl: string }>>(
          '/auth/totp/setup',
        );
      if (data.data) setSetup({ qrDataUrl: data.data.qrDataUrl, secret: data.data.secret });
    } catch (err) {
      setError(errMsg(err, 'No se pudo iniciar la configuración de 2FA.'));
    } finally {
      setBusy(false);
    }
  };

  const enable = async () => {
    setError(null);
    setBusy(true);
    try {
      const { data } = await api.post<ApiResponse<{ backupCodes: string[] }>>('/auth/totp/enable', {
        code,
      });
      setBackupCodes(data.data?.backupCodes ?? []);
      setSetup(null);
      setCode('');
      setEnabled(true);
      toast.success('Autenticación de dos factores habilitada');
      refreshUser();
    } catch (err) {
      const msg = errMsg(err, 'Código inválido. Intenta de nuevo.');
      setError(msg);
      toastError(err, msg);
    } finally {
      setBusy(false);
    }
  };

  const regenerate = async () => {
    setError(null);
    setBusy(true);
    try {
      const { data } = await api.post<ApiResponse<{ backupCodes: string[] }>>(
        '/auth/totp/regenerate-backup-codes',
        { code },
      );
      setBackupCodes(data.data?.backupCodes ?? []);
      setCode('');
      toast.success('Códigos de recuperación regenerados');
      loadStatus();
    } catch (err) {
      const msg = errMsg(err, 'Código inválido. Intenta de nuevo.');
      setError(msg);
      toastError(err, msg);
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    try {
      await api.delete('/auth/totp', { data: { code } });
      setEnabled(false);
      setStatus(null);
      setBackupCodes(null);
      setCode('');
      toast.success('Autenticación de dos factores desactivada');
      refreshUser();
    } catch (err) {
      toastError(err, errMsg(err, 'No se pudo desactivar 2FA. Verifica el código.'));
    } finally {
      setDisableOpen(false);
    }
  };

  return (
    <div className="max-w-md">
      <SectionCard
        icon={<ShieldCheck className="size-4" />}
        title="Autenticación de dos factores (2FA)"
        desc="Protege tu cuenta con un código temporal de tu app de autenticación."
        action={
          <span
            className={cn(
              'rounded-full px-2 py-0.5 text-[11px] font-medium',
              enabled
                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
                : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400',
            )}
          >
            {enabled ? 'Activo' : 'Inactivo'}
          </span>
        }
      >
        {backupCodes ? (
          <BackupCodesPanel codes={backupCodes} onDone={() => setBackupCodes(null)} />
        ) : !enabled ? (
          setup ? (
            <div className="flex flex-col gap-4">
              <p className="text-[12.5px] text-[var(--ds-fg-muted)]">
                Escanea el código QR con Google Authenticator, Authy o similar, luego ingresa el
                código de 6 dígitos para confirmar.
              </p>
              <img
                src={setup.qrDataUrl}
                alt="Código QR para 2FA"
                className="size-44 self-center rounded-lg border bg-white p-2"
                style={{ borderColor: 'var(--ds-border)' }}
              />
              <p className="break-all text-center text-[11px] text-[var(--ds-fg-muted)]">
                ¿No puedes escanear? Clave: <span className="font-mono">{setup.secret}</span>
              </p>
              <Input
                aria-label="Código de 6 dígitos de la app de autenticación"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="Código de 6 dígitos"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="h-9 text-center text-[14px] tracking-widest"
              />
              {error && <ErrorMessage message={error} />}
              <Button
                disabled={busy || code.length < 6}
                onClick={enable}
                className="h-9 gap-2 bg-[#1B3A5C] text-[13px] text-white hover:bg-[#15304f]"
              >
                {busy && <Loader2 className="size-4 animate-spin" />}
                Verificar y activar
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {error && <ErrorMessage message={error} />}
              <Button
                disabled={busy}
                onClick={startSetup}
                className="h-9 gap-2 self-start bg-[#1B3A5C] text-[13px] text-white hover:bg-[#15304f]"
              >
                {busy && <Loader2 className="size-4 animate-spin" />}
                <Lock className="size-4" /> Activar 2FA
              </Button>
            </div>
          )
        ) : (
          <div className="flex flex-col gap-4">
            {status && (
              <p className="text-[12.5px] text-[var(--ds-fg-muted)]">
                Códigos de recuperación: <strong>{status.remaining}</strong> de {status.total} sin
                usar.
                {status.remaining === 0 && (
                  <span className="text-[var(--color-status-red)]"> Regenéralos ahora.</span>
                )}
              </p>
            )}
            <Input
              aria-label="Código 2FA actual de 6 dígitos"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="Código actual de 6 dígitos"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="h-9 max-w-[220px] text-center text-[14px] tracking-widest"
            />
            {error && <ErrorMessage message={error} />}
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                disabled={busy || code.length < 6}
                onClick={regenerate}
                className="h-9 gap-2 text-[13px]"
              >
                {busy && <Loader2 className="size-4 animate-spin" />}
                Regenerar códigos
              </Button>
              <Button
                variant="outline"
                disabled={code.length < 6}
                onClick={() => setDisableOpen(true)}
                className="h-9 border-red-200 text-[13px] text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-900/20"
              >
                Desactivar 2FA
              </Button>
            </div>
          </div>
        )}
      </SectionCard>

      <ConfirmDialog
        open={disableOpen}
        title="Desactivar autenticación de dos factores"
        message="Tu cuenta quedará protegida solo con contraseña. ¿Deseas continuar?"
        confirmLabel="Desactivar"
        variant="destructive"
        onConfirm={disable}
        onCancel={() => setDisableOpen(false)}
      />
    </div>
  );
}

// ─── Notificaciones ────────────────────────────────────────────────────────────

const NOTIF_EVENTS: { type: string; label: string }[] = [
  { type: 'REPORT_STAGE', label: 'Cambios de etapa del informe' },
  { type: 'INSTANCE_DUE_SOON', label: 'Cuestionario por vencer' },
  { type: 'INSTANCE_OVERDUE', label: 'Cuestionario vencido' },
  { type: 'KRI_ALERT', label: 'Alerta de KRI (semáforo rojo)' },
  { type: 'KRI_STALE', label: 'KRI sin actualizar' },
  { type: 'KRI_NO_DATA', label: 'KRI sin mediciones' },
  { type: 'MITIGATION_DUE_SOON', label: 'Mitigación por vencer' },
  { type: 'MITIGATION_OVERDUE', label: 'Mitigación vencida' },
  { type: 'BACKUP_FAILED', label: 'Fallo en respaldos (solo admin)' },
  { type: 'BACKUP_MISSING', label: 'Respaldos sin ejecutarse (solo admin)' },
];

interface PrefRow {
  inAppEnabled: boolean;
  emailEnabled: boolean;
}

function NotificationPrefsCard() {
  const [prefs, setPrefs] = useState<Record<string, PrefRow>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get<
          ApiResponse<{ eventType: string; inAppEnabled: boolean; emailEnabled: boolean }[]>
        >('/notifications/preferences');
        const map: Record<string, PrefRow> = {};
        (data.data ?? []).forEach((p) => {
          map[p.eventType] = { inAppEnabled: p.inAppEnabled, emailEnabled: p.emailEnabled };
        });
        setPrefs(map);
      } catch {
        setError('Error al cargar las preferencias de notificación.');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const update = async (eventType: string, patch: Partial<PrefRow>) => {
    const prev = prefs[eventType] ?? { inAppEnabled: true, emailEnabled: true };
    const next = { ...prev, ...patch };
    setPrefs((p) => ({ ...p, [eventType]: next }));
    setSaving(eventType);
    try {
      await api.put(`/notifications/preferences/${eventType}`, next);
    } catch (err) {
      setPrefs((p) => ({ ...p, [eventType]: prev })); // rollback
      toastError(err, 'No se pudo guardar la preferencia.');
    } finally {
      setSaving(null);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-8">
        <LoadingSpinner size="sm" />
      </div>
    );
  }
  if (error) return <ErrorMessage message={error} />;

  return (
    <SectionCard
      icon={<Bell className="size-4" />}
      title="Preferencias de notificación"
      desc="Elige cómo quieres recibir cada tipo de aviso."
    >
      <div className="space-y-1">
        <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-6 px-1 pb-2 text-[11px] font-medium uppercase tracking-wide text-[var(--ds-fg-muted)]">
          <span>Evento</span>
          <span className="text-center">En app</span>
          <span className="text-center">Correo</span>
        </div>
        {NOTIF_EVENTS.map((ev) => {
          const row = prefs[ev.type] ?? { inAppEnabled: true, emailEnabled: true };
          return (
            <div
              key={ev.type}
              className="grid grid-cols-[1fr_auto_auto] items-center gap-x-6 border-t px-1 py-2.5"
              style={{ borderColor: 'var(--ds-border)' }}
            >
              <span className="text-[13px] text-[var(--ds-fg)]">{ev.label}</span>
              <div className="flex justify-center">
                <Toggle
                  checked={row.inAppEnabled}
                  disabled={saving === ev.type}
                  onChange={(v) => update(ev.type, { inAppEnabled: v })}
                  label={`${ev.label} — en app`}
                />
              </div>
              <div className="flex justify-center">
                <Toggle
                  checked={row.emailEnabled}
                  disabled={saving === ev.type}
                  onChange={(v) => update(ev.type, { emailEnabled: v })}
                  label={`${ev.label} — correo`}
                />
              </div>
            </div>
          );
        })}
      </div>
    </SectionCard>
  );
}

// ─── Apariencia ────────────────────────────────────────────────────────────────

function AppearanceCard() {
  const { theme, toggle } = useTheme();
  return (
    <div className="max-w-md">
      <SectionCard
        icon={<Palette className="size-4" />}
        title="Apariencia"
        desc="Elige el tema de la interfaz."
      >
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => theme !== 'light' && toggle()}
            className={cn(
              'flex flex-1 items-center justify-center gap-2 rounded-lg border px-4 py-3 text-[13px] font-medium transition-colors',
              theme === 'light'
                ? 'border-[#1B3A5C] bg-[#1B3A5C]/5 text-[#1B3A5C]'
                : 'text-[var(--ds-fg-muted)] hover:bg-[var(--ds-bg)]',
            )}
            style={{ borderColor: theme === 'light' ? '#1B3A5C' : 'var(--ds-border)' }}
          >
            <Sun className="size-4" /> Claro
          </button>
          <button
            type="button"
            onClick={() => theme !== 'dark' && toggle()}
            className={cn(
              'flex flex-1 items-center justify-center gap-2 rounded-lg border px-4 py-3 text-[13px] font-medium transition-colors',
              theme === 'dark'
                ? 'border-[#E8A838] bg-[#E8A838]/10 text-[#E8A838]'
                : 'text-[var(--ds-fg-muted)] hover:bg-[var(--ds-bg)]',
            )}
            style={{ borderColor: theme === 'dark' ? '#E8A838' : 'var(--ds-border)' }}
          >
            <Moon className="size-4" /> Oscuro
          </button>
        </div>
      </SectionCard>
    </div>
  );
}

// ─── Respaldos (admin) ───────────────────────────────────────────────────────

interface BackupRecord {
  id: string;
  type: string;
  filePath: string;
  sizeBytes: number;
  status: string;
  checksum: string | null;
  encrypted: boolean;
  algorithm: string | null;
  createdAt: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const mb = bytes / 1024 / 1024;
  if (mb < 1) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${mb.toFixed(2)} MB`;
}

function BackupsCard() {
  const [items, setItems] = useState<BackupRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  const fetchBackups = useCallback(async () => {
    setError(null);
    try {
      const { data } =
        await api.get<ApiResponse<PaginatedResult<BackupRecord>>>('/backups?limit=25');
      if (data.data) setItems(data.data.items);
    } catch {
      setError('Error al cargar los respaldos.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBackups();
  }, [fetchBackups]);

  const runBackup = async () => {
    setRunning(true);
    try {
      await api.post('/backups/run');
      toast.success('Respaldo generado');
      await fetchBackups();
    } catch (err) {
      toastError(err, 'No se pudo generar el respaldo.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <SectionCard
      icon={<DatabaseBackup className="size-4" />}
      title="Respaldos de la base de datos"
      desc="Copias automáticas y manuales. Los respaldos cifrados solo se descifran con la clave privada offline."
      action={
        <Button
          size="sm"
          disabled={running}
          onClick={runBackup}
          className="h-8 gap-1.5 bg-[#1B3A5C] text-[12px] text-white hover:bg-[#15304f]"
        >
          {running ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <DatabaseBackup className="size-3.5" />
          )}
          Respaldo manual ahora
        </Button>
      }
    >
      {loading ? (
        <div className="flex justify-center py-8">
          <LoadingSpinner size="sm" />
        </div>
      ) : error ? (
        <ErrorMessage message={error} />
      ) : items.length === 0 ? (
        <p className="py-4 text-center text-[13px] text-[var(--ds-fg-muted)]">
          Aún no hay respaldos registrados.
        </p>
      ) : (
        <ul className="divide-y" style={{ borderColor: 'var(--ds-border)' }}>
          {items.map((b) => (
            <li key={b.id} className="flex items-center justify-between gap-4 py-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-medium text-[var(--ds-fg)]">
                    {new Date(b.createdAt).toLocaleString('es-BO')}
                  </span>
                  <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10.5px] font-medium uppercase text-gray-600 dark:bg-gray-800 dark:text-gray-400">
                    {b.type === 'manual' ? 'Manual' : 'Automático'}
                  </span>
                  {b.encrypted ? (
                    <span className="flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10.5px] font-medium text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
                      <Lock className="size-3" /> Cifrado
                    </span>
                  ) : (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10.5px] font-medium text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
                      Sin cifrar
                    </span>
                  )}
                </div>
                <div className="mt-0.5 text-[11.5px] text-[var(--ds-fg-muted)]">
                  {formatBytes(b.sizeBytes)}
                  {b.checksum && (
                    <>
                      {' · '}sha256 <span className="font-mono">{b.checksum.slice(0, 12)}…</span>
                    </>
                  )}
                </div>
              </div>
              <span
                className={cn(
                  'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium',
                  b.status === 'COMPLETED'
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
                    : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
                )}
              >
                {b.status}
              </span>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Camera, Check, Eye, EyeOff, Loader2, LogOut, Mail, Monitor, ShieldCheck, ShieldOff, Smartphone, Trash2, X } from 'lucide-react';
import { profileSchema, changePasswordSchema, type ProfileInput, type ChangePasswordInput } from '@lib/validators';
import { api } from '@lib/api';
import { useAuthStore } from '@stores/authStore';
import { Button } from '@components/ui/button';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import { PageHead } from '@components/ui/PageHead';
import { cn, resolveAvatarUrl } from '@lib/utils';
import { toast, toastError } from '@lib/toast';
import type { Role, Session } from '../../types/index';


const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Administrador',
  GERENTE: 'Gerente',
  SUPERVISOR: 'Supervisor',
  AUDITOR: 'Auditor',
  CONSULTOR: 'Consultor',
};

const ROLE_COLORS: Record<Role, { bg: string; color: string }> = {
  ADMIN:      { bg: 'rgb(139 92 246 / 0.12)', color: '#7c3aed' },
  GERENTE:    { bg: 'rgb(59 130 246 / 0.12)',  color: 'var(--color-status-blue)' },
  SUPERVISOR: { bg: 'rgb(245 158 11 / 0.12)',  color: 'var(--color-status-yellow)' },
  AUDITOR:    { bg: 'rgb(16 185 129 / 0.12)',  color: 'var(--color-status-green)' },
  CONSULTOR:  { bg: 'rgb(100 116 139 / 0.12)', color: 'var(--color-status-slate)' },
};

const PASSWORD_RULES = [
  { label: 'Mínimo 8 caracteres',        test: (v: string) => v.length >= 8 },
  { label: 'Al menos una mayúscula',      test: (v: string) => /[A-Z]/.test(v) },
  { label: 'Al menos una minúscula',      test: (v: string) => /[a-z]/.test(v) },
  { label: 'Al menos un número',          test: (v: string) => /[0-9]/.test(v) },
  { label: 'Al menos un carácter especial', test: (v: string) => /[^A-Za-z0-9]/.test(v) },
];

function initialsOf(name: string) {
  return name.split(' ').slice(0, 2).map((w) => w[0] ?? '').join('').toUpperCase();
}

function SectionCard({ title, sub, children, actions }: {
  title: string;
  sub?: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div
      className="rounded-[var(--ds-radius-card,14px)] border bg-card p-6 space-y-4"
      style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-[14px] font-semibold text-[var(--ds-fg)]">{title}</h2>
          {sub && <p className="text-[12.5px] text-[var(--ds-fg-muted)]">{sub}</p>}
        </div>
        {actions}
      </div>
      {children}
    </div>
  );
}

function AlertBanner({ type, message }: { type: 'error' | 'success'; message: string }) {
  const css = type === 'error'
    ? { border: 'rgb(239 68 68 / 0.3)', bg: 'rgb(239 68 68 / 0.06)', color: 'var(--color-status-red)' }
    : { border: 'rgb(16 185 129 / 0.3)',  bg: 'rgb(16 185 129 / 0.06)', color: 'var(--color-status-green)' };
  return (
    <div
      className="rounded-lg border px-4 py-3 text-[13px]"
      style={{ borderColor: css.border, background: css.bg, color: css.color }}
      role="alert"
    >
      {message}
    </div>
  );
}

export default function ProfilePage() {
  const { user, setUser } = useAuthStore();
  const initials = initialsOf(user?.fullName ?? 'U');
  const roleCSS = user?.role ? ROLE_COLORS[user.role] : null;
  const memberSince = user?.createdAt
    ? new Date(user.createdAt).toLocaleDateString('es-BO', { month: 'long', year: 'numeric' })
    : null;

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [avatarSuccess, setAvatarSuccess] = useState(false);
  const [avatarImgError, setAvatarImgError] = useState(false);

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setAvatarError(null);
    setAvatarSuccess(false);
    setAvatarImgError(false);
    setUploadingAvatar(true);
    try {
      const form = new FormData();
      form.append('avatar', file);
      const res = await api.post('/users/me/avatar', form, {
        headers: { 'Content-Type': undefined },
      });
      if (res.data.data) {
        setUser(res.data.data);
        setAvatarSuccess(true);
        toast.success('Foto de perfil actualizada');
        setTimeout(() => setAvatarSuccess(false), 3000);
      }
    } catch (err) {
      const resp = err as { response?: { data?: { message?: string } } };
      const msg = resp.response?.data?.message ?? 'Error al subir el avatar';
      setAvatarError(msg);
      toast.error(msg);
    } finally {
      setUploadingAvatar(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHead title="Mi Perfil" sub="Administre su información personal y seguridad" />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Avatar card */}
        <div className="lg:col-span-4">
          <div
            className="rounded-[var(--ds-radius-card,14px)] border bg-card p-6 flex flex-col items-center text-center gap-4"
            style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
          >
            <div className="relative">
              {user?.avatarUrl && !avatarImgError ? (
                <img
                  src={resolveAvatarUrl(user.avatarUrl)}
                  alt={user.fullName}
                  className="size-[84px] rounded-full object-cover shrink-0"
                  onError={() => setAvatarImgError(true)}
                />
              ) : (
                <div
                  className="size-[84px] rounded-full flex items-center justify-center text-[28px] font-bold text-white shrink-0"
                  style={{ background: 'var(--ds-primary)' }}
                >
                  {initials}
                </div>
              )}
              <button
                onClick={() => avatarInputRef.current?.click()}
                disabled={uploadingAvatar}
                title="Cambiar foto"
                className="absolute inset-0 flex items-center justify-center rounded-full bg-black/40 opacity-0 hover:opacity-100 transition-opacity disabled:cursor-wait"
              >
                {uploadingAvatar
                  ? <Loader2 className="size-5 animate-spin text-white" />
                  : <Camera className="size-5 text-white" />}
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={handleAvatarChange}
              />
            </div>
            {avatarError && (
              <p className="text-[11.5px] text-[var(--color-status-red)]">{avatarError}</p>
            )}
            {avatarSuccess && (
              <p className="text-[11.5px] text-[var(--color-status-green)]">Foto actualizada correctamente</p>
            )}
            {avatarImgError && (
              <p className="text-[11.5px] text-[var(--color-status-yellow)]">No se pudo cargar la imagen guardada</p>
            )}
            <div>
              <div className="text-[15px] font-semibold text-[var(--ds-fg)]">{user?.fullName}</div>
              <div className="mt-0.5 text-[12.5px] text-[var(--ds-fg-muted)]">{user?.email}</div>
            </div>
            {roleCSS && user?.role && (
              <span
                className="inline-flex items-center rounded-full px-3 py-1 text-[12px] font-medium"
                style={{ background: roleCSS.bg, color: roleCSS.color }}
              >
                {ROLE_LABELS[user.role]}
              </span>
            )}
            {memberSince && (
              <div className="text-[11.5px] text-[var(--ds-fg-subtle)]">Miembro desde {memberSince}</div>
            )}
            <p className="text-[11px] text-[var(--ds-fg-subtle)]">Haz clic en la foto para cambiarla</p>
          </div>
        </div>

        {/* Sections */}
        <div className="lg:col-span-8 space-y-5">
          <ProfileSection />
          <EmailVerificationSection />
          <TwoFactorSection />
          <ChangePasswordSection />
          <SessionsSection />
        </div>
      </div>
    </div>
  );
}

function ProfileSection() {
  const { user, setUser } = useAuthStore();
  const [isLoading, setIsLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { register, handleSubmit, formState: { errors: fieldErrors, isDirty } } = useForm<ProfileInput>({
    resolver: zodResolver(profileSchema),
    defaultValues: { fullName: user?.fullName ?? '', avatarUrl: user?.avatarUrl ?? '' },
  });

  const onSubmit = async (data: ProfileInput) => {
    setError(null); setSuccess(false); setIsLoading(true);
    try {
      const res = await api.put('/users/me', { fullName: data.fullName });
      setUser(res.data.data);
      setSuccess(true);
      toast.success('Perfil actualizado');
      setTimeout(() => setSuccess(false), 3000);
    } catch (err) {
      const resp = err as { response?: { data?: { message?: string } } };
      const msg = resp.response?.data?.message ?? 'Error al actualizar el perfil';
      setError(msg);
      toastError(err, msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <SectionCard title="Información Personal" sub="Actualice su nombre de perfil">
      {error && <AlertBanner type="error" message={error} />}
      {success && <AlertBanner type="success" message="Perfil actualizado correctamente" />}
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="email">Correo electrónico</Label>
          <Input id="email" type="email" value={user?.email ?? ''} disabled />
          <p className="text-[11.5px] text-[var(--ds-fg-muted)]">El correo electrónico no puede ser modificado</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="fullName">Nombre completo</Label>
          <Input id="fullName" placeholder="Nombre completo" aria-invalid={!!fieldErrors.fullName} {...register('fullName')} />
          {fieldErrors.fullName && <p className="text-xs text-red-600">{fieldErrors.fullName.message}</p>}
        </div>
        <div className="flex justify-end">
          <Button type="submit" disabled={isLoading || !isDirty} className="text-white hover:opacity-90" style={{ background: 'var(--ds-primary)' }}>
            {isLoading && <Loader2 className="size-4 animate-spin" />}
            Guardar cambios
          </Button>
        </div>
      </form>
    </SectionCard>
  );
}

function EmailVerificationSection() {
  const { user } = useAuthStore();
  const [isLoading, setIsLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (user?.emailVerified) {
    return (
      <SectionCard title="Correo electrónico" sub="Estado de verificación">
        <div className="flex items-center gap-3 rounded-lg border p-4" style={{ borderColor: 'rgb(16 185 129 / 0.3)', background: 'rgb(16 185 129 / 0.06)' }}>
          <ShieldCheck className="size-5 text-[var(--color-status-green)]" />
          <div>
            <p className="text-[13px] font-medium text-[var(--ds-fg)]">Correo verificado</p>
            <p className="text-[11.5px] text-[var(--ds-fg-muted)]">Tu correo {user.email} fue verificado correctamente</p>
          </div>
        </div>
      </SectionCard>
    );
  }

  const resend = async () => {
    setError(null); setSuccess(false); setIsLoading(true);
    try {
      await api.post('/auth/resend-verification');
      setSuccess(true);
      toast.success('Correo de verificación enviado');
    } catch (err) {
      const resp = err as { response?: { data?: { message?: string } } };
      const msg = resp.response?.data?.message ?? 'Error al enviar el correo de verificación';
      setError(msg);
      toastError(err, msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <SectionCard title="Correo electrónico" sub="Verifica tu correo para asegurar el acceso">
      {error && <AlertBanner type="error" message={error} />}
      {success && <AlertBanner type="success" message="Correo de verificación enviado. Revisa tu bandeja de entrada" />}
      <div className="flex items-center justify-between gap-3 rounded-lg border p-4" style={{ borderColor: 'rgb(245 158 11 / 0.3)', background: 'rgb(245 158 11 / 0.06)' }}>
        <div className="flex items-center gap-3 min-w-0">
          <Mail className="size-5 shrink-0 text-[var(--color-status-yellow)]" />
          <div className="min-w-0">
            <p className="text-[13px] font-medium text-[var(--ds-fg)]">Correo no verificado</p>
            <p className="text-[11.5px] text-[var(--ds-fg-muted)] truncate">{user?.email}</p>
          </div>
        </div>
        <Button size="sm" disabled={isLoading} onClick={resend}>
          {isLoading && <Loader2 className="size-4 animate-spin" />}
          Reenviar correo
        </Button>
      </div>
    </SectionCard>
  );
}

function TwoFactorSection() {
  const { user, setUser } = useAuthStore();
  const [mode, setMode] = useState<'idle' | 'setup' | 'disable' | 'backup-codes'>('idle');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);

  const refreshUser = async () => {
    const me = await api.get('/users/me');
    setUser(me.data.data);
  };

  const startSetup = async () => {
    setError(null); setSuccess(null); setCode(''); setIsLoading(true);
    try {
      const res = await api.get('/auth/totp/setup');
      setQrDataUrl(res.data.data.qrDataUrl);
      setSecret(res.data.data.secret);
      setMode('setup');
    } catch (err) {
      const resp = err as { response?: { data?: { message?: string } } };
      setError(resp.response?.data?.message ?? 'Error al iniciar configuración 2FA');
    } finally {
      setIsLoading(false);
    }
  };

  const confirmEnable = async () => {
    if (code.length !== 6) return;
    setError(null); setIsLoading(true);
    try {
      const res = await api.post('/auth/totp/enable', { code });
      const codes = (res.data?.data?.backupCodes as string[] | undefined) ?? [];
      await refreshUser();
      toast.success('2FA activada');
      setQrDataUrl(null); setSecret(null); setCode('');
      // Mostrar backup codes — usuario DEBE guardarlos antes de cerrar
      setBackupCodes(codes);
      setMode('backup-codes');
    } catch (err) {
      const resp = err as { response?: { data?: { message?: string } } };
      const msg = resp.response?.data?.message ?? 'Código inválido';
      setError(msg);
      toastError(err, msg);
    } finally {
      setIsLoading(false);
    }
  };

  const downloadBackupCodes = () => {
    const content = [
      'Códigos de recuperación 2FA — Delta Consult',
      `Generados: ${new Date().toLocaleString('es-BO')}`,
      `Usuario: ${user?.email ?? ''}`,
      '',
      'IMPORTANTE: Guarda estos códigos en un lugar seguro.',
      'Cada código solo puede usarse UNA vez.',
      'Si pierdes acceso a tu app de autenticación, usa uno de estos códigos.',
      '',
      ...backupCodes,
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `delta-consult-backup-codes-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const closeBackupCodes = () => {
    setSuccess('Autenticación de dos factores activada. Guarda tus códigos de recuperación.');
    setBackupCodes([]);
    setMode('idle');
  };

  const confirmDisable = async () => {
    if (code.length !== 6) return;
    setError(null); setIsLoading(true);
    try {
      await api.delete('/auth/totp', { data: { code } });
      await refreshUser();
      setSuccess('Autenticación de dos factores desactivada');
      toast.success('2FA desactivada');
      setMode('idle'); setCode('');
    } catch (err) {
      const resp = err as { response?: { data?: { message?: string } } };
      const msg = resp.response?.data?.message ?? 'Código inválido';
      setError(msg);
      toastError(err, msg);
    } finally {
      setIsLoading(false);
    }
  };

  const cancel = () => {
    setMode('idle'); setCode(''); setQrDataUrl(null); setSecret(null); setError(null);
  };

  return (
    <SectionCard title="Autenticación de dos factores" sub="Protección adicional usando una app de autenticación (Google Authenticator, Authy, 1Password)">
      {error && <AlertBanner type="error" message={error} />}
      {success && <AlertBanner type="success" message={success} />}

      {mode === 'idle' && (
        <div className="flex items-center justify-between gap-3 rounded-lg border p-4" style={{ borderColor: 'var(--ds-border)', background: 'var(--ds-bg-sunken)' }}>
          <div className="flex items-center gap-3 min-w-0">
            {user?.totpEnabled
              ? <ShieldCheck className="size-5 text-[var(--color-status-green)] shrink-0" />
              : <ShieldOff className="size-5 text-[var(--ds-fg-muted)] shrink-0" />}
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-[var(--ds-fg)]">
                {user?.totpEnabled ? '2FA activada' : '2FA desactivada'}
              </p>
              <p className="text-[11.5px] text-[var(--ds-fg-muted)]">
                {user?.totpEnabled
                  ? 'Tu cuenta requiere un código al iniciar sesión'
                  : 'Activa 2FA para proteger tu cuenta'}
              </p>
            </div>
          </div>
          {user?.totpEnabled ? (
            <Button size="sm" variant="destructive" onClick={() => setMode('disable')}>Desactivar</Button>
          ) : (
            <Button size="sm" disabled={isLoading} onClick={startSetup} className="text-white" style={{ background: 'var(--ds-primary)' }}>
              {isLoading && <Loader2 className="size-4 animate-spin" />}
              Configurar
            </Button>
          )}
        </div>
      )}

      {mode === 'setup' && qrDataUrl && (
        <div className="space-y-4 rounded-lg border p-4" style={{ borderColor: 'var(--ds-border)' }}>
          <p className="text-[13px] text-[var(--ds-fg)]">1. Escanea este código con tu app de autenticación:</p>
          <img src={qrDataUrl} alt="QR 2FA" className="mx-auto size-48 rounded-md border" />
          {secret && (
            <div>
              <p className="text-[11.5px] text-[var(--ds-fg-muted)]">O ingresa este código manualmente:</p>
              <code className="block break-all rounded bg-[var(--ds-bg-sunken)] px-2 py-1 text-[12px] font-mono">{secret}</code>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="totp-setup">2. Ingresa el código generado:</Label>
            <Input
              id="totp-setup"
              inputMode="numeric"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="123456"
              className="text-center tracking-widest tabular-nums"
              autoFocus
            />
          </div>
          <div className="flex gap-2 justify-end">
            <Button variant="outline" size="sm" onClick={cancel}>Cancelar</Button>
            <Button size="sm" disabled={isLoading || code.length !== 6} onClick={confirmEnable} className="text-white" style={{ background: 'var(--ds-primary)' }}>
              {isLoading && <Loader2 className="size-4 animate-spin" />}
              Activar 2FA
            </Button>
          </div>
        </div>
      )}

      {mode === 'disable' && (
        <div className="space-y-3 rounded-lg border p-4" style={{ borderColor: 'var(--ds-border)' }}>
          <p className="text-[13px] text-[var(--ds-fg)]">Ingresa tu código 2FA actual para confirmar la desactivación:</p>
          <Input
            inputMode="numeric"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="123456"
            className="text-center tracking-widest tabular-nums"
            autoFocus
          />
          <div className="flex gap-2 justify-end">
            <Button variant="outline" size="sm" onClick={cancel}>Cancelar</Button>
            <Button size="sm" variant="destructive" disabled={isLoading || code.length !== 6} onClick={confirmDisable}>
              {isLoading && <Loader2 className="size-4 animate-spin" />}
              Desactivar 2FA
            </Button>
          </div>
        </div>
      )}

      {mode === 'backup-codes' && backupCodes.length > 0 && (
        <div
          className="space-y-4 rounded-lg border-2 p-4"
          style={{ borderColor: 'var(--color-status-yellow)', background: 'rgb(245 158 11 / 0.06)' }}
        >
          <div>
            <p className="text-[13px] font-semibold text-[var(--ds-fg)]">
              ⚠ Guarda estos códigos de recuperación
            </p>
            <p className="mt-1 text-[12px] text-[var(--ds-fg-muted)]">
              Si pierdes acceso a tu app de autenticación, podrás usar uno de estos códigos para iniciar sesión.
              Cada código solo puede usarse <strong>UNA vez</strong>. No los compartas con nadie.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2 rounded-md bg-[var(--ds-bg-sunken)] p-3 font-mono text-[13px]">
            {backupCodes.map((c) => (
              <code key={c} className="px-2 py-1 text-center text-[var(--ds-fg)]">{c}</code>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 justify-end">
            <Button variant="outline" size="sm" onClick={downloadBackupCodes}>
              Descargar .txt
            </Button>
            <Button
              size="sm"
              onClick={closeBackupCodes}
              className="text-white"
              style={{ background: 'var(--ds-primary)' }}
            >
              Ya los guardé
            </Button>
          </div>
        </div>
      )}
    </SectionCard>
  );
}

function ChangePasswordSection() {
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { register, handleSubmit, watch, reset, formState: { errors: fieldErrors } } = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  const newPwd = watch('newPassword');

  const onSubmit = async (data: ChangePasswordInput) => {
    setError(null); setSuccess(false); setIsLoading(true);
    try {
      await api.put('/auth/change-password', { currentPassword: data.currentPassword, newPassword: data.newPassword });
      setSuccess(true); reset();
      toast.success('Contraseña actualizada');
      setTimeout(() => setSuccess(false), 3000);
    } catch (err) {
      const resp = err as { response?: { data?: { message?: string } } };
      const msg = resp.response?.data?.message ?? 'Error al cambiar la contraseña';
      setError(msg);
      toastError(err, msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <SectionCard title="Cambiar Contraseña" sub="Se requiere la contraseña actual como verificación">
      {error && <AlertBanner type="error" message={error} />}
      {success && <AlertBanner type="success" message="Contraseña actualizada correctamente" />}
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="currentPassword">Contraseña actual</Label>
          <div className="relative">
            <Input id="currentPassword" type={showCurrent ? 'text' : 'password'} placeholder="••••••••" autoComplete="current-password" {...register('currentPassword')} />
            <button type="button" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)]" onClick={() => setShowCurrent((v) => !v)} aria-label={showCurrent ? 'Ocultar' : 'Mostrar'}>
              {showCurrent ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
          {fieldErrors.currentPassword && <p className="text-xs text-red-600">{fieldErrors.currentPassword.message}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="newPassword">Nueva contraseña</Label>
          <div className="relative">
            <Input id="newPassword" type={showNew ? 'text' : 'password'} placeholder="••••••••" autoComplete="new-password" {...register('newPassword')} />
            <button type="button" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)]" onClick={() => setShowNew((v) => !v)} aria-label={showNew ? 'Ocultar' : 'Mostrar'}>
              {showNew ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
          {fieldErrors.newPassword && <p className="text-xs text-red-600">{fieldErrors.newPassword.message}</p>}
        </div>
        <ul className="space-y-1">
          {PASSWORD_RULES.map((r) => {
            const ok = r.test(newPwd);
            return (
              <li key={r.label} className={cn('flex items-center gap-2 text-[12px]', ok ? 'text-[var(--color-status-green)]' : 'text-[var(--ds-fg-muted)]')}>
                {ok ? <Check className="size-3" /> : <X className="size-3" />}
                {r.label}
              </li>
            );
          })}
        </ul>
        <div className="space-y-1.5">
          <Label htmlFor="confirmPassword">Confirmar nueva contraseña</Label>
          <Input id="confirmPassword" type="password" placeholder="••••••••" autoComplete="new-password" {...register('confirmPassword')} />
          {fieldErrors.confirmPassword && <p className="text-xs text-red-600">{fieldErrors.confirmPassword.message}</p>}
        </div>
        <div className="flex justify-end">
          <Button type="submit" disabled={isLoading} className="text-white hover:opacity-90" style={{ background: 'var(--ds-primary)' }}>
            {isLoading && <Loader2 className="size-4 animate-spin" />}
            Cambiar contraseña
          </Button>
        </div>
      </form>
    </SectionCard>
  );
}

function SessionsSection() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [revokingAll, setRevokingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchSessions = useCallback(async () => {
    setIsLoading(true); setError(null);
    try {
      const res = await api.get('/auth/sessions');
      setSessions(res.data.data ?? []);
    } catch {
      setError('Error al cargar las sesiones activas');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { fetchSessions(); }, [fetchSessions]);

  const revokeSession = async (id: string) => {
    setRevoking(id);
    try {
      await api.delete(`/auth/sessions/${id}`);
      setSessions((p) => p.filter((s) => s.id !== id));
      toast.success('Sesión cerrada');
    } catch (err) {
      setError('Error al cerrar la sesión');
      toastError(err, 'Error al cerrar la sesión');
    } finally {
      setRevoking(null);
    }
  };

  const revokeAll = async () => {
    setRevokingAll(true);
    try {
      await api.delete('/auth/sessions');
      setSessions((p) => p.filter((s) => s.isCurrent));
      toast.success('Sesiones cerradas');
    } catch (err) {
      setError('Error al cerrar las sesiones');
      toastError(err, 'Error al cerrar las sesiones');
    } finally {
      setRevokingAll(false);
    }
  };

  const others = sessions.filter((s) => !s.isCurrent);

  return (
    <SectionCard
      title="Sesiones Activas"
      sub="Dispositivos con sesión iniciada"
      actions={
        others.length > 0 ? (
          <Button variant="destructive" size="sm" disabled={revokingAll} onClick={revokeAll}>
            {revokingAll ? <Loader2 className="size-4 animate-spin" /> : <LogOut className="size-4" />}
            Cerrar todas las demás
          </Button>
        ) : undefined
      }
    >
      {error && <AlertBanner type="error" message={error} />}
      {isLoading ? (
        <div className="flex justify-center py-6">
          <Loader2 className="size-5 animate-spin text-[var(--ds-fg-muted)]" />
        </div>
      ) : sessions.length === 0 ? (
        <p className="py-4 text-center text-[13px] text-[var(--ds-fg-muted)]">No se encontraron sesiones activas</p>
      ) : (
        <div className="space-y-2.5">
          {sessions.map((s) => (
            <div
              key={s.id}
              className="flex items-center justify-between rounded-xl border p-4"
              style={{
                borderColor: s.isCurrent ? 'rgb(232 168 56 / 0.4)' : 'var(--ds-border)',
                background: s.isCurrent ? 'rgb(232 168 56 / 0.05)' : 'var(--ds-bg-sunken)',
              }}
            >
              <div className="flex items-center gap-3">
                <div
                  className="flex size-9 items-center justify-center rounded-full"
                  style={{ background: 'var(--ds-bg-elev)', border: '1px solid var(--ds-border)' }}
                >
                  {s.device?.toLowerCase().includes('mobile')
                    ? <Smartphone className="size-4 text-[var(--ds-fg-muted)]" />
                    : <Monitor className="size-4 text-[var(--ds-fg-muted)]" />}
                </div>
                <div>
                  <p className="text-[13px] font-medium text-[var(--ds-fg)] flex items-center gap-2">
                    {s.browser || 'Navegador desconocido'}
                    {s.isCurrent && (
                      <span
                        className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                        style={{ background: 'rgb(232 168 56 / 0.15)', color: 'var(--ds-accent)' }}
                      >
                        Sesión actual
                      </span>
                    )}
                  </p>
                  <p className="text-[11.5px] text-[var(--ds-fg-muted)]">
                    {s.device || 'Dispositivo desconocido'} · IP: {s.ipAddress || '—'}
                  </p>
                  <p className="text-[11px] text-[var(--ds-fg-subtle)]">
                    Última actividad: {s.lastActivity ? new Date(s.lastActivity).toLocaleString('es-BO') : '—'}
                  </p>
                </div>
              </div>
              {!s.isCurrent && (
                <button
                  onClick={() => revokeSession(s.id)}
                  disabled={revoking === s.id}
                  title="Cerrar sesión"
                  className="shrink-0 text-[var(--ds-fg-muted)] hover:text-[var(--color-status-red)] disabled:opacity-40"
                >
                  {revoking === s.id
                    ? <Loader2 className="size-4 animate-spin" />
                    : <Trash2 className="size-4" />}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
}

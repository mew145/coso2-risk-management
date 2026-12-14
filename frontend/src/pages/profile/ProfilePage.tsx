import { Button } from '@components/ui/button';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import { PageHead } from '@components/ui/PageHead';
import { zodResolver } from '@hookform/resolvers/zod';
import { api } from '@lib/api';
import { blobErrorMessage, downloadFile } from '@lib/download';
import { ROLE_LABELS } from '@lib/roles';
import { toast, toastError } from '@lib/toast';
import { resolveAvatarUrl } from '@lib/utils';
import { type ProfileInput, profileSchema } from '@lib/validators';
import { useAuthStore } from '@stores/authStore';
import { Camera, Download, Loader2, Mail, Settings, ShieldCheck, ShieldOff } from 'lucide-react';
import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import type { Role } from '../../types/index';

const ROLE_COLORS: Record<Role, { bg: string; color: string }> = {
  ADMIN: { bg: 'rgb(27 58 92 / 0.12)', color: '#1B3A5C' },
  GERENTE: { bg: 'rgb(232 168 56 / 0.28)', color: '#1B3A5C' },
  SUPERVISOR: { bg: 'rgb(245 158 11 / 0.12)', color: 'var(--color-status-yellow)' },
  AUDITOR: { bg: 'rgb(16 185 129 / 0.12)', color: 'var(--color-status-green)' },
  CONSULTOR: { bg: 'rgb(100 116 139 / 0.12)', color: 'var(--color-status-slate)' },
};

function initialsOf(name: string) {
  return name
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0] ?? '')
    .join('')
    .toUpperCase();
}

function SectionCard({
  title,
  sub,
  children,
  actions,
}: {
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
  const css =
    type === 'error'
      ? {
          border: 'rgb(239 68 68 / 0.3)',
          bg: 'rgb(239 68 68 / 0.06)',
          color: 'var(--color-status-red)',
        }
      : {
          border: 'rgb(16 185 129 / 0.3)',
          bg: 'rgb(16 185 129 / 0.06)',
          color: 'var(--color-status-green)',
        };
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
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                disabled={uploadingAvatar}
                title="Cambiar foto"
                aria-label="Cambiar foto de perfil"
                className="absolute inset-0 flex items-center justify-center rounded-full bg-black/40 opacity-0 hover:opacity-100 transition-opacity disabled:cursor-wait"
              >
                {uploadingAvatar ? (
                  <Loader2 className="size-5 animate-spin text-white" />
                ) : (
                  <Camera className="size-5 text-white" />
                )}
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                aria-label="Seleccionar foto de perfil"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={handleAvatarChange}
              />
            </div>
            {avatarError && (
              <p className="text-[11.5px] text-[var(--color-status-red)]">{avatarError}</p>
            )}
            {avatarSuccess && (
              <p className="text-[11.5px] text-[var(--color-status-green)]">
                Foto actualizada correctamente
              </p>
            )}
            {avatarImgError && (
              <p className="text-[11.5px] text-[var(--color-status-yellow)]">
                No se pudo cargar la imagen guardada
              </p>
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
              <div className="text-[11.5px] text-[var(--ds-fg-subtle)]">
                Miembro desde {memberSince}
              </div>
            )}
            <p className="text-[11px] text-[var(--ds-fg-subtle)]">
              Haz clic en la foto para cambiarla
            </p>
          </div>
        </div>

        {/* Sections */}
        <div className="lg:col-span-8 space-y-5">
          <ProfileSection />
          <EmailVerificationSection />
          <SecurityLinkSection />
          <DataExportSection />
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

  const {
    register,
    handleSubmit,
    formState: { errors: fieldErrors, isDirty },
  } = useForm<ProfileInput>({
    resolver: zodResolver(profileSchema),
    defaultValues: { fullName: user?.fullName ?? '', avatarUrl: user?.avatarUrl ?? '' },
  });

  const onSubmit = async (data: ProfileInput) => {
    setError(null);
    setSuccess(false);
    setIsLoading(true);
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
          <p className="text-[11.5px] text-[var(--ds-fg-muted)]">
            El correo electrónico no puede ser modificado
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="fullName">Nombre completo</Label>
          <Input
            id="fullName"
            placeholder="Nombre completo"
            aria-invalid={!!fieldErrors.fullName}
            {...register('fullName')}
          />
          {fieldErrors.fullName && (
            <p className="text-xs text-red-600">{fieldErrors.fullName.message}</p>
          )}
        </div>
        <div className="flex justify-end">
          <Button
            type="submit"
            disabled={isLoading || !isDirty}
            className="text-white hover:opacity-90"
            style={{ background: 'var(--ds-primary)' }}
          >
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
        <div
          className="flex items-center gap-3 rounded-lg border p-4"
          style={{ borderColor: 'rgb(16 185 129 / 0.3)', background: 'rgb(16 185 129 / 0.06)' }}
        >
          <ShieldCheck className="size-5 text-[var(--color-status-green)]" />
          <div>
            <p className="text-[13px] font-medium text-[var(--ds-fg)]">Correo verificado</p>
            <p className="text-[11.5px] text-[var(--ds-fg-muted)]">
              Tu correo {user.email} fue verificado correctamente
            </p>
          </div>
        </div>
      </SectionCard>
    );
  }

  const resend = async () => {
    setError(null);
    setSuccess(false);
    setIsLoading(true);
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
      {success && (
        <AlertBanner
          type="success"
          message="Correo de verificación enviado. Revisa tu bandeja de entrada"
        />
      )}
      <div
        className="flex items-center justify-between gap-3 rounded-lg border p-4"
        style={{ borderColor: 'rgb(245 158 11 / 0.3)', background: 'rgb(245 158 11 / 0.06)' }}
      >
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

/** Seguridad (contraseña, 2FA, sesiones) vive en Configuración: aquí solo un acceso. */
function SecurityLinkSection() {
  const { user } = useAuthStore();
  return (
    <SectionCard
      title="Seguridad de la cuenta"
      sub="Contraseña, autenticación de dos factores y sesiones activas"
    >
      <div
        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4"
        style={{ borderColor: 'var(--ds-border)', background: 'var(--ds-bg-sunken)' }}
      >
        <div className="flex items-center gap-3 min-w-0">
          {user?.totpEnabled ? (
            <ShieldCheck className="size-5 shrink-0 text-[var(--color-status-green)]" />
          ) : (
            <ShieldOff className="size-5 shrink-0 text-[var(--ds-fg-muted)]" />
          )}
          <p className="text-[12.5px] text-[var(--ds-fg-muted)]">
            {user?.totpEnabled ? '2FA activada.' : '2FA desactivada.'} Gestiona tu contraseña, 2FA y
            sesiones desde Configuración.
          </p>
        </div>
        <Link
          to="/settings"
          className="inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[13px] font-medium text-white hover:opacity-90"
          style={{ background: 'var(--ds-primary)' }}
        >
          <Settings className="size-4" />
          Ir a Configuración
        </Link>
      </div>
    </SectionCard>
  );
}

/** GET /users/me/export — derecho de acceso: descarga JSON con los datos personales. */
function DataExportSection() {
  const [isLoading, setIsLoading] = useState(false);

  const exportData = async () => {
    setIsLoading(true);
    try {
      await downloadFile(
        '/users/me/export',
        `mis-datos-${new Date().toISOString().slice(0, 10)}.json`,
      );
      toast.success('Exportación de datos descargada');
    } catch (err) {
      toast.error(await blobErrorMessage(err, 'Error al exportar tus datos'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <SectionCard title="Mis datos" sub="Descarga una copia de tus datos personales en formato JSON">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12.5px] text-[var(--ds-fg-muted)]">
          Incluye tu perfil y la actividad asociada a tu cuenta (derecho de acceso).
        </p>
        <Button size="sm" variant="outline" disabled={isLoading} onClick={exportData}>
          {isLoading ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Download className="size-4" />
          )}
          Exportar mis datos
        </Button>
      </div>
    </SectionCard>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Check, Eye, EyeOff, Loader2, LogOut, Monitor, Smartphone, Trash2, X } from 'lucide-react';
import { profileSchema, changePasswordSchema, type ProfileInput, type ChangePasswordInput } from '@lib/validators';
import { api } from '@lib/api';
import { useAuthStore } from '@stores/authStore';
import { Button } from '@components/ui/button';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import { cn } from '@lib/utils';
import type { Session } from '../../types/index';

const PASSWORD_RULES = [
  { label: 'Mínimo 8 caracteres', test: (v: string) => v.length >= 8 },
  { label: 'Al menos una mayúscula', test: (v: string) => /[A-Z]/.test(v) },
  { label: 'Al menos una minúscula', test: (v: string) => /[a-z]/.test(v) },
  { label: 'Al menos un número', test: (v: string) => /[0-9]/.test(v) },
  { label: 'Al menos un carácter especial', test: (v: string) => /[^A-Za-z0-9]/.test(v) },
];

export default function ProfilePage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Mi Perfil</h1>
        <p className="text-sm text-muted-foreground">
          Administre su información personal, contraseña y sesiones activas
        </p>
      </div>
      <ProfileSection />
      <ChangePasswordSection />
      <SessionsSection />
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
      const res = await api.put('/users/me', { fullName: data.fullName, avatarUrl: data.avatarUrl || undefined });
      setUser(res.data.data);
      setSuccess(true);
      setTimeout(() => setSuccess(false), 3000);
    } catch (err) {
      const resp = err as { response?: { data?: { message?: string } } };
      setError(resp.response?.data?.message ?? 'Error al actualizar el perfil');
    } finally { setIsLoading(false); }
  };

  return (
    <div className="rounded-lg border border-border bg-card p-6 space-y-4">
      <div><h2 className="text-lg font-semibold">Información Personal</h2><p className="text-sm text-muted-foreground">Actualice su nombre y foto de perfil</p></div>
      {error && <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {success && <div className="rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">Perfil actualizado correctamente</div>}
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div className="space-y-2"><Label htmlFor="email">Correo electrónico</Label><Input id="email" type="email" value={user?.email ?? ''} disabled /><p className="text-xs text-muted-foreground">El correo electrónico no puede ser modificado</p></div>
        <div className="space-y-2"><Label htmlFor="fullName">Nombre completo</Label><Input id="fullName" placeholder="Nombre completo" aria-invalid={!!fieldErrors.fullName} {...register('fullName')} />{fieldErrors.fullName && <p className="text-xs text-red-600">{fieldErrors.fullName.message}</p>}</div>
        <div className="space-y-2"><Label htmlFor="avatarUrl">URL de avatar</Label><Input id="avatarUrl" type="url" placeholder="https://ejemplo.com/avatar.jpg" {...register('avatarUrl')} />{fieldErrors.avatarUrl && <p className="text-xs text-red-600">{fieldErrors.avatarUrl.message}</p>}</div>
        <div className="flex justify-end"><Button type="submit" disabled={isLoading || !isDirty} className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90">{isLoading && <Loader2 className="size-4 animate-spin" />}Guardar cambios</Button></div>
      </form>
    </div>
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
      setTimeout(() => setSuccess(false), 3000);
    } catch (err) {
      const resp = err as { response?: { data?: { message?: string } } };
      setError(resp.response?.data?.message ?? 'Error al cambiar la contraseña');
    } finally { setIsLoading(false); }
  };

  return (
    <div className="rounded-lg border border-border bg-card p-6 space-y-4">
      <div><h2 className="text-lg font-semibold">Cambiar Contraseña</h2><p className="text-sm text-muted-foreground">Se requiere la contraseña actual como verificación</p></div>
      {error && <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {success && <div className="rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">Contraseña actualizada correctamente</div>}
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div className="space-y-2"><Label htmlFor="currentPassword">Contraseña actual</Label><div className="relative"><Input id="currentPassword" type={showCurrent ? 'text' : 'password'} placeholder="••••••••" autoComplete="current-password" {...register('currentPassword')} /><button type="button" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground" onClick={() => setShowCurrent(v => !v)} aria-label={showCurrent ? 'Ocultar' : 'Mostrar'}>{showCurrent ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button></div>{fieldErrors.currentPassword && <p className="text-xs text-red-600">{fieldErrors.currentPassword.message}</p>}</div>
        <div className="space-y-2"><Label htmlFor="newPassword">Nueva contraseña</Label><div className="relative"><Input id="newPassword" type={showNew ? 'text' : 'password'} placeholder="••••••••" autoComplete="new-password" {...register('newPassword')} /><button type="button" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground" onClick={() => setShowNew(v => !v)} aria-label={showNew ? 'Ocultar' : 'Mostrar'}>{showNew ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button></div>{fieldErrors.newPassword && <p className="text-xs text-red-600">{fieldErrors.newPassword.message}</p>}</div>
        <ul className="space-y-1">{PASSWORD_RULES.map(r => { const ok = r.test(newPwd); return <li key={r.label} className={cn('flex items-center gap-2 text-xs', ok ? 'text-green-600' : 'text-muted-foreground')}>{ok ? <Check className="size-3" /> : <X className="size-3" />}{r.label}</li>; })}</ul>
        <div className="space-y-2"><Label htmlFor="confirmPassword">Confirmar nueva contraseña</Label><Input id="confirmPassword" type="password" placeholder="••••••••" autoComplete="new-password" {...register('confirmPassword')} />{fieldErrors.confirmPassword && <p className="text-xs text-red-600">{fieldErrors.confirmPassword.message}</p>}</div>
        <div className="flex justify-end"><Button type="submit" disabled={isLoading} className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90">{isLoading && <Loader2 className="size-4 animate-spin" />}Cambiar contraseña</Button></div>
      </form>
    </div>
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
    try { const res = await api.get('/auth/sessions'); setSessions(res.data.data ?? []); }
    catch { setError('Error al cargar las sesiones activas'); }
    finally { setIsLoading(false); }
  }, []);

  useEffect(() => { fetchSessions(); }, [fetchSessions]);

  const revokeSession = async (id: string) => {
    setRevoking(id);
    try { await api.delete(`/auth/sessions/${id}`); setSessions(p => p.filter(s => s.id !== id)); }
    catch { setError('Error al cerrar la sesión'); }
    finally { setRevoking(null); }
  };

  const revokeAll = async () => {
    setRevokingAll(true);
    try { await api.delete('/auth/sessions'); setSessions(p => p.filter(s => s.isCurrent)); }
    catch { setError('Error al cerrar las sesiones'); }
    finally { setRevokingAll(false); }
  };

  const others = sessions.filter(s => !s.isCurrent);

  return (
    <div className="rounded-lg border border-border bg-card p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div><h2 className="text-lg font-semibold">Sesiones Activas</h2><p className="text-sm text-muted-foreground">Dispositivos con sesión iniciada</p></div>
        {others.length > 0 && <Button variant="destructive" size="sm" disabled={revokingAll} onClick={revokeAll}>{revokingAll ? <Loader2 className="size-4 animate-spin" /> : <LogOut className="size-4" />}Cerrar todas las demás</Button>}
      </div>
      {error && <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {isLoading ? <div className="flex justify-center py-8"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div> : sessions.length === 0 ? <p className="py-4 text-center text-sm text-muted-foreground">No se encontraron sesiones activas</p> : (
        <div className="space-y-3">{sessions.map(s => (
          <div key={s.id} className={cn('flex items-center justify-between rounded-lg border p-4', s.isCurrent && 'border-[#E8A838]/50 bg-[#E8A838]/5')}>
            <div className="flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-full bg-muted">{s.device?.toLowerCase().includes('mobile') ? <Smartphone className="size-5 text-muted-foreground" /> : <Monitor className="size-5 text-muted-foreground" />}</div>
              <div>
                <p className="text-sm font-medium text-foreground">{s.browser || 'Navegador desconocido'}{s.isCurrent && <span className="ml-2 rounded-full bg-[#E8A838]/20 px-2 py-0.5 text-xs font-medium text-[#E8A838]">Sesión actual</span>}</p>
                <p className="text-xs text-muted-foreground">{s.device || 'Dispositivo desconocido'} · IP: {s.ipAddress || '—'}</p>
                <p className="text-xs text-muted-foreground">Última actividad: {s.lastActivity ? new Date(s.lastActivity).toLocaleString('es-BO') : '—'}</p>
              </div>
            </div>
            {!s.isCurrent && <Button variant="ghost" size="icon-sm" disabled={revoking === s.id} onClick={() => revokeSession(s.id)} aria-label="Cerrar sesión">{revoking === s.id ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4 text-red-500" />}</Button>}
          </div>
        ))}</div>
      )}
    </div>
  );
}

import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { api } from '@lib/api';
import { hasRole } from '@lib/roles';
import { useAuthStore } from '@stores/authStore';
import { ShieldOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Role } from '../../types/index.js';

/** Página "sin permisos" en español (reemplaza el 403 roto de la página destino). */
export function NoPermission({ message }: { message?: string }) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-6">
      <div className="w-full max-w-md space-y-4 text-center">
        <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-[#1B3A5C]/10">
          <ShieldOff className="size-7 text-[#1B3A5C]" />
        </div>
        <h1 className="text-xl font-semibold text-[var(--ds-fg,#111827)]">No tiene permisos</h1>
        <p className="text-sm text-gray-500">
          {message ??
            'Su rol no tiene acceso a esta sección. Si considera que es un error, contacte al administrador.'}
        </p>
        <Link
          to="/dashboard"
          className="inline-flex h-9 items-center rounded-lg bg-[#1B3A5C] px-4 text-sm font-medium text-white hover:bg-[#1B3A5C]/90"
        >
          Volver al dashboard
        </Link>
      </div>
    </div>
  );
}

/**
 * Guarda de ruta por rol. Solo UX: el backend sigue autorizando cada request.
 * Si el perfil aún no está cargado (login recién hecho), lo pide a /users/me.
 */
export function RoleGuard({
  roles,
  children,
}: {
  roles: readonly Role[];
  children: React.ReactNode;
}) {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (user || failed) return;
    let cancelled = false;
    api
      .get('/users/me')
      .then((r) => {
        if (!cancelled && r.data?.data) setUser(r.data.data);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [user, failed, setUser]);

  if (!user) {
    if (failed)
      return <NoPermission message="No se pudo verificar su perfil. Vuelva a iniciar sesión." />;
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <LoadingSpinner size="lg" />
      </div>
    );
  }
  if (!hasRole(user.role, roles)) return <NoPermission />;
  return <>{children}</>;
}

export default RoleGuard;

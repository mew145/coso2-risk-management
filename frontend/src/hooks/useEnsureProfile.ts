import { api } from '@lib/api';
import { useAuthStore } from '@stores/authStore';
import { useCallback, useEffect, useState } from 'react';

/**
 * Garantiza el perfil (`user`) de una sesión iniciada. Si falta (recarga durante el login
 * o fallo de red en /users/me), lo pide: sin perfil no hay rol y la UI oculta menú y acciones.
 */
export function useEnsureProfile() {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (user || failed) return;
    let cancelled = false;
    api
      .get('/users/me')
      .then((r) => {
        if (cancelled) return;
        if (r.data?.data) setUser(r.data.data);
        else setFailed(true);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [user, failed, setUser]);

  const retry = useCallback(() => setFailed(false), []);

  return { user, failed, retry };
}

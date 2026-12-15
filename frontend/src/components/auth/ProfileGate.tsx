import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { Button } from '@components/ui/button';
import { useEnsureProfile } from '@hooks/useEnsureProfile';
import { useAuthStore } from '@stores/authStore';
import type { ReactNode } from 'react';

/** No muestra la aplicación hasta tener el perfil: evita el menú vacío y los botones ocultos. */
export function ProfileGate({ children }: { children: ReactNode }) {
  const { user, failed, retry } = useEnsureProfile();
  const clearAuth = useAuthStore((s) => s.clearAuth);

  if (user) return <>{children}</>;

  return (
    <div className="flex h-screen items-center justify-center px-6">
      {failed ? (
        <div role="alert" className="max-w-md space-y-4 text-center">
          <h1 className="text-xl font-semibold">No se pudo cargar su perfil</h1>
          <p className="text-sm text-muted-foreground">
            Revise su conexión e intente nuevamente. Si el problema continúa, vuelva a iniciar
            sesión.
          </p>
          <div className="flex justify-center gap-2">
            <Button className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90" onClick={retry}>
              Reintentar
            </Button>
            <Button variant="outline" onClick={clearAuth}>
              Volver a iniciar sesión
            </Button>
          </div>
        </div>
      ) : (
        <LoadingSpinner size="lg" />
      )}
    </div>
  );
}

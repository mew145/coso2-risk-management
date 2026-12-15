import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { api } from '@lib/api';
import { getPostLoginRedirect } from '@lib/redirect';
import { useAuthStore } from '@stores/authStore';
import { useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';

function parseHashTokens(): {
  accessToken: string | null;
  refreshToken: string | null;
  error: string | null;
} {
  const hash = window.location.hash.slice(1); // strip leading '#'
  const params = new URLSearchParams(hash);
  return {
    accessToken: params.get('accessToken'),
    refreshToken: params.get('refreshToken'),
    error: params.get('error'),
  };
}

export default function OAuthCallbackPage() {
  const { setTokens, setUser, clearAuth } = useAuthStore();
  const [error, setError] = useState<string | null>(null);
  // Navegar solo cuando /users/me respondió (evita entrar con user=null → guards/rol vacíos)
  const [ready, setReady] = useState(false);
  const processed = useRef(false);

  useEffect(() => {
    if (processed.current) return;
    processed.current = true;

    const { accessToken, refreshToken, error: errorParam } = parseHashTokens();

    // Also check query params for error fallback from backend redirects
    const searchError = new URLSearchParams(window.location.search).get('error');

    if (errorParam || searchError) {
      setError(decodeURIComponent(errorParam ?? searchError ?? 'Error de autenticación'));
      return;
    }

    if (!accessToken || !refreshToken) {
      setError('No se recibieron los tokens de autenticación');
      return;
    }

    // Clear hash from URL immediately so tokens don't linger in browser history
    history.replaceState(null, '', window.location.pathname + window.location.search);

    setTokens(accessToken, refreshToken);

    api
      .get('/users/me')
      .then((res) => {
        setUser(res.data.data);
        setReady(true);
      })
      .catch(() => {
        clearAuth();
        setError('Error al obtener la información del usuario');
      });
  }, [setTokens, setUser, clearAuth]);

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-6">
        <div className="w-full max-w-md space-y-4 text-center">
          <h1 className="text-2xl font-bold text-foreground">Error de autenticación</h1>
          <p className="text-sm text-muted-foreground">{error}</p>
          <a
            href="/login"
            className="inline-block mt-4 text-sm font-medium text-[#1B3A5C] hover:underline"
          >
            Volver al inicio de sesión
          </a>
        </div>
      </div>
    );
  }

  if (ready) {
    return <Navigate to={getPostLoginRedirect(null, true)} replace />;
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="flex flex-col items-center gap-4">
        <LoadingSpinner size="lg" />
        <p className="text-sm text-muted-foreground">Completando inicio de sesión...</p>
      </div>
    </div>
  );
}

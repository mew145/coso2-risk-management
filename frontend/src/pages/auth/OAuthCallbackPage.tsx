import { useEffect, useRef, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { useAuthStore } from '@stores/authStore';
import { api } from '@lib/api';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';

export default function OAuthCallbackPage() {
  const [searchParams] = useSearchParams();
  const { setTokens, setUser, isAuthenticated } = useAuthStore();
  const [error, setError] = useState<string | null>(null);
  const processed = useRef(false);

  useEffect(() => {
    if (processed.current) return;
    processed.current = true;

    const accessToken = searchParams.get('accessToken');
    const refreshToken = searchParams.get('refreshToken');
    const errorParam = searchParams.get('error');

    if (errorParam) {
      setError(errorParam);
      return;
    }

    if (!accessToken || !refreshToken) {
      setError('No se recibieron los tokens de autenticación');
      return;
    }

    setTokens(accessToken, refreshToken);

    api
      .get('/users/me')
      .then((res) => {
        setUser(res.data.data);
      })
      .catch(() => {
        setError('Error al obtener la información del usuario');
      });
  }, [searchParams, setTokens, setUser]);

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

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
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

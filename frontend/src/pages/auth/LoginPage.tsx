import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import { zodResolver } from '@hookform/resolvers/zod';
import { fromLocationState, getPostLoginRedirect, savePostLoginRedirect } from '@lib/redirect';
import { cn } from '@lib/utils';
import { type LoginInput, loginSchema } from '@lib/validators';
import { useAuthStore } from '@stores/authStore';
import { AlertTriangle, Eye, EyeOff, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation } from 'react-router-dom';

const API_URL = import.meta.env.VITE_API_URL || '/api/v1';

function getOAuthUrl(provider: 'google' | 'microsoft' | 'linkedin') {
  return `${API_URL}/auth/${provider}`;
}

const ERROR_MESSAGES: Record<string, string> = {
  INVALID_CREDENTIALS: 'Credenciales inválidas',
  ACCOUNT_LOCKED: 'Cuenta bloqueada temporalmente. Intente de nuevo en 15 minutos',
  ACCOUNT_DISABLED: 'Su cuenta ha sido desactivada. Contacte al administrador',
  TOO_MANY_REQUESTS: 'Demasiados intentos. Intente de nuevo más tarde',
};

function getErrorCode(error: unknown): string | undefined {
  if (error && typeof error === 'object' && 'response' in error) {
    const resp = error as { response?: { data?: { errors?: { code?: string }[] } } };
    return resp.response?.data?.errors?.[0]?.code;
  }
  return undefined;
}

function getErrorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'response' in error) {
    const resp = error as {
      response?: { data?: { message?: string; errors?: { code?: string }[] } };
    };
    const code = resp.response?.data?.errors?.[0]?.code;
    if (code && ERROR_MESSAGES[code]) return ERROR_MESSAGES[code];
    if (resp.response?.data?.message) return resp.response.data.message;
  }
  return 'Error al iniciar sesión. Intente de nuevo';
}

export default function LoginPage() {
  const { isAuthenticated, login } = useAuthStore();
  const location = useLocation();
  // Deep link: destino original (puesto por ProtectedRoute) para volver tras login
  const from = fromLocationState(location.state);
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [requires2FA, setRequires2FA] = useState(false);
  const [totpCode, setTotpCode] = useState('');
  const [credentials, setCredentials] = useState<{ email: string; password: string } | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors: fieldErrors },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
  });

  if (isAuthenticated) {
    return <Navigate to={getPostLoginRedirect(from, true)} replace />;
  }

  const onSubmit = async (data: LoginInput) => {
    setError(null);
    setIsLoading(true);
    try {
      await login(data.email, data.password);
    } catch (err) {
      const code = getErrorCode(err);
      if (code === 'TOTP_REQUIRED') {
        setCredentials({ email: data.email, password: data.password });
        setRequires2FA(true);
        setError(null);
      } else {
        setError(getErrorMessage(err));
      }
    } finally {
      setIsLoading(false);
    }
  };

  const onSubmit2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!credentials || totpCode.length !== 6) return;
    setError(null);
    setIsLoading(true);
    try {
      await login(credentials.email, credentials.password, totpCode);
    } catch (err) {
      const code = getErrorCode(err);
      if (code === 'TOTP_INVALID') {
        setError('Código 2FA inválido. Intente nuevamente');
      } else {
        setError(getErrorMessage(err));
        setRequires2FA(false);
        setCredentials(null);
      }
      setTotpCode('');
    } finally {
      setIsLoading(false);
    }
  };

  const cancel2FA = () => {
    setRequires2FA(false);
    setCredentials(null);
    setTotpCode('');
    setError(null);
  };

  return (
    <div className="flex min-h-screen">
      {/* ── Left brand panel (limpio: solo marca) ────────────────────── */}
      <section className="login-brand-panel relative hidden flex-col justify-between p-12 text-white md:flex md:w-1/2">
        {/* Top spacer (mantiene logo centrado verticalmente) */}
        <div aria-hidden />

        {/* Logo lockup centrado */}
        <div className="relative z-10 flex flex-col items-center text-center">
          <img
            src="/ISOTIPO-DELTA-NEGRO.svg"
            className="size-[64px]"
            style={{ filter: 'brightness(0) invert(1)' }}
            alt="Delta Consult"
          />
          <div className="brand-wordmark mt-5 text-[40px] leading-none">Delta Consult</div>
          <div className="mt-1 text-[12px] tracking-[0.18em] uppercase text-[#8a99b2]">Ltda.</div>
        </div>

        {/* Footer */}
        <div className="relative z-10 text-center text-[11.5px] tracking-[0.05em] text-[#8a99b2]">
          DELTA CONSULT LTDA. · SISTEMA GERENCIAL · v2.0
        </div>
      </section>

      {/* ── Right form panel ────────────────────────────────────────── */}
      <section className="flex w-full flex-col items-center justify-center bg-white px-6 md:w-1/2 [color-scheme:light]">
        {/* Mobile logo */}
        <div className="mb-8 md:hidden">
          <img src="/ISOTIPO-DELTA-NEGRO.svg" className="size-[42px]" alt="Delta Consult" />
        </div>

        <div className="w-full max-w-[360px] space-y-5">
          <div>
            <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-gray-900">
              Iniciar sesión
            </h2>
            <p className="mt-1.5 text-[13px] text-gray-500">
              Acceda con sus credenciales corporativas.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700"
            >
              {error}
            </div>
          )}

          {requires2FA ? (
            <form onSubmit={onSubmit2FA} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="totp" className="text-[12px] font-medium text-gray-600">
                  Código de autenticación
                </Label>
                <Input
                  id="totp"
                  type="text"
                  inputMode="numeric"
                  placeholder="123456"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  autoFocus
                  className="h-10 text-center text-[16px] tracking-widest tabular-nums transition-shadow focus-visible:border-[#1B3A5C] focus-visible:ring-2 focus-visible:ring-[#1B3A5C]/20"
                />
                <p className="text-[11.5px] text-gray-500">
                  Ingresa el código de 6 dígitos de tu aplicación de autenticación
                </p>
              </div>
              <button
                type="submit"
                disabled={isLoading || totpCode.length !== 6}
                className={cn(
                  'flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#1B3A5C] text-[13px] font-medium text-white transition-opacity',
                  isLoading || totpCode.length !== 6
                    ? 'opacity-70 cursor-not-allowed'
                    : 'hover:opacity-90',
                )}
              >
                {isLoading && <Loader2 className="size-4 animate-spin" />}
                Verificar
              </button>
              <button
                type="button"
                onClick={cancel2FA}
                className="block w-full text-[12px] text-gray-500 hover:text-gray-700"
              >
                Cancelar
              </button>
            </form>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="email" className="text-[12px] font-medium text-gray-600">
                  Correo electrónico
                </Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="usuario@deltaconsult.com"
                  autoComplete="email"
                  autoFocus
                  aria-invalid={!!fieldErrors.email}
                  className="h-10 text-[13px] transition-shadow focus-visible:border-[#1B3A5C] focus-visible:ring-2 focus-visible:ring-[#1B3A5C]/20"
                  {...register('email')}
                />
                {fieldErrors.email && (
                  <p className="text-[11.5px] text-red-600">{fieldErrors.email.message}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password" className="text-[12px] font-medium text-gray-600">
                    Contraseña
                  </Label>
                  <Link
                    to="/forgot-password"
                    className="text-[12px] font-medium text-[#1B3A5C] hover:underline"
                  >
                    ¿Olvidó su contraseña?
                  </Link>
                </div>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="••••••••"
                    autoComplete="current-password"
                    aria-invalid={!!fieldErrors.password}
                    className="h-10 pr-10 text-[13px] transition-shadow focus-visible:border-[#1B3A5C] focus-visible:ring-2 focus-visible:ring-[#1B3A5C]/20"
                    {...register('password')}
                    onKeyUp={(e) => setCapsLock(e.getModifierState('CapsLock'))}
                    onBlur={(e) => {
                      register('password').onBlur(e);
                      setCapsLock(false);
                    }}
                  />
                  <button
                    type="button"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
                {capsLock && (
                  <p className="flex items-center gap-1.5 text-[11.5px] text-amber-600">
                    <AlertTriangle className="size-3.5" />
                    Bloq Mayús está activado
                  </p>
                )}
                {fieldErrors.password && (
                  <p className="text-[11.5px] text-red-600">{fieldErrors.password.message}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className={cn(
                  'flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#1B3A5C] text-[13px] font-medium text-white transition-opacity',
                  isLoading ? 'opacity-70 cursor-not-allowed' : 'hover:opacity-90',
                )}
              >
                {isLoading && <Loader2 className="size-4 animate-spin" />}
                Ingresar
              </button>
            </form>
          )}

          {/* OAuth separator */}
          <div className="flex items-center gap-2.5">
            <div className="h-px flex-1 bg-gray-200" />
            <span className="text-[11.5px] uppercase tracking-[0.05em] text-gray-400">
              o continuar con
            </span>
            <div className="h-px flex-1 bg-gray-200" />
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { provider: 'google', label: 'Google', Icon: GoogleIcon },
                { provider: 'microsoft', label: 'Microsoft', Icon: MicrosoftIcon },
                { provider: 'linkedin', label: 'LinkedIn', Icon: LinkedInIcon },
              ] as const
            ).map(({ provider, label, Icon }) => (
              <a
                key={provider}
                href={getOAuthUrl(provider)}
                onClick={() => {
                  if (from) savePostLoginRedirect(from);
                }}
                className="inline-flex h-[38px] items-center justify-center gap-2 rounded-lg border border-gray-200 bg-white text-[12.5px] font-medium text-gray-700 transition-colors hover:bg-gray-50 hover:border-gray-300"
              >
                <Icon />
                <span className="sr-only sm:not-sr-only">{label}</span>
              </a>
            ))}
          </div>

          <p className="text-center text-[11.5px] text-gray-400">
            Al iniciar sesión, acepta los términos de uso del sistema.
          </p>
        </div>
      </section>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg className="size-3.5" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        fill="#EA4335"
      />
    </svg>
  );
}

function MicrosoftIcon() {
  return (
    <svg className="size-3.5" viewBox="0 0 21 21" aria-hidden="true">
      <rect x="1" y="1" width="9" height="9" fill="#F25022" />
      <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
      <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
      <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
    </svg>
  );
}

function LinkedInIcon() {
  return (
    <svg className="size-3.5" viewBox="0 0 24 24" fill="#0A66C2" aria-hidden="true">
      <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
    </svg>
  );
}

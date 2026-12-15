import { Button } from '@components/ui/button';
import { api } from '@lib/api';
import { Check, Loader2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

type Status = 'loading' | 'success' | 'error' | 'invalid';

export default function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const [status, setStatus] = useState<Status>(token ? 'loading' : 'invalid');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    (async () => {
      try {
        await api.post('/auth/verify-email', { token });
        if (!cancelled) setStatus('success');
      } catch (err) {
        if (cancelled) return;
        const resp = err as { response?: { data?: { message?: string } } };
        setErrorMsg(
          resp.response?.data?.message ??
            'No se pudo verificar el correo. El enlace puede haber expirado',
        );
        setStatus('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (status === 'invalid') {
    return (
      <Centered>
        <IconCircle color="red">
          <X className="size-6 text-red-600" />
        </IconCircle>
        <h1 className="text-2xl font-bold">Enlace inválido</h1>
        <p className="text-sm text-muted-foreground">El enlace de verificación es inválido.</p>
        <Link to="/login">
          <Button size="lg" className="mt-2 w-full bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90">
            Ir al inicio de sesión
          </Button>
        </Link>
      </Centered>
    );
  }

  if (status === 'loading') {
    return (
      <Centered>
        <Loader2 className="mx-auto size-10 animate-spin text-[#1B3A5C]" />
        <h1 className="text-xl font-semibold">Verificando correo electrónico…</h1>
      </Centered>
    );
  }

  if (status === 'success') {
    return (
      <Centered>
        <IconCircle color="green">
          <Check className="size-6 text-green-600" />
        </IconCircle>
        <h1 className="text-2xl font-bold">Correo verificado</h1>
        <p className="text-sm text-muted-foreground">
          Tu correo electrónico fue verificado exitosamente.
        </p>
        <Link to="/login">
          <Button size="lg" className="mt-2 w-full bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90">
            Iniciar sesión
          </Button>
        </Link>
      </Centered>
    );
  }

  return (
    <Centered>
      <IconCircle color="red">
        <X className="size-6 text-red-600" />
      </IconCircle>
      <h1 className="text-2xl font-bold">Verificación fallida</h1>
      <p className="text-sm text-muted-foreground">{errorMsg}</p>
      <Link to="/login">
        <Button size="lg" className="mt-2 w-full bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90">
          Ir al inicio de sesión
        </Button>
      </Link>
    </Centered>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-6">
      <div className="w-full max-w-md space-y-4 text-center">{children}</div>
    </div>
  );
}

function IconCircle({ children, color }: { children: React.ReactNode; color: 'red' | 'green' }) {
  const bg = color === 'green' ? 'bg-green-100' : 'bg-red-100';
  return (
    <div className={`mx-auto flex size-12 items-center justify-center rounded-full ${bg}`}>
      {children}
    </div>
  );
}

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { z } from 'zod';
import { api } from '@lib/api';
import { Button } from '@components/ui/button';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';

const strongPassword = z
  .string()
  .min(8, 'Al menos 8 caracteres')
  .regex(/[A-Z]/, 'Al menos una mayúscula')
  .regex(/[a-z]/, 'Al menos una minúscula')
  .regex(/[0-9]/, 'Al menos un número')
  .regex(/[^A-Za-z0-9]/, 'Al menos un carácter especial');

const acceptSchema = z
  .object({
    newPassword: strongPassword,
    confirmPassword: z.string().min(1, 'Confirme su contraseña'),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: 'Las contraseñas no coinciden',
    path: ['confirmPassword'],
  });

type AcceptInput = z.infer<typeof acceptSchema>;

export default function AcceptInvitePage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get('token') ?? '';

  const [isLoading, setIsLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors: fieldErrors },
  } = useForm<AcceptInput>({ resolver: zodResolver(acceptSchema) });

  if (!token) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-6">
        <div className="w-full max-w-md space-y-4 text-center">
          <h1 className="text-2xl font-bold text-foreground">Enlace inválido</h1>
          <p className="text-sm text-muted-foreground">
            El enlace de invitación no es válido o ha expirado.
          </p>
          <Link to="/login">
            <Button variant="outline" className="mt-2">
              Ir al inicio de sesión
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const onSubmit = async (data: AcceptInput) => {
    setError(null);
    setIsLoading(true);
    try {
      await api.post('/auth/accept-invite', { token, newPassword: data.newPassword });
      setDone(true);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Ocurrió un error al activar la cuenta';
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  };

  if (done) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-6">
        <div className="w-full max-w-md space-y-4 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-green-100">
            <CheckCircle2 className="size-6 text-green-600" />
          </div>
          <h1 className="text-2xl font-bold text-foreground">¡Cuenta activada!</h1>
          <p className="text-sm text-muted-foreground">
            Tu cuenta ha sido activada exitosamente. Ya puedes iniciar sesión.
          </p>
          <Button
            className="mt-2 w-full bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90"
            onClick={() => navigate('/login')}
          >
            Ir al inicio de sesión
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-6">
      <div className="w-full max-w-md space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Activa tu cuenta
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Crea una contraseña segura para acceder al Sistema de Auditoría Delta Consult
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="newPassword">Nueva contraseña</Label>
            <Input
              id="newPassword"
              type="password"
              autoComplete="new-password"
              aria-invalid={!!fieldErrors.newPassword}
              {...register('newPassword')}
            />
            {fieldErrors.newPassword && (
              <p className="text-xs text-red-600">{fieldErrors.newPassword.message}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="confirmPassword">Confirmar contraseña</Label>
            <Input
              id="confirmPassword"
              type="password"
              autoComplete="new-password"
              aria-invalid={!!fieldErrors.confirmPassword}
              {...register('confirmPassword')}
            />
            {fieldErrors.confirmPassword && (
              <p className="text-xs text-red-600">{fieldErrors.confirmPassword.message}</p>
            )}
          </div>

          <ul className="space-y-1 text-xs text-muted-foreground">
            <li>• Al menos 8 caracteres</li>
            <li>• Una letra mayúscula y una minúscula</li>
            <li>• Un número y un carácter especial</li>
          </ul>

          <Button
            type="submit"
            size="lg"
            disabled={isLoading}
            className="w-full bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90"
          >
            {isLoading && <Loader2 className="size-4 animate-spin" />}
            Activar cuenta
          </Button>
        </form>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link } from 'react-router-dom';
import { ArrowLeft, Loader2, Mail } from 'lucide-react';
import { z } from 'zod';
import { api } from '@lib/api';
import { Button } from '@components/ui/button';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';

const forgotSchema = z.object({
  email: z.string().email('Correo electrónico inválido'),
});

type ForgotInput = z.infer<typeof forgotSchema>;

export default function ForgotPasswordPage() {
  const [isLoading, setIsLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors: fieldErrors },
  } = useForm<ForgotInput>({
    resolver: zodResolver(forgotSchema),
  });

  const onSubmit = async (data: ForgotInput) => {
    setError(null);
    setIsLoading(true);
    try {
      await api.post('/auth/forgot-password', { email: data.email });
      setSent(true);
    } catch {
      // Always show success to prevent email enumeration
      setSent(true);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-6">
      <div className="w-full max-w-md space-y-6">
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Volver al inicio de sesión
        </Link>

        {sent ? (
          <div className="space-y-4 text-center">
            <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-green-100">
              <Mail className="size-6 text-green-600" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Revise su correo
            </h1>
            <p className="text-sm text-muted-foreground">
              Si existe una cuenta con ese correo electrónico, recibirá un enlace para restablecer
              su contraseña. El enlace expira en 1 hora.
            </p>
            <Link to="/login">
              <Button variant="outline" size="lg" className="mt-4 w-full">
                Volver al inicio de sesión
              </Button>
            </Link>
          </div>
        ) : (
          <>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-foreground">
                ¿Olvidaste tu contraseña?
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Ingrese su correo electrónico y le enviaremos un enlace para restablecer su
                contraseña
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
                <Label htmlFor="email">Correo electrónico</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="usuario@deltaconsult.com"
                  autoComplete="email"
                  aria-invalid={!!fieldErrors.email}
                  {...register('email')}
                />
                {fieldErrors.email && (
                  <p className="text-xs text-red-600">{fieldErrors.email.message}</p>
                )}
              </div>

              <Button
                type="submit"
                size="lg"
                disabled={isLoading}
                className="w-full bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90"
              >
                {isLoading && <Loader2 className="size-4 animate-spin" />}
                Enviar enlace de restablecimiento
              </Button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

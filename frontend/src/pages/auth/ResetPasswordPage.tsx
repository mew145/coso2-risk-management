import { Button } from '@components/ui/button';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import { zodResolver } from '@hookform/resolvers/zod';
import { api } from '@lib/api';
import { cn } from '@lib/utils';
import { type ResetPasswordInput, resetPasswordSchema } from '@lib/validators';
import { ArrowLeft, Check, Eye, EyeOff, Loader2, X } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router-dom';

const PASSWORD_RULES = [
  { label: 'Mínimo 8 caracteres', test: (v: string) => v.length >= 8 },
  { label: 'Al menos una mayúscula', test: (v: string) => /[A-Z]/.test(v) },
  { label: 'Al menos una minúscula', test: (v: string) => /[a-z]/.test(v) },
  { label: 'Al menos un número', test: (v: string) => /[0-9]/.test(v) },
  { label: 'Al menos un carácter especial', test: (v: string) => /[^A-Za-z0-9]/.test(v) },
];

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors: fieldErrors },
  } = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: '', confirmPassword: '' },
  });

  const passwordValue = watch('password');

  if (!token) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-6">
        <div className="w-full max-w-md space-y-4 text-center">
          <h1 className="text-2xl font-bold text-foreground">Enlace inválido</h1>
          <p className="text-sm text-muted-foreground">
            El enlace de restablecimiento es inválido o ha expirado. Solicite uno nuevo.
          </p>
          <Link to="/forgot-password">
            <Button size="lg" className="mt-4 w-full bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90">
              Solicitar nuevo enlace
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const onSubmit = async (data: ResetPasswordInput) => {
    setError(null);
    setIsLoading(true);
    try {
      await api.post('/auth/reset-password', { token, newPassword: data.password });
      setSuccess(true);
    } catch (err) {
      const resp = err as { response?: { data?: { message?: string } } };
      setError(
        resp.response?.data?.message ??
          'Error al restablecer la contraseña. El enlace puede haber expirado',
      );
    } finally {
      setIsLoading(false);
    }
  };

  if (success) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-6">
        <div className="w-full max-w-md space-y-4 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-green-100">
            <Check className="size-6 text-green-600" />
          </div>
          <h1 className="text-2xl font-bold text-foreground">Contraseña restablecida</h1>
          <p className="text-sm text-muted-foreground">
            Su contraseña ha sido actualizada correctamente. Ya puede iniciar sesión.
          </p>
          <Link to="/login">
            <Button size="lg" className="mt-4 w-full bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90">
              Iniciar sesión
            </Button>
          </Link>
        </div>
      </div>
    );
  }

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

        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Restablecer contraseña
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">Ingrese su nueva contraseña</p>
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
            <Label htmlFor="password">Nueva contraseña</Label>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? 'text' : 'password'}
                placeholder="••••••••"
                autoComplete="new-password"
                aria-invalid={!!fieldErrors.password}
                {...register('password')}
              />
              <button
                type="button"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              >
                {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
            {fieldErrors.password && (
              <p className="text-xs text-red-600">{fieldErrors.password.message}</p>
            )}
          </div>

          {/* Real-time password complexity indicator */}
          <ul className="space-y-1">
            {PASSWORD_RULES.map((rule) => {
              const passed = rule.test(passwordValue);
              return (
                <li
                  key={rule.label}
                  className={cn(
                    'flex items-center gap-2 text-xs',
                    passed ? 'text-green-600' : 'text-muted-foreground',
                  )}
                >
                  {passed ? <Check className="size-3" /> : <X className="size-3" />}
                  {rule.label}
                </li>
              );
            })}
          </ul>

          <div className="space-y-2">
            <Label htmlFor="confirmPassword">Confirmar contraseña</Label>
            <div className="relative">
              <Input
                id="confirmPassword"
                type={showConfirm ? 'text' : 'password'}
                placeholder="••••••••"
                autoComplete="new-password"
                aria-invalid={!!fieldErrors.confirmPassword}
                {...register('confirmPassword')}
              />
              <button
                type="button"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                onClick={() => setShowConfirm((v) => !v)}
                aria-label={showConfirm ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              >
                {showConfirm ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
            {fieldErrors.confirmPassword && (
              <p className="text-xs text-red-600">{fieldErrors.confirmPassword.message}</p>
            )}
          </div>

          <Button
            type="submit"
            size="lg"
            disabled={isLoading}
            className="w-full bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90"
          >
            {isLoading && <Loader2 className="size-4 animate-spin" />}
            Restablecer contraseña
          </Button>
        </form>
      </div>
    </div>
  );
}

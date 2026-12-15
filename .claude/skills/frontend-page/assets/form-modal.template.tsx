// Placeholders:
//   __Resource__         PascalCase singular   (Risk)
//   __resource__         camelCase singular    (risk)
//   __resources__        kebab-case plural URL (risks)
//   __ResourceLabel__    Spanish singular      (Riesgo)
//
// Use this standalone modal only when the form is large (>8 fields) OR is reused across pages.
// For small forms, inline the modal inside the list page (see list-page.template.tsx).
//
// This is a NAMED export (not default) — it's a component, not a route.

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Loader2, X } from 'lucide-react';
import { api } from '@lib/api';
import { Button } from '@components/ui/button';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import type { __Resource__ } from '../../types/index.js';

// CUSTOMIZE: match backend Create__Resource__Dto exactly.
export const __resource__FormSchema = z.object({
  name: z.string().min(2, 'Mínimo 2 caracteres').max(255),
  // Add remaining fields here...
});
export type __Resource__FormInput = z.infer<typeof __resource__FormSchema>;

interface Props {
  item?: __Resource__;
  onClose: () => void;
  onSuccess: () => void;
}

export function __Resource__FormModal({ item, onClose, onSuccess }: Props) {
  const isEdit = !!item;
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<__Resource__FormInput>({
    resolver: zodResolver(__resource__FormSchema),
    // CUSTOMIZE: map every editable field from item → defaultValues
    defaultValues: item ? { name: item.name } : {},
  });

  const onSubmit = async (dto: __Resource__FormInput) => {
    setSubmitting(true);
    setApiError(null);
    try {
      if (isEdit) {
        await api.put(`/__resources__/${item.id}`, dto);
      } else {
        await api.post('/__resources__', dto);
      }
      onSuccess();
    } catch (e: unknown) {
      setApiError(
        (e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'Error al guardar',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border bg-card p-6 shadow-lg">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">
            {isEdit ? 'Editar __ResourceLabel__' : 'Nuevo __ResourceLabel__'}
          </h2>
          <button onClick={onClose} aria-label="Cerrar">
            <X className="size-5" />
          </button>
        </div>

        {apiError && <ErrorMessage message={apiError} className="mb-4" />}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {/* CUSTOMIZE: one <div> per field. Use grid for side-by-side pairs. */}
          <div>
            <Label htmlFor="name">Nombre *</Label>
            <Input id="name" {...register('name')} className="mt-1" />
            {errors.name && <p className="mt-1 text-xs text-red-600">{errors.name.message}</p>}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={submitting}
              className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90"
            >
              {submitting && <Loader2 className="size-4 animate-spin" />}
              {isEdit ? 'Guardar' : 'Crear'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

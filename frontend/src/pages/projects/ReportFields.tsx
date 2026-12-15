import { Plus, X } from 'lucide-react';
import type { CategoriaObjetivo } from '../../types/index.js';

/** §7.2.1 b) — categorías de objetivos examinadas */
export const CATEGORIA_LABELS: Record<CategoriaObjetivo, string> = {
  OPERACIONES: 'Operaciones',
  INFORMACION: 'Información',
  CUMPLIMIENTO: 'Cumplimiento',
};

export const ALL_CATEGORIAS: CategoriaObjetivo[] = ['OPERACIONES', 'INFORMACION', 'CUMPLIMIENTO'];

/** Valores editables del encabezado del informe (G/CE-018 v2 §7.2.1). */
export interface ReportFieldsValue {
  fechaCorte: string; // yyyy-mm-dd o ''
  origenOrden: string;
  categoriasObjetivos: CategoriaObjetivo[];
  informesResponsabilidad: string[];
}

export function reportFieldsFrom(
  p?: {
    fechaCorte?: string | null;
    origenOrden?: string | null;
    categoriasObjetivos?: CategoriaObjetivo[];
    informesResponsabilidad?: string[];
  } | null,
): ReportFieldsValue {
  return {
    fechaCorte: p?.fechaCorte ? p.fechaCorte.slice(0, 10) : '',
    origenOrden: p?.origenOrden ?? '',
    categoriasObjetivos: p?.categoriasObjetivos ?? [],
    informesResponsabilidad: p?.informesResponsabilidad ?? [],
  };
}

/** Payload para POST/PUT /projects (null limpia el campo). */
export function reportFieldsPayload(v: ReportFieldsValue) {
  return {
    fechaCorte: v.fechaCorte ? new Date(`${v.fechaCorte}T00:00:00`).toISOString() : null,
    origenOrden: v.origenOrden.trim() || null,
    categoriasObjetivos: v.categoriasObjetivos,
    informesResponsabilidad: v.informesResponsabilidad.map((s) => s.trim()).filter(Boolean),
  };
}

const inputCls =
  'w-full rounded-lg border bg-card px-3 py-2 text-[13px] text-[var(--ds-fg)] outline-none focus:ring-2 focus:ring-[#1B3A5C] disabled:opacity-70';

export function ReportFieldsEditor({
  value,
  onChange,
  disabled = false,
  idPrefix = 'rf',
}: {
  value: ReportFieldsValue;
  onChange: (v: ReportFieldsValue) => void;
  disabled?: boolean;
  idPrefix?: string;
}) {
  const set = (patch: Partial<ReportFieldsValue>) => onChange({ ...value, ...patch });
  const toggleCat = (c: CategoriaObjetivo) =>
    set({
      categoriasObjetivos: value.categoriasObjetivos.includes(c)
        ? value.categoriasObjetivos.filter((x) => x !== c)
        : [...value.categoriasObjetivos, c],
    });

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor={`${idPrefix}-fc`}
            className="mb-1 block text-[12px] font-medium text-[var(--ds-fg-muted)]"
          >
            Fecha de corte
          </label>
          <input
            id={`${idPrefix}-fc`}
            type="date"
            value={value.fechaCorte}
            disabled={disabled}
            onChange={(e) => set({ fechaCorte: e.target.value })}
            className={inputCls}
            style={{ borderColor: 'var(--ds-border)' }}
          />
        </div>
        <div>
          <label
            htmlFor={`${idPrefix}-oo`}
            className="mb-1 block text-[12px] font-medium text-[var(--ds-fg-muted)]"
          >
            Origen de la orden de trabajo
          </label>
          <input
            id={`${idPrefix}-oo`}
            value={value.origenOrden}
            disabled={disabled}
            maxLength={1000}
            placeholder="Ej.: POA 2026, solicitud de la MAE…"
            onChange={(e) => set({ origenOrden: e.target.value })}
            className={inputCls}
            style={{ borderColor: 'var(--ds-border)' }}
          />
        </div>
      </div>

      <fieldset>
        <legend className="mb-1 text-[12px] font-medium text-[var(--ds-fg-muted)]">
          Categorías de objetivos examinadas
        </legend>
        <div className="flex flex-wrap gap-3">
          {ALL_CATEGORIAS.map((c) => (
            <label key={c} className="flex cursor-pointer items-center gap-1.5 text-[13px]">
              <input
                type="checkbox"
                checked={value.categoriasObjetivos.includes(c)}
                disabled={disabled}
                onChange={() => toggleCat(c)}
                className="size-4 accent-[#1B3A5C]"
              />
              {CATEGORIA_LABELS[c]}
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <div className="mb-1 flex items-center justify-between">
          <span className="text-[12px] font-medium text-[var(--ds-fg-muted)]">
            Informes de responsabilidad emitidos
          </span>
          {!disabled && (
            <button
              type="button"
              onClick={() =>
                set({ informesResponsabilidad: [...value.informesResponsabilidad, ''] })
              }
              className="flex items-center gap-1 text-[12px] font-medium text-[#1B3A5C] hover:underline dark:text-[#E8A838]"
            >
              <Plus className="size-3.5" /> Agregar
            </button>
          )}
        </div>
        {value.informesResponsabilidad.length === 0 ? (
          <p className="text-[12px] text-[var(--ds-fg-muted)]">Ninguno registrado.</p>
        ) : (
          <ul className="space-y-2">
            {value.informesResponsabilidad.map((s, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: Lista editable de strings sin id; una key por contenido remontaría el input en cada tecla
              <li key={i} className="flex gap-2">
                <input
                  aria-label={`Informe de responsabilidad ${i + 1}`}
                  value={s}
                  disabled={disabled}
                  maxLength={500}
                  onChange={(e) =>
                    set({
                      informesResponsabilidad: value.informesResponsabilidad.map((x, idx) =>
                        idx === i ? e.target.value : x,
                      ),
                    })
                  }
                  className={inputCls}
                  style={{ borderColor: 'var(--ds-border)' }}
                />
                {!disabled && (
                  <button
                    type="button"
                    aria-label="Quitar"
                    onClick={() =>
                      set({
                        informesResponsabilidad: value.informesResponsabilidad.filter(
                          (_, idx) => idx !== i,
                        ),
                      })
                    }
                    className="rounded-md p-1.5 text-[var(--ds-fg-muted)] hover:text-red-600"
                  >
                    <X className="size-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

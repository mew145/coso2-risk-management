// Etiquetas oficiales G/CE-018 v2 compartidas por las páginas CGR (deficiencias / muestreo).
import { useAuthStore } from '@stores/authStore';

export type DeficiencyType =
  | 'CONTROL_INEXISTENTE'
  | 'CONTROL_NO_DISENADO'
  | 'CONTROL_MAL_APLICADO'
  | 'NINGUNA';
export type Significatividad = 'MUY_SIGNIFICATIVAS' | 'SIGNIFICATIVAS' | 'NO_SIGNIFICATIVAS';

/** Tabla Nº 5 (p. 78) */
export const TIPO_DEFICIENCIA_LABEL: Record<DeficiencyType, string> = {
  CONTROL_INEXISTENTE: 'Control inexistente',
  CONTROL_NO_DISENADO: 'Control no diseñado',
  CONTROL_MAL_APLICADO: 'Control no aplicado o mal aplicado',
  NINGUNA: 'Ninguna',
};

/** Tabla Nº 6 (p. 78) */
export const SIG_META: Record<Significatividad, { label: string; bg: string; color: string }> = {
  MUY_SIGNIFICATIVAS: {
    label: 'Muy significativa',
    bg: 'rgb(239 68 68 / 0.12)',
    color: 'var(--color-status-red)',
  },
  SIGNIFICATIVAS: {
    label: 'Significativa',
    bg: 'rgb(245 158 11 / 0.14)',
    color: 'var(--color-status-yellow)',
  },
  NO_SIGNIFICATIVAS: {
    label: 'No significativa',
    bg: 'rgb(16 185 129 / 0.12)',
    color: 'var(--color-status-green)',
  },
};

export const SAMPLING_TYPE_LABEL: Record<string, string> = {
  CRITERIO: 'A criterio del auditor (§6.4.1)',
  ESTADISTICO: 'Estadístico de atributos (§6.4.2)',
};

export function formCodeBase(code: string | null | undefined): string {
  return (code ?? '').replace(/-CE18$/i, '');
}

/** Rol del usuario autenticado (para ocultar acciones que el backend rechazaría). */
export function useRole(): string | null {
  return useAuthStore((s) => s.user?.role ?? null) as string | null;
}

export function hasRole(role: string | null, ...allowed: string[]): boolean {
  return !!role && allowed.includes(role);
}

export function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function fmtPct(v: unknown): string {
  const n = numOrNull(v);
  return n === null ? '—' : `${n.toLocaleString('es-BO', { maximumFractionDigits: 2 })}%`;
}

export function fmtDate(v: string | null | undefined): string {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('es-BO', { timeZone: 'UTC' });
}

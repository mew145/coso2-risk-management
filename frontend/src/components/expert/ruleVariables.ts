// Variables simbólicas de la base de conocimiento G/CE-018 (backend: engine/knowledge-base/gce018.ts → VAR).
// El motor las resuelve en tiempo de inferencia; en el editor de reglas se ofrecen junto a los factores.

import type { RuleNode } from './RuleNodeEditor';

export const SYMBOLIC_VARS = [
  {
    id: 'SELF',
    label: 'CPO del componente',
    desc: 'CPO del componente que se infiere (o del factor, en recomendaciones de factor)',
  },
  {
    id: 'AMBIENTE_CONTROL',
    label: 'CPO del Ambiente de Control',
    desc: 'F-6209 de la misma instancia o, si no, del proyecto (G/CE-018 p. 53)',
  },
  {
    id: 'PCI',
    label: 'CPO del PCI / formulario',
    desc: 'CPO agregado con Factor de Corrección (solo reglas de alcance PCI y recomendaciones globales)',
  },
  {
    id: 'ALGUN_COMPONENTE',
    label: 'Algún componente',
    desc: 'Máx. pertenencia entre las salidas por componente (solo alcance PCI)',
  },
  {
    id: 'COMPONENTE',
    label: 'Nivel del componente del factor',
    desc: 'Salida inferida del componente al que pertenece el factor (solo recomendaciones de factor)',
  },
] as const;

export type SymbolicVarId = (typeof SYMBOLIC_VARS)[number]['id'];

const SYMBOLIC_LABEL: Record<string, string> = Object.fromEntries(
  SYMBOLIC_VARS.map((v) => [v.id, v.label]),
);

export function isSymbolicVar(id: string): id is SymbolicVarId {
  return id in SYMBOLIC_LABEL;
}

/** Etiqueta legible de una variable del antecedente (variable simbólica, factor o id desconocido). */
export function variableLabel(
  id: string,
  factors: { id: string; name: string; code?: string | null }[] = [],
): string {
  if (SYMBOLIC_LABEL[id]) return SYMBOLIC_LABEL[id]!;
  const f = factors.find((ff) => ff.id === id);
  if (f) return f.code ? `${f.code} · ${f.name}` : f.name;
  return /^[0-9a-f-]{36}$/i.test(id) ? `factor ${id.slice(0, 8)}…` : id || '(sin variable)';
}

const NIVEL_CGR: Record<string, string> = {
  Deficiente: 'Ineficaz',
  Aceptable: 'Eficaz con salvedades',
  Satisfactorio: 'Eficaz',
};
export const nivelLabel = (l: string) => NIVEL_CGR[l] ?? l;

/** Texto SI … del antecedente. */
export function renderAntecedent(
  node: RuleNode | null | undefined,
  factors: { id: string; name: string; code?: string | null }[] = [],
): string {
  if (!node) return '(vacío)';
  if (Array.isArray(node)) {
    // Formato legacy: [{ factorId, linguisticValue }]
    return (node as { factorId: string; linguisticValue: string }[])
      .map((t) => `${variableLabel(t.factorId, factors)} es ${nivelLabel(t.linguisticValue)}`)
      .join(' Y ');
  }
  switch (node.type) {
    case 'TERM':
      return `${variableLabel(node.factorId, factors)} es ${node.hedge ? `${node.hedge} ` : ''}${nivelLabel(node.linguisticValue)}`;
    case 'AND':
    case 'OR': {
      const parts = (node.children ?? []).map((c) => renderAntecedent(c, factors));
      return parts.length === 1
        ? parts[0]!
        : `(${parts.join(node.type === 'AND' ? ' Y ' : ' O ')})`;
    }
    case 'NOT':
      return `NO ${renderAntecedent(node.child, factors)}`;
    default:
      return '?';
  }
}

/** Valida el árbol antes de enviarlo: sin grupos vacíos ni términos sin variable. null = válido. */
export function validateRuleNode(node: RuleNode): string | null {
  switch (node.type) {
    case 'TERM':
      return node.factorId ? null : 'Hay un término sin factor o variable seleccionada.';
    case 'AND':
    case 'OR':
      if (node.children.length === 0) return `Un grupo ${node.type} no puede estar vacío.`;
      for (const c of node.children) {
        const e = validateRuleNode(c);
        if (e) return e;
      }
      return null;
    case 'NOT':
      return validateRuleNode(node.child);
  }
}

/** Mensaje del backend (AppError / VALIDATION_ERROR) o un fallback. */
export function apiErrorMessage(err: unknown, fallback: string): string {
  const data = (
    err as { response?: { data?: { message?: string; errors?: { message?: string }[] } } }
  )?.response?.data;
  const detalle = data?.errors
    ?.map((e) => e.message)
    .filter(Boolean)
    .join(' · ');
  return [data?.message, detalle].filter(Boolean).join(': ') || fallback;
}

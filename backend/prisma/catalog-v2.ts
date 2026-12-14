// Carga NO destructiva de los cuestionarios G/CE-018 v2 (F-6209..F-6213) desde
// prisma/canonical-structure-v2.json. Lo usan prisma/seed.ts y scripts/load-catalog-v2.ts.
//
// - Plantillas anteriores (CE/18, escala 0-5) con el mismo formCode se renombran a
//   "<code>-CE18" e isActive=false. Sus instancias y respuestas se conservan intactas.
// - Cada control numerado (1.1, 1.2…) es una MainQuestion calificable 0/1 (§5.16.2 f).
//   Los títulos ("1. Título") solo agrupan: se guardan en MainQuestion.seccion (no ponderan).
// - Grupos (factor / subcomponente / sistema) → Factor (árbol por parentId) con
//   optimalScore = óptimo impreso e influence = FC impreso.
// - Si TODOS los grupos de primer nivel de un formulario tienen subgrupos, cada uno es un
//   subcomponente → un CosoComponent por subcomponente (el agregado de la instancia es el
//   componente CGR, con FC entre subcomponentes). Si no, un único CosoComponent.
// - Umbral binario 1 en FuzzyEngineConfig (calificación 0/1).

import type { PrismaClient } from '../src/generated/prisma/client.js';

export interface ControlV2 { numero: string; texto: string }
export interface TituloV2 { numero: string; titulo: string; controles: ControlV2[] }
export interface GrupoV2 {
  order: number;
  code?: string | null;
  name: string;
  optimo: number;
  fc?: number | null;
  grupos?: GrupoV2[];
  titulos?: TituloV2[];
  pagina?: number;
}
export interface FormularioV2 { code: string; component: string; optimoComponente: number; grupos: GrupoV2[] }
export interface CatalogoV2 { version: string; fuente?: string; formularios: FormularioV2[] }

export interface LoadCatalogResult {
  formulario: string;
  accion: 'CREADO' | 'YA_EXISTIA';
  legacyRenombrado: string | null;
  componentes: number;
  factores: number;
  controles: number;
}

const DESCRIPCIONES: Record<string, string> = {
  'F-6209': 'Cuestionario para evaluar el componente Ambiente de Control (G/CE-018 v2)',
  'F-6210': 'Cuestionario para evaluar el componente Evaluación de Riesgos (G/CE-018 v2)',
  'F-6211': 'Cuestionario para evaluar el componente Actividades de Control (G/CE-018 v2)',
  'F-6212': 'Cuestionario para evaluar el componente Información y Comunicación (G/CE-018 v2)',
  'F-6213': 'Cuestionario para evaluar el componente Supervisión (G/CE-018 v2)',
};

export async function loadCatalogV2(prisma: PrismaClient, catalogo: CatalogoV2): Promise<LoadCatalogResult[]> {
  const results: LoadCatalogResult[] = [];

  for (const form of catalogo.formularios) {
    const res = await prisma.$transaction(async (tx) => {
      const existing = await tx.questionnaireTemplate.findUnique({
        where: { formCode: form.code },
        select: { id: true, escala: true, name: true },
      });

      let legacyRenombrado: string | null = null;
      if (existing && existing.escala === 'BINARIA') {
        const comps = await tx.cosoComponent.count({ where: { templateId: existing.id } });
        const controles = await tx.mainQuestion.count({ where: { factor: { component: { templateId: existing.id } } } });
        const factores = await tx.factor.count({ where: { component: { templateId: existing.id } } });
        return { formulario: form.code, accion: 'YA_EXISTIA' as const, legacyRenombrado, componentes: comps, factores, controles };
      }
      if (existing) {
        legacyRenombrado = `${form.code}-CE18`;
        await tx.questionnaireTemplate.update({
          where: { id: existing.id },
          data: {
            formCode: legacyRenombrado,
            name: `${existing.name} (CE/18 anterior)`,
            isActive: false,
          },
        });
      }

      const template = await tx.questionnaireTemplate.create({
        data: {
          formCode: form.code,
          name: form.component,
          description: DESCRIPCIONES[form.code] ?? form.component,
          escala: 'BINARIA',
          version: catalogo.version,
          isActive: true,
        },
      });

      let factores = 0;
      let controles = 0;

      const crearArbol = async (node: GrupoV2, componentId: string, parentId: string | null): Promise<void> => {
        const factor = await tx.factor.create({
          data: {
            name: node.name,
            code: node.code ?? null,
            optimalScore: node.optimo,
            influence: node.fc ?? 0,
            orderIndex: node.order,
            componentId,
            parentId,
          },
        });
        factores++;
        if (node.grupos && node.grupos.length > 0) {
          for (const child of node.grupos) await crearArbol(child, componentId, factor.id);
          return;
        }
        let idx = 0;
        for (const t of node.titulos ?? []) {
          for (const c of t.controles) {
            await tx.mainQuestion.create({
              data: {
                text: c.texto,
                orderIndex: ++idx,
                numero: c.numero,
                seccion: `${t.numero}. ${t.titulo}`,
                factorId: factor.id,
              },
            });
            controles++;
          }
        }
      };

      const subcomponentes = form.grupos.length > 0 && form.grupos.every((g) => (g.grupos?.length ?? 0) > 0);
      const componentIds: string[] = [];
      if (subcomponentes) {
        for (const g of form.grupos) {
          const comp = await tx.cosoComponent.create({ data: { name: g.name, orderIndex: g.order, templateId: template.id } });
          componentIds.push(comp.id);
          for (const child of g.grupos!) await crearArbol(child, comp.id, null);
        }
      } else {
        const comp = await tx.cosoComponent.create({ data: { name: form.component, orderIndex: 1, templateId: template.id } });
        componentIds.push(comp.id);
        for (const g of form.grupos) await crearArbol(g, comp.id, null);
      }

      for (const componentId of componentIds) {
        await tx.fuzzyEngineConfig.create({
          data: { componentId, tNorm: 'min', tConorm: 'max', defuzzMethod: 'centroid', aggregationOperator: 'owa', cgrBinaryThreshold: 1 },
        });
      }

      if (controles !== form.optimoComponente) {
        throw new Error(`${form.code}: ${controles} controles cargados ≠ óptimo del componente ${form.optimoComponente}`);
      }

      return { formulario: form.code, accion: 'CREADO' as const, legacyRenombrado, componentes: componentIds.length, factores, controles };
    }, { timeout: 120_000 });
    results.push(res);
  }
  return results;
}

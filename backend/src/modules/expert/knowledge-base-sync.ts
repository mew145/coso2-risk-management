// Sincronización NO destructiva de la base de conocimiento G/CE-018 con la BD y
// re-diagnóstico ordenado. Lo usan prisma/seed.ts, scripts/load-catalog-v2.ts y scripts/sync-gce018.ts.
//
// Respeta los ajustes del ADMIN:
//   - FuzzyRule.adminOverride = true  → la regla no se pisa (ni se desactiva si está retirada).
//   - MFs (factor / salida) y reglas de recomendación no tienen columna de override: se consideran
//     ajustadas por el ADMIN si existe un AuditLog CREATE/UPDATE/DELETE del módulo expert-admin sobre
//     esa fila (el panel de administración siempre audita sus mutaciones).
// Cada sincronización deja UNA fila de AuditLog (entityType 'KnowledgeBase') con el resumen de cambios.

import type { PrismaClient } from '../../generated/prisma/client.js';
import { writeAuditLog } from '../../shared/utils/audit.js';
import {
  KB_VERSION,
  MF_TABLA4,
  REGLAS_GCE018,
  REGLAS_RETIRADAS,
  RECOMENDACIONES_GCE018,
} from './engine/knowledge-base/gce018.js';

export interface SyncKnowledgeBaseResult {
  kbVersion: string;
  /** MFs de factor esperadas (hojas × 3) */
  factorMFs: number;
  /** MFs de salida esperadas (componentes × 3) */
  outputMFs: number;
  legacyDesactivadas: number;
  reglas: number;
  recomendaciones: number;
  cambios: {
    mfFactorCreadas: number;
    mfFactorActualizadas: number;
    mfSalidaCreadas: number;
    mfSalidaActualizadas: number;
    reglasCreadas: string[];
    reglasActualizadas: string[];
    reglasRetiradasDesactivadas: string[];
    recomendacionesCreadas: string[];
    recomendacionesActualizadas: string[];
  };
  /** Elementos ajustados por el ADMIN que la sincronización NO pisó */
  respetadas: {
    reglas: string[];
    recomendaciones: string[];
    mfFactor: number;
    mfSalida: number;
  };
}

export interface SyncKnowledgeBaseOptions {
  /** Usuario que firma el AuditLog; por defecto, el primer ADMIN activo. */
  userId?: string;
}

type Json = unknown;
const same = (a: Json, b: Json) => JSON.stringify(a) === JSON.stringify(b);
const LEVELS = ['Deficiente', 'Aceptable', 'Satisfactorio'] as const;

/**
 * Upsert de MFs (Tabla Nº 4), reglas (por `code`) y recomendaciones (por `name`).
 * Las reglas de identidad legacy (formato array, sin `code`) se desactivan, no se borran.
 * No toca respuestas, instancias, proyectos ni diagnósticos.
 */
export async function syncKnowledgeBase(prisma: PrismaClient, opts: SyncKnowledgeBaseOptions = {}): Promise<SyncKnowledgeBaseResult> {
  const mfDefs = LEVELS.map((name) => ({ name, type: MF_TABLA4[name].type, parameters: MF_TABLA4[name].params }));
  const kbCodes = REGLAS_GCE018.map((r) => r.code);
  const retiredCodes = REGLAS_RETIRADAS.map((r) => r.code);
  const recNames = RECOMENDACIONES_GCE018.map((r) => r.name);

  // ── Prefetch (sin N+1) ──
  const [allFactors, components, existingFactorMFs, existingOutputMFs, codedRules, legacy, existingRecs, adminEdits] = await Promise.all([
    prisma.factor.findMany({ select: { id: true, children: { select: { id: true }, take: 1 } } }),
    prisma.cosoComponent.findMany({ select: { id: true } }),
    prisma.membershipFunctionConfig.findMany({ where: { name: { in: [...LEVELS] } }, select: { id: true, factorId: true, name: true, type: true, parameters: true } }),
    prisma.componentOutputMF.findMany({ where: { name: { in: [...LEVELS] } }, select: { id: true, componentId: true, name: true, type: true, parameters: true } }),
    prisma.fuzzyRule.findMany({
      where: { code: { in: [...kbCodes, ...retiredCodes] } },
      select: { id: true, code: true, componentId: true, scope: true, source: true, antecedents: true, consequent: true, weight: true, isActive: true, adminOverride: true },
    }),
    prisma.fuzzyRule.findMany({ where: { code: null, isActive: true }, select: { id: true, antecedents: true } }),
    prisma.recommendationRule.findMany({
      where: { name: { in: recNames } },
      select: { id: true, name: true, scope: true, scopeId: true, antecedents: true, templateEs: true, severity: true, minMu: true, source: true, isActive: true },
    }),
    prisma.auditLog.findMany({
      where: {
        entityType: { in: ['MembershipFunctionConfig', 'ComponentOutputMF', 'RecommendationRule'] },
        action: { in: ['CREATE', 'UPDATE', 'DELETE'] },
      },
      select: { entityType: true, entityId: true },
      distinct: ['entityType', 'entityId'],
    }),
  ]);
  const editadoPorAdmin = new Set(adminEdits.map((a) => `${a.entityType}:${a.entityId}`));

  const res: SyncKnowledgeBaseResult = {
    kbVersion: KB_VERSION,
    factorMFs: 0,
    outputMFs: 0,
    legacyDesactivadas: 0,
    reglas: REGLAS_GCE018.length,
    recomendaciones: RECOMENDACIONES_GCE018.length,
    cambios: {
      mfFactorCreadas: 0,
      mfFactorActualizadas: 0,
      mfSalidaCreadas: 0,
      mfSalidaActualizadas: 0,
      reglasCreadas: [],
      reglasActualizadas: [],
      reglasRetiradasDesactivadas: [],
      recomendacionesCreadas: [],
      recomendacionesActualizadas: [],
    },
    respetadas: { reglas: [], recomendaciones: [], mfFactor: 0, mfSalida: 0 },
  };

  // ── 1. MFs por factor hoja ──
  const leaves = allFactors.filter((f) => f.children.length === 0);
  const factorMFByKey = new Map(existingFactorMFs.map((m) => [`${m.factorId}|${m.name}`, m]));
  const factorMFCreate: { factorId: string; name: string; type: string; parameters: number[] }[] = [];
  const factorMFUpdate: { id: string; type: string; parameters: number[] }[] = [];
  for (const f of leaves) {
    for (const mf of mfDefs) {
      res.factorMFs++;
      const ex = factorMFByKey.get(`${f.id}|${mf.name}`);
      if (!ex) { factorMFCreate.push({ factorId: f.id, ...mf }); continue; }
      if (ex.type === mf.type && same(ex.parameters, mf.parameters)) continue;
      if (editadoPorAdmin.has(`MembershipFunctionConfig:${ex.id}`)) { res.respetadas.mfFactor++; continue; }
      factorMFUpdate.push({ id: ex.id, type: mf.type, parameters: mf.parameters });
    }
  }

  // ── 2. MFs de salida por componente ──
  const outMFByKey = new Map(existingOutputMFs.map((m) => [`${m.componentId}|${m.name}`, m]));
  const outMFCreate: { componentId: string; name: string; type: string; parameters: number[] }[] = [];
  const outMFUpdate: { id: string; type: string; parameters: number[] }[] = [];
  for (const c of components) {
    for (const mf of mfDefs) {
      res.outputMFs++;
      const ex = outMFByKey.get(`${c.id}|${mf.name}`);
      if (!ex) { outMFCreate.push({ componentId: c.id, ...mf }); continue; }
      if (ex.type === mf.type && same(ex.parameters, mf.parameters)) continue;
      if (editadoPorAdmin.has(`ComponentOutputMF:${ex.id}`)) { res.respetadas.mfSalida++; continue; }
      outMFUpdate.push({ id: ex.id, type: mf.type, parameters: mf.parameters });
    }
  }

  // ── 3. Reglas de inferencia ──
  const legacyIds = legacy.filter((r) => Array.isArray(r.antecedents)).map((r) => r.id);
  res.legacyDesactivadas = legacyIds.length;
  const ruleByCode = new Map(codedRules.map((r) => [r.code!, r]));
  const ruleCreate: { code: string; data: Record<string, unknown> }[] = [];
  const ruleUpdate: { id: string; code: string; data: Record<string, unknown> }[] = [];
  for (const r of REGLAS_GCE018) {
    const data = {
      componentId: null,
      scope: r.scope,
      source: r.source,
      antecedents: r.antecedent as object,
      consequent: { linguisticValue: r.consequent },
      weight: r.weight,
      isActive: true,
    };
    const ex = ruleByCode.get(r.code);
    if (!ex) { ruleCreate.push({ code: r.code, data }); continue; }
    if (ex.adminOverride) { res.respetadas.reglas.push(r.code); continue; }
    const igual = ex.componentId === null && ex.scope === data.scope && ex.source === data.source
      && same(ex.antecedents, data.antecedents) && same(ex.consequent, data.consequent) && ex.weight === data.weight && ex.isActive;
    if (!igual) ruleUpdate.push({ id: ex.id, code: r.code, data });
  }
  // Reglas retiradas por contradecir la guía → desactivar (se conservan para la traza histórica)
  const retiredToDeactivate: string[] = [];
  for (const code of retiredCodes) {
    const ex = ruleByCode.get(code);
    if (!ex || !ex.isActive) continue;
    if (ex.adminOverride) { res.respetadas.reglas.push(code); continue; }
    retiredToDeactivate.push(code);
  }

  // ── 4. Reglas de recomendación ──
  const recByName = new Map(existingRecs.map((r) => [r.name, r]));
  const recCreate: Record<string, unknown>[] = [];
  const recUpdate: { id: string; name: string; data: Record<string, unknown> }[] = [];
  for (const rec of RECOMENDACIONES_GCE018) {
    const data = {
      scope: rec.scope,
      scopeId: null,
      antecedents: rec.antecedent as object,
      templateEs: rec.templateEs,
      severity: rec.severity,
      minMu: rec.minMu,
      source: rec.source,
      isActive: true,
    };
    const ex = recByName.get(rec.name);
    if (!ex) { recCreate.push({ name: rec.name, ...data }); continue; }
    const igual = ex.scope === data.scope && ex.scopeId === null && same(ex.antecedents, data.antecedents)
      && ex.templateEs === data.templateEs && ex.severity === data.severity && ex.minMu === data.minMu
      && ex.source === data.source && ex.isActive;
    if (igual) continue;
    if (editadoPorAdmin.has(`RecommendationRule:${ex.id}`)) { res.respetadas.recomendaciones.push(rec.name); continue; }
    recUpdate.push({ id: ex.id, name: rec.name, data });
  }

  res.cambios.mfFactorCreadas = factorMFCreate.length;
  res.cambios.mfFactorActualizadas = factorMFUpdate.length;
  res.cambios.mfSalidaCreadas = outMFCreate.length;
  res.cambios.mfSalidaActualizadas = outMFUpdate.length;
  res.cambios.reglasCreadas = ruleCreate.map((r) => r.code);
  res.cambios.reglasActualizadas = ruleUpdate.map((r) => r.code);
  res.cambios.reglasRetiradasDesactivadas = retiredToDeactivate;
  res.cambios.recomendacionesCreadas = recCreate.map((r) => r['name'] as string);
  res.cambios.recomendacionesActualizadas = recUpdate.map((r) => r.name);

  // Actor del AuditLog: el indicado o el primer ADMIN activo
  const userId = opts.userId ?? (await prisma.user.findFirst({
    where: { role: 'ADMIN', isActive: true, deletedAt: null },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  }))?.id;

  // ── Escritura atómica: cambios de la base de conocimiento + AuditLog (una fila por sincronización) ──
  await prisma.$transaction(async (tx) => {
    if (factorMFCreate.length) await tx.membershipFunctionConfig.createMany({ data: factorMFCreate });
    for (const u of factorMFUpdate) await tx.membershipFunctionConfig.update({ where: { id: u.id }, data: { type: u.type, parameters: u.parameters } });
    if (outMFCreate.length) await tx.componentOutputMF.createMany({ data: outMFCreate, skipDuplicates: true });
    for (const u of outMFUpdate) await tx.componentOutputMF.update({ where: { id: u.id }, data: { type: u.type, parameters: u.parameters } });
    if (legacyIds.length) await tx.fuzzyRule.updateMany({ where: { id: { in: legacyIds } }, data: { isActive: false } });
    for (const c of ruleCreate) await tx.fuzzyRule.create({ data: { code: c.code, ...c.data } as never });
    for (const u of ruleUpdate) await tx.fuzzyRule.update({ where: { id: u.id }, data: u.data as never });
    if (retiredToDeactivate.length) {
      await tx.fuzzyRule.updateMany({ where: { code: { in: retiredToDeactivate }, adminOverride: false }, data: { isActive: false } });
    }
    if (recCreate.length) await tx.recommendationRule.createMany({ data: recCreate as never });
    for (const u of recUpdate) await tx.recommendationRule.update({ where: { id: u.id }, data: u.data as never });

    if (userId) {
      await writeAuditLog({
        userId,
        action: 'UPDATE',
        entityType: 'KnowledgeBase',
        entityId: KB_VERSION,
        newValues: {
          kbVersion: KB_VERSION,
          legacyDesactivadas: res.legacyDesactivadas,
          cambios: res.cambios,
          respetadas: res.respetadas,
        },
        reason: 'Sincronización de la base de conocimiento G/CE-018',
      }, { tx });
    }
  }, { timeout: 120_000 });

  return res;
}

/**
 * Re-diagnostica las instancias activas (opcionalmente de un proyecto) en orden:
 * primero F-6209 (Ambiente de Control), luego el resto, para que la recomendación
 * GCE-REC-AMBIENTE-CONTROL de los demás formularios lea el Ambiente de Control ya
 * actualizado (G/CE-018 p. 53). Solo instancias con al menos una respuesta.
 */
export async function rediagnoseAll(
  prisma: PrismaClient,
  diagnose: (instanceId: string) => Promise<unknown>,
  projectId?: string,
): Promise<{ ok: number; fallidos: { instanceId: string; error: string }[] }> {
  const instances = await prisma.questionnaireInstance.findMany({
    // Las instancias APROBADO no se re-diagnostican (papeles de trabajo cerrados, ISA 230 ¶16)
    where: { deletedAt: null, status: { not: 'APROBADO' }, ...(projectId && { projectId }), responses: { some: {} } },
    select: { id: true, template: { select: { components: { select: { name: true } } } } },
    orderBy: { createdAt: 'asc' },
  });
  const esAC = (i: (typeof instances)[number]) =>
    i.template.components.some((c) => c.name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim() === 'ambiente de control');
  const ordered = [...instances.filter(esAC), ...instances.filter((i) => !esAC(i))];

  let ok = 0;
  const fallidos: { instanceId: string; error: string }[] = [];
  for (const i of ordered) {
    try {
      await diagnose(i.id);
      ok++;
    } catch (e: unknown) {
      fallidos.push({ instanceId: i.id, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return { ok, fallidos };
}

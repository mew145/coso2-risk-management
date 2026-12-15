import {
  PrismaClient, DeficiencyType, SignificatividadDeficiencia, RiskNature, ReportStage, SamplingType,
  ObjectiveCategory, EventType, RiskResponseStrategy, AppetiteLevel, RiskOrigin,
} from '../src/generated/prisma/client.js';
import { PrismaPg } from '@prisma/adapter-pg';
import bcrypt from 'bcrypt';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import 'dotenv/config';
import {
  deriveDeficiencyType as deriveDeficiencyTypeStr,
  classifyByCPO,
  type DeficiencyType as DeficiencyTypeStr,
} from '../src/modules/expert/engine/cgr-engine.js';
import { computeRiskLevel } from '../src/modules/risks/risk.repository.js';
import { closeRedis } from '../src/config/redis.js';
import { syncKnowledgeBase, rediagnoseAll } from '../src/modules/expert/knowledge-base-sync.js';
import { loadCatalogV2, type CatalogoV2 } from './catalog-v2.js';

// --- Credenciales de seed (nunca hardcodeadas en produccion, nunca impresas en logs) ---
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const DEV_DEFAULT_ADMIN_PASSWORD = 'Admin@Delta2024!'; // solo dev/test (ver CLAUDE.md)
const DEV_DEFAULT_DEMO_PASSWORD = 'Delta@2024!'; // solo dev/test
const MIN_PROD_PASSWORD_LENGTH = 12;

/** Password del admin: SEED_ADMIN_PASSWORD. En produccion es obligatoria y >= 12 caracteres. */
function resolveAdminPassword(): string {
  const fromEnv = process.env.SEED_ADMIN_PASSWORD?.trim();
  if (IS_PRODUCTION) {
    if (!fromEnv || fromEnv.length < MIN_PROD_PASSWORD_LENGTH) {
      throw new Error(
        `Seed abortado: en producción SEED_ADMIN_PASSWORD es obligatoria (mínimo ${MIN_PROD_PASSWORD_LENGTH} caracteres).`,
      );
    }
    return fromEnv;
  }
  return fromEnv || DEV_DEFAULT_ADMIN_PASSWORD;
}

/** Usuarios demo: solo fuera de produccion y si SEED_DEMO_USERS !== 'false'. */
const DEMO_USERS_ENABLED = !IS_PRODUCTION && process.env.SEED_DEMO_USERS !== 'false';

/** Password de usuarios demo: SEED_DEMO_PASSWORD o default dev. */
function resolveDemoPassword(): string {
  return process.env.SEED_DEMO_PASSWORD?.trim() || DEV_DEFAULT_DEMO_PASSWORD;
}

const adapter = new PrismaPg({ connectionString: process.env['DATABASE_URL']! });
const prisma = new PrismaClient({ adapter });


// ─── Deterministic pseudo-random (no Math.random → idempotent seed) ──────────
function deterministicChoice(index: number, seed: number, choices: number[]): number {
  const hash = ((index * 2654435761 + seed * 1234567891) >>> 0) % choices.length;
  return choices[hash]!;
}

type ResponseQuality = 'excelente' | 'bueno' | 'medio' | 'deficiente';

function generateResponse(questionIndex: number, quality: ResponseQuality): {
  designAnswer: 'SI' | 'NO' | 'NA';
  complianceScore: number | null;
} {
  const seed = quality === 'excelente' ? 1 : quality === 'bueno' ? 2 : quality === 'medio' ? 3 : 4;
  // Weights: [SI-high, SI-mid, SI-low, NO, NA]
  const tables: Record<ResponseQuality, number[][]> = {
    excelente: [[0, 1, 2, 3, 4, 5, 5, 5, 4, 5], [0, 4, 5, 5, 4, 5, 3, 2, 1, 0], [0, 0, 0, 0, 0, 0, 0, 1, 0, 0]],
    bueno:     [[0, 1, 2, 4, 5, 4, 3, 3, 2, 1], [0, 3, 4, 5, 3, 4, 2, 1, 0, 0], [0, 0, 0, 0, 0, 0, 1, 1, 0, 1]],
    medio:     [[0, 1, 2, 3, 4, 3, 2, 2, 1, 0], [0, 2, 3, 3, 2, 2, 1, 0, 0, 0], [0, 1, 1, 2, 2, 3, 3, 4, 3, 2]],
    deficiente:[[0, 0, 1, 2, 2, 1, 1, 0, 0, 0], [0, 1, 2, 2, 1, 1, 0, 0, 0, 0], [0, 2, 3, 4, 5, 4, 4, 3, 3, 2]],
  };

  const row = deterministicChoice(questionIndex, seed, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const siTable = tables[quality][0]!;
  const noTable = tables[quality][1]!;
  const naTable = tables[quality][2]!;

  const si = siTable[row]!;
  const no = noTable[row]!;
  const na = naTable[row]!;
  const total = si + no + na;
  const pick = deterministicChoice(questionIndex, seed * 3, Array.from({ length: total }, (_, i) => i));

  if (pick < si) {
    const score = quality === 'excelente' ? deterministicChoice(questionIndex, seed + 7, [4, 5, 5, 5, 4])
                : quality === 'bueno'     ? deterministicChoice(questionIndex, seed + 7, [3, 4, 5, 4, 3])
                : quality === 'medio'     ? deterministicChoice(questionIndex, seed + 7, [2, 3, 3, 2, 1])
                :                          deterministicChoice(questionIndex, seed + 7, [1, 2, 1, 0, 1]);
    return { designAnswer: 'SI', complianceScore: score };
  }
  if (pick < si + no) return { designAnswer: 'NO', complianceScore: null };
  return { designAnswer: 'NA', complianceScore: null };
}

// ─── Bulk responses for an instance ──────────────────────────────────────────
async function seedResponsesForInstance(
  instanceId: string,
  templateId: string,
  quality: ResponseQuality,
  auditorName: string,
) {
  const components = await prisma.cosoComponent.findMany({
    where: { templateId },
    select: { id: true },
  });
  const componentIds = components.map((c) => c.id);
  // G/CE-018 v2: eficacia 0/1 (§5.16.2 f). Plantillas CE/18 anteriores: escala 0-5 con umbral 3.
  const tmpl = await prisma.questionnaireTemplate.findUnique({ where: { id: templateId }, select: { escala: true } });
  const binaria = tmpl?.escala === 'BINARIA';
  const umbral = binaria ? 1 : 3;

  const factors = await prisma.factor.findMany({
    where: { componentId: { in: componentIds } },
    select: { id: true },
  });
  const factorIds = factors.map((f) => f.id);

  const questions = await prisma.mainQuestion.findMany({
    where: { factorId: { in: factorIds } },
    select: {
      id: true,
      orderIndex: true,
      subQuestions: { select: { id: true, orderIndex: true } },
    },
    orderBy: { orderIndex: 'asc' },
  });

  let created = 0;
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i]!;
    const existing = await prisma.questionResponse.findUnique({
      where: { instanceId_mainQuestionId: { instanceId, mainQuestionId: q.id } },
    });
    if (existing) continue;

    const gen = generateResponse(i, quality);
    const designAnswer = gen.designAnswer;
    const complianceScore = binaria && gen.complianceScore !== null ? (gen.complianceScore >= 3 ? 1 : 0) : gen.complianceScore;

    // CGR — derivar deficiencyType (Tabla Nº 5)
    const dtypeStr = deriveDeficiencyTypeStr(designAnswer, complianceScore, umbral);
    const deficiencyType = dtypeStr
      ? (DeficiencyType[dtypeStr as DeficiencyTypeStr] ?? null)
      : null;

    // CGR § 6.3 — complianceTests para ~30% de respuestas SI
    const includeCT = designAnswer === 'SI' && (i % 3 === 0);
    const complianceTests = includeCT
      ? {
          aplicaron: 'Se aplicaron las actividades de control conforme al procedimiento aprobado.',
          comoSeLlevaron: 'Revisión periódica con muestreo aleatorio sobre operaciones del período.',
          quienRealizo: `${auditorName} — pruebas de cumplimiento individualizadas`,
        }
      : null;

    const response = await prisma.questionResponse.create({
      data: {
        instanceId,
        mainQuestionId: q.id,
        designAnswer,
        complianceScore,
        doneBy: auditorName,
        workPaperRef: designAnswer === 'SI' ? `PT-${(i + 1).toString().padStart(3, '0')}` : null,
        deficiencyType,
        ...(complianceTests ? { complianceTests } : {}),
      },
    });

    if (q.subQuestions.length > 0 && designAnswer === 'SI') {
      for (let j = 0; j < q.subQuestions.length; j++) {
        const sub = q.subQuestions[j]!;
        const checked = deterministicChoice(i * 10 + j, 42, [true, true, true, false]) as unknown as boolean;
        await prisma.subQuestionCheck.upsert({
          where: { responseId_subQuestionId: { responseId: response.id, subQuestionId: sub.id } },
          update: {},
          create: { responseId: response.id, subQuestionId: sub.id, isChecked: checked },
        });
      }
    }
    created++;
  }
  return created;
}

// ─── Call expert engine directly (same logic, seed's prisma) ─────────────────
async function runExpertDiagnosisForInstance(instanceId: string, adminId: string) {
  // Import the expert service — it uses its own prisma singleton but same DB
  const { expertService } = await import('../src/modules/expert/expert.service.js');
  try {
    await expertService.computeDiagnosis(instanceId, adminId);
    return true;
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.warn(`    ⚠️  Diagnóstico falló para ${instanceId}: ${msg}`);
    return false;
  }
}

/**
 * Limpieza idempotente: borra los datos DEMO en orden de dependencia (FK) para
 * que el seed sea re-ejecutable y reconstruya desde cero.
 * NO toca: catálogo COSO (templates/components/factors/questions/subquestions),
 * MFs/reglas/engine config, usuarios (preservados+upsert, referenciados por AuditLog),
 * ni los AuditLog encadenados (seq != null, protegidos por el trigger append-only).
 */
async function cleanDemoData() {
  console.log('\n🧹 Limpiando datos demo previos (idempotente)...');
  await prisma.$transaction([
    prisma.subQuestionCheck.deleteMany({}),
    prisma.kRIHistory.deleteMany({}),
    prisma.kRI.deleteMany({}),
    prisma.mitigationPlan.deleteMany({}),
    prisma.risk.deleteMany({}),                 // refs objective/riskEvent/deficiency/project/component
    prisma.riskEvent.deleteMany({}),
    prisma.objective.deleteMany({}),
    prisma.controlDeficiency.deleteMany({}),    // refs questionResponse (risk.sourceDeficiencyId ya borrado)
    prisma.samplingProcedure.deleteMany({}),
    prisma.expertDiagnosis.deleteMany({}),
    prisma.workflowTransition.deleteMany({}),
    prisma.questionResponse.deleteMany({}),
    prisma.questionnaireInstance.deleteMany({}),
    prisma.projectAuditor.deleteMany({}),
    prisma.riskAppetite.deleteMany({}),
    prisma.auditProject.deleteMany({}),
    prisma.client.deleteMany({}),
    prisma.notification.deleteMany({}),
    // Solo ruido de auditoría del seed (seq IS NULL). Los eslabones encadenados los
    // protege el trigger append-only y son históricos: no se tocan.
    prisma.auditLog.deleteMany({ where: { seq: null } }),
  ]);
  console.log('  ✅ Datos demo previos eliminados (catálogo COSO, motor, usuarios y cadena de auditoría intactos)');
}

async function main() {
  // Guard: el seed es DESTRUCTIVO (cleanDemoData hace deleteMany sobre datos de negocio).
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DESTRUCTIVE_SEED !== 'true') {
    throw new Error(
      'Seed abortado: NODE_ENV=production. El seed borra clientes, proyectos, instancias, respuestas, riesgos y diagnósticos. ' +
        'Si realmente quieres ejecutarlo, define ALLOW_DESTRUCTIVE_SEED=true.',
    );
  }
  console.warn('⚠️  ADVERTENCIA: este seed ELIMINA los datos demo/de negocio existentes (clientes, proyectos, instancias, respuestas, riesgos, diagnósticos) y los recarga.');
  console.log('🌱 Iniciando seed...');

  // ─── Admin ────────────────────────────────────────────────────────────────
  const passwordHash = await bcrypt.hash(resolveAdminPassword(), 12);
  const admin = await prisma.user.findUnique({ where: { email: 'admin@deltaconsult.bo' } })
    ?? await prisma.user.create({
      data: { email: 'admin@deltaconsult.bo', passwordHash, fullName: 'Administrador Delta Consult', role: 'ADMIN', isActive: true },
    });
  console.log(`✅ Admin: ${admin.email}`);

  // ─── Cuestionarios G/CE-018 v2 (F-6209..F-6213, 742 controles 0/1) ────────
  // Fuente: prisma/canonical-structure-v2.json (validar con scripts/validate-canonical-v2.ts).
  // Plantillas CE/18 anteriores, si existen, se renombran a <code>-CE18 (inactivas).
  const catalogoV2 = JSON.parse(readFileSync(resolve(process.cwd(), 'prisma/canonical-structure-v2.json'), 'utf8')) as CatalogoV2;
  for (const r of await loadCatalogV2(prisma, catalogoV2)) {
    console.log(`✅ ${r.formulario} (G/CE-018 v2): ${r.accion} · ${r.factores} factores · ${r.controles} controles${r.legacyRenombrado ? ` · anterior → ${r.legacyRenombrado}` : ''}`);
  }

  await seedMembershipAndRules();

  // Los datos demo dependen de los usuarios demo (gerente/supervisor/auditores): sin ellos no se siembran.
  if (!DEMO_USERS_ENABLED) {
    console.log(`
Usuarios y datos demo omitidos (${IS_PRODUCTION ? 'NODE_ENV=production' : 'SEED_DEMO_USERS=false'}).`);
    console.log(`Seed completado. Admin: ${admin.email} (password: SEED_ADMIN_PASSWORD${IS_PRODUCTION ? '' : ' o default dev'})`);
    return;
  }

  await cleanDemoData();
  await seedDemoData(admin.id);
  await seedMassiveData(admin.id);
  await seedAdditionalProjects(admin.id);
  await seedCGRExtras(admin.id);
  await seedErmLayer();

  // Re-diagnóstico final ordenado: F-6209 (Ambiente de Control) primero, para que la regla
  // GCE-AC de los demás formularios use el Ambiente de Control del proyecto (G/CE-018 p. 53).
  const { expertService } = await import('../src/modules/expert/expert.service.js');
  const rd = await rediagnoseAll(prisma, (id) => expertService.computeDiagnosis(id, admin.id));
  console.log(`\n🧠 ${rd.ok} diagnósticos regenerados en orden G/CE-018 (F-6209 primero)${rd.fallidos.length ? ` · ${rd.fallidos.length} fallidos` : ''}`);

  console.log('\n🎉 Seed completado');
  // Solo emails: las contraseñas NUNCA se imprimen (logs de CI/contenedor quedan retenidos).
  console.log(`Admin:      ${admin.email}  (password: SEED_ADMIN_PASSWORD o default dev)`);
  console.log('Usuarios demo (password: SEED_DEMO_PASSWORD o default dev):');
  console.log('  Gerente:    maria.flores@deltaconsult.bo');
  console.log('  Supervisor: carlos.mamani@deltaconsult.bo, patricia.alonzo@deltaconsult.bo');
  console.log('  Auditores:  jose.gutierrez@deltaconsult.bo, ana.quispe@deltaconsult.bo, luis.torrico@deltaconsult.bo');
  console.log('  Consultor:  roberto.copa@deltaconsult.bo');
}

async function seedMembershipAndRules() {
  // Base de conocimiento G/CE-018 v2 — EL EXPERTO ES EL DOCUMENTO (ver docs/BASE_CONOCIMIENTO_GCE018.md).
  // Upsert no destructivo compartido con scripts/sync-gce018.ts.
  const kb = await syncKnowledgeBase(prisma);
  console.log(`\n🧠 Base de conocimiento ${kb.kbVersion} (G/CE-018 v2)`);
  console.log(`✅ ${kb.factorMFs} funciones de pertenencia Tabla Nº 4 · ${kb.outputMFs} de salida`);
  if (kb.legacyDesactivadas > 0) console.log(`↺ ${kb.legacyDesactivadas} reglas de identidad legacy desactivadas`);
  console.log(`✅ ${kb.reglas} reglas de inferencia · ${kb.recomendaciones} reglas de recomendación G/CE-018`);
  const components = await prisma.cosoComponent.findMany();

  // ── 3. Engine config por componente (defaults Mamdani) ───────────────────
  let cfgCount = 0;
  for (const c of components) {
    const exists = await prisma.fuzzyEngineConfig.findFirst({ where: { componentId: c.id } });
    if (exists) continue;
    await prisma.fuzzyEngineConfig.create({
      data: {
        componentId: c.id,
        tNorm: 'min',
        tConorm: 'max',
        defuzzMethod: 'centroid',
        aggregationOperator: 'owa',
      },
    });
    cfgCount++;
  }
  console.log(`✅ ${cfgCount} configuraciones de motor (Mamdani estándar)`);

  // ── 5. Validación de integridad ──────────────────────────────────────────
  console.log('\n🔍 Validando integridad motor experto...');
  let warnings = 0;
  for (const c of components) {
    const leafCount = await prisma.factor.count({
      where: { componentId: c.id, children: { none: {} }, questions: { some: {} } },
    });
    const ruleCountForComp = await prisma.fuzzyRule.count({
      where: { isActive: true, scope: 'COMPONENTE', OR: [{ componentId: c.id }, { componentId: null }] },
    });
    const outMfsCountForComp = await prisma.componentOutputMF.count({ where: { componentId: c.id } });
    const cfgExists = await prisma.fuzzyEngineConfig.count({ where: { componentId: c.id } });

    const status: string[] = [];
    if (leafCount === 0) { status.push('❌ sin factores hoja con preguntas'); warnings++; }
    if (ruleCountForComp === 0) { status.push('❌ sin reglas'); warnings++; }
    if (outMfsCountForComp < 3) { status.push(`⚠️  ${outMfsCountForComp}/3 output MFs`); warnings++; }
    if (cfgExists === 0) { status.push('⚠️  sin engine config'); warnings++; }

    const marker = status.length === 0 ? '✓' : '✗';
    console.log(`  ${marker} ${c.name}: ${leafCount} factores · ${ruleCountForComp} reglas · ${outMfsCountForComp} output MFs ${status.join(' | ')}`);
  }
  if (warnings === 0) {
    console.log('✅ Motor experto: integridad verificada en todos los componentes\n');
  } else {
    console.warn(`⚠️  ${warnings} warning(s) — algunos componentes pueden no diagnosticar correctamente\n`);
  }
}

// ─── Demo data: contexto Bolivia ──────────────────────────────────────────────
async function seedDemoData(adminId: string) {
  console.log('\n📦 Sembrando datos demo base...');

  const demoPass = await bcrypt.hash(resolveDemoPassword(), 12);

  const gerente = await prisma.user.upsert({
    where: { email: 'maria.flores@deltaconsult.bo' },
    update: {},
    create: { email: 'maria.flores@deltaconsult.bo', passwordHash: demoPass, fullName: 'María Flores Condori', role: 'GERENTE', isActive: true },
  });

  const supervisor = await prisma.user.upsert({
    where: { email: 'carlos.mamani@deltaconsult.bo' },
    update: {},
    create: { email: 'carlos.mamani@deltaconsult.bo', passwordHash: demoPass, fullName: 'Carlos Mamani Quispe', role: 'SUPERVISOR', isActive: true },
  });

  const auditor1 = await prisma.user.upsert({
    where: { email: 'jose.gutierrez@deltaconsult.bo' },
    update: {},
    create: { email: 'jose.gutierrez@deltaconsult.bo', passwordHash: demoPass, fullName: 'José Gutiérrez Vaca', role: 'AUDITOR', isActive: true },
  });

  const auditor2 = await prisma.user.upsert({
    where: { email: 'ana.quispe@deltaconsult.bo' },
    update: {},
    create: { email: 'ana.quispe@deltaconsult.bo', passwordHash: demoPass, fullName: 'Ana Quispe Tapia', role: 'AUDITOR', isActive: true },
  });

  await prisma.user.upsert({
    where: { email: 'roberto.copa@deltaconsult.bo' },
    update: {},
    create: { email: 'roberto.copa@deltaconsult.bo', passwordHash: demoPass, fullName: 'Roberto Copa Mamani', role: 'CONSULTOR', isActive: true },
  });

  console.log('  ✅ 5 usuarios demo base');

  // ─── Clientes bolivianos ─────────────────────────────────────────────────
  const cliente1 = await prisma.client.findUnique({ where: { nit: '1021567023' } })
    ?? await prisma.client.create({
      data: {
        businessName: 'Cooperativa de Ahorro y Crédito San Francisco Ltda.',
        nit: '1021567023',
        address: 'Av. Arce N° 2311, Sopocachi, La Paz',
        sector: 'Financiero',
        contactPerson: 'Lic. Pedro Arce Torrico',
        phone: '+591 2 244-5678',
        email: 'gerencia@coopsanfrancisco.bo',
      },
    });

  const cliente2 = await prisma.client.findUnique({ where: { nit: '1034892017' } })
    ?? await prisma.client.create({
      data: {
        businessName: 'Empresa Minera del Altiplano S.A. (EMALTA)',
        nit: '1034892017',
        address: 'Calle Potosí N° 456, Piso 3, Oruro',
        sector: 'Minería',
        contactPerson: 'Ing. Rodrigo Chávez Pinto',
        phone: '+591 2 525-1234',
        email: 'administracion@emalta.bo',
      },
    });

  console.log('  ✅ 2 clientes base');

  // ─── Proyectos ───────────────────────────────────────────────────────────
  let project1 = await prisma.auditProject.findFirst({
    where: { clientId: cliente1.id, name: 'Evaluación Control Interno - Ejercicio Fiscal 2024', deletedAt: null },
  });
  if (!project1) {
    project1 = await prisma.auditProject.create({
      data: {
        clientId: cliente1.id,
        name: 'Evaluación Control Interno - Ejercicio Fiscal 2024',
        evaluationPeriodStart: new Date('2024-01-01'),
        evaluationPeriodEnd: new Date('2024-12-31'),
        scope: 'Evaluación integral del sistema de control interno bajo el marco COSO II para el ejercicio fiscal 2024, incluyendo los cinco componentes: Ambiente de Control, Evaluación de Riesgos, Actividades de Control, Información y Comunicación, y Supervisión.',
        status: 'EN_PROGRESO',
        managerId: gerente.id,
        supervisorId: supervisor.id,
      },
    });
  }

  let project2 = await prisma.auditProject.findFirst({
    where: { clientId: cliente2.id, name: 'Auditoría Operacional - EMALTA 2024', deletedAt: null },
  });
  if (!project2) {
    project2 = await prisma.auditProject.create({
      data: {
        clientId: cliente2.id,
        name: 'Auditoría Operacional - EMALTA 2024',
        evaluationPeriodStart: new Date('2024-07-01'),
        evaluationPeriodEnd: new Date('2024-12-31'),
        scope: 'Revisión de controles operacionales en áreas de producción, seguridad industrial y gestión ambiental conforme a normativa SENARECOM y regulaciones sectoriales.',
        status: 'EN_PROGRESO',
        managerId: gerente.id,
        supervisorId: supervisor.id,
      },
    });
  } else if (project2.status === 'PLANIFICACION') {
    // Upgrade to EN_PROGRESO so dashboard shows it as active
    project2 = await prisma.auditProject.update({
      where: { id: project2.id },
      data: { status: 'EN_PROGRESO' },
    });
  }

  console.log('  ✅ 2 proyectos base');

  // Asignar auditores
  for (const auditorId of [auditor1.id, auditor2.id]) {
    await prisma.projectAuditor.upsert({
      where: { projectId_auditorId: { projectId: project1.id, auditorId } },
      update: {},
      create: { projectId: project1.id, auditorId },
    });
  }

  // ─── Instancias proyecto 1 ───────────────────────────────────────────────
  const templates = await prisma.questionnaireTemplate.findMany({
    where: { formCode: { in: ['F-6209', 'F-6210', 'F-6211', 'F-6212', 'F-6213'] } },
  });

  const instanceAssignments: { formCode: string; auditorId: string }[] = [
    { formCode: 'F-6209', auditorId: auditor1.id },
    { formCode: 'F-6210', auditorId: auditor1.id },
    { formCode: 'F-6211', auditorId: auditor2.id },
    { formCode: 'F-6212', auditorId: auditor2.id },
    { formCode: 'F-6213', auditorId: auditor2.id },
  ];

  let instCount = 0;
  for (const a of instanceAssignments) {
    const tmpl = templates.find(t => t.formCode === a.formCode);
    if (!tmpl) continue;
    const exists = await prisma.questionnaireInstance.findFirst({
      where: { projectId: project1.id, templateId: tmpl.id, auditorId: a.auditorId },
    });
    if (!exists) {
      await prisma.questionnaireInstance.create({
        data: { projectId: project1.id, templateId: tmpl.id, auditorId: a.auditorId, status: 'EN_PROGRESO' },
      });
      instCount++;
    }
  }
  console.log(`  ✅ ${instCount} instancias de cuestionario proyecto 1`);

  // ─── KRIs proyecto 1 ─────────────────────────────────────────────────────
  const compByFormCode: Record<string, { id: string }> = {};
  for (const tmpl of templates) {
    const c = await prisma.cosoComponent.findFirst({ where: { templateId: tmpl.id } });
    if (c) compByFormCode[tmpl.formCode] = c;
  }

  const kriDefs = [
    { name: 'Rotación de Personal Clave', description: 'Porcentaje de empleados en puestos clave que dejan la organización por período.', formula: '(Bajas personal clave / Total personal clave) × 100', unit: '%', frequency: 'MENSUAL', greenMax: 5, yellowMax: 10, formCode: 'F-6209' },
    { name: 'Incidentes de Seguridad de Información', description: 'Número de incidentes de seguridad informática reportados y confirmados en el período.', formula: 'Conteo de incidentes clasificados como confirmados por TICS', unit: 'incidentes', frequency: 'MENSUAL', greenMax: 2, yellowMax: 5, formCode: 'F-6212' },
    { name: 'Cumplimiento Normativo ASFI', description: 'Porcentaje de requerimientos regulatorios de la ASFI atendidos dentro del plazo establecido.', formula: '(Requerimientos atendidos a tiempo / Total requerimientos ASFI) × 100', unit: '%', frequency: 'TRIMESTRAL', greenMax: 95, yellowMax: 85, formCode: 'F-6211' },
    { name: 'Tasa de Errores en Transacciones Financieras', description: 'Porcentaje de transacciones que requieren reversión o corrección posterior al procesamiento.', formula: '(Transacciones con error / Total transacciones procesadas) × 100', unit: '%', frequency: 'SEMANAL', greenMax: 0.5, yellowMax: 1.5, formCode: 'F-6211' },
    { name: 'Hallazgos de Auditoría Interna Sin Resolver', description: 'Número de hallazgos de auditorías anteriores pendientes de implementación de recomendaciones.', formula: 'Conteo de hallazgos con estado PENDIENTE o VENCIDO en el registro de seguimiento', unit: 'hallazgos', frequency: 'MENSUAL', greenMax: 3, yellowMax: 8, formCode: 'F-6213' },
  ];

  let kriCount = 0;
  const createdKRIs1: { id: string; greenMax: number; yellowMax: number }[] = [];
  for (const def of kriDefs) {
    const comp = compByFormCode[def.formCode];
    if (!comp) continue;
    const exists = await prisma.kRI.findFirst({ where: { projectId: project1.id, name: def.name, deletedAt: null } });
    const kri = exists ?? await prisma.kRI.create({
      data: { projectId: project1.id, componentId: comp.id, name: def.name, description: def.description, formula: def.formula, unit: def.unit, frequency: def.frequency, greenMax: def.greenMax, yellowMax: def.yellowMax, isActive: true },
    });
    if (!exists) kriCount++;
    createdKRIs1.push({ id: kri.id, greenMax: def.greenMax, yellowMax: def.yellowMax });
  }
  console.log(`  ✅ ${kriCount} KRIs proyecto 1`);

  // Mediciones 6 meses con tendencia deteriorante en últimos 2 meses
  let measCount = 0;
  const now = new Date();
  const kriMeasPatterns: Record<number, ('GREEN' | 'YELLOW' | 'RED')[]> = {
    0: ['GREEN', 'GREEN', 'GREEN', 'GREEN', 'YELLOW', 'RED'],   // Rotación: empeora
    1: ['GREEN', 'GREEN', 'YELLOW', 'YELLOW', 'YELLOW', 'RED'], // Incidentes: empeora
    2: ['GREEN', 'GREEN', 'GREEN', 'GREEN', 'GREEN', 'GREEN'],  // ASFI: estable
    3: ['GREEN', 'YELLOW', 'GREEN', 'GREEN', 'YELLOW', 'YELLOW'],// Errores: fluctúa
    4: ['GREEN', 'GREEN', 'GREEN', 'YELLOW', 'YELLOW', 'GREEN'], // Hallazgos: ok
  };

  for (let k = 0; k < createdKRIs1.length; k++) {
    const kri = createdKRIs1[k]!;
    for (let monthOffset = 5; monthOffset >= 0; monthOffset--) {
      const date = new Date(now.getFullYear(), now.getMonth() - monthOffset, 15);
      const existsMeas = await prisma.kRIHistory.findFirst({ where: { kriId: kri.id, calculatedAt: date } });
      if (existsMeas) continue;

      const pattern = kriMeasPatterns[k] ?? ['GREEN', 'GREEN', 'GREEN', 'GREEN', 'GREEN', 'GREEN'];
      const targetStatus = pattern[5 - monthOffset] ?? 'GREEN';
      let value: number;
      if (targetStatus === 'GREEN') {
        value = parseFloat((kri.greenMax * 0.5).toFixed(2));
      } else if (targetStatus === 'YELLOW') {
        value = parseFloat((kri.greenMax + (kri.yellowMax - kri.greenMax) * 0.6).toFixed(2));
      } else {
        value = parseFloat((kri.yellowMax * 1.5).toFixed(2));
      }

      await prisma.kRIHistory.create({ data: { kriId: kri.id, value, status: targetStatus, calculatedAt: date } });
      measCount++;
    }
  }
  console.log(`  ✅ ${measCount} mediciones KRI proyecto 1`);

  // ─── Riesgos proyecto 1 ─────────────────────────────────────────────────
  const riskDefs = [
    { description: 'Riesgo de fraude en área de tesorería por ausencia de controles de doble firma para desembolsos mayores a Bs. 50.000.', probability: 4, impact: 5, category: 'Fraude Interno', formCode: 'F-6209', mitigations: [{ proposedActions: 'Implementar política de doble autorización para desembolsos superiores a Bs. 50.000.', deadline: new Date('2024-09-30'), expectedResidualRisk: 'MEDIO' }] },
    { description: 'Falta de segregación de funciones en el área de contabilidad: el mismo funcionario registra, aprueba y concilia operaciones.', probability: 4, impact: 4, category: 'Control Interno', formCode: 'F-6209', mitigations: [{ proposedActions: 'Rediseñar los roles del sistema contable. Separar las funciones de registro, autorización y conciliación.', deadline: new Date('2024-08-31'), expectedResidualRisk: 'BAJO' }] },
    { description: 'Incumplimiento potencial de la Circular ASFI/DNP/R-2023/123 sobre encaje legal mínimo por variación estacional de captaciones.', probability: 2, impact: 5, category: 'Cumplimiento Regulatorio', formCode: 'F-6210', mitigations: [{ proposedActions: 'Elaborar modelo de proyección de captaciones con horizonte trimestral.', deadline: new Date('2024-07-15'), expectedResidualRisk: 'BAJO' }, { proposedActions: 'Contratar asesoría legal especializada en regulación ASFI.', deadline: new Date('2024-08-01'), expectedResidualRisk: 'BAJO' }] },
    { description: 'Falla en el sistema core bancario (Bantotal) durante períodos pico de fin de mes, afectando disponibilidad del servicio.', probability: 3, impact: 3, category: 'Tecnología de Información', formCode: 'F-6212', mitigations: [{ proposedActions: 'Implementar plan de continuidad tecnológica con servidor de respaldo.', deadline: new Date('2024-10-31'), expectedResidualRisk: 'BAJO' }] },
    { description: 'Cartera de créditos con mora mayor a 90 días supera el límite interno de 3% del total de cartera bruta.', probability: 4, impact: 4, category: 'Riesgo Crediticio', formCode: 'F-6210', mitigations: [{ proposedActions: 'Activar protocolo de cobranza preventiva para créditos con más de 30 días de mora.', deadline: new Date('2024-06-30'), expectedResidualRisk: 'MEDIO' }] },
    { description: 'Sistemas de información desactualizados sin soporte del fabricante exponen a la cooperativa a vulnerabilidades de seguridad no parcheadas.', probability: 4, impact: 5, category: 'Tecnología de Información', formCode: 'F-6212', mitigations: [{ proposedActions: 'Elaborar plan de migración tecnológica con presupuesto aprobado por el Consejo.', deadline: new Date('2025-03-31'), expectedResidualRisk: 'MEDIO' }] },
  ];

  let riskCount = 0;
  const createdRisks1: string[] = [];
  for (const def of riskDefs) {
    const comp = compByFormCode[def.formCode];
    if (!comp) continue;
    const existing = await prisma.risk.findFirst({ where: { projectId: project1.id, description: def.description, deletedAt: null } });
    if (existing) { createdRisks1.push(existing.id); continue; }

    const score = def.probability * def.impact;
    const riskLevel = score >= 16 ? 'CRITICO' : score >= 9 ? 'ALTO' : score >= 4 ? 'MEDIO' : 'BAJO';
    const risk = await prisma.risk.create({
      data: { projectId: project1.id, componentId: comp.id, description: def.description, probability: def.probability, impact: def.impact, riskLevel, category: def.category, responsibleUserId: supervisor.id, status: 'EN_MITIGACION' },
    });
    for (const m of def.mitigations) {
      await prisma.mitigationPlan.create({
        data: { riskId: risk.id, proposedActions: m.proposedActions, responsibleUserId: auditor1.id, deadline: m.deadline, expectedResidualRisk: m.expectedResidualRisk, followUpStatus: 'EN_CURSO' },
      });
    }
    createdRisks1.push(risk.id);
    riskCount++;
  }
  console.log(`  ✅ ${riskCount} riesgos proyecto 1`);
  console.log('\n✅ Datos demo base sembrados');

  return { adminId, gerente, supervisor, auditor1, auditor2, project1, project2, templates, compByFormCode };
}

// ─── MASSIVE DATA SEED ────────────────────────────────────────────────────────
async function seedMassiveData(adminId: string) {
  console.log('\n🚀 Sembrando datos masivos...');

  const demoPass = await bcrypt.hash(resolveDemoPassword(), 12);

  // ─── Users adicionales ───────────────────────────────────────────────────
  const auditor3 = await prisma.user.upsert({
    where: { email: 'luis.torrico@deltaconsult.bo' },
    update: {},
    create: { email: 'luis.torrico@deltaconsult.bo', passwordHash: demoPass, fullName: 'Luis Torrico Beltrán', role: 'AUDITOR', isActive: true },
  });

  const supervisor2 = await prisma.user.upsert({
    where: { email: 'patricia.alonzo@deltaconsult.bo' },
    update: {},
    create: { email: 'patricia.alonzo@deltaconsult.bo', passwordHash: demoPass, fullName: 'Patricia Alonzo Vargas', role: 'SUPERVISOR', isActive: true },
  });

  const gerente = await prisma.user.findUnique({ where: { email: 'maria.flores@deltaconsult.bo' } });
  const supervisor = await prisma.user.findUnique({ where: { email: 'carlos.mamani@deltaconsult.bo' } });
  const auditor1 = await prisma.user.findUnique({ where: { email: 'jose.gutierrez@deltaconsult.bo' } });
  const auditor2 = await prisma.user.findUnique({ where: { email: 'ana.quispe@deltaconsult.bo' } });

  if (!gerente || !supervisor || !auditor1 || !auditor2) throw new Error('Usuarios base no encontrados');

  console.log('  ✅ 2 usuarios adicionales');

  // ─── Clientes adicionales ────────────────────────────────────────────────
  const cliente3 = await prisma.client.findUnique({ where: { nit: '1056789034' } })
    ?? await prisma.client.create({
      data: { businessName: 'YPFB Refinación S.A.', nit: '1056789034', address: 'Av. Busch N° 1189, Zona Villa Fátima, La Paz', sector: 'Energía / Hidrocarburos', contactPerson: 'Ing. Fernando Choque Mamani', phone: '+591 2 222-7890', email: 'auditoria@ypfbrefinacion.bo' },
    });

  const cliente4 = await prisma.client.findUnique({ where: { nit: '1067890145' } })
    ?? await prisma.client.create({
      data: { businessName: 'Gobierno Autónomo Municipal de Cochabamba', nit: '1067890145', address: 'Plaza 14 de Septiembre S/N, Cochabamba', sector: 'Sector Público', contactPerson: 'Lic. Marcos Pedraza Soliz', phone: '+591 4 425-5000', email: 'auditoria.interna@municipiocbba.bo' },
    });

  const cliente5 = await prisma.client.findUnique({ where: { nit: '1078901256' } })
    ?? await prisma.client.create({
      data: { businessName: 'Farmacias Bolivia S.R.L.', nit: '1078901256', address: 'Calle Mercado N° 1234, Piso 2, Santa Cruz de la Sierra', sector: 'Salud / Comercio', contactPerson: 'Lic. Carolina Suárez Paz', phone: '+591 3 336-4500', email: 'contabilidad@farmabolivia.bo' },
    });

  console.log('  ✅ 3 clientes adicionales');

  // ─── Proyectos adicionales ───────────────────────────────────────────────
  const project1 = await prisma.auditProject.findFirst({ where: { name: 'Evaluación Control Interno - Ejercicio Fiscal 2024', deletedAt: null } });
  const project2 = await prisma.auditProject.findFirst({ where: { name: 'Auditoría Operacional - EMALTA 2024', deletedAt: null } });
  if (!project1 || !project2) throw new Error('Proyectos base no encontrados');

  let project3 = await prisma.auditProject.findFirst({ where: { clientId: cliente3.id, deletedAt: null } });
  if (!project3) {
    project3 = await prisma.auditProject.create({
      data: { clientId: cliente3.id, name: 'Evaluación Riesgos Operacionales YPFB 2024', evaluationPeriodStart: new Date('2024-04-01'), evaluationPeriodEnd: new Date('2024-09-30'), scope: 'Revisión del sistema de control interno en los procesos de refinación, almacenamiento y distribución de combustibles. Evaluación del cumplimiento normativo ANH.', status: 'EN_REVISION', managerId: gerente.id, supervisorId: supervisor2.id },
    });
  }

  let project4 = await prisma.auditProject.findFirst({ where: { clientId: cliente4.id, deletedAt: null } });
  if (!project4) {
    project4 = await prisma.auditProject.create({
      data: { clientId: cliente4.id, name: 'Auditoría de Gestión Municipal - GAMC 2023', evaluationPeriodStart: new Date('2023-01-01'), evaluationPeriodEnd: new Date('2023-12-31'), scope: 'Evaluación del sistema de control interno municipal: ejecución presupuestaria, contratos públicos, gestión de activos y transparencia institucional.', status: 'APROBADO', managerId: gerente.id, supervisorId: supervisor.id },
    });
  }

  let project5 = await prisma.auditProject.findFirst({ where: { clientId: cliente5.id, deletedAt: null } });
  if (!project5) {
    project5 = await prisma.auditProject.create({
      data: { clientId: cliente5.id, name: 'Diagnóstico Control Interno Farmacias Bolivia 2025', evaluationPeriodStart: new Date('2025-01-01'), evaluationPeriodEnd: new Date('2025-06-30'), scope: 'Evaluación integral del marco COSO II para cadena de farmacias: compras, inventarios, facturación y control de calidad.', status: 'PLANIFICACION', managerId: gerente.id, supervisorId: supervisor2.id },
    });
  }

  console.log('  ✅ 3 proyectos adicionales (EN_REVISION, APROBADO, PLANIFICACION)');

  // ─── Asignar auditores a proyectos nuevos ────────────────────────────────
  for (const auditorId of [auditor3.id]) {
    await prisma.projectAuditor.upsert({
      where: { projectId_auditorId: { projectId: project3.id, auditorId } },
      update: {},
      create: { projectId: project3.id, auditorId },
    });
  }
  for (const auditorId of [auditor1.id, auditor3.id]) {
    await prisma.projectAuditor.upsert({
      where: { projectId_auditorId: { projectId: project4.id, auditorId } },
      update: {},
      create: { projectId: project4.id, auditorId },
    });
  }
  for (const auditorId of [auditor2.id]) {
    await prisma.projectAuditor.upsert({
      where: { projectId_auditorId: { projectId: project2.id, auditorId } },
      update: {},
      create: { projectId: project2.id, auditorId },
    });
  }

  const templates = await prisma.questionnaireTemplate.findMany({ where: { formCode: { in: ['F-6209', 'F-6210', 'F-6211', 'F-6212', 'F-6213'] } } });
  const tmplByCode = Object.fromEntries(templates.map(t => [t.formCode, t]));

  // ─── PROYECTO 2 (EMALTA EN_PROGRESO): instancias + respuestas + diagnóstico ──
  console.log('\n  📋 Proyecto 2 (EMALTA) — instancias y respuestas...');
  const p2Assignments: { formCode: string; auditorId: string; quality: ResponseQuality }[] = [
    { formCode: 'F-6209', auditorId: auditor2.id, quality: 'medio' },
    { formCode: 'F-6210', auditorId: auditor2.id, quality: 'deficiente' },
    { formCode: 'F-6211', auditorId: auditor3.id, quality: 'medio' },
    { formCode: 'F-6212', auditorId: auditor3.id, quality: 'bueno' },
    { formCode: 'F-6213', auditorId: auditor3.id, quality: 'medio' },
  ];

  const p2Instances: { id: string; templateId: string; status: string }[] = [];
  for (const a of p2Assignments) {
    const tmpl = tmplByCode[a.formCode];
    if (!tmpl) continue;
    let inst = await prisma.questionnaireInstance.findFirst({ where: { projectId: project2.id, templateId: tmpl.id } });
    if (!inst) {
      inst = await prisma.questionnaireInstance.create({
        data: { projectId: project2.id, templateId: tmpl.id, auditorId: a.auditorId, status: 'EN_PROGRESO' },
      });
    }
    p2Instances.push({ id: inst.id, templateId: tmpl.id, status: inst.status });
    const respCount = await seedResponsesForInstance(inst.id, tmpl.id, a.quality, a.auditorId === auditor2.id ? 'Ana Quispe Tapia' : 'Luis Torrico Beltrán');
    if (respCount > 0) console.log(`    ✅ ${respCount} respuestas — ${a.formCode} (${a.quality})`);
  }

  // ─── PROYECTO 3 (YPFB EN_REVISION): instancias APROBADAS con diagnóstico ──
  console.log('\n  📋 Proyecto 3 (YPFB) — instancias aprobadas...');
  const p3Assignments: { formCode: string; auditorId: string; quality: ResponseQuality; status: 'APROBADO' | 'PENDIENTE_APROBACION' }[] = [
    { formCode: 'F-6209', auditorId: auditor3.id, quality: 'bueno', status: 'APROBADO' },
    { formCode: 'F-6210', auditorId: auditor3.id, quality: 'excelente', status: 'APROBADO' },
    { formCode: 'F-6211', auditorId: auditor3.id, quality: 'bueno', status: 'PENDIENTE_APROBACION' },
    { formCode: 'F-6212', auditorId: auditor3.id, quality: 'excelente', status: 'APROBADO' },
    { formCode: 'F-6213', auditorId: auditor3.id, quality: 'bueno', status: 'APROBADO' },
  ];

  const p3Instances: { id: string; templateId: string; status: string }[] = [];
  for (const a of p3Assignments) {
    const tmpl = tmplByCode[a.formCode];
    if (!tmpl) continue;
    let inst = await prisma.questionnaireInstance.findFirst({ where: { projectId: project3.id, templateId: tmpl.id } });
    if (!inst) {
      inst = await prisma.questionnaireInstance.create({
        data: { projectId: project3.id, templateId: tmpl.id, auditorId: a.auditorId, status: 'EN_PROGRESO' },
      });
    }
    p3Instances.push({ id: inst.id, templateId: tmpl.id, status: inst.status });
    const respCount = await seedResponsesForInstance(inst.id, tmpl.id, a.quality, 'Luis Torrico Beltrán');
    if (respCount > 0) console.log(`    ✅ ${respCount} respuestas — ${a.formCode} (${a.quality})`);
  }

  // ─── PROYECTO 4 (GAMC APROBADO): instancias aprobadas históricas ─────────
  console.log('\n  📋 Proyecto 4 (GAMC) — instancias aprobadas históricas...');
  const p4Assignments: { formCode: string; auditorId: string; quality: ResponseQuality }[] = [
    { formCode: 'F-6209', auditorId: auditor1.id, quality: 'medio' },
    { formCode: 'F-6210', auditorId: auditor1.id, quality: 'deficiente' },
    { formCode: 'F-6211', auditorId: auditor1.id, quality: 'medio' },
  ];

  const p4Instances: { id: string; templateId: string; status: string }[] = [];
  for (const a of p4Assignments) {
    const tmpl = tmplByCode[a.formCode];
    if (!tmpl) continue;
    let inst = await prisma.questionnaireInstance.findFirst({ where: { projectId: project4.id, templateId: tmpl.id } });
    if (!inst) {
      inst = await prisma.questionnaireInstance.create({
        data: { projectId: project4.id, templateId: tmpl.id, auditorId: a.auditorId, status: 'EN_PROGRESO' },
      });
    }
    p4Instances.push({ id: inst.id, templateId: tmpl.id, status: inst.status });
    const respCount = await seedResponsesForInstance(inst.id, tmpl.id, a.quality, 'José Gutiérrez Vaca');
    if (respCount > 0) console.log(`    ✅ ${respCount} respuestas — ${a.formCode} (${a.quality})`);
  }

  // ─── PROYECTO 1 (Cooperativa SF): respuestas completas ────────────────────
  console.log('\n  📋 Proyecto 1 (Cooperativa SF) — completando respuestas...');
  const p1Instances = await prisma.questionnaireInstance.findMany({
    where: { projectId: project1.id },
    select: { id: true, templateId: true, status: true, template: { select: { formCode: true } } },
  });

  const p1Qualities: Record<string, ResponseQuality> = {
    'F-6209': 'bueno',
    'F-6210': 'excelente',
    'F-6211': 'bueno',
    'F-6212': 'excelente',
    'F-6213': 'bueno',
  };

  const p1AuditorNames: Record<string, string> = {
    'F-6209': 'José Gutiérrez Vaca',
    'F-6210': 'José Gutiérrez Vaca',
    'F-6211': 'Ana Quispe Tapia',
    'F-6212': 'Ana Quispe Tapia',
    'F-6213': 'Ana Quispe Tapia',
  };

  for (const inst of p1Instances) {
    const formCode = inst.template.formCode;
    const quality = p1Qualities[formCode] ?? 'bueno';
    const auditorName = p1AuditorNames[formCode] ?? 'José Gutiérrez Vaca';
    const respCount = await seedResponsesForInstance(inst.id, inst.templateId, quality, auditorName);
    if (respCount > 0) console.log(`    ✅ ${respCount} respuestas — ${formCode} (${quality})`);
  }

  // ─── Ejecutar motor experto ───────────────────────────────────────────────
  console.log('\n  🧠 Ejecutando motor experto...');
  const allInstancesForDiagnosis = [
    ...p1Instances.map(i => i.id),
    ...p2Instances.map(i => i.id),
    ...p3Instances.map(i => i.id),
    ...p4Instances.map(i => i.id),
  ];

  let diagCount = 0;
  for (const instId of allInstancesForDiagnosis) {
    const ok = await runExpertDiagnosisForInstance(instId, adminId);
    if (ok) diagCount++;
  }
  console.log(`  ✅ ${diagCount} diagnósticos generados`);

  // ─── Workflow transitions ─────────────────────────────────────────────────
  console.log('\n  🔄 Creando transiciones de estado...');
  let transCount = 0;

  // Proyecto 1: 2 instancias avanzan a PENDIENTE_REVISION
  for (const inst of p1Instances.slice(0, 2)) {
    const existing = await prisma.workflowTransition.findFirst({ where: { instanceId: inst.id } });
    if (!existing) {
      await prisma.questionnaireInstance.update({ where: { id: inst.id }, data: { status: 'PENDIENTE_REVISION' } });
      await prisma.workflowTransition.create({
        data: { instanceId: inst.id, projectId: project1.id, fromStatus: 'EN_PROGRESO', toStatus: 'PENDIENTE_REVISION', userId: auditor1.id, comment: 'Cuestionario completado. Se envía a revisión del supervisor.' },
      });
      transCount++;
    }
  }

  // Proyecto 1: 1 instancia OBSERVADA
  if (p1Instances.length >= 3) {
    const inst = p1Instances[2]!;
    const transCount2 = await prisma.workflowTransition.count({ where: { instanceId: inst.id } });
    if (transCount2 === 0) {
      await prisma.questionnaireInstance.update({ where: { id: inst.id }, data: { status: 'OBSERVADO' } });
      await prisma.workflowTransition.create({
        data: { instanceId: inst.id, projectId: project1.id, fromStatus: 'EN_PROGRESO', toStatus: 'PENDIENTE_REVISION', userId: auditor2.id, comment: 'Respuestas completadas.' },
      });
      await prisma.workflowTransition.create({
        data: { instanceId: inst.id, projectId: project1.id, fromStatus: 'PENDIENTE_REVISION', toStatus: 'OBSERVADO', userId: supervisor.id, comment: 'Se requiere documentación de soporte para las preguntas 12, 17 y 23. Favor adjuntar papeles de trabajo.' },
      });
      transCount += 2;
    }
  }

  // Proyecto 3: instancias YPFB con transiciones completas hasta APROBADO
  const p3StatusMap: Record<number, string[]> = {
    0: ['EN_PROGRESO→PENDIENTE_REVISION', 'PENDIENTE_REVISION→PENDIENTE_APROBACION', 'PENDIENTE_APROBACION→APROBADO'],
    1: ['EN_PROGRESO→PENDIENTE_REVISION', 'PENDIENTE_REVISION→PENDIENTE_APROBACION', 'PENDIENTE_APROBACION→APROBADO'],
    2: ['EN_PROGRESO→PENDIENTE_REVISION', 'PENDIENTE_REVISION→PENDIENTE_APROBACION'],
    3: ['EN_PROGRESO→PENDIENTE_REVISION', 'PENDIENTE_REVISION→PENDIENTE_APROBACION', 'PENDIENTE_APROBACION→APROBADO'],
    4: ['EN_PROGRESO→PENDIENTE_REVISION', 'PENDIENTE_REVISION→PENDIENTE_APROBACION', 'PENDIENTE_APROBACION→APROBADO'],
  };

  for (let idx = 0; idx < p3Instances.length; idx++) {
    const inst = p3Instances[idx]!;
    const existingTrans = await prisma.workflowTransition.count({ where: { instanceId: inst.id } });
    if (existingTrans > 0) continue;

    const transitions = p3StatusMap[idx] ?? ['EN_PROGRESO→PENDIENTE_REVISION'];
    let currentStatus = 'EN_PROGRESO';

    for (const t of transitions) {
      const [from, to] = t.split('→');
      const userId = to === 'APROBADO' || to === 'PENDIENTE_APROBACION' ? supervisor2.id : auditor3.id;
      await prisma.workflowTransition.create({
        data: { instanceId: inst.id, projectId: project3.id, fromStatus: from!, toStatus: to!, userId, comment: to === 'APROBADO' ? 'Cuestionario revisado y aprobado. Documentación completa.' : to === 'PENDIENTE_REVISION' ? 'Cuestionario completado, listo para revisión.' : 'Revisión satisfactoria, se eleva para aprobación.' },
      });
      currentStatus = to!;
      transCount++;
    }
    await prisma.questionnaireInstance.update({ where: { id: inst.id }, data: { status: currentStatus as any } });
  }

  // Proyecto 4: GAMC instancias históricas aprobadas
  for (const inst of p4Instances) {
    const existing = await prisma.workflowTransition.count({ where: { instanceId: inst.id } });
    if (existing > 0) continue;
    for (const [from, to] of [['EN_PROGRESO', 'PENDIENTE_REVISION'], ['PENDIENTE_REVISION', 'PENDIENTE_APROBACION'], ['PENDIENTE_APROBACION', 'APROBADO']]) {
      await prisma.workflowTransition.create({
        data: { instanceId: inst.id, projectId: project4.id, fromStatus: from!, toStatus: to!, userId: to === 'APROBADO' ? supervisor.id : auditor1.id, comment: null },
      });
      transCount++;
    }
    await prisma.questionnaireInstance.update({ where: { id: inst.id }, data: { status: 'APROBADO' } });
  }

  console.log(`  ✅ ${transCount} transiciones de estado`);

  // ─── Riesgos proyectos adicionales ───────────────────────────────────────
  console.log('\n  ⚠️  Sembrando riesgos adicionales...');

  const compByFormCodeP2: Record<string, { id: string }> = {};
  for (const tmpl of templates) {
    const c = await prisma.cosoComponent.findFirst({ where: { templateId: tmpl.id } });
    if (c) compByFormCodeP2[tmpl.formCode] = c;
  }

  const riskDefsP2 = [
    { description: 'Ausencia de plan de emergencia aprobado para derrame de químicos en planta de concentrado Oruro.', probability: 5, impact: 5, category: 'Seguridad Industrial', formCode: 'F-6209', proj: project2.id, responsible: supervisor.id },
    { description: 'Operaciones en áreas sin certificación ambiental vigente ante SENASAG y Ministerio de Medio Ambiente.', probability: 4, impact: 5, category: 'Cumplimiento Ambiental', formCode: 'F-6210', proj: project2.id, responsible: supervisor.id },
    { description: 'Personal operativo sin capacitación en manejo de residuos peligrosos según DS N° 24176.', probability: 3, impact: 4, category: 'Recursos Humanos', formCode: 'F-6211', proj: project2.id, responsible: auditor2.id },
    { description: 'Proceso de refinación sin respaldo de energía, expuesto a pérdidas productivas por cortes de ENDE.', probability: 4, impact: 4, category: 'Continuidad Operacional', formCode: 'F-6212', proj: project2.id, responsible: auditor3.id },
    { description: 'Incumplimiento de especificaciones técnicas ANH en octanaje de gasolina especial lote Q3-2024.', probability: 3, impact: 5, category: 'Calidad del Producto', formCode: 'F-6213', proj: project2.id, responsible: supervisor.id },
  ];

  const riskDefsP3 = [
    { description: 'Contratos de mantenimiento sin proceso competitivo, adjudicados directamente por encima del umbral legal.', probability: 3, impact: 4, category: 'Cumplimiento Normativo', formCode: 'F-6209', proj: project3.id, responsible: supervisor2.id },
    { description: 'Sistemas SCADA de control de proceso sin parches de seguridad desde hace 18 meses.', probability: 4, impact: 5, category: 'Ciberseguridad OT', formCode: 'F-6212', proj: project3.id, responsible: auditor3.id },
    { description: 'Stock de partes críticas insuficiente: tiempo de aprovisionamiento supera el MTTR máximo permitido.', probability: 3, impact: 3, category: 'Gestión de Activos', formCode: 'F-6211', proj: project3.id, responsible: auditor3.id },
  ];

  const riskDefsP4 = [
    { description: 'Ejecución presupuestaria de inversión pública por debajo del 40% a cierre del tercer trimestre.', probability: 4, impact: 4, category: 'Gestión Presupuestaria', formCode: 'F-6209', proj: project4.id, responsible: supervisor.id },
    { description: 'Contratos de obra pública con sobreprecios detectados en auditoría de la Contraloría CGE-2023-0845.', probability: 5, impact: 5, category: 'Fraude y Corrupción', formCode: 'F-6210', proj: project4.id, responsible: supervisor.id },
    { description: 'Registro de activos municipales desactualizado: diferencia de Bs. 12.3 MM entre catastro físico y libros.', probability: 3, impact: 3, category: 'Control de Activos', formCode: 'F-6211', proj: project4.id, responsible: auditor1.id },
  ];

  let totalRisks = 0;
  for (const def of [...riskDefsP2, ...riskDefsP3, ...riskDefsP4]) {
    const comp = compByFormCodeP2[def.formCode];
    if (!comp) continue;
    const existing = await prisma.risk.findFirst({ where: { projectId: def.proj, description: def.description, deletedAt: null } });
    if (existing) continue;
    const score = def.probability * def.impact;
    const riskLevel = score >= 16 ? 'CRITICO' : score >= 9 ? 'ALTO' : score >= 4 ? 'MEDIO' : 'BAJO';
    const risk = await prisma.risk.create({
      data: { projectId: def.proj, componentId: comp.id, description: def.description, probability: def.probability, impact: def.impact, riskLevel, category: def.category, responsibleUserId: def.responsible, status: riskLevel === 'CRITICO' ? 'EN_MITIGACION' : 'ABIERTO' },
    });
    if (riskLevel === 'CRITICO' || riskLevel === 'ALTO') {
      await prisma.mitigationPlan.create({
        data: { riskId: risk.id, proposedActions: `Plan de mitigación para: ${def.description.slice(0, 80)}...`, responsibleUserId: def.responsible, deadline: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000), expectedResidualRisk: 'MEDIO', followUpStatus: 'EN_CURSO' },
      });
    }
    totalRisks++;
  }
  console.log(`  ✅ ${totalRisks} riesgos adicionales`);

  // ─── KRIs proyectos adicionales ───────────────────────────────────────────
  console.log('\n  📊 Sembrando KRIs adicionales...');
  const now = new Date();

  const kriDefsP2 = [
    { name: 'Índice de Accidentes Laborales', description: 'Tasa de accidentes con tiempo perdido por millón de horas trabajadas.', formula: '(Accidentes con TP × 1,000,000) / Total horas trabajadas', unit: 'ATPT/MMH', frequency: 'MENSUAL', greenMax: 2, yellowMax: 5, formCode: 'F-6209' },
    { name: 'Cumplimiento Normativa Ambiental SENASAG', description: '% de inspecciones ambientales aprobadas sin observaciones.', formula: '(Inspecciones aprobadas / Total inspecciones) × 100', unit: '%', frequency: 'TRIMESTRAL', greenMax: 90, yellowMax: 75, formCode: 'F-6210' },
    { name: 'Disponibilidad Operacional Planta', description: '% del tiempo que la planta operó sin interrupciones no planificadas.', formula: '(Horas operación planificada - Horas parada no planificada) / Horas operación planificada × 100', unit: '%', frequency: 'MENSUAL', greenMax: 95, yellowMax: 85, formCode: 'F-6211' },
  ];

  const kriDefsP3 = [
    { name: 'Tiempo Medio de Reparación (MTTR)', description: 'Tiempo promedio para restaurar equipos críticos tras falla.', formula: 'Suma de tiempos de reparación / Número de fallas', unit: 'horas', frequency: 'MENSUAL', greenMax: 4, yellowMax: 8, formCode: 'F-6211' },
    { name: 'Conformidad Contratos Licitación Pública', description: '% de contratos adjudicados bajo proceso competitivo legalmente correcto.', formula: '(Contratos con proceso correcto / Total contratos > umbral) × 100', unit: '%', frequency: 'TRIMESTRAL', greenMax: 100, yellowMax: 90, formCode: 'F-6209' },
    { name: 'Índice de Vulnerabilidades SCADA Sin Parchear', description: 'Número de CVEs críticos sin aplicar en sistemas OT.', formula: 'Conteo CVE severity ≥ HIGH en inventario SCADA', unit: 'CVEs', frequency: 'MENSUAL', greenMax: 0, yellowMax: 3, formCode: 'F-6212' },
  ];

  // KRI patterns: project 2 has some RED (risk situation)
  const kriP2Patterns = [
    ['GREEN', 'YELLOW', 'YELLOW', 'RED', 'RED', 'YELLOW'],   // Accidentes: malo
    ['GREEN', 'GREEN', 'GREEN', 'YELLOW', 'RED', 'RED'],      // SENASAG: deteriora
    ['GREEN', 'GREEN', 'YELLOW', 'YELLOW', 'YELLOW', 'GREEN'],// Disponibilidad: fluctúa
  ] as const;

  const kriP3Patterns = [
    ['GREEN', 'GREEN', 'GREEN', 'YELLOW', 'GREEN', 'GREEN'], // MTTR: ok
    ['GREEN', 'GREEN', 'GREEN', 'GREEN', 'GREEN', 'GREEN'],  // Contratos: ok
    ['YELLOW', 'YELLOW', 'RED', 'RED', 'YELLOW', 'RED'],     // SCADA: crítico
  ] as const;

  let kriTotal = 0;
  async function seedProjectKRIs(
    projectId: string,
    kriDefs: typeof kriDefsP2,
    patterns: ReadonlyArray<ReadonlyArray<'GREEN' | 'YELLOW' | 'RED'>>,
  ) {
    const comp = compByFormCodeP2;
    for (let k = 0; k < kriDefs.length; k++) {
      const def = kriDefs[k]!;
      const c = comp[def.formCode];
      if (!c) continue;
      const existing = await prisma.kRI.findFirst({ where: { projectId, name: def.name, deletedAt: null } });
      const kri = existing ?? await prisma.kRI.create({
        data: { projectId, componentId: c.id, name: def.name, description: def.description, formula: def.formula, unit: def.unit, frequency: def.frequency, greenMax: def.greenMax, yellowMax: def.yellowMax, isActive: true },
      });
      if (!existing) kriTotal++;

      const pattern = patterns[k] ?? ['GREEN', 'GREEN', 'GREEN', 'GREEN', 'GREEN', 'GREEN'];
      for (let m = 5; m >= 0; m--) {
        const date = new Date(now.getFullYear(), now.getMonth() - m, 15);
        const existsMeas = await prisma.kRIHistory.findFirst({ where: { kriId: kri.id, calculatedAt: date } });
        if (existsMeas) continue;
        const targetStatus = pattern[5 - m] ?? 'GREEN';
        let value: number;
        if (targetStatus === 'GREEN') value = parseFloat((def.greenMax * 0.4).toFixed(2));
        else if (targetStatus === 'YELLOW') value = parseFloat((def.greenMax + (def.yellowMax - def.greenMax) * 0.7).toFixed(2));
        else value = parseFloat((def.yellowMax * 1.4).toFixed(2));
        await prisma.kRIHistory.create({ data: { kriId: kri.id, value, status: targetStatus, calculatedAt: date } });
      }
    }
  }

  await seedProjectKRIs(project2.id, kriDefsP2, kriP2Patterns);
  await seedProjectKRIs(project3.id, kriDefsP3, kriP3Patterns);
  console.log(`  ✅ ${kriTotal} KRIs adicionales con historial 6 meses`);

  // ─── Notificaciones para los auditores ───────────────────────────────────
  console.log('\n  🔔 Creando notificaciones...');
  const notifDefs = [
    { userId: auditor1.id, type: 'WORKFLOW_TRANSITION', title: 'Cuestionario enviado a revisión', message: 'El cuestionario F-6209 del proyecto Cooperativa SF fue enviado a revisión del supervisor.', isRead: false },
    { userId: auditor1.id, type: 'ASSIGNMENT', title: 'Nueva asignación', message: 'Has sido asignado al proyecto "Auditoría de Gestión Municipal - GAMC 2023".', isRead: true },
    { userId: auditor2.id, type: 'WORKFLOW_TRANSITION', title: 'Cuestionario observado', message: 'El cuestionario F-6211 fue observado por el supervisor. Revisar comentarios y reenviar.', isRead: false },
    { userId: auditor2.id, type: 'WORKFLOW_TRANSITION', title: 'Cuestionario aprobado', message: 'El cuestionario F-6212 fue aprobado por el supervisor Carlos Mamani.', isRead: true },
    { userId: auditor3.id, type: 'KRI_ALERT', title: 'Alerta KRI: Indicador en estado ROJO', message: 'El KRI "Índice de Accidentes Laborales" registró valor 7.5 (estado: ROJO) en EMALTA.', isRead: false },
    { userId: auditor3.id, type: 'KRI_ALERT', title: 'Alerta KRI: SCADA sin parchear', message: 'El KRI "Índice de Vulnerabilidades SCADA Sin Parchear" superó umbral ROJO (8 CVEs críticos).', isRead: false },
    { userId: supervisor.id, type: 'WORKFLOW_TRANSITION', title: 'Cuestionario pendiente revisión', message: 'El cuestionario F-6209 de José Gutiérrez está pendiente de tu revisión en proyecto Cooperativa SF.', isRead: false },
    { userId: supervisor.id, type: 'WORKFLOW_TRANSITION', title: 'Cuestionario pendiente aprobación', message: 'El cuestionario F-6211 de YPFB está pendiente de aprobación final.', isRead: false },
    { userId: gerente.id, type: 'RISK_ALERT', title: 'Riesgo CRÍTICO detectado', message: 'Se identificó riesgo CRÍTICO en EMALTA: ausencia de plan de emergencia para derrame de químicos.', isRead: false },
    { userId: gerente.id, type: 'RISK_ALERT', title: 'Riesgo CRÍTICO en GAMC', message: 'Contratos de obra pública con sobreprecios detectados — nivel de riesgo CRÍTICO.', isRead: true },
    { userId: supervisor2.id, type: 'WORKFLOW_TRANSITION', title: 'Cuestionarios pendientes aprobación YPFB', message: '4 cuestionarios del proyecto YPFB están pendientes de tu aprobación final.', isRead: false },
  ];

  let notifCount = 0;
  for (const n of notifDefs) {
    const existing = await prisma.notification.findFirst({ where: { userId: n.userId, title: n.title } });
    if (existing) continue;
    await prisma.notification.create({ data: { userId: n.userId, type: n.type, title: n.title, message: n.message, isRead: n.isRead } });
    notifCount++;
  }
  console.log(`  ✅ ${notifCount} notificaciones`);

  // ─── AuditLog entries para actividad feed ────────────────────────────────
  console.log('\n  📜 Creando entradas de trazabilidad...');
  const auditEntries = [
    { userId: auditor1.id, action: 'CREATE' as const, entityType: 'QuestionResponse', entityId: project1.id, newValues: { note: 'Respuestas F-6209 completadas' } },
    { userId: auditor2.id, action: 'UPDATE' as const, entityType: 'QuestionnaireInstance', entityId: project1.id, newValues: { status: 'PENDIENTE_REVISION' } },
    { userId: supervisor.id, action: 'UPDATE' as const, entityType: 'QuestionnaireInstance', entityId: project1.id, newValues: { status: 'OBSERVADO', comment: 'Se solicita documentación adicional' } },
    { userId: auditor3.id, action: 'CREATE' as const, entityType: 'KRIHistory', entityId: project2.id, newValues: { kriName: 'Accidentes Laborales', value: 7.5, status: 'RED' } },
    { userId: gerente.id, action: 'CREATE' as const, entityType: 'Risk', entityId: project2.id, newValues: { description: 'Riesgo CRÍTICO EMALTA identificado', riskLevel: 'CRITICO' } },
    { userId: auditor3.id, action: 'UPDATE' as const, entityType: 'QuestionnaireInstance', entityId: project3.id, newValues: { status: 'APROBADO', template: 'F-6209' } },
    { userId: supervisor2.id, action: 'UPDATE' as const, entityType: 'QuestionnaireInstance', entityId: project3.id, newValues: { status: 'APROBADO', template: 'F-6212' } },
    { userId: auditor1.id, action: 'UPDATE' as const, entityType: 'QuestionnaireInstance', entityId: project4.id, newValues: { status: 'APROBADO', project: 'GAMC 2023' } },
  ];

  let auditCount = 0;
  for (const e of auditEntries) {
    const recent = await prisma.auditLog.findFirst({ where: { userId: e.userId, entityType: e.entityType, action: e.action, entityId: e.entityId } });
    if (recent) continue;
    await prisma.auditLog.create({ data: { userId: e.userId, action: e.action, entityType: e.entityType, entityId: e.entityId, newValues: e.newValues, ipAddress: '192.168.1.1' } });
    auditCount++;
  }
  console.log(`  ✅ ${auditCount} entradas de auditoría`);

  console.log('\n✅ Datos masivos sembrados');
  console.log('\n📊 Resumen final:');
  const [projCount, clientCount, instCount, riskCount, kriCount, diagCount2, notifTotal] = await Promise.all([
    prisma.auditProject.count({ where: { deletedAt: null } }),
    prisma.client.count({ where: { deletedAt: null } }),
    prisma.questionnaireInstance.count(),
    prisma.risk.count({ where: { deletedAt: null } }),
    prisma.kRI.count({ where: { deletedAt: null } }),
    prisma.expertDiagnosis.count(),
    prisma.notification.count(),
  ]);
  console.log(`  Proyectos: ${projCount} | Clientes: ${clientCount} | Instancias: ${instCount}`);
  console.log(`  Riesgos: ${riskCount} | KRIs: ${kriCount} | Diagnósticos: ${diagCount2} | Notificaciones: ${notifTotal}`);
}

// ─── CGR EXTRAS (Fases A-E) ──────────────────────────────────────────────────
async function seedCGRExtras(adminId: string) {
  console.log('\n📜 Sembrando extras CGR (G/CE-018 v2 — Fases A-E)...');

  // 1. Professional license para usuarios firmantes
  await prisma.user.updateMany({
    where: { role: 'ADMIN', professionalLicense: null },
    data: { professionalLicense: 'CAUB-001234' },
  });
  await prisma.user.updateMany({
    where: { role: 'GERENTE', professionalLicense: null },
    data: { professionalLicense: 'CAUB-005678' },
  });
  await prisma.user.updateMany({
    where: { role: 'SUPERVISOR', professionalLicense: null },
    data: { professionalLicense: 'CAUB-009012' },
  });
  console.log('  ✅ professionalLicense en ADMIN/GERENTE/SUPERVISOR');

  // 2. Project1: entityProfile + strengths + emphasis + reportStage
  const projects = await prisma.auditProject.findMany({
    where: { deletedAt: null },
    select: { id: true, name: true, client: { select: { businessName: true, sector: true } } },
    orderBy: { createdAt: 'asc' },
    take: 2,
  });
  for (let i = 0; i < projects.length; i++) {
    const p = projects[i]!;
    await prisma.auditProject.update({
      where: { id: p.id },
      data: {
        entityProfile: {
          naturaleza_juridica: 'Sociedad de Responsabilidad Limitada',
          sector_economico: p.client.sector ?? 'Servicios',
          tamano_operacional: { empleados: 120 + i * 80, presupuesto: 5_000_000 + i * 8_000_000 },
          cambios_recientes: [
            'Renovación de directorio en gestión 2024',
            'Migración del sistema contable a SAP Business One',
          ],
          evaluaciones_previas: [
            { fecha: '2023-Q4', resultado: 'Eficaz con salvedades', fuente: 'Auditoría externa KPMG' },
            { fecha: '2024-Q2', resultado: 'Eficaz', fuente: 'Auditoría interna UAI' },
          ],
        },
        strengths: [
          'Implementación robusta del Plan Operativo Anual (POA) con indicadores trimestrales',
          'Cultura de control interno fortalecida tras capacitaciones del 2024',
          'Segregación adecuada de funciones en el ciclo de tesorería',
        ],
        paragraphEmphasis:
          'Se sugiere a la Dirección Superior implementar oportunamente las recomendaciones contenidas en el Informe Analítico adjunto, priorizando los controles del componente de Actividades de Control en el ciclo de adquisiciones.',
        reportStage: i === 0 ? ReportStage.INFORME_BORRADOR : ReportStage.EVALUACION_COMPLETA,
      },
    });
  }
  console.log(`  ✅ ${projects.length} proyectos con entityProfile/strengths/reportStage`);

  // 3. Distribución realista de Risk.nature (90% INHERENTE, 5% FRAUDE, 5% CONTROL)
  const risks = await prisma.risk.findMany({ where: { deletedAt: null }, select: { id: true } });
  for (let i = 0; i < risks.length; i++) {
    const r = risks[i]!;
    const nature: RiskNature = i % 20 === 0 ? RiskNature.FRAUDE
      : i % 17 === 0 ? RiskNature.CONTROL
      : RiskNature.INHERENTE;
    await prisma.risk.update({ where: { id: r.id }, data: { nature } });
  }
  console.log(`  ✅ ${risks.length} riesgos con nature distribuida`);

  // 4. SamplingProcedure para primeras 3 instancias de cada proyecto
  const instancesForSampling = await prisma.questionnaireInstance.findMany({
    where: { deletedAt: null, projectId: { in: projects.map((p) => p.id) } },
    select: { id: true, projectId: true },
    take: 6,
  });
  let samplingCount = 0;
  for (let i = 0; i < instancesForSampling.length; i++) {
    const inst = instancesForSampling[i]!;
    const existing = await prisma.samplingProcedure.findFirst({ where: { instanceId: inst.id, deletedAt: null } });
    if (existing) continue;
    const isStat = i % 2 === 0;
    await prisma.samplingProcedure.create({
      data: {
        instanceId: inst.id,
        type: isStat ? SamplingType.ESTADISTICO : SamplingType.CRITERIO,
        universo: 500 + i * 100,
        muestra: 30 + i * 5,
        confianza: isStat ? 95 : null,
        errorTolerable: isStat ? 5 : null,
        criterio: isStat ? null : 'Selección por riesgo y materialidad — operaciones >50K BOB',
        metodologia: isStat
          ? 'Muestreo aleatorio simple sobre el universo de operaciones del período, con tablas de números aleatorios.'
          : 'Muestreo a criterio del auditor priorizando operaciones de mayor materialidad y aquellas con desvíos previos identificados.',
        hallazgos: i % 3 === 0 ? 'Desvíos detectados en 3 de la muestra — refuerzo de control requerido.' : null,
      },
    });
    samplingCount++;
  }
  console.log(`  ✅ ${samplingCount} procedimientos de muestreo`);

  // 4.5. Backfill deficiencyType en respuestas legacy (NULL) — Tabla Nº 5
  const legacyResponses = await prisma.questionResponse.findMany({
    where: { deficiencyType: null, designAnswer: { not: 'NA' } },
    select: { id: true, designAnswer: true, complianceScore: true, instance: { select: { template: { select: { escala: true } } } } },
  });
  let backfilled = 0;
  for (const r of legacyResponses) {
    const dstr = deriveDeficiencyTypeStr(r.designAnswer, r.complianceScore, r.instance.template.escala === 'BINARIA' ? 1 : 3);
    if (!dstr) continue;
    const dtype = DeficiencyType[dstr as DeficiencyTypeStr] ?? null;
    if (!dtype) continue;
    await prisma.questionResponse.update({ where: { id: r.id }, data: { deficiencyType: dtype } });
    backfilled++;
  }
  console.log(`  ✅ ${backfilled} respuestas legacy con deficiencyType backfill`);

  // 5. Auto-popular ControlDeficiency a partir de QuestionResponse con deficiencyType != NINGUNA
  const allInstances = await prisma.questionnaireInstance.findMany({
    where: { deletedAt: null },
    select: { id: true },
  });
  let deficiencyCount = 0;
  for (const inst of allInstances) {
    // Skip si ya hay deficiencias activas
    const already = await prisma.controlDeficiency.count({ where: { instanceId: inst.id, deletedAt: null } });
    if (already > 0) continue;

    // CPO por componente del último diagnóstico
    const diag = await prisma.expertDiagnosis.findFirst({
      where: { instanceId: inst.id },
      orderBy: { createdAt: 'desc' },
      select: { cgrEvaluation: true },
    });
    const cpoByComp = new Map<string, number>();
    if (diag?.cgrEvaluation) {
      const cgr = diag.cgrEvaluation as unknown as { components?: Array<{ componentId: string; cpo: number }> };
      for (const c of cgr.components ?? []) cpoByComp.set(c.componentId, c.cpo);
    }

    const responses = await prisma.questionResponse.findMany({
      where: {
        instanceId: inst.id,
        deficiencyType: { in: [DeficiencyType.CONTROL_INEXISTENTE, DeficiencyType.CONTROL_NO_DISENADO, DeficiencyType.CONTROL_MAL_APLICADO] },
      },
      select: {
        id: true,
        deficiencyType: true,
        mainQuestion: { select: { id: true, text: true, factor: { select: { id: true, name: true, component: { select: { id: true, name: true } } } } } },
      },
      take: 20,
    });

    if (responses.length === 0) continue;

    const rows = responses.map((r) => {
      const componentId = r.mainQuestion.factor.component.id;
      const cpo = cpoByComp.get(componentId) ?? 0.5;
      const sig: SignificatividadDeficiencia = cpo >= 0.67
        ? SignificatividadDeficiencia.NO_SIGNIFICATIVAS
        : cpo >= 0.34
          ? SignificatividadDeficiencia.SIGNIFICATIVAS
          : SignificatividadDeficiencia.MUY_SIGNIFICATIVAS;
      const dtype = r.deficiencyType as DeficiencyType;
      const sample = dtype === DeficiencyType.CONTROL_INEXISTENTE
        ? { causa: 'Ausencia de procedimiento documentado para el control evaluado.', efecto: 'Riesgo de procesos no controlados con impacto financiero o de cumplimiento.' }
        : dtype === DeficiencyType.CONTROL_MAL_APLICADO
          ? { causa: 'Aplicación inconsistente del control existente por falta de capacitación del personal.', efecto: 'Pérdida de efectividad del control con desvíos no detectados oportunamente.' }
          : { causa: 'Diseño formal del control no implantado.', efecto: 'Aunque la operación es efectiva, no existe respaldo documental para auditoría.' };
      return {
        instanceId: inst.id,
        responseId: r.id,
        componentId,
        factorId: r.mainQuestion.factor.id,
        deficiencyType: dtype,
        significatividad: sig,
        titulo: `${dtype === DeficiencyType.CONTROL_INEXISTENTE ? 'Control inexistente' : dtype === DeficiencyType.CONTROL_MAL_APLICADO ? 'Control mal aplicado' : 'Control no diseñado'} — ${r.mainQuestion.text.slice(0, 80)}`,
        condicion: r.mainQuestion.text.slice(0, 2000),
        criterio: 'El control definido en el cuestionario debe estar diseñado, implantado y funcionar oportunamente conforme a la Ley N° 1178 (SAFCO) y a los reglamentos aplicables.',
        causa: sample.causa,
        efecto: sample.efecto,
        recomendacion: 'Diseñar, formalizar e implementar el control identificado, con responsable y plazo definidos en un plan de mitigación.',
        auditorId: adminId,
      };
    });

    if (rows.length > 0) {
      const res = await prisma.controlDeficiency.createMany({ data: rows });
      deficiencyCount += res.count;
    }
  }
  console.log(`  ✅ ${deficiencyCount} deficiencias documentadas`);

  // Verificación integridad
  const [defCount, sampCount, projWithProfile, risksByNature] = await Promise.all([
    prisma.controlDeficiency.count({ where: { deletedAt: null } }),
    prisma.samplingProcedure.count({ where: { deletedAt: null } }),
    prisma.auditProject.count({ where: { deletedAt: null, entityProfile: { not: undefined } } }),
    prisma.risk.groupBy({ by: ['nature'], where: { deletedAt: null }, _count: { _all: true } }),
  ]);
  console.log(`  📊 CGR: ${defCount} deficiencias · ${sampCount} muestreos · ${projWithProfile} proyectos con entityProfile`);
  console.log(`  📊 Riesgos por naturaleza: ${risksByNature.map((r) => `${r.nature}=${r._count._all}`).join(', ')}`);
}

// ─── Proyectos adicionales por cliente (volumen: 2-3 por cliente) ────────────
function isPublicClient(c: { businessName: string; sector: string | null }): boolean {
  const s = `${c.businessName} ${c.sector ?? ''}`.toLowerCase();
  return /gobierno|municipal|gobernaci|ypfb|universidad|caja|públic|estatal|alcald/.test(s);
}

async function seedAdditionalProjects(adminId: string) {
  console.log('\n🏗️  Sembrando proyectos adicionales por cliente (volumen)...');

  const gerente = await prisma.user.findUnique({ where: { email: 'maria.flores@deltaconsult.bo' } });
  const supervisor = await prisma.user.findUnique({ where: { email: 'carlos.mamani@deltaconsult.bo' } });
  const supervisor2 = await prisma.user.findUnique({ where: { email: 'patricia.alonzo@deltaconsult.bo' } });
  const auditor1 = await prisma.user.findUnique({ where: { email: 'jose.gutierrez@deltaconsult.bo' } });
  const auditor2 = await prisma.user.findUnique({ where: { email: 'ana.quispe@deltaconsult.bo' } });
  const auditor3 = await prisma.user.findUnique({ where: { email: 'luis.torrico@deltaconsult.bo' } });
  if (!gerente || !supervisor || !supervisor2 || !auditor1 || !auditor2 || !auditor3) throw new Error('Usuarios base no encontrados (proyectos adicionales)');

  const supervisors = [supervisor, supervisor2];
  const auditors = [auditor1, auditor2, auditor3];

  const clients = await prisma.client.findMany({
    where: { deletedAt: null },
    select: { id: true, businessName: true, sector: true },
    orderBy: { createdAt: 'asc' },
  });
  const templates = await prisma.questionnaireTemplate.findMany({ where: { formCode: { in: ['F-6209', 'F-6210', 'F-6211', 'F-6212', 'F-6213'] } } });
  const tmplByCode = Object.fromEntries(templates.map((t) => [t.formCode, t]));

  // Cuántos proyectos EXTRA por cliente (los 2 primeros: +2; resto: +1) → ~12 total con los base
  const extraByIndex = [2, 2, 1, 1, 1];
  const STATUSES = ['EN_PROGRESO', 'EN_REVISION', 'APROBADO', 'PLANIFICACION', 'CERRADO'] as const;
  const QUALITIES: ResponseQuality[] = ['bueno', 'medio', 'deficiente', 'excelente'];
  const FORMS_FOR_EXTRA = ['F-6209', 'F-6210', 'F-6211'];

  let projCount = 0, instCount = 0;
  let diag = 0;

  for (let ci = 0; ci < clients.length; ci++) {
    const client = clients[ci]!;
    const pub = isPublicClient(client);
    const extra = extraByIndex[ci] ?? 1;

    for (let j = 0; j < extra; j++) {
      const status = STATUSES[(ci + j) % STATUSES.length]!;
      const year = 2025 + ((ci + j) % 2); // 2025 / 2026
      const sup = supervisors[(ci + j) % supervisors.length]!;
      const scope = pub
        ? `Evaluación del proceso de control interno conforme a la Ley N° 1178 (SAFCO) y la Guía G/CE-018 v2 de la CGE para la gestión ${year}. Alcance sobre ejecución presupuestaria, contratación pública, gestión de activos y rendición de cuentas.`
        : `Evaluación del sistema de control interno bajo el marco COSO (buena práctica internacional, sin cumplimiento SAFCO) para la gestión ${year}. Alcance sobre los procesos sustantivos, gestión de riesgos y actividades de control.`;

      const project = await prisma.auditProject.create({
        data: {
          clientId: client.id,
          name: `${pub ? 'Auditoría de Gestión' : 'Evaluación Control Interno'} ${year} — ${client.businessName.slice(0, 28)} (#${j + 2})`,
          evaluationPeriodStart: new Date(`${year}-01-01`),
          evaluationPeriodEnd: new Date(`${year}-12-31`),
          scope,
          status,
          managerId: gerente.id,
          supervisorId: sup.id,
        },
      });
      projCount++;

      // Asignar 1-2 auditores
      const assigned = [auditors[(ci + j) % auditors.length]!, auditors[(ci + j + 1) % auditors.length]!];
      for (const au of [...new Set(assigned.map((a) => a.id))]) {
        await prisma.projectAuditor.create({ data: { projectId: project.id, auditorId: au } });
      }

      // PLANIFICACION → sin instancias; resto → 3 instancias con respuestas
      if (status === 'PLANIFICACION') continue;

      for (let f = 0; f < FORMS_FOR_EXTRA.length; f++) {
        const code = FORMS_FOR_EXTRA[f]!;
        const tmpl = tmplByCode[code];
        if (!tmpl) continue;
        const auditor = assigned[f % assigned.length]!;
        const quality = QUALITIES[(ci + j + f) % QUALITIES.length]!;
        const inst = await prisma.questionnaireInstance.create({
          data: { projectId: project.id, templateId: tmpl.id, auditorId: auditor.id, status: 'EN_PROGRESO' },
        });
        instCount++;
        await seedResponsesForInstance(inst.id, tmpl.id, quality, auditor.fullName);

        // Diagnosticar ANTES de aprobar: una instancia APROBADO ya no admite diagnóstico.
        // FORMS_FOR_EXTRA empieza por F-6209, así el Ambiente de Control ya está disponible.
        if (await runExpertDiagnosisForInstance(inst.id, adminId)) diag++;

        // Estado final coherente: APROBADO/EN_REVISION/CERRADO → aprobar la instancia
        if (status === 'APROBADO' || status === 'CERRADO') {
          await prisma.questionnaireInstance.update({ where: { id: inst.id }, data: { status: 'APROBADO' } });
          await prisma.workflowTransition.createMany({
            data: [
              { instanceId: inst.id, projectId: project.id, fromStatus: 'EN_PROGRESO', toStatus: 'PENDIENTE_REVISION', userId: auditor.id, comment: 'Cuestionario completado.' },
              { instanceId: inst.id, projectId: project.id, fromStatus: 'PENDIENTE_REVISION', toStatus: 'PENDIENTE_APROBACION', userId: sup.id, comment: 'Revisión satisfactoria.' },
              { instanceId: inst.id, projectId: project.id, fromStatus: 'PENDIENTE_APROBACION', toStatus: 'APROBADO', userId: sup.id, comment: 'Aprobado.' },
            ],
          });
        } else if (status === 'EN_REVISION') {
          await prisma.questionnaireInstance.update({ where: { id: inst.id }, data: { status: 'PENDIENTE_REVISION' } });
          await prisma.workflowTransition.create({
            data: { instanceId: inst.id, projectId: project.id, fromStatus: 'EN_PROGRESO', toStatus: 'PENDIENTE_REVISION', userId: auditor.id, comment: 'Enviado a revisión.' },
          });
        }
      }

      // 1-2 riesgos del proyecto
      const comp = await prisma.cosoComponent.findFirst({ where: { templateId: tmplByCode['F-6209']!.id } });
      if (comp) {
        const p = 3 + ((ci + j) % 3); // 3-5
        const imp = 3 + ((ci + j + 1) % 3);
        const lvl = computeRiskLevel(p, imp);
        await prisma.risk.create({
          data: {
            projectId: project.id, componentId: comp.id,
            description: pub
              ? 'Debilidad en el control de la ejecución presupuestaria y la documentación de respaldo de gastos.'
              : 'Debilidad en la segregación de funciones y en la formalización de procedimientos de control.',
            probability: p, impact: imp, riskLevel: lvl, category: pub ? 'Gestión Pública' : 'Control Interno',
            responsibleUserId: sup.id, status: 'ABIERTO',
          },
        });
      }
    }
  }

  console.log(`  ✅ ${projCount} proyectos adicionales · ${instCount} instancias · ${diag} diagnósticos`);
}

// ─── CAPA ERM (COSO ERM 2004 — gestión, aditiva) ─────────────────────────────
async function seedErmLayer() {
  console.log('\n🎯 Sembrando capa ERM (COSO ERM 2004)...');

  const projects = await prisma.auditProject.findMany({
    where: { deletedAt: null },
    select: { id: true, name: true, clientId: true, supervisorId: true },
  });

  const CATS = [
    ObjectiveCategory.ESTRATEGICO,
    ObjectiveCategory.OPERATIVO,
    ObjectiveCategory.REPORTE,
    ObjectiveCategory.CUMPLIMIENTO,
  ] as const;

  const OBJ_TITLE: Record<ObjectiveCategory, string> = {
    ESTRATEGICO: 'Fortalecer la sostenibilidad institucional y el cumplimiento de la misión',
    OPERATIVO: 'Asegurar la eficiencia y continuidad de los procesos operativos clave',
    REPORTE: 'Garantizar la confiabilidad e integridad de la información financiera y de gestión',
    CUMPLIMIENTO: 'Cumplir el marco legal y regulatorio aplicable a la entidad',
  };
  const OBJ_DESC: Record<ObjectiveCategory, string> = {
    ESTRATEGICO: 'Objetivo estratégico orientado a la creación y preservación de valor de la entidad en el horizonte de la auditoría.',
    OPERATIVO: 'Objetivo operativo sobre el uso eficaz y eficiente de los recursos en los procesos sustantivos.',
    REPORTE: 'Objetivo de reporte sobre la calidad, oportunidad y transparencia de la información interna y externa.',
    CUMPLIMIENTO: 'Objetivo de cumplimiento de leyes, reglamentos y normativa sectorial aplicable.',
  };
  // Tolerancia (score residual P×I máximo aceptable, 1-25) por categoría
  const TOLERANCE: Record<ObjectiveCategory, number> = { ESTRATEGICO: 12, OPERATIVO: 9, REPORTE: 9, CUMPLIMIENTO: 6 };

  // 1. Objetivos por proyecto (4 categorías)
  const objByProjCat = new Map<string, Map<ObjectiveCategory, string>>();
  let objCount = 0;
  for (const p of projects) {
    const m = new Map<ObjectiveCategory, string>();
    for (let i = 0; i < CATS.length; i++) {
      const cat = CATS[i]!;
      const obj = await prisma.objective.create({
        data: {
          projectId: p.id,
          code: `OBJ-${String(i + 1).padStart(2, '0')}`,
          title: OBJ_TITLE[cat],
          description: OBJ_DESC[cat],
          category: cat,
          toleranceThreshold: TOLERANCE[cat],
          ownerUserId: p.supervisorId,
          status: 'ACTIVO',
        },
      });
      m.set(cat, obj.id);
      objCount++;
    }
    objByProjCat.set(p.id, m);
  }
  console.log(`  ✅ ${objCount} objetivos (${projects.length} proyectos × 4 categorías)`);

  // 2. Eventos de riesgo (AMENAZA / OPORTUNIDAD) ligados a objetivos
  const EV_DEFS: { type: EventType; cat: ObjectiveCategory; title: string; source: string }[] = [
    { type: EventType.AMENAZA, cat: ObjectiveCategory.OPERATIVO, title: 'Interrupción de procesos operativos por falla tecnológica o de proveedores críticos', source: 'Interno / Tecnológico' },
    { type: EventType.AMENAZA, cat: ObjectiveCategory.CUMPLIMIENTO, title: 'Cambios regulatorios que incrementan la exigencia de cumplimiento normativo', source: 'Externo / Regulatorio' },
    { type: EventType.OPORTUNIDAD, cat: ObjectiveCategory.ESTRATEGICO, title: 'Digitalización de procesos que mejora la eficiencia y el control interno', source: 'Mercado / Tecnología' },
  ];
  let evCount = 0;
  for (const p of projects) {
    const m = objByProjCat.get(p.id)!;
    for (const e of EV_DEFS) {
      await prisma.riskEvent.create({
        data: {
          projectId: p.id,
          objectiveId: m.get(e.cat) ?? null,
          title: e.title,
          description: `Evento identificado en la fase de identificación de eventos (COSO ERM) que puede afectar el objetivo de categoría ${e.cat.toLowerCase()}.`,
          type: e.type,
          source: e.source,
          status: 'ABIERTO',
        },
      });
      evCount++;
    }
  }
  console.log(`  ✅ ${evCount} eventos de riesgo (AMENAZA/OPORTUNIDAD)`);

  // 3. Apetito por cliente (3 de 4 categorías; REPORTE sin apetito → withinAppetite null)
  const clients = await prisma.client.findMany({ where: { deletedAt: null }, select: { id: true } });
  const APPETITE: { cat: ObjectiveCategory; level: AppetiteLevel; max: number; stmt: string }[] = [
    { cat: ObjectiveCategory.ESTRATEGICO, level: AppetiteLevel.MODERADO, max: 12, stmt: 'La entidad acepta un apetito moderado en objetivos estratégicos, priorizando la sostenibilidad de largo plazo.' },
    { cat: ObjectiveCategory.OPERATIVO, level: AppetiteLevel.MODERADO, max: 10, stmt: 'Apetito moderado en la operación; la exposición residual no debe comprometer la continuidad del servicio.' },
    { cat: ObjectiveCategory.CUMPLIMIENTO, level: AppetiteLevel.BAJO, max: 6, stmt: 'Apetito bajo: tolerancia mínima frente a incumplimientos legales y regulatorios.' },
  ];
  let appCount = 0;
  for (const c of clients) {
    for (const a of APPETITE) {
      await prisma.riskAppetite.create({
        data: { clientId: c.id, category: a.cat, level: a.level, maxExposureScore: a.max, statement: a.stmt },
      });
      appCount++;
    }
  }
  console.log(`  ✅ ${appCount} apetitos de riesgo (${clients.length} clientes × 3 categorías; REPORTE deliberadamente sin apetito)`);

  // 4. Enriquecer riesgos existentes: inherente=P×I, residual (mitad reducidos), residualLevel
  //    vía computeRiskLevel, responseStrategy, y vínculo a objetivo por categoría.
  const risks = await prisma.risk.findMany({
    where: { deletedAt: null, origin: RiskOrigin.MANUAL },
    select: { id: true, projectId: true, probability: true, impact: true },
    orderBy: { createdAt: 'asc' },
  });
  let enriched = 0;
  for (let i = 0; i < risks.length; i++) {
    const r = risks[i]!;
    const cat = CATS[i % CATS.length]!;
    const objectiveId = objByProjCat.get(r.projectId)?.get(cat) ?? null;
    // Mitad reducidos (residual < inherente, respuesta REDUCIR); el resto mantiene alta
    // exposición para que algunas categorías queden SOBRE apetito y sobre tolerancia.
    const reduce = i % 2 === 0;
    const residualProbability = reduce ? Math.max(1, r.probability - 2) : r.probability;
    const residualImpact = reduce ? Math.max(1, r.impact - 1) : r.impact;
    const residualLevel = computeRiskLevel(residualProbability, residualImpact);
    const responseStrategy: RiskResponseStrategy = reduce
      ? RiskResponseStrategy.REDUCIR
      : r.probability * r.impact >= 16
        ? RiskResponseStrategy.EVITAR
        : r.probability * r.impact >= 9
          ? RiskResponseStrategy.COMPARTIR
          : RiskResponseStrategy.ACEPTAR;
    await prisma.risk.update({
      where: { id: r.id },
      data: {
        inherentProbability: r.probability,
        inherentImpact: r.impact,
        residualProbability,
        residualImpact,
        residualLevel,
        responseStrategy,
        objectiveId,
      },
    });
    enriched++;
  }
  console.log(`  ✅ ${enriched} riesgos enriquecidos (inherente/residual/respuesta/objetivo)`);

  // 5. Riesgos DERIVADOS de deficiencias significativas (origin=DERIVADO_DEFICIENCIA)
  const sigDefs = await prisma.controlDeficiency.findMany({
    where: { deletedAt: null, significatividad: { in: [SignificatividadDeficiencia.MUY_SIGNIFICATIVAS, SignificatividadDeficiencia.SIGNIFICATIVAS] } },
    select: { id: true, componentId: true, titulo: true, significatividad: true, instance: { select: { projectId: true } } },
    take: 8,
  });
  let derived = 0;
  for (const d of sigDefs) {
    const exists = await prisma.risk.findFirst({ where: { sourceDeficiencyId: d.id, deletedAt: null } });
    if (exists) continue;
    const pxi = d.significatividad === SignificatividadDeficiencia.MUY_SIGNIFICATIVAS ? { p: 4, i: 5 } : { p: 3, i: 4 };
    const riskLevel = computeRiskLevel(pxi.p, pxi.i);
    const objectiveId = objByProjCat.get(d.instance.projectId)?.get(ObjectiveCategory.CUMPLIMIENTO) ?? null;
    await prisma.risk.create({
      data: {
        projectId: d.instance.projectId,
        componentId: d.componentId,
        description: `Riesgo derivado de deficiencia significativa: ${d.titulo.slice(0, 160)}`,
        probability: pxi.p,
        impact: pxi.i,
        riskLevel,
        nature: RiskNature.CONTROL,
        category: 'Derivado de deficiencia',
        responsibleUserId: null,
        status: 'ABIERTO',
        origin: RiskOrigin.DERIVADO_DEFICIENCIA,
        sourceDeficiencyId: d.id,
        inherentProbability: pxi.p,
        inherentImpact: pxi.i,
        residualProbability: pxi.p,
        residualImpact: pxi.i,
        residualLevel: riskLevel,
        responseStrategy: RiskResponseStrategy.REDUCIR,
        objectiveId,
      },
    });
    derived++;
  }
  console.log(`  ✅ ${derived} riesgos derivados de deficiencias (origin=DERIVADO_DEFICIENCIA)`);

  // Verificación de coherencia del portafolio (dentro/sobre apetito)
  const { appetiteService } = await import('../src/modules/appetite/appetite.service.js');
  let withinCount = 0, overCount = 0, nullCount = 0;
  for (const p of projects) {
    const byCat = await appetiteService.computeProjectPortfolio(p.id);
    for (const c of byCat) {
      if (c.withinAppetite === true) withinCount++;
      else if (c.withinAppetite === false) overCount++;
      else nullCount++;
    }
  }
  console.log(`  📊 Portafolio ERM: ${withinCount} categorías DENTRO de apetito · ${overCount} SOBRE apetito · ${nullCount} sin apetito (REPORTE)`);
  console.log('✅ Capa ERM sembrada');
}

main()
  .catch((e) => { console.error('❌ Error:', e); process.exit(1); })
  .finally(() => Promise.all([prisma.$disconnect(), closeRedis()]));

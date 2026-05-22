import { PrismaClient } from '../src/generated/prisma/client.js';
import { PrismaPg } from '@prisma/adapter-pg';
import bcrypt from 'bcrypt';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import 'dotenv/config';

const adapter = new PrismaPg({ connectionString: process.env['DATABASE_URL']! });
const prisma = new PrismaClient({ adapter });

type Pregunta = { order: number; text: string; subitems: string[] };
type FactorNode = {
  order: number;
  name: string;
  code?: string;
  optimo: number;
  preguntas?: Pregunta[];
  factores?: FactorNode[];
  sistemas?: FactorNode[];
  subcomponentes?: FactorNode[];
};
type Formulario = {
  code: string;
  component: string;
  optimoTotal: number;
  factores?: FactorNode[];
  subcomponentes?: FactorNode[];
  preguntas?: Pregunta[];
};
type Canonical = { formularios: Formulario[] };

const FORM_DESCRIPTIONS: Record<string, string> = {
  'F-6209': 'Cuestionario para evaluar el componente Ambiente de Control',
  'F-6210': 'Cuestionario para evaluar el componente Evaluación de Riesgos',
  'F-6211': 'Cuestionario para evaluar el componente Actividades de Control',
  'F-6212': 'Cuestionario para evaluar el componente Información y Comunicación',
  'F-6213': 'Cuestionario para evaluar el componente Supervisión',
};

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

    const { designAnswer, complianceScore } = generateResponse(i, quality);
    const response = await prisma.questionResponse.create({
      data: {
        instanceId,
        mainQuestionId: q.id,
        designAnswer,
        complianceScore,
        doneBy: auditorName,
        workPaperRef: designAnswer === 'SI' ? `PT-${(i + 1).toString().padStart(3, '0')}` : null,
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

async function main() {
  console.log('🌱 Iniciando seed...');

  // ─── Admin ────────────────────────────────────────────────────────────────
  const passwordHash = await bcrypt.hash('Admin@Delta2024!', 12);
  const admin = await prisma.user.findUnique({ where: { email: 'admin@deltaconsult.bo' } })
    ?? await prisma.user.create({
      data: { email: 'admin@deltaconsult.bo', passwordHash, fullName: 'Administrador Delta Consult', role: 'ADMIN', isActive: true },
    });
  console.log(`✅ Admin: ${admin.email}`);

  // ─── Cargar JSON canónico ────────────────────────────────────────────────
  const candidatePaths = [
    resolve(process.cwd(), 'prisma/canonical-structure.json'),
    resolve(process.cwd(), '../canonical-structure.json'),
    resolve(process.cwd(), 'canonical-structure.json'),
  ];
  const jsonPath = candidatePaths.find((p) => {
    try { readFileSync(p, 'utf8'); return true; } catch { return false; }
  });
  if (!jsonPath) {
    throw new Error(`canonical-structure.json no encontrado. Buscado en: ${candidatePaths.join(', ')}`);
  }
  const canonical: Canonical = JSON.parse(readFileSync(jsonPath, 'utf8'));

  for (const form of canonical.formularios) {
    await seedFormulario(form);
  }

  await seedMembershipAndRules();
  await seedDemoData(admin.id);
  await seedMassiveData(admin.id);

  console.log('\n🎉 Seed completado');
  console.log('Admin:      admin@deltaconsult.bo / Admin@Delta2024!');
  console.log('Gerente:    maria.flores@deltaconsult.bo / Delta@2024!');
  console.log('Supervisor: carlos.mamani@deltaconsult.bo / Delta@2024!');
  console.log('Auditor 1:  jose.gutierrez@deltaconsult.bo / Delta@2024!');
  console.log('Auditor 2:  ana.quispe@deltaconsult.bo / Delta@2024!');
  console.log('Auditor 3:  luis.torrico@deltaconsult.bo / Delta@2024!');
  console.log('Consultor:  roberto.copa@deltaconsult.bo / Delta@2024!');
}

async function seedFormulario(form: Formulario) {
  const template = await prisma.questionnaireTemplate.findUnique({ where: { formCode: form.code } })
    ?? await prisma.questionnaireTemplate.create({
      data: {
        formCode: form.code,
        name: form.component,
        description: FORM_DESCRIPTIONS[form.code] ?? form.component,
        isActive: true,
      },
    });

  const component = await prisma.cosoComponent.findFirst({ where: { templateId: template.id } })
    ?? await prisma.cosoComponent.create({
      data: { name: form.component, orderIndex: 1, templateId: template.id },
    });

  const roots: FactorNode[] = form.factores
    ?? form.subcomponentes
    ?? (form.preguntas ? [{ order: 1, name: form.component, optimo: form.optimoTotal, preguntas: form.preguntas }] : []);

  const totalOptimo = roots.reduce((s, n) => s + n.optimo, 0) || 1;

  let factorCount = 0, questionCount = 0, subitemCount = 0;

  for (let i = 0; i < roots.length; i++) {
    const root = roots[i]!;
    if (root.order == null) root.order = i + 1;
    const res = await createFactorTree(root, component.id, null, totalOptimo);
    factorCount += res.factors;
    questionCount += res.questions;
    subitemCount += res.subitems;
  }

  console.log(`✅ ${form.code} (${form.component}): ${factorCount} factores · ${questionCount} preguntas · ${subitemCount} sub-ítems`);
}

async function createFactorTree(
  node: FactorNode,
  componentId: string,
  parentId: string | null,
  siblingOptimoSum: number,
): Promise<{ factors: number; questions: number; subitems: number }> {
  const influence = parentId === null ? node.optimo / siblingOptimoSum : 0;

  const existing = await prisma.factor.findFirst({ where: { componentId, name: node.name, parentId } });
  const factor = existing ?? await prisma.factor.create({
    data: {
      name: node.name,
      code: node.code ?? null,
      optimalScore: node.optimo,
      influence,
      orderIndex: node.order,
      componentId,
      parentId,
    },
  });

  let totals = { factors: 1, questions: 0, subitems: 0 };

  const children = node.factores ?? node.sistemas ?? node.subcomponentes;
  if (children && children.length > 0) {
    const childSum = children.reduce((s, c) => s + c.optimo, 0) || 1;
    for (let i = 0; i < children.length; i++) {
      const child = children[i]!;
      if (child.order == null) child.order = i + 1;
      const r = await createFactorTree(child, componentId, factor.id, childSum);
      totals.factors += r.factors;
      totals.questions += r.questions;
      totals.subitems += r.subitems;
    }
  }

  if (node.preguntas) {
    for (const p of node.preguntas) {
      const q = await prisma.mainQuestion.findFirst({ where: { factorId: factor.id, orderIndex: p.order } })
        ?? await prisma.mainQuestion.create({ data: { text: p.text, orderIndex: p.order, factorId: factor.id } });
      totals.questions++;

      for (let i = 0; i < p.subitems.length; i++) {
        const text = p.subitems[i]!;
        const existsSub = await prisma.subQuestion.findFirst({ where: { mainQuestionId: q.id, orderIndex: i + 1 } });
        if (!existsSub) {
          await prisma.subQuestion.create({ data: { text, orderIndex: i + 1, mainQuestionId: q.id } });
        }
        totals.subitems++;
      }
    }
  }

  return totals;
}

async function seedMembershipAndRules() {
  const leafFactors = await prisma.factor.findMany({ include: { children: true } });
  const leaves = leafFactors.filter(f => f.children.length === 0);

  const defs = [
    { name: 'Deficiente',    type: 'triangular', parameters: [0.0, 0.0, 0.5] },
    { name: 'Aceptable',     type: 'triangular', parameters: [0.3, 0.5, 0.7] },
    { name: 'Satisfactorio', type: 'triangular', parameters: [0.5, 1.0, 1.0] },
  ];

  let mfCount = 0;
  for (const f of leaves) {
    for (const mf of defs) {
      const exists = await prisma.membershipFunctionConfig.findFirst({ where: { factorId: f.id, name: mf.name } });
      if (!exists) {
        await prisma.membershipFunctionConfig.create({
          data: { factorId: f.id, name: mf.name, type: mf.type, parameters: mf.parameters },
        });
        mfCount++;
      }
    }
  }
  console.log(`✅ ${mfCount} funciones de membresía (${leaves.length} factores hoja)`);

  const components = await prisma.cosoComponent.findMany();
  let ruleCount = 0;
  for (const c of components) {
    const rootFactors = await prisma.factor.findMany({
      where: { componentId: c.id, parentId: null },
      orderBy: { orderIndex: 'asc' },
      take: 2,
    });
    if (rootFactors.length < 2) continue;
    const exists = await prisma.fuzzyRule.findFirst({ where: { componentId: c.id } });
    if (exists) continue;

    for (const level of ['Deficiente', 'Aceptable', 'Satisfactorio']) {
      await prisma.fuzzyRule.create({
        data: {
          componentId: c.id,
          antecedents: [
            { factorId: rootFactors[0]!.id, linguisticValue: level },
            { factorId: rootFactors[1]!.id, linguisticValue: level },
          ],
          consequent: { linguisticValue: level },
          weight: 1.0,
          isActive: true,
        },
      });
      ruleCount++;
    }
  }
  console.log(`✅ ${ruleCount} reglas de inferencia difusa`);
}

// ─── Demo data: contexto Bolivia ──────────────────────────────────────────────
async function seedDemoData(adminId: string) {
  console.log('\n📦 Sembrando datos demo base...');

  const demoPass = await bcrypt.hash('Delta@2024!', 12);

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

  const demoPass = await bcrypt.hash('Delta@2024!', 12);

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

main()
  .catch((e) => { console.error('❌ Error:', e); process.exit(1); })
  .finally(() => prisma.$disconnect());

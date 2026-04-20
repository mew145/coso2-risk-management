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
  const jsonPath = resolve(process.cwd(), '../canonical-structure.json');
  const canonical: Canonical = JSON.parse(readFileSync(jsonPath, 'utf8'));

  for (const form of canonical.formularios) {
    await seedFormulario(form);
  }

  await seedMembershipAndRules();

  console.log('\n🎉 Seed completado');
  console.log('Admin: admin@deltaconsult.bo / Admin@Delta2024!');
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

  // Construir árbol de factores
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
  // Funciones de membresía para factores HOJA (sin hijos)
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

  // Reglas difusas: una regla monotónica por componente usando sus 2 primeros factores raíz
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

main()
  .catch((e) => { console.error('❌ Error:', e); process.exit(1); })
  .finally(() => prisma.$disconnect());

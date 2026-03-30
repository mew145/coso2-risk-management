import { PrismaClient } from '../src/generated/prisma/client.js';
import { PrismaPg } from '@prisma/adapter-pg';
import bcrypt from 'bcrypt';
import 'dotenv/config';

const adapter = new PrismaPg({ connectionString: process.env['DATABASE_URL']! });
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log('🌱 Iniciando seed...');

  // ─── Admin user ───────────────────────────────────────────────────────────
  const passwordHash = await bcrypt.hash('Admin@Delta2024!', 12);

  const existingAdmin = await prisma.user.findUnique({ where: { email: 'admin@deltaconsult.bo' } });
  const admin = existingAdmin ?? await prisma.user.create({
    data: {
      email: 'admin@deltaconsult.bo',
      passwordHash,
      fullName: 'Administrador Delta Consult',
      role: 'ADMIN',
      isActive: true,
    },
  });
  console.log(`✅ Admin: ${admin.email}`);

  // ─── Helper: find or create ───────────────────────────────────────────────
  async function findOrCreateTemplate(formCode: string, name: string, description: string) {
    return await prisma.questionnaireTemplate.findUnique({ where: { formCode } })
      ?? await prisma.questionnaireTemplate.create({ data: { name, formCode, description, isActive: true } });
  }

  async function findOrCreateComponent(name: string, orderIndex: number, templateId: string) {
    return await prisma.cosoComponent.findFirst({ where: { name, templateId } })
      ?? await prisma.cosoComponent.create({ data: { name, orderIndex, templateId } });
  }

  async function findOrCreateFactor(name: string, optimalScore: number, influence: number, orderIndex: number, componentId: string) {
    return await prisma.factor.findFirst({ where: { name, componentId } })
      ?? await prisma.factor.create({ data: { name, optimalScore, influence, orderIndex, componentId } });
  }

  // ─── F-6209: Ambiente de Control ──────────────────────────────────────────
  const f6209 = await findOrCreateTemplate('F-6209', 'Evaluación del Ambiente de Control',
    'Formulario de evaluación del componente Ambiente de Control según el Manual de Control Gubernamental de Bolivia');

  const ambienteControl = await findOrCreateComponent('Ambiente de Control', 1, f6209.id);

  const factoresF6209 = [
    { name: 'Integridad y valores éticos', optimalScore: 35, influence: 0.15, order: 1 },
    { name: 'Competencia profesional', optimalScore: 25, influence: 0.10, order: 2 },
    { name: 'Atmósfera de confianza mutua', optimalScore: 20, influence: 0.08, order: 3 },
    { name: 'Estructura organizacional', optimalScore: 30, influence: 0.12, order: 4 },
    { name: 'Asignación de autoridad y responsabilidad', optimalScore: 25, influence: 0.10, order: 5 },
    { name: 'Políticas y prácticas de recursos humanos', optimalScore: 35, influence: 0.15, order: 6 },
    { name: 'Comité de control', optimalScore: 20, influence: 0.08, order: 7 },
    { name: 'Filosofía y estilo de la dirección', optimalScore: 30, influence: 0.12, order: 8 },
    { name: 'Rendición de cuentas', optimalScore: 30, influence: 0.10, order: 9 },
  ];

  const f6209Factors = [];
  for (const f of factoresF6209) {
    f6209Factors.push(await findOrCreateFactor(f.name, f.optimalScore, f.influence, f.order, ambienteControl.id));
  }
  console.log(`✅ F-6209: ${factoresF6209.length} factores`);

  // ─── F-6210: Evaluación de Riesgos ────────────────────────────────────────
  const f6210 = await findOrCreateTemplate('F-6210', 'Evaluación de Riesgos',
    'Formulario de evaluación del componente Evaluación de Riesgos según el Manual de Control Gubernamental de Bolivia');

  const evalRiesgos = await findOrCreateComponent('Evaluación de Riesgos', 1, f6210.id);

  const factoresF6210 = [
    { name: 'Identificación de riesgos internos', optimalScore: 30, influence: 0.20, order: 1 },
    { name: 'Identificación de riesgos externos', optimalScore: 25, influence: 0.17, order: 2 },
    { name: 'Estimación de probabilidad e impacto', optimalScore: 30, influence: 0.20, order: 3 },
    { name: 'Determinación de respuesta al riesgo', optimalScore: 25, influence: 0.17, order: 4 },
    { name: 'Manejo del cambio', optimalScore: 20, influence: 0.13, order: 5 },
    { name: 'Riesgos relacionados con el fraude', optimalScore: 20, influence: 0.13, order: 6 },
  ];

  const f6210Factors = [];
  for (const f of factoresF6210) {
    f6210Factors.push(await findOrCreateFactor(f.name, f.optimalScore, f.influence, f.order, evalRiesgos.id));
  }
  console.log(`✅ F-6210: ${factoresF6210.length} factores`);

  // ─── F-6211: Actividades de Control ───────────────────────────────────────
  const f6211 = await findOrCreateTemplate('F-6211', 'Actividades de Control',
    'Formulario de evaluación del componente Actividades de Control según el Manual de Control Gubernamental de Bolivia');

  const comp1 = await findOrCreateComponent('Eficacia y Eficiencia de Operaciones', 1, f6211.id);
  const comp2 = await findOrCreateComponent('Confiabilidad de Información Financiera', 2, f6211.id);
  const comp3 = await findOrCreateComponent('Cumplimiento de Leyes y Normas', 3, f6211.id);

  const factoresF6211 = [
    { name: 'Controles sobre adquisiciones', optimalScore: 25, influence: 0.12, order: 1, comp: comp1.id },
    { name: 'Controles sobre activos fijos', optimalScore: 20, influence: 0.10, order: 2, comp: comp1.id },
    { name: 'Controles sobre nómina', optimalScore: 25, influence: 0.12, order: 3, comp: comp1.id },
    { name: 'Controles contables generales', optimalScore: 30, influence: 0.15, order: 1, comp: comp2.id },
    { name: 'Controles sobre ingresos', optimalScore: 25, influence: 0.12, order: 2, comp: comp2.id },
    { name: 'Controles sobre egresos', optimalScore: 25, influence: 0.12, order: 3, comp: comp2.id },
    { name: 'Cumplimiento de normativa legal', optimalScore: 30, influence: 0.15, order: 1, comp: comp3.id },
    { name: 'Cumplimiento de normativa interna', optimalScore: 20, influence: 0.12, order: 2, comp: comp3.id },
  ];

  const f6211Factors = [];
  for (const f of factoresF6211) {
    f6211Factors.push(await findOrCreateFactor(f.name, f.optimalScore, f.influence, f.order, f.comp));
  }
  console.log(`✅ F-6211: ${factoresF6211.length} factores en 3 subcomponentes`);

  // ─── Funciones de membresía difusa ────────────────────────────────────────
  const allFactors = await prisma.factor.findMany();
  const membershipDefs = [
    { name: 'Deficiente',    type: 'triangular', parameters: [0.0, 0.0, 0.5] },
    { name: 'Aceptable',     type: 'triangular', parameters: [0.3, 0.5, 0.7] },
    { name: 'Satisfactorio', type: 'triangular', parameters: [0.5, 1.0, 1.0] },
  ];

  let mfCount = 0;
  for (const factor of allFactors) {
    for (const mf of membershipDefs) {
      const exists = await prisma.membershipFunctionConfig.findFirst({ where: { factorId: factor.id, name: mf.name } });
      if (!exists) {
        await prisma.membershipFunctionConfig.create({
          data: { factorId: factor.id, name: mf.name, type: mf.type, parameters: mf.parameters },
        });
        mfCount++;
      }
    }
  }
  console.log(`✅ ${mfCount} funciones de membresía difusa`);

  // ─── Reglas de inferencia difusa ─────────────────────────────────────────
  const allComponents = await prisma.cosoComponent.findMany({ include: { factors: true } });
  let ruleCount = 0;

  for (const component of allComponents) {
    if (component.factors.length < 2) continue;
    const exists = await prisma.fuzzyRule.findFirst({ where: { componentId: component.id } });
    if (exists) continue;

    const f0 = component.factors[0]!;
    const f1 = component.factors[1]!;

    for (const level of ['Deficiente', 'Aceptable', 'Satisfactorio']) {
      await prisma.fuzzyRule.create({
        data: {
          componentId: component.id,
          antecedents: [{ factorId: f0.id, linguisticValue: level }, { factorId: f1.id, linguisticValue: level }],
          consequent: { linguisticValue: level },
          weight: 1.0,
          isActive: true,
        },
      });
      ruleCount++;
    }
  }
  console.log(`✅ ${ruleCount} reglas de inferencia difusa`);

  console.log('\n🎉 Seed completado');
  console.log('Admin: admin@deltaconsult.bo / Admin@Delta2024!');
}

main()
  .catch((e) => { console.error('❌ Error:', e); process.exit(1); })
  .finally(() => prisma.$disconnect());

/**
 * Sincroniza la base de conocimiento G/CE-018 con la BD y re-diagnostica las instancias
 * (F-6209 primero). NO destructivo: no borra respuestas, proyectos ni clientes
 * (a diferencia de `npm run seed`, que reconstruye los datos demo).
 *
 *   npx tsx scripts/sync-gce018.ts                 # todas las instancias con respuestas
 *   npx tsx scripts/sync-gce018.ts --no-rediagnose # solo base de conocimiento
 *   npx tsx scripts/sync-gce018.ts --project <id>  # re-diagnostica un proyecto
 *
 * La sincronización deja UNA fila AuditLog (entityType 'KnowledgeBase') y cada diagnóstico la suya,
 * a nombre del admin (admin@deltaconsult.bo). Las reglas/MFs ajustadas por el ADMIN se respetan.
 */
import 'dotenv/config';
import { prisma } from '../src/config/prisma.js';
import { closeRedis } from '../src/config/redis.js';
import { syncKnowledgeBase, rediagnoseAll } from '../src/modules/expert/knowledge-base-sync.js';
import { expertService } from '../src/modules/expert/expert.service.js';

async function main() {
  const args = process.argv.slice(2);
  const noRediagnose = args.includes('--no-rediagnose');
  const pIdx = args.indexOf('--project');
  const projectId = pIdx >= 0 ? args[pIdx + 1] : undefined;

  const admin = await prisma.user.findUnique({ where: { email: 'admin@deltaconsult.bo' }, select: { id: true } });
  if (!admin) throw new Error('No existe admin@deltaconsult.bo para firmar el AuditLog');

  const kb = await syncKnowledgeBase(prisma, { userId: admin.id });
  const c = kb.cambios;
  console.log(`🧠 Base de conocimiento ${kb.kbVersion}: ${kb.reglas} reglas · ${kb.recomendaciones} recomendaciones · ${kb.factorMFs} MFs factor · ${kb.outputMFs} MFs salida · ${kb.legacyDesactivadas} legacy desactivadas`);
  console.log(`   cambios: MF factor +${c.mfFactorCreadas}/~${c.mfFactorActualizadas} · MF salida +${c.mfSalidaCreadas}/~${c.mfSalidaActualizadas} · reglas +[${c.reglasCreadas.join(', ')}] ~[${c.reglasActualizadas.join(', ')}] retiradas [${c.reglasRetiradasDesactivadas.join(', ')}] · recomendaciones +[${c.recomendacionesCreadas.join(', ')}] ~[${c.recomendacionesActualizadas.join(', ')}]`);
  const r = kb.respetadas;
  if (r.reglas.length || r.recomendaciones.length || r.mfFactor || r.mfSalida) {
    console.log(`   respetadas (ajuste del ADMIN): reglas [${r.reglas.join(', ')}] · recomendaciones [${r.recomendaciones.join(', ')}] · MF factor ${r.mfFactor} · MF salida ${r.mfSalida}`);
  }

  if (noRediagnose) return;

  const res = await rediagnoseAll(prisma, (id) => expertService.computeDiagnosis(id, admin.id), projectId);
  console.log(`✅ ${res.ok} diagnósticos regenerados (motor v3-gce018)`);
  for (const f of res.fallidos) console.warn(`  ⚠️  ${f.instanceId}: ${f.error}`);
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => Promise.all([prisma.$disconnect(), closeRedis()]));

/**
 * Carga los cuestionarios G/CE-018 v2 (prisma/canonical-structure-v2.json) sin borrar datos.
 * Las plantillas CE/18 anteriores se renombran a "<code>-CE18" (inactivas) y conservan
 * sus instancias. Luego sincroniza la base de conocimiento (MFs para los factores nuevos).
 *
 *   npx tsx scripts/validate-canonical-v2.ts   # validar primero
 *   npx tsx scripts/load-catalog-v2.ts
 */
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { prisma } from '../src/config/prisma.js';
import { loadCatalogV2, type CatalogoV2 } from '../prisma/catalog-v2.js';
import { syncKnowledgeBase } from '../src/modules/expert/knowledge-base-sync.js';

async function main() {
  const path = resolve(process.cwd(), 'prisma/canonical-structure-v2.json');
  const catalogo = JSON.parse(readFileSync(path, 'utf8')) as CatalogoV2;
  const res = await loadCatalogV2(prisma, catalogo);
  for (const r of res) {
    console.log(`${r.formulario}: ${r.accion}${r.legacyRenombrado ? ` (anterior → ${r.legacyRenombrado})` : ''} · ${r.componentes} componente(s) · ${r.factores} factores · ${r.controles} controles`);
  }
  const kb = await syncKnowledgeBase(prisma);
  console.log(`🧠 Base de conocimiento ${kb.kbVersion}: ${kb.factorMFs} MFs de factor · ${kb.outputMFs} MFs de salida`);
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());

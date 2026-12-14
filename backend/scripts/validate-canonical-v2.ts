/**
 * Valida prisma/canonical-structure-v2.json contra los valores impresos en la guía
 * CGE G/CE-018 v2 (cuestionarios F-6209..F-6213, Tabla Nº 5).
 *
 *   cd backend && npx tsx scripts/validate-canonical-v2.ts
 *
 * Reglas (ERROR → exit 1):
 *  - Cada nodo tiene exactamente uno de `grupos` (anidado) o `titulos` (hoja).
 *  - Hoja: nº de controles == optimo; numeración de controles única y con prefijo = nº de título.
 *  - Padre: Σ optimo de hijos == optimo del padre.
 *  - Formulario: Σ optimo de grupos == optimoComponente; totales == {118, 28, 526, 37, 33}; Σ == 742.
 *  - FC impreso ≈ (Σ VO hermanos / n hermanos) / VO (tolerancia 0.001); VOP ≈ Σ VO / n (tol. 0.01).
 * Inconsistencias internas de la guía (p.ej. columna "FC" de Valor Real distinta de la de
 * Valor Óptimo) se reportan como WARNING con referencia de página, sin fallar.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

interface Control { numero: string; texto: string }
interface Titulo { numero: string; titulo: string; enunciado?: string; controles: Control[] }
interface Grupo {
  order: number;
  code?: string;
  name: string;
  nivel: string;
  nombreEnResumen?: string;
  optimo: number;
  fc: number | null;
  fcReal?: number | null;
  vop?: number | null;
  pagina: number;
  paginaResumen?: number;
  grupos?: Grupo[];
  titulos?: Titulo[];
}
interface Formulario {
  code: string;
  component: string;
  optimoComponente: number;
  fcProceso?: number;
  paginaResumen?: number;
  grupos: Grupo[];
}
interface Canonical {
  version: string;
  proceso?: { optimo: number; vop: number; paginaResumen: number };
  formularios: Formulario[];
}

const EXPECTED: Record<string, number> = {
  'F-6209': 118,
  'F-6210': 28,
  'F-6211': 526,
  'F-6212': 37,
  'F-6213': 33,
};
const EXPECTED_TOTAL = 742;
const FC_TOL = 0.001;
const VOP_TOL = 0.01;

const here = dirname(fileURLToPath(import.meta.url));
const file = resolve(here, '../prisma/canonical-structure-v2.json');
const data = JSON.parse(readFileSync(file, 'utf-8')) as Canonical;

const errors: string[] = [];
const warnings: string[] = [];
const rows: { path: string; nivel: string; optimo: number; controles: number; titulos: number; fc: string; ok: string }[] = [];

function countControls(g: Grupo): number {
  if (g.titulos) return g.titulos.reduce((s, t) => s + t.controles.length, 0);
  return (g.grupos ?? []).reduce((s, c) => s + countControls(c), 0);
}
function countTitulos(g: Grupo): number {
  if (g.titulos) return g.titulos.length;
  return (g.grupos ?? []).reduce((s, c) => s + countTitulos(c), 0);
}

/** Verifica FC/VOP impresos de un conjunto de hermanos (cuadro resumen del padre). */
function checkSiblings(siblings: Grupo[], where: string, page: number | undefined) {
  const n = siblings.length;
  const sumVO = siblings.reduce((s, g) => s + g.optimo, 0);
  const meanVO = sumVO / n;
  for (const g of siblings) {
    if (g.fc != null) {
      const expected = meanVO / g.optimo;
      if (Math.abs(g.fc - expected) > FC_TOL) {
        errors.push(`${where} › ${g.name}: FC impreso ${g.fc} ≠ esperado ${expected.toFixed(4)} ((${sumVO}/${n})/${g.optimo}) [pág. ${page ?? '?'}]`);
      }
      if (g.fcReal != null && Math.abs(g.fcReal - g.fc) > FC_TOL) {
        const impliedVO = meanVO / g.fcReal;
        warnings.push(
          `${where} › ${g.name}: la guía imprime FC(Valor Real)=${g.fcReal} distinto de FC(Valor Óptimo)=${g.fc} ` +
            `(implica VO≈${impliedVO.toFixed(2)} con promedio ${meanVO.toFixed(3)}) [pág. PDF ${page ?? '?'}]`,
        );
      }
    }
    if (g.vop != null && Math.abs(g.vop - meanVO) > VOP_TOL) {
      errors.push(`${where} › ${g.name}: VOP impreso ${g.vop} ≠ Σ VO / n = ${meanVO.toFixed(3)} [pág. ${page ?? '?'}]`);
    }
  }
}

function walk(g: Grupo, path: string) {
  const here = `${path} › ${g.code ?? g.name}`;
  const hasG = Array.isArray(g.grupos) && g.grupos.length > 0;
  const hasT = Array.isArray(g.titulos) && g.titulos.length > 0;
  if (hasG === hasT) {
    errors.push(`${here}: el nodo debe tener exactamente uno de "grupos" o "titulos" [pág. ${g.pagina}]`);
  }
  const ctrls = countControls(g);
  let ok = true;

  if (hasT) {
    if (ctrls !== g.optimo) {
      ok = false;
      errors.push(`${here}: ${ctrls} controles ≠ óptimo impreso ${g.optimo} [pág. ${g.pagina}]`);
    }
    const seen = new Set<string>();
    const seenTit = new Set<string>();
    for (const t of g.titulos!) {
      if (seenTit.has(t.numero)) errors.push(`${here}: título ${t.numero} duplicado`);
      seenTit.add(t.numero);
      if (!t.titulo?.trim()) errors.push(`${here}: título ${t.numero} sin texto`);
      if (t.controles.length === 0) warnings.push(`${here}: título ${t.numero} sin controles`);
      t.controles.forEach((c, i) => {
        if (seen.has(c.numero)) {
          ok = false;
          errors.push(`${here}: número de control duplicado ${c.numero}`);
        }
        seen.add(c.numero);
        if (c.numero !== `${t.numero}.${i + 1}`) {
          errors.push(`${here}: control ${c.numero} fuera de secuencia (esperado ${t.numero}.${i + 1})`);
        }
        if (!c.texto?.trim()) errors.push(`${here}: control ${c.numero} sin texto`);
      });
    }
  }
  if (hasG) {
    const sum = g.grupos!.reduce((s, c) => s + c.optimo, 0);
    if (sum !== g.optimo) {
      ok = false;
      errors.push(`${here}: Σ óptimo hijos ${sum} ≠ óptimo ${g.optimo} [pág. ${g.paginaResumen ?? g.pagina}]`);
    }
    if (ctrls !== g.optimo) {
      ok = false;
      errors.push(`${here}: ${ctrls} controles en el subárbol ≠ óptimo ${g.optimo}`);
    }
    checkSiblings(g.grupos!, here, g.paginaResumen);
  }

  rows.push({
    path: here,
    nivel: g.nivel,
    optimo: g.optimo,
    controles: ctrls,
    titulos: countTitulos(g),
    fc: g.fc == null ? '-' : g.fc.toFixed(4),
    ok: ok ? 'OK' : 'ERROR',
  });
  for (const c of g.grupos ?? []) walk(c, here);
}

let total = 0;
const seenCodes = new Set<string>();
for (const f of data.formularios) {
  seenCodes.add(f.code);
  const sum = f.grupos.reduce((s, g) => s + g.optimo, 0);
  const ctrls = f.grupos.reduce((s, g) => s + countControls(g), 0);
  total += ctrls;
  if (sum !== f.optimoComponente) {
    errors.push(`${f.code}: Σ óptimo grupos ${sum} ≠ optimoComponente ${f.optimoComponente}`);
  }
  if (ctrls !== f.optimoComponente) {
    errors.push(`${f.code}: ${ctrls} controles ≠ optimoComponente ${f.optimoComponente}`);
  }
  const exp = EXPECTED[f.code];
  if (exp === undefined) errors.push(`${f.code}: formulario no esperado`);
  else if (f.optimoComponente !== exp) errors.push(`${f.code}: optimoComponente ${f.optimoComponente} ≠ Tabla Nº 5 (${exp})`);
  checkSiblings(f.grupos, f.code, f.paginaResumen);
  rows.push({
    path: `${f.code} ${f.component}`,
    nivel: 'componente',
    optimo: f.optimoComponente,
    controles: ctrls,
    titulos: f.grupos.reduce((s, g) => s + countTitulos(g), 0),
    fc: f.fcProceso == null ? '-' : f.fcProceso.toFixed(4),
    ok: ctrls === f.optimoComponente && sum === f.optimoComponente ? 'OK' : 'ERROR',
  });
  for (const g of f.grupos) walk(g, f.code);
}
for (const code of Object.keys(EXPECTED)) {
  if (!seenCodes.has(code)) errors.push(`Falta el formulario ${code}`);
}
if (total !== EXPECTED_TOTAL) errors.push(`Σ controles del proceso ${total} ≠ ${EXPECTED_TOTAL}`);
if (data.proceso && data.proceso.optimo !== EXPECTED_TOTAL) {
  errors.push(`proceso.optimo ${data.proceso.optimo} ≠ ${EXPECTED_TOTAL}`);
}

// Nivel proceso (Tabla Nº 5): FC por componente
if (data.proceso) {
  const n = data.formularios.length;
  const mean = data.formularios.reduce((s, f) => s + f.optimoComponente, 0) / n;
  if (Math.abs(data.proceso.vop - mean) > VOP_TOL) {
    errors.push(`Proceso: VOP impreso ${data.proceso.vop} ≠ ${mean.toFixed(3)} [pág. ${data.proceso.paginaResumen}]`);
  }
  for (const f of data.formularios) {
    if (f.fcProceso == null) continue;
    const exp = mean / f.optimoComponente;
    if (Math.abs(f.fcProceso - exp) > FC_TOL) {
      errors.push(`Proceso › ${f.code}: FC impreso ${f.fcProceso} ≠ ${exp.toFixed(4)} [pág. ${data.proceso.paginaResumen}]`);
    }
  }
}

// ── Salida ──────────────────────────────────────────────────────────────────
const w = Math.max(...rows.map((r) => r.path.length), 10);
console.log(`\nValidación ${data.version} — ${file}\n`);
console.log(`${'Nodo'.padEnd(w)}  ${'nivel'.padEnd(13)} ${'óptimo'.padStart(6)} ${'ctrls'.padStart(6)} ${'títulos'.padStart(7)} ${'FC'.padStart(8)}  estado`);
console.log('-'.repeat(w + 56));
for (const r of rows) {
  console.log(
    `${r.path.padEnd(w)}  ${r.nivel.padEnd(13)} ${String(r.optimo).padStart(6)} ${String(r.controles).padStart(6)} ${String(r.titulos).padStart(7)} ${r.fc.padStart(8)}  ${r.ok}`,
  );
}
console.log('-'.repeat(w + 56));
console.log(`Σ controles proceso: ${total} (esperado ${EXPECTED_TOTAL})\n`);

for (const m of warnings) console.log(`WARNING  ${m}`);
for (const m of errors) console.log(`ERROR    ${m}`);
console.log(`\n${errors.length} error(es), ${warnings.length} warning(s)`);
process.exit(errors.length > 0 ? 1 : 0);

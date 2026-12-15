# Base de conocimiento del sistema experto — G/CE-018 v2

**Fuente de conocimiento (el "experto"):** Contraloría General del Estado (Bolivia), *Guía para la Evaluación del Proceso de Control Interno* **G/CE-018 v2** (vigencia 12/2008, Res. CGR/295/2008) y sus cuestionarios anexos **F-6209 a F-6213**. Es la versión vigente: la Biblioteca Normativa de la CGE no publica una posterior.

El sistema no se entrena con datos: razona con conocimiento explícito extraído de ese documento. Cada regla, umbral y recomendación cita su página. Lo que la guía no define se declara como **supuesto de diseño**.

| Pieza | Archivo |
|---|---|
| Base de conocimiento (`KB_VERSION = GCE018-KB-6`) | [`engine/knowledge-base/gce018.ts`](../backend/src/modules/expert/engine/knowledge-base/gce018.ts) |
| Reglas de producción (Tablas Nº 5, Nº 6 y p. 79) | [`engine/knowledge-base/gce018-produccion.ts`](../backend/src/modules/expert/engine/knowledge-base/gce018-produccion.ts) |
| Motor de reglas de producción (encadenamiento hacia adelante) | [`engine/production.ts`](../backend/src/modules/expert/engine/production.ts) |
| Motor de inferencia | [`engine/gce018-pipeline.ts`](../backend/src/modules/expert/engine/gce018-pipeline.ts) |
| Motor CGR oficial | [`engine/cgr-engine.ts`](../backend/src/modules/expert/engine/cgr-engine.ts) |
| Memoria de trabajo | [`engine/working-memory.ts`](../backend/src/modules/expert/engine/working-memory.ts) |
| Cuestionarios v2 | [`prisma/canonical-structure-v2.json`](../backend/prisma/canonical-structure-v2.json) + validador [`scripts/validate-canonical-v2.ts`](../backend/scripts/validate-canonical-v2.ts) |
| Pruebas | [`__tests__/gce018-pipeline.test.ts`](../backend/src/modules/expert/engine/__tests__/gce018-pipeline.test.ts), [`production.test.ts`](../backend/src/modules/expert/engine/__tests__/production.test.ts), `cgr-engine.test.ts` |
| Metodología de construcción (Buchanan) | [`METODOLOGIA_BUCHANAN.md`](METODOLOGIA_BUCHANAN.md) |

## 1. Cuestionarios G/CE-018 v2 (hechos de entrada)

- 742 controles calificables: F-6209 118 · F-6210 28 · F-6211 526 · F-6212 37 · F-6213 33 (Tabla Nº 5, p. 52/91). Cada control numerado (1.1, 1.2…) es una `MainQuestion`; los títulos ("1. Título") solo agrupan (`MainQuestion.seccion`, no ponderan).
- Grupos: F-6209 tiene 9 factores; F-6210, 3 subcomponentes; F-6211, 3 subcomponentes, y el tercero (Cumplimiento de Leyes y Normas, 431) contiene 8 sistemas; F-6212, 2; F-6213, 2. Se cargan como árbol de `Factor` (`optimalScore` = óptimo impreso, `influence` = FC impreso).
- Cada formulario es una instancia y un componente CGR.
- Las plantillas CE/18 anteriores (escala 0-5) se conservan como `<code>-CE18`, inactivas, junto con sus instancias.
- Carga **no destructiva**:
  ```bash
  cd backend
  npx tsx scripts/validate-canonical-v2.ts
  npx tsx scripts/load-catalog-v2.ts
  ```
- **Inconsistencias de la propia guía** (el validador las reporta como WARNING):
  - En los cuadros de F-6211 (PDF p. 188-189), la columna FC de *Valor Real* no coincide con la de *Valor Óptimo*. Parece un resto de una versión con SPO de 44 controles.
  - Se usa el FC de Valor Óptimo, como en los demás formularios.

## 2. Conocimiento extraído de la guía

| Conocimiento | Cita (G/CE-018 v2) | Uso |
|---|---|---|
| Eficacia binaria | §5.16.2 f), p. 51: "exclusivamente dos posibilidades: '0' ó '1'" | Plantillas v2: eficacia 0/1 (umbral 1). Plantillas CE/18: 0-5 con umbral 3 |
| Diseño ≠ eficacia | §5.16.2 c), p. 50 | La eficacia no depende de la respuesta de diseño |
| N/A | §5.16.2 a), d), p. 49-50: se deducen del óptimo | Se excluyen del VO y se recalculan los FC |
| CPO | §5.16.2 j), k), p. 52 | Hoja: VR/VO |
| **FC por nivel** | p. 53 a)-g) y cuadros resumen de cada formulario (p. ej. F-6209: "Integridad y valores éticos 18 0.7283 13.11", VOP igual para los 9 factores) | CPO del padre = ΣVRP/ΣVOP = promedio de los CPO de sus hijos con VO > 0 (factor → subcomponente/sistema → componente → PCI) |
| Niveles | Tabla Nº 4, p. 52 | 0.67 ≤ CPO Eficaz · 0.34 ≤ CPO < 0.67 Eficaz con salvedades · < 0.34 Ineficaz |
| PCI eficaz con componentes débiles | p. 81: "Aunque el PCI resulte con una calificación de eficaz podrían existir algunos componentes con una CPO relacionadas con rangos de 2° y 3° nivel" | El PCI **no** se degrada por componentes ineficaces |
| Ambiente de Control | p. 53: "Dicha significatividad estará reconocida en las calificaciones de los componentes" | **Sin ajuste mecánico**; solo una recomendación de priorizarlo |
| Significatividad | Tabla Nº 6, p. 78 | Recomendaciones |

## 3. Reglas de inferencia (Tabla Nº 4)

| Código | Regla |
|---|---|
| GCE-T4-01/02/03 | SI CPO del componente ES {Ineficaz / Eficaz con salvedades / Eficaz} ENTONCES el componente ES ese nivel |
| GCE-PCI-01/02/03 | SI CPO agregado (formulario o PCI, con FC) ES {nivel} ENTONCES ES ese nivel |

**Reglas retiradas** (`REGLAS_RETIRADAS`): la sincronización las desactiva y no las borra, porque los diagnósticos anteriores las citan.

| Código | Motivo |
|---|---|
| GCE-AC-01/02, GCE-PCI-05/06 | Degradaban componentes por un Ambiente de Control ineficaz. La p. 53 dice que ese efecto ya está en las calificaciones; aplicarlo otra vez lo contaba doble |
| GCE-PCI-04 | Forzaba "Eficaz con salvedades" si algún componente era ineficaz; contradice la p. 81 |

### 3.0 Reglas de producción compuestas (KB-6)

El sistema combina dos motores de inferencia sobre la misma memoria de trabajo:

- **Mamdani (difuso)** para magnitudes continuas: CPO → nivel de eficacia, con su incertidumbre cerca de los cortes.
- **Reglas de producción (nítidas)** para hechos simbólicos de cada control: diseño SI/NO, eficacia 0/1 y nivel del componente.

Las reglas de producción se evalúan con un ciclo reconocer–actuar: se equiparan las reglas cuyo antecedente se cumple, se elige la primera por orden de la base (refracción: cada regla dispara una vez por control) y su conclusión se aserta como hecho nuevo. Se repite hasta que ninguna regla es aplicable. Una conclusión que contradice un hecho existente es un error de la base y se rechaza.

| Código | Regla (antecedente compuesto) | Fuente |
|---|---|---|
| GCE-T5-01 | SI diseño = NO **Y** eficacia = 0 ENTONCES control inexistente que afecta la eficacia | Tabla Nº 5, p. 78 |
| GCE-T5-02 | SI diseño = NO **Y** eficacia = 1 ENTONCES control no diseñado que no afecta la eficacia | Tabla Nº 5, p. 78 |
| GCE-T5-03 | SI diseño = SI **Y** eficacia = 0 ENTONCES control no aplicado o mal aplicado | Tabla Nº 5, p. 78 |
| GCE-T5-04 | SI diseño = SI **Y** eficacia = 1 ENTONCES ninguna deficiencia | Tabla Nº 5, p. 78 |
| GCE-T6-01/02/03 | SI existe deficiencia **Y** el componente está en 3° / 2° / 1° nivel ENTONCES la deficiencia es muy significativa / significativa / no significativa | Tabla Nº 6, p. 78; p. 79 |
| GCE-INF-01/02 | SI la deficiencia es muy significativa / significativa ENTONCES se informa bajo ese subtítulo | p. 79 |
| GCE-INF-03 | SI el control es inexistente ENTONCES la condición es "control no aplicado" y la causa es la falta de diseño | p. 79 |
| GCE-INF-04 | SI el control no está diseñado pero funciona ENTONCES se informa solo como control no diseñado | p. 79 |
| GCE-INF-05 | SI el control diseñado no se aplica o se aplica mal ENTONCES la condición es "control no aplicado o mal aplicado" | p. 78-79 |

Las reglas **encadenan**: T5 concluye el tipo de deficiencia, T6 usa ese hecho para clasificarla y las INF usan la significatividad para fijar el subtítulo. En la memoria de trabajo cada disparo queda como hecho `REGLA_PRODUCCION` (`prod:<código>:<pregunta>`) con sus dependencias, así que la cadena de un hallazgo llega hasta la respuesta del auditor.

- **No cambian resultados:** `deriveDeficiencyType` (lo que persiste `upsertResponse` en `QuestionResponse.deficiencyType`) ahora se infiere con estas reglas. Un test exhaustivo compara todo el dominio (diseño × calificación × umbral) contra la implementación nítida anterior, y la significatividad contra `classifyDeficiency(CPO del componente)`.
- **Solo lectura:** están versionadas en código (cambiarlas exige subir `KB_VERSION`) porque determinan datos persistidos. El ADMIN las ve en *Motor experto → Reglas de producción*. Forman parte de `kbHash`.
- **Resumen por componente:** `componentResults[].deficiencias` cuenta controles evaluados, tipos, significatividad y disparos por regla.

### 3.1 Ajustes del ADMIN y sincronización

- **Panel** `/admin/expert-config` (solo ADMIN): MFs de factor y de salida, reglas de inferencia, reglas de recomendación y operadores. Las reglas genéricas (`componentId = null`) y las de alcance PCI se listan una sola vez en **"Base de conocimiento G/CE-018 (global)"**. Activarlas, desactivarlas o editarlas pide confirmación porque el efecto es global.
- **Variables simbólicas** del antecedente: `SELF` (CPO del componente), `AMBIENTE_CONTROL`, `PCI`, `ALGUN_COMPONENTE`. El editor las ofrece junto a los factores.
- **Validación** (`expert-admin.dto.ts`):
  - Los grupos AND/OR necesitan al menos un hijo, porque un AND vacío dispararía con μ = 1.
  - Cada TERM debe tener un factor o una variable.
  - Parámetros de MF según el tipo, todos en [0,1]: triangular a≤b≤c; trapezoidal a≤b≤c≤d; gaussiana σ>0; campana con ancho y pendiente >0; singleton con 1 valor.
  - El PUT de una recomendación no reinyecta valores por defecto (`minMu`).
- **`FuzzyRule.adminOverride`**:
  - Cuando el ADMIN edita o activa/desactiva una regla con `code`, queda en `true`.
  - La sincronización no pisa esas reglas. Si es una regla retirada, tampoco la desactiva. En el resumen aparecen como **respetadas**.
- **MFs y recomendaciones**: no tienen columna de override. Se consideran ajustadas por el ADMIN si existe un `AuditLog` CREATE/UPDATE/DELETE del panel sobre esa fila, y se respetan igual.
- **Borrado**:
  - Una regla con `code` no se borra: `DELETE` responde 400 y sugiere desactivarla, porque los diagnósticos emitidos la citan.
  - Una recomendación con `source` se da de baja lógica (`isActive=false`).
  - El listado del ADMIN incluye las inactivas para poder reactivarlas.
- **Sincronización** (`knowledge-base-sync.ts`):
  - Hace una sola lectura previa y escribe todo dentro de una `$transaction`, con `createMany` para lo que falta. Solo actualiza lo que difiere.
  - Deja **una fila de AuditLog** por ejecución: `entityType 'KnowledgeBase'`, `entityId = KB_VERSION`, y en `newValues` los conteos y los códigos creados, actualizados, retirados y respetados.

## 4. Supuestos de diseño (no definidos por la guía)

| Supuesto | Valor | Justificación |
|---|---|---|
| Transición difusa | ±0.10 alrededor de 0.34 y 0.67 | La guía es nítida. La banda solo mide la incertidumbre cerca del corte: μ = 0.5 en el corte exacto, así que el nivel coincide siempre con la Tabla Nº 4 |

## 5. Recomendaciones

| Código | Se dispara cuando | Fuente |
|---|---|---|
| GCE-REC-PCI-INEFICAZ / SALVEDADES | Agregado en 3° / 2° nivel | p. 78-79; Tablas Nº 4 y Nº 6 |
| GCE-REC-AMBIENTE-CONTROL | Ambiente de Control (de la instancia o del último F-6209 del proyecto, preferentemente APROBADO) ineficaz | p. 53 |
| GCE-REC-COMP-MUY-SIGNIFICATIVAS / SIGNIFICATIVAS | Componente en 3° / 2° nivel | Tabla Nº 6; p. 79 |
| GCE-REC-FACTOR-INEFICAZ | Factor hoja con CPO < 0.34 | §5.16.2 f)-g) |
| GCE-REC-COMP-Y-AMBIENTE | Componente ineficaz **Y** Ambiente de Control ineficaz (no aplica al propio F-6209) | p. 53 |
| GCE-REC-FACTOR-EN-COMP-INEFICAZ | Factor hoja ineficaz **Y** su componente ineficaz → deficiencias muy significativas | Tabla Nº 6, p. 78-79 |
| GCE-REC-FACTOR-EN-COMP-EFICAZ | Factor hoja ineficaz **Y** su componente eficaz → no significativas, pero se registran | Tabla Nº 6, p. 78 |

Las tres últimas son **compuestas**: cruzan dos hechos del caso con el operador Y (t-norma configurada). Las de factor usan la variable simbólica `COMPONENTE` (salida inferida del componente al que pertenece el factor).

## 5.1 Controles sin calificar y N/A

- **Control sin calificar**:
  - Es un control con diseño vacío, o con diseño SI/NO sin calificación de eficacia.
  - No se trata como N/A en silencio: la memoria de trabajo lo registra como `SIN_CALIFICAR`.
  - El diagnóstico se marca **preliminar** (`pciResult.preliminar = true`, `pciResult.controlesSinCalificar = N`).
  - Se emite la advertencia "N controles sin calificar: diagnóstico preliminar (G/CE-018 p. 49: todos los controles deben ser calificados)".
  - El cálculo numérico sigue al motor CGR oficial: el diseño vacío queda fuera del VO y la eficacia vacía cuenta 0.
- **N/A sin `naJustification`**: se emite una advertencia y se informa `pciResult.naSinJustificar` (§5.16.2 d, p. 50).
- **Umbral de eficacia**:
  - Se toma de la escala de la plantilla: `BINARIA` → 1.
  - `ESCALA_0_5` → el `cgrBinaryThreshold` configurado (3 por defecto).
- **Configuración de operadores**:
  - El agregado (formulario o PCI) usa la configuración del único componente de la instancia o la DEFAULT.
  - `aggregationOperator` y `enableMamdani` son columnas legacy que el motor v3 no usa.
- **Ambiente de Control**: en F-6209 no actúa como antecedente de sí mismo.
- **`afectadoPorAmbienteControl`**: se eliminó de la salida porque ya no hay reglas de ajuste.

## 6. Memoria de trabajo y trazabilidad

- Cada diagnóstico guarda en `ExpertDiagnosis.workingMemory` todos los hechos (respuestas → eficacia → CPO con FC → pertenencias → inferencias → recomendaciones), con `derivadoPor`, `fuente` y `dependeDe`.
- **Versionado (ISA 230 ¶15-16):** regenerar no borra el diagnóstico anterior; se marca `supersededAt`.
- **Una instancia APROBADO no puede re-diagnosticarse.**
- `engineVersion = 'v3-gce018'`.
- `pciResult.kbHash`: huella sha256 corta (12 caracteres) de las reglas, recomendaciones y MFs activas, y del umbral, cargados al diagnosticar. Complementa a `KB_VERSION` e identifica los ajustes locales del ADMIN.

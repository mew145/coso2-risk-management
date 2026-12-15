# CGR COMPLIANCE ROADMAP — Delta Consult COSO II

> Plan detallado de implementación para alineación **100% con guía oficial G/CE-018 v2 (12/2008)** de la Contraloría General del Estado de Bolivia.
>
> ## 🔖 Documento normativo de referencia (FUENTE ÚNICA DE VERDAD)
>
> **[Guía para la Evaluación del Proceso de Control Interno — G/CE-018 v2](https://www.contraloria.gob.bo/wp-content/uploads/2022/06/20121217_328.pdf)**
>
> - **Versión vigente:** 2 (única vigente al 2024-2025, no existe v3)
> - **Aprobada:** Resolución CGR/295/2008 del 16/12/2008
> - **Versión 1 anterior:** Resolución CGR/098/2004 (DEROGADA)
> - **Emisor:** Contraloría General del Estado de Bolivia (CGE — antes CGR hasta 2009)
> - **Confirmación vigencia:** [Biblioteca Normativa CGE](https://www.contraloria.gob.bo/biblioteca-normativa/)
>
> ## ⚠️ REGLA CRÍTICA DE IMPLEMENTACIÓN
>
> **Ante CUALQUIER duda durante la implementación de las fases, recurrir SIEMPRE al PDF oficial G/CE-018 v2 como fuente única de verdad.**
>
> No interpretar libremente. No inferir desde "espíritu del documento". Si una métrica, label, threshold, fórmula, estructura de informe o flujo no está explícitamente en el PDF → consultarlo antes de implementar.
>
> Páginas clave para referencia rápida:
> - Pág 49-53 → Metodología calificación + tablas Nº 4 y Nº 5
> - Pág 78-82 → Significatividad deficiencias (Tabla Nº 6) + conclusiones
> - Pág 75-82 → Estructura Informe Ejecutivo (secciones a-i)
> - Pág 82-83 → Estructura Informe Analítico + atributos condición/criterio/causa/efecto
> - Pág 71-74 → 10 cualidades de calidad de informes
> - Pág 64-70 → Comprobación funcionamiento por componente (criterios técnicos)
>
> **Convención:** Cada fase es entregable independiente. ✅ done · ⏳ in progress · ⬜ pending

---

## 0. Resumen ejecutivo

Sistema actual implementa **Mamdani** sobre escala 0-5. Documento G/CE-018 requiere:

- Escala binaria **0/1** (Tabla calificación)
- Etiquetas **Ineficaz / Eficaz con salvedades / Eficaz** (Tabla Nº 4)
- Matriz **Diseño × Eficacia** clasificando tipo de deficiencia (Tabla Nº 5)
- Significatividad de deficiencias **Muy significativas / Significativas / Otras** (Tabla Nº 6)
- Reportes formales: **Informe Ejecutivo** + **Informe Analítico** con estructura obligatoria
- Atributos por deficiencia: **Condición / Criterio / Causa / Efecto**

**Estrategia adoptada:** mantener Mamdani como capa de análisis avanzado, agregar motor CGR oficial paralelo. Auditor obtiene **ambos resultados** en cada diagnóstico.

---

## FASE A — Motor CGR + matriz deficiencias

### A.1 ⬜ Engine CGR oficial

**Touch:**
- Nuevo: `backend/src/modules/expert/engine/cgr-engine.ts`
- Modificar: `backend/src/modules/expert/expert.service.ts`

**Implementación:**

```typescript
// cgr-engine.ts

export interface CGRConfig {
  binaryThreshold: number;        // default 3 (complianceScore≥3 → 1, sino 0)
  totalSystemVO: number;          // default 742 (suma óptimos los 5 componentes)
}

export interface CGRComponentResult {
  componentId: string;
  componentName: string;
  valorOptimo: number;            // VO — suma calificaciones positivas posibles
  factorCorreccion: number;       // FC = (ΣVO / 5) / VO
  valorOptimoProporcional: number;// VOP = VO × FC
  valorReal: number;              // VR — Σ calificaciones reales
  valorRealProporcional: number;  // VRP = VR × FC
  cpo: number;                    // CPO = VR / VO
  nivel: 'EFICAZ' | 'EFICAZ_CON_SALVEDADES' | 'INEFICAZ';
  significatividadDeficiencias: 'NO_SIGNIFICATIVAS' | 'SIGNIFICATIVAS' | 'MUY_SIGNIFICATIVAS';
  naCount: number;                // preguntas N/A que reducen VO
}

export interface CGRSystemResult {
  components: CGRComponentResult[];
  totalVO: number;                // 742
  totalVRP: number;
  cpoSystem: number;              // Σ VRP / 742
  nivelSystem: 'EFICAZ' | 'EFICAZ_CON_SALVEDADES' | 'INEFICAZ';
  conclusion: string;             // texto pre-formado para informe ejecutivo
}

// Fórmulas exactas:
// - Mapping: complianceScore ≥ threshold → 1, sino 0
// - VO (factor) = N° preguntas calificables (excluyendo N/A)
// - VR (factor) = Σ calificaciones binarias
// - CPO (factor) = VR / VO
// - VO (componente) = Σ VO de factores hijos
// - FC = (Σ VO total) / 5 / VO_componente   (igualdad importancia 5 componentes)
// - VOP = VO × FC
// - VRP = VR × FC
// - CPO sistema = Σ VRP / Σ VO

// Tabla Nº 4 (niveles eficacia):
function classifyByCPO(cpo: number): NivelEficacia {
  if (cpo >= 0.67) return 'EFICAZ';
  if (cpo >= 0.34) return 'EFICAZ_CON_SALVEDADES';
  return 'INEFICAZ';
}

// Tabla Nº 6 (significatividad deficiencias):
function classifyDeficiency(cpo: number): SignificatividadDeficiencia {
  if (cpo >= 0.67) return 'NO_SIGNIFICATIVAS';
  if (cpo >= 0.34) return 'SIGNIFICATIVAS';
  return 'MUY_SIGNIFICATIVAS';
}
```

**Done:** ejecutar `cgrEngine.computeDiagnosis(instanceId)` produce CGRSystemResult con los 5 componentes + VO/FC/VOP/VR/VRP exactos.

### A.2 ⬜ Matriz Diseño × Eficacia (Tabla Nº 5)

**Touch:** `backend/prisma/schema.prisma` + nueva migración

**Cambios schema:**

```prisma
enum DeficiencyType {
  CONTROL_INEXISTENTE        // diseño=NO, eficacia=0 → afecta eficacia
  CONTROL_NO_DISENADO        // diseño=NO, eficacia=1 → no afecta eficacia
  CONTROL_MAL_APLICADO       // diseño=SI, eficacia=0 → mal aplicado
  NINGUNA                    // diseño=SI, eficacia=1 → control adecuado
}

model QuestionResponse {
  // ... campos existentes ...
  deficiencyType DeficiencyType?  // derivado al guardar/actualizar respuesta
}
```

**Migración:** `add_deficiency_type` (idempotente, populate inicial con cálculo desde data existente).

**Service:** `instance.service.ts.upsertResponse` calcula `deficiencyType` automáticamente:

```typescript
function deriveDeficiencyType(designAnswer: string | null, complianceScore: number | null, threshold = 3): DeficiencyType | null {
  if (designAnswer === 'NA' || designAnswer === null) return null;
  const eficacia = (complianceScore ?? 0) >= threshold ? 1 : 0;
  if (designAnswer === 'NO' && eficacia === 0) return 'CONTROL_INEXISTENTE';
  if (designAnswer === 'NO' && eficacia === 1) return 'CONTROL_NO_DISENADO';
  if (designAnswer === 'SI' && eficacia === 0) return 'CONTROL_MAL_APLICADO';
  return 'NINGUNA';
}
```

**Done:** cada `QuestionResponse` tiene `deficiencyType` y queries pueden contar por tipo.

### A.3 ⬜ Persistir resultado CGR

**Touch:** `backend/prisma/schema.prisma`

**Cambios:**

```prisma
model ExpertDiagnosis {
  // ... campos existentes (Mamdani) ...
  cgrEvaluation Json?  // CGRSystemResult serializado
}
```

**Done:** `ExpertDiagnosis` ahora contiene ambos resultados (Mamdani + CGR) sin romper estructura existente.

### A.4 ⬜ Engine config dual

**Touch:** `backend/src/modules/expert-admin/expert-admin.service.ts`

**Cambios:**

```prisma
model FuzzyEngineConfig {
  // ... campos existentes ...
  cgrBinaryThreshold Int @default(3)  // configurable por componente
  enableMamdani Boolean @default(true)
  enableCGR Boolean @default(true)
}
```

UI admin permite ajustar threshold y habilitar/deshabilitar motores por componente.

### A.5 ⬜ Tests

**Touch:** `backend/src/modules/expert/engine/__tests__/cgr-engine.test.ts`

**Casos:**
- CPO=1 → Eficaz (1° nivel)
- CPO=0.5 → Eficaz con salvedades (2° nivel)
- CPO=0.2 → Ineficaz (3° nivel)
- N/A reduce VO correctamente
- FC normaliza pesos para igualdad entre 5 componentes
- Matriz Diseño×Eficacia: 4 combinaciones (Tabla Nº 5)
- Threshold configurable (≥3, ≥4)
- Sistema completo con VO=742 → CPO sistema correcto

**Done:** 15+ tests verde.

---

## FASE B — Informe Ejecutivo CGR

### B.1 ⬜ Renderer PDF estructura oficial

**Touch:** `backend/src/modules/reports/renderers/executive-report-cgr.ts`

**Estructura obligatoria** (G/CE-018 §7.2.1):

```
PORTADA
─ Membrete Delta Consult
─ Título: "Informe Ejecutivo sobre la Evaluación del Proceso de Control Interno"
─ Fecha emisión, número correlativo
─ Cliente auditado
─ Período evaluado

CONTENIDO

a) Título
b) Destinatario
   "Señor(a) [Máxima Autoridad Ejecutiva]"
   Justificación: DS 23215 art 35

c) Fecha
   Coincidir con cierre trabajo de campo

d) ANTECEDENTES
   d.1 Orden del trabajo
       - POA UAI / actividad no programada / contrato externo
       - Origen y motivo
   d.2 Objetivo
       - "Determinar la eficacia del proceso de control interno"
       - Categorías evaluadas:
         · Confiabilidad de la información financiera
         · Eficacia y eficiencia de las operaciones
         · Cumplimiento de leyes y normas
   d.3 Alcance
       - Realizada de acuerdo con Normas de Auditoría Gubernamental (M/CE/10)
       - Fecha de corte
       - Disclaimer formal (4 párrafos exactos del PDF):
         · Responsabilidad implantar CI: Dirección Superior
         · Responsabilidad auditor: informar oportunamente
         · Opinión sobre PCI se refiere a momento determinado
         · PCI provee seguridad razonable (no absoluta) — limitaciones costo/beneficio + colusión
   d.4 Metodología
       - Cuestionarios aplicados (F-6209 a F-6213)
       - Pruebas de cumplimiento
       - Técnicas de muestreo utilizadas
       - Motor experto: CGR oficial + Mamdani extendido

e) RESULTADOS DE LA EVALUACIÓN

   e.1 Deficiencias Muy Significativas (CPO < 0.34)
       Por cada componente afectado:
       - [Nombre componente] · CPO=[X.XX] · Nivel: Ineficaz
         Listado títulos de deficiencias:
         · [Título 1] (Control inexistente)
         · [Título 2] (Control mal aplicado)
         · ...
   e.2 Deficiencias Significativas (0.34 ≤ CPO < 0.67)
       Mismo formato
   e.3 Otras deficiencias (CPO ≥ 0.67)
       Mismo formato

f) CONCLUSIÓN DEL AUDITOR GUBERNAMENTAL

   Generada automáticamente según CPO sistema (Tabla Nº 4):

   CPO ≥ 0.67:
   "El Proceso de Control Interno evaluado de [Cliente] es EFICAZ
    sin perjuicio de las deficiencias mencionadas en los resultados
    de la evaluación."

   0.34 ≤ CPO < 0.67:
   "El Proceso de Control Interno evaluado de [Cliente] es EFICAZ
    CON SALVEDADES debido a los efectos significativos de las
    deficiencias mencionadas en los resultados de la evaluación."

   CPO < 0.34:
   "El Proceso de Control Interno evaluado de [Cliente] es INEFICAZ
    debido a los efectos muy significativos de las deficiencias
    mencionadas en los resultados de la evaluación."

g) RECONOCIMIENTO DE LOGROS SIGNIFICATIVOS
   - Campo nuevo `AuditProject.strengths` (text array)
   - Auditor llena fortalezas detectadas
   - Si vacío, sección se omite

h) PÁRRAFO DE ÉNFASIS
   - Auto-generado: "Se sugiere a la Dirección [...] cumplir las
     recomendaciones del Informe Analítico adjunto."
   - Si hay informes de responsabilidad asociados, mencionarlos

i) FIRMA
   - Nombre auditor responsable
   - Aclaración firma/sello
   - Número registro profesional (campo nuevo en User: `professionalLicense`)
```

**Touch adicional:** `backend/src/modules/users/user.dto.ts` agregar `professionalLicense?: string`

**Done:** `GET /reports/instances/:id/cgr-executive.pdf` genera PDF estructurado con secciones a-i obligatorias.

### B.2 ⬜ Conclusión + fortalezas en proyecto

**Touch:** `backend/prisma/schema.prisma`

```prisma
model AuditProject {
  // ... campos existentes ...
  strengths        String[] @default([])  // fortalezas/logros para sección g
  paragraphEmphasis String?               // párrafo énfasis personalizable
}
```

UI `ProjectDetailPage`: tab "Informe" con editor de strengths + emphasis.

### B.3 ⬜ Endpoint + service

**Touch:**
- `backend/src/modules/reports/report.service.ts`: nuevo método `generateCGRExecutivePdf(projectId)`
- `backend/src/modules/reports/report.routes.ts`: `GET /reports/projects/:pid/cgr-executive.pdf`

**Done:** endpoint funcional descargable.

### B.4 ⬜ UI integración

**Touch:** `frontend/src/pages/reports/ReportesPage.tsx`

Nueva tarjeta:
```
┌──────────────────────────────────┐
│ Informe Ejecutivo CGR (oficial)  │
│ Estructura G/CE-018 § 7.2.1      │
│ [Descargar PDF]                  │
└──────────────────────────────────┘
```

---

## FASE C — Informe Analítico CGR

### C.1 ⬜ Schema deficiencias con 4 atributos CGR

**Touch:** `backend/prisma/schema.prisma`

**Estrategia:** crear modelo `ControlDeficiency` derivable automáticamente de respuestas con `deficiencyType != NINGUNA`, pero permitir al auditor agregar atributos CGR:

```prisma
model ControlDeficiency {
  id             String @id @default(uuid())
  instanceId     String
  responseId     String?              // origen si viene de respuesta
  componentId    String
  factorId       String?

  // Tabla Nº 5 — Tipo de deficiencia
  deficiencyType DeficiencyType       // INEXISTENTE / NO_DISENADO / MAL_APLICADO

  // Tabla Nº 6 — Nivel significatividad
  significatividad SignificatividadDeficiencia  // MUY_SIG / SIG / NO_SIG

  // 4 atributos obligatorios CGR (G/CE-018 § 7.2.2 d)
  titulo     String                   // título corto
  condicion  String                   // qué deficiencia se detectó
  criterio   String                   // norma/control que debiera aplicar
  causa      String                   // por qué ocurre
  efecto     String                   // impacto sobre la entidad

  // Recomendación asociada
  recomendacion String?

  // Auditor que documentó
  auditorId   String
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
  deletedAt   DateTime?

  instance   QuestionnaireInstance @relation(fields: [instanceId], references: [id])
  response   QuestionResponse?     @relation(fields: [responseId], references: [id])
  component  CosoComponent         @relation(fields: [componentId], references: [id])
  factor     Factor?               @relation(fields: [factorId], references: [id])
  auditor    User                  @relation(fields: [auditorId], references: [id])
}

enum SignificatividadDeficiencia {
  MUY_SIGNIFICATIVAS
  SIGNIFICATIVAS
  NO_SIGNIFICATIVAS
}
```

**Migración:** `add_control_deficiencies` con autopopulación inicial desde respuestas existentes (titulo/condicion = texto pregunta, criterio = "Control diseñado en cuestionario", causa/efecto = vacíos editables).

### C.2 ⬜ Módulo backend deficiencies

**Touch:** `backend/src/modules/deficiencies/` (nuevo módulo, 5 archivos canónicos)

- `deficiency.dto.ts`
- `deficiency.repository.ts`
- `deficiency.service.ts` con métodos:
  - `findByInstance(instanceId, userId, role)` con assertProjectAccess
  - `create(dto)` validando 4 atributos requeridos
  - `update(id, dto)`
  - `softDelete(id)`
  - `autoPopulateFromResponses(instanceId)` — crea deficiencias para respuestas con type != NINGUNA
- `deficiency.controller.ts`
- `deficiency.routes.ts`

**Done:** CRUD funcional + auto-populate al aprobar instancia.

### C.3 ⬜ UI editor deficiencias

**Touch:**
- Nueva: `frontend/src/pages/questionnaires/InstanceDeficienciesPage.tsx`
- Nuevo enlace en `InstanceDetailPage` tab "Deficiencias"

**Layout:**
```
┌─────────────────────────────────────────────┐
│  Deficiencias detectadas (auto-poblado)     │
│                                             │
│  Muy Significativas (CPO < 0.34)            │
│  ─────────────────────────────              │
│  □ D-001 · Control inexistente · Factor X   │
│    Condición: [...]                         │
│    Criterio:  [...]                         │
│    Causa:     [editable]                    │
│    Efecto:    [editable]                    │
│    [Recomendación...]                       │
│                                             │
│  Significativas (0.34 ≤ CPO < 0.67)         │
│  ...                                        │
│  Otras (CPO ≥ 0.67)                         │
│  ...                                        │
└─────────────────────────────────────────────┘
```

### C.4 ⬜ Renderer PDF Informe Analítico

**Touch:** `backend/src/modules/reports/renderers/analytical-report-cgr.ts`

**Estructura oficial** (G/CE-018 § 7.2.2):

```
a) Título: "Informe Analítico sobre las Deficiencias de Control Interno"
b) Destinatario (mismo del Ejecutivo)
c) Fecha (coincide con Ejecutivo)
d) DEFICIENCIAS — por cada deficiencia:

   ┌──────────────────────────────────────────────┐
   │ D-XXX · [Título]                             │
   │ Componente: [Nombre]                         │
   │ Factor: [Nombre]                             │
   │ Tipo: [Control inexistente / mal aplicado]   │
   │ Nivel: [Muy significativa / Significativa]   │
   ├──────────────────────────────────────────────┤
   │ CONDICIÓN                                    │
   │ [texto auditor]                              │
   ├──────────────────────────────────────────────┤
   │ CRITERIO                                     │
   │ [norma/control esperado]                     │
   ├──────────────────────────────────────────────┤
   │ CAUSA                                        │
   │ [análisis por qué]                           │
   ├──────────────────────────────────────────────┤
   │ EFECTO                                       │
   │ [impacto entidad]                            │
   ├──────────────────────────────────────────────┤
   │ RECOMENDACIÓN                                │
   │ [acción correctiva]                          │
   └──────────────────────────────────────────────┘
```

Agrupar por significatividad (Muy sig / Sig / Otras) → 3 secciones.

**Done:** `GET /reports/projects/:pid/cgr-analytical.pdf` genera PDF completo.

---

## FASE D — Planillas + pruebas cumplimiento

### D.1 ⬜ Pruebas de cumplimiento estructuradas

**Touch:** `backend/prisma/schema.prisma`

```prisma
model QuestionResponse {
  // ... campos existentes ...
  complianceTests Json?  // { aplicaron: string, comoSeLlevaron: string, quienRealizo: string }
}
```

PDF de respuestas reflejará las 3 preguntas estructuradas obligatorias (G/CE-018 § 6.3):
- ¿Se aplicaron las actividades de control? → integridad
- ¿Cómo se llevaron a cabo? → exactitud, oportunidad
- ¿Quién las realizó? → autorización, separación

### D.2 ⬜ Planilla deficiencias diseño

**Touch:** `backend/src/modules/reports/renderers/planilla-disenio.ts`

Tabla con columnas:
- N° pregunta
- Componente
- Factor
- Pregunta (texto)
- Diseño (SI/NO/NA)
- Ref PT
- Hecho por

Solo filas con `designAnswer = NO`.

### D.3 ⬜ Planilla deficiencias funcionamiento

**Touch:** `backend/src/modules/reports/renderers/planilla-funcionamiento.ts`

Tabla con columnas:
- N° pregunta
- Componente
- Factor
- Pregunta
- Calificación binaria
- Pruebas de cumplimiento aplicadas
- Conclusión

Solo filas con calificación binaria = 0.

### D.4 ⬜ Técnicas de muestreo

**Touch:** `backend/prisma/schema.prisma`

```prisma
model SamplingProcedure {
  id             String @id @default(uuid())
  instanceId     String
  type           SamplingType   // CRITERIO | ESTADISTICO
  universo       Int            // tamaño población
  muestra        Int            // tamaño muestra
  criterio       String?        // texto descripción muestreo a criterio
  confianza      Decimal?       // % confianza muestreo estadístico
  errorTolerable Decimal?       // % error tolerable
  metodologia    String         // detalle aplicado
  hallazgos      String?        // desvíos detectados
  createdAt      DateTime @default(now())

  instance       QuestionnaireInstance @relation(fields: [instanceId], references: [id])
}

enum SamplingType { CRITERIO ESTADISTICO }
```

UI: tab "Muestreo" en instancia. Documenta cómo se obtuvo la muestra de operaciones para las pruebas de cumplimiento.

---

## FASE E — Aspectos formales adicionales

### E.1 ⬜ Conocimiento de la entidad

**Touch:** `backend/prisma/schema.prisma`

```prisma
model AuditProject {
  // ... campos existentes ...
  entityProfile Json?  // {
                       //   naturaleza_juridica: string,
                       //   sector_economico: string,
                       //   tamano_operacional: { empleados: int, presupuesto: decimal },
                       //   cambios_recientes: string[],
                       //   evaluaciones_previas: { fecha, resultado, fuente }[]
                       // }
}
```

UI: tab "Perfil de la Entidad" en `ProjectDetailPage`.

### E.2 ⬜ Riesgos: nuevo campo naturaleza

**Touch:** `backend/prisma/schema.prisma`

```prisma
model Risk {
  // ... campos existentes ...
  nature RiskNature @default(INHERENTE)
}

enum RiskNature {
  INHERENTE      // riesgo propio de la operación
  FRAUDE         // riesgo de actos fraudulentos
  CONTROL        // deficiencia control existente
}
```

UI risk form: dropdown con 3 opciones.

### E.3 ⬜ Marco normativo en reportes

**Touch:** todos los renderers PDF CGR

Footer agregar:
```
Marco normativo:
· Ley Nº 1178 (SAFCO)
· DS 23215 (Reglamento Atribuciones CGR)
· DS 23318-A (Reglamento Responsabilidad Función Pública)
· M/CE/10 (Manual Normas Auditoría Gubernamental)
· CI/08 (Principios Normas Básicas CI)
· G/CE-018 v2 12/2008 (Guía Evaluación Control Interno)

Cuando aplique según sistemas auditados:
· RS 225557 Sistema Programación Operaciones
· RS 217055 Sistema Organización Administrativa
· RS 225558 Sistema Presupuestos
· DS 26115 Sistema Administración Personal
· DS 29190 Sistema Bienes y Servicios
· RS 222957 Sistema Contabilidad Integrada
· RS 218056 Sistema Tesorería
```

### E.4 ⬜ Checklist 10 cualidades de informe

**Touch:** `frontend/src/pages/reports/ReportesPage.tsx`

Antes de marcar informe "Final", checklist:
- [ ] Importancia del contenido (asuntos materiales únicamente)
- [ ] Utilidad (genera acción constructiva)
- [ ] Completo y suficiente (todos los aspectos)
- [ ] Oportunidad (sin retraso indebido)
- [ ] Objetividad (libre de distorsión)
- [ ] Equidad (justo e imparcial)
- [ ] Argumentos convincentes (deficiencias bien sustentadas)
- [ ] Claridad y simplicidad (ordenamiento lógico)
- [ ] Concisión (sin detalles innecesarios)
- [ ] Tono constructivo (lenguaje no defensivo)

### E.5 ⬜ Workflow informe final

**Estado nuevo en proyecto:**

```
EVALUACION_COMPLETA →
INFORME_BORRADOR →
INFORME_REVISADO →
INFORME_FINAL →
ENTREGADO
```

Cada transición registra `WorkflowTransition` con responsable + comentarios.

### E.6 ⬜ Tests E2E flujo CGR completo

**Touch:** `e2e/tests/06-cgr-flow.spec.ts`

Flujo:
1. Crear cliente + proyecto
2. Crear 5 instancias (F-6209 a F-6213)
3. Responder todas las preguntas
4. Aprobar instancias
5. Verificar motor CGR + Mamdani generan diagnósticos
6. Verificar matriz Diseño×Eficacia clasifica deficiencias
7. Auto-popular deficiencias con 4 atributos default
8. Editor llena causa/efecto
9. Descargar Informe Ejecutivo CGR PDF
10. Descargar Informe Analítico CGR PDF
11. Validar estructura PDFs (secciones obligatorias presentes)

---

## Matriz de cambios DB

| Tabla | Cambio | Migración |
|---|---|---|
| `QuestionResponse` | + `deficiencyType` (enum) | `add_deficiency_type` |
| `QuestionResponse` | + `complianceTests` (json) | `add_compliance_tests` |
| `ExpertDiagnosis` | + `cgrEvaluation` (json) | `add_cgr_evaluation` |
| `FuzzyEngineConfig` | + `cgrBinaryThreshold`, `enableMamdani`, `enableCGR` | `add_engine_dual_config` |
| `AuditProject` | + `strengths`, `paragraphEmphasis`, `entityProfile` | `add_project_audit_extras` |
| `User` | + `professionalLicense` | `add_professional_license` |
| `Risk` | + `nature` (enum) | `add_risk_nature` |
| **NUEVO** `ControlDeficiency` | tabla nueva con 4 atributos CGR | `add_control_deficiencies` |
| **NUEVO** `SamplingProcedure` | tabla nueva técnicas muestreo | `add_sampling_procedures` |

**Total migraciones nuevas: 9**

---

## Archivos nuevos backend

```
backend/src/modules/expert/engine/cgr-engine.ts
backend/src/modules/expert/engine/__tests__/cgr-engine.test.ts
backend/src/modules/deficiencies/deficiency.dto.ts
backend/src/modules/deficiencies/deficiency.repository.ts
backend/src/modules/deficiencies/deficiency.service.ts
backend/src/modules/deficiencies/deficiency.controller.ts
backend/src/modules/deficiencies/deficiency.routes.ts
backend/src/modules/reports/renderers/executive-report-cgr.ts
backend/src/modules/reports/renderers/analytical-report-cgr.ts
backend/src/modules/reports/renderers/planilla-disenio.ts
backend/src/modules/reports/renderers/planilla-funcionamiento.ts
backend/src/modules/reports/renderers/cgr-styles.ts          # tokens visuales CGR oficial
backend/prisma/migrations/<fechas>/_*.sql                    # 9 migraciones
```

## Archivos nuevos frontend

```
frontend/src/pages/questionnaires/InstanceDeficienciesPage.tsx
frontend/src/pages/projects/ProjectEntityProfilePage.tsx
frontend/src/components/cgr/CGRComponentTable.tsx       # tabla Nº 5 visual
frontend/src/components/cgr/SignificatividadBadge.tsx
frontend/src/components/cgr/DeficiencyTypeBadge.tsx
frontend/src/components/reports/QualityChecklist.tsx    # 10 cualidades
```

## Archivos modificados

```
backend/prisma/schema.prisma                          # 9 cambios
backend/prisma/seed.ts                                # ajustar para incluir deficiencyType + cgrEvaluation
backend/src/modules/expert/expert.service.ts          # dual engine
backend/src/modules/questionnaires/instance.service.ts# deriveDeficiencyType al upsert
backend/src/modules/reports/report.service.ts         # 4 endpoints nuevos
backend/src/modules/reports/report.routes.ts
backend/src/modules/users/user.dto.ts                 # professionalLicense
backend/src/app.ts                                    # registrar deficiencyRouter
frontend/src/pages/questionnaires/InstanceDiagnosisPage.tsx  # mostrar ambos motores
frontend/src/pages/projects/ProjectDetailPage.tsx     # tab deficiencias + perfil entidad
frontend/src/pages/reports/ReportesPage.tsx           # 4 nuevas tarjetas + checklist
frontend/src/types/index.ts                           # tipos CGR
```

---

## Reglas operativas (heredadas CLAUDE.md + extensión)

1. **Cada fase termina con `npx tsc --noEmit` verde** (backend + frontend)
2. **Tests acompañan cada engine/feature crítico**
3. **Mensajes y labels en español Bolivia** (regionalismos OK: "EPCI", "PCI", "MAE", "CGR/CGE")
4. **AuditLog en toda mutación CGR**
5. **Migraciones REVERSIBLES** (cada `add_X` tiene plan de rollback)
6. **Backup pre-migración destructiva** obligatorio
7. **Validación integridad seed final** debe pasar antes de marcar fase completa
8. **PDFs CGR usan estructura RÍGIDA** (secciones obligatorias, no opcionales)
9. **Threshold binario CGR configurable por proyecto** (default 3)
10. **Marco normativo en TODOS los informes oficiales CGR**
11. **🔖 FUENTE ÚNICA DE VERDAD = PDF G/CE-018 v2** — ante cualquier duda de spec, consultar [el PDF oficial](https://www.contraloria.gob.bo/wp-content/uploads/2022/06/20121217_328.pdf) ANTES de implementar. No inferir, no interpretar — replicar literal.
12. **Cualquier desviación del PDF debe estar documentada explícitamente** en el código con comentario `// DESVIACION-CGR: <razón>` y aprobada por el gerente del proyecto.

---

## Estimación tiempos

| Fase | Esfuerzo | Bloquea siguientes? |
|---|---|---|
| A | ~2h | Sí (B y C dependen del engine CGR) |
| B | ~1.5h | Parcial (C puede ir en paralelo) |
| C | ~1.5h | No |
| D | ~1h | No |
| E | ~2h | No |
| **TOTAL** | **~8h** | Implementación destructiva con re-seed |

---

## Criterio "DONE" del proyecto CGR Compliance

- [x] Documento de planificación ✓ (este archivo)
- [ ] Fase A: motor CGR + matriz deficiencias + 15 tests
- [ ] Fase B: Informe Ejecutivo PDF estructura a-i exacta
- [ ] Fase C: Informe Analítico con 4 atributos por deficiencia
- [ ] Fase D: planillas + pruebas cumplimiento estructuradas
- [ ] Fase E: perfil entidad + naturaleza riesgo + marco normativo + checklist 10 cualidades
- [ ] Diagnóstico de instancia muestra **ambos motores** (Mamdani + CGR oficial)
- [ ] PDFs descargables con conformidad G/CE-018
- [ ] 236+ tests verde
- [ ] E2E flujo CGR pasa
- [ ] CLAUDE.md actualizado con convenciones CGR
- [ ] README.md actualizado con sección "Conformidad CGR Bolivia"

---

## Próximo paso

Arrancar **Fase A** (motor CGR + matriz deficiencias + tests). Es el core que habilita B-E.

Commit por fase. PR final a `develop` consolidando todo.

Backup pre-cada-migración:
```cmd
docker exec coso2-postgres pg_dump -U coso2_user -d coso2_db | gzip > backups\pre-cgr-faseX-%date:~6,4%%date:~3,2%%date:~0,2%.sql.gz
```

# Metodología de construcción del sistema experto (Buchanan)

Este documento describe cómo se construyó el **módulo de motor experto** del sistema de Delta Consult ([`backend/src/modules/expert/`](../backend/src/modules/expert/)), siguiendo las seis etapas de la metodología de Buchanan. No describe el sistema de auditoría completo, solo el sistema experto que diagnostica la eficacia del Proceso de Control Interno (PCI).

El detalle de cada regla, con su cita textual de la guía, está en [`BASE_CONOCIMIENTO_GCE018.md`](BASE_CONOCIMIENTO_GCE018.md).

```
Identificación → Conceptualización → Formalización → Implementación → Prueba → Refinamiento
      ↑                                                                              │
      └──────────────────────────────── (ciclo) ─────────────────────────────────────┘
```

---

## 1. Identificación

**Problema.** Evaluar la eficacia del Proceso de Control Interno de las entidades que audita Delta Consult. La evaluación debe concluir si cada componente y el PCI son *Eficaz*, *Eficaz con salvedades* o *Ineficaz*, tipificar las deficiencias y orientar el informe.

**Por qué un sistema experto.** La evaluación aplica conocimiento normativo explícito: umbrales, tablas de decisión y criterios de redacción. No hay datos históricos etiquetados para entrenar un modelo, y la conclusión debe ser **explicable y trazable** ante el cliente y ante la Contraloría. Eso descarta el aprendizaje automático y favorece un sistema basado en reglas con módulo de explicación.

**Fuente de conocimiento (el experto).**

| Rol | Quién | Aporte |
|---|---|---|
| Fuente de conocimiento | Contraloría General del Estado, *Guía para la Evaluación del Proceso de Control Interno* **G/CE-018 v2** (Res. CGR/295/2008) y cuestionarios F-6209 a F-6213 | Criterios, tablas de decisión (Nº 4, 5 y 6), fórmulas (VR, VO, CPO, FC) y redacción de resultados. Es de aplicación obligatoria (Ley 1178) |
| Ingeniero de conocimiento | Equipo de desarrollo | Extrae el conocimiento de la guía, lo formaliza en reglas y cita cada página |
| Experto validador | Auditores de Delta Consult | Validan que el motor razona como ellos aplican la guía (ver el acta del Anexo A) |
| Usuarios | Auditores, supervisores y gerentes de Delta Consult | Cargan las respuestas y usan el diagnóstico |

Se eligió la norma escrita como fuente principal porque es la referencia que el auditor está obligado a seguir; un criterio personal que la contradiga no sería defendible en un informe oficial.

**Recursos.** PDF de la guía (91 folios, 203 páginas con anexos) y los cuestionarios v2: **742 controles** (Ambiente de Control 118, Evaluación de Riesgos 28, Actividades de Control 526, Información y Comunicación 37, Supervisión 33).

## 2. Conceptualización

Conceptos del dominio y sus relaciones, tal como los define la guía:

```
Proceso de Control Interno (PCI)
└── Componente (5: F-6209 … F-6213)          ← igualmente importantes (FC, p. 53)
    └── Factor / subcomponente (árbol)       ← igual peso dentro de su nivel
        └── Control (pregunta)
              ├── Diseño: SI / NO / N/A
              └── Eficacia: 0 / 1            ← §5.16.2 f, p. 51
```

| Concepto | Definición (G/CE-018 v2) |
|---|---|
| VO / VR | Valor óptimo (controles aplicables) y valor real (controles con eficacia 1) |
| CPO | Calificación Proporcional Obtenida = VR / VO (§5.16.2 j-k, p. 52) |
| FC | Factor de Corrección: iguala la importancia de componentes y factores (p. 53) |
| Nivel de eficacia | Tabla Nº 4 (p. 52): CPO ≥ 0.67 Eficaz · ≥ 0.34 Eficaz con salvedades · < 0.34 Ineficaz |
| Deficiencia | Tabla Nº 5 (p. 78): combinación de diseño y eficacia |
| Significatividad | Tabla Nº 6 (p. 78): depende del nivel del componente |

Relaciones de razonamiento identificadas: respuestas → eficacia → CPO por factor → CPO por componente → nivel; y, por cada control, diseño × eficacia → deficiencia → significatividad → cómo se informa.

## 3. Formalización

Cómo se representa el conocimiento:

| Elemento | Representación | Dónde |
|---|---|---|
| **Hechos** | Memoria de trabajo: cada hecho guarda tipo, valor, regla que lo derivó, fuente y hechos de los que depende | [`engine/working-memory.ts`](../backend/src/modules/expert/engine/working-memory.ts) |
| **Variables lingüísticas** | Ineficaz / Eficaz con salvedades / Eficaz con funciones de pertenencia trapezoidales que cruzan μ = 0.5 exactamente en 0.34 y 0.67 | `MF_TABLA4` en [`gce018.ts`](../backend/src/modules/expert/engine/knowledge-base/gce018.ts) |
| **Reglas difusas** | `SI CPO ES <nivel> ENTONCES componente ES <nivel>` (Tabla Nº 4), evaluadas con Mamdani | `REGLAS_GCE018` |
| **Reglas de producción** | `SI diseño = NO Y eficacia = 0 ENTONCES …` (Tablas Nº 5 y 6, p. 79), con encadenamiento hacia adelante | [`gce018-produccion.ts`](../backend/src/modules/expert/engine/knowledge-base/gce018-produccion.ts) |
| **Recomendaciones** | Reglas cuyo consecuente es un texto, incluidas reglas compuestas (componente Y Ambiente de Control; factor Y componente) | `RECOMENDACIONES_GCE018` |
| **Supuestos de diseño** | Lo que la guía no define se declara con su justificación (por ejemplo, la banda difusa de ±0.10) | `SUPUESTOS_DE_DISENO` |

Cada regla lleva un código (`GCE-…`) y la cita de su página. Las reglas que no salen de la guía no se aceptan en la base.

## 4. Implementación

Implementado en TypeScript dentro del backend Node/Express. Componentes de la arquitectura:

| Componente | Implementación |
|---|---|
| Base de conocimiento | [`engine/knowledge-base/`](../backend/src/modules/expert/engine/knowledge-base/): versionada (`KB_VERSION`), persistida en BD (`FuzzyRule`, `RecommendationRule`, funciones de pertenencia) y editable por el ADMIN |
| Motor de inferencia | Dos motores sobre la misma memoria: Mamdani ([`rules.ts`](../backend/src/modules/expert/engine/rules.ts), [`operators.ts`](../backend/src/modules/expert/engine/operators.ts), [`defuzz.ts`](../backend/src/modules/expert/engine/defuzz.ts)) y reglas de producción ([`production.ts`](../backend/src/modules/expert/engine/production.ts)); los orquesta [`gce018-pipeline.ts`](../backend/src/modules/expert/engine/gce018-pipeline.ts) |
| Memoria de trabajo | [`working-memory.ts`](../backend/src/modules/expert/engine/working-memory.ts); cada diagnóstico guarda una foto (`ExpertDiagnosis.workingMemory`) |
| Módulo de explicación | Traza de reglas disparadas ([`explain.ts`](../backend/src/modules/expert/engine/explain.ts)), cadena de razonamiento de cada hecho (`WorkingMemory.cadena`), análisis de sensibilidad e incertidumbre |
| Interfaz | API `/api/v1/expert` (diagnosticar, consultar, sensibilidad), página de diagnóstico y panel de administración del motor |

Flujo de trabajo de un diagnóstico (equivalente al flujo "hechos → reglas → inferencia → resultado"):

```
Respuestas del cuestionario ─┐
                             ├─► Memoria de trabajo ─► Reglas (Mamdani + producción) ─► Inferencia ─► Diagnóstico
Planilla Excel (importación) ┘        (hechos)                                                       + explicación
```

## 5. Prueba

| Prueba | Qué verifica | Evidencia |
|---|---|---|
| Unitarias del motor | Operadores, modificadores, funciones de pertenencia, defuzzificación, incertidumbre, reglas | `engine/__tests__/` (11 archivos) |
| Conformidad con la guía | El nivel inferido coincide con la Tabla Nº 4 para todo CPO (pruebas por propiedades con `fast-check`) | [`gce018-pipeline.test.ts`](../backend/src/modules/expert/engine/__tests__/gce018-pipeline.test.ts) |
| Equivalencia de las reglas de producción | La Tabla Nº 5 inferida con reglas coincide con la implementación nítida anterior en todo el dominio; la significatividad coincide con la Tabla Nº 6 | [`production.test.ts`](../backend/src/modules/expert/engine/__tests__/production.test.ts) |
| Consistencia de la base | Ningún caso del dominio produce conclusiones contradictorias; toda regla cita página | `production.test.ts` |
| Pruebas de mutación | Se rompe una regla a propósito y se verifica que algún test falla (hecho con GCE-AC-01 y con GCE-T5-02) | Registro en el historial de desarrollo |
| Contraste con datos reales | En 36 diagnósticos regenerados, el CPO del motor experto es idéntico al del motor CGR oficial | Regeneración del 11/11/2026 |
| Revisión contra el texto de la guía | Revisión línea por línea; detectó dos reglas que contradecían la guía (ver Refinamiento) | Revisión del 11/11/2026 |
| **Validación por expertos humanos** | Un auditor diagnostica casos a mano y se compara con el motor | **Pendiente**: Anexo A |

## 6. Refinamiento

Historial de versiones de la base de conocimiento:

| Versión | Cambio | Motivo |
|---|---|---|
| Motor v2 | 75 reglas de identidad generadas por código, escala 0-5, centros 0.15 / 0.5 / 0.85 | Sin fuente de conocimiento: no aportaban juicio experto |
| KB v3 inicial | Base extraída de la G/CE-018: eficacia 0/1, cortes 0.34 / 0.67, reglas con cita | Adoptar la guía como experto |
| Reglas retiradas | Se desactivaron GCE-AC-01/02, GCE-PCI-04/05/06 (no se borran: diagnósticos anteriores las citan) | La p. 53 dice que el efecto del Ambiente de Control ya está en las calificaciones; la p. 81 admite un PCI eficaz con componentes en 2° o 3° nivel |
| Catálogo v2 | De los cuestionarios CE/18 (225 controles, escala 0-5) a los v2 (742 controles, 0/1) | Los cuestionarios cargados no eran los de la versión vigente |
| KB-6 | Reglas de producción compuestas (Tablas Nº 5, Nº 6, p. 79) y recomendaciones compuestas | El conocimiento compuesto de la guía estaba escrito como if/else fuera de la base |

Mecanismos permanentes de refinamiento:

- El ADMIN ajusta reglas, funciones de pertenencia y recomendaciones desde la interfaz. La sincronización con la guía respeta esos ajustes (`adminOverride`) y deja AuditLog.
- Cada diagnóstico registra `kbVersion` y `kbHash`: se sabe con qué base exacta se emitió.
- Los diagnósticos se versionan (`supersededAt`) y nunca se borran (ISA 230).

---

## Anexo A — Acta de validación con expertos (por completar)

Este registro lo completa el equipo con los auditores de Delta Consult. No se ha realizado todavía; dejarlo vacío es preferible a inventarlo.

| Campo | Valor |
|---|---|
| Fecha | |
| Participantes (nombre y cargo) | |
| Formularios y casos revisados | |
| Método | El auditor califica los casos a mano con la guía, sin ver el resultado del motor, y luego se comparan |

| Caso | Nivel según el auditor | Nivel según el motor | Deficiencias según el auditor | Según el motor | ¿Coincide? | Observación |
|---|---|---|---|---|---|---|
| | | | | | | |

**Conclusiones y cambios acordados a la base de conocimiento:**

-

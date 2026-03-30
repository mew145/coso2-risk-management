# Documento de Requisitos — Sistema Experto de Auditoría COSO II con KRI

## Introducción

Sistema experto de auditoría basado en el marco COSO II para Delta Consult Ltda. (La Paz, Bolivia). El sistema centraliza información de auditoría, garantiza la trazabilidad de procesos y fortalece la capacidad de respuesta ante riesgos mediante Indicadores Clave de Riesgo (KRI). Está diseñado para uso interno de ~65 consultores, cumpliendo con la normativa boliviana (Ley 1178 SAFCO, Normas de Auditoría Gubernamental de la Contraloría General del Estado, Normas Generales de Control Interno) y los formularios del Manual de Control Gubernamental (F-6209, F-6210, F-6211).

## Glosario

- **Sistema**: La aplicación web completa (frontend React + backend Express + base de datos PostgreSQL)
- **Motor_de_Cuestionarios**: Módulo que gestiona la creación, configuración, llenado y calificación de cuestionarios COSO II
- **Motor_Experto**: Módulo de sistema experto con lógica difusa que genera diagnósticos y recomendaciones automáticas
- **Módulo_KRI**: Módulo de Indicadores Clave de Riesgo con umbrales, semáforos y alertas en tiempo real
- **Módulo_de_Riesgos**: Módulo de evaluación de riesgos con matrices, mapas de calor y registro de riesgos
- **Dashboard**: Panel ejecutivo con visualizaciones consolidadas de KRI, riesgos y estado COSO II
- **Flujo_de_Aprobación**: Motor de workflow para el ciclo Auditor → Supervisor → Gerente
- **Módulo_de_Reportes**: Módulo de generación de reportes en PDF y Excel
- **Módulo_de_Notificaciones**: Módulo de notificaciones en tiempo real (WebSocket) y por correo electrónico
- **Pista_de_Auditoría**: Registro completo e inmutable de todas las acciones del sistema (quién, qué, cuándo)
- **Usuario**: Cualquier persona autenticada en el Sistema con un rol asignado
- **Admin**: Rol con acceso total a configuración del Sistema, gestión de usuarios y parámetros globales
- **Gerente**: Rol que aprueba evaluaciones finales y accede al Dashboard ejecutivo
- **Supervisor**: Rol que revisa y valida el trabajo de los Auditores
- **Auditor**: Rol que completa cuestionarios, registra riesgos y genera evaluaciones
- **Consultor**: Rol de solo lectura para consultar reportes y estado de proyectos
- **Proyecto_de_Auditoría**: Entidad que agrupa una auditoría específica a una empresa cliente, con equipo asignado y período definido
- **Empresa_Cliente**: Entidad auditada registrada en el Sistema
- **Componente_COSO**: Cada uno de los 8 componentes del marco COSO II (Ambiente Interno, Establecimiento de Objetivos, Identificación de Eventos, Evaluación de Riesgos, Respuesta al Riesgo, Actividades de Control, Información y Comunicación, Monitoreo)
- **Factor**: Subdivisión de un Componente_COSO evaluada mediante preguntas (ej: "Integridad y valores éticos" es un Factor del componente "Ambiente de Control")
- **Pregunta_Principal**: Pregunta numerada dentro de un Factor que admite respuesta SI/NO/N/A para Diseño y Calificación numérica para Cumplimiento
- **Sub_Pregunta**: Pregunta de verificación (checkbox) subordinada a una Pregunta_Principal
- **Calificación_Óptima**: Puntaje máximo definido para un Factor (ej: 35 para "Integridad y valores éticos")
- **Calificación_Proporcional**: Resultado calculado como (Calificación_Obtenida / Calificación_Óptima) × Influencia
- **Función_de_Membresía**: Función matemática que mapea un valor numérico a un grado de pertenencia [0, 1] en un conjunto difuso
- **KRI**: Key Risk Indicator — indicador cuantitativo con umbrales configurables que señala el nivel de exposición a un riesgo
- **Umbral_KRI**: Valores límite que definen las zonas verde (aceptable), amarillo (precaución) y rojo (crítico) de un KRI
- **Matriz_de_Riesgo**: Representación 5×5 de probabilidad vs. impacto para clasificar riesgos
- **Mapa_de_Calor**: Visualización gráfica de la Matriz_de_Riesgo con colores según severidad
- **Gráfico_Radar_COSO**: Visualización de los 8 Componente_COSO en un gráfico de radar para comparar calificaciones obtenidas vs. óptimas

## Requisitos

### Requisito 1: Autenticación y Autorización

**Historia de Usuario:** Como Usuario, quiero autenticarme de forma segura en el Sistema, para que solo personas autorizadas accedan a la información de auditoría.

#### Criterios de Aceptación

1. WHEN un Usuario envía credenciales válidas de correo electrónico y contraseña, THE Sistema SHALL autenticar al Usuario y retornar un token JWT de acceso (expiración 15 minutos) y un refresh token (expiración 7 días)
2. WHEN un Usuario inicia sesión mediante Google OAuth, THE Sistema SHALL autenticar al Usuario utilizando Passport.js y crear o vincular la cuenta correspondiente
3. WHEN un Usuario inicia sesión mediante Microsoft/Azure AD OAuth, THE Sistema SHALL autenticar al Usuario utilizando Passport.js y crear o vincular la cuenta correspondiente
4. WHEN un Usuario inicia sesión mediante LinkedIn OAuth, THE Sistema SHALL autenticar al Usuario utilizando Passport.js y crear o vincular la cuenta correspondiente
5. WHEN un token JWT de acceso expira, THE Sistema SHALL permitir la renovación mediante el refresh token sin requerir nueva autenticación
6. IF un Usuario envía credenciales inválidas 5 veces consecutivas, THEN THE Sistema SHALL bloquear temporalmente la cuenta por 15 minutos y registrar el evento en la Pista_de_Auditoría
7. THE Sistema SHALL almacenar contraseñas utilizando bcrypt con un factor de costo mínimo de 12
8. THE Sistema SHALL aplicar rate limiting de 100 peticiones por minuto por dirección IP en los endpoints de autenticación
9. THE Sistema SHALL configurar cabeceras de seguridad HTTP mediante Helmet.js y políticas CORS restrictivas

### Requisito 2: Recuperación de Contraseña y Gestión de Cuenta

**Historia de Usuario:** Como Usuario, quiero poder recuperar mi contraseña y gestionar mi cuenta de forma autónoma, para no depender del Admin ante olvidos o necesidades de actualización.

#### Criterios de Aceptación

1. WHEN un Usuario solicita recuperación de contraseña desde la pantalla de login, THE Sistema SHALL enviar un correo electrónico con un enlace seguro de un solo uso (expiración 1 hora) para restablecer la contraseña
2. WHEN un Usuario accede al enlace de restablecimiento, THE Sistema SHALL permitir establecer una nueva contraseña que cumpla las reglas de complejidad definidas (mínimo 8 caracteres, mayúscula, minúscula, número y carácter especial)
3. IF un enlace de restablecimiento de contraseña ya fue utilizado o expiró, THEN THE Sistema SHALL rechazar el acceso y mostrar un mensaje indicando que debe solicitar un nuevo enlace
4. WHEN un Usuario autenticado cambia su contraseña desde su perfil, THE Sistema SHALL requerir la contraseña actual como verificación antes de aceptar la nueva contraseña
5. THE Sistema SHALL permitir a cada Usuario editar su nombre, avatar/foto de perfil y preferencias de notificación desde la página de perfil
6. THE Sistema SHALL permitir a cada Usuario visualizar sus sesiones activas (dispositivo, navegador, dirección IP aproximada, fecha de último acceso) y cerrar remotamente cualquier sesión individual o todas las sesiones excepto la actual
7. WHEN un Usuario cierra una sesión remotamente, THE Sistema SHALL revocar el refresh token asociado e invalidar el acceso inmediatamente
8. THE Sistema SHALL registrar en la Pista_de_Auditoría los eventos de cambio de contraseña, restablecimiento de contraseña y cierre remoto de sesiones

### Requisito 3: Gestión de Usuarios y Roles

**Historia de Usuario:** Como Admin, quiero gestionar usuarios y asignar roles desde el panel de administración, para que solo personal autorizado de Delta Consult acceda al Sistema con los permisos adecuados.

#### Criterios de Aceptación

1. THE Sistema SHALL soportar los roles Admin, Gerente, Supervisor, Auditor y Consultor, cada uno con un conjunto de permisos predefinido
2. THE Sistema SHALL restringir la creación de cuentas de Usuario exclusivamente al rol Admin desde el panel de administración; no existirá auto-registro público desde la pantalla de login
3. WHEN un Admin crea un nuevo Usuario, THE Sistema SHALL requerir nombre completo, correo electrónico institucional, rol y estado (activo/inactivo), y generar un UUID como identificador
4. WHEN un Admin crea un nuevo Usuario con autenticación por contraseña, THE Sistema SHALL enviar un correo electrónico de bienvenida con un enlace seguro de un solo uso (expiración 24 horas) para que el Usuario establezca su contraseña
5. WHEN un Admin crea un nuevo Usuario que utilizará OAuth (Google/Microsoft/LinkedIn), THE Sistema SHALL pre-registrar el correo electrónico autorizado para que al iniciar sesión por OAuth el Sistema vincule automáticamente la cuenta
6. WHEN un Admin desactiva un Usuario, THE Sistema SHALL realizar un borrado lógico (soft delete) preservando el registro y revocando todos los tokens activos del Usuario
7. WHEN un Usuario con rol insuficiente intenta acceder a un recurso protegido, THE Sistema SHALL retornar un error HTTP 403 con un mensaje descriptivo
8. THE Sistema SHALL permitir al Admin asignar múltiples Auditores y un Supervisor a cada Proyecto_de_Auditoría
9. WHEN un Admin modifica el rol de un Usuario, THE Sistema SHALL registrar el cambio en la Pista_de_Auditoría incluyendo el rol anterior, el rol nuevo y el Admin que realizó el cambio
10. THE Sistema SHALL permitir al Admin editar el perfil de un Usuario (nombre, correo, rol, estado) y al propio Usuario editar únicamente su nombre, avatar y preferencias de notificación

### Requisito 4: Gestión de Empresas Cliente y Proyectos de Auditoría

**Historia de Usuario:** Como Gerente, quiero registrar empresas cliente y crear proyectos de auditoría, para organizar y asignar el trabajo de evaluación COSO II.

#### Criterios de Aceptación

1. WHEN un Gerente registra una Empresa_Cliente, THE Sistema SHALL almacenar razón social, NIT, dirección, sector, persona de contacto, teléfono y correo electrónico
2. WHEN un Gerente crea un Proyecto_de_Auditoría, THE Sistema SHALL requerir la Empresa_Cliente asociada, nombre del proyecto, período de evaluación (fecha inicio y fecha fin), alcance y equipo auditor asignado
3. THE Sistema SHALL permitir asignar uno o más Auditores, un Supervisor y un Gerente responsable a cada Proyecto_de_Auditoría
4. WHEN un Proyecto_de_Auditoría cambia de estado (Planificación, En Progreso, En Revisión, Aprobado, Cerrado), THE Sistema SHALL registrar la transición en la Pista_de_Auditoría con fecha, hora y Usuario responsable
5. THE Sistema SHALL soportar paginación con cursor en los listados de Empresas_Cliente y Proyectos_de_Auditoría, retornando un máximo de 25 registros por página
6. IF un Usuario intenta eliminar una Empresa_Cliente que tiene Proyectos_de_Auditoría asociados, THEN THE Sistema SHALL impedir la eliminación y retornar un mensaje indicando los proyectos vinculados

### Requisito 5: Cuestionarios Dinámicos COSO II

**Historia de Usuario:** Como Auditor, quiero completar cuestionarios basados en los formularios del Manual de Control Gubernamental de Bolivia (F-6209, F-6210, F-6211), para evaluar los componentes COSO II de forma estructurada y conforme a la normativa.

#### Criterios de Aceptación

1. THE Motor_de_Cuestionarios SHALL representar la estructura jerárquica: Formulario → Componente_COSO → Factor → Pregunta_Principal → Sub_Pregunta
2. THE Motor_de_Cuestionarios SHALL soportar los formularios F-6209 (Ambiente de Control con 9 Factores), F-6210 (Evaluación de Riesgos) y F-6211 (Actividades de Control con 3 subcomponentes: Eficacia y Eficiencia de Operaciones, Confiabilidad de Información Financiera, Cumplimiento de Leyes y Normas)
3. WHEN un Admin configura un cuestionario, THE Motor_de_Cuestionarios SHALL permitir crear, modificar y reordenar Preguntas_Principales y Sub_Preguntas dentro de cada Factor
4. THE Motor_de_Cuestionarios SHALL registrar para cada Pregunta_Principal las columnas de Diseño (SI/NO/N/A) y las columnas de Cumplimiento (Calificación numérica, Referencia a Papel de Trabajo, Hecho por)
5. WHEN un Auditor responde una Pregunta_Principal, THE Motor_de_Cuestionarios SHALL permitir marcar las Sub_Preguntas asociadas como verificadas (checkbox) de forma independiente
6. THE Motor_de_Cuestionarios SHALL calcular automáticamente los valores obtenidos por Factor, la Calificación_Proporcional por Factor (usando la fórmula: Calificación_Obtenida × Influencia / Calificación_Óptima) y el total por Componente_COSO
7. WHEN un Auditor guarda parcialmente un cuestionario, THE Motor_de_Cuestionarios SHALL persistir el estado actual y permitir retomar el llenado en una sesión posterior
8. THE Motor_de_Cuestionarios SHALL validar que la Calificación numérica de Cumplimiento de cada Pregunta_Principal sea un valor entero entre 0 y 5
9. WHEN un Admin define un nuevo formulario de cuestionario, THE Motor_de_Cuestionarios SHALL permitir configurar la Calificación_Óptima y el factor de Influencia para cada Factor
10. THE Motor_de_Cuestionarios SHALL ser extensible para incorporar futuros formularios del Manual de Control Gubernamental sin modificar el código fuente

### Requisito 6: Serialización y Deserialización de Cuestionarios

**Historia de Usuario:** Como desarrollador, quiero que los cuestionarios se serialicen y deserialicen correctamente entre el frontend y el backend, para garantizar la integridad de los datos de evaluación.

#### Criterios de Aceptación

1. THE Sistema SHALL serializar la estructura completa de un cuestionario (formulario, factores, preguntas, sub-preguntas, respuestas y calificaciones) a formato JSON para transferencia entre frontend y backend
2. THE Sistema SHALL deserializar un cuestionario JSON recibido del frontend y reconstruir la estructura jerárquica completa en el backend
3. THE Sistema SHALL formatear (pretty-print) la estructura de un cuestionario desde el modelo de datos interno a JSON válido para exportación y respaldo
4. FOR ALL cuestionarios válidos, deserializar el JSON y luego serializar nuevamente SHALL producir un JSON equivalente al original (propiedad de ida y vuelta / round-trip)

### Requisito 7: Evaluación de Riesgos

**Historia de Usuario:** Como Auditor, quiero evaluar riesgos utilizando matrices de probabilidad e impacto, para clasificar y priorizar los riesgos identificados en la auditoría.

#### Criterios de Aceptación

1. THE Módulo_de_Riesgos SHALL presentar una Matriz_de_Riesgo de 5×5 con ejes de Probabilidad (1-Raro, 2-Improbable, 3-Posible, 4-Probable, 5-Casi Seguro) e Impacto (1-Insignificante, 2-Menor, 3-Moderado, 4-Mayor, 5-Catastrófico)
2. WHEN un Auditor registra un riesgo, THE Módulo_de_Riesgos SHALL requerir descripción, Componente_COSO asociado, probabilidad (1-5), impacto (1-5), categoría, responsable y estado
3. THE Módulo_de_Riesgos SHALL calcular automáticamente el nivel de riesgo como Probabilidad × Impacto y clasificarlo en Bajo (1-4), Medio (5-9), Alto (10-16) o Crítico (17-25)
4. THE Módulo_de_Riesgos SHALL generar un Mapa_de_Calor visual con colores verde (Bajo), amarillo (Medio), naranja (Alto) y rojo (Crítico) basado en los riesgos registrados
5. WHEN un Auditor crea un plan de mitigación para un riesgo, THE Módulo_de_Riesgos SHALL requerir acciones propuestas, responsable, fecha límite, riesgo residual esperado y estado de seguimiento
6. THE Módulo_de_Riesgos SHALL mantener un registro histórico de todos los riesgos y sus cambios de estado, vinculado al Proyecto_de_Auditoría correspondiente
7. IF un riesgo registrado alcanza nivel Crítico (17-25), THEN THE Módulo_de_Riesgos SHALL generar una alerta automática al Supervisor y al Gerente del Proyecto_de_Auditoría

### Requisito 8: Sistema Experto con Lógica Difusa

**Historia de Usuario:** Como Auditor, quiero recibir diagnósticos automáticos y recomendaciones inteligentes basadas en los resultados de los cuestionarios, para mejorar la calidad y eficiencia de la evaluación COSO II.

#### Criterios de Aceptación

1. WHEN un cuestionario es completado, THE Motor_Experto SHALL evaluar las respuestas utilizando Funciones_de_Membresía difusas en lugar de evaluación binaria SI/NO
2. THE Motor_Experto SHALL definir conjuntos difusos para cada Factor con al menos tres niveles de membresía: Deficiente [0, 0.4), Aceptable [0.4, 0.7) y Satisfactorio [0.7, 1.0]
3. THE Motor_Experto SHALL aplicar reglas de inferencia difusa configurables del tipo "SI Factor_X es Deficiente Y Factor_Y es Aceptable ENTONCES Componente es Medio"
4. WHEN el Motor_Experto genera un diagnóstico, THE Motor_Experto SHALL producir una calificación difusa por cada Factor y por cada Componente_COSO, expresada como grado de membresía en cada conjunto difuso
5. THE Motor_Experto SHALL generar recomendaciones textuales priorizadas por impacto, asociadas a cada Factor con calificación Deficiente o Aceptable
6. THE Motor_Experto SHALL permitir al Admin configurar las Funciones_de_Membresía (puntos de inflexión de las funciones triangulares o trapezoidales) y las reglas de inferencia sin modificar el código fuente
7. WHEN las calificaciones de un Componente_COSO caen en la zona Deficiente, THE Motor_Experto SHALL generar una alerta temprana dirigida al Supervisor y al Gerente del Proyecto_de_Auditoría
8. THE Motor_Experto SHALL registrar en la Pista_de_Auditoría cada diagnóstico generado, incluyendo los parámetros de entrada, las reglas aplicadas y el resultado producido

### Requisito 9: Indicadores Clave de Riesgo (KRI)

**Historia de Usuario:** Como Gerente, quiero monitorear indicadores clave de riesgo con umbrales y semáforos, para detectar oportunamente desviaciones y tomar decisiones informadas.

#### Criterios de Aceptación

1. WHEN un Admin configura un KRI, THE Módulo_KRI SHALL requerir nombre, descripción, fórmula de cálculo, unidad de medida, Componente_COSO asociado, frecuencia de medición y tres Umbrales_KRI (verde, amarillo, rojo)
2. THE Módulo_KRI SHALL calcular automáticamente el valor actual de cada KRI según la fórmula configurada y los datos disponibles en el Sistema
3. THE Módulo_KRI SHALL visualizar cada KRI con un semáforo de tres colores: verde (dentro de umbral aceptable), amarillo (precaución) y rojo (crítico), determinado por los Umbrales_KRI configurados
4. WHEN el valor de un KRI cruza un Umbral_KRI hacia zona amarilla o roja, THE Módulo_KRI SHALL generar una alerta automática en tiempo real mediante WebSocket a los Usuarios suscritos
5. WHEN el valor de un KRI cruza un Umbral_KRI hacia zona roja, THE Módulo_de_Notificaciones SHALL enviar una notificación por correo electrónico al Gerente y al Supervisor del Proyecto_de_Auditoría asociado
6. THE Módulo_KRI SHALL almacenar el historial de valores de cada KRI con marca de tiempo para permitir análisis de tendencias
7. THE Módulo_KRI SHALL presentar gráficos de tendencia histórica por KRI con líneas de referencia para cada Umbral_KRI
8. THE Módulo_KRI SHALL permitir al Admin modificar los Umbrales_KRI de un indicador existente, registrando el cambio en la Pista_de_Auditoría
9. WHILE un KRI se encuentra en zona roja, THE Módulo_KRI SHALL mantener visible una indicación de alerta persistente en el Dashboard hasta que el valor retorne a zona amarilla o verde

### Requisito 10: Dashboard Ejecutivo

**Historia de Usuario:** Como Gerente, quiero visualizar un panel ejecutivo consolidado, para tener una visión integral del estado de riesgos y cumplimiento COSO II de los proyectos de auditoría.

#### Criterios de Aceptación

1. THE Dashboard SHALL presentar tarjetas resumen de KRI con semáforo (verde/amarillo/rojo) y valor actual para cada indicador activo del Proyecto_de_Auditoría seleccionado
2. THE Dashboard SHALL presentar un Mapa_de_Calor interactivo con los riesgos registrados, permitiendo filtrar por Componente_COSO y por nivel de riesgo
3. THE Dashboard SHALL presentar un Gráfico_Radar_COSO con los 8 Componentes_COSO mostrando calificaciones obtenidas vs. calificaciones óptimas
4. THE Dashboard SHALL presentar gráficos de líneas de tendencia histórica para los KRI seleccionados
5. THE Dashboard SHALL presentar un listado de alertas activas ordenadas por severidad (crítica, alta, media)
6. THE Dashboard SHALL presentar un feed de actividad reciente con las últimas 20 acciones relevantes del Proyecto_de_Auditoría
7. WHEN se actualiza un KRI o se registra un nuevo riesgo, THE Dashboard SHALL reflejar el cambio en tiempo real mediante WebSocket sin requerir recarga manual de la página
8. THE Dashboard SHALL soportar modo oscuro y modo claro, utilizando los colores de marca de Delta Consult (primario #1B3A5C, acento #E8A838, oscuro #0F2440)
9. THE Dashboard SHALL ser responsivo y funcional en resoluciones de pantalla desde 1024px de ancho en adelante

### Requisito 11: Flujo de Aprobación

**Historia de Usuario:** Como Supervisor, quiero revisar y aprobar o rechazar las evaluaciones realizadas por los Auditores, para asegurar la calidad y consistencia del trabajo de auditoría antes de la aprobación final del Gerente.

#### Criterios de Aceptación

1. THE Flujo_de_Aprobación SHALL implementar el ciclo de tres etapas: Auditor completa → Supervisor revisa → Gerente aprueba
2. WHEN un Auditor envía un cuestionario completado para revisión, THE Flujo_de_Aprobación SHALL cambiar el estado a "Pendiente de Revisión" y notificar al Supervisor asignado
3. WHEN un Supervisor revisa un cuestionario, THE Flujo_de_Aprobación SHALL permitir aprobar (avanza a "Pendiente de Aprobación"), rechazar (retorna a "En Progreso" con observaciones) u observar (solicita correcciones específicas sin rechazar)
4. WHEN un Gerente revisa un cuestionario aprobado por el Supervisor, THE Flujo_de_Aprobación SHALL permitir aprobar definitivamente (estado "Aprobado") o devolver al Supervisor con observaciones
5. WHEN un cuestionario es rechazado u observado, THE Flujo_de_Aprobación SHALL requerir un comentario obligatorio explicando el motivo y notificar al Usuario responsable de la etapa anterior
6. THE Flujo_de_Aprobación SHALL registrar cada transición de estado en la Pista_de_Auditoría con fecha, hora, Usuario, estado anterior, estado nuevo y comentarios
7. WHILE un cuestionario se encuentra en estado "Aprobado", THE Motor_de_Cuestionarios SHALL impedir modificaciones a las respuestas y calificaciones

### Requisito 12: Generación de Reportes

**Historia de Usuario:** Como Gerente, quiero generar reportes en PDF y Excel de las evaluaciones COSO II, para documentar y comunicar los resultados de auditoría a la empresa cliente y a la dirección.

#### Criterios de Aceptación

1. WHEN un Usuario con rol Gerente o Supervisor solicita un reporte, THE Módulo_de_Reportes SHALL generar un documento PDF con la evaluación completa del Proyecto_de_Auditoría incluyendo calificaciones por Factor, por Componente_COSO, diagnóstico del Motor_Experto y recomendaciones
2. WHEN un Usuario solicita exportación a Excel, THE Módulo_de_Reportes SHALL generar un archivo .xlsx con hojas separadas para cada formulario (F-6209, F-6210, F-6211), respetando la estructura de columnas del Manual de Control Gubernamental
3. THE Módulo_de_Reportes SHALL incluir en los reportes PDF el Gráfico_Radar_COSO, el Mapa_de_Calor y los gráficos de tendencia de KRI
4. WHEN un Usuario solicita un reporte comparativo, THE Módulo_de_Reportes SHALL generar un documento que compare las calificaciones de dos o más períodos de evaluación para la misma Empresa_Cliente
5. THE Módulo_de_Reportes SHALL incluir en el encabezado de cada reporte el logotipo de Delta Consult, fecha de generación, nombre del Proyecto_de_Auditoría y período evaluado
6. THE Módulo_de_Reportes SHALL ser extensible para incorporar futuros formatos de exportación sin modificar el código existente de generación

### Requisito 13: Notificaciones en Tiempo Real

**Historia de Usuario:** Como Usuario, quiero recibir notificaciones en tiempo real sobre eventos relevantes de los proyectos de auditoría, para mantenerme informado y actuar oportunamente.

#### Criterios de Aceptación

1. THE Módulo_de_Notificaciones SHALL enviar notificaciones en tiempo real mediante Socket.IO a los Usuarios conectados cuando ocurran eventos relevantes (cambios de estado en Flujo_de_Aprobación, alertas de KRI, riesgos críticos, asignaciones de tareas)
2. WHEN un evento crítico ocurre (KRI en zona roja, riesgo nivel Crítico, rechazo de cuestionario), THE Módulo_de_Notificaciones SHALL enviar adicionalmente una notificación por correo electrónico a los Usuarios involucrados
3. THE Módulo_de_Notificaciones SHALL almacenar todas las notificaciones en la base de datos con estado leído/no leído y marca de tiempo
4. WHEN un Usuario se conecta al Sistema después de un período de desconexión, THE Módulo_de_Notificaciones SHALL entregar las notificaciones pendientes acumuladas durante la ausencia
5. THE Módulo_de_Notificaciones SHALL permitir a cada Usuario configurar sus preferencias de notificación (activar/desactivar por tipo de evento y por canal: en-app, correo electrónico)

### Requisito 14: Pista de Auditoría

**Historia de Usuario:** Como Admin, quiero contar con un registro completo e inmutable de todas las acciones realizadas en el Sistema, para garantizar la trazabilidad y cumplir con los requisitos de auditoría gubernamental.

#### Criterios de Aceptación

1. THE Pista_de_Auditoría SHALL registrar cada operación de creación, modificación y eliminación lógica realizada en el Sistema, incluyendo: identificador del Usuario, acción realizada, entidad afectada, valores anteriores, valores nuevos, dirección IP de origen y marca de tiempo UTC
2. THE Pista_de_Auditoría SHALL ser inmutable: los registros de auditoría no podrán ser modificados ni eliminados por ningún rol, incluyendo Admin
3. THE Sistema SHALL implementar borrado lógico (soft delete) en todas las entidades principales, preservando los datos con una marca de tiempo de eliminación y el Usuario que realizó la acción
4. WHEN un Admin consulta la Pista_de_Auditoría, THE Sistema SHALL permitir filtrar por rango de fechas, Usuario, tipo de acción y entidad afectada, con paginación de resultados
5. THE Pista_de_Auditoría SHALL registrar los eventos de autenticación (inicio de sesión exitoso, inicio de sesión fallido, cierre de sesión, bloqueo de cuenta)
6. THE Sistema SHALL incluir marcas de tiempo (created_at, updated_at) en todas las tablas de la base de datos

### Requisito 15: Arquitectura y Calidad del Código

**Historia de Usuario:** Como desarrollador, quiero que el Sistema siga patrones de arquitectura limpia y buenas prácticas, para facilitar el mantenimiento, la extensibilidad y la comprensión del código.

#### Criterios de Aceptación

1. THE Sistema SHALL implementar la arquitectura en capas: Controlador → Servicio → Repositorio, con separación clara de responsabilidades
2. THE Sistema SHALL utilizar DTOs (Data Transfer Objects) para la transferencia de datos entre capas, validados con esquemas definidos
3. THE Sistema SHALL exponer la API REST bajo el prefijo /api/v1/ con formato de respuesta consistente que incluya campos: success (booleano), data (objeto o arreglo), message (texto) y errors (arreglo de errores)
4. THE Sistema SHALL utilizar Prisma 6 como ORM con migraciones versionadas en el repositorio Git
5. THE Sistema SHALL utilizar UUIDs como identificadores primarios en todas las tablas de la base de datos
6. THE Sistema SHALL normalizar la base de datos en Tercera Forma Normal (3NF)
7. THE Sistema SHALL incluir configuración de Docker y Docker Compose para levantar el entorno de desarrollo completo (frontend, backend, PostgreSQL, Redis) con un solo comando
8. THE Sistema SHALL utilizar Biome para linting y formateo de código, y Lefthook para hooks de pre-commit
9. THE Sistema SHALL incluir pruebas unitarias con Vitest para la lógica de negocio del Motor_Experto, el cálculo de KRI y las calificaciones de cuestionarios
10. THE Sistema SHALL utilizar Conventional Commits para los mensajes de commit y GitFlow para la estrategia de ramificación

### Requisito 16: Interfaz de Usuario

**Historia de Usuario:** Como Usuario, quiero una interfaz moderna, accesible y con la identidad visual de Delta Consult, para trabajar de forma eficiente y profesional.

#### Criterios de Aceptación

1. THE Sistema SHALL implementar la interfaz utilizando React 19, Vite 6, TypeScript, Tailwind CSS 4 y componentes shadcn/ui v2 con el estilo visual de shadcn-admin
2. THE Sistema SHALL aplicar los colores de marca de Delta Consult: primario Navy Blue (#1B3A5C), acento Gold (#E8A838) y fondo oscuro (#0F2440)
3. THE Sistema SHALL soportar modo oscuro y modo claro con persistencia de la preferencia del Usuario
4. THE Sistema SHALL ser responsivo, funcional y legible en dispositivos con resolución mínima de 1024px de ancho
5. THE Sistema SHALL utilizar los logotipos de Delta Consult: ISOLOGO-DELTA-BLANCO.svg para fondos oscuros e ISOTIPO-DELTA-NEGRO.svg para fondos claros
6. WHEN el Sistema realiza una operación que tarda más de 500 milisegundos, THE Sistema SHALL mostrar un indicador de carga visible al Usuario
7. THE Sistema SHALL presentar mensajes de error descriptivos en español cuando una operación falla, sin exponer detalles técnicos internos al Usuario

### Requisito 17: Caché y Rendimiento

**Historia de Usuario:** Como Usuario, quiero que el Sistema responda de forma ágil, para mantener la productividad durante las sesiones de auditoría.

#### Criterios de Aceptación

1. THE Sistema SHALL utilizar Redis 7 como capa de caché para sesiones de usuario, resultados de cálculos de KRI y datos frecuentemente consultados del Dashboard
2. WHEN los datos subyacentes de un KRI cambian, THE Sistema SHALL invalidar la entrada de caché correspondiente y recalcular el valor
3. THE Sistema SHALL responder a las consultas de lectura del Dashboard en un tiempo inferior a 2 segundos bajo condiciones normales de operación (hasta 65 usuarios concurrentes)
4. THE Sistema SHALL implementar paginación basada en cursor para todos los endpoints que retornan listas de registros

### Requisito 18: Validación de Datos de Entrada

**Historia de Usuario:** Como Usuario, quiero que el Sistema valide todos los datos que ingreso en los formularios, para evitar errores, datos inconsistentes y garantizar la integridad de la información de auditoría.

#### Criterios de Aceptación

1. THE Sistema SHALL validar todos los campos de entrada tanto en el frontend (validación inmediata al Usuario) como en el backend (validación de seguridad con Zod), rechazando datos que no cumplan las reglas definidas
2. WHEN un Usuario ingresa un nombre (nombre completo, nombre de proyecto, razón social), THE Sistema SHALL aceptar únicamente caracteres alfabéticos, espacios, tildes y caracteres especiales del español (ñ, ü), rechazando números y caracteres especiales no permitidos
3. WHEN un Usuario ingresa un correo electrónico, THE Sistema SHALL validar el formato según el estándar RFC 5322 y verificar que el dominio sea válido
4. WHEN un Usuario ingresa un número de teléfono, THE Sistema SHALL aceptar únicamente dígitos numéricos, el prefijo internacional (+591 para Bolivia) y guiones como separadores, con una longitud entre 7 y 15 dígitos
5. WHEN un Usuario ingresa un NIT (Número de Identificación Tributaria), THE Sistema SHALL validar que contenga únicamente dígitos numéricos con una longitud entre 7 y 15 caracteres
6. WHEN un Usuario establece o cambia su contraseña, THE Sistema SHALL requerir un mínimo de 8 caracteres, al menos una letra mayúscula, una letra minúscula, un número y un carácter especial
7. THE Sistema SHALL sanitizar todas las entradas de texto para prevenir inyección de código (XSS), eliminando o escapando etiquetas HTML y scripts
8. WHEN un campo obligatorio se deja vacío, THE Sistema SHALL mostrar un mensaje de error descriptivo en español indicando que el campo es requerido, resaltando visualmente el campo con borde rojo
9. THE Sistema SHALL limitar la longitud máxima de los campos de texto: nombres (100 caracteres), descripciones (500 caracteres), comentarios y observaciones (2000 caracteres), direcciones (250 caracteres)
10. WHEN un Usuario ingresa una fecha, THE Sistema SHALL validar que sea una fecha válida en formato ISO 8601 y que las fechas de fin sean posteriores a las fechas de inicio
11. THE Sistema SHALL mostrar los mensajes de validación en tiempo real conforme el Usuario escribe (validación on-blur o on-change según el campo), sin esperar al envío del formulario
12. WHEN el backend rechaza datos por validación, THE Sistema SHALL retornar un error HTTP 400 con un arreglo de errores que identifique cada campo inválido y el motivo del rechazo
### Requisito 19: Gestión Documental y Evidencias

**Historia de Usuario:** Como Auditor, quiero adjuntar documentos de evidencia y papeles de trabajo en los distintos módulos del Sistema, para respaldar las evaluaciones, hallazgos y decisiones de auditoría conforme a las normas gubernamentales.

#### Criterios de Aceptación

1. THE Sistema SHALL permitir cargar archivos de evidencia en los siguientes contextos: Preguntas de Cuestionario (Referencia a Papel de Trabajo), Riesgos registrados, Planes de Mitigación, Observaciones del Flujo_de_Aprobación, Proyectos_de_Auditoría (documentos generales) y Empresas_Cliente (documentos legales)
2. THE Sistema SHALL aceptar los formatos de archivo PDF, DOCX, XLSX, JPG, PNG y CSV, rechazando cualquier otro formato con un mensaje descriptivo en español
3. THE Sistema SHALL limitar el tamaño máximo por archivo a 10 MB y mostrar un mensaje de error claro si el archivo excede el límite
4. THE Sistema SHALL almacenar los archivos en el sistema de archivos del servidor dentro de una estructura organizada por Proyecto_de_Auditoría y tipo de entidad (cuestionarios, riesgos, mitigaciones, aprobaciones, proyectos, clientes)
5. WHEN un Usuario carga un archivo, THE Sistema SHALL registrar en la base de datos el nombre original del archivo, nombre almacenado (UUID), tamaño, tipo MIME, entidad asociada, Usuario que lo cargó y marca de tiempo
6. THE Sistema SHALL permitir cargar múltiples archivos simultáneamente (hasta 5 archivos por operación) en un mismo contexto
7. WHEN un Usuario visualiza una entidad con evidencias adjuntas, THE Sistema SHALL mostrar la lista de archivos con nombre, tamaño, fecha de carga, Usuario que lo cargó y opciones para descargar o previsualizar (para PDF e imágenes)
8. THE Sistema SHALL permitir previsualizar archivos PDF e imágenes (JPG, PNG) directamente en el navegador sin necesidad de descargarlos
9. WHEN un Usuario elimina un archivo de evidencia, THE Sistema SHALL realizar un borrado lógico (soft delete) preservando el registro y el archivo físico, y registrar la acción en la Pista_de_Auditoría
10. THE Sistema SHALL validar el contenido real del archivo (magic bytes) además de la extensión, para prevenir la carga de archivos maliciosos con extensión falsificada
11. THE Sistema SHALL generar nombres de archivo únicos (UUID) para el almacenamiento, evitando conflictos y exposición de nombres originales en el servidor
12. WHEN un Auditor completa una Pregunta_Principal del cuestionario, THE Sistema SHALL permitir asociar uno o más archivos de evidencia como Referencia a Papel de Trabajo (Ref PT) vinculada a esa pregunta específica

### Requisito 20: Respaldo y Restauración de Datos

**Historia de Usuario:** Como Admin, quiero gestionar respaldos de la base de datos y los archivos del Sistema desde el panel de administración, para garantizar la recuperación de información ante fallos o pérdida de datos.

#### Criterios de Aceptación

1. THE Sistema SHALL permitir al Admin generar un respaldo completo de la base de datos PostgreSQL (dump) desde el panel de administración con un solo clic
2. THE Sistema SHALL permitir al Admin configurar respaldos automáticos programados con frecuencia diaria, semanal o mensual, especificando la hora de ejecución
3. WHEN se genera un respaldo, THE Sistema SHALL incluir tanto la base de datos como los archivos de evidencia almacenados, empaquetados en un archivo comprimido (.tar.gz)
4. THE Sistema SHALL almacenar los respaldos en un directorio configurable del servidor y mantener un historial de los últimos N respaldos (configurable por el Admin, por defecto 10)
5. WHEN el número de respaldos almacenados supera el límite configurado, THE Sistema SHALL eliminar automáticamente el respaldo más antiguo
6. THE Sistema SHALL permitir al Admin descargar cualquier respaldo almacenado desde el panel de administración
7. THE Sistema SHALL permitir al Admin restaurar la base de datos a partir de un respaldo seleccionado, previa confirmación con doble verificación (contraseña del Admin + confirmación explícita)
8. WHEN se ejecuta un respaldo (manual o automático), THE Sistema SHALL registrar en la Pista_de_Auditoría la fecha, hora, tamaño del respaldo, tipo (manual/automático) y resultado (exitoso/fallido)
9. IF un respaldo automático falla, THEN THE Sistema SHALL enviar una notificación por correo electrónico al Admin y registrar el error en la Pista_de_Auditoría
10. THE Sistema SHALL mostrar en el panel de administración el listado de respaldos disponibles con fecha, tamaño, tipo y estado

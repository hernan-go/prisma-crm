# OBERON-SYSTEM — Decisiones de producto y arquitectura

PWA-6C-UX adopta Mobile First para el portal educativo y simplifica el editor Tiptap preservando el contenido histórico. Los PDF se custodian en Workspace privado. El respaldo educativo es mensual y acepta hasta un mes de trabajo perdido entre copias. La cadencia general y financiera se conserva. [PWA-6C-UX](iterations/2026-12-pwa-6c-ux.md).

D12–D18 aprobadas para PWA-6C.3. D12 autoriza mantenimiento individual reforzado con cierre institucional bajo el corte global. D13 permite inspección auditada por otro Super Admin. D14 exige conciliación concluyente. R1 implementa D15 (persistencia mínima), D16 (registro idempotente previo), D17 (terminales excluyentes y recuperación con autoridad vigente) y D18 (compatibilidad de recibos, bloqueo de escrituras antiguas y conservación). [Informe de administración](iterations/2026-12-pwa-6c3-educational-administration.md).

D6–D11 aprobadas para PWA-6C.2. D6 selecciona Tiptap OSS y adaptador v1. D7 exige dependencias mínimas, carga diferida y medición. D8 habilita autoría delegada por actividad. D9 acota HTTP al host del portal y fija 288 KiB para alta y guardado. D10 exige cola serial, intención estable y conciliación explícita. D11 requiere protección R1 antes de editar y borrador privado en memoria. [Implementación y evidencia](iterations/2026-12-pwa-6c2-educational-authoring.md).

El propietario aprobó D1–D5 para PWA-6C.1 el 06/12/2026. Cubren recuperación a borrador, bloqueo persistente, guardado en servidor, recuperación administrativa durante cierre operativo, lotes atómicos y checkpoints separados del autoguardado. [Decisiones y alcance](iterations/2026-12-pwa-6c1-educational-foundation.md#decisiones-aprobadas).

QG-036 queda sustituida únicamente en el requisito de mismo origen. CRM conserva su instalación en `oberon.com.ar` y el portal común usa `app.oberon.com.ar`. Se acepta el riesgo residual de no acreditar drenaje estricto debido al piloto sin usuarios externos. [Evidencia](iterations/2026-12-pwa-6b3-f2.md)

PWA-6A conserva Google individual para participantes. La administración de Accesos PWA combina una sesión CRM vigente con WebAuthn individual vinculado. El portal verifica por separado la capacidad explícita del propietario para delegar. [Informe local](iterations/2026-12-pwa-6a-facilitator-auth.md)

## PWA-6.0 — contrato de facilitadores (04/12/2026)

El propietario aprobó el [contrato funcional de PWA-6](iterations/2026-12-pwa-6-facilitators.md). El [registro de continuidad](iterations/2026-12-pwa-6-facilitators.md#continuidad-y-decisiones-reemplazadas) identifica las cláusulas históricas reemplazadas, incluido el cambio obligatorio de contraseña de PWA-011. QG-036 sigue vigente. PWA-6A está integrada.

**12/12/2026 · PWA-6D.0 aprobada.** El [contrato de comunicaciones](iterations/2026-12-pwa-6-facilitators.md#comunicaciones) sustituye los borradores persistentes, las rectificaciones y la conservación indefinida por redacción en memoria y eliminación efectiva D10/90 días. La única excepción al diferimiento de recepción es el piloto cerrado sujeto a autorización. Se excluye definitivamente toda funcionalidad financiera de la PWA de facilitadores, incluidas consultas, API, navegación y datos económicos. El CRM conserva sus funciones propias.

**13/12/2026 · PWA-6D-UX aprobada para candidata local.** El historial presenta los comunicados de las actividades autorizadas y la redacción selecciona una sola actividad destinataria. Participantes adopta V2 con identidad institucional PRISMA. Se conserva la identidad de instalación y el consentimiento explícito. [Contrato de comunicaciones](iterations/2026-12-pwa-6-facilitators.md#comunicaciones).

## QG-036 — CRM y portal PWA (03/12/2026)

El propietario aprobó la alternativa B. El CRM administrativo conserva su identidad de instalación y su alcance en `/`. Facilitadores y participantes tendrán un único portal PWA en `/app/`. El servidor autorizará las interfaces y funciones disponibles. El CRM y el portal compartirán backend, dominio y base de datos. Las actualizaciones se aplicarán sin reinstalación habitual. [6B.1-R1](iterations/2026-12-pwa-6b1-portal-infrastructure.md#r1--exclusi%C3%B3n-mutua-durante-actualizaciones-05122026) integrada con F1 corregido y las CI candidata e integrada aprobadas. El portal y el piloto conservan sus respectivos controles de apertura.

**Aprobada, con infraestructura integrada en [6B.1](iterations/2026-12-pwa-6b1-portal-infrastructure.md).** Antes de habilitar el portal se validarán la instalación, la convivencia y actualización de los service workers, el cierre de sesión, la compatibilidad entre versiones y la reversión (rollback). [Informe A4](iterations/2026-12-a4-pwa-readiness.md)

## Vigencia operativa al 01/12/2026

## PWA-6B.2 aprobada para candidata

GPT aprobó las revisiones técnica y visual R2 y el propietario aceptó la entrega visual. F1 queda cerrado con una regresión de navegador versionada. La prueba sintética no representa restauración física Android/iOS, WebAuthn físico ni CLI humana. La regresión de navegador F1 aún no forma parte de CI. Fotografía de perfil, compatibilidad y rollback en SG-2027 y migraciones 026/027 en producción siguen pendientes. Portal, admisiones y piloto permanecen cerrados. [Informe](iterations/2026-12-pwa-6b2-facilitator-ux.md)

- **Administración.** El propietario acepta temporalmente la autoridad administrativa compartida por instalación. En G1, el servidor determina y revalida la autoridad efectiva para las operaciones de alta de pagos, sin atribución a una persona. El acceso compartido no otorga acceso al módulo educativo administrativo. Google OAuth administrativo queda diferido. La aceptación de Google Login del 13/11 conserva su alcance histórico.
- **Apertura.** Habilitar acceso a terceros y activar la PWA requieren evaluaciones y aprobaciones de seguridad independientes. El portal educativo permanece deshabilitado. El despliegue de G1 y la aprobación de N2 no habilitan ninguna apertura.
- **Git y producción.** D001 se conserva como antecedente. Rige el [workflow de Git y despliegue](WORKFLOW.md#9-git) con integración y publicación bajo control del propietario. El push a `main` y el despliegue manual posterior a CI son pasos separados.
- **Migraciones.** Sigue vigente la inmutabilidad de D002. Su numeración e indicaciones de pruebas en bases conservadas corresponden al corte histórico. Rigen el [inventario y procedimiento productivo](PRODUCTION_MIGRATIONS.md) y la [validación DB aislada](WORKFLOW.md#6-tests-db).

## OBERON-CODEX-08 — política operativa permanente aprobada (01/12/2026)

El propietario aprueba centralizar en [WORKFLOW](WORKFLOW.md#11-cierre-operativo-y-recuperaci%C3%B3n) el cierre de iteración, conservación de evidencia, limpieza de residuos y worktrees, recuperación y retención de builds vigentes/anteriores según compatibilidad. Antes de retirar originales, preservar la evidencia necesaria; no usar `--force` salvo excepción expresa, delimitada y acreditada. Mantener backups recuperables, verificación de restauración y custodia independiente de los medios, sin registrar secretos.

Al integrar migraciones, coordinar numeración, reconciliar el inventario real y exigir preflight/CI que detecten huecos y cambios de DDL histórico. Mantener checklist de nombres de variables y estado de configuración, sin valores. Agrupar operaciones seguras en bloques homogéneos pequeños; si el sandbox las impide, ofrecer pasos manuales acotados. Evitar controles redundantes y no bloquear funcionalidad por mantenimiento no crítico. Despliegue manual desde GitHub `main` tras CI del SHA integrado con autodeploy permanentemente deshabilitado según WORKFLOW §10. No se implementan controles ejecutables en esta decisión documental.

## OBERON-CODEX-01 — decisiones aprobadas

Estas decisiones registran la aprobación del propietario. D1 define el alcance de esta intervención documental. D2–D4 quedaron implementadas en la candidata local de N2. D5 quedó implementada y el recorrido 023 → 025 → 024 fue probado localmente en MySQL aislado. [Reconciliación](iterations/2026-11-n2-reconciliation.md)

| Decisión | Alcance aprobado |
| --- | --- |
| D1 | Cierre documental independiente de N1.1. |
| D2 | Rama y worktree independientes para N2. |
| D3 | Persistencia del motivo de corrección financiera en la misma transacción que la corrección. |
| D4 | Autoridad administrativa compartida determinada y revalidada por el servidor, sin atribución personal ficticia. |
| D5 | Recuperación persistente mediante referencias opacas, sin guardar payload, PII ni secretos en almacenamiento persistente del navegador. |
| D6 | Entrega funcional integral de recibos PWA-5B + PWA-5C. |

D4 se implementó para las correcciones financieras de N2. D4.1 fue aprobada por el propietario e implementada para emisión, consulta, historial, anulación, sustitución y recuperación bajo autoridad compartida. El módulo educativo mantiene su autorización individual.

## N2 — aprobación de diseño R5 (30/11/2026)

El propietario aprobó el diseño institucional R5. El pulido estético menor queda diferido a una futura iteración UX/UI. Los importes por actividad se excluyen por decisión del propietario. Google OAuth administrativo sigue diferido. [Cierre de N2](iterations/2026-11-n2-reconciliation.md)

## Identidad del alta de pagos

Una intención explícita tiene un UUID global por instalación. El registro conserva el propietario, el ID histórico del pago, la fecha y la huella versionada del comando validado. La versión 1 incluye persona, período, fecha, importe decimal a dos posiciones, medio, receptor y notas normalizadas. El registro permanece después de editar o borrar el pago, sin FK operativa ni vencimiento. Desde R3, las sesiones legacy vigentes comparten una única autoridad administrativa por instalación. Pueden recuperar, repetir y cancelar sus operaciones sin atribución personal. La propiedad individual sigue ligada a la identidad actualmente autorizada. R1 agrega cancelación permanente, sin ID ni huella financiera, con exclusión común al alta. Sin registro previo no se acredita propiedad histórica: la cancelación se atribuye al principal vigente. No hay descarte local de incertidumbre ni acceso por UUID sin autorización. [Límites y recuperación](iterations/2026-11-n1-payment-idempotency.md).

## PWA-4 — continuidad administrativa y recibos (25/11/2026)

El propietario aprueba diseño V3 y flujo híbrido para recibos de cobro (issue #13,
abierta), con exportación y entrega manual por WhatsApp en PWA-5C. La ampliación
de cuentas administrativas queda descartada. La prioridad pasa a recibos antes de
facilitadores y participantes; [secuencia de desarrollo](ROADMAP.md).
No se define aquí arquitectura de recibos ni se autoriza su implementación:
PWA-5A es el bloque de arquitectura. Se conservan las decisiones educativas previas.

## PWA-3B.3 — sección administrativa independiente (25/11/2026)

El propietario ratifica «Accesos PWA» como sección principal del CRM,
independiente de Configuración. Ruta canónica `/accesos-pwa`, con redirección
compatible desde `/configuracion/accesos-digitales`. La ubicación no amplía
privilegios ni habilita el portal, admisiones o autenticación educativa.

## PWA-3A.5 — Multiple Choice recreativo aprobado (24/11/2026)

Se aprueba selección, mezcla y corrección íntegramente en navegador, con banco
Markdown validado y transformado en build, distribuido como recurso estático
preferentemente separado del bundle inicial. Se acepta deliberadamente que el
banco y las respuestas correctas sean inspeccionables: el juego recreativo no
otorga premios, certificados ni beneficios dependientes de resultados verificables.
Se priorizan respuesta inmediata, menor carga HTTP/MySQL y mantenimiento sencillo.
Sin persistencia individual de puntajes, intentos o resultados en el MVP inicial.
Esto resuelve para este juego la alternativa abierta de 3A.4; futuras evaluaciones
formales requieren revisar corrección, seguridad y persistencia.

Autenticación, autorización por actividad, datos personales y materiales privados
conservan sus requisitos. [Especificación funcional y técnica](RECREATIONAL_QUIZ.md)
como fuente de detalle. Decisiones aprobadas, todavía no implementadas; no se
crea banco ni se modifica 023. La planificación de clases y publicación docente
permanece vigente.

## PWA-3A.4 — prioridad educativa y decisiones abiertas (24/11/2026)

El propietario prioriza la primera entrega educativa utilizable por participantes:
clases persistentes y ordenadas por actividad, materiales de cada encuentro
(textos, PDF, guías de actividades, imágenes, audios y videos), cuestionarios
Multiple Choice sencillos con opciones, corrección y devolución comprensible,
edición/publicación por facilitadores autorizados bajo supervisión institucional
y acceso solo a actividades autorizadas. Cada actividad conserva independencia
de períodos mensuales y de otros cursos. Esto concreta PWA-010–019, sin
reemplazar el modelo por `activity_id`, Drive externo, publicación docente ni la
regla de acceso presencial habilitado O derecho digital vigente.

La persistencia de respuestas, intentos o calificaciones **no está aprobada**.
Alternativa recomendada para la primera entrega: corregir y devolver cada
cuestionario durante la sesión, sin guardar desempeño individual; evaluar en
el diseño si la corrección debe resolverse en el servidor para evitar exponer
respuestas antes del envío. Quedan por decidir número de intentos, momento en
que se muestra la solución, accesibilidad de la devolución, tratamiento al
recargar/cerrar sesión y eventual almacenamiento futuro con finalidad,
retención, permisos y consentimiento definidos. No presentar progreso ni
estadísticas personales como existentes si no se persisten datos.

Juegos específicos de facilitadores, analítica pedagógica avanzada,
estadísticas de progreso y ejercicios interactivos complejos quedan para
entregas posteriores. La ubicación de «Accesos PWA» como sección principal
acordada sigue pendiente de reconciliación en la interfaz: el candidato la
enlaza desde Configuración. [Auditoría estructural](ARCHITECTURE.md#pwa-3a4--contraste-estructural-del-mvp-educativo-24112026)
y [secuencia de entregas](ROADMAP.md#prioridad-vigente--pwa-3a4-y-mvp-educativo-24112026).

## PWA-2B.3 — continuidad confirmada (22/11/2026)

El propietario confirmó conservar continuidad educativa explícita y habilitar/retirar
desde la inscripción real. No derivar baja por calendario, deuda ni cancelación
mensual. Alta de fuente exige matrícula/slot reales; retiro separado conserva digital.
Asociación administrativa de identidad existente no acredita titularidad ni autentica.
[Resolución e implementación local](iterations/2026-11-pwa-2b3.md). Historial previo conservado.

## PWA-2B.2 — confirmación administrativa local (22/11/2026)

La confirmación manual auditada del pago habilita el derecho digital; no constituye
conciliación bancaria ni cobro contabilizado. El modelo mensual actual no se fuerza
para representar compras digitales. Preview por día comercial y revisión esperada
protegen la confirmación sin alterar el reloj DB ni la vigencia de 2B.1.
[Implementación y límites aprobados](iterations/2026-11-pwa-2b2.md).
Sin cambios productivos; los cortes siguientes conservan su historial.

## PWA-2B.1 — fundamento local (22/11/2026)

Implementados servicios internos de vinculación identidad/persona, habilitación
presencial explícita y derechos digitales trimestrales independientes, con
autorización administrativa individual, recibos idempotentes y evaluación OR.
Nueva 023 probada exclusivamente en MySQL descartable; sin integración, despliegue
ni aplicación en bases conservadas. Portal deshabilitado y piloto intacto.
Semántica temporal: UTC-03:00 fijo, tres meses calendario ajustados a fin de mes,
intervalo [inicio,fin); renovación desde max(ahora, fin no revocado).
[Implementación, evidencia y límites](iterations/2026-11-pwa-2b1.md).
PWA-2B.2 requiere autorización nueva; los cortes siguientes conservan su historial.

## PWA-010–019 — requisitos aprobados, no implementados (22/11/2026)

Registro histórico. Consultá la [vigencia de estas decisiones en PWA-6.0](iterations/2026-12-pwa-6-facilitators.md#continuidad-y-decisiones-reemplazadas).

El propietario aprobó recursos externos en Drive; acceso operativo de facilitadores
con contraseña temporal y cambio obligatorio; publicación autónoma por actividad
asignada con bloqueo administrativo; clases persistentes por actividad; acceso a
todas las publicadas mientras exista vinculación vigente; baja selectiva inmediata;
gestión de participantes exclusivamente por Hernán y Jesica en CRM; activación de
un uso y passkeys para participantes, con recuperación y alternativa accesible.
Google administrativo y piloto sellado no se modifican. No hay autorización de
implementación ni activación en esta revisión.
[Matriz normativa PWA-2A.1 y cuestiones técnicas abiertas](iterations/2026-11-pwa-2a.md#pwa-2a1--reconciliación-vigente-22112026).
Las alternativas incompatibles de PWA-2A quedan como historial, no como decisiones
pendientes. Este acuerdo no altera retrospectivamente los contratos de PWA-1B/1C.

PWA-018: bienvenida e institucional animadas omitibles, sonido opcional sujeto a
compatibilidad/accesibilidad, HOME de todas las disciplinas comerciales. Sin
autorización, presentación y muestras expresamente habilitadas con opción de
solicitar/comprar digital sin asistir ni ocupar cupo; catálogo sin recursos protegidos.
PWA-019: dos fuentes independientes, presencial habilitada en CRM con continuidad
explícita hasta retiro (resolución posterior PWA-2B.3) O derecho digital
comprado/habilitado durante tres meses. Pago no equivale
a autorización; backend verifica fechas. Vencimiento selectivo conserva identidad
y otras fuentes. Sin pago único indefinido ni renovación automática inicial.
Promesa aprobada: «Tres meses de acceso al contenido educativo disponible y a las
incorporaciones que se realicen durante ese período», sin cantidad mínima de materiales.
[Reconciliación comercial y procedimiento propuesto](iterations/2026-11-pwa-2a.md#complemento-final-pwa-018019--home-y-fuentes-de-autorización).

## PWA-1B.1 — contrato aprobado, implementación local (17/11/2026)

Se adopta el preflight PWA-1B.0 y sus cuatro observaciones de cierre, según paquete
externo de continuidad y autorización expresa del propietario. Una identidad
institucional por persona; autorización futura portal independiente de admin.
Piloto de exactamente dos pares identidad/instructor explícitos e inmutables tras
sellar. Deshabilitar no libera cupos; no hay onboarding ni grants implícitos.
Identidades/asignaciones reales se comprobarán separadamente en PWA-1C.

Revocación selectiva: `security_seq` ordena, `min_login_seq` invalida intentos del
vínculo afectado y `emergency_epoch` invalida globalmente en cierre de emergencia.
No usar timestamps como orden de seguridad ni invalidar A por un cambio de B.
Reintentos con igual UUID requieren actor, contexto de sesión y solicitud
normalizada idénticos; cambian parámetros/revisión/tipo/actor/contexto → conflicto.
El recibo conserva resultado y estados anterior/posterior en la misma transacción
del efecto. Sin ampliar las dos columnas de auditoría aprobadas.

Corrección H1, opción B aprobada por el propietario: `revokePortalSessions`
significa cerrar sesiones portal e invalidar inicios anteriores del usuario,
conservando el estado del vínculo; si sigue habilitado y elegible, permite nuevos inicios.
`setLinkEnabled(false)` retira el acceso hasta rehabilitación explícita; rehabilitar
no recupera sesiones ni intentos previos. No usar nombres de revocación de acceso
para una operación que solo revoca sesiones. Evento: `portal.sessions.revoked`.

H2 es dependencia futura, sin implementación en PWA-1B.1: otorgar de forma
supervisada `facilitator` a Hernán y Jesica preservando `admin`, con autorización
separada y comprobación de IDs. Antes de activar se deberá acordar atomicidad
con el sellado o etapas auditadas con recuperación; contemplar que el mecanismo
actual de concesión de rol revoca sesiones administrativas del usuario. El sellado
actual exige el rol previo y no lo concede. No modificar cuentas reales aquí.

PWA-1B.1 no activa autenticación portal, cuentas, recursos ni sesiones operativas.
Callbacks, cookies, guard y logout portal, conflicto CRM A/portal B y hooks sobre
mutaciones institucionales/instructores corresponden a PWA-1B.2. No relajar la
revocación administrativa actual. Esquema/portal ausentes no afectan al CRM.
La validación MySQL local no acredita aplicación de 021 en bases conservadas,
integración a main/CI remoto ni despliegue.
[Contrato y evidencia](iterations/2026-11-pwa-1b1.md).

## Decisiones operativas — Google Login y builds SiteGround (13/11/2026)

Google Login está aceptado funcionalmente en producción; la incidencia queda cerrada. [Evidencia y límites](iterations/2026-11-google-login.md#cierre-productivo-aceptado--13112026).

El propietario conserva el acceso compartido habilitado durante al menos uno o dos meses adicionales como contingencia deliberada y transitoria. La coexistencia de métodos es un riesgo residual conocido y aceptado temporalmente. Revisión aproximada entre diciembre de 2026 y enero de 2027, sin caducidad ni retirada automática. No hay autorización para retirarlo ahora. Su retirada exige decisión expresa y evaluación previa del procedimiento de recuperación administrativa, cuyo ensayo productivo completo no está acreditado.

En cada despliegue SiteGround se conservan siempre el build productivo actual y el inmediatamente anterior para controlar inodos. Estado confirmado por el propietario al cierre: actual afd3cce, anterior dbe4e97 y cinco builds más antiguos eliminados. Conservar el anterior no garantiza por sí solo una restauración integral de la aplicación o la base de datos.

## Aclaración de vigencia — 07/11/2026

Sin nuevas decisiones: los cortes fechados se conservan como antecedentes. D002 mantiene la inmutabilidad; producción tiene `001–016` según cierres documentados de 10.1/10.2, no una próxima numeración permanente. D013/D020 conservan reglas económicas, pero la navegación y pendientes gráficos antiguos fueron sustituidos por Estadísticas v2 mensual/anual publicada. D022–D024 cuentan con Know-How real, propuestas y MCP privado versión 6 operativos. La aceptación P0 consultiva (issue #2 cerrada el 06/11 según el propietario) no acredita rentabilidad certificada, atribución por actividad ni simulaciones deterministas. Google Login fue aceptado funcionalmente en producción el 13/11/2026; este punto supera el corte del 07/11. Fuentes: [estado operativo](PROJECT_STATE.md), [Iteración 11](iterations/2026-11-statistics-monthly-v2.md) y [contrato P0](AI_COMMERCIAL_PLANNING.md).


## Regla vigente — propuestas Know-How (cierre 02/11/2026)

ChatGPT solo lee documentos activos y envía propuestas con autorización conversacional explícita declarada por el cliente. Esa declaración no acredita criptográficamente consentimiento. Una propuesta no cambia el documento; administración compartida revisa y decide desde CRM, sin atribución personal inventada. Aprobación actualiza contenido/versionado; rechazo preserva documento y retira texto propuesto. Base desactualizada bloquea aprobación, request_id protege idempotencia, credenciales de lectura/propuestas independientes y Site privado obligatorio. No existen herramientas MCP de aprobación/rechazo. Estas reglas consolidan el alcance aprobado de [Iteración 10.1](iterations/2026-11-knowledge-proposals.md), sin ampliar funciones.

Este documento registra decisiones que no deben rediscutirse en cada iteración salvo que exista un motivo explícito para cambiarlas.

## D001 — Git y producción

`main` es productiva y su push dispara deploy en SiteGround. Los pushes y la integración a main quedan manuales del propietario después de validar y aprobar. En iteraciones aprobadas, Codex administra autónomamente Git local, archivos, validaciones y commits dentro del alcance autorizado; se mantienen prohibidas las operaciones Git destructivas y los cambios productivos.

## D002 — Migraciones aplicadas son inmutables

No editar migraciones ya aplicadas. `001.sql` a `011.sql` aplicadas y registradas en producción según operaciones y verificaciones del propietario confirmadas el 23/10/2026; Codex no realizó una comprobación productiva independiente. `009.sql` separa receptor/medio; el cierre previo de Cobros en `df04f17` conserva su evidencia. `010–011` incorporan Gastos Recurrentes e independencia mensual, también aplicadas en `prisma_test` y `prisma_dev`. Pruebas destructivas y de recuperación exclusivamente en `prisma_test`. Actualización de estado al 02/11/2026: 012–013 aplicadas y registradas en producción según el propietario; próxima numeración: `014.sql`. El registro del 23/10 se conserva como antecedente. Reintentos deben soportar DDL parcial de MySQL.

## D003 — Dinero

Usar `DECIMAL(12,2)`. Nunca `FLOAT`.

## D004 — Períodos explícitos

Un período solo existe si fue creado explícitamente mediante la funcionalidad de períodos. Ningún gasto, fecha, importación o migración puede crearlo automáticamente.

## D005 — Fecha de gasto

La fecha de un gasto general debe pertenecer exactamente al período seleccionado. Esto se valida en frontend y backend. Excepción de Eventos Especiales (Iteración 10.2 local): al asociar un adicional, se imputa al período del evento y admite fecha efectiva anterior. Reprogramar no mueve gastos: conserva asociación y período contable original; la ficha informa esos gastos. Desvincular exige período de la fecha real y categoría compatible. Al cancelar, se reutiliza automáticamente la categoría adicional del mismo nombre en ese período, sin duplicar registros ni crear períodos/categorías. Si faltan, rollback completo. No se falsifican fechas.

## D006 — Gastos sin categorías por defecto

`Publicidad`, `Insumos`, `Otros`, etc. no se crean automáticamente. Cada período empieza sin categorías y el usuario crea solo las que necesita.

## D007 — Gastos y cierre de período

Un período cerrado es de solo lectura. Crear, editar o eliminar categorías/gastos requiere reabrir explícitamente el período. Excepción acotada autorizada en Iteración 10.2: cancelar un evento permite reabrir temporalmente los períodos cerrados afectados por el traslado de sus gastos, exclusivamente con autorización administrativa explícita para cada ID. Validación completa, bloqueo, reapertura, traslado y restauración del cierre ocurren en una transacción; un error revierte todo. La excepción no habilita otras escrituras.

## D008 — Publicidad histórica

`advertising_investments` se conserva como respaldo. El modelo operativo actual es `period_expense_categories` + `period_expenses`.

La migración histórica solo opera sobre períodos existentes. Si encuentra un histórico sin período, debe detenerse e informar; nunca inventar el período.

## D009 — Actividades históricas

`activities.instructor_id` es legado y no es fuente de verdad histórica. La asignación real de facilitadores se resuelve mediante horarios/ofertas del período.

Corrección de presentación aprobada el 28/10/2026 (Iteración 9): el nombre visible del facilitador se obtiene del catálogo global vigente `instructors.name` / `surname` mediante su `instructor_id`, también en períodos anteriores y cerrados. `schedule_instructors.display_name` se conserva físicamente como snapshot, incluida su copia al clonar; no es el nombre principal de presentación. Renombrar el catálogo no modifica asignaciones, cuentas, honorarios, pagos, saldos ni snapshots. Los nombres de actividades/ofertas por período mantienen su semántica histórica y las protecciones de D015 permanecen vigentes.

## D010 — Clonación de períodos

La clonación implementada copia configuración operativa, no movimientos, personas ni membresías.

Copiar:

- ofertas/actividades del período;
- nombre de oferta;
- modalidad;
- días;
- horarios;
- facilitadores asignados;
- configuración necesaria para iniciar el nuevo período.

No copiar:

- personas;
- inscripciones;
- cuentas mensuales;
- cobros;
- pagos;
- deudas/saldos;
- cuentas/pagos de facilitadores;
- gastos;
- ningún movimiento financiero.

## D011 — Receptor y medio de cobro independientes

- Receptor de cada payment: `jesica` (Jésica) o `hernan` (Hernán), responsable del dinero PRISMA.
- Medio: exclusivamente `cash` (Efectivo) o `transfer` (Transferencia).
- Las cuatro combinaciones son válidas. Nuevos pagos requieren ambos campos explícitos, sin defaults ni dependencia entre selectores.
- `009.sql` materializa la clasificación histórica vigente: cash → jesica y transfer → hernan. No deja receptores nulos, no agrega legacy_method ni cambia timestamps.
- No cambia cuentas, saldos, sobrepagos, membresías ni cierre de períodos.
- Forms conserva su clave conservadora de duplicados sin recipient. Hashes/receipts anteriores se preservan; reconocimiento legacy exclusivamente de operaciones completadas.

## D012 — Modelo financiero único PRISMA

La separación especial de Informática y Cartera Independiente fue evaluada y descartada por el usuario. Se reemplaza la decisión anterior de separar ingresos. No agregar cuentas independientes, clasificación por actividad, exclusiones del Dashboard ni reglas particulares de deuda. Esta iteración solamente separa receptor y medio en payments.

## D013 — Estadísticas

Antecedente del 2026-10-22: la ruta y pantalla existían como shell visual cuando Hernán aprobó las definiciones funcionales principales del diseño de la iteración 8. La implementación requería autorización expresa. Estado posterior: resumen v1, IPC y desglose de gastos implementados; publicación en `51e247e` y validación productiva confirmadas por el propietario el 23/10/2026. Los siete acordeones y sus gráficos siguen diseñados, sin implementar. La ampliación estratégica se registra en D020, sin alterar los acuerdos originales siguientes.

- Resumen ejecutivo inicial limpio, prioritariamente económico, seguido de siete categorías en acordeones con una sola categoría abierta por vez.
- Recharts es la primera opción gráfica; instalación, versión y validación quedan para una etapa posterior.
- Motor determinista reutilizable, con precisión decimal y distinción entre período económico, fecha de movimiento y fecha de registro.
- Importes parcialmente conocidos se presentan como subtotales con advertencias de cobertura. `amount_due=NULL` no equivale a cero; deudas y créditos se mantienen separados, sin compensar personas.
- Continuidad principal sobre personas únicas con inscripción en períodos mensuales consecutivos, diferenciada de la pertenencia por membresías. Inscripción no prueba asistencia y ausencia posterior no prueba abandono.
- No presentar ganancia neta ni un resultado parcial como beneficio hasta aprobar el modelo contable. No atribuir el importe íntegro de un paquete a cada actividad.

Categorías, indicadores v1, limitaciones, propuestas técnicas y decisiones pendientes: [diseño funcional de Estadísticas](iterations/2026-10-statistics-design.md). Este acuerdo no autoriza código, dependencias, migraciones, conectores ni cambios del Dashboard.

## D014 — Pertenencia explícita a períodos

La existencia de una persona en BBDD no implica pertenencia a ningún período. La pertenencia persona ↔ período es explícita e independiente de las actividades. `period_memberships` es su fuente canónica.

- Agregar al período crea únicamente membresía, sin cuentas, importe a cobrar, inscripciones ni pagos.
- Una persona puede pertenecer sin actividades; cancelar la última actividad no elimina su membresía.
- Quitar bloquea con `409` ante cualquier inscripción, pago o importe a cobrar definido, incluido `0.00` (decisión explícita de no cobrar ese mes).
- Una cuenta estrictamente vacía (`amount_due IS NULL`, cero pagos y cero inscripciones del mismo par persona/período) puede eliminarse automáticamente al quitar la membresía. `NULL` significa importe todavía no definido; no equivale a cero.
- Eliminar cuenta vacía y membresía es atómico dentro de `peopleTransaction`; cualquier fallo revierte ambas eliminaciones. Nunca se elimina la persona global ni datos de otros períodos. Sin cuenta ni inscripciones se elimina solamente la membresía.
- Períodos cerrados conservan lectura histórica y bloquean altas/bajas de membresías.
- Personas archivadas no pueden incorporarse; sus membresías existentes siguen visibles.
- Crear/clonar períodos deja cero membresías. Importar personas al catálogo global no incorpora a ningún período; confirmar la importación específica de inscripciones sí incorpora explícitamente a las filas no omitidas, dentro de su transacción.
- El backend valida pertenencia y período antes de escribir; FK compuestas desde inscripciones/cuentas refuerzan integridad sin cascadas destructivas.

## D015 — Configuración eliminable e historia persistente

Configuración no equivale a historia. Las eliminaciones son explícitas, acotadas y transaccionales dentro de `peopleTransaction`, sin nuevas cascadas ni desactivar FK.

- Eliminar un período exige estado abierto y ausencia de membresías, inscripciones, cuentas/cobros, cuentas/pagos de facilitadores, gastos y referencias externas/incompatibles a sus horarios. Publicidad histórica del mismo mes también bloquea. Se elimina exclusivamente su configuración: categorías vacías, asignaciones, horarios, días y ofertas; después el período. Catálogos, personas y otros períodos se conservan.
- Para eliminar el período completo, `period_activities.ever_used` y `activity_schedules.ever_used` no bloquean por sí solos: pueden quedar de inscripciones canceladas explícitamente. No se ponen en cero. Esta regla se basa en datos persistentes actuales, no afirma que nunca hubo operaciones.
- Editar año/mes exige un período abierto realmente vacío de configuración y datos. Un período cerrado debe reabrirse antes de editarlo o eliminarlo.
- DELETE individual de oferta exige oferta y todos sus horarios nunca utilizados, sin inscripciones, slots ni cuentas de facilitadores. Elimina días, horarios y asignaciones propios, sin eliminar la actividad global.
- DELETE individual de horario exige `ever_used=0`, sin slots ni asignaciones del par oferta/facilitador con cuenta persistida que necesiten preservar su snapshot. Elimina sus asignaciones y el horario, conservando la oferta.
- Oferta/horario utilizados conservan sus protecciones de edición y borrado individual aun después de cancelar inscripciones; pueden deshabilitarse.
- Los flags globales de actividades/facilitadores siguen almacenados y activándose por compatibilidad, pero no determinan por sí solos borrabilidad ni la etiqueta «Con historial». Una actividad global requiere cero ofertas y cero inscripciones; primero deben retirarse explícitamente sus ofertas preparatorias.
- Un facilitador global sin historia puede eliminarse retirando sus asignaciones a horarios nunca usados, en una misma transacción. Bloquean horarios usados, slots, cuentas/pagos, referencias legacy y períodos cerrados cuyas asignaciones deban modificarse. Los otros facilitadores y los horarios se conservan.
- Cualquier cuenta de facilitador bloquea, incluso con importe NULL y sin pagos: no se define una excepción de cuenta vacía en esta iteración.
- Categorías sin gastos son configuración eliminable junto con el período. Cualquier gasto bloquea el período antes de borrar categorías. El DELETE individual de categoría conserva su comportamiento existente.
- QA usa la misma función de eliminación de catálogos que la API, conservando lista permitida, revisión y fingerprint.

Sin migración ni recálculo/reset de flags. Los receipts se conservan: su hash no permite reconstruir el período y no hay una auditoría completa de movimientos ya eliminados. Evidencia productiva de Noviembre 2026 aportada por el usuario; Codex no consulta ni modifica producción. Detalle: `iterations/2026-10-configuration-cleanup-rules.md`.

## D016 — Dashboard y período seleccionado

Todo dato administrativo y operativo del Dashboard pertenece al período seleccionado: KPIs, carteras, saldos, gráfico y programación semanal con inscriptos. La programación usa el día semanal actual dentro de ese período, incluso histórico o futuro; no afirma asistencia ni clases efectivamente dictadas. Solo fecha/hora y eventual clima representan el momento actual en Argentina, independientemente del período.

«Total inscriptos período» cuenta personas únicas incorporadas mediante membresías, incluso sin actividades. «Inscripciones en actividades» cuenta inscripciones, permitiendo que una misma persona participe en varias actividades; varios horarios no agregan inscripciones por sí solos. Se conservan los cálculos existentes del backend. Sin creación implícita de períodos, fallback a otros meses ni cambios de restricciones de períodos cerrados.

## D017 — Honorarios y gastos operativos diferenciados

Hernán confirmó el 2026-10-22 que actualmente los pagos a facilitadores de PRISMA se registran exclusivamente en el módulo Pago Facilitadores, no en Gastos. Es una confirmación del propietario sobre su operación, no una nueva auditoría de datos productivos. No asumir duplicación efectiva sin evidencia.

Honorarios y gastos operativos son dominios diferenciados. Los honorarios son importes fijos por prestación pactada, variables entre facilitadores, actividades y períodos; no porcentajes automáticos de ingresos. Conservar controles para evitar futuras dobles imputaciones, sin modificar ahora la registración. La suma de gastos registrados no demuestra que estén pagados ni habilita por sí sola un resultado neto.

## D018 — Gastos recurrentes configurables y adicionales

Definición aprobada y llevada a implementación local el 2026-10-22. Un concepto recurrente transversal tiene un importe por período: primera carga crea un movimiento y la corrección actualiza el mismo ID. Catálogo configurable por instalación; la acción explícita PRISMA configura Alquiler, Expensas, Luz, Gas, Internet, Agua, Impuestos y Cobertura médica (Emerger, gasto operativo). No hay seed universal, categorías por defecto, creación implícita de períodos ni copia mensual de importes.

Ausencia se muestra como `$ —`; cero histórico válido es distinto de ausencia. Se conserva la restricción de importes positivos nuevos. Primera fecha del gasto vacía y obligatoria dentro del período. Correcciones conservan concepto, fecha y notas salvo edición explícita. Cerrados: consulta, lápiz visible deshabilitado; escritura solo tras reapertura.

Históricos se vinculan expresamente por IDs revisados; no por nombres. Un movimiento se marca conservando campos y timestamps originales. Varios se conservan en revisión, con subtotal de consulta sin fusión ni edición agregada. Desvincular exige confirmación y conserva movimientos en adicionales. El catálogo no cambia nombres mensuales ya persistidos. Con 011, desactivar solo afecta la disponibilidad inicial de períodos futuros: nunca retira presencias mensuales existentes ni sus históricos.

Unicidad MySQL de categoría/concepto/período y movimiento canónico, locks transaccionales, comparación optimista y guardas en todas las rutas genéricas de Gastos. SQL administrativo sin marcador no queda cubierto por el índice: la lectura detecta y bloquea edición ante múltiples/inconsistencias. Estadísticas suma las mismas filas una vez; facilitadores independiente, sin ganancia neta aprobada. 010 validada en prisma_test y aplicada controladamente en prisma_dev con autorización posterior. El propietario informó haber configurado y probado allí los ocho conceptos; Codex no los configuró ni revalidó. Cierre posterior confirmado por el propietario el 23/10/2026: 010–011 aplicadas y registradas en producción, catálogo configurado y ampliado por UI; no asumir ocho conceptos universales. [Diseño](iterations/2026-10-recurring-expenses-design.md) y [cierre técnico](iterations/2026-10-recurring-expenses-implementation.md).

## D019 — Corrección mensual y desglose de Gastos

La acción **Quitar importe** solo elimina el único movimiento recurrente canónico confirmado por ID e importe dentro del período seleccionado. Conserva la categoría y tarjeta, vuelve a representar `$ —` y respeta el bloqueo del período cerrado. Si hay varios movimientos o el registro dejó de coincidir, no elimina una suma ni elige un registro automáticamente. Nunca altera importes de otros períodos.

Estadísticas ofrece **Ver desglose** de movimientos reales del período: recurrentes y adicionales, nombre, importe agrupado por categoría, cantidad de movimientos, subtotales y total. Gastos registrados no significa pagados. El total debe reconciliar con el KPI, y la suma conserva DECIMAL en backend.

La posición y presencia de tarjetas son propias del período, persistidas mediante 011. El contrato fue aprobado e implementado localmente; las pruebas DB automatizadas se realizaron exclusivamente en prisma_test. La activación posterior en prisma_dev y el cierre productivo confirmado por el propietario el 23/10/2026 superan el estado inicial de activación pendiente. Una ausencia se conserva hasta reincorporación explícita, aun si el concepto sigue activo globalmente. Períodos nuevos (también al clonar) incorporan el catálogo activo sin crear categorías, importes ni movimientos. Conceptos nuevos se agregan explícitamente a meses existentes abiertos; cerrados requieren reapertura.

Quitar del período conserva catálogo y categoría; elimina la presencia y, únicamente con confirmación del estado completo, un movimiento canónico único. Múltiples o inconsistencias bloquean la operación. Reincorporar no restaura dinero. Posiciones 1..N únicas y compactas, revisión BIGINT UNSIGNED transportada como texto decimal, transacciones y comparación de revisión rechazan formularios obsoletos con 409. Quitar importe conserva presencia y posición. Estadísticas sigue sumando movimientos reales independientemente de presencia/actividad del catálogo. [Registro histórico de implementación, pruebas y activación](iterations/2026-10-recurring-period-independence.md); estado productivo vigente en [PROJECT_STATE](PROJECT_STATE.md).

## D020 — Doble finalidad de Estadísticas y capa analítica compartida

Ampliación de D013 aprobada documentalmente el 23/10/2026. Estadísticas tiene dos finalidades complementarias: paneles, indicadores, gráficos, distribuciones y comparaciones para la gestión administrativa, financiera, operativa y comercial; e infraestructura analítica reutilizable para futuras consultas autorizadas de ChatGPT u otros asistentes. El objetivo es analizar información actual e histórica, evaluar resultados y tendencias y, con modelos aprobados, simular escenarios y apoyar decisiones estratégicas sin reconstruir manualmente reglas ni depender de capturas. PRISMA es el emprendimiento de la primera instalación, no el nombre genérico del software.

El backend define y calcula las métricas; React y el futuro uso de Recharts son presentación. La interfaz, los informes y las futuras consultas autorizadas deben reutilizar la misma capa analítica. Cada métrica debe disponer de significado, fórmula, fuente, período, criterio temporal, unidad, cobertura y limitaciones. Preservar precisión monetaria y distinguir importe desconocido, cero, ausencia de registros y error; período económico, fecha efectiva del movimiento y fecha de registro son ejes diferentes. Se mantienen las restricciones de D013 sobre asistencia, bajas, ganancias netas y atribución por actividad.

Utilidad analítica, excelencia visual/experiencia de usuario y preparación para IA son dimensiones inseparables: ninguna debe perjudicar a las demás. La calidad estética es criterio de aceptación desde el diseño; cada gráfico debe justificar su presencia por el valor que comunica, con precisión, accesibilidad y coherencia con la identidad del sistema. Criterios y límites de presentación profesional en [Diseño visual y experiencia de usuario](iterations/2026-10-statistics-design.md#diseño-visual-experiencia-de-usuario-y-presentación-profesional).

Este registro no autorizó originalmente la integración. Actualización vigente 25/10/2026: D024 y la etapa local autorizada establecen API empresarial de lectura → complemento MCP privado → ChatGPT; implementación local, sin conexión ni despliegue. Autenticación, permisos, privacidad y trazabilidad siguen siendo obligatorios. No se presume acceso directo de ChatGPT a MySQL; desidentificar no garantiza anonimato.

Estado: resumen v1, IPC y desglose implementados, con publicación y validación productivas confirmadas por el propietario; siete bloques y apertura exclusiva aprobados funcionalmente pero sin implementar. La secuencia mensual → anual → histórica está aprobada como evolución, con entregas sujetas a autorización. Los dos gráficos mensuales de gastos recomendados en la inspección son una propuesta, no un alcance de desarrollo aprobado. La conexión con IA es un proyecto posterior independiente. Detalle técnico en [ARCHITECTURE](ARCHITECTURE.md#estadísticas--v1-publicada-y-capa-analítica-compartida) y secuencia en [ROADMAP](ROADMAP.md#prioridad-5--estadísticas).

## D021 — Honorarios dinámicos y límites del análisis económico

Ampliación de D017 aprobada documentalmente el 23/10/2026 a partir de las aclaraciones del propietario. Los honorarios son mayoritariamente fijos respecto de la cantidad de participantes, sin tarifa universal. Pueden variar entre profesionales, actividades y períodos; renegociarse mensual, bimestral, trimestralmente o cuando corresponda; y aumentar al agregar horarios, sesiones o prestaciones. Un cambio de acuerdo no autoriza sobrescribir importes históricos ni aplicar porcentajes automáticos por participante.

No deducir automáticamente rentabilidad por participante o actividad a partir de esos honorarios. Gastos registrados, honorarios comprometidos, pagos realizados, ingresos atribuibles y resultado económico son conceptos distintos. Tarifas, paquetes, promociones, atribución de ingresos y costos directos/compartidos requieren definiciones adicionales antes de simulaciones o resultados por actividad. No se aprueba aquí una fórmula de ganancia neta ni un nuevo KPI de excedente parcial.

## D022 — Base de Conocimiento Empresarial por instalación

Decisión conceptual aprobada el 23/10/2026. Cada instalación tendrá un Centro de conocimiento privado dentro del sistema en una etapa posterior: cargar, crear, editar, consultar, activar/desactivar, exportar y recuperar archivos Markdown, con historial de versiones y respaldos. Se distinguirán instrucciones del asesor y documentos de conocimiento empresarial. Los documentos no se incorporarán automáticamente al código fuente ni al repositorio público; las instalaciones independientes no compartirán documentos ni información. D024 conserva este desarrollo futuro, sin implementarlo en la API empresarial actual.

El almacenamiento definitivo, los permisos y la recuperación documental se diseñarán posteriormente. El diseño será reutilizable por distintas empresas, sin convertir automáticamente el producto en SaaS. La futura IA consultará únicamente interfaces autorizadas, inicialmente de lectura; los documentos empresariales no podrán anular políticas de seguridad ni autorizar operaciones por sí mismos. Es conocimiento consultable y personalización contextual, no entrenamiento del modelo.

No se implementa el módulo ni se eligen almacenamiento de archivos, base de datos, búsqueda vectorial, API o MCP. Los documentos privados locales excluidos de Git necesitan respaldos independientes: Git no los sincroniza ni aporta su historial de versiones. Límites conceptuales en [ARCHITECTURE](ARCHITECTURE.md#conocimiento-empresarial-y-asesor-ia--diseño-conceptual).

## D023 — Asesor empresarial contextual

Objetivo estratégico aprobado el 23/10/2026: un futuro asistente de gestión combinará conocimiento empresarial privado, indicadores operativos y económicos del sistema y contexto externo verificado y actualizado para evaluar alternativas y planificar decisiones. Abarcará planificación comercial y operativa, calendario de oportunidades, campañas, promociones, eventos y escenarios económicos; su alcance excede el análisis financiero.

La información deberá distinguir hechos, estimaciones y supuestos, identificar fuentes y fechas y explicitar cobertura, costos, riesgos y alternativas. La etapa vigente autoriza backend local de lectura y su validación; conexión del Site y despliegue siguen pendientes de autorización. No hay escritura operativa ni API paga de modelos. Contrato independiente del proveedor; fuentes y alcance vigente en D024 y [planificación comercial](AI_COMMERCIAL_PLANNING.md).

## D024 — Acceso empresarial completo para el asesor autorizado

Decisión expresa y definitiva del propietario del 25/10/2026: PRISMA funciona como libro abierto empresarial para su asesor debidamente autenticado y autorizado. Máxima disponibilidad de información empresarial y mínima exposición de datos personales. Se sustituye la política inicial de supresión generalizada por grupos pequeños: no aplicar umbral de cinco, supresión complementaria ni ocultar economía, actividades o combinaciones infrecuentes. No es autorización de acceso anónimo ni publicación de información empresarial.

Incluir obligaciones, cobros, deudas/créditos, gastos y conceptos/categorías controlados, recurrencia, acuerdos de honorarios y pagos por profesional/actividad, personas/inscripciones/plazas diferenciadas, combinaciones y continuidad/comparaciones según registros existentes. No inventar tarifas/paquetes, bajas reales, capacidad, costos incrementales ni atribuciones de ingreso ausentes. No calcular utilidad neta o rentabilidad por actividad sin modelo aprobado; D021 permanece vigente.

Excluir identidades/IDs reales de participantes, documentos, teléfonos/correos privados, domicilios, emergencias, salud, notas personales, secretos y texto libre privado innecesario. Denominaciones empresariales e identificación operativa de facilitadores son pertinentes; sus contactos/documentos privados quedan excluidos. Agregar combinaciones/continuidad sin exportar IDs; si una futura consulta necesitara detalle de personas, usar seudónimos adecuados y un diseño específico. No se garantiza anonimato frente a información externa o diferencias temporales, y ese riesgo residual no reinstaura supresiones que inutilicen P0.

Arquitectura: sistema → API segura de lectura → complemento MCP privado → ChatGPT, sin API paga de modelos en esta etapa y con contrato independiente del proveedor de IA. La IA recomienda; administradores deciden. Sin escrituras operativas. Centro de conocimiento privado dentro del sistema, con Markdown, acceso y versiones, en etapa posterior; no se implementa ahora.

El asesor combinará datos internos con fuentes externas actuales sobre inflación/indicadores oficiales, ANSES/jubilaciones/pensiones, poder adquisitivo, mercado rosarino, feriados/calendario local, festividades, estacionalidad, eventos y costos. Identificar fuentes y fechas, sin constantes coyunturales permanentes ni integración externa nueva en esta etapa. [Especificación](AI_COMMERCIAL_PLANNING.md) y [entrega local](iterations/2026-10-ai-read-context.md).

## Nota cronológica de estado — 27/10/2026

Esta nota registra un hito posterior, sin introducir una decisión ni reescribir D020–D024. Sus referencias a etapa local, despliegue/conexión pendientes o siete acordeones exclusivos se conservan como antecedentes; el estado operativo actual está en [PROJECT_STATE](PROJECT_STATE.md) y [ARCHITECTURE](ARCHITECTURE.md).

La conexión autorizada ChatGPT ↔ MCP privado ↔ API empresarial 2.0 de lectura está funcionando. Backend publicado en `448554fb38e65ac753161c83616594ccec832eac` en `hernan-go/prisma-crm`; Worker respaldado en el repositorio privado `hernan-go/prisma-mcp`, commit `25487c43778370fce101e24f697b011ff7201219`, tag `v1.0.0`. El propietario confirmó consulta real de octubre de 2026 desde Work y ChatGPT normal. Las 23 pruebas sintéticas del respaldo son evidencia separada; no se afirma conciliación contable con Dashboard ni un procedimiento independiente de redespliegue del mismo Site desde Codex ya comprobado.

Se conservan P0 y la especificación del asistente comercial completo, todavía pendiente; Centro de Conocimiento real y simulaciones pendientes, con cinco documentos ficticios en la herramienta MCP de conocimiento. No hay API paga de modelos ni escritura operativa. Estadísticas tiene 3 de 6 gráficos principales publicados, dos acordeones independientes y Skeleton Loaders exclusivamente en Estadísticas. Google Login sigue aprobado y pendiente de implementación. La Iteración 9 continúa abierta; PRISMA es el emprendimiento usuario del sistema.

## D025 — Eventos Especiales: recaudación comercial vigente (local, 05/11/2026)

Catálogo común de Personas, precio sugerido y precio individual independiente, pagos múltiples con receptor/medio propios. Sin cupos, asistencia, circuito visible de reintegros ni cierre obligatorio. Carteras representan atribución comercial, no caja física: bajas con devolución administrativa excluyen cobros de su receptor y medio originales. Reincorporar recupera el precio individual y nunca restaura pagos excluidos. Corregir/eliminar cobros conserva evidencia e idempotencia. Los reintegros legacy se descuentan de los cobros originales en orden estable por ID, nunca de la cartera que devolvió; la corrección materializa esa deducción con originales en auditoría.

Eliminar evento vacío es definitivo con recibo técnico; con actividad es cancelación lógica. Cancelados no computan en ingresos, obligaciones, participantes ni Carteras. Sus gastos reales se conservan generales según D005/D007. Numeración persistente por período, sin reutilizar números eliminados/cancelados/reprogramados. Reprogramar mantiene identidad y fechas reales de pagos, reimputa ingresos y obtiene el siguiente número del destino, sin mover gastos. Dashboard separa Talleres de un único evento seleccionado; el total superior suma todos los vigentes y no depende del selector. MCP mantiene agregados sin identidades ni movimientos individuales.

Aclaración técnica del 06/11/2026, sin cambio de política comercial: `collections/refunds` del contrato CRM–MCP representan cobros/reintegros registrados vigentes elegibles antes de neteo; sus sumas coinciden con los agregados. Una baja administrativa no acredita devolución efectiva ni crea un reintegro. `recorded` distingue importes actuales conservados, anulados y excluidos; sus exclusiones administrativas son subconjunto de anulados, y no reconstruye valores anteriores a correcciones ni caja histórica. Originales conservados en auditoría. Pendiente individual limitado a cero y saldo global obligación menos recaudación son magnitudes distintas. Las definiciones completas y pruebas actuales están en [cierre técnico de Iteración 10.2](iterations/2026-11-special-events-stage-3.md). Esquemas intermedios 014/015 se rechazan explícitamente; no se presentan cifras parciales como válidas.

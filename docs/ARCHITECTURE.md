# OBERON-SYSTEM — Arquitectura

PWA-6C.3-R1 integra mantenimiento reforzado y contrato de escritura v2 con intenciones previas. PWA-6C-UX agrega referencias PDF privadas, carga reanudable directa y exportación mensual educativa. [PWA-6C-UX](iterations/2026-12-pwa-6c-ux.md).

Un Express y una DB sirven CRM en oberon.com.ar y el portal común en app.oberon.com.ar, manteniendo /app/. [Decisión y evidencia F2](iterations/2026-12-pwa-6b3-f2.md)

PWA-6A separa las sesiones por contexto y verifica actor, identidad efectiva y asignación dentro de la transacción. Accesos PWA exige una sesión CRM vigente vinculada con WebAuthn, y el portal usa una autoridad separada para delegar. PWA-6B.2 añade workspace de solo lectura y reanudación personal con credencial opaca rotatoria, preservando contexto, vencimiento absoluto y límites de autoridad de 6A/R1. El cliente verifica el contexto previo al restaurar una pestaña. [Informe](iterations/2026-12-pwa-6b2-facilitator-ux.md)

## Alta manual de pagos

`POST /api/payments` requiere un único `Idempotency-Key` UUID. Responde 201 al crear y 200 al recuperar `{id}`. El middleware vincula el método de acceso efectivo y la transacción revalida su sesión bajo lock. El orden es lock de personas, autoridad individual (institución, usuario, roles, vínculo, sesión) o fila de sesión legacy, operación y finalmente validaciones financieras. El alta, la cuenta necesaria y el registro se confirman juntos. `GET /api/payments/creation-status` recibe el mismo encabezado y devuelve un estado privado sin caché. El importador comparte la primitiva financiera y mantiene su transacción por lote. `POST /api/payments/creation-cancellation` con `{cancel:true}` usa la misma exclusión y autoridad para conservar una confirmación o registrar cancelación terminal. La clave cancelada bloquea altas posteriores; no modifica pagos existentes. Consulta y resolución devuelven estados privados sin caché. R3 registra el propietario legacy como el par del servidor `legacy/shared-admin` dentro de la base de la instalación. El hash de sesión sigue siendo independiente y se revalida bajo lock. Las operaciones individuales conservan su propio tipo y propietario. [Contrato y límites de propiedad](iterations/2026-11-n1-payment-idempotency.md).

G1 y N2 están desplegadas según el propietario. El estado de la autoridad administrativa compartida, el OAuth diferido y los controles de apertura se rigen por las [decisiones vigentes](DECISIONS.md#vigencia-operativa-al-01122026).

## Recibos y correcciones financieras

La candidata 024 conserva número, snapshot, autor y referencias originales de cada recibo. D4.1 habilita emisión, consulta, anulación, sustitución y replay con autoridad administrativa compartida o individual. Ambas autoridades también pueden corregir pagos y dar de baja inscripciones con referencias históricas. El autor administrativo queda separado del receptor del pago y de la firma institucional. El middleware determina el principal y la transacción revalida su sesión antes de aceptar el comando o devolver su resultado previo.

La operación conserva el UUID individual histórico o el identificador reservado `shared-admin` en `payment_receipt_operations.actor_id`. En correcciones financieras nuevas, `evidence_json` guarda el tipo de autoridad, el motivo normalizado, los valores anteriores y los números afectados. La huella y el replay son compatibles con evidencia anterior. El recibo conserva su autor original. [Contrato y validaciones](iterations/2026-11-n2-reconciliation.md)

G4 reserva el UUID y lo vincula a una autoridad efectiva en el journal 024. La escritura confirma la reserva en la misma transacción que el recibo o la corrección. Consulta y cancelación revalidan la autoridad. La cancelación terminal y la escritura comparten el bloqueo de personas, y una consulta sin resultado mantiene el intento pendiente. El navegador conserva el UUID y un marcador fijo. [Validación de G4](iterations/2026-11-n2-reconciliation.md#g4-y-recorrido-de-migraciones)

## Identidad del producto

OBERON-SYSTEM es el nombre vigente del producto. PRISMA identifica a la institución y permanece en sus documentos históricos y contratos que la referencian. El renombrado técnico del repositorio pertenece a [N3](ROADMAP.md#n3--normalización-de-repositorio-y-cicd).

## Portal de facilitadores — PWA-6

### Notificaciones · PWA-6D.1 y 6D.2 integradas

`POST /api/facilitators/notifications` admite preview, issue e history por actividad. 6D.2-B agrega la consulta scope por actividad, con autorización efectiva y grupos vigentes del piloto. El portal comprueba origen, pestaña, sesión y autoridad efectiva. La confirmación HMAC de cinco minutos vincula operación, piloto, actores, delegación, contenido, turnos y audiencia. El bloqueo institucional de withActivity serializa D10 y la emisión. El evento independiente conserva el recibo después del borrado. `POST /api/facilitators/inbox` admite list y open solo con sesión portal de participante y vínculo individual habilitado. La bandeja y la autenticación comparten la validación de sesión, intento consumido del piloto, vigencia, época de emergencia, identidad habilitada con Google, rol participant exclusivo sin vínculo de instructor, persona activa y vínculo vigente de la lista positiva.

En el origen HTTPS del portal se reutilizan el cliente Google, PKCE, CSRF, cookie segura HttpOnly y rutas de autenticación del portal. Registrar por separado `PARTICIPANT_GOOGLE_REDIRECT_URI` con ruta exacta `/api/portal/auth/google/callback`. El servidor selecciona el contexto por host. En 6D.2-B el contexto participante devuelve a `/app/participantes` después del callback. El ingreso y el cierre conservan el ciclo existente. La sesión usa aplicación participant. El CRM y las dos plazas de facilitadores conservan sus reglas.

033 vincula cada intento al UUID del piloto. Al deshabilitar, borrar o reasignar un vínculo activo se revocan en la misma transacción las sesiones participant del usuario anterior. Al avanzar security_seq y participant_min_seq se invalidan todos los intentos participantes pendientes previos, incluso sin identidad conocida. Otros participantes deben reiniciar el login pendiente y conservan sus sesiones vigentes. Rehabilitar exige un login nuevo para el afectado. Usar DML ordinario con triggers activos, nunca TRUNCATE ni sustitución de tablas.

`NOTIFICATION_PILOT` vacío deshabilita el circuito. Solo el operador configura JSON privado con pilot (UUID exclusivo), actors (UUID autorizados), effective (UUID), activities (pares activity y groups con IDs de turnos) y recipients (pares person y user con ID y UUID o user nulo hasta habilitar expresamente la identidad). Usar exclusivamente identidades y grupos aislados de prueba. La pantalla nunca configura el alcance. Cada piloto debe usar un UUID nuevo, sin reutilizar datos sintéticos.

La bandeja usa la audiencia persistida. Los permisos se vinculan a la incorporación y los turnos originales. Una edición conserva las filas de turnos que continúan. Las bajas eliminan permisos por cascada y las desactivaciones mediante triggers. La copia mensual carece de correspondencia durable entre turnos. Por eso el participante solo accede dentro del mes comercial original. No se infiere continuidad por nombre u horario.

El vencimiento bloquea consultas a los 90 días. Con el piloto configurado, el proceso intenta purgar al iniciar y cada hora desde una hora antes de vencer. Solo elimina eventos notification.pilot.issued cumplidos 180 días. Un proceso detenido no garantiza el plazo físico. Verificar ejecución y respaldo general antes del piloto. Al retirarlo, vaciarlo y usar el valor `purge-only` sin acceso de usuarios para mantener la purga de auditoría hasta completar la retención.

**Restauración o retiro.** Mantener servicio y escritores detenidos. Con destino acreditado y autorización específica ejecutar la operación interna `maintainNotifications('recover')` fuera de HTTP. Descarta todos los comunicados del piloto y rota la clave en una transacción. Verificar ausencia de contenidos y permisos, invalidación de referencias, sesiones y consentimientos antes de reabrir. Ante incertidumbre mantener el bloqueo. No reproducir datos ni despachos.

### Web Push del piloto

6D.3 desplegada y activa en piloto cerrado. Web Push sigue deshabilitado por defecto fuera de una activación autorizada. El consentimiento voluntario por instalación dura hasta 90 días o hasta el límite anterior del navegador. Sigue después del vencimiento automático de la sesión de ocho horas. La cookie independiente __Host-oberon_push es aleatoria, Secure, HttpOnly, Strict y solo identifica la instalación. No da acceso a contenido. El alta exige sesión participante, origen, validación del vínculo y una firma que liga la instalación a la sesión y generación. El cierre explícito con CSRF borra la suscripción incluso sin sesión vigente. El retiro de consentimiento y la revocación general cancelan trabajos por cascada. La rehabilitación exige optar de nuevo. Las bajas selectivas conservan otros permisos. El navegador puede conservar un endpoint inerte tras el cierre. La nueva alta lo reemplaza. No se garantiza retirar avisos ya enviados al proveedor o al sistema operativo.

La candidata UX comprueba permiso y suscripción al regresar al portal. El usuario debe activar los avisos explícitamente. El service worker usa un badge SVG público con URL versionada por SHA-256 y mantiene el contenido y el destino fijo del aviso. La aplicación conserva sus identificadores e iconos instalables.

Configuración privada NOTIFICATION_PUSH en servidor y ejecutor, nunca en Vite. JSON estricto con publicKey y privateKey VAPID P-256 de web-push.generateVAPIDKeys(), subject mailto institucional, encryption aleatoria independiente de 32 bytes base64url sin relleno y generation UUID nuevo por activación. Generar fuera de logs, guardar en el gestor privado autorizado, restringir acceso y separar del respaldo MySQL. No registrar endpoints, claves ni respuestas crudas. AES-256-GCM con nonce aleatorio y contexto autenticado protege endpoint y claves. En rotación detener despacho, retirar suscripciones y exigir nuevo consentimiento. No reutilizar generaciones.

Cada emisión encola en la misma transacción solo instalaciones existentes del piloto. D10 elimina dependencias. El ejecutor reserva hasta 25 trabajos por pasada con exclusión transaccional. Antes de iniciar cada petición revalida identidad, piloto, actor, perfil, delegación, grupos y pertenencia original vigente. La espera de red queda fuera del bloqueo. Solo se envía la actividad y «Tenés un nuevo comunicado.» con cifrado aes128gcm a rutas HTTPS admitidas de Google, Mozilla o Apple sin redirecciones. TTL del proveedor 60 s. Ventana local cinco minutos, tres intentos como máximo solo ante 429/503 con espera mínima de un minuto. 404/410 retiran la instalación. Fallo ambiguo o caída tras reserva deja el trabajo sin repetición automática, con posible pérdida. 2xx significa aceptación del proveedor. El clic abre la bandeja. Solo abrir el detalle autorizado registra primera apertura.

Ejecutor explícito fuera de HTTP desde la raíz de la release, con entorno privado y destino verificado. Usar `node dist/server/notification-dispatch.js MODO HOST PUERTO ESQUEMA UUID_SERVIDOR`. Confirmar Node, variables, acceso a la release activa, UUID y puerto reales, salida HTTPS y cron efectivo en SG-2027 antes de activar. Programar dispatch cada minuto y purge cada hora con supervisión de salidas y retrasos. Probar primero purge con destino y autorización acreditados. Si falta alguna garantía, mantener Push apagado. El temporizador de purga del servidor no garantiza continuidad. No depender de un proceso residente.

Antes de restaurar, apagar ejecutores y escritores y retirar configuración de envío. Una copia restaurada con los mismos secretos no se distingue automáticamente. Con autorización, en aislamiento, NOTIFICATION_PILOT=purge-only y NOTIFICATION_PUSH vacío, ejecutar recover. Elimina todos los mensajes, trabajos y consentimientos del piloto, rota el secreto de confirmación y conserva auditoría según retención. Verificar vaciado, revocar sesiones e intentos, usar UUID de piloto y generación nuevos y revalidar permisos. Ante dudas mantener bloqueado. Nunca reprocesar históricos.

La entrada participante recibe un manifest específico con id, inicio y alcance /app/participantes. Conserva el worker de /app/ y su caché exclusiva de iconos. El alcance está anidado. Usar perfiles o espacios distintos del facilitador para evitar conflictos de instalación y permisos compartidos por origen. No se garantiza coexistencia dentro de un mismo perfil.

QG-036 define el portal común en `/app/`. El [contrato de PWA-6](iterations/2026-12-pwa-6-facilitators.md) define las capacidades por actividad y el control delegado. La [preparación técnica de PWA-6A](iterations/2026-12-pwa-6-facilitators.md#preparación-técnica-de-pwa-6a) describe la convivencia con sesiones CRM y el piloto sellado, y propone el modelo de autorización y auditoría. 6A está integrada. [6B.1](iterations/2026-12-pwa-6b1-portal-infrastructure.md) separa los registros de instalación sobre el mismo origen. Express decide la entrada y conserva las autorizaciones de cada operación. Los workers operan en línea y el documento coordina la recarga con Web Locks. El contraste PWA-3A.4 es histórico. [PWA-6B.2](iterations/2026-12-pwa-6b2-facilitator-ux.md) añade la proyección de agenda por perfil efectivo y una credencial de reanudación personal rotativa, ligada al contexto anterior y con vencimiento absoluto.

## PWA-3B.3 — ubicación administrativa actual (25/11/2026)

La sección principal «Accesos PWA» usa `/accesos-pwa` y el menú compartido de
`client/App.tsx` resuelve sus cabeceras desktop/mobile. La antigua
`/configuracion/accesos-digitales` solo redirige; Configuración ya no contiene
el módulo. Se reutilizan los componentes y la API educativa con las mismas
guardas administrativas. Esto resuelve la brecha de ubicación del corte 3A.4
inferior, sin implementar las pantallas docentes/participantes ni cambiar datos.

## PWA-3A.5 — arquitectura recreativa acordada (24/11/2026)

El [Multiple Choice recreativo](RECREATIONAL_QUIZ.md) se especifica con banco
Markdown transformado y validado en build, carga estática diferida y selección,
mezcla/corrección en navegador. Respuestas técnicamente inspeccionables aceptadas
expresamente; sin MySQL por respuesta ni persistencia individual de resultados.
Esta decisión acota las brechas de cuestionarios del corte 3A.4 para el juego
recreativo, sin exigir tablas ni endpoints de evaluación para él. Mantiene
autenticación, autorización por actividad y separación de recursos privados.
Arquitectura aprobada, no implementada; [decisión y límites](DECISIONS.md).

## PWA-3A.4 — contraste estructural del MVP educativo (24/11/2026)

Auditoría de solo lectura del candidato `746f1ce`; [estado y prioridades](PROJECT_STATE.md) ·
[decisiones abiertas](DECISIONS.md#pwa-3a4--prioridad-educativa-y-decisiones-abiertas-24112026).
La aplicación productiva de `023.sql` está informada en el [cierre 3A.3](iterations/2026-11-pwa-3a-integration-readiness.md#pwa-3a3--cierre-productivo-informado-de-023-24112026),
pero este código candidato todavía no está integrado ni desplegado. La auditoría
no define DDL definitivo ni reserva un número de migración.

| Capa | Contrato existente en la rama candidata | Brecha para el MVP |
| --- | --- | --- |
| Datos | `023.sql` crea `education_state`, `education_person_links`, `education_presential`, `education_digital_rights` y `education_operations`; no altera períodos. | Entidades de clase ordenada por `activity_id`, recurso y material del encuentro, cuestionario Multiple Choice, opciones y reglas de corrección/publicación. Las `learning_*` de PWA-2A.1 son propuestas, no tablas existentes. |
| Servicios y API | `education-access.ts` valida vínculo 1:1 y fuente presencial O digital vigente por actividad; `educationalEntitlement` es función interna, no guard de sesión. `education-admin.ts` expone bajo `/api/education-access` búsqueda, identidad, detalle, historial, recibo, preview y operaciones de vínculo/presencial/digital/revocación, con sesión Google CRM individual de admin. `shared/education.ts` tipa esos datos administrativos. | Endpoints y contratos de autoría, orden, recursos, cuestionarios, publicación y lectura participante; guard que derive la identidad de una sesión educativa y compruebe autorización en cada solicitud protegida. Definir la entrega segura de referencias Drive, cuyas URL externas conocidas no se revocan desde PRISMA. |
| Permisos | Administradores institucionales gestionan accesos; el candidato no habilita credenciales docentes ni sesión participante. | Asignación educativa explícita de facilitador a actividad, edición/publicación supervisada y bloqueo institucional; autenticación docente individual, activación/autenticación participante, recuperación y separación del piloto sellado. No derivar permisos de `schedule_instructors` ni de `activities.instructor_id`. |
| Pantallas | `client/App.tsx` registra `/configuracion/accesos-digitales`; `Configuration.tsx` enlaza «Accesos digitales» y los componentes `EducationAccess`, `EducationPresential` y `EducationConfirmation` sirven la administración. | Editor de clases, materiales y Multiple Choice para docentes; catálogo/curso, clase, recurso, cuestionario y devolución para participantes autenticados. Falta la sección principal «Accesos PWA» acordada: la navegación principal solo contiene «Configuración» y el acceso educativo está dentro de ella. Resolver su ubicación en la entrega de interfaz, sin modificarla en 3A.4. |

Las rutas administrativas actuales son `GET /api/education-access/people`,
`/identities`, `/people/:id`, `/people/:id/history`, `/operations/:id` y
`POST /api/education-access/preview`, `/operations`. No son API de clases ni
admiten un principal participante. La autorización de lectura de contenido debe
comprobarse por actividad en cada ruta protegida, sin tomar `userId` de la petición.

La prioridad aprobada conserva PWA-010–019: clases globales por actividad,
Drive externo, publicación docente, fuente presencial habilitada O derecho
digital vigente e independencia de meses y otros cursos. No se presupone
almacenamiento binario privado, upload al servidor, código arbitrario ni un
modelo de clases por facilitador. Persistir respuestas, intentos o calificaciones
requiere decisión posterior; [alternativa recomendada](DECISIONS.md#pwa-3a4--prioridad-educativa-y-decisiones-abiertas-24112026).

## PWA-2B.3 — asociación administrativa y fuente presencial (22/11/2026)

El vínculo 1:1 reutiliza 023, con selección de participante existente y sin prueba
de titularidad ni sesión nueva. Habilitar fuente presencial exige inscripción/slot
reales de la persona/actividad; education_presential conserva continuidad explícita
como única habilitación educativa CRM. Cancelación mensual no equivale a retiro.
Consultas y comandos comparten locks/autorización/auditoría 2B.1/2B.2.
[Contrato, UI y límites](iterations/2026-11-pwa-2b3.md). Implementación local; sin despliegue.

## PWA-2B.2 — consumidor administrativo local (22/11/2026)

Router `/api/education-access` después del guard CRM, con revalidación individual
institucional bajo los locks educativos de 2B.1. Lecturas sanitizadas, preview sin
escrituras y comandos digitales/revocación idempotentes; UI en Configuración.
Contrato temporal y esquema 023 conservados; recibos nuevos amplían su resultado
sin cambiar los anteriores. [Diseño y límites](iterations/2026-11-pwa-2b2.md).
Sin integración ni despliegue; los cortes siguientes son antecedentes.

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

## Diseño vigente PWA-2A.1 (22/11/2026)

PWA-010–019 son requisitos funcionales aprobados, todavía no implementados.
[Matriz, modelo, seguridad y bloques propuestos](iterations/2026-11-pwa-2a.md#pwa-2a1--reconciliación-vigente-22112026)
sustituyen el diseño educativo inicial de PWA-2A.

- Contenido persistente: `activities → learning_lessons → learning_lesson_resources
→ learning_resources`. Clases independientes de ofertas mensuales, turnos y alumnos;
  las tablas learning son propuestas. Se reutiliza el catálogo de actividades.
- CRM mantiene personas e inscripciones mensuales. Según la resolución posterior
  de PWA-2B.3, la fuente `education_presential` conserva continuidad explícita:
  alta desde inscripción/slot reales y retiro separado, sin renovación mensual
  obligatoria ni baja automática por mes, deuda o cancelación de matrícula;
  coexiste con derechos digitales comprados/habilitados, de tres meses y fechas
  propias. Autorizar por al menos una fuente vigente, sin duplicar inscripciones.
  La baja/vencimiento de una fuente no afecta otra ni elimina identidad.
- HOME comercial muestra todas las disciplinas disponibles, con bienvenida e
  institucional animadas omitibles. Sin permiso: presentación y muestras explícitas;
  con permiso: todas las clases publicadas. Catálogo público y datos protegidos
  tienen proyecciones distintas; published no significa muestra pública.
- Compra digital sin cupo/asistencia ni matrícula mensual ficticia. Proponer orden,
  confirmación de pago y derecho temporal separados: pago no habilita por sí solo.
  El guard verifica fechas en backend sin depender de cron. No hay renovación
  automática ni acceso indefinido. [Complemento PWA-018/019](iterations/2026-11-pwa-2a.md#complemento-final-pwa-018019--home-y-fuentes-de-autorización).
- Facilitadores: asignación educativa explícita a actividades y permisos propios,
  sin privilegios CRM ni derivación desde `schedule_instructors` o el campo legado.
  Pueden publicar; administración puede bloquear sin que el facilitador lo revierta.
- Credenciales separadas por propósito: Google administrativo existente;
  contraseña individual para facilitadores operativos; passkeys para participantes.
  Reutilizar identidades, diseñar sesiones educativas diferenciadas. El guard
  actual Google/instructor no admite estas autenticaciones ni terceros.
- Preservar `identity_instructor_links` y 021: exactamente dos cupos sellados.
  Nueva política educativa inicialmente apagada y extensiones aditivas futuras;
  nunca abrir `admissions_open` ni agregar terceros al piloto.
- Binarios educativos en Drive de facilitadores; PRISMA almacena URL/metadatos.
  La revocación retira acceso desde PRISMA, no invalida URLs externas conocidas.
  Juegos del propietario: recomendar módulos revisados en este repositorio,
  sin ejecutar código cargado por facilitadores ni aprobar un repositorio nuevo.

Los cierres de períodos siguen bloqueando escrituras de datos mensuales. Las
clases globales no pertenecen a un período; su edición no reescribe inscripciones
ni datos históricos mensuales. No reutilizar reglas de período como bloqueo educativo.
La propuesta necesita implementación y pruebas autorizadas; no cambia contratos vigentes.

## Antecedente de vigencia PWA-2A (21/11/2026)

PWA-1C y corrección 022 integradas/desplegadas; sellado real completado según el
propietario, con portal apagado y admisiones cerradas. Los estados locales y
pendientes de publicación de los cortes inferiores son históricos.
[Estado productivo acreditado](PROJECT_STATE.md).

La [arquitectura educativa inicial, ahora superada](iterations/2026-11-pwa-2a.md#c--arquitectura-propuesta-del-mvp-educativo)
no modifica todavía el modelo vigente. El guard actual exige un vínculo de
instructor del piloto; el rol `participant` por sí solo no habilita acceso ni
vincula una identidad a `people`. No extender los dos cupos ni abrir admisiones
como atajo. PWA-009 y sus rutas requieren aprobación antes de implementar.

## PWA-1C — estado técnico local y límites de publicación (20/11/2026)

Bloques 1–2 y corrección CSRF implementados y validados localmente; PWA-1C sin
commits, integración ni despliegue. La operación existente H2 conserva `admin`,
agrega `facilitator` y audita/revoca sesiones. En el entorno descartable se sellaron
exactamente A→1/B→2; mantenimiento ejecutado y portal local habilitado en revisión 2,
con admisiones cerradas. Login Google PWA de A, asociación al facilitador 1 y
logout persistente comprobados. No se modifican los contratos de ocho horas
absolutas ni de independencia de sesiones CRM/portal.

El backend de ensayo ya fue actualizado; el contexto CSRF firmado y su recuperación
explícita están probados. La causa exacta del 403 histórico no quedó demostrada.
PWA-1B.2 permanece desplegada en producción, con portal apagado e identidades
reales sin cambios de PWA-1C. La operación local no habilita producción.
Pendientes: login PWA de B, determinados conflictos/cancelaciones, ocho horas
efectivas y CI del futuro SHA. [Evidencia y límites](iterations/2026-11-pwa-1c.md#cierre-técnico-local-y-preparación-de-integración-20112026).
Los apartados siguientes conservan los cortes arquitectónicos anteriores.

## PWA-1C — interfaz de acceso local, Bloque 2 (19/11/2026)

Entrada React/Vite independiente `portal.html` para `/app/`, servida en producción
solo tras disponibilidad persistente. Sin configuración/política, `/app/` conserva
503; assets públicos no autorizan acceso. Cliente portal separado de AuthGate/CRM,
CSRF y cookies same-origin, estado solo en memoria y vencimiento absoluto.
La respuesta session proyecta únicamente nombre institucional, contexto facilitator
y vencimiento, después del authenticate existente; no roles CRM ni IDs internos.
El retorno técnico existente es el único consumidor finish, con navegación fija;
`/app/auth/recovery` permite logout persistente aunque OAuth/portal no estén disponibles.
Preview de componentes sintéticos en `tests/browser/portal.html`, solo Vite DEV,
fuera del build y con rechazo explícito de rutas alternativas en Express.
Sin cambios transaccionales, DB, activación ni publicación. [Contratos y evidencia](iterations/2026-11-pwa-1c.md#entrega-local-del-bloque-2--19112026).

## PWA-1B.2 — infraestructura desplegada, portal desactivado (19/11/2026)

Estado productivo: infraestructura de autenticación integrada/desplegada en `dfebe3df`,
CI #85 y comprobaciones productivas acreditadas por el propietario. No hay nuevas
migraciones sobre 021. La composición HTTP existe; configuración OAuth y política
persistente siguen siendo necesarias y no activan el portal automáticamente.
`/app/` continúa cerrado; solo existe el retorno técnico `/app/auth/return`, sin
página inicial de uso ni funciones de negocio PWA. [Cierre](iterations/2026-11-pwa-1b2.md).
Los apartados por bloques siguientes son antecedentes de construcción, no pendientes
actuales de integración. [PWA-1C](iterations/2026-11-pwa-1c.md) prepara operación,
acceso mínimo y activación supervisada; no cambia estos contratos aprobados.

### Recuperación y operación pendiente

`PortalRecoveryOptions` separa origen confiable/clave CSRF/revocador de la configuración
Google. `portalRecoveryEnvironment` puede construir recovery con APP_URL y clave
CSRF aunque OAuth falte/falle; no modifica ni elude política para autenticación.
Sin material seguro de recuperación continúa cerrado. El corte PWA-1B.2 entregó
mantenimiento interno y H2 sintético. PWA-1C agrega el wrapper supervisado y el
runner de mantenimiento, probados localmente; no están publicados ni programados
productivamente. Concesiones y operación sobre identidades reales siguen pendientes.
[Condiciones operativas y runbooks](iterations/2026-11-pwa-1b2.md).

## PWA-1B.2 — ciclo de vida local, Bloque 5 (19/11/2026)

`portal-sessions.logout` cancela intento y revoca únicamente las credenciales
portal presentadas/asociadas, con auditoría y rollback únicos; omite guard de
disponibilidad/elegibilidad y conserva CRM. Serialización institucional/política
común permite current read del intento antes de bloquear hasta dos sesiones,
sin inversiones concurrentes con guard/finish. `maintain(limit)` separa lotes
de invalidación y purga elegible, preserva asociaciones vivas y auditoría y evita
starvation por terminales retenidos. Invocación interna explícita, sin cron nuevo.
Retención conservadora de 24h y contratos en el [informe](iterations/2026-11-pwa-1b2.md).

## PWA-1B.2 — sesiones y OAuth HTTP local, Bloque 4 (19/11/2026)

`portal-sessions.ts` usa `withPortalDatabase` para política/recursos actuales,
sesión de ocho horas absolutas y consumo/asociación/auditoría en una transacción.
Guard exige asociación consumida y revalida elegibilidad y barreras; CRM resuelto
por credencial individual actual, con conflictos explícitos. `contextForCallback`
recupera contexto pendiente/verificado mediante correlación, sin confiar en cookies
CRM Strict en navegación externa. Adaptador HTTP y retorno técnico separados del
CRM, configuración optativa y política persistente obligatoria. Logout pendiente
del Bloque 5. Implementación local, sin activación ni integración InnoDB acreditada.
[Contratos y limitaciones](iterations/2026-11-pwa-1b2.md).

## PWA-1B.2 — hooks locales, Bloque 3 (19/11/2026)

`portal-hooks.ts` coordina snapshots internos de elegibilidad antes/después en la
misma conexión de `identityMutation` y `instructorSave`. Orden: personas si aplica,
institución, política, vínculos/identidades/roles/Google ordenados, instructores,
sesiones/auditoría. Cambios efectivos avanzan barreras individuales y revocan solo
portal; suspensión/rehabilitación nunca recupera contextos previos. Sin 021 omite
tablas portal; con 021 inconsistente aborta. No afecta hooks existentes H1/global
ni agrega HTTP funcional. Integración InnoDB pendiente.
[Matriz, semántica de reintentos y contrato para finish](iterations/2026-11-pwa-1b2.md).

## PWA-1B.2 — núcleo OIDC local, Bloque 2 (18/11/2026)

`google-oidc.ts` comparte un motor privado entre factories fijas CRM/portal;
callback, contexto y huella incluyen la aplicación correspondiente. Store CRM
sin cambios de comportamiento; `portal-oidc-store.ts` persiste exclusivamente 021
y captura barreras exactas bajo locks institución/política. Claim confirma antes
de Google; verify no consume ni emite sesiones. Cancelación conserva asociaciones
consumidas; evidencia para finish exige transacción del llamador y no autoriza.
`portal-oidc-contracts.ts` define contexto esperado CRM y cookie de correlación
sin emitirla. Configuración explícita, sin instancia ni consumidor HTTP operativo.
Hooks y finish siguen pendientes; esquema físico/InnoDB nuevo sin validar aquí.
[Contratos, dependencias y pruebas](iterations/2026-11-pwa-1b2.md).

## PWA-1B.2 — límite HTTP local, Bloque 1 (18/11/2026)

`portal-http.ts` define los cinco contratos HTTP y un router terminal independiente
en `/api/portal`, montado antes de parsing/CORS/auth administrativos. Responde JSON
503 en operaciones pendientes, 405 con Allow en otros métodos y 404 en rutas
desconocidas; errores internos tienen respuesta local 500 sin detalles. No procesa
cuerpos, accede a DB, configura OAuth ni emite cookies. `/app` y descendientes están
reservados con 503 antes del fallback administrativo. Sin flag que habilite acceso.
No introduce dependencia operativa de 021 en el CRM. POST funcionales, CSRF propio,
política dinámica, sesiones, logout y hooks quedan pendientes. Solo implementación
local; [contratos y evidencia](iterations/2026-11-pwa-1b2.md).

## PWA-1B.1 — modelo y políticas internas locales (17/11/2026)

021 agrega `identity_instructor_links`, `portal_access_state` e
`identity_portal_oidc_attempts`, y `details_json`/`operation_id` en auditoría
existente. Piloto inicialmente sin sellar, portal apagado y admisiones siempre
cerradas. Dos cupos únicos persistentes (1/2) limitan la capacidad incluso con un
miembro deshabilitado. Las FK restrictivas conservan referencias; el servicio no
elimina ni reasigna miembros sellados.

`portal-access.ts` es un factory interno sin instancia predeterminada. Prepara
planes HMAC ligados a actor/sesión/pares explícitos/revisión y cinco minutos;
confirma bajo bloqueo y revalida elegibilidad. `portal-policy.ts` implementa la
unidad transaccional MySQL optativa. No es importada por el servidor operativo:
CRM funciona sin instalar 021. Preparación y mutaciones exigen sesión individual
CRM vigente, admin Google habilitado e integrante institucional; legacy no sirve.

Locks: institución → política → grupo de recursos → sesiones/recibos/intentos.
Dentro del grupo: vínculos por UUID, usuarios y roles/bindings por UUID,
instructores por ID numérico; se bloquean previamente actor, miembros propuestos
y miembros persistentes. No se adquiere el lock de personas: estas operaciones
no lo necesitan. Un futuro consumidor que ya lo requiera debe tomarlo primero.
Cada unidad usa una conexión; `portalTransaction` permite futura composición en
una transacción ya coordinada, nunca una transacción anidada. No hay reintentos
automáticos de deadlocks/timeouts: rollback y reintento explícito con igual UUID.

`security_seq` ordena; cada mutación individual efectiva actualiza únicamente su
`min_login_seq` y revoca sesiones `portal` del usuario. El cierre global efectivo
incrementa `emergency_epoch` y revoca todas las sesiones portal. Reabrir no restaura
sesiones ni intentos antiguos. Validación de contexto exige secuencia inicial no
anterior a la barrera, no futura y misma generación de emergencia; no compara
contra igualdad de la secuencia global. BIGINT viaja como texto decimal exacto.

Contrato H1, opción B aprobada: `revokePortalSessions` conserva el estado del
vínculo, revoca sus sesiones portal e invalida intentos anteriores mediante la
barrera individual. Si sigue habilitado y elegible, permite un inicio nuevo.
Su evento es `portal.sessions.revoked`. Retirar acceso requiere
`setLinkEnabled(false)`: nuevos intentos también se deniegan hasta rehabilitar.
Rehabilitar avanza otra vez la barrera y no restaura sesiones o intentos anteriores.

El esquema OIDC está aislado de 019–020. CHECK exige retirar nonce/PKCE al salir
de pending, retirar subject/tiempos al consumir o invalidar y asociar cada consumo
a una sesión única. La FK conserva asociación; no prueba aplicación/propietario:
eso corresponde al consumidor futuro dentro de la transacción de emisión.
No se implementan store OIDC operativo, canje, limpieza programada ni emisión en
este hito. El futuro mantenimiento deberá conservar asociaciones mientras puedan
necesitarse para revocar sesiones y no presentar expiración como borrado físico.

`details_json` JSON nullable almacena recibos versionados con actor, huella de
sesión, parámetros normalizados, revisión esperada, instantáneas anterior/posterior
y resultado; límite DDL de 16 KiB y límite previo del servicio de 12 KiB. UUID
ASCII binario nullable/único identifica reintentos sin afectar eventos anteriores.
No requiere índice JSON: la consulta es por UUID único o usuario/id existente.
Auditoría, barreras y revocaciones confirman o revierten juntas. Sin tokens, claves,
subject, nombres o contactos en estos recibos. No es un registro inalterable frente
al administrador de DB. [Estado y límites](iterations/2026-11-pwa-1b1.md).

## Vinculación supervisada — 12.2.B2 local

Router terminal B2 y página HTML independiente, sin login Google administrativo. Evidencia OIDC se consume en la misma PoolConnection que candidatura/auditoría; autoridad inicial y reemplazos por CLI TTY con confirmación de destino y huella revalidada bajo bloqueo. Bootstrap de dos UUID atómico y cierre persistente. Configuración opcional fail-closed sin afectar auth heredada. Mantenimiento temporal sin eliminar operaciones institucionales ni auditoría. 017–019 intactas; sin migración nueva. Pruebas sintéticas y QA visual locales; Google real y viabilidad operativa SiteGround pendientes. [Contratos y procedimiento](iterations/2026-11-supervised-google-binding.md).

## Núcleo Google OIDC — 12.2.B1 local

Factory explícito sin rutas ni consumidor operativo. openid-client 6.8.9 con firma RS256/PKCE/state/nonce; AES-GCM para PKCE. 019 agrega intentos/evidencias con vigencia máxima inicial de cinco minutos, reclamación confirmada antes de red y consumo transaccional en conexión del futuro llamador. Sin usuarios/privilegios/sesiones nuevas, sin Google Login funcional; autenticación heredada intacta. [Contratos, pruebas y límites](iterations/2026-11-google-oidc-core.md).

## Operaciones internas de identidad — 12.2.A local

Factory de vinculación sin adaptadores productivos ni rutas. 018 agrega singleton institucional y operaciones de vinculación con candidatura/expiración/consumo; aprobación, reemplazo, revocación y auditoría transaccionales. Bloqueo institucional compartido con mutaciones 12.1 protege el último admin habilitado y vinculado tras bootstrap. Login compartido y MCP intactos. [Contrato y límites](iterations/2026-11-identity-binding-operations.md).

## Fundamentos de identidad locales — 08/11/2026

Módulo interno `server/identity.ts`, sin consumidores HTTP, con usuario UUID, identidad externa, roles múltiples y sesiones opacas revocables por aplicación. Migración 017: cinco tablas aditivas, aplicada solo en prisma_test. Mutaciones/auditoría transaccionales y serialización por usuario. No modifica auth heredada ni expone Google/PWA. Validación de proveedor, autorización del actor y protección del último administrador deberán completarse antes de conectar el módulo a accesos reales. [Diseño y límites de Etapa 1](iterations/2026-11-identity-foundations.md).

## Arquitectura vigente — 07/11/2026

CRM React/TypeScript → Node.js/Express → MySQL: monolito modular evolutivo. Know-How real con propuestas separadas del documento vigente y aprobación/rechazo administrativos; Eventos Especiales integrados. ChatGPT → MCP privado versión 6 con cinco herramientas → API empresarial segura: lecturas y propuestas documentales controladas, sin escritura económica autónoma. La quinta herramienta es `consultar_eventos_especiales`; consulta real y límites de producción/recuperación registrados en [PROJECT_STATE](PROJECT_STATE.md).

Estadísticas v2 mensual y anual publicada: `GET /api/statistics/summary?period_id=<id>` y `GET /api/statistics/annual?year=AAAA`, bajo autenticación administrativa. El anual reutiliza el motor mensual Decimal, tres consultas agrupadas en snapshot consistente READ ONLY y agregados de inscripciones regulares sin Eventos. Dinero exacto en contratos; Number exclusivamente para geometría. Cuatro paneles mensuales, Eventos y cuatro gráficos anuales; dona individual de Honorarios conservada. [Contrato y evidencia](iterations/2026-11-statistics-monthly-v2.md).

Google OAuth, multiempresa/SaaS y portales PWA no están implementados. P0 consultivo aceptado no significa rentabilidad certificada ni simulaciones deterministas automáticas. No hay nuevas migraciones ni cambios MCP por Iteración 11. Los apartados fechados de 10.1 y anteriores siguientes son antecedentes; sus versiones MCP, documentos ficticios y pendientes de publicación no describen el estado vigente.

## Circuito vigente de Know-How y propuestas — 02/11/2026

> Antecedente histórico. Sus estados y pendientes quedan subordinados al resumen vigente del 07/11/2026 al comienzo de este documento.

ChatGPT → Site MCP privado versión 5 → API CRM. Cuatro herramientas: consultar_estadisticas_comerciales, consultar_conocimiento_empresarial, enviar_propuesta_conocimiento y consultar_estado_propuesta_conocimiento. Las lecturas documentales solo exponen documentos activos. Proponer guarda contenido separado del vigente; únicamente la administración compartida decide desde el CRM. La aprobación reutiliza el guardado/versionado en transacción; rechazo elimina el texto propuesto conservando recibo técnico. Revisión base y SHA-256 protegen la decisión; request_id asegura idempotencia durable. No hay herramientas MCP para aprobar/rechazar/publicar.

AI_READ_TOKEN/AI_READ_TOKEN_SHA256 y AI_PROPOSAL_TOKEN/AI_PROPOSAL_TOKEN_SHA256 son independientes y están configurados según el propietario. El consentimiento conversacional lo declara el cliente; no es prueba criptográfica independiente. El Site mantiene acceso exclusivo del propietario. Persiste confianza en el proxy administrado y no se afirma auditoría exhaustiva. [Contrato y cierre](iterations/2026-11-knowledge-proposals.md). Los estados locales o de publicación pendiente de los apartados históricos quedan superados para esta entrega; el asistente comercial completo continúa pendiente.

## Extensión local de conocimiento empresarial — 30/10/2026

> Antecedente histórico. Sus estados y pendientes quedan subordinados al resumen vigente del 07/11/2026 al comienzo de este documento.

MySQL → `/api/integrations/ai/knowledge` → Worker MCP privado → ChatGPT. Listado de metadatos paginado y lectura individual del Markdown vigente, exclusivamente activo/no eliminado. Reutiliza seguridad del router empresarial, sin cambios al contrato estadístico 2.0 ni a D020–D024. [Contrato 1.0, límites y validación](iterations/2026-10-knowledge-mcp.md). Implementación local pendiente de publicación; los apartados anteriores de diseño conservados debajo son antecedentes.

## Know-How IA — implementación local, entrega 1

> Antecedente histórico. Sus estados y pendientes quedan subordinados al resumen vigente del 07/11/2026 al comienzo de este documento.

`/know-how` y router administrativo `/api/knowledge`, bajo sesión existente. Markdown privado en MySQL mediante `knowledge_categories`, `knowledge_documents`, `knowledge_document_versions` y `knowledge_library_state`. Migración aditiva 012 validada solo en prisma_test, sin activación en desarrollo/producción. Biblioteca global por instalación, sin períodos ni multitenancy. Inicialización explícita/idempotente de cinco documentos pilares inactivos y genéricos, sin categorías obligatorias.

Transacciones y bloqueo exclusivo del singleton documental; revisión esperada para conflictos. `revision` incluye activación, mientras `content_version` conserva únicamente cambios de contenido/título/categoría. No se depuran versiones. Vista previa restringida con react-markdown, sin HTML/imágenes; importación UTF-8 hasta 512 KiB, sin archivos persistentes en el servidor. Campos futuros de papelera/protección/retención sin comportamiento implementado. No hay conexión documental MCP, borrado, restauración ni respaldos integrales. [Detalle y límites](iterations/2026-10-knowledge-library.md). Los apartados conceptuales siguientes conservan el antecedente anterior a esta implementación local.

## Integración de lectura para asistente — desplegada y conectada

> Antecedente histórico. Sus estados y pendientes quedan subordinados al resumen vigente del 07/11/2026 al comienzo de este documento.

Topología funcional al 27/10/2026, con consulta real de octubre confirmada por el propietario desde Work y ChatGPT normal:

1. **Backend del sistema en SiteGround:** [hernan-go/prisma-crm](https://github.com/hernan-go/prisma-crm), `main` publicado en `448554fb38e65ac753161c83616594ccec832eac`. `GET /api/integrations/ai/monthly-context?period=AAAA-MM` tiene router terminal propio antes de la autenticación administrativa, Bearer independiente verificado por SHA-256, HTTPS explícito y límites. Solo SELECT en transacción consistente READ ONLY; reutiliza `readSummaryInput` y `calculateSummary`.
2. **Worker del Site privado en Sites/Cloudflare Workers:** [PRISMA — Prueba de Conexión](https://prisma-prueba-conexion-ficticia.astutewave257.chatgpt.site/), con fuentes respaldadas en el repositorio privado [hernan-go/prisma-mcp](https://github.com/hernan-go/prisma-mcp), commit `25487c43778370fce101e24f697b011ff7201219`, tag `v1.0.0`. `consultar_estadisticas_comerciales` consulta por HTTPS la URL fija del backend y valida contrato y período; no usa datos ficticios como fallback. `consultar_conocimiento_empresarial` conserva cinco documentos ficticios, sin Centro de Conocimiento real.
3. **ChatGPT/Work:** consume las herramientas MCP privadas y presenta información para análisis; no accede directamente a MySQL ni ejecuta escrituras operativas. No se utiliza una API paga de modelos.

Contrato JSON 2.0 en `shared/ai-context.ts`: acceso empresarial completo conforme a D024, sin IDs/identidades de participantes ni escrituras; incluye identificación operativa de profesionales y denominaciones empresariales. Sin supresión de grupos pequeños y con protección personal obligatoria. La conexión está completada; el asistente comercial completo y sus simulaciones siguen pendientes. PRISMA es el emprendimiento usuario del sistema, no el nombre comercial genérico del software.

Seguridad desplegada: modo explícito `siteground_managed` para producción, origen público HTTPS válido, Host exacto y X-Forwarded-Proto exactamente https; admite peer realmente ausente o IP expresamente autorizada, rechazando IP visible no confiable. Se conserva el modo predeterminado `verified_peer` para TLS real o proxy con IP verificable. No se usa req.secure ni un identificador Passenger como prueba independiente. HOST=127.0.0.1, HTTPS forzado y sobrescritura del protocolo forman parte de la evidencia aportada por el propietario; la ausencia de peer no demuestra aislamiento criptográfico. Sigue existiendo confianza residual en el proxy administrado del hosting. Bearer inválido, solicitudes con marcadores de navegador y métodos no permitidos se rechazan. Límites por proceso: 120 solicitudes/minuto de ingreso, 30 consultas autorizadas/minuto, dos lecturas simultáneas y respuesta de hasta 512 KiB; no-store y errores sin detalles internos.

El secreto saliente reside solo en runtime del Worker y su verificador en runtime del backend; no en navegador, código ni resultados MCP. El transporte del Worker usa redirect manual con rechazo explícito de redirecciones, timeout y validación de respuesta. Las 23 pruebas sintéticas del respaldo no equivalen a la consulta productiva confirmada ni a un cotejo contable con Dashboard. El respaldo GitHub preserva fuentes; no existe todavía un procedimiento independiente comprobado para redesplegar el mismo Site desde Codex. Publicar el backend en GitHub main puede activar SiteGround; publicar el Worker en Sites es una operación separada. Los [documentos de implementación](iterations/2026-10-ai-read-context.md) y [publicación controlada](iterations/2026-10-ai-controlled-deployment.md) se conservan como antecedentes; sus pendientes históricos de conexión quedan superados por este estado.

## Stack

### Frontend

- React
- TypeScript
- Vite
- React Router
- TanStack Query
- React Hook Form
- Zod
- Lucide React

### Backend

- Express 5
- MySQL 8.4
- `mysql2`
- Decimal.js

## Estructura de dominio

### Actividades y períodos

Fuente de verdad operativa:

```text
activities
  ↓
period_activities
  ↓
activity_schedules
  ↓
schedule_instructors
  ↓
enrollments / enrollment_slots
```

Semántica:

- `activities`: catálogo global.
- `period_activities`: oferta concreta del período.
- `activity_schedules`: horarios de esa oferta.
- `schedule_instructors`: 0..N facilitadores por horario.
- `enrollments`: persona/período/actividad.
- `enrollment_slots`: horarios elegidos.

`activities.instructor_id` es legado.

### Personas y pertenencia al período

`people` es el catálogo global. `period_memberships` representa pertenencia explícita, incluso sin actividades:

```text
people + periods → period_memberships
                      ↓
              enrollments / monthly_accounts
                      ↓
              enrollment_slots / payments
```

`enrollments` y `monthly_accounts` referencian directamente el par `(person_id, period_id)` de membresías mediante FK compuestas restrictivas. La membresía tiene PK propia, `UNIQUE(person_id, period_id)`, fecha de incorporación e índice por período. No genera entidades operativas al crearse.

API: `GET/POST /periods/:periodId/memberships`, `DELETE /periods/:periodId/memberships/:id`. GET admite `person_id` y devuelve personas archivadas históricas. POST recibe exclusivamente `person_id`. DELETE valida el ID dentro del período y bloquea ante cualquier inscripción, pago o importe definido (incluido cero). Una cuenta con importe `NULL`, cero pagos y cero inscripciones se elimina antes de la membresía, dentro de la misma transacción; cualquier fallo revierte ambas eliminaciones. Se conservan el bloqueo existente, las FK restrictivas, la persona global y los datos de otros períodos.

Altas/bajas y operaciones financieras usan la transacción/bloqueo existente `peopleTransaction`, el bloqueo de período abierto y comprobación autoritativa de membresía. Cancelar inscripciones no elimina pertenencia. Bajas de inscripciones/pagos requieren `period_id` explícito; ediciones no trasladan operaciones entre personas/períodos.

`008.sql` crea la tabla y hace backfill exclusivamente desde la unión de pares en inscripciones/cuentas antes de agregar FK. Es reintentable mediante `CREATE TABLE IF NOT EXISTS`, inserción de pares ausentes y consulta a `information_schema` antes de cada FK. No se asume rollback de DDL. Aplicar manualmente la migración completa antes de desplegar código que utiliza membresías.

## Períodos

Estados actuales:

- `open`
- `closed`

Un período cerrado:

- sigue siendo consultable;
- bloquea operaciones de escritura;
- puede reabrirse explícitamente para correcciones históricas.

Los períodos son entidades de negocio explícitas. Nunca deben surgir como efecto secundario de una fecha, gasto, importación o migración.

### Eliminación de configuración

`server/configuration-deletion.ts` centraliza las eliminaciones dentro de la transacción/bloqueo existente `peopleTransaction`, con lecturas `FOR UPDATE` y FK activas. API y limpieza QA comparten `deleteCatalogInDB`.

- DELETE de período valida estado abierto, membresías, inscripciones, cuentas/cobros, cuentas/pagos de facilitadores, gastos, respaldo de publicidad del mes y slots sobre sus horarios (incluidos externos/incoherentes). Luego elimina categorías vacías, asignaciones, horarios, días, ofertas y período. Un fallo revierte todo.
- `PUT /api/periods/:id` valida el cuerpo de edición antes de iniciar la transacción. `DELETE /api/periods/:id` invoca la operación de eliminación del período.
- `periodHasConfigurationOrData` se utiliza exclusivamente para editar la fecha: exige ausencia de configuración y datos, además de período abierto. No se reutiliza como criterio de eliminación.
- `DELETE /offerings/:id` y `DELETE /schedules/:id`, bajo `/api`, validan uso histórico y referencias antes de retirar configuración propia. No borran catálogos ni operaciones.
- Los flags de oferta/horario permanecen como memoria de inscripciones para edición/borrado individual. La eliminación completa del período admite esos flags en 1 cuando no quedan datos operativos/financieros ni referencias protegidas. No modifica flags de filas sobrevivientes.
- Actividades globales se eliminan solo sin ofertas/inscripciones, retirando sus días sugeridos. Facilitadores se eliminan solo sin historia, retirando asignaciones preparatorias; cuentas/pagos, horarios usados, slots, referencias legacy o asignaciones en períodos cerrados bloquean.
- Una cuenta de facilitador protege las asignaciones de su par oferta/facilitador al eliminar horarios; se conserva su snapshot `display_name`. La presentación usa el nombre vigente de `instructors` por ID, incluso en períodos cerrados (D009). No se elimina automáticamente ninguna cuenta.

La UI conserva el modal destructivo compartido, con descripciones específicas y errores autoritativos del backend. Los botones globales no dependen de los flags legacy; ofertas/horarios muestran acciones potenciales según sus flags, sin duplicar las comprobaciones financieras en React. Sin cambios de esquema, FK ni migración 010. Ver D015.

## Gastos

Modelo actual:

```text
periods
  ↓
period_expense_categories
  ↓
period_expenses
```

### `period_expense_categories`

- pertenece a un período;
- nombre único dentro del período;
- no existen categorías por defecto;
- puede existir vacía.

### `period_expenses`

- pertenece a una categoría;
- concepto;
- fecha;
- monto `DECIMAL(12,2)`;
- comentario/notas;
- referencia opcional al histórico de publicidad.

Regla temporal general: la fecha pertenece al período seleccionado. D005 permite fechas anteriores para adicionales asociados a Eventos. 015 agrega vínculo opcional y eliminación lógica trazable sin duplicar gastos. La reestructuración definitiva de Iteración 10.2 conserva el período del gasto al reprogramar; al cancelar lo desvincula y reclasifica por fecha real, reutilizando categoría adicional del mismo nombre. Períodos faltantes/categorías incompatibles bloquean íntegramente; D007 permite reapertura temporal exclusivamente autorizada para esta cancelación, bajo bloqueo y transacción con restauración. Carteras separan talleres/eventos y representan cobros comerciales vigentes atribuidos al receptor original, excluyendo bajas/cancelados.

016 agrega `special_events.event_number` (único por período) y `location`; `periods.event_sequence` reserva números incluso tras reprogramación/eliminación, y `event_delete_receipts` conserva recibos de altas/bajas definitivas de eventos vacíos. No agrega tablas. El historial JSON existente guarda cancelación (fecha, motivo opcional, cantidad al cancelar), correcciones y recibos. `peopleTransaction`, bloqueos de filas, revisiones y UUID permanecen. Períodos con numeración histórica no se eliminan ni cambian de fecha. 014–016 inmutables, aplicadas previamente en prisma_test y en el QA aislado autorizado para la corrección del 06/11, sin nuevas escrituras en otras bases. `server/event-schema.ts` centraliza la activación: 013 conserva comportamiento anterior; cualquier conjunto incompleto 014–016 bloquea rutas dependientes con 503; el conjunto completo habilita Eventos. No se consultan columnas 016 anticipadamente ni se ocultan ingresos parciales. El gate consulta registros, no sustituye la verificación DDL del despliegue.

Contrato de Eventos 1.0 (CRM Zod 4 / MCP Zod 3): `collections/refunds` son movimientos vigentes elegibles antes de neteo, con igual semántica en evento e ingreso agregado. `effective_net` los reconcilia y Carteras conserva atribución original. `recorded`, opcional por compatibilidad, distingue importes actuales conservados, anulados y exclusiones administrativas; no reconstruye versiones anteriores ni prueba flujo de caja. Reconciliaciones de filas/ingresos/Carteras fallidas bloquean la respuesta. API empresarial mantiene snapshot de solo lectura sin datos personales ni movimientos individuales. Definiciones, migraciones y límites de pruebas en `iterations/2026-11-special-events-stage-3.md`.

El propietario confirmó el 2026-10-22 que los pagos a facilitadores se registran exclusivamente en su módulo, no en Gastos. Ambos dominios se mantienen diferenciados; no se presume duplicación efectiva de datos. Gastos no dispone de un estado estructurado pagado/pendiente.

La organización recurrentes/adicionales fue implementada mediante 010 e independencia mensual 011, validadas en prisma_test y activadas en prisma_dev. Reutiliza categorías y movimientos y configura conceptos por instalación sin categorías automáticas. Según confirmación del propietario del 23/10/2026, ambas migraciones están aplicadas y registradas en producción y la funcionalidad fue publicada en `51e247e`. Codex no realizó verificación productiva independiente. El catálogo productivo fue configurado y ampliado por UI; no asumir ocho conceptos universales. Ver D018 y el apartado técnico de recurrentes debajo.

## Publicidad histórica

- `advertising_investments` se conserva como respaldo histórico.
- El modelo operativo nuevo es Gastos Período.
- `007.sql` migra históricos solo hacia períodos existentes.
- La migración no crea períodos.

## Pagos de facilitadores

Modelo implementado:

- `facilitator_accounts`
- `facilitator_payments`

Cuenta discriminada por oferta del período + facilitador.

Reglas:

- `A pagar` manual;
- pagos parciales permitidos;
- sin sobrepago;
- sin saldo a favor;
- período cerrado bloquea cambios.

## Cobros de alumnos — receptor y medio

`payments` conserva cuenta, fecha, monto DECIMAL(12,2), medio, notas y timestamps. Agrega `recipient VARCHAR(6) CHARACTER SET ascii COLLATE ascii_bin NOT NULL`, sin default y CHECK limitado a jesica/hernan. Receptor pertenece al movimiento, no a monthly_accounts.

Nuevos cobros exigen receptor y medio independientes. Métodos válidos: cash/transfer. Labels: Jésica/Hernán y Efectivo/Transferencia. El backend valida ambos, conserva membresías y bloqueo de período cerrado.

`009.sql` agrega temporalmente nullable, materializa cash → jesica y transfer → hernan solo en nulos, conserva updated_at mediante autoasignación explícita, verifica datos y termina con CHECK y NOT NULL. Guardas SQL abortan ante estructuras o datos inesperados. Reintentos inspeccionan information_schema y no sobrescriben receptores existentes. DDL no es reversible con ROLLBACK. Pausar escrituras hasta completar migración y desplegar código compatible.

Forms exige receptor nuevo. La compatibilidad pre-009 se limita a reconocer hashes de receipts existentes; nunca autoriza escrituras legacy. Duplicados siguen definidos por persona/período/fecha/monto/medio, sin receptor.

El Dashboard agrega total cobrado y seis valores de carteras en una misma consulta, manteniendo la igualdad entre total cobrado y totales de Jésica/Hernán. No cambia otras métricas ni filtra actividades.

## Modelo financiero único

Cartera Independiente y separación especial de Informática evaluadas y descartadas. No hay clasificación PRISMA/Informática ni cuentas o exclusiones especiales.

## Rutas principales

```text
/                     Dashboard
/personas             BBDD Personas
/gestion              Inscriptos Período
/agenda               Agenda Período
/pagos                Cobros Período
/pago-facilitadores   Pago Facilitadores
/publicidad            Gastos Período
/estadisticas          Estadísticas
/configuracion         Configuración
```

La URL `/publicidad` se mantiene por ahora aunque la funcionalidad visible sea `Gastos Período`.

## Dashboard

`client/Dashboard.tsx` consume la selección global que permanece en App. `/api/dashboard` y `/api/agenda` se consultan de forma independiente con claves por período, sin datos anteriores como placeholder. `client/dashboard-model.ts` transforma horarios y calcula fecha/día/hora con Intl y zona argentina explícita; `client/dashboard.css` limita los cambios visuales al Dashboard. El reloj no dispara consultas por minuto. No cambian endpoints, contratos ni cálculos financieros. La integración final agrega `server/weather.ts` y GET /api/weather detrás de la autenticación existente: fetch nativo a MET Norway, caché/revalidación en memoria y selección temporal por solicitud; `client/Weather.tsx` consume una query independiente del período, sin DB ni paquetes nuevos; ver D016 y `iterations/2026-10-dashboard-redesign.md`.

## Estadísticas — v1 publicada y capa analítica compartida

> Antecedente histórico. Sus estados y pendientes quedan subordinados al resumen vigente del 07/11/2026 al comienzo de este documento.

La ruta `/estadisticas` presenta seis tarjetas con cobertura e IPC oficial con fallback explícito. `GET /api/statistics/summary?period_id=<id>` usa autenticación existente y devuelve agregados. Contratos Zod en `shared/statistics.ts`, motor Decimal en `server/statistics/engine.ts` y consultas en `server/statistics/index.ts`. La lectura usa REPEATABLE READ, WITH CONSISTENT SNAPSHOT, READ ONLY, sin bloqueo de personas ni escrituras. Período inexistente: 404; error de consulta: error HTTP, nunca cero. Publicación en `51e247e` y validación productiva confirmadas por el propietario el 23/10/2026; Codex verificó código local, sin nueva comprobación productiva.

La Etapa 1 separa consultas/agregaciones, cálculos puros con Decimal.js (precisión local 40), contratos tipados con eje temporal/cobertura/fuente y presentación. Evitar sumas multiplicadas por joins y consultas que transporten fichas personales completas innecesariamente. El contrato debe distinguir cero, indefinido, ausencia de registros y error; las comparaciones no crean períodos. Las entregas gráficas de Iteración 9 publicaron Recharts 3.10.1 y react-is 19.3.0, compatibles con React instalado. `client/StatisticsExpenseChart.tsx` se carga al abrir el acordeón de Gastos; `client/statistics-expenses.ts` comparte consulta validada y caché por período con el modal existente. No modifica contratos, endpoints ni cálculos del backend. La conversión Number es exclusivamente geométrica; orden exacto por centavos enteros y valores string en tabla/tooltips. Reajuste posterior publicado: dos tiles iguales, barras y anillo de honorarios; este último consume fees_committed/fees_paid/fees_pending y fees_overpaid del resumen existente, sin nuevas consultas ni cálculos de saldos. Tres tramos normalizados contra el mismo comprometido conocido, no una suma de tres magnitudes. Solo representa proporciones con cobertura completa, base positiva y conciliación exacta; ante indefinidos, base cero o sobrepagos muestra contornos y valores exactos. Pagado vacío con cero movimientos se trata como cero registrado. Sin control Ver tabla: alternativa exclusiva para lectores de pantalla y navegación del gráfico. Gastos y Honorarios se publicaron en `ab7e321`; Cobranzas en `b4b8408`, con validación productiva del propietario. Estado al 27/10: 3 de 6 gráficos principales publicados y dos acordeones independientes, «Ingresos y cobranzas» y «Gastos operativos y honorarios», que conservan apertura al cambiar de mes. Skeleton Loaders publicados exclusivamente en Estadísticas en `0568623`; extensión a otros módulos pendiente.

D020 establece la doble finalidad: gestión visual e infraestructura analítica para futuras consultas autorizadas con IA, sin reconstruir reglas ni depender de capturas. El backend conserva la responsabilidad económica; React y Recharts presentan sus resultados. Gráficos, informes y futuros adaptadores deben reutilizar la misma capa. Cada métrica debe disponer de significado, fórmula, fuente, período, criterio temporal, unidad, cobertura y limitaciones; este es un criterio de evolución, no la afirmación de que todos los contratos actuales ya contienen cada campo. Mantener DECIMAL/Decimal y dinero exacto como strings; cualquier conversión numérica para geometría gráfica no redefine importes ni cálculos económicos.

Separar período económico, fecha efectiva de movimiento y fecha de registro. Inscripciones no prueban asistencia ni ausencia de reinscripción una baja confirmada. Gastos registrados, honorarios comprometidos y pagos son magnitudes distintas; D021 precisa acuerdos mayoritariamente fijos respecto de participantes pero variables por profesional, prestación y período. No calcular ganancia neta o rentabilidad por actividad sin modelos aprobados de ingresos atribuibles y costos.

Estado vigente D024 al 27/10: API empresarial 2.0 desplegada y conectada al MCP privado funcional. Autenticación y autorización independientes, máxima disponibilidad empresarial sin supresión por tamaño y exclusión de datos personales privados. No garantiza anonimato absoluto ni supone acceso directo a MySQL o multitenancy. La IA recomienda; administradores deciden.

Persistencia del IPC, historial de bajas y modelos de tarifas, paquetes, promociones, atribución y simulaciones requieren diseños específicos. Los siete bloques/acordeones exclusivos pertenecen al diseño histórico; la UI vigente tiene dos acordeones independientes. Pendientes los otros tres gráficos principales: Inscripciones por actividad, Continuidad de participantes y Evolución económica. Evolución prevista: mensual, anual y finalmente histórica con rangos e IPC cuando los datos sean suficientes. La conexión MCP de lectura está completada; el asistente comercial sigue pendiente. Indicadores v1, plan, límites y antecedentes: [diseño funcional de Estadísticas](iterations/2026-10-statistics-design.md).

## Conocimiento empresarial y asesor IA — diseño conceptual

> Antecedente histórico. Sus estados y pendientes quedan subordinados al resumen vigente del 07/11/2026 al comienzo de este documento.

D022 y D023 establecen tres fuentes complementarias para una futura consulta autorizada:

1. **Base operativa y financiera:** datos e indicadores de la instalación, con la capa determinista de Estadísticas como fuente de cálculo, cobertura y límites económicos.
2. **Base documental privada por instalación:** reglas, objetivos, políticas, decisiones, promociones, eventos y aprendizajes propios, separados del código fuente y del repositorio público.
3. **Fuentes externas verificadas y actualizadas:** contexto geográfico, económico y cultural, con procedencia, fecha de publicación y fecha de consulta explícitas.

La IA ya consulta los indicadores mediante la API de lectura y el complemento MCP privado, con contrato independiente del proveedor y sin API paga de modelos. El Centro de conocimiento privado tendrá su propia gestión dentro del sistema en una etapa posterior: almacenamiento y recuperación documental aún pendientes; los cinco documentos MCP actuales son ficticios y no cubren esa necesidad. Sin escrituras operativas de IA ni entrenamiento implícito por consultar documentos. Fuentes externas futuras: inflación, ANSES, poder adquisitivo, mercado rosarino y calendario/eventos, siempre con fuente/fecha (D024).

Separar responsabilidades en el diseño posterior:

- **Almacenamiento y conservación:** documentos privados, versiones, activación/desactivación, exportación, recuperación de archivos y respaldos; aislamiento entre instalaciones independientes.
- **Permisos:** identidad autorizada y acceso a fuentes/documentos concretos, sin inferir acceso por la mera existencia de un archivo ni compartir información entre empresas.
- **Recuperación documental:** selección de documentos pertinentes y vigentes, con procedencia y versión; distinguir recuperación de información de restauración de archivos o respaldos.
- **Instrucciones del negocio:** instrucciones del asesor separadas de los documentos de conocimiento empresarial; ninguna constituye una autorización operativa.
- **Controles de seguridad:** autenticación, privacidad, auditoría y límites de lectura; el contenido documental o externo no puede anular las políticas de seguridad ni conceder permisos.

La futura Base de Conocimiento permitirá cargar, crear, editar, consultar, activar/desactivar, exportar y recuperar Markdown con historial de versiones y respaldos. Estas capacidades requieren diseño e implementación propios. El modelo será reutilizable por distintas empresas sin implicar SaaS ni multitenancy. Los archivos privados locales excluidos de Git son una organización documental inicial: necesitan respaldos independientes y no equivalen al módulo futuro ni a un sistema de versiones implementado.

## Gastos recurrentes — 010–011 implementadas y publicadas

expense_recurring_concepts es catálogo transversal configurable; period_expense_categories.recurring_concept_id es referencia opcional con FK RESTRICT y UNIQUE(period_id,recurring_concept_id). period_expenses.recurring_single marca el único movimiento mensual canónico; una columna generada VIRTUAL y UNIQUE impiden dos marcados por categoría. Importes permanecen DECIMAL(12,2) en period_expenses. 010 no configura catálogo, no crea períodos/categorías ni actualiza históricos.

shared/recurring-expenses.ts contiene contratos y preset explícito. server/recurring-expenses.ts concentra catálogo, consulta mensual, vínculo/desvínculo y PUT mensual, con peopleTransaction, openPeriod, locking reads y control optimista de ID/campos previos. server/expenses.ts bloquea todas sus escrituras genéricas sobre categorías vinculadas o con marcador incoherente. La eliminación existente de períodos bloquea cualquier movimiento antes de retirar categorías vacías; no crea otra vía para eliminar dinero. Todos los endpoints heredan autenticación y controles de origen existentes.

GET /api/expense-recurring-concepts; POST del mismo recurso y PUT /:conceptId administran catálogo. POST /prisma-preset requiere confirmación PRISMA y catálogo vacío. GET /api/periods/:periodId/recurring-expenses resuelve catálogo y movimientos en una sola consulta; PUT /:conceptId guarda y POST/DELETE /:conceptId/link vincula por category_id explícito. DELETE /periods/:periodId/recurring-expenses/:conceptId/amount elimina, tras confirmación y comparación de ID/importe, solo el movimiento canónico único del período; no borra la categoría ni el concepto. Período cerrado, históricos múltiples o estado cambiado se rechazan. No hay DELETE global de conceptos; la disponibilidad del catálogo es general.

`GET /api/statistics/expenses?period_id=<id>` devuelve desglose read-only de categorías con movimientos del período seleccionado, agrupado por vínculo recurrente y calculado con DECIMAL en un snapshot consistente. Las categorías vacías se omiten; el total y el conteo deben reconciliar con el KPI de Gastos registrados. No expresa pago realizado. La UI invalida/actualiza datos tras escrituras por las claves de consulta existentes.

011 agrega period_recurring_settings (period_id PK/FK RESTRICT a periods; revision BIGINT UNSIGNED) y period_recurring_concepts (PK período/concepto, posición INT UNSIGNED >=1 única por período, timestamps; FK RESTRICT a settings y catálogo). La lectura mensual devuelve {revision, tiles}, solo desde presencias persistidas; cada revisión viaja como string decimal sin conversión a Number. Las mutaciones de presencia, posición, importe y vínculos validan revisión bajo peopleTransaction y locks; avanzan revisión en la misma transacción. POST/DELETE /periods/:periodId/recurring-expenses/:conceptId/presence agregan/quitan; PUT /position desplaza y compacta 1..N con posiciones temporales para respetar UNIQUE. GET diagnostica movimientos recurrentes sin presencia; Estadísticas los conserva en sus sumas.

La creación explícita de períodos inicializa settings y conceptos activos sin categorías ni dinero, incluso en clone_previous. La eliminación de períodos sin datos borra explícitamente presencias/settings antes del período; editar fecha con presencias se bloquea como configuración existente. Quitar importe requiere revisión y estado económico completo; quitar del período exige la misma expectativa o null y bloquea múltiples/no canónicos. Sin registro 011 se responde 503 explícito para funcionalidades dependientes, sin fallback global. Activación completada en prisma_test y prisma_dev; producción confirmada por el propietario el 23/10/2026. [Informe y runbook histórico](iterations/2026-10-recurring-period-independence.md); cierre vigente en [PROJECT_STATE](PROJECT_STATE.md).

El índice no impide SQL administrativo sin marcador: la consulta detecta múltiples/no canónicos, muestra subtotal y bloquea edición simplificada. Históricos legítimos múltiples quedan en consulta. Los importes no se clonan; la presencia inicial toma el catálogo activo al crear el período. [Operación, validación y recuperación](iterations/2026-10-recurring-expenses-implementation.md).

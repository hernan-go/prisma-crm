# PWA-6.0 — Contrato de facilitadores y preparación de PWA-6A

Contrato funcional aprobado por el propietario el 04/12/2026. Implementación pendiente. Baseline documental A4: `a3df91c81d485ffe44f2afcad7e21a2158743a5b`. Portal y admisiones deshabilitados. Publicar este contrato, iniciar PWA-6A y abrir el portal son decisiones independientes. [Cierre de A4](2026-12-a4-pwa-readiness.md)

## Contrato funcional aprobado

### Arquitectura

- Aplicar QG-036, alternativa B. CRM conserva identidad, inicio y alcance en `/`. Un solo portal en `/app/` atiende a facilitadores, Super Admin y futuros participantes, sobre el mismo origen, backend y MySQL.
- El portal tiene identidad de instalación, manifest, service worker, alcance y cachés propios. El worker raíz debe excluir el portal de su fallback. El backend autoriza cada operación protegida.
- Base común con módulos por actividad y capacidades, sin aplicaciones por facilitador ni motor genérico de plugins.

### Identidad y credenciales

- Alta desde CRM con correo y contraseña inicial creada por administración. Guardar un hash seguro. El cambio de contraseña es voluntario y la recuperación administrativa consiste en restablecerla. La contraseña nunca se puede consultar.
- Asignar actividades explícitamente y permitir revocación selectiva de permisos y sesiones. Distinguir cierre de sesiones, suspensión personal y desvinculación operativa. El facilitador ordinario carece de acceso financiero y administrativo del CRM.
- Las operaciones sensibles de Accesos PWA, incluidas altas, restablecimientos, asignaciones, suspensiones y revocaciones, requieren una identidad administrativa individual autorizada con autenticación reforzada. La autoridad compartida no acredita identidad ni permite eludir ese control. El acceso general del CRM conserva su contrato y Google OAuth administrativo sigue diferido.
- WebAuthn es el mecanismo reforzado aprobado para propietarios. El servidor valida verificación de usuario, desafío de un solo uso, firma, origen y RP ID. Vincula la verificación con la identidad autorizada y su sesión y comprueba expiración y revocación. OBERON no almacena biometría del dispositivo. [Verificación de aserciones WebAuthn](https://www.w3.org/TR/webauthn-2/#sctn-verifying-assertion)
- El enrolamiento inicial se realiza mediante CLI supervisada en un entorno administrativo confiable y una terminal privada. La autoridad inicial corresponde al propietario autorizado de OBERON y la identidad individual se vincula con su UUID institucional previamente acreditado. La autorización de enrolamiento es individual, temporal y de un solo uso.
- Cada propietario puede registrar varias credenciales WebAuthn. Se promueve una segunda credencial independiente para recuperación. La pérdida total de credenciales requiere recuperación individual excepcional supervisada, revocación de las credenciales comprometidas y auditoría. La sesión compartida no permite elevar privilegios, enrolar propietarios, eludir WebAuthn ni recuperar credenciales reforzadas. Los vínculos institucionales sellados se preservan.

### Super Admin y control delegado

- Los propietarios autorizados tienen su propio perfil de facilitador y capacidades adicionales asignadas por identidad institucional. Sus nombres no determinan privilegios.
- El menú hamburguesa permite ingresar a un perfil delegado sin las credenciales de ese facilitador. Mantener un indicador permanente y una salida explícita. Usar experiencia y capacidades del perfil efectivo, sin agregar las facultades administrativas del actor. Auditar ambos identificadores.
- La ventana delegada dura hasta 15 minutos. Su vencimiento efectivo es el menor entre ahora más 15 minutos, última autenticación reforzada más 60 minutos y expiración de la sesión actora. Avisar dos minutos antes del vencimiento efectivo. La pérdida de autoridad o la revocación invalida de inmediato el acceso.
- Renovar explícitamente solo una ventana vigente. Una ventana vencida no se renueva ni se reactiva. Se puede iniciar explícitamente una nueva delegación mientras la verificación reforzada de la sesión actora siga vigente. Si restan menos de 15 minutos de vigencia reforzada, obtener otros 15 minutos completos exige una nueva verificación, siempre dentro del límite de expiración de la sesión actora.
- Una suspensión de acceso personal no impide delegar sobre las actividades todavía autorizadas. La desvinculación operativa sí retira el acceso delegado correspondiente.

### Experiencia V2 y datos

- Referencia del propietario: `PRISMA_FACILITADORES_V2_DEMO.html`, V2 del 24/11/2026. Preservar estética, paleta clara, estructura, navegación y componentes. Usar el prototipo como referencia visual. La autenticación y la persistencia se construyen con los contratos reales.
- Navegación aprobada para 6D: Inicio, Clases, Notificaciones y Cuenta. Incorporar la campana cuando sea funcional. R4.4 retiró el destino Materiales y conservó los adjuntos. El menú superior exige autoridad efectiva de propietario y queda fuera de la delegación.
- Agenda, grupos, horarios, nombres y participantes provienen del CRM. Distinguir confirmación anticipada de asistencia efectiva. WhatsApp para contacto individual. Avatar de dimensiones fijas con recorte y fallback de iniciales.
- Tema claro V2 predeterminado, oscuro opcional mediante tokens compartidos. Selector en Cuenta y preferencia persistida. Validar contraste, teclado, foco, adaptación a pantallas y accesibilidad.

### Actualizaciones

- Mecanismo compartido por todos los perfiles. Detectar versiones al abrir, volver al primer plano y a intervalos razonables mientras la app esté activa. Descargar y activar automáticamente y recargar cuando sea seguro, sin pedir aceptación.
- Posponer la recarga durante escrituras pendientes, edición sin guardar, comunicaciones, reproducción y delegación. Evitar mezclar recursos de distintas versiones y evitar reejecutar escrituras fallidas. Probar múltiples pestañas, pérdida de red, fallo y rollback.
- Con la app cerrada no se garantiza actualización instantánea. La actualización del cliente es independiente del despliegue manual al hosting. [Transición y validaciones de QG-036](2026-12-a4-pwa-readiness.md#qg-036--alternativa-b-aprobada)

### Clases y edición

- Numeración persistente y única por actividad, independiente de períodos mensuales. Cada clase tiene título, descripción, contenido y materiales. Usar un editor enriquecido mantenido, sin licencias pagas innecesarias ni HTML arbitrario. Incluir títulos, negrita, cursiva, subrayado, listas, enlaces, deshacer y rehacer.
- Autoguardado de borradores, guardado manual y vista previa de participante. Editar una clase publicada conserva la versión pública hasta la publicación explícita de la nueva. Permitir publicación, retiro a borrador y moderación. El facilitador no puede levantar bloqueos administrativos.
- El participante con autorización vigente puede consultar todo el historial de clases publicadas. Su entrega forma parte de PWA-7.

### Almacenamiento y recuperación

- MySQL conserva clases, textos, referencias, versiones, papelera y auditoría. Los materiales son enlaces HTTPS externos. Google Workspace es depósito institucional y futuro destino de respaldos privados. PWA-010 admite además enlaces externos de facilitadores. SiteGround no almacena binarios educativos y cada versión conserva referencias sin duplicar archivos.
- Eliminación lógica, recuperación individual de contenidos autorizados desde PWA, historial y restauración que conserva identidad, numeración y versiones anteriores. El facilitador no puede levantar bloqueos administrativos mediante papelera, restauración de versiones u otra operación. El Super Admin dispone de recuperación completa, global y masiva desde Accesos PWA en CRM, con autorización y auditoría. Compartir servicio de recuperación con permisos diferenciados. Detectar conflictos con cambios posteriores legítimos y auditar modificaciones y recuperaciones en la misma transacción.
- Sin purga automática inicial del patrimonio educativo. Definir por separado la retención de datos personales. Una referencia recuperada no garantiza recuperar el archivo externo. Integración API Drive y respaldos automáticos externos quedan diferidos.

### Comunicaciones

- Una actividad y uno, varios o todos sus grupos autorizados. Título de hasta 50 grafemas y mensaje de hasta 300 en texto plano con emojis. Redacción temporal en memoria, guarda de salida, vista previa y emisión inmediata. Mostrar «Inclusión Digital» sin «+50», preservando la identidad institucional.
- El servidor verifica identidad, delegación y cada turno. Deduplica por persona y conserva la audiencia original. La habilitación posterior admite consultas vigentes. Las altas nuevas no reciben históricos y la baja definitiva retira acceso. La primera apertura autenticada alimenta el seguimiento individual y el resumen. El comunicado no modifica una clase.
- Al emitir el undécimo se elimina el más antiguo por perfil efectivo entre todas sus actividades, incluidas delegaciones, junto con bandeja, aperturas y despachos dependientes. Máximo 90 días. Auditoría técnica sin contenido durante 180 días. Respaldo general MySQL previa verificación, sin copia específica en Drive.
- Se excluyen borradores persistentes, editor enriquecido, adjuntos en comunicados, rectificaciones, versiones, programación manual, papelera, buscadores, chat, mensajería individual y toda función financiera en el portal de facilitadores. WhatsApp sigue siendo externo.
- 6D.1 integrada cubre backend y persistencia. 6D.2-A integrada cubre identidad participante mínima. 6D.2-B integrada incorpora la interfaz de facilitadores y la bandeja en `/app/participantes`. La consulta de alcance comparte autorización por actividad y grupos vigentes con la emisión. [6D.3 desplegada](../ARCHITECTURE.md#web-push-del-piloto) permite instalación participante y Web Push voluntario. El consentimiento por instalación sobrevive al vencimiento de ocho horas. Logout explícito, retiro y revocación general cancelan despachos. Una baja selectiva conserva derechos ajenos. Solo la apertura autenticada del detalle cuenta para seguimiento. La recepción en segundo plano y la reapertura se acreditaron parcialmente en Android durante el piloto cerrado. G6.13 fue aprobado con observaciones. La aceptación física integral y los envíos generales siguen sujetos a autorización.
- PWA-7 generaliza recepción y cubre confirmación anticipada («Sí, voy», «No voy», «Decido luego»), edición hasta el inicio, avisos a 24 h y a 2 h solo sin respuesta, suspensión, reprogramación y altas tardías. La asistencia efectiva es independiente. La [issue #14](https://github.com/hernan-go/prisma-crm/issues/14) sigue abierta hasta aceptación integral.

### Aceptación móvil R2

Mobile First P000 rige ambas PWA. La referencia es un teléfono de 390 CSS px, con reflujo a 320, 360 y 430 px en ambos temas. Priorizar ancho útil, texto legible y controles táctiles. Usar agrupación semántica sin cajas decorativas anidadas y un único indicador de foco de dos píxeles con el color de foco del tema.

El selector distingue la modalidad histórica de la oferta vigente. En actividades grupales admite selección global. En individuales exige elegir cada turno. Identificar cada destino por día y horario, reservando los IDs para el transporte. La vista previa y la confirmación de audiencia siguen a cargo del servidor. La emisión acreditada abre un diálogo que se descarta explícitamente.

En el baseline, la comprobación ordinaria deshabilitaba todo el fieldset y quitaba el foco al editor. R2 mantiene la edición local y pausa las operaciones remotas durante la comprobación. La denegación, el cambio de identidad y el vencimiento conservan sus barreras. El mensaje crece en el eje vertical y la bandeja y el detalle aprovechan el ancho disponible.

El propietario acreditó la recepción y el badge del baseline en el POCO X7 Pro. El teclado Android, el tacto y la aceptación definitiva de R2 quedan pendientes de la prueba física. Continúa el piloto cerrado.

## Orden de entrega

| Bloque | Alcance |
| --- | --- |
| PWA-6A | Identidad, credenciales, autorización, asignaciones, revocación, control delegado y seguridad. |
| PWA-6B | QG-036, infraestructura PWA, UX/UI V2, navegación, modo oscuro, grupos, WhatsApp y actualizaciones. |
| PWA-6C | Editor, autoguardado, publicación, materiales, moderación, historial, papelera y recuperación administrativa. |
| PWA-6D | Comunicaciones segmentadas y aceptación integrada. |

Quedan diferidos juegos, ejercicios interactivos especializados, métricas pedagógicas, extracción de texto PDF, API Drive, respaldos automatizados y las funciones propias de PWA-7. El orden de PWA-6 tampoco autoriza apertura externa, cuentas reales para QA OAuth, cambios productivos, migraciones ni despliegue.

## Continuidad y decisiones reemplazadas

| Antecedente | Vigencia |
| --- | --- |
| PWA-011 | La contraseña inicial con cambio voluntario reemplaza la contraseña temporal con cambio obligatorio. El alta y la administración se ubican en Accesos PWA, sección principal vigente desde PWA-3B.3, en lugar del recorrido histórico bajo Configuración. |
| PWA-010 | Workspace pasa a ser el depósito institucional. Se conservan los enlaces externos permitidos al facilitador. Los juegos quedan diferidos. |
| PWA-3A.4 / PWA-3A.5 | Para esta etapa, prevalecen la entrega a facilitadores, la secuencia PWA-6A–D y los diferimientos expresos. Se preservan los antecedentes de prioridad educativa y el diseño recreativo para su revisión futura. |
| PWA-012–019 y PWA-2B.3 | Se conservan publicación por actividad, supervisión institucional, historia persistente, baja selectiva y las dos fuentes independientes de autorización de participantes. El contrato delegado agrega atribución de actor y perfil efectivo. PWA-7 conserva su alcance propio. Los permisos se resuelven por identidad y capacidad, sin nombres codificados. |
| PWA-1B/1C y QG-036 | El piloto Google sellado conserva sus contratos. La contraseña de facilitadores se diseña como un flujo separado. QG-036 sigue vigente y su implementación corresponde a PWA-6B. |

[Matriz histórica PWA-010–019](2026-11-pwa-2a.md#matriz-de-reconciliación-pwa-010019) · [Decisiones](../DECISIONS.md)

## Preparación técnica de PWA-6A

La conciliación y regularización de ramas y worktrees es una condición preparatoria para iniciar PWA-6A. Este saneamiento Git es independiente de N3. El [renombrado integral](../ROADMAP.md#n3--normalización-de-repositorio-y-cicd) sigue diferido hasta que ambas PWA estén desplegadas y estabilizadas.

### Reutilización y brechas

| Contrato inspeccionado | Uso previsto y límite |
| --- | --- |
| `server/identity.ts`, `identity-policy.ts`, `017.sql` | Reusar UUID de identidad, rol `facilitator`, digest de sesión, transacciones y auditoría. Las altas y mutaciones internas requieren un llamador autorizado. El validador general de sesión de identidad acepta únicamente `crm`. El CHECK de roles carece de la capacidad delegada y la auditoría existente tiene actor y usuario, pero carece de contexto de actividad y delegación. |
| `server/auth.ts`, `portal-http.ts` | Reusar las primitivas de hash/verificación scrypt previa verificación de capacidad y los controles de origen, CSRF, cookies seguras, límites y `no-store`. El secreto legacy compartido no atribuye autoridad a una persona. Separar las credenciales y los guardas del CRM, del piloto y del nuevo flujo. |
| `portal-sessions.ts`, `portal-oidc-store.ts`, `021.sql` y `022.sql` | Reusar el patrón de revocación explícita, reloj de DB, orden de locks y evidencia de sesión. La sesión del piloto exige un intento Google consumido y puede requerir credenciales CRM. Sus vínculos sellados y secuencias no sirven para admitir facilitadores por contraseña. |
| `education-access.ts`, `education-admin.ts`, `023.sql` | Reusar patrón de autorización administrativa individual, catálogo e historial transaccional. Las habilitaciones presencial/digital pertenecen a participantes. La asignación docente se vincula explícitamente a `activities`. Agenda y grupos consultan la cadena operativa vigente, sin derivar permisos de `schedule_instructors` o `activities.instructor_id`. |

### Modelo y transacciones propuestos

1. Diseño aditivo: perfil operativo vinculado a instructor CRM e identidad individual; credencial por identidad con correo normalizado único, hash versionado y revisión; asignación por par perfil/actividad; sesiones explícitamente identificadas por aplicación y método; capacidad institucional de delegar; credenciales reforzadas, desafíos de un uso y delegaciones revocables; auditoría transaccional con actor, identidad efectiva, actividad y delegación. Definir claves, referencias e índices para consultas y revocaciones. No se reserva numeración ni se propone alterar DDL ya aplicado. [Inventario y procedimiento](../PRODUCTION_MIGRATIONS.md)
2. Autorizar altas, restablecimientos y asignaciones por principal individual habilitado en CRM. Propuesta: canal de entrega inicial verificado, respuestas genéricas, límites por cuenta y origen, tope de concurrencia de scrypt y rotación de sesión al autenticar. El restablecimiento incrementa la revisión de credencial y revoca las sesiones anteriores de ese flujo. Una verificación de contraseña iniciada antes del restablecimiento debe volver a verificar la revisión antes de emitir sesión.
3. Derivar actor y perfil efectivo en el servidor. En delegación, fijar contexto explícito por solicitud, ligado a la sesión actora y a la actividad autorizada. Evitar que dos pestañas se cambien mutuamente de identidad efectiva. Validar por separado el estado y capacidad del actor, la delegación y el vínculo operativo de destino. Una solicitud delegada carece de acceso a acciones privilegiadas.
4. Aplicar los límites de delegación con el reloj de DB. Revalidar sesión, vínculo, revisiones y vencimiento bajo lock al iniciar, renovar, revocar y escribir. Consolidar en la misma transacción la autorización y el efecto de la escritura. Tras la revocación, denegar nuevos accesos, renovaciones y escrituras. Probar deadlocks y resultados ambiguos sin duplicar efectos ni auditoría.
5. Diseñar el enrolamiento CLI supervisado de modo que la autorización inicial y el desafío queden vinculados a la identidad acreditada y al intento. Proponer el registro transaccional de la credencial pública y la auditoría al consumir el desafío. Para recuperar tras perder todas las credenciales, proponer la nueva acreditación individual y la invalidación auditada de credenciales comprometidas, verificaciones, desafíos y delegaciones afectados.
6. Para operar desde CRM, proponer un contexto reforzado emitido tras WebAuthn y ligado en el servidor al UUID, la sesión actora y capacidades vigentes. Consumir el desafío transaccionalmente y volver a comprobar autoridad, sesión y revocación en cada operación sensible. Un desafío iniciado antes de revocar debe quedar inutilizable. Ni la contraseña inicial ni una sesión compartida emiten por sí solas ese contexto.

### Definiciones previas a la implementación

- En PWA-6A, resolver mediante inspección de la arquitectura vigente y pruebas focalizadas el mecanismo inicial de confianza de la CLI, su supervisión, la evidencia aceptada, la validación del UUID y el medio independiente de recuperación. Definir RP ID y orígenes por entorno, vigencia y transporte de los desafíos, emisión y revocación de sesiones y contexto individual en CRM, y el procedimiento concreto de recuperación. Mantener el piloto separado.
- Confirmar reglas de entrega inicial y restablecimiento, cambios y colisiones de correo y sesiones personales simultáneas.
- Las decisiones posteriores de 6A–6D prevalecen sobre esta preparación histórica. Ver [Comunicaciones](#comunicaciones).

### Criterios de aceptación y pruebas focalizadas

| Criterio | Evidencia requerida |
| --- | --- |
| Alta y credenciales | Alta individual autorizada, contraseña inicial válida sin cambio forzoso, cambio voluntario, recuperación sin exposición, correo duplicado, denegación del acceso compartido, respuestas genéricas, límites y ninguna credencial en logs. Verificar enrolamiento supervisado, credenciales múltiples, recuperación auditada y rechazo del enrolamiento o la recuperación mediante autoridad compartida. |
| Aislamiento y permisos | Dos facilitadores y dos actividades con accesos cruzados denegados por backend. Sesiones CRM/piloto/portal, cookies, CSRF y origen independientes. Portal deshabilitado conserva denegación y contratos de salida del piloto. |
| Revocación | Cierre selectivo conserva otra sesión autorizada. Suspensión personal deniega login y sesiones del facilitador y conserva la delegación operativa autorizada. Desasignación retira una actividad en ambos modos y deja disponibles las restantes. |
| Delegación | Indicador y salida, actor y perfil efectivo correctos, sin acceso a acciones privilegiadas durante delegación. Dos pestañas aisladas. Aviso a dos minutos del vencimiento efectivo. Probar límites exactos de 15/60 minutos y del cierre de sesión actora, renovación vigente, rechazo de reactivación, inicio de una nueva ventana explícita, nueva verificación para 15 minutos completos cuando reste menos y revocación anticipada. Rechazar desafíos inválidos, vencidos o consumidos. |
| Concurrencia e integridad | Login contra reset, renovación contra revocación, escritura contra retiro y finalización de un desafío contra cierre de sesión. Verificar serialización, ausencia de efectos duplicados, rollback y auditoría del resultado confirmado. |
| Compatibilidad | Esquema aditivo sobre baseline existente en MySQL nuevo, descartable y acreditado. Regresiones de identity, portal, OIDC y education. QA sintética de dos perfiles y propietario en navegador. Sin cuentas reales ni bases conservadas. |

Estas pruebas corresponden a una implementación futura. La revisión de PWA-6.0 es documental y estática.

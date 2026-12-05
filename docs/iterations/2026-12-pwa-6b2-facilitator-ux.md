# PWA-6B.2 — Experiencia V2 de facilitadores

05/12/2026 · Candidata local `codex/pwa-6b2-facilitator-ux` sobre `4bdac4bc08e092887dbd2c5713d914fc82309ea0`. Rige el [contrato de PWA-6](2026-12-pwa-6-facilitators.md). [Baseline y cierre R1](2026-12-pwa-6b1-portal-infrastructure.md#pwa-6b1--infraestructura-del-portal-y-transición-segura).

## Experiencia y datos

- Referencia V2 del 24/11 verificada con 87.885 bytes y SHA-256 `4cc2a48719da15bf1c8bfa13642f0351006b02153ade16975a7bb33e84532a9b`. La suite usa exclusivamente personas, turnos y credenciales sintéticos.
- Inicio común, encabezado con selector autorizado, avatar de tamaño fijo con iniciales, menú derecho accesible, barra lateral y navegación inferior. Cuenta ofrece tema persistente por actor. La preferencia persiste también al entrar y salir de una delegación. La foto de perfil requiere una fuente de imagen institucional autorizada.
- La agenda usa el mes calendario vigente de Córdoba. El backend valida la identidad actora, el perfil efectivo y la asignación explícita, y cruza horarios activos con el instructor del perfil y las inscripciones de ese período y actividad. Devuelve horario, nombres y contacto individual. Confirmación anticipada y asistencia efectiva quedan explícitamente indisponibles en tanto falten sus fuentes operativas. Clases y Materiales muestran su estado hasta PWA-6C.
- La entrada de propietarios usa el mismo Inicio bajo WebAuthn. La agenda propia exige asignación activa y perfil habilitado. En control delegado se presenta el perfil efectivo y se mantiene el banner, aviso, renovación y salida del contrato 15/60. Las operaciones protegidas conservan el mecanismo de actualización R1.

## Reanudación personal aprobada

- Después de autenticarse con contraseña, el portal vincula una segunda cookie al contexto personal. La credencial tiene 32 bytes aleatorios, viaja en una cookie `HttpOnly`, `SameSite=Strict` y `Secure` en producción y se conserva como digest SHA-256. La migración 027 agrega únicamente el digest y una restricción que lo limita a sesiones personales.
- Una entrada nueva puede reanudar cuando el perfil del navegador presenta exactamente una sesión personal válida con el par de cookies. El cliente usa Web Locks para coordinar con el contexto anterior, mientras el servidor exige ambas credenciales y la vigencia de la sesión. El servidor conserva el ID lógico, su vencimiento absoluto y las revocaciones selectivas. La rotación invalida ambos secretos anteriores en una transacción y registra `personal.resume`.
- Una sesión activa en otra pestaña, una selección ambigua, una credencial vieja o una decisión de seguridad denegada llevan al ingreso manual. Si se pierde la respuesta, el cliente consulta una vez si recibió la sesión nueva y evita reenviar la rotación. Suspensión, revocación, cierre, vencimiento y cambio o restablecimiento de contraseña conservan sus barreras. Autoridad reforzada y delegación permanecen ligadas a su contexto. El navegador solo persiste la preferencia de tema, las referencias de recuperación y los identificadores no autenticantes de coordinación.
- La reanudación supone el mismo almacén de cookies. Los perfiles de Chrome, las instalaciones que aíslan sus almacenes y navegadores distintos requieren autenticación. La instalación/restauración física Android/iOS, WebAuthn físico y CLI humana permanecen pendientes.

## Estado de revisión

Portal, admisiones y piloto Google conservan su cierre operativo. El propietario acreditó la aplicación y el registro de 026 y 027, el despliegue de `153f060dcafa9601e6544761f54a3f3bf5556ab1` en SG-2027 con salida 0 y el CRM operativo. CI integrada #144 aprobada 12/12. La compatibilidad y rollback en SG-2027, y la fotografía de perfil, siguen pendientes.

## Validación local

| Criterio | Evidencia |
| --- | --- |
| Experiencia V2 | Chrome 158 con Playwright y backend local. Capturas 390 × 844, 768 × 1024 y 1440 × 900, ambos temas en móvil y escritorio. Tema conservado tras recargar y durante control delegado según preferencia del actor. |
| Interacción | Abrir el panel con teclado, foco inicial en Cerrar, Escape y retorno al botón de menú. Sin desborde horizontal en los tres tamaños ni al 200 % de zoom nativo, comprobado por Chrome. Estados de carga, agenda vacía, turno vacío, error de red y denegación. |
| Proyección | MySQL 8.4.8 descartable. Turno propio, exclusión de otro instructor y actividad, contacto individual, respuesta `no-store`, rechazo de otro contexto y de parámetros extras. |
| Reanudación | Dos pestañas simultáneas permanecieron aisladas. Al cerrar la anterior, la nueva reanudó la sesión personal en el mismo perfil. Prueba HTTP concurrente con un ganador, mismo ID y vencimiento, secreto previo inutilizable y recuperación después de respuesta perdida, revocación, suspensión y cambio de contraseña. |
| Delegación y R1 | CTAP2 virtual, perfil propio, entrada y salida del delegado, agenda efectiva sin facultades extra. Dos versiones de cliente, interrupción de descarga, recarga segura, reversa con una escritura incierta conciliada una sola vez, CRM conservado y Cache Storage con íconos autorizados. |

Build y verificación TypeScript, ESLint y `git diff --check` aprobados. `npm run test:unit -- --exclude "tmp/**"` pasó 1.146 pruebas, con 440 omitidas en 20 archivos. Se excluyeron copias históricas ignoradas. El sandbox original bloqueó las conexiones de loopback de Supertest y la ejecución autorizada resolvió el impedimento. La suite focalizada de facilitadores pasó 6/6 después de acreditar instancias nuevas y aplicar allí la migración 027.

Las pruebas de Chrome usaron un perfil descartable y autenticador virtual. Instalación física Android/iOS, captura de enlaces entre instalaciones, Web Locks de dispositivos objetivo, WebAuthn físico y CLI humana siguen pendientes. El ensayo de reversa cubre dos builds locales compatibles con el mismo backend. La reversa en hosting se acredita en su etapa operativa.

## PWA-6B.2-R1

F1 confirmado y corregido localmente. En Chrome con Express y MySQL descartable, se guardaron las claves de sessionStorage `oberon:facilitator:portal` y `oberon:facilitator:portal-personal` tras el ingreso personal. Se cerró la pestaña y se repusieron ambas claves antes de navegar en otra del mismo perfil. El UUID cambió y el indicador `active` inhibió la búsqueda. Sin esas claves, la misma sesión reanudó.

El cliente conserva el UUID desplazado como referencia para comparar su SHA-256 con el contexto único devuelto por el servidor. Solo intenta rotar si coinciden y puede reservar el contexto libre. Ante una referencia inválida o distinta exige ingreso. El bloqueo coordina pestañas. La autorización y el vencimiento siguen a cargo del servidor.

Pasaron reload, apertura limpia, rechazo con pestaña activa, UUID distinto e inválido y dos restauraciones simultáneas con una sola rotación y un solo acceso. Se simuló la restitución del almacenamiento, sin probar la restauración nativa en dispositivos. La regresión de navegador está versionada y aún no forma parte automáticamente de CI.

O1. La reversa local entre dos clientes no acredita compatibilidad con un backend anterior sin los endpoints nuevos. Durante toda la transición y recuperación se debe conservar un backend y esquema compatibles con ambos clientes, incluidos workspace, agenda y resume.

## PWA-6B.2-R2

GPT aprobó favorablemente la revisión técnica y visual R2, y el propietario aceptó expresamente la entrega visual. R1/R2 quedan cerradas para publicar una candidata. El patch funcional acumulado se verificó idéntico a la entrega aprobada antes del cierre documental.

Se comparó el HTML V2 original renderizado en Chrome con R1 y R2. Se recuperaron la bienvenida compacta, la jerarquía de la agenda, el contador del grupo, los días, la franja horaria, las columnas de participantes y contacto, la paleta y el perfil lateral. El selector de turno aparece si hay varios horarios ese día. El saludo conserva «Hola», el logo es el institucional existente y el avatar usa iniciales. El único acceso rápido es Cuenta. Se omiten los indicadores de asistencia y las acciones sin implementación.

Pasaron typecheck, lint, build, diff-check y los escenarios focalizados del cliente con respuestas sintéticas. La galería local en `tmp/pwa6b2-r2-visual/index.html` compara escritorio, móvil y tablet, temas, zoom real al 200 % con scroll, navegación, foco, turnos, agenda vacía y nombres extensos. El contraste mínimo calculado de los textos muestreados fue 4,87 a 1. La franja delegada se reprodujo con marcado estático para verificar su permanencia al desplazar la página. No se ejercitaron operaciones delegadas ni dispositivos físicos.

La regresión automatizada de F1 se ejecuta después del build con `node scripts/qa-facilitator-resume.mjs`, Chrome y Playwright local (opcionalmente mediante `QA_PLAYWRIGHT`). Reutiliza los escenarios R1 con respuestas HTTP interceptadas, sessionStorage y Web Locks reales. Verifica la decisión del cliente, sin DB ni pruebas de atomicidad del servidor. R2 conserva la autenticación, los permisos, la migración y la coordinación de actualizaciones de R1.

## PWA-6B.3-F1 — Recursos bajo .nodeapp

SG-2027 respondió 500 para el manifiesto y el worker de facilitadores. La entrada HTML devolvió el 503 esperado con el portal cerrado. El propietario confirmó el SHA desplegado y la presencia de ambos archivos. La regresión local reprodujo los 500 con Express 5 bajo un ancestro `.nodeapp`: `sendFile()` trata el segmento oculto de la ruta absoluta como inaccesible y el manejador de errores de la aplicación convierte ese rechazo en 500.

La corrección usa nombres fijos relativos y la opción `root` para los tres recursos. Conserva el control institucional de la entrada, el ámbito del worker y el bloqueo de rutas privadas. La corrección local queda pendiente de revisión independiente. Portal, admisiones y piloto Google continúan cerrados.

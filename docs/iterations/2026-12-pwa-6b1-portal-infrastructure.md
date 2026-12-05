# PWA-6B.1 — Infraestructura del portal y transición segura

**Cierre R1 (05/12/2026).** Revisión GPT aprobada. Integración por fast-forward sobre `bdd1a4140139bc0781da0f7248c134bf0290a0d6`. La CI candidata [#141](https://github.com/hernan-go/prisma-crm/actions/runs/47476182134) y la CI integrada [#142](https://github.com/hernan-go/prisma-crm/actions/runs/47480211148) aprobaron 12/12 jobs sobre `4bdac4bc08e092887dbd2c5713d914fc82309ea0`. La #142 se verificó como `main` y evento `push`. La rama `codex/pwa-6b1-portal-infrastructure` fue retirada en local y remoto tras verificar que coincidía con el SHA integrado.

04/12/2026 · Revisión local independiente pendiente. Rama `codex/pwa-6b1-portal-infrastructure` sobre `bdd1a4140139bc0781da0f7248c134bf0290a0d6`. [Estado de 6A y ambas CI](../PROJECT_STATE.md). Sin publicación, activación ni cambios de esquema. Último despliegue acreditado A3. Rige el [contrato de facilitadores](2026-12-pwa-6-facilitators.md).

## Entrada y aislamiento

- CRM conserva manifest, id, inicio, alcance y registro en la raíz. Su fallback sin conexión excluye el portal. El registro más específico controla las nuevas navegaciones bajo `/app/`. La primera visita puede llegar bajo control raíz.
- GET/HEAD a `/app` normaliza con 307 y conserva la consulta. Manifest, inicio, id y alcance propios. Worker estable `/app/sw.js`. Express publica esos dos archivos desde `public/app` aun con el portal cerrado. Vite delega las entradas y assets compilados a Express. Recompilar antes de probar.
- Si el piloto está disponible conserva su inicio y ofrece un enlace cuando la entrada 6A está habilitada. En ausencia del piloto, la alternativa verifica RP, institución y apertura antes de dirigir a facilitadores. Cada operación conserva las políticas 6A. No se abren admisiones ni se usan credenciales administrativas para entrar. Sin Web Locks el acceso 6A se bloquea con aviso.
- Única caché propia `oberon:portal:icons`. Hasta dos PNG públicos en URLs exactas versionadas por SHA-256, GET de imagen sin credenciales ni redirecciones al obtener el original, integridad obligatoria y respuesta reconstruida sin cabeceras privadas. Al activar se retiran solo claves obsoletas de esa caché. HTML y API siguen en línea. Sin cola de escrituras, sincronización de fondo ni borrado global.

## Actualización y recuperación

Vite identifica el HTML final por SHA-256, incluidos sus enlaces a archivos con hash. Al abrir, volver al frente, recuperar red y cada dos minutos visibles se verifica el registro y se consulta la entrada sin caché. Un cambio en cualquier dirección exige descargar los scripts, precargas y estilos declarados, con estado, tipo y cuerpo válidos. Mantener URLs inmutables es condición del despliegue. La comprobación no garantiza conectividad durante la navegación posterior. Si se corta en ese instante, recuperar la conexión y abrir de nuevo. Con la app cerrada no hay garantía de actualización inmediata.

Cada pestaña protege sus operaciones con bloqueos compartidos. La transición pide exclusividad sin esperar y vuelve a verificar estado local y referencias persistentes 6A. El worker en espera recibe la solicitud de activación solo en condiciones seguras. El navegador también puede activarlo naturalmente al cerrar los clientes. Activar no recarga documentos. Cada página visible decide su recarga y recuerda el destino en sessionStorage para evitar bucles. Las pestañas ocultas comprueban al volver. Un pendiente conservado puede postergar a todas hasta que su titular lo concilie. Nunca borrar referencias para destrabar. Si falla la coordinación, conservar el documento.

Se protegen formularios, solicitudes interactivas, incertidumbre y delegación. `protectTransition` es asíncrona desde R1. Los futuros editores, comunicaciones y reproductores deben esperar la adquisición antes de empezar y conservar la liberación durante todo el estado protegido. Validación integrada pendiente para 6C/6D. No se persisten borradores ni credenciales para actualizar.

El contrato HTTP de facilitadores sigue en revisión 1. Ausencia de cabecera identifica al cliente 6A compatible. Una revisión desconocida recibe 412 antes de efectos. El cliente informa incompatibilidad y conserva la recuperación de intenciones previas. Ante una ruptura futura actualizar explícitamente la matriz del servidor, incluyendo clientes sin cabecera, y mantener consulta/cancelación y salida compatibles. La cabecera no acredita autoridad. Google mantiene su contrato independiente.

## Laboratorio reproducible

1. Con dependencias existentes ejecutar `npm run build`. Preparar fuera del runner una instancia nueva según [WORKFLOW §6](../WORKFLOW.md#6-tests-db), loopback fuera de 3306, esquema vacío salvo marcador, grants exclusivos, UUID y token independientes. Usar entorno sintético aislado, `NODE_ENV=test`, `APP_URL` y `FACILITATOR_ORIGIN` iguales en localhost con puerto libre, RP localhost y flag de facilitadores solo en el proceso. Mantener las credenciales fuera del repo.
2. Ejecutar `node --import tsx scripts/qa-portal-transition.mjs` con Chrome y Playwright disponibles. Si Playwright está instalado en el laboratorio externo, pasar en `QA_PLAYWRIGHT` la URL file de su módulo. No es dependencia productiva. El runner comprueba destino, marcador y grants antes de migrar hasta 026 y sembrar identidades efímeras. Al terminar detener la instancia propia.
3. El runner construye una variante anterior del mismo contrato con otro chunk y otros bytes de worker. Alterna archivos después de la admisión real y sirve ambos juegos simultáneamente. Es una reversión de cliente con backend compatible. No reproduce un cambio de esquema, una versión histórica completa ni el hosting.

## Evidencia del 04/12/2026

- Node 24.21.0. Pasaron `npm run build` con typecheck y compilación de servidor, `npm run lint`, Prettier sobre código afectado e informe, y `git --no-pager diff --check`.
- `npm run test:unit` sin filtro falló al descubrir dos copias históricas ignoradas en `tmp/a3-db` y `tmp/a3-receipts`. Doce fallos y un error de importación allí. Sin borrar esas copias ni cambiar Vitest, `npm run test:unit -- --exclude "tmp/**"` pasó 1.146 pruebas en 93 archivos, con 439 omitidas en 20 archivos. No hay archivos versionados en tmp. Tras ajustar la coordinación se repitieron build, lint, navegador y las tres suites HTTP del portal (77/77). La CI de este patch sigue pendiente.
- Vite con destino sintético local pasó ocho rutas de proxy y cinco alias denegados. Supertest cubrió normalización, manifest, hashes, MIME, alcance, cierre y contratos Google. Sin OAuth real.
- MySQL 8.4.8 aislado en instancias nuevas con marcador y UUID. Suite `tests/facilitator-db.test.ts` 5/5. Laboratorio de navegador con permisos limitados al esquema temporal. Servicios detenidos y sin listeners en 5187, 33357 y 33358. Se conservaron directorios temporales ignorados.
- Chrome 158.0.8127.108 con Playwright. Perfil temporal normal sin errores de instalabilidad por CDP. Primera visita, ambos órdenes de registro, control por alcance, entrada directa, recarga y navegación sin red desde raíz sin fallback cruzado. Login sintético 6A, separación entre pestañas, logout con sesión CRM conservada, cierre del portal con CRM y worker disponibles. Cache Storage inspeccionado con solo íconos del portal.
- Dos builds con chunks distintos servidos simultáneamente. Worker en espera durante borrador, descarga interrumpida por corte de socket, recuperación y una recarga observada en la pestaña instrumentada. Revisión incompatible rechazada con 412. En reversa se perdió deliberadamente la respuesta de cambio de contraseña ya confirmado en DB. Se consultó la referencia original y se contó una petición de escritura y un evento. Web Locks disponible. Delegación con CTAP2 virtual pospuso el cambio hasta la salida explícita.
- Una corrida previa agotó 60 segundos esperando la transición tras salir de delegación. Se agregó reintento ante contención, observación de activación y nueva comprobación después de cambios de protección. La corrida corregida completa terminó con código 0. El navegador puede demorar la detección. Sin garantía de latencia máxima.

## Operación manual SG-2027

Antes de habilitar, publicar primero la exclusión del fallback raíz y comprobar renovación de instalaciones existentes. Mantener las dos URLs de worker, manifest y recursos públicos accesibles con MIME correcto incluso al cerrar. Servir realmente ambos conjuntos de assets por hash durante la ventana de convivencia y recuperación. Comprobar URLs, contenido, espacio e inodos antes del cambio de entrada. Conservar builds en disco por sí solo es insuficiente. Evitar que el proxy cachee entradas, workers o API y que sustituya chunks faltantes por HTML.

Exigir compatibilidad bidireccional de API, esquema y datos, incluyendo sesiones y operaciones inciertas. Si falla, suspender escrituras afectadas, conciliar y cerrar el portal según corresponda. Volver a código compatible manteniendo worker de transición en la misma URL y ambos juegos de assets. Verificar CRM, portal cerrado, reingreso autorizado y referencias antes de retirar recursos. No revertir DDL automáticamente. Sin prueba productiva de rollback. Aplican CI y autorización manual de [WORKFLOW §10](../WORKFLOW.md#10-deploy-productivo).

## Límites

Pendientes instalación física, captura de enlaces entre instalaciones nativas, Android/iOS, Web Locks en dispositivos objetivo, aceptación visual V2 y continuidad al reabrir en 6B.2. Si una instalación captura la entrada equivocada, detener esa decisión y reevaluar origen con el propietario. Siguen pendientes WebAuthn físico, CLI humana y retención de 6A. Sin autorización para abrir el portal.

## R1 — Exclusión mutua durante actualizaciones (05/12/2026)

**F1 confirmado y corregido localmente. Pendiente de revisión independiente.** La entrega de entrada se reprodujo byte por byte antes de editar. Su patch externo conserva SHA-256 `84fe9449395cc32101c9d9d76a143e9030b8138957c33862c7ed6a68fa9e3766`.

### Reproducción y causa

En Chrome con dos páginas del mismo origen, una mantuvo el Web Lock exclusivo y la otra solicitó logout contra una API sintética. El servidor contó una escritura durante la exclusión. Al detener con barreras la activación real del worker y la respuesta de navegación, la consulta de locks mostró que ninguna conservaba la exclusividad. Solicitar el lock compartido devolvía control antes de la concesión. Los efectos de React podían llegar tarde. El callback exclusivo terminaba al despachar el mensaje o solicitar la recarga.

### Corrección

- Las acciones del portal esperan la concesión efectiva antes de ejecutar trabajo. Si hay exclusividad, la acción interactiva se rechaza y requiere un nuevo intento explícito. El inicio puede esperar. No se encolan escrituras para repetirlas. La administración CRM conserva su circuito.
- La operación conserva su protección al pasar a incertidumbre o delegación. Se mantienen las referencias persistentes de 6A. El foco anticipa la protección del borrador. Un campo vacío puede cederla ante una actualización. Si llega una edición cancelable sin concesión se rechaza con aviso y hay que revisar el campo. Para autocompletado o eventos no cancelables también se comprueba el valor local antes de recargar.
- Orden único en páginas, primero `oberon:portal:transition` y después `oberon:portal:activation`, ambos compartidos para trabajo protegido. El actualizador pide el primero en exclusiva sin encolarse. Espera estado terminal del worker. El worker pide únicamente el segundo en exclusiva sin esperar y lo conserva durante la activación aunque desaparezca el emisor. El navegador libera los locks de un contexto destruido. Se comprueba además si el registro sigue activándose.
- La recarga conserva exclusividad hasta `pagehide`. El documento saliente rechaza trabajo nuevo. Si la navegación se atasca, a los 30 segundos se cancela y se ofrece reapertura explícita manteniendo bloqueado ese documento. El plazo de espera de activación de la página tampoco sustituye la protección del worker. Los errores permiten volver a comprobar sin repetir mutaciones.

### Validación focalizada

- `npm run build` (incluye typecheck), `npm run lint`, formato de los archivos R1 y `git --no-pager diff --check` conformes. Cinco pruebas de `tests/portal-auth-state.test.ts` aprobadas.
- Con el build local y Playwright del laboratorio, ejecutar `node scripts/qa-portal-exclusion.mjs`. Chrome con locks y workers reales, HTTP sintético sin DB. Resultado corregido de la reproducción, cero escrituras superpuestas y exclusividad observada en ambas barreras. Se verificaron además escritura iniciada primero, rechazo de edición concurrente, fallo inyectado de despacho, recuperación, cierre del emisor durante activación, rechazo en la pestaña sobreviviente y éxito de un intento explícito posterior.
- `scripts/qa-portal-transition.mjs` según el laboratorio anterior, MySQL descartable acreditado y Chrome 158. Pasaron borrador entre pestañas, interrupción de descarga, transición y reversión, respuesta perdida con una sola escritura y un evento, conciliación y delegación CTAP2 virtual hasta salida. Servicios propios detenidos.
- Sin barridos generales ni CI nueva. La prueba de fallo inyecta una excepción de despacho. No se simularon todos los fallos internos del navegador ni una navegación colgada durante todo el plazo de recuperación. La protección del worker ante cierre requiere la versión R1 en el worker que se activa. Clientes anteriores ya abiertos conservan su código hasta renovarse. Siguen pendientes las validaciones físicas, módulos futuros y límites de 6B.1. Sin cambios de servidor, permisos, esquema ni producción en R1.

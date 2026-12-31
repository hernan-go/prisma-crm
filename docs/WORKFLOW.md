# OBERON-SYSTEM — Workflow de desarrollo

## Objetivo

Mantener iteraciones pequeñas, reproducibles y seguras, reduciendo contexto innecesario para Codex y evitando deploys accidentales.

## 1. Antes de una iteración

Desde el repo:

```powershell
git status -sb
git log -3 --oneline --decorate
git fetch origin
```

Confirmar:

- working tree limpio;
- HEAD esperado;
- relación correcta con `origin/main`.

Si hay cambios inesperados, detenerse antes de editar.

## 2. Rama de trabajo

Práctica recomendada para nuevas iteraciones:

```powershell
git switch main
git pull --ff-only origin main
git switch -c feat/<nombre-corto>
```

Trabajar y validar allí.

En la configuración comprobada el 18/11/2026, SiteGround sigue `main`: los pushes de ramas feature y de validación ejecutaron CI sin provocar despliegues productivos. Los commits y merges locales no generaron builds productivos. Estas observaciones no autorizan pushes; ante cambios de hosting o configuración, volver a comprobar qué referencia dispara el despliegue. Ver sección 10.

## 3. Prompt de Codex

El prompt debe contener solo lo específico de la iteración.

No repetir arquitectura, reglas de Git, DB o migraciones: Codex debe leer `AGENTS.md` y la documentación indicada allí.

Prompt mínimo sugerido:

```text
Leé AGENTS.md y docs/iterations/<iteracion>.md.
Reconstruí el estado con Git antes de editar.
Implementá solo el alcance definido.
Validá según docs/WORKFLOW.md.
No hagas push a main.
```

## 4. Implementación

Orden preferido:

1. inspección;
2. plan breve;
3. implementación;
4. formatting al terminar todas las ediciones;
5. tests focalizados;
6. validaciones completas;
7. revisión de diff;
8. prueba manual local;
9. commit local si está autorizado.

No expandir alcance durante la ejecución.

## 5. Validaciones normales

### Formatting

Después de terminar todas las ediciones de una iteración y antes de las validaciones:

- Ejecutar Prettier una sola vez sobre todos los archivos nuevos/modificados compatibles con Prettier.
- Limitar el formatting a esos archivos; no formatear todo el repositorio.
- No ejecutar Prettier repetidamente después de cada edición individual.
- Después ejecutar la secuencia estándar de typecheck, lint, tests, build y `git diff --check`:

```powershell
npm run typecheck
npm run lint
npm run test:unit
npm run build
git diff --check
```

Luego:

```powershell
git diff
git status
```

## 6. Tests DB

Fuente operativa principal desde el 10/11/2026. Los comandos históricos con prisma_test como descartable quedan retirados.

### Bases conservadas y validación sin MySQL

Las cuatro bases locales en 3306 se preservan: `prisma_dev` (desarrollo), `prisma_demo` (demostración), `prisma_test` (incluye las vinculaciones reales de Hernán y Jesica) y `prisma_qa_events_102_20261106` (QA histórica). Ninguna admite suites destructivas, replay de migraciones ni limpieza QA automática. Producción queda excluida. No reinicializar la institución real para probar bootstrap.

Para validaciones normales usar `npm run test:unit`: desactiva todas las flags DB conocidas y la autorización destructiva en un proceso hijo, aunque estuvieran heredadas o en .env. `npm test` conserva los opt-ins explícitos, pero todo acceso real a MySQL en Vitest pasa por la guarda del driver: query/execute del pool, conexiones de transacciones, migraciones, rutas HTTP y teardown. Sin autorización falla antes de abrir una conexión. No usar configuraciones alternativas de Vitest ni desactivar su setup de seguridad.

### Destino temporal autorizado

Crear infraestructura requiere autorización separada; el Paso 3C no la crea. Usar una instancia MySQL temporal independiente, vacía, sin acceso a datos conservados, con usuario limitado al esquema temporal (sin grants globales ni permisos sobre otras bases). La guarda no audita grants: ese aislamiento corresponde a la preparación; CI lo establece mediante el servicio y MYSQL_USER. No copiar identidades reales ni respaldos operativos al destino.

La preparación externa a los tests debe:

1. Crear un esquema `prisma_disposable_<identificador>` (sufijo minúsculo alfanumérico/guion bajo, 1–40 caracteres).
2. Leer `SELECT @@server_uuid` desde la instancia temporal conocida y conservarlo como TEST_DB_SERVER_UUID. No obtenerlo automáticamente de una conexión arbitraria al iniciar los tests.
3. Generar un token aleatorio de 32 bytes, hex minúsculo, nuevo por entorno. Crear en el esquema `prisma_test_disposable_marker (token CHAR(64) NOT NULL, server_uuid CHAR(36) NOT NULL)` e insertar exactamente una fila con token y UUID. No es una migración del CRM; no crear este marcador en bases conservadas.
4. Configurar privadamente DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD, TEST_DB_SERVER_UUID, TEST_DB_DISPOSABLE_TOKEN y `ALLOW_DESTRUCTIVE_DB_TESTS=destroy-disposable-only` para el proceso de prueba. No guardar esa autorización en el .env habitual ni heredar esos valores al desarrollo.

La guarda rechaza nombres protegidos (también mayúsculas) y nombres fuera del prefijo descartable; exige autorización y acreditación completas. Cada adquisición comprueba DATABASE(), @@server_uuid y el marcador en esa misma conexión antes de entregarla al código que escribe. No cachea autorizaciones entre adquisiciones. Tabla ausente, permisos insuficientes o falta de coincidencia exacta abortan; nunca crea el marcador ni repara la acreditación. Un error destruye esa conexión. Previene errores operativos; no es una barrera frente a código malicioso con credenciales MySQL privilegiadas.

La configuración local de CI tiene dos fases: primero `verify` ejecuta lint, build y `npm run test:unit` sin MySQL. Solo después de su éxito, `integrations` ejecuta una matriz de trece suites con `max-parallel: 1` y `fail-fast: false`. PWA-2B.2 agregó education-db como octava y G1 incorporó payment-creation-db como novena. N2 incorporó recibos como décima y PWA-6A agrega facilitadores como undécima. PWA-6C.1-R1 agrega la duodécima para clases educativas. PWA-6D.1 agrega la decimotercera para Notificaciones. Las ocho suites históricas aprobaron en [Actions #102](https://github.com/hernan-go/prisma-crm/actions/runs/45332985401) para `5a47432fe48ca19acf36acb54257b58005a8cf92` el 24/11/2026. Cada entrada recibe un **servicio MySQL nuevo**, con su propio esquema, usuario, UUID y marcador. No se comparte el estado de una entrada con otra. GitHub no garantiza el orden entre entradas de la matriz y el procedimiento no depende de él.

| Suite                        | Baseline propio sobre el esquema nuevo acreditado                                                                                                                                                                    |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| integration.test.ts          | Solo marcador; prepara el recorrido de migraciones desde 001 y sus fixtures históricos                                                                                                                               |
| identity-db.test.ts          | Su beforeAll prepara 001–016 y luego prueba 017                                                                                                                                                                      |
| statistics-annual-db.test.ts | Exige solo marcador, aplica 001–019 y crea dos meses sintéticos con membresías, inscripciones, cuentas y cobros; después compara lecturas anual/mensual en snapshot de solo lectura                                  |
| identity-bindings-db.test.ts | Su beforeAll prepara 001–018; exige institución vacía                                                                                                                                                                |
| oidc-db.test.ts              | Su beforeAll prepara 001–018 y luego prueba 019                                                                                                                                                                      |
| binding-b2-db.test.ts        | Su beforeAll prepara 001–019; exige institución vacía                                                                                                                                                                |
| portal-db.test.ts            | Exige solo marcador; prepara 001–020, prueba DDL parcial de 021, aplica 021 y crea su piloto exclusivamente sintético. Incluye casos focalizados 022 de reparación UUID/auditoría sobre ese mismo fixture acreditado |
| payment-receipts-db.test.ts | Solo marcador. Aplica 023 → 025 → 024 y verifica el preflight, los triggers y la recuperación de recibos. |
| payment-creation-db.test.ts  | Solo marcador y servicio independiente. Valida 025 y el alta manual de pagos. |
| education-db.test.ts         | Exige solo marcador; prepara 001–022, prueba preflight parcial/replay de 023 y servicios educativos más API administrativa sobre personas, identidades y actividades sintéticas; sin estado heredado de otra suite   |
| facilitator-db.test.ts | Exige solo marcador. Prepara 001–025 y comprueba el preflight parcial de 026, el registro único de 026 y 027 y la reanudación en una instancia propia. |
| learning-db.test.ts | Exige solo marcador. Aplica 001–027, verifica parcial y replay de 028 y 029 y prueba clases, versiones, intenciones, carreras, recuperación y auditoría en una instancia propia. |
| notifications-db.test.ts | Exige solo marcador. Prepara 001–031, verifica aplicación parcial y repetición de 032–034, consentimiento y despacho sintético, Google simulado, login HTTP, sesiones de participante, aislamiento del piloto, D10, revocaciones, concurrencia y recuperación. |

Cada entrada invoca exactamente un archivo con `npx vitest run --no-file-parallelism --hookTimeout=30000 "${{ matrix.suite }}"`. El hookTimeout admite la preparación desde cero. Para una ejecución manual autorizada, usar ese comando sustituyendo la expresión de GitHub por una única ruta de la tabla y configurar `RUN_DB_TESTS=true` junto a la acreditación. Cada suite requiere un entorno temporal nuevo e independiente preparado según esta sección; no ejecutar la siguiente sobre el estado dejado por la anterior. No usar `npm test` general con RUN_DB_TESTS habilitado sobre un esquema compartido.

Ejecutar bootstrap en procesos secuenciales, solo con institución vacía sintética. No activar conjuntamente suites que resetean esquema o esperan otra línea base. Las flags RUN_KNOWLEDGE_DB_TESTS, RUN_KNOWLEDGE_PROPOSALS_DB_TESTS, RUN_RECURRING_DB_TESTS, RUN_RECURRING_PERIOD_DB_TESTS, RUN_RECURRING_MIGRATION_REPLAY_TESTS, RUN_RECURRING_REMOVAL_DB_TESTS, RUN_EVENT_DB_TESTS, RUN_EVENT_MIGRATION_QA, RUN_STATISTICS_DB_TESTS, RUN_AI_KNOWLEDGE_DB_TESTS y RUN_AI_READ_DB_TESTS no sustituyen la acreditación. Preparar su baseline según la suite: Eventos de migraciones exige solo el marcador; otras requieren migraciones previas. No reutilizar una base parcialmente modificada entre escenarios incompatibles. Cerrar el terminal temporal al finalizar para no conservar flags ni autorización.

### CI efímero y herramientas manuales

La acreditación de cada servicio también entrega el PEM público de esa instancia al driver. El control en frío corre antes de la primera conexión satisfactoria de la cuenta de suite. Para desarrollo, CLI, cron y rotación consultar [Transporte MySQL](iterations/2026-12-security-01-mysql2.md).

GitHub Actions usa exclusivamente un servicio MySQL 8.4 nuevo por entrada de matriz, esquema prisma_disposable_ci y usuario prisma_ci limitado a ese esquema. El nombre se repite en instancias independientes; no identifica una base compartida entre suites. Un paso docker exec sobre el ID de cada servicio crea el marcador, genera un token nuevo y entrega UUID/token/autorización al job antes de su única suite. CI=true y GITHUB_ACTIONS=true no autorizan nada. En el corte anterior se conservaron seis suites MySQL y se agregó portal-db.test.ts como séptima, además de las pruebas sin DB; las suites optativas mantuvieron sus flags anteriores. Las 17 integraciones portal pasaron localmente en MySQL 8.4.11 descartable acreditado. La configuración de siete suites fue verificada remotamente en Actions #80 sobre `3d740218e4ed99156daa06438547223062c09eba`, con ocho jobs exitosos, consultados nuevamente el 18/11/2026 sin relanzarlos. Esa CI histórica no se atribuye a commits posteriores ni acredita un despliegue. Los resultados de la CI vigente de nueve suites están en el [cierre de G1](PROJECT_STATE.md#n11--g1-desplegada-en-sg-2027-29112026).

`qa:cleanup --apply` y `applyCleanup` exigen la misma acreditación, además de plan revisado, confirmación de DB y huellas previas. Generar planes sigue sin borrar. `setup-local-db.ts` está retirado: aborta antes de conectarse y no rota usuarios ni crea bases. `db:migrate` sigue siendo una herramienta manual de migración controlada, no una autorización para tests ni para reinicializar bases; dentro de Vitest está cubierta por la guarda. `db:seed` no escribe datos. No ejecutar SQL de respaldos ni restauraciones como preparación sobre las bases conservadas.

## 7. Desarrollo local

Normal:

```powershell
cd C:\dev\personal\prisma-crm
.\private\run-dev.ps1
```

Demo:

```powershell
.\private\run-demo.ps1
```

URLs de desarrollo local:

- Frontend/UI: `http://localhost:5173`.
- Backend/API: `http://127.0.0.1:3001`.

Para login y validación visual del frontend usar `localhost`.

Evitar `http://127.0.0.1:5173` para el frontend porque puede provocar rechazo por Origin/CORS.

No cambiar puertos silenciosamente si `5173` está ocupado: identificar el proceso y acordar un puerto alternativo si es necesario. En ese caso, usar `localhost` con el puerto explícitamente elegido y verificado.

### Validación visual de frontend con Codex

#### A. Aplicación obligatoria

Aplicar este protocolo en trabajos de frontend, UX/UI, responsive, componentes interactivos y cualquier validación que requiera navegador. Ajustar las comprobaciones al alcance autorizado; una tarea exclusivamente documental no requiere iniciar servicios ni abrir el navegador.

#### B. Identificar el entorno

Determinar dónde se ejecutan el servidor y el navegador: equipo del propietario, sandbox, contenedor o entorno remoto. No asumir que comparten el mismo `localhost`. Distinguir fallas de conexión (servidor inaccesible), configuración del entorno (interfaz, puerto, resolución o aislamiento) y errores reales de la aplicación. Registrar evidencia antes de atribuir una causa.

#### C. Iniciar y verificar el servidor

1. Elegir el entorno sintético más pequeño que acredite el escenario. Si requiere MySQL, acreditar el destino descartable según §6 y sus permisos antes de usarlo.
2. Verificar proceso, dirección y puerto de cada servicio. Reutilizar servicios y pestañas válidos. Ante un conflicto, identificar el proceso y su pertenencia al laboratorio antes de un apagado controlado. Mantener intactos los procesos ajenos y acordar cualquier cambio de puerto que afecte la prueba.
3. Iniciar exclusivamente los servicios necesarios. Para fixtures aislados basta Vite. Resolver localmente fallas del launcher y de las credenciales sintéticas, mantener compatibilidad con Windows PowerShell 5.1 cuando corresponda y mantener las credenciales fuera del repositorio y de la evidencia.
4. Verificar por HTTP la URL exacta y el contenido esperado. Un `200` del fallback de la SPA por sí solo no acredita la página QA. Abrir el navegador integrado, verificar conectividad e iniciar sesión con la cuenta sintética cuando las herramientas lo permitan.
5. Ejecutar la validación autorizada. Pedir intervención del propietario ante un impedimento real de acceso o control, una decisión funcional o una aceptación visual. Cualquier herramienta alternativa requiere autorización expresa.
6. Al terminar, apagar de forma controlada los servicios propios que ya no hagan falta, tras verificar su identidad. Confirmar la salida y el estado de los puertos. Registrar qué servicios se conservaron y las limitaciones efectivas de la prueba.

Ejemplo de diagnóstico en PowerShell (no inicia ni finaliza procesos):

```powershell
$listeners = Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue
$listeners | Select-Object LocalAddress, LocalPort, OwningProcess
$listeners | ForEach-Object { Get-Process -Id $_.OwningProcess }
```

Si el fixture requiere solo Vite y no hay un servidor válido, iniciarlo desde la raíz del repositorio:

```powershell
npx vite --host 127.0.0.1 --port 5173 --strictPort
```

En otra terminal, comprobar la URL que se utilizará en el navegador; para Estadísticas QA:

```powershell
$qaUrl = 'http://localhost:5173/tests/browser/statistics.html'
$response = Invoke-WebRequest -Uri $qaUrl -UseBasicParsing -TimeoutSec 5
$response.StatusCode
$response.Content
```

`localhost` puede resolver a IPv4 (`127.0.0.1`) o IPv6 (`::1`). Ante una falla, contrastar la dirección efectiva con la interfaz de escucha y probar HTTP contra la dirección explícita para diagnosticar. Ese diagnóstico no autoriza cambiar el origen de login: para la aplicación real se mantiene `localhost` por la configuración de Origin/CORS existente. Si las herramientas de diagnóstico no están disponibles, registrar la limitación.

#### D. Elegir el entorno de prueba

**QA visual sintética:** Estadísticas dispone de `http://localhost:5173/tests/browser/statistics.html`, con fixtures sintéticos y solicitudes interceptadas. No requiere MySQL ni backend operativo. Para otros módulos, identificar primero en el repositorio si existe una página QA apropiada; no inventar rutas. No usar datos personales ni información financiera real en fixtures o demostraciones.

**Aplicación con backend real:** usar un launcher acreditado para el laboratorio sintético y respetar las reglas de DB de este workflow. Registrar el entorno y qué dependencias participaron en cada prueba.

#### E. Elegir el navegador de Codex

Usar el navegador integrado según C y verificar su conectividad antes de comenzar la prueba visual. Que la terminal acceda no demuestra que el navegador integrado pueda hacerlo. Si falla, registrar el bloqueo y detenerse; una posible separación entre entornos es una hipótesis, no un defecto confirmado de la aplicación.

No repetir intentos idénticos sin nueva evidencia o un cambio justificado de las condiciones de conexión. No modificar firewall, CORS, políticas de seguridad, credenciales ni configuraciones globales para forzar acceso. Respetar los bloqueos de las herramientas de navegador; no eludirlos.

#### F. Ejecutar la validación visual

Según el alcance de la tarea, comprobar y registrar:

- Escritorio, tablet y móvil, con dimensiones del viewport y distribución responsive; revisar desbordamientos y contenido recortado.
- Navegación, botones, controles y componentes interactivos; cambio de período cuando corresponda.
- Estados de carga, error, vacío y datos parciales, incluida la carga de gráficos cuando existan.
- Consola JavaScript y solicitudes fallidas, si las herramientas permiten inspeccionarlas; indicar si no se pudieron revisar.
- Contraste, navegación por teclado, foco visible, nombres y estados accesibles, y preferencia de movimiento reducido. Una revisión básica no equivale a una auditoría completa ni a una prueba con lector de pantalla.
- Zoom real al 200 % cuando corresponda, con el porcentaje verificado en el navegador. La reducción del viewport solo acredita una prueba responsive. Registrar cualquier control de zoom que la herramienta no permita verificar.

#### G. Manejar bloqueos y reproducir manualmente

Si el navegador integrado no conecta o no permite control real:

1. Registrar la URL, entorno del servidor/navegador, respuesta HTTP y error observado; separar la causa conocida de las hipótesis.
2. Detenerse, sin reintentos improvisados, cambios de herramienta ni pruebas adicionales no solicitadas.
3. Enumerar las verificaciones visuales pendientes. Una reproducción en Chrome/Edge, Computer Use externo o un diagnóstico alternativo requieren autorización expresa; no ejecutarlos como fallback.

Si se autoriza una reproducción manual alternativa, indicar servicio, URL verificada, escenario, acciones y resultado esperado. Consultar los escenarios existentes en el fixture antes de indicar parámetros. Para integración real, usar el inicio normal y la ruta real del módulo, sin sustituirla por la página QA.

Nunca declarar una validación visual exitosa si no se ejecutó. Un servidor que responde HTTP o una suite automatizada aprobada no acreditan una inspección visual.

#### H. Informe de cierre

Distinguir expresamente las validaciones automatizadas aprobadas, las pruebas visuales efectivamente realizadas (entorno, tamaños y escenarios), las pendientes por limitaciones del entorno y los problemas reales detectados en la aplicación. No presentar una hipótesis de conectividad como un defecto confirmado del producto.

## 8. Cambios de DB

Fuente operativa única y lectura obligatoria antes de preparar o ejecutar migraciones productivas: [PRODUCTION_MIGRATIONS](PRODUCTION_MIGRATIONS.md). Define responsabilidades, selección de herramienta, destino, respaldo, ejecución, registro y recuperación; incluye el procedimiento histórico y cierre productivo de 021 del 18/11/2026. La lista siguiente resume el orden del trabajo, no sustituye ese procedimiento ni otorga autorización.

Para toda iteración que requiera esquema:

1. diseñar primero;
2. usar una migración nueva;
3. probar sobre un destino descartable acreditado según la sección 6;
4. revisar reintentos/idempotencia cuando aplique;
5. prueba local sobre `prisma_dev` solo como migración controlada, nunca como suite destructiva;
6. backup de producción;
7. preflight de producción;
8. aplicar migración productiva manualmente;
9. verificar datos;
10. registrar migración;
11. recién entonces desplegar código si el orden es compatible.

Si la migración no es backward-compatible, definir explícitamente el orden seguro antes de tocar producción.

## 9. Git

Codex puede inspeccionar Git siempre. El propietario conserva el control de
`git add`, stage, commits, push, integración y despliegue. Una autorización expresa
de la iteración puede habilitar operaciones locales concretas; no se infiere de
la autonomía para editar archivos o validar. PWA-3B.3 deja todos los cambios sin
stage ni commit y no crea ramas. Ante cambios inesperados en el working tree,
preservarlos y detenerse para informar. Conventional Commits exclusivamente en inglés.

Nunca hacer por defecto:

- `git push origin main`;
- force push;
- reset destructivo;
- rebase destructivo;
- cambios de configuración Git.

### Higiene de ramas y worktrees

Tras la integración, el despliegue cuando corresponda y la aceptación, revisar las ramas de trabajo locales y remotas. Registrar el SHA de cada referencia y comprobar si es ancestro de la rama integrada. Si hay commits exclusivos, contrastar parches y contenido posterior para establecer qué se incorporó y qué debe conservarse.

Antes de proponer un retiro, comprobar PR y otras dependencias, referencias documentales u operativas, worktrees asociados y cambios sin publicar. Si hay historial exclusivo o evidencia necesaria, acordar una referencia durable verificable antes de retirar la rama. Con autorización expresa del propietario, eliminar únicamente las referencias y worktrees aprobados mediante las operaciones normales de Git. Detenerse si Git rechaza el retiro y registrar las referencias retiradas y conservadas.

## 10. Deploy productivo

Para separar los orígenes aplicar además el [corte y reversión F2](iterations/2026-12-pwa-6b3-f2.md).

SiteGround SG-2027 está vinculado a GitHub `main`. El propietario integra y despliega manualmente desde esa rama tras confirmar la CI aprobada del SHA exacto en `main`. Por política permanente del propietario, todos sus proyectos mantienen el autodeploy deshabilitado. Cada despliegue es manual y requiere autorización independiente después de aprobar la CI del SHA integrado. [Última evidencia](PROJECT_STATE.md)

1. Aislar el cambio y revisar alcance, validaciones según riesgo, compatibilidad y recuperación.
2. Con autorización, el propietario publica la rama candidata y confirma su CI. Luego integra en `main` y confirma la CI del SHA integrado.
3. Resolver preflight y migraciones selectivas cuando correspondan, con autorización independiente y el [procedimiento de esquema](PRODUCTION_MIGRATIONS.md).
4. El propietario selecciona **Guardar y desplegar** en el proyecto existente y acredita el SHA, el estado COMPLETADO y la salida 0.
5. Ejecutar el smoke proporcional al cambio, registrar alcance y resultado, y actualizar el estado documental. La validación de escritura se acredita por separado.

### Comportamiento comprobado — PWA-1B.1, 18/11/2026

Las consultas Git/Actions y las comprobaciones del propietario en SiteGround y
el CRM acreditaron lo siguiente para la configuración histórica de ese corte:

- SiteGround está vinculado a `main`; los pushes de otras ramas no provocaron
  despliegues. Un commit o merge exclusivamente local no inicia builds productivos.
- GitHub Actions y SiteGround funcionan independientemente. CI aprobada no
  demuestra un despliegue y no se acreditó que Actions bloquee al hosting.
- El propietario pausó y reanudó el despliegue automático sin detener el CRM.
  Reanudar no inició un build en la comprobación realizada; el push posterior
  a `main` sí inició uno. No asumir que reanudar procesa pushes anteriores ni
  que pausar cancela builds que ya estén en curso.
- El build de `98b0d1f66f61e86f1643449ffd4887ca5e079598` se acreditó mediante
  SHA, estado COMPLETADO y salida 0, según el propietario; la aceptación funcional
  se comprobó aparte. Evidencia de cierre en [PWA-1B.1](iterations/2026-11-pwa-1b1.md).
- El proceso observado elimina `package-lock.json` antes de ejecutar
  `npm install`; CI utiliza `npm ci`. El hosting puede resolver versiones distintas
  de las validadas, incluidas dependencias transitivas. El riesgo residual fue
  evaluado y aceptado; no está solucionado. Reconstruir un SHA anterior tampoco
  garantiza recuperar las dependencias de su build original.

Estos comportamientos describen la configuración comprobada, no una garantía
permanente del proveedor. Revalidarlos ante cambios de hosting, rama vinculada,
instalación o configuración de despliegue; no repetir la investigación completa
en cada publicación sin un cambio o riesgo concreto.

### Procedimiento proporcional al riesgo

Clasificar por el impacto real; un diff pequeño de autenticación o dinero puede
ser crítico. Conservar evidencia válida y evitar repetir pruebas ya aprobadas
cuando no cambió el contenido ni apareció un riesgo nuevo.

| Tipo de cambio | Controles específicos |
| --- | --- |
| Documentación o presentación acotada | Revisar diff, alcance y presentación según corresponda. Usar el flujo de aprobación y CI aplicable a la publicación. |
| Cambio funcional | Ejecutar validaciones pertinentes de la sección 5 y smoke del recorrido afectado. Revisar compatibilidad y recuperación. |
| Autenticación, autorización, dinero, esquema o recuperación compleja | Acordar ventana, responsables y evidencia. Validar invariantes críticos y definir cómo recuperar código y datos antes de desplegar. |

Ante un fallo o resultado ambiguo, detener publicaciones adicionales y diagnosticar. La CI automática y el hosting son mecanismos independientes. Las operaciones de esquema se rigen por [migraciones productivas](PRODUCTION_MIGRATIONS.md).

## 11. Cierre operativo y recuperación

Mantener el build estándar de SiteGround teniendo presente la limitación de
instalación sin el lockfile versionado descrita en la sección 10. No presumir
reproducibilidad exacta ni capacidad de cambiar el proceso interno sin evidencia.

Tras cada iteración, hacer un cierre proporcional y pequeño. Conservar evidencias necesarias antes de retirar originales, residuos o worktrees secundarios. No usar opciones `--force` salvo excepción expresamente autorizada, limitada a un objeto y con su identidad/contenido verificados y evidencia registrada. El propietario conserva ramas y commits según su necesidad.

Mantener backups recuperables de base y recursos/configuración persistente que sean necesarios para volver a operar. Verificar restauración en un entorno aislado y custodiar por separado los medios de recuperación. Nunca registrar secretos ni valores de configuración. Conservar el build vigente y el anterior mientras sean compatibles con el esquema/datos y suficientes para recuperación; retirar anteriores únicamente después de verificar esa compatibilidad y preservar evidencia necesaria. La recuperación de código requiere autorización, rebuild y tratamiento de intenciones pendientes. [Recuperación de esquema y datos](PRODUCTION_MIGRATIONS.md#código-y-db-son-recuperaciones-distintas)

Al integrar migraciones, coordinar la numeración contra `server/migrations/` y el inventario productivo vigente; el preflight y la CI deben detectar huecos, duplicados y alteraciones de DDL histórico. Mantener un checklist de nombres de variables de entorno y estado (presente/configurado/pendiente), sin valores ni secretos.

Agrupar operaciones seguras en bloques homogéneos pequeños. Si el sandbox impide una operación, informar ruta y causa y ofrecer pasos manuales acotados; no escalar ni insistir cuando el alcance lo prohíbe. Evitar controles redundantes y no bloquear funcionalidad por mantenimiento no crítico.

## 12. Cierre de iteración

Actualizar únicamente lo necesario:

- `docs/PROJECT_STATE.md` → estado actual.
- `docs/ROADMAP.md` → prioridad siguiente.
- `docs/DECISIONS.md` → reglas estables aprobadas.
- `docs/ARCHITECTURE.md` → solo ante cambios de arquitectura.
- documento de iteración → estado, evidencia y límites.

Registrar por separado los estados propuesto, aprobado, implementado, probado, integrado y desplegado, indicando la fuente de evidencia. No repetir verificaciones acreditadas si no cambió el contenido ni apareció un riesgo nuevo. El cierre documental no integra, publica ni despliega.

## 13. SiteGround / inodos

SiteGround SG-2027 está vinculado a GitHub `main`; el despliegue sigue siendo manual tras CI aprobada del SHA integrado. AEOS 1.1.0 establece el autodeploy permanentemente deshabilitado sin reconfirmación rutinaria. La política por sí sola no acredita la configuración del proveedor. Ante evidencia contradictoria, detener la operación afectada e informar. Para el portal aplicar también la [transición y recuperación de 6B.1](iterations/2026-12-pwa-6b1-portal-infrastructure.md). Para controlar inodos, revisar builds en los registros de Node.js y aplicar la política de retención y compatibilidad de la sección 11.

## 14. Publicaciones coordinadas CRM ↔ MCP ↔ ChatGPT (lección 10.2)

Este control aplica cuando una iteración incorpora o modifica herramientas MCP. No confundir los estados: **implementado** (código), **probado** (QA identificada), **desplegado CRM**, **desplegado Worker/Site**, **actualizado catálogo del complemento en ChatGPT** y **validado en consulta real**. Un commit de GitHub y un despliegue `succeeded` por sí solos no acreditan los últimos pasos.

1. **Antes de producción:** registrar commit exacto de CRM y MCP, esquema/migraciones necesarias, resultados de QA disponibles, compatibilidad, backup y vía de recuperación. No repetir pruebas concluidas sin nuevo riesgo técnico. Si existen migraciones, aplicar las reglas de la sección 8 y verificar `schema_migrations` y estructura efectiva; evitar DDL duplicado. Un respaldo anterior a migración no equivale a rollback automático ni a respaldo posterior.
2. **CRM primero si la API lo requiere:** confirmar despliegue SiteGround y lectura sin escrituras imprevistas; distinguir inspección visual de QA productiva de escritura. No usar datos reales para tests destructivos.
3. **Site MCP existente:** en Work/Sites, verificar versión activa, estado y audiencia privada, configuración y versión anterior recuperable. Contrastar las fuentes del repositorio interno del Site con `prisma-site/` del commit GitHub y detenerse ante diferencias no previstas. Los SHA de GitHub y Sites pueden ser distintos. Reutilizar dependencias válidas, respetar lockfile, una compilación por artefacto cuando sea suficiente y publicación privada autorizada. No cambiar secretos, permisos ni otros Sites por conveniencia.
4. **Despliegue:** registrar versión, ID y estado `succeeded`. Verificar que herramientas previas y nuevas estén definidas, sin efectuar escrituras de negocio como smoke test. **Paso explícito adicional: Configuración → Complementos → PRISMA — Análisis de Gestión → Administrar aplicación → Actualizar herramientas.** Si ChatGPT aún ofrece el catálogo anterior, actualizar herramientas y abrir una conversación nueva antes de diagnosticar una falla del Worker; no desplegar otra vez por ese síntoma aislado.
5. **Validación funcional:** utilizar la herramienta MCP nueva y consultas reales de solo lectura. Distinguir respuesta válida con lista vacía/cero de herramienta ausente, `401`, error de transporte o contrato. Para Eventos, ausencia de registros no prueba un fallo ni autoriza inventar eventos.
6. **Recuperación:** si el nuevo Worker está publicado y falla críticamente, evaluar redesplegar la versión anterior _verificada_ del mismo Site, con autorización. Esto usa el entorno vigente; no revierte migraciones ni datos CRM. Registrar si la recuperación fue solamente identificada o efectivamente ensayada.
7. **Cierre:** completar matriz de estados y límites, actualizar `PROJECT_STATE.md` y documento de iteración, y ajustar `ROADMAP.md` si corresponde. El cierre documental en `main` requiere revisión y acción expresa del propietario. Cualquier despliegue sigue el flujo de la sección 10.

Referencia de 10.2: Site privado versión 6, despliegue verificado como `succeeded`, quinta herramienta visible después de «Actualizar herramientas»; consulta `2026-11` exitosa sin eventos.

## 15. Diagnóstico Git: `M` sin diferencias de contenido

Ante un archivo marcado como modificado pero `git diff` vacío, **no ejecutar por defecto** `restore`, `reset`, `checkout`, `add`, `clean`, normalizaciones globales, commits ni cambios de `core.autocrlf`. Primero verificar el archivo específico:

```powershell
$repo = "C:\dev\personal\prisma-crm"
$file = "tests/remaining-skeletons.test.ts"
$full = Join-Path $repo $file
git -C $repo status --short -- $file
git -C $repo ls-files --eol -- $file
git -C $repo ls-files --stage -- $file
git -C $repo ls-files --debug -- $file
git -C $repo diff --exit-code -- $file
git -C $repo diff --cached --exit-code -- $file
git -C $repo hash-object --path="$file" $full
git -C $repo hash-object --no-filters -- $full
(Get-Item -LiteralPath $full).Length
```

Solo cuando **no haya diferencias staged**, el diff de contenido sea `0` y el hash normalizado local coincida con el SHA del índice, valorar refrescar **únicamente esa entrada** del índice (con autorización). En 10.2 funcionó:

```powershell
git -C "C:\dev\personal\prisma-crm" -c core.autocrlf=false update-index -- tests/remaining-skeletons.test.ts
git -C "C:\dev\personal\prisma-crm" status --short
git -C "C:\dev\personal\prisma-crm" diff --cached --exit-code -- tests/remaining-skeletons.test.ts
```

`update-index -- <archivo>` **modifica el índice**, y podría stagear cambios si los hashes no coincidieran: **no es un paso rutinario**. En el incidente confirmado, índice 9548 bytes / archivo 9326 bytes, hash coincidente, `status` limpio tras la operación. La advertencia de conversión LF→CRLF con `core.autocrlf=true` fue una pista, no prueba concluyente de origen; no configurar políticas de EOL a nivel repositorio sin analizar impacto y aprobarlo.

# PWA-6A — Informe local del 04/12/2026

[Contrato aprobado](2026-12-pwa-6-facilitators.md). Implementación local probada con datos sintéticos, pendiente de revisión y aceptación física. Sin integración ni despliegue. Se preservaron los 12 archivos modificados y 12 nuevos recuperados en codex/pwa-6a-facilitator-auth sobre 7d8e7535a7fb3c4c3586113bc66480889080db0a, con índice vacío.

## Operación y decisiones

Accesos PWA administra perfiles, contraseña inicial y restablecimiento por entrega presencial verificada, suspensión, desvinculación y permisos explícitos por actividad. El facilitador accede por /app/facilitadores y puede cambiar su contraseña. Se usa scrypt con un máximo de dos cálculos simultáneos por proceso. La suspensión personal conserva la delegación autorizada. El retiro de asignación la invalida. Los cambios de identidad y la baja del instructor invalidan contextos anteriores.

La migración aditiva 026 incorpora ocho tablas sin altas ni activaciones. Se requieren habilitación explícita, portal habilitado, origen y RP ID configurados según .env.example. SimpleWebAuthn server 14.1.0 y browser 14.0.0 verifican las ceremonias. La administración de participantes mantiene su autorización Google individual independiente.

La terminal privada usa `npm run facilitator:supervise -- <enroll|recover|revoke> <DB_NAME> <UUID_OPERADOR> <UUID_DESTINATARIO> <delegate|ordinary> <UUID_EVIDENCIA>`. La operación exige una terminal privada. El operador acredita por un canal independiente al supervisor y al destinatario, el alcance y el destino, y registra la decisión en la bitácora operativa de acceso restringido con un UUID único. La CLI confirma la acción, la capacidad, los UUID y el nombre y UUID de la instancia. MySQL conserva la acción, el operador declarado, el destinatario, la referencia y `human_confirmation`. El ticket dura cinco minutos y los desafíos dos. Enroll permite agregar llaves. Recover invalida las anteriores. La revisión del propietario invalida sus contextos. La capacidad de delegar exige autorización explícita.

Las sesiones separan pestañas y autoridades. Cada ventana delegada dura hasta 15 minutos con aviso dos minutos antes y límite absoluto de 60 minutos desde la autenticación reforzada. El servidor revalida contexto, actor y actividad bajo bloqueo transaccional. La auditoría comparte la transacción. Ante una respuesta administrativa incierta se consulta la operación sin repetir automáticamente la escritura.

## Evidencia y límites

- Node 24.21.0. Typecheck, build y ESLint aprobados. Focalizadas 86/86. Suite activa 1140 aprobadas, 438 omitidas. El primer descubrimiento incluyó dos archivos históricos ajenos en tmp/a3-db y produjo 12 fallos. Se ejecutó con --exclude "tmp/**" sin modificar esas copias.
- MySQL 8.4.11 aislado con esquema descartable, permisos restringidos y comprobación de instancia. Portal 72, facilitadores 4, identidad 5, educación 14 y OIDC 13 aprobadas. Se corrigió una regresión en la lectura del instructor y se revalidaron portal y facilitadores. Se comprobaron carreras entre login y reset, renovación y revocación, escritura y retiro, consumo y cierre, además de caducidad y reutilización.
- Chrome con Playwright y CTAP2 virtual. Dos llaves, dos facilitadores en pestañas del mismo navegador a 390 × 844, administración, renovación, salida y recuperación. Las respuestas alteradas y la verificación posterior al cierre devolvieron 403. La recuperación invalidó ambas llaves y sesiones. Se ejercitó el servicio de supervisión sin ceremonia humana en terminal.
- Pendientes la prueba física, la aceptación visual y la verificación operativa del procedimiento humano. No se inyectó pérdida de respuesta de COMMIT ni interbloqueo. El bloqueo institucional limita concurrencia. La retención de eventos y contextos vencidos requiere una política operativa. El aviso depende del reloj cliente y el vencimiento lo decide el servidor.

## PWA-6A-R1 — Corrección posterior a revisión independiente

Baseline confirmado en `7d8e7535a7fb3c4c3586113bc66480889080db0a`. El patch original conserva 133.022 bytes y SHA-256 `db5d3ff659d04273a584ab01d5f21582fc99d6529cab7f01e3391a38159140c6`.

### F1 — Autoridad CRM

La revisión del flujo original mostró que la verificación WebAuthn podía emitir un propietario sin pasar por la guarda CRM. El desafío y la sesión reforzada incorporan ahora una huella de la sesión CRM concreta. La guarda vigente acepta sus métodos actuales y la transacción comprueba vigencia, identidad individual cuando corresponde, propósito y prueba WebAuthn. El propietario del portal solo puede operar en su propio contexto. La primera suite aislada aprobó 4/4, incluida la revocación por cierre y el vencimiento de CRM sin modificar las rutas de participantes o del piloto.

### F2 — Recarga y aislamiento

El UUID anterior se perdía en cada recarga. El cliente conserva únicamente el UUID del contexto en `sessionStorage` y reclama su exclusividad mediante Web Locks. Se conserva el acceso personal vigente; se revoca el contexto reforzado al cargar un documento y se vuelve a pedir WebAuthn. Las cookies siguen siendo HttpOnly. Las emisiones se serializan por origen, admiten hasta seis contextos con cookies en un navegador y el vínculo de ceremonia vence a los dos minutos. El cliente requiere Web Locks y almacenamiento de sesión. Pasaron tres casos de la lógica de recarga y copia de contexto, y los casos HTTP de aislamiento, cierre y límite de cookies. Queda pendiente acreditar la duplicación nativa y la ceremonia WebAuthn de R1 en navegador.

### F3 — Escrituras inciertas

El cliente perdía el UUID si caían la respuesta y la consulta. Ahora guarda el UUID y el tipo de operación antes de escribir. El operador puede consultar por el mismo UUID bajo autoridad vigente. Si el resultado sigue abierto, la cancelación explícita graba un evento terminal con el mismo UUID e impide que una escritura posterior llegue a confirmar. Una delegación recuperada cierra su sesión reforzada antes de volver al directorio. El cambio de contraseña puede requerir ingresar con la nueva. Si el primer enrolamiento queda incierto y no hay una llave utilizable, un ticket nuevo con supervisión permite consultar la intención o continuar la ceremonia con el mismo UUID. Pasó la regresión que corta la conexión después del commit, vuelve a perder la respuesta a la consulta y verifica después efecto y evento únicos. También pasó la prueba en la que una cancelación serializada impide confirmar una escritura posterior.

### F4 — Supervisión

La atribución anterior usaba el destinatario para los dos roles. El servicio verifica la elegibilidad institucional de ambos y registra operador declarado, destinatario, acción, método y referencia operativa única. La referencia identifica la comprobación humana en bitácora y el método queda registrado como confirmación humana. Pasaron los casos de supervisión propia y sobre otra identidad sintética, el rechazo de la referencia repetida, y la comparación de la institución y los vínculos antes y después. La ceremonia humana en terminal sigue pendiente.

### Compatibilidad

La inactivación del instructor invalida contextos anteriores. Archivar una actividad cierra el acceso operativo y deja las asignaciones e historial disponibles al CRM; reactivar recupera los permisos personales vigentes, con una nueva ventana para delegación. Los borrados referenciados devuelven 409 y conservan los vínculos. La 026 candidata requiere baseline 021–025 registrado. Si hay DDL parcial sin registro, el runner se detiene. Identificá las tablas presentes y compará su DDL con la candidata antes de cualquier reparación manual; en QA usá un esquema descartable nuevo. Las migraciones aplicadas se preservan. Pasaron el rechazo de esquema parcial, la aplicación limpia y el reintento, y las regresiones de archivo, reactivación, inactivación y borrado referenciado.

### Cierre de validación de R1

- MySQL 8.4.8 en instancia descartable acreditada. 5/5. Se apagó la instancia al terminar.
- Typecheck, build y ESLint aprobados. Suite sin MySQL con `--exclude tmp/**`: 1.143 aprobadas, 439 omitidas. La primera corrida sin permiso de loopback falló con `EACCES`; la corrida autorizada pasó.
- Quedan pendientes la verificación de R1 en navegador con autenticador virtual, el autenticador físico, la validación humana de la CLI, la aceptación visual, la política operativa de retención y la revisión independiente. La persistencia de intenciones es por pestaña y cubre recargas. Cerrar la pestaña elimina el almacenamiento de sesión; el evento del servidor permanece sujeto a retención.

## PWA-6A-R2 — Continuidad y recuperación

Baseline `7d8e7535a7fb3c4c3586113bc66480889080db0a`. Se verificaron el patch R1 de 168.336 bytes y su SHA-256 `0041078096edee05d21d491ae34d21e0d2d1386f2dd11bd924e839c8cc8b87a1`. La intervención se limita a F2 y F3.

### F2 — Pestañas cerradas

Chrome reprodujo con el cliente R1 el rechazo de la séptima apertura aun después de cerrar las seis pestañas. Las cookies HttpOnly seguían vigentes y el límite incluía contextos que ya no tenían una pestaña. Al alcanzar seis, R2 usa huellas de los contextos para reclamar los bloqueos abandonados, revoca los tokens y desafíos presentados y expira sus cookies. Los identificadores que seleccionan la sesión quedan en su pestaña. Los contextos con una pestaña activa conservan su bloqueo y quedan fuera del retiro. Las seis plazas se mantienen. Una reapertura inicia un contexto nuevo y pide ingresar; una recarga conserva la sesión personal vigente y cierra el contexto reforzado. Si una recarga coincide con la toma exclusiva de su contexto durante el retiro, se pide un nuevo ingreso.

### F3 — Recuperación después del cierre

Chrome reprodujo en R1 la pérdida de la referencia tras cerrar la pestaña después de que MySQL confirmara el cambio de contraseña y se cortara la respuesta. El almacenamiento de sesión conservaba el UUID solo durante la recarga. R2 conserva los UUID de referencia por identidad y ámbito en el almacenamiento del origen. La autenticación vigente habilita la recuperación en una pestaña nueva. El servidor deriva el UUID de auditoría de la identidad autenticada, el ámbito y la referencia; la consulta y la cancelación quedan acotadas al espacio de esa autoridad. Una cancelación explícita mantiene la exclusión transaccional con la escritura. Un nuevo ticket supervisado permite recuperar la primera inscripción de llave bajo la identidad acreditada. Borrar los datos del sitio elimina las referencias del navegador; la auditoría del servidor conserva los eventos.

### Verificaciones de R2

- 8 pruebas focalizadas sin MySQL y 5 pruebas focalizadas con MySQL 8.4.8 aislado. Pasaron typecheck, lint, build y `git diff --check`.
- Chrome 158 con Playwright y MySQL acreditado. Pasaron la recarga, la duplicación nativa mediante `chrome.tabs.duplicate`, una apertura con almacenamiento copiado, ocho reaperturas sucesivas, el aislamiento de dos facilitadores, el límite de cookies y el cierre seguido de recarga. También pasó la recuperación del cambio confirmado con respuesta perdida tras cerrar la pestaña. Otra identidad no mostró esa referencia. MySQL conservó un único incremento de revisión y un único evento.
- Chrome registró y verificó una llave CTAP2 virtual, inició una delegación y comprobó su revocación al recargar. Se usó una acreditación supervisada sintética.
- La suite general queda a cargo de CI antes de integrar. Los escenarios de reapertura y ceremonia se ejecutan en instancias separadas para respetar el límite normal de solicitudes. Siguen pendientes la aceptación física de WebAuthn, la validación humana del procedimiento CLI, la aceptación visual definitiva y la política de retención.

## Inventario respecto del baseline

```text
 M .env.example
 M .github/workflows/ci.yml
 M README.md
 M client/EducationAccess.tsx
 M client/portal/main.tsx
 M docs/ARCHITECTURE.md
 M docs/DECISIONS.md
 M docs/PRODUCTION_MIGRATIONS.md
 M docs/PROJECT_STATE.md
 M docs/ROADMAP.md
 M docs/WORKFLOW.md
 M package-lock.json
 M package.json
 M server/app.ts
 M server/configuration-deletion.ts
 M server/identity.ts
 M server/migrate.ts
 M server/offerings.ts
 M server/services.ts
 M tests/ci-db-isolation.test.ts
 M vite.config.ts
?? client/FacilitatorAccess.tsx
?? client/facilitator-access.css
?? client/facilitator-intents.ts
?? client/facilitator-tab.ts
?? server/facilitator-access.ts
?? server/facilitator-accounts.ts
?? server/facilitator-cli.ts
?? server/facilitator-http.ts
?? server/facilitator-policy.ts
?? server/facilitator-store.ts
?? server/facilitator-webauthn.ts
?? server/migrations/026.sql
?? tests/facilitator-db.test.ts
?? tests/facilitator-intents.test.ts
?? tests/facilitator-policy.test.ts
?? tests/facilitator-tab.test.ts
?? docs/iterations/2026-12-pwa-6a-facilitator-auth.md
```


## Cierre de integración R2

Revisión estática independiente de GPT: **APTO para commit, publicación e integración condicionada a CI**. F1–F4 conformes. No se reabrieron hallazgos ni se iniciaron cambios funcionales.

Pendientes aceptados, no aprobados: WebAuthn físico y validación humana de CLI antes de enrolamiento real; compatibilidad de Web Locks en dispositivos objetivo y aceptación visual durante PWA-6B; evaluar continuidad al cerrar y reabrir la PWA durante PWA-6B; definir retención antes de operación sostenida.

La integración exige CI verde tanto para la rama candidata como para el SHA integrado en `main`. Confirmar inmediatamente antes de integrar que SG-2027 mantiene deshabilitado el autodeploy. No desplegar ni activar portal/admisiones. Baseline de entrada: `7d8e7535a7fb3c4c3586113bc66480889080db0a`.

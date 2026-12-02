# N2 — Reconciliación técnica de recibos

## Dictamen al 01/12/2026

N2 está integrada y desplegada en producción según el propietario. El diseño institucional R5 fue aprobado el 30/11/2026 y la implementación está cerrada. El cierre documental de esta intervención corresponde al 01/12/2026. La primera emisión legítima, numeración, histórico y exportación quedan pendientes de observación; la QA residual sigue abierta según este informe. Los hechos de integración, CI y despliegue proceden del handoff del propietario y no fueron consultados independientemente por Codex en este cierre.

## Procedencia y reconciliación

Rama `codex/n2-receipts`, HEAD y baseline `e33c08574061d59436882d90d8764733941c93a6`. Se incorporó el delta entre el ancestro `9701c0b7b5cead60429f2a147ef2bae3f26a52ff` y R6.1 `dcf2fb87a1a105b4383a19848757d81d89b9a0a1` desde los blobs versionados. Incluye los antecedentes `55de583` y `3d8a0c6`. G1 ya formaba parte del baseline desde `25acadc4081abd9734bc834566f0dc29e8ab7074`.

Se reconciliaron seis solapamientos de texto en CI, su inventario de suites, README, el cliente HTTP, el formulario de pagos y las rutas. El alta usa la intención G1 con su referencia, timeout y recuperación. Edición y eliminación conservan las guardas y los controles de R6.1. La matriz de CI incluye las diez suites MySQL, con una instancia acreditada por suite.

## G2 y G3

- El mismo motivo normalizado participa en la huella y queda persistido en la evidencia de edición, eliminación de pago y baja de inscripción. La operación comparte transacción con el cambio financiero y la desvinculación.
- La autoridad proviene del middleware. G1 y N2 revalidan la sesión y el propietario bajo lock dentro de la transacción. El replay vuelve a exigir autoridad vigente. Una sesión compartida nueva puede recuperar una corrección de la misma instalación.
- El identificador reservado `shared-admin` cabe en el campo ASCII de 024 y pertenece a un dominio distinto de los UUID individuales. El tipo queda explícito en la evidencia nueva. El autor del recibo y las operaciones individuales preexistentes conservan sus valores históricos. El replay de registros anteriores no completa motivos faltantes.
- D4.1, aprobada por el propietario e implementada en la revisión R1, habilita también la emisión, consulta, historial, anulación, sustitución y recuperación con autoridad compartida. El actor administrativo se audita como `shared-admin`. El receptor conserva su atribución en el snapshot y el módulo educativo mantiene su autorización individual. La recuperación de recibos usa los contratos existentes.

## Migraciones y entorno

Producción según el propietario al 01/12/2026: 001–025 aplicadas y registradas; 024 se aplicó después de 025. El runner conserva el preflight y la inspección. Se materializaron los bytes LF del blob 025 en N2 porque el checkout inicial usaba CRLF. El contenido Git de 025 es idéntico al baseline.

| Archivo | SHA-256                                                            |
| ------- | ------------------------------------------------------------------ |
| 024.sql | `A0D053E1C43BE985415BEC64069284472F1B88BDABA2AD34BCD633376CBA381C` |
| 025.sql | `12131C7FD572B6D181842CE151B25D7D2F32F236B07831E0E61DFC5D73556F42` |

## Verificación previa al cierre R5

- Antes de la corrección fallaron tres regresiones MySQL focalizadas. Después, la suite completa de recibos aprobó 23/23 y G1 aprobó 12/12. Se usaron instancias nuevas MySQL 8.4.11 en loopback con directorios y puertos propios, UUID y marcador por instancia, usuario restringido al esquema y guardas del proyecto. Las instancias se apagaron. El primer arranque de preparación se descartó antes de ejecutar pruebas.
- G1 cubre alta por intención, replay histórico, cancelación terminal, recuperación con cambio o invalidación de sesión y rollback. R6.1 cubre emisión, snapshot, consulta histórica, anulación, sustitución, concurrencia, desvinculación y rollback por falla de auditoría.
- Las regresiones nuevas cubren el motivo de las tres correcciones, la atribución compartida e individual, la consulta educativa denegada, el conflicto entre principales, el replay histórico sin reescritura y la recuperación en memoria.
- `npm run typecheck`, `npm run lint`, `npm run build` y `git diff --check` finalizaron con código 0. Rollup informó dos advertencias de anotaciones en Zod.
- `npm run test:unit` aprobó 1.089 pruebas y omitió 426, en 86 archivos aprobados y 19 omitidos. Las integraciones financieras se ejecutaron por separado. El resto de las suites MySQL y la CI remota no se ejecutaron en esta intervención.
- El inventario del patch corresponde al delta acumulado frente a HEAD. La entrega privada incluye su hash y la comprobación de reaplicación.

## Delta D4.1

El ajuste afecta `server/receipt-http.ts`, `server/receipt-authority.ts`, `client/Auth.tsx`, `client/PaymentReceiptActions.tsx`, `client/ReceiptCorrections.tsx`, `client/ReceiptRecovery.tsx` y `tests/payment-receipts-db.test.ts`. La documentación afectada incluye README, Arquitectura, Decisiones y este informe. El inventario acumulativo conserva 54 archivos.

D4.1 aprobó 6 pruebas MySQL focalizadas en una instancia descartable acreditada de MySQL 8.4.11 y 11 pruebas focalizadas de cliente y recuperación en 3 archivos. La suite MySQL dejó 18 casos fuera del filtro. Las comprobaciones del delta fueron typecheck y `git diff --check`.

## G4 y recorrido de migraciones

D5 aprobada e implementada en R2. Antes de enviar, el cliente reserva el UUID con la autoridad efectiva y lo guarda localmente. El navegador persiste el UUID y un marcador fijo. La consulta devuelve confirmación con número cuando corresponde, cancelación terminal o ausencia de resultado acreditado. La recuperación no reenvía la escritura. Otra autoridad no puede resolver ni cancelar la reserva. La cancelación explícita comparte el bloqueo de personas con la escritura y el resultado confirmado prevalece si llegó primero.

La reserva ocupa una fila del journal 024. Solo esa fila puede pasar de pendiente a confirmada o cancelada. Los registros históricos conservan huella, actor y evidencia. Las correcciones con clave quedan registradas aunque cambien las referencias de recibos antes de llegar al servidor. Se conservaron los bytes de 024 y 025.

Se aplicó 023 y luego 025 en el laboratorio usando el runner con un directorio temporal que contenía exclusivamente 025. Después se provocó DDL parcial sintético de 024, se comprobó que el preflight lo rechazaba y se aplicó 024 con el runner normal. Se verificaron los tres triggers, el registro único, la inspección de 025 y la conservación del registro G1 sintético y su fecha de migración.

El delta toca `server/payment-receipts.ts`, `server/receipt-http.ts`, `server/receipt-financial-guard.ts`, `client/PaymentReceiptActions.tsx`, `client/ReceiptCorrections.tsx`, `client/ReceiptRecovery.tsx`, `client/payment-receipt-attempts.ts`, el nuevo `client/receipt-operation-recovery.ts` y los tests y fixtures de recibos. Se actualizaron README, Arquitectura, Decisiones, Roadmap, Workflow, Migraciones Productivas y este informe.

Typecheck, lint y `git diff --check` finalizaron con código 0. Pasaron 6 casos MySQL focalizados de 27. Se repitió únicamente el caso HTTP ampliado para la sustitución reservada y pasó 1/1. Las cuatro suites unitarias focalizadas aprobaron 16 casos. Tras agregar la comprobación de almacenamiento, su archivo aprobó 6/6, para un total de 17 casos focalizados distintos.

## G4.1 — admisión de escrituras

Mientras haya UUID pendientes en este navegador, la interfaz advierte y bloquea el inicio de nuevas escrituras de recibos, edición o eliminación de pagos y bajas de inscripción alcanzadas. Como la referencia es opaca, el bloqueo cubre todas las personas y autoridades del navegador. La consulta y la recuperación siguen disponibles. El panel se sincroniza entre pestañas y la admisión relee el almacenamiento en cada intento. Web Locks serializa la admisión entre pestañas cuando está disponible. Sin ese API, se relee el almacenamiento antes del envío y tras reservar, sin exclusión atómica entre pestañas. El cambio no agrega datos persistidos ni borra referencias por cambio de sesión.

G4.1 se verificó con typecheck, `git diff --check` y 6/6 pruebas focalizadas de cliente. El caso de recuperación comprueba el bloqueo con referencias persistentes bajo otra autoridad y la reapertura de escrituras al resolver todos los intentos.

## Validación final — OBERON-CODEX-06, 30/11/2026

- **Git.** Rama codex/n2-receipts, HEAD e33c08574061d59436882d90d8764733941c93a6, índice vacío. El patch R5 (SHA-256 d0a31803ef95c695bbf27defde109c08149622c420f5fcf3bb8d714a75a67aa2) comprobó en sentido inverso antes del cierre. Su inventario coincide con el delta acumulado. El patch final agrega únicamente el cierre documental. El blob y la huella de 025 coinciden con el baseline pese a la marca local de Git asociada al tratamiento de finales de línea.
- **Automatizada.** Typecheck, lint, test:unit, build y diff-check, todos con salida 0. Vitest 4.1.11 informó 1.094 aprobadas y 430 omitidas, con 87 archivos aprobados y 19 omitidos. Build con dos advertencias conocidas de Rollup en Zod. R3 cambió la admisión y recuperación del cliente. R4 agregó composición, exportación y resolución de recursos. R5 solo ajustó el dibujo en receipt-layout.ts y el informe. Las pruebas finales cubren la admisión, recuperación y contratos de exportación y recursos. Los ajustes visuales se cotejaron con la aceptación del propietario y el artefacto institucional R5. Desde R2 se conservaron 024, 025 y el runner. Se reutilizó la acreditación MySQL y del recorrido 023 → 025 → 024. La matriz completa queda para CI.
- **Navegador integrado, fixture sintético.** Se reutilizó Vite en localhost:5173. La evidencia previa acredita el layout adaptable de Cobros en nueve anchos (300 a 1440 px), densidad, alineación y ausencia de scroll horizontal en esos casos. En el cierre, Enter abrió la consulta por número, Tab y Shift+Tab recorrieron Ampliar recibo y Cerrar, y Escape cerró el visor. Si se abrió con Enter desde el campo, el foco volvió al campo. Si se abrió activando Consultar con teclado y se cerró tras usar el menú PNG, el foco quedó en BODY. Queda como observación de teclado. El navegador integrado mantuvo ancho 1214 px y DPR 0,90 con el atajo de zoom. El 200 % real quedó sin acreditar.
- **Recuperación en el navegador.** Con uncertain-correction, la corrección sintética de $12.000,50 a $13.000,50 perdió la respuesta y bloqueó otras correcciones. Tras cerrar los diálogos, Verificar operación consultó el resultado, confirmó y desbloqueó Editar. El acumulado fue $21.100,50 y el saldo $8.899,50. El fixture integra la interfaz completa con API sintética. El backend real tiene acreditación MySQL previa y quedó fuera de esta prueba de navegador; no había un backend de QA en el puerto 3001.
- **Exportación.** El PNG institucional R5 original y los dos PNG descargados del recibo sintético 44 tienen 1748 × 2480 px y metadatos pHYs de 11.811 píxeles por metro en ambos ejes (≈300 dpi). El PDF institucional tiene una página y el del 44 tiene dos, cada una de 419,528 × 595,276 pt (148 × 210 mm, A5 vertical) con una imagen de 1748 × 2480 px por página. El menú PNG ofreció ambas hojas y se descargaron por separado. En las referencias de diseño originales, los PNG 3 y 6 miden 1758 × 2484 px y el PNG 4 mide 3512 × 2484 px, todos con ≈300 dpi.
- **Imposición e impresión.** La composición renderizada y revisada visualmente confirmó que ambas páginas A5 caben sin escala en un A4 apaisado de 297 × 210 mm, a 0,5 mm y 148,5 mm del borde izquierdo. La app genera páginas A5 individuales. La colocación 2 por hoja corresponde al visor o al controlador. Al activar Imprimir, el control del navegador integrado quedó bloqueado y no se pudo certificar su vista previa. Impresión física sin acreditar. Si se requiere tamaño real en A4, comprobá la capacidad sin bordes y medí las dos páginas impresas. Un controlador con márgenes puede reducirlas o recortarlas.

## Pendientes y riesgos residuales

Recursos originales históricos no equivalen al paquete institucional vigente; la restauración aislada de la base completa y la custodia independiente de medios siguen como controles de continuidad. Quedan el zoom real al 200 %, retorno de foco, recuperación integrada con backend real, impresión física cuando corresponda, `Cache-Control: no-store` y denegación no autorizada. No hay evidencia nueva que permita marcarlos aprobados. La aceptación de R5 cierra el diseño gráfico. El pulido estético menor se difiere a UX/UI. Los importes por actividad quedaron excluidos y Google OAuth administrativo sigue diferido.

La limpieza del almacenamiento local pierde el acceso desde ese navegador a los UUID pendientes. Una reserva cuya respuesta no llega puede quedar registrada sin escritura financiera asociada. Los originales, versiones históricas y copias privadas se conservan con los registros emitidos. [Cierre y procedimiento histórico de 024](../PRODUCTION_MIGRATIONS.md#cierre-de-024-para-n2)

## OBERON-CODEX-08 — cierre documental (01/12/2026)

**Dictamen inicial de Codex: APTO CON OBSERVACIONES para revisión externa.** Este dictamen precede las condiciones de revisión externa. El cierre documental definitivo de OBERON-CODEX-08 se registra tras resolverlas en esta sección. Se reconciliaron los estados documentales con el handoff del propietario y se formalizó la política operativa aprobada en principio. No se repitió la limpieza D2–D6 ni las pruebas funcionales acreditadas.

- **G1/N1.** Integrada y desplegada el 29/11/2026 en `25acadc4081abd9734bc834566f0dc29e8ab7074`; CI 10/10 y smoke productivo de lectura aceptado. Primer cobro legítimo pendiente.
- **N2.** Integrada y desplegada el 01/12/2026 a las 02:14 (Argentina) en `0e1b55ffa22cf1fad34c3daf8200fe4789e50a66`, según el propietario. CI candidata y `main` 11/11; despliegue manual con salida 0; preview institucional R5 aceptada. Primera emisión legítima, numeración, histórico y exportación pendientes de observación.
- **Esquema/recursos.** El propietario informa 001–025 aplicadas y registradas, 024 posterior a 025; respaldo recuperable de SQL pre-024 y recursos institucionales vigentes verificado; copias externas confirmadas. Esto no acredita los originales históricos. Continúan pendientes el modo mantenimiento o solo lectura con drenaje, el cifrado de respaldos y la restauración aislada completa de la base.
- **Limpieza.** D2–D6 concluidas por el propietario: retiro de 11 laboratorios, tres worktrees secundarios y residuos/intermedios; evidencias seleccionadas y 16 patches preservados y verificados; registros sintéticos N1 R1/R2 descartados con autorización; ramas y commits conservados. La excepción puntual de `worktree remove --force` en N2 quedó delimitada por igualdad del objeto Git de 025 en archivo, índice y HEAD. Un worktree principal limpio al cierre previo. En SiteGround se retiró el build antiguo `9701c0b`; permanecen `0e1b55f` y `25acadc`. Autodeploy pausado según el estado anterior; reconfirmar antes de la próxima integración.
- **QA residual.** Zoom real 200 %, retorno de foco, recuperación integrada con backend real, impresión física, no-store y denegación no autorizada quedan pendientes. Las pruebas funcionales acreditadas y la preview aceptada se reutilizan sin repetirlas.
- **Política.** WORKFLOW centraliza cierre operativo, evidencia, limpieza, excepción force, backups/restauración/custodia, coordinación de migraciones, checklist de entorno sin valores, bloques acotados y retención de builds según compatibilidad. No se añadieron controles ejecutables.
- **Continuidad.** PWA-6 Facilitadores sigue pendiente de delimitación y aprobación de alcance; PWA-7 Participantes va después. Issue #14 y decisiones aprobadas se conservan. No iniciar PWA-6 en este cierre.

La fuente de los hechos de GitHub Actions, SiteGround, producción, backups, recursos y mantenimiento es el handoff del propietario; Codex no los verificó independientemente en esta intervención. No se accedió a producción ni a archivos privados externos. El contraste local confirmó rama `main`, HEAD `0e1b55ffa22cf1fad34c3daf8200fe4789e50a66`, árbol limpio antes de editar y sin diferencias staged. Solo cambiaron `AGENTS.md`, `README.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/PRODUCTION_MIGRATIONS.md`, `docs/PROJECT_STATE.md`, `docs/ROADMAP.md`, `docs/WORKFLOW.md` y este informe. El modelo de arquitectura no cambió; su única edición actualiza estado y enlace.

## Inventario definitivo respecto del baseline

27 archivos modificados.

- `.env.example`
- `.github/workflows/ci.yml`
- `README.md`
- `client/App.tsx`
- `client/Auth.tsx`
- `client/Management.tsx`
- `client/People.tsx`
- `client/administrative.css`
- `client/api.ts`
- `client/components.tsx`
- `docs/ARCHITECTURE.md`
- `docs/DECISIONS.md`
- `docs/PRODUCTION_MIGRATIONS.md`
- `docs/PROJECT_STATE.md`
- `docs/ROADMAP.md`
- `docs/WORKFLOW.md`
- `server/auth.ts`
- `server/memberships.ts`
- `server/migrate.ts`
- `server/payment-creation.ts`
- `server/routes.ts`
- `server/scheduling.ts`
- `server/services.ts`
- `tests/ci-db-isolation.test.ts`
- `tests/payment-creation-db.test.ts`
- `tests/payment-intent.test.ts`
- `tests/payments-debtors.test.ts`

39 archivos nuevos.

- `client/PaymentReceiptActions.tsx`
- `client/PaymentReceiptPaper.tsx`
- `client/ReceiptCorrections.tsx`
- `client/ReceiptRecovery.tsx`
- `client/assets/receipt-fonts/OFL.txt`
- `client/assets/receipt-fonts/Poppins-Bold.ttf`
- `client/assets/receipt-fonts/Poppins-ExtraBold.ttf`
- `client/assets/receipt-fonts/Poppins-Medium.ttf`
- `client/assets/receipt-fonts/Poppins-Regular.ttf`
- `client/assets/receipt-fonts/Poppins-SemiBold.ttf`
- `client/payment-receipt-attempts.ts`
- `client/payment-receipt-requests.ts`
- `client/payment-receipts.css`
- `client/receipt-layout.ts`
- `client/receipt-operation-recovery.ts`
- `client/receipt-pdf.ts`
- `client/receipt-png.ts`
- `client/receipt-presentation.ts`
- `client/receipt-print.ts`
- `docs/iterations/2026-11-n2-reconciliation.md`
- `docs/iterations/2026-11-pwa-5b1.md`
- `docs/iterations/2026-11-pwa-5b2.md`
- `server/migrations/024.sql`
- `server/payment-authority.ts`
- `server/payment-receipts.ts`
- `server/receipt-authority.ts`
- `server/receipt-financial-guard.ts`
- `server/receipt-http.ts`
- `server/receipt-preview.ts`
- `server/receipt-resources.ts`
- `shared/payment-receipts.ts`
- `tests/browser/payment-receipts.html`
- `tests/browser/payment-receipts.tsx`
- `tests/payment-receipt-attempts.test.ts`
- `tests/payment-receipt-export.test.ts`
- `tests/payment-receipts-db.test.ts`
- `tests/payment-receipts-r3.test.ts`
- `tests/payment-receipts-ui.test.ts`
- `tests/payment-receipts.test.ts`

## R4 — diseño y exportación de recibos

PWA-5B y PWA-5C comparten una composición A5 vertical de 148 × 210 mm. Los cinco
pesos de Poppins se cargan desde el build, con licencia OFL incluida. El PDF
contiene una imagen por página a 300 dpi. PNG conserva esa densidad en sus
metadatos y ofrece un archivo por hoja. Imprimir usa las mismas hojas en A5,
en un documento propio que espera la decodificación de las imágenes.
La vista ajusta la primera hoja al alto disponible y permite ampliarla. Cada
hoja conserva el estado documental en la composición y tiene descripción
accesible. Las actividades se presentan con sus horarios históricos. El
receptor, la autoridad emisora y las firmas tienen campos distintos.
La etiqueta de pago deriva del saldo registrado en el snapshot de emisión.
Saldo positivo muestra Pago parcial en ámbar, saldo cero muestra Pago total en
verde, saldo negativo muestra Saldo a favor y saldo nulo muestra Obligación
sin definir. Los pagos posteriores no recalculan el recibo.

### Instalación privada de recursos institucionales

1. En SG-2027, elegí una ruta absoluta persistente, fuera del checkout, de la raíz pública y de los directorios rotados por el deploy. Usá, por ejemplo, una carpeta receipt-resources bajo el home privado identificado del servicio. Registrá la ruta real solo en la bitácora privada. Creá una versión inicial, por ejemplo institutional-v1, con logo_prisma.svg, firma_hernan.svg, firma_jesica.svg y manifest.json.
2. Mantené los SVG originales autocontenidos y byte por byte. Cada SVG admite hasta 512.000 bytes. Usá los siguientes SHA-256 de los originales R5 cotejados con las copias del paquete QA:

| Clave | Archivo | SHA-256 |
| --- | --- | --- |
| logo | logo_prisma.svg | 2470dc178599df0edace8e465d98702329f3fcaed9732cef8fa9f848a16daa5b |
| firstSignature | firma_hernan.svg | f42b2ad15983681cf65b29b81227bc9c4cd456ca79265d0c4c82f7e986a24a3a |
| secondSignature | firma_jesica.svg | fab4efa8edc775186c6e909b7cd63f8fa53757646a0378f82f3090e9358daa78 |

3. Prepará el manifiesto en JSON UTF-8 sin BOM, hasta 16.384 bytes y sin claves extra. Campos: profile = institutional, version = nombre de la carpeta (institutional-, minúsculas, números y guiones, hasta 72 caracteres), name (1–35), tagline (0–38), address (0–2 líneas, 1–42 cada una), signatures (dos objetos name de 1–48 y role de 1–26, en orden Hernán y Jésica), files (logo, firstSignature y secondSignature con las huellas anteriores en minúsculas). Confirmá los datos institucionales con el propietario. Calculá SHA-256 del archivo final con sha256sum o Get-FileHash -Algorithm SHA256 y guardalo en minúsculas. El manifiesto de QA corresponde a institutional-qa-v1, SHA-256 f6d9d605d59b1346eb30d5245e9b49a0b0db5d7f7e82352fa821c89b28750ada. La huella productiva se calcula al cerrar su propio manifiesto.
4. El servicio necesita leer los cuatro archivos y atravesar sus directorios padres. Aplicá 0700/0600 si el servicio es el propietario de los archivos. Si hay usuario de despliegue separado, usá grupo dedicado, directorios 0750 y archivos 0640, con la aplicación como lectora. Verificá desde la identidad efectiva de Node con test -x en los directorios y test -r en cada archivo. Limitá la escritura a operadores autorizados. Copiá por un canal privado y no publiques la ruta ni el arte en Git, dist o una raíz estática.
5. Configurá el entorno persistente del proceso Node que usa SG-2027. RECEIPT_PRIVATE_RESOURCES_DIR apunta a la raíz de versiones, RECEIPT_ACTIVE_RESOURCE_VERSION a la carpeta elegida y RECEIPT_ACTIVE_RESOURCE_SHA256 a la huella del manifiesto. Al activar el build, verificá las tres huellas SVG, la del manifiesto y los permisos desde la identidad del servicio. En Cobros, con sesión administrativa, prepará una vista previa de un pago autorizado sin emitir. POST /api/payment-receipts/preview debe devolver el descriptor institucional y las tres piezas como imágenes; verificá su render y Cache-Control: no-store. Si ya existe un recibo institucional autorizado para la comprobación, consultalo con GET /api/payment-receipts/:number y verificá reproduction.available y la versión histórica. Probá desde una sesión sin autorización que el arte no se entrega. El selector activo vacío usa generic-v1 para emisiones nuevas.
6. Conservá por separado la configuración operativa y cada carpeta inmutable en el backup cifrado, con restauración verificada. Al cambiar arte o datos, agregá otra carpeta, volvé a medir sus huellas y activá el nuevo descriptor. Repetí los checks de lectura y vista previa tras el despliegue. Cada recibo usa su versión y huella registradas, aunque cambie la activa. Si la carpeta o un archivo histórico falta, o sus bytes no coinciden, el detalle conserva los datos del recibo e informa reproducción no disponible. Para rehabilitarla, restaurá los mismos bytes. El servicio bloquea la vista previa cuando el paquete activo no está disponible.

### Fixture de revisión en navegador

Desde el worktree de N2, el propietario ejecuta
`npm exec -- vite --host 127.0.0.1 --port 5173 --strictPort` y abre
`http://localhost:5173/tests/browser/payment-receipts.html?density&exports`.
El fixture intercepta las consultas y funciona sin Express ni MySQL. Usá la
consulta por número para revisar 41 (anulado), 42 (vigente), 43 (sustituido,
nombre largo y seis actividades) y 44 (multipágina). Probá también Ampliar
recibo, las descargas y la impresión con papel A5. En el listado, verificá el
ajuste de las filas y la separación de las dos acciones de recibos en escritorio
y móvil.

## R5 — ajuste visual del recibo

Se redujo un punto el nombre de las actividades y se acercó el pie
institucional al resumen, según el espacio disponible. La segunda firma se
amplió de forma proporcional, junto con el nombre y el cargo que incorpora
el SVG original. Las actividades se muestran con sus horarios y la
aclaración de que el listado no asigna importes. La etiqueta conserva el
estado de pago del snapshot histórico.

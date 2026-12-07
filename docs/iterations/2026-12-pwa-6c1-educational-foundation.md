# PWA-6C.1 — Fundamentos educativos

Implementación local sobre `9638d254466451486f42982265a4ffe2f5e37bb2`, pendiente de revisión independiente, integración y despliegue. El módulo se entrega como servicios internos. Las conexiones HTTP y las interfaces corresponden a PWA-6C.2 y PWA-6C.3.

## Decisiones aprobadas

- D1. Retirar elimina visibilidad. Baja lógica conserva identidad y número. Restaurar clase o versión devuelve a borrador. El bloqueo administrativo sobrevive a todas las recuperaciones. Desbloquear exige autoridad individual y deja la clase sin publicación.
- D2. Borradores persistidos en servidor. Se acepta perder cambios aún sin confirmar ante cierre abrupto. La integración futura mantiene el contenido privado fuera del almacenamiento persistente del navegador.
- D3. Recuperación CRM durante cierre operativo, con autoridad reforzada vigente. Lotes acotados y atómicos, con revisión esperada y auditoría del efecto.
- D4. Agrupar autoguardado, omitir cambios idénticos y separar revisión operativa de versión histórica. La referencia de tres segundos corresponde al futuro cliente.
- D5. Fundamentos backend, luego autoría, luego interfaces de moderación/recuperación. Habilitación operativa posterior a validación integral de 6C.

## Persistencia e invariantes

`028.sql` agrega cuatro tablas InnoDB. `learning_classes` tiene UUID, actividad, número único dentro de ella, revisión, borrador JSON, contador de versiones, publicación nullable, baja y bloqueo. `learning_versions` conserva snapshots con clave compuesta clase/versión, referencias externas incluidas. La FK compuesta de publicación impide apuntar a otra clase. Dos triggers rechazan UPDATE y DELETE de snapshots. Las FK preservan actividades y clases con historia. `learning_operations` conserva contexto, hash del comando validado y resultado. `learning_events` atribuye actor, perfil efectivo, actividad y delegación y registra acción, revisión y efecto por clase/operación.

El alta bloquea la actividad y asigna MAX(number)+1 dentro de la transacción. La baja es lógica y conserva ese número. La API interna carece de operaciones de renumeración o eliminación física. La restricción UNIQUE es una defensa adicional. No se exige numeración sin huecos.

El runner exige 027 registrada y ausencia de las cuatro tablas antes de 028. Ante DDL parcial aborta. MySQL confirma DDL implícitamente, por lo que una interrupción requiere inspección manual de tablas, FK y triggers antes de recuperar. El registro del runner se escribe tras completar las sentencias. El DDL previo se conserva. Producción requiere preflight y autorización propios.

## Contrato de contenido

`shared/learning.ts` define formato 1 independiente del editor. Título de hasta 240 caracteres, descripción de hasta 4000, párrafos, encabezados de nivel 1–3, listas de un nivel, segmentos de texto y marcas bold/italic/underline. Los enlaces opcionales pertenecen a segmentos. Los materiales son hasta 50 pares título/URL. Un documento admite 500 bloques, 4000 nodos y 256 KiB UTF-8 de JSON normalizado. Cada segmento admite 20000 caracteres. La estructura fija limita profundidad y rechaza atributos adicionales, HTML estructural y nodos desconocidos. Estos límites técnicos buscan acotar validación, transporte y duración de locks, y son ajustables mediante una revisión explícita del contrato.

URLs absolutas HTTPS de hasta 2048 caracteres, con host con punto, sin credenciales, espacios, controles ni barras inversas. El servidor valida sintaxis sin contactar al destino. El futuro renderer debe producir texto escapado y elementos permitidos, nunca interpretar texto como HTML. La URL no acredita disponibilidad ni permisos del archivo externo.

## Revisiones y checkpoints

Cada mutación usa revisión esperada. Guardar contenido idéntico conserva revisión e historial. El último borrador confirmado siempre permanece en `draft`. Hay checkpoints al crear, publicar, eliminar, restaurar y mediante la operación explícita `checkpoint`. Se omite un checkpoint idéntico al más reciente. Guardar manualmente y autoguardar comparten `save`; el futuro consumidor puede solicitar un checkpoint deliberado al completar una unidad de trabajo.

Restaurar una versión conserva primero el borrador que desplaza y luego registra el contenido restaurado si difiere. Esto preserva ambos contenidos. La revisión operativa también cambia ante transiciones de visibilidad, bloqueo o baja, para que esas transiciones invaliden solicitudes antiguas. El puntero público permanece estable durante edición de borrador. Publicar selecciona la revisión esperada y fija su snapshot. Retiro, baja, bloqueo, desbloqueo y restauración dejan publicación null según D1. La recuperación histórica no garantiza cada estado intermedio de autoguardado. No hay purga automática.

## Autoridad, locks y resultados inciertos

Entrada docente mediante `withActivity`, con identidad efectiva derivada del servidor. Entrada administrativa mediante `atomic(..., false)`, `reinforced` y `privileged`. La excepción false sólo omite exigir portal enabled; conserva lock institucional, revisión de política del contexto cuando existe, época de emergencia, sesión y CRM binding, WebAuthn, capacidades y exclusión de delegación activa. El llamador HTTP futuro deberá construir la autoridad desde sus guardas y cookies. Los servicios no se montan en rutas.

Orden de locks para autoría y mantenimiento individual: institución, política/sesión y autoridad según los guardas existentes, recibo, actividad, clase. Las recuperaciones masivas ordenan actividad e identificador antes de mutar. El lock institucional serializa las transiciones de autoridad, y se conserva hasta commit. La escritura verifica el reloj DB antes y después de persistir recibo y eventos. Si venció durante el trabajo revierte todo. La revocación que obtiene primero el lock impide la escritura posterior; la escritura que obtiene primero el lock se ordena antes de la revocación.

Cada intención usa UUID único global. El recibo liga clase/actividad/revisión/carga normalizada mediante SHA-256 y liga tipo de autoridad, sesión, actor, efectivo y delegación mediante otro digest. UUID con carga diferente produce 409; contexto diferente produce 403. Reintentos idénticos retornan el recibo, con autoridad revalidada. `resolveLearning` concilia sin repetir la mutación. Un fallo de commit queda incierto y exige consultar/reintentar la misma intención. El servicio nunca reintenta automáticamente.

La conciliación queda ligada a la sesión original. Si esa autoridad expira o se revoca, su recibo queda conservado y la recuperación posterior requiere un flujo administrativo autorizado en una entrega futura. El cierre de autoridad no habilita lectura del resultado por otro contexto.

Cada intención nueva, incluso sin cambio, conserva recibo y evento con `changed=false`; evita ambigüedad al conciliar, sin incrementar la revisión ni copiar contenido. El crecimiento de recibos necesita observación operativa, con retención pendiente de política explícita.

`recoverLearning` admite hasta 20 clases, exige una revisión por clase y rechaza IDs repetidos. Un conflicto revierte efectos, snapshots, recibo y eventos de todo el lote. `listLearning` pagina hasta 50 clases e incluye papelera; sólo administración puede consultar todas las actividades. `readLearning` entrega borrador e historial autorizado. Las lecturas de historial completo deberán paginarse al conectar interfaces si el volumen lo requiere.

## Validación local

Resultados del 06/12/2026 en Node 24.21.0, npm 11.19.0 y MySQL 8.4.11. Dependencias existentes reutilizadas por junction del worktree, sin instalación.

| Comprobación                                                                                                                                                                                                                                    | Resultado                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `npm run typecheck`                                                                                                                                                                                                                             | Conforme                                                   |
| `npm run lint`                                                                                                                                                                                                                                  | Conforme                                                   |
| `npm run build`                                                                                                                                                                                                                                 | Conforme, con advertencias Rollup sobre anotaciones de Zod |
| `npm run test:unit -- tests/learning.test.ts tests/facilitator-policy.test.ts tests/facilitator-intents.test.ts tests/portal-static-serving.test.ts tests/education-access.test.ts tests/education-admin.test.ts tests/db-transactions.test.ts` | 88/88, siete archivos                                      |
| `node node_modules/vitest/vitest.mjs run --no-file-parallelism --hookTimeout=60000 tests/learning-db.test.ts`                                                                                                                                   | 12/12 en instancia nueva acreditada                        |
| Mismo comando con `tests/facilitator-db.test.ts`                                                                                                                                                                                                | 7/7 en otra instancia nueva acreditada                     |
| Mismo comando con `tests/education-db.test.ts`                                                                                                                                                                                                  | 14/14 en otra instancia nueva acreditada                   |

Las suites existentes usaron sus propios baselines 026/027 y 023 respectivamente. La suite nueva acredita 027 → 028 y comportamiento de los servicios reutilizados sobre el esquema ampliado. Los ensayos incluyen rollback por autoridad que vence durante una demora sintética de auditoría. El resto de suites y la aceptación física quedan fuera de esta validación focalizada.

MySQL 8.4.11 en instancia independiente, loopback 33581, directorio ASCII nuevo y esquema `prisma_disposable_learning`. Usuario limitado al esquema, UUID y marcador verificados por las guardas en cada conexión. Binlog desactivado sólo en la instancia sintética para permitir triggers con privilegios de esquema. Instancia detenida al terminar.

La suite `tests/learning-db.test.ts` acredita migración parcial/replay, numeración concurrente independiente, recibos concurrentes, conciliación, snapshots y materiales inmutables, revisión obsoleta, no-op, publicación/restauración, bloqueo persistente, aislamiento por actividad/contexto, atribución delegada, lotes atómicos con portal cerrado, autoridad insuficiente/revocada/vencida, rollback al fallar auditoría, inventario paginado y preservación de catálogo. Se utilizan servicios de autorización y catálogo existentes sobre el esquema ampliado. Esto acredita compatibilidad focalizada; la reversión productiva queda pendiente.

Pruebas unitarias de contenido y regresiones de políticas, intenciones, accesos educativos y frontera HTTP del portal. El primer intento HTTP dentro del sandbox falló por EACCES y pasó al ejecutarse con permiso. Los primeros laboratorios fueron detenidos por codificación de ruta y por permisos de triggers con binlog. El primer ensayo de fallo de auditoría usó un protocolo DDL incompatible y fue corregido a query. Esos intentos no se presentan como pruebas aprobadas.

## Revisión y corrección PWA-6C.1-R1

Corrección local pendiente de revisión independiente. En dos instancias MySQL 8.4.11 nuevas y acreditadas, las cuatro regresiones fallaron sobre el servicio original (12/16 aprobadas) y pasaron tras corregirlo (16/16). Se usó el comando de integración anterior con hookTimeout=30000. Typecheck incluido en build y lint conformes. Las unitarias learning y ci-db-isolation pasaron 15/15. Las guardas compartidas conservan su implementación.

- 6C1-001. La matriz omitía learning-db. Se agregó como duodécima integración aislada, con 13 jobs previstos incluyendo verify. El test estático exige inventario, baseline y documentación concordantes. CI remota pendiente.
- 6C1-002. Con versión 1 publicada y borrador editado, restaurar la inexistente 2 creaba su propio destino. Ahora se consulta antes del checkpoint. Se comprueba estado íntegro y ausencia de recibo y evento.
- 6C1-003. Un desbloqueo redundante retiraba la publicación. Ahora sólo modifica el bloqueo. La restricción SQL garantiza publicación nula durante bloqueo real. Un desbloqueo redundante conserva publicación, revisión e historial y registra el no-op.
- 6C1-004. Zod 4.6.6 acepta y conserva ambas capitalizaciones. Dos altas concurrentes con UUID equivalente generaban clases distintas. El contrato educativo normaliza UUID de intención, clase y cursor antes de hashes, consultas y comparación de duplicados. Se verificaron replay, conflicto y aislamiento.
- 6C1-005. Con portal cerrado, CRM base sintético y propietario individual reforzado, una demora de auditoría de 1,5 segundos permitió confirmar tras vencer CRM. La entrada administrativa vuelve a ejecutar reinforced, que verifica sesión, revisiones y CRM binding mediante authorizePayment, antes de devolver el control al commit. El ensayo acredita rollback de clase, recibo y evento. El vencimiento inyectado corresponde a CRM legacy vinculado. La rama identity usa authenticateLockedIdentity con reloj DB.

D3 queda acreditada sólo en el servicio. PWA-6C.3 debe probar el recorrido HTTP completo desde Accesos PWA con portal cerrado, incluyendo obtención y renovación legítimas de WebAuthn individual, CRM binding, límites de host, origen y contexto y rechazo de autoridad vencida, insuficiente o revocada. La frontera y el router actuales pueden impedir ese recorrido.

## Dependencias y riesgos residuales

- PWA-6C.2 debe integrar el esquema con el editor, guardar con revisión e intención estable, resolver incertidumbre y proteger edición mediante R1 antes de admitir cambios. El límite HTTP vigente es 32 KiB y deberá reconciliarse con el contrato antes de exponer contenido mayor.
- PWA-6C.3 debe conectar moderación, checkpoints, historial y recuperación, con entradas por host y autoridad vigentes y confirmación del alcance del lote.
- El lock institucional limita la concurrencia. Se requiere autoguardado agrupado y transacciones breves. Las pruebas presentes comprueban orden funcional, sin constituir campaña de capacidad.
- Los snapshots son inmutables por DB. El servicio mantiene la identidad y número, pero un operador SQL privilegiado puede alterar datos fuera del contrato del servicio.
- La comprobación final de vencimiento define el punto de admisión del efecto dentro de la transacción. El transporte de COMMIT puede terminar después; el lock preserva el orden con revocaciones.
- La habilitación operativa, las pruebas físicas, integración, CI remota, migración y despliegue requieren sus etapas posteriores.

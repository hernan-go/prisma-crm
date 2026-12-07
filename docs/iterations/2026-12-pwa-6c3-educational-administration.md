# PWA-6C.3 — Administración educativa

R1 implementada y probada localmente sobre dc4c2694d294578c7f70c70b605cbd50eded6b27. Pendiente de revisión independiente y aceptación.

## Autoridad y alcance

D12. Accesos PWA usa un contexto de pestaña propio para mantenimiento. La frontera exige despliegue habilitado, host y origen CRM exactos, contexto CRM y sesión identity individual. Sólo las ceremonias de verificación de credenciales existentes y las acciones administrativas educativas admiten cierre institucional. La renovación vuelve a verificar WebAuthn y rota la sesión. El servicio valida vínculo CRM, proof, autoridad institucional, revisión de política y ausencia de delegación activa. Revalida antes del commit.

D13. La consulta administrativa por UUID devuelve hasta 20 efectos con actividad, clase, acción y revisión. Registra al consultante y la referencia en facilitator_events, incluso ante resultado desconocido. La consulta distingue también pendiente, cancelada y desconocida. No otorga ejecución ni cancelación ajenas.

El portal limita la gestión individual a la actividad autorizada y conserva la atribución delegada. CRM ofrece inventario global, bloqueo, desbloqueo y restauración atómica de hasta 20 clases distintas con revisión por ítem y confirmación del alcance. Restaurar conserva identidad, número y bloqueo, y devuelve a borrador. El historial pagina por versión descendente en grupos de 20. La vista previa consulta un snapshot puntual. Crear versión usa el borrador confirmado.

## Conciliación y persistencia

D14–D18 aprobadas e implementadas localmente en R1. En server/learning.ts, el servidor valida y normaliza el comando con los esquemas compartidos antes de calcular SHA-256. Incluye UUID generado por el cliente, acción, alcance, revisión y contenido aplicables, incluido el orden del lote. 029 agrega learning_intents con identidad real y efectiva, delegación, actividades, huellas de titular, contexto y pedido, fechas y vínculo al recibo. No almacena otra copia del cuerpo. Ver el [procedimiento de migración](../PRODUCTION_MIGRATIONS.md).

- D14. Un 409 o un recibo ausente dejan el resultado incierto. El titular puede consultar, recuperar sólo el registro, reintentar el mismo comando o cancelar. Una revisión estrictamente superior bajo bloqueo prueba imposibilidad por monotonía, incluso para un solo ítem de un lote atómico. Ese resultado derivado puede coexistir con un registro PENDING. El editor conserva el texto para comparar.
- D15. learning_operations sigue siendo el recibo único y learning_events conserva los efectos. El servicio nunca cambia el comando registrado. Se conservan las filas sin purga ni reutilización.
- D16. Registrar antes de ejecutar. Repetir el registro es seguro tras perder la respuesta. El servicio exige correspondencia del comando y contexto original al ejecutar. Deniega al ajeno y rechaza el cambio de comando. Cancelar un UUID desconocido no reserva nada.
- D17. Bajo bloqueo institucional y de intención, sólo PENDING admite transición. COMMITTED confirma efecto, recibo y eventos en la misma transacción. CANCELLED excluye toda entrega posterior. Cancelar tras el commit devuelve el resultado. El titular reautenticado puede consultar o cancelar con el comando exacto y autoridad vigente. La huella estable incluye actor, efectivo, modalidad, delegación, revisión de autoridad, época de emergencia y, para facilitadores, actividad y revisión de asignación. La lectura individual por UUID también comprueba titular y actividad. La ejecución sigue ligada al contexto original.
- D18. facilitator-http.ts exige X-Oberon-Learning 2 en escrituras educativas, con 412 para clientes desactualizados. El servicio rechaza ejecución nueva sin registro aun con encabezado. previous() conserva la vinculación original de recibos históricos. El contrato general sigue vigente.

LearningAdmin renueva sin desmontar mantenimiento ni cambiar de titular. La ceremonia devuelve vigencia verificada y proof juntos. Se ignoran controles anteriores a la renovación. App protege la salida mientras hay trabajo incierto. Un rechazo definitivo inicial de registro libera la interfaz. Tras registrar, un rechazo definitivo de primera ejecución requiere acreditar cancelación o resultado. Un rechazo del reintento conserva la incertidumbre. Las intenciones locales viven en memoria. Cierre, vencimiento, revocación o pérdida de la respuesta de renovación seguida de invalidación pueden retirar ese contexto. Conservar el UUID permite inspección D13. Sin el comando exacto no se ofrece cancelación por UUID. No hay recuperación de borradores locales perdidos.

## Costo y límites

Se mantiene el debounce de 3 s, la comparación de contenido y la supresión de reintentos automáticos del mismo borrador. Cada mutación normal agrega una petición, una transacción de registro y una fila persistente, más la transición en la ejecución. El comando viaja dos veces. Con pausas de 3 s, unas 20 ediciones por minuto producen unas 40 solicitudes por editor. Tres editores detrás de una IP pueden agotar las 120/min antes de lecturas, verificaciones y reintentos. No se elevó la cuota. El límite de 288 KiB sin compresión cubre alta, guardado y registro, resolución o cancelación con contenido. El resto conserva 32 KiB.

Medición puntual en loopback con MySQL 8.4.11 descartable. Para 262.150 bytes de comando, registro 7 ms y ejecución 52 ms. Tres solicitudes concurrentes tardaron 16, 20 y 24 ms con 19 ms acumulados de espera InnoDB. No estima capacidad productiva. Vigilar crecimiento, contención y 429.

## Verificación local del 07/12/2026

El parcial acreditó 78 regresiones y ocho integraciones seleccionadas. R1 seleccionó por impacto y volvió a cubrir toda learning-db porque cambió la precondición común de mutación. No sumar ambas campañas.

- Typecheck, build, lint y 68 pruebas en siete archivos aprobados. Persisten advertencias de anotaciones Zod en Rollup.
- 23/23 en learning-db con aislamiento por instancia, UUID, marcador y permisos de esquema. Incluye migración parcial y repetición, HTTP y firma sintética, cierre, revocación, rotación, segundo administrador, historial, atomicidad, carreras en ambos órdenes, rollback inducido en efecto, recibo, evento y transición, y entrega tardía.
- 6C3-001 a 003 corregidos localmente por renovación, identidad estable y distinción de rechazos. 004 verificado en navegador integrado con App, router en memoria, LearningAdmin y LearningMaintenance reales. Transporte y autenticador simulados. La frontera HTTP se prueba por separado.
- Para reproducir, servir con Vite en loopback y abrir http://localhost:5173/tests/browser/learning-maintenance.html desde el navegador integrado. Usar 11111111-1111-4111-8111-111111111111 y verificar. Probar bloqueo y desbloqueo. Enviar ambas clases a papelera y confirmar la selección de dos. Se pierde la respuesta del registro. Intentar Dashboard, comprobar permanencia y UUID, renovar, recuperar registro sin ejecutar y cancelar. Volver a seleccionar y restaurar. Ahora se pierde la respuesta del commit. Renovar y resolver, comprobar ambas revisiones en activas, historial, vista previa, restauración individual y salida a Dashboard.
- Pendientes revisión independiente, QA física de WebAuthn, iOS, IME, zoom y conectividad, revisión visual y aceptación integral de 6C. Sin integración, intervención productiva ni activación.

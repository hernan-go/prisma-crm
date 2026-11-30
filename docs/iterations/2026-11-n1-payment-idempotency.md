# N1.1 — Alta manual de pagos

## Cierre productivo — 29/11/2026

G1 fue aprobada, implementada y probada sobre `9701c0b7b5cead60429f2a147ef2bae3f26a52ff`. El propietario la integró por avance rápido desde `codex/n1-payment-idempotency` y desplegó `25acadc4081abd9734bc834566f0dc29e8ab7074` en SG-2027. El [estado operativo](../PROJECT_STATE.md#n11--g1-desplegada-en-sg-2027-29112026) reúne la evidencia de CI y despliegue. En CI, `verify` registró 1.073 unitarias aprobadas y 403 omitidas, y aprobaron los nueve jobs de integración MySQL.

El propietario aceptó el smoke productivo de lectura. Queda pendiente observar el primer cobro legítimo. Los ensayos de escritura descritos abajo corresponden a QA aislada.

## Alcance y ejecución R1

- [x] Reproducir H2/H3 con pruebas fallidas y H1 en MySQL real antes de corregir.
- [x] H1: resolución persistente, restricción terminal en 025, autorización y UX sin descarte local.
- [x] H2: clasificar por contrato de aplicación; conservar incertidumbre previa.
- [x] H3: separar confirmación financiera, limpieza local y refresco de consultas.
- [x] H4: permitir editar una intención preparada que nunca se envió.
- [x] Cerrar recorridos SQL y ronda final. La reconstrucción del patch se acredita por separado en la entrega privada.

## Contrato y recuperación

`POST /api/payments` exige un UUID aleatorio en `Idempotency-Key`. Una confirmación conserva ID histórico y huella versionada del comando, incluso después de editar o borrar el pago. Dos pagos legítimos iguales usan claves distintas. `GET /api/payments/creation-status` devuelve `confirmed` con ID, `cancelled` o `unconfirmed`; ausencia o consulta ajena no acredita fracaso financiero.

`POST /api/payments/creation-cancellation` requiere el mismo encabezado y `{ "cancel": true }`. Revalida autoridad efectiva dentro de `peopleTransaction`, con el mismo lock de personas que el alta. Si existe una confirmación propia, la devuelve sin modificar el pago; si existe cancelación propia, la devuelve sin escritura adicional. Si no existe, registra cancelación permanente. Un registro ajeno produce `PAYMENT_OPERATION_CONFLICT` sin ID ni datos ajenos. Un alta con clave cancelada propia devuelve `PAYMENT_OPERATION_CANCELLED`, sin escritura financiera. La transacción que gana determina el único resultado terminal.

La clave no es credencial. Las identidades individuales requieren autorización administrativa vigente de la misma identidad. Desde R3, las sesiones legacy vigentes comparten la propiedad de las operaciones legacy de la misma instalación. Revocación y vencimiento se revalidan bajo lock. **Sin registro servidor no hay prueba de propiedad histórica:** la cancelación se atribuye al principal actualmente autorizado. UUID aleatorio, unicidad global y ausencia de exposición reducen el riesgo; no se incorporó un protocolo nuevo de reserva previa. Si se perdió la sesión legacy original, volvé a ingresar con contraseña compartida y usá la referencia conservada.

Usar **Verificar registro** o **Cancelar intento de registro**, con confirmación explícita. Cancelar no elimina, anula ni modifica un pago confirmado. Solo un resultado terminal autorizado permite limpiar la referencia local. Una respuesta perdida o ambigua conserva la misma clave para consulta o replay. Tras recargar no se reconstruye el formulario desde almacenamiento.

Solo `PAYMENT_REJECTED` en el primer envío acredita rechazo concluyente; nunca borra una incertidumbre previa. HTTP genérico, transporte o contenido inesperado no acreditan rechazo. Los conflictos conservan la referencia. Una confirmación financiera permanece confirmada aunque falle limpiar almacenamiento o refrescar consultas: se avisa sin invitar a registrar de nuevo. La referencia residual permite recuperación idempotente. Si el envío nunca comenzó, la intención preparada es editable; no se libera un envío incierto. Cada pestaña conserva referencias independientes.

## Migración y evidencia

025 fue aplicada y registrada en SG-2027. El inventario, la excepción de exclusividad y la preparación futura de 024 se rigen por [Migraciones productivas](../PRODUCTION_MIGRATIONS.md#estado-productivo-al-29112026). Durante R1 se ajustó únicamente 025. El DDL aplicado conserva el estado terminal, el CHECK obligatorio y la retención de ambos estados sin expiración.

Ensayos R1 exclusivamente en MySQL 8.4.11 nuevo, loopback, directorios privados independientes, usuario limitado a un esquema `prisma_disposable_*`, UUID y marcador comprobados por las guardas existentes. Sin bases conservadas. 024 se lee de la copia privada con SHA-256 `A0D053E1C43BE985415BEC64069284472F1B88BDABA2AD34BCD633376CBA381C`; no se cambia R6.1 ni se integra su aplicación. Los servicios se apagan al terminar.

Evidencia histórica N1.1-IMP: 158/158 MySQL financieras/importación, 21/21 focalizadas, 1060 unitarias aprobadas y 396 omitidas, typecheck/lint/build/diff-check aprobados. No se atribuyen esos resultados a R1. R1: 11/11 pruebas de alta/cancelación en cada recorrido 023→025, 023→024→025 y 023→025→024; 34/34 de regresión financiera/importación seleccionadas (124 omitidas por alcance); 20/20 focalizadas de cliente y CI. Ambas carreras mantienen la primera transacción dentro del lock hasta que la competidora solicita GET_LOCK: si gana el alta, ambas recuperan el mismo ID y hay un pago; si gana la cancelación, el alta rechaza sin nuevos pagos. La acreditación de cada destino fue independiente.

La QA manual de R1 documentó O1 y O2. Su cierre está en la QA final de R3.

## Cierre de validación R1

Typecheck, lint, test:unit, build y diff-check aprobados en una ronda final. Unitarias: 1071 aprobadas, 402 omitidas (82 archivos aprobados y 18 omitidos). El build incluye su typecheck propio. Advertencias no bloqueantes de anotaciones Rollup en Zod. Revisión focalizada independiente sin hallazgos importantes; no sustituye revisión externa ni QA manual.

SHA-256 de 025: `12131C7FD572B6D181842CE151B25D7D2F32F236B07831E0E61DFC5D73556F42`. 024 y el patch N1.1-IMP conservan sus huellas originales. Los ensayos fallidos de preparación (representación escapada del CHECK y privilegios de triggers con binlog) se corrigieron antes de los recorridos aprobados; no se otorgaron permisos globales al usuario de pruebas. Las cuatro instancias finales acreditan UUID distintos y fueron apagadas.

## R2 — Recuperación operativa y aviso

En R2, O1 quedó bloqueado por autorización. R3 reemplazó esta decisión de alcance. La contraseña legacy compartida no acredita identidad individual. El soporte interno de reautenticación OIDC no provee un flujo de autorización reforzada disponible para esta operación. Antes de habilitar conciliación excepcional se necesita una autorización individual reciente y verificable, ligada a la intervención y registrada junto con su resultado. Se conserva la referencia ante incertidumbre y siguen vigentes los controles ordinarios de propiedad. No cambia la migración 025.

O2 conserva un aviso accesible fuera del modal cuando la resolución de la intención abierta lo cierra. Distingue cancelación y pago confirmado con ID histórico, conserva la incertidumbre en el modal y devuelve el foco a Registrar pago cuando el control sigue disponible.

## R3 — Autoridad administrativa compartida

El propietario reemplazó la decisión de R2 para O1. Los dos operadores que usan la contraseña compartida constituyen la misma autoridad por instalación. El servidor asigna `legacy/shared-admin` a sus operaciones y revalida la sesión efectiva dentro de la transacción. Esta frontera permite recuperar desde una nueva sesión, repetir con la misma huella o cancelar bajo el lock existente. No se atribuyen intervenciones a personas concretas. Las identidades individuales mantienen su frontera separada, y el UUID sigue siendo una referencia que requiere autorización.

Durante R3, 025 conservó el DDL y permaneció en estado de candidata antes del cierre productivo del 29/11. Los registros sintéticos R1/R2 con propietario por sesión quedan como evidencia en su laboratorio original. R3 se valida en un destino descartable nuevo y no incorpora conversiones ni compatibilidad para esos registros. El acceso compartido implica que cualquiera de sus operadores autorizados puede resolver las operaciones legacy de la instalación.

## Cierre técnico R3 y QA final

O1 y O2 cerrados. La revisión estática diferencial aceptó R3 y la QA final acreditó los tres escenarios legacy en la misma pestaña, contra MySQL descartable con los resultados financieros corroborados mediante SQL:

| Escenario | Evidencia |
| --- | --- |
| O1, pérdida de respuesta y nueva sesión | La respuesta se cortó después de confirmar ARS 37. Tras cerrar sesión y volver a ingresar con contraseña compartida, la misma referencia recuperó el ID histórico 1. Un único movimiento por ARS 37 y saldo de ARS 11.963 antes del pago separado de la prueba visual. |
| Dos referencias simultáneas | La confirmada se resolvió con ID 3 y ARS 11, mientras la segunda siguió pendiente. La segunda se canceló por separado, su alta tardía recibió 409 y no generó un movimiento. |
| O2, avisos y foco | Tras cerrar el modal quedaron avisos distintos y persistentes para confirmación con ID 2 y cancelación sin movimiento. Ambos se expusieron mediante `role="status"` y devolvieron el foco a **Registrar pago**. |

El fixture de dos referencias preparó solicitudes reales concurrentes desde el relay del mismo origen de QA. Acredita resolución independiente y ausencia de duplicación, sin reproducir la generación de dos pendientes desde los controles normales de la interfaz. La QA de identidad individual en navegador se difiere hasta retomar Google OAuth. Se conserva la evidencia automatizada de aislamiento y recuperación de la misma identidad autorizada.

R3 registró 12/12 pruebas MySQL focalizadas, 17/17 de cliente y 1.073 unitarias aprobadas con 403 omitidas. Typecheck, lint, build y diff-check aprobados en R3. El DDL de 025 quedó intacto. Se preservaron la evidencia R1/R2, el checkpoint de recibos y las huellas de los candidatos revisados:

| Artefacto | SHA-256 |
| --- | --- |
| Patch N1.1-IMP | `1BCC616EF0619AA3BBE45F9570771D898DD8A931A616A69B5C866AA720F1CD18` |
| Patch N1.1-R1 | `1746A53326596B563AD23D065225EBB53A4FE1EED6E009677C6B61E3A8FB9FF1` |
| Patch N1.1-R2 | `3C5226979B4B76F7B378782BAD2833DC67572D4A47D6D7C267268F0D9930B4A2` |
| Patch N1.1-R3 | `988490754AAE8A0C10A612E02F34773654473E84F6133E688377C966382BE56C` |
| Migración 025 | `12131C7FD572B6D181842CE151B25D7D2F32F236B07831E0E61DFC5D73556F42` |

El cierre productivo posterior se documenta al inicio de esta iteración.

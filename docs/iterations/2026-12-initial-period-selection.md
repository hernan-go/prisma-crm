# Selección inicial del período

02/12/2026. Baseline de implementación `3a67b01c3ddae7936b5eceb5909f4304ee6122eb`. [Issue #15](https://github.com/hernan-go/prisma-crm/issues/15)

## Cierre productivo

El commit `e389426b85e247eca0c379a0cd86516133c1a83a` se integró por fast-forward y quedó publicado en `main`. CI candidata y CI de main aprobaron 11/11. El propietario informó que ese SHA se desplegó en SG-2027 el 02/12/2026 a las 02:06 según SiteGround, con salida 0 y smoke productivo aceptado. El despliegue fue sin migraciones. [CI #118](https://github.com/hernan-go/prisma-crm/actions/runs/46807769929) · [CI #119](https://github.com/hernan-go/prisma-crm/actions/runs/46811586878)

El alta y la baja con backend real, el catálogo sin vigente o vacío, el cambio de fecha y la selección desde una ficha de Eventos quedaron fuera de la validación integrada documentada. El alta asíncrona y la pérdida de selección en Forms se acreditaron con React y React Query reales y respuestas HTTP sintéticas. Se conserva el alcance de las pruebas focalizadas previas.

## Corrección

El selector usaba la primera fila de un catálogo ordenado por año y mes descendentes. Con un período futuro en primera posición, el CRM lo seleccionaba al iniciar. Ahora el primer catálogo confirmado por montaje se cruza con el mes y año de Córdoba, mediante la conversión ya usada en el Dashboard. Si el vigente está cerrado, se selecciona para lectura. Si falta, el estado queda sin selección. El Dashboard ofrece crear un período cuando el catálogo confirmado está vacío.

El selector conserva las elecciones explícitas durante la navegación, medianoche y refrescos. El ID de un alta puede llegar antes del catálogo actualizado y queda pendiente hasta que el catálogo lo incluye. Cuando el catálogo confirmado pierde el ID seleccionado, el CRM vuelve al estado sin selección. Un nuevo montaje vuelve a resolver el mes institucional. El valor sin selección mantiene deshabilitadas las consultas mensuales que requieren un ID.

## Verificación

La regresión inicial falló con ID futuro 2 en lugar del ID vigente 1. El alcance focalizado cubre el selector compartido, fechas y cambio de año, selección manual, refrescos, reapertura, recarga, el callback de creación y desaparición del seleccionado. El test existente del Dashboard se ajustó para distinguir catálogo vacío de catálogo con períodos sin seleccionar. Forms deshabilita «Aplicar mapeo» si se pierde el período seleccionado, para evitar una vista previa con ID cero.

El laboratorio MySQL temporal usa datadir independiente, esquema descartable, marcador y usuario limitado al esquema. El catálogo sintético ordena enero de 2027, diciembre de 2026 y noviembre de 2026.

Resultado local: 70 pruebas aprobadas en cuatro archivos focalizados, typecheck, lint, build y `git diff --check` aprobados. El build registró las dos advertencias conocidas de anotaciones de Rollup en Zod.

### Navegador integrado

- Con sesión autenticada, el Dashboard seleccionó diciembre cerrado. Enero se pudo elegir manualmente y siguió seleccionado al navegar a Cobros. Noviembre también se pudo elegir. Al recargar Cobros, volvió diciembre cerrado y «Registrar pago» quedó deshabilitado.
- En Configuración, la reapertura real conservó el ID de diciembre tras refrescar el catálogo. El cierre posterior restauró el estado inicial. El formulario de alta se abrió y se canceló.
- El selector se observó en tamaños efectivos de 668 × 992, 853 × 888 y 1422 × 1000 CSS px, sin desbordamiento horizontal del documento en los estados inspeccionados. Al terminar se restauró la vista original.
- Las consultas de programación, resumen y movimientos devolvieron mensajes de error en la UI del laboratorio, cuyo esquema cubre autenticación y períodos. Alta y baja integradas, catálogo sin vigente o vacío, cambio de fecha y selección desde una ficha de Eventos quedaron fuera del recorrido de navegador. Los escenarios de datos controlados mantienen la evidencia automatizada previa.

Dictamen histórico del corte local: **APTO CON CONDICIONES**, para revisión externa del patch. El cierre productivo posterior consta al inicio del informe y conserva los escenarios integrados residuales.

### Ajustes tras revisión externa

- El fixture de recibos fija el calendario en noviembre de 2026 y conserva las fechas, cuentas y pagos sintéticos. Se observaron Cobros con «Generar recibo» habilitado y la ficha de persona con el mismo período y dos pagos históricos.
- En `tests/browser/period-selection.html`, el navegador usa React y React Query reales y transportes sintéticos. Se guardó enero de 2027 desde el formulario. Durante la invalidación, el catálogo quedó bloqueado y el selector sin selección efectiva. Al liberar la respuesta, se seleccionó el ID recién creado. El fixture permite reproducir la secuencia con «Crear nuevo período», «Guardar» y «Liberar catálogo».
- En ese período se adjuntó el CSV sintético y se cargó la vista previa. Tras retirar el período del catálogo, el selector volvió a «Seleccionar período». «Leer respuestas» y «Aplicar mapeo y reiniciar revisión» quedaron deshabilitados. El contador confirmó una única solicitud de vista previa, para el período que estaba seleccionado. El control «Comprobar pérdida de selección» acredita la regresión en el fixture.
- En el CRM autenticado contra MySQL descartable, se cerró sesión con enero de 2027 seleccionado. El ingreso siguiente seleccionó diciembre de 2026 cerrado. Se reutilizó el laboratorio existente para el reingreso. Los fixtures de alta y Forms no necesitaron MySQL.
- Se incorporó el procedimiento permanente de autonomía en QA en `AGENTS.md` y `WORKFLOW.md` §7. El laboratorio quedó disponible para la revisión.
- Se ejecutaron únicamente las dos pruebas de `tests/payment-receipts-r3.test.ts`, ambas aprobadas, además de typecheck, lint focalizado de los fixtures y `git diff --check`. Se conservaron los resultados de las 70 pruebas del corte anterior.

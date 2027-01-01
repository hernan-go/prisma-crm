# OBERON-SYSTEM — Estado actual

**31/12/2026.** [OBERON-SECURITY-01](iterations/2026-12-security-01-mysql2.md) cerrada con aceptación técnica productiva: `34d74fa78303e5a4363738c63c5500de10c4b00e`, release `1798687398-bmviwf`, CI integrada #185 14/14 y build SiteGround COMPLETADO (exit code 0). mysql2 3.27.0 verificado; MySQL 8.4.11-12; identidad y journal 001–034 aprobados; sin migraciones ni cambios de datos. Smoke CRM/PWA 6/6 aceptado por el propietario. Socket `/tmp/mysql.sock`; TLS rechazado por hostname mismatch y no debilitado. Configuración y cron restablecidos, dispatch/purge satisfactorios, respaldo privado verificado. Rollback no ensayado; inspección de procesos restringida por proveedor. Quedan ocho hallazgos de dependencias independientes (7 altos, 1 moderado), sin exposición efectiva acreditada en este cierre. PWA-7 conserva el contrato aprobado; la revisión consolidada previa debe incorporar la nueva dirección pedagógica del 31/12 y crear `docs/PEDAGOGICAL_MODEL.md` antes de iniciar PWA-7.

**13/12/2026.** R4.4 integrada, desplegada y aceptada. [Cierre definitivo de PWA-6C](iterations/2026-12-pwa-6c-ux.md#r44--cierre-de-pwa-6c). PWA-6D.1 integrada y publicada en `77d9759d1efae37899610cb0b0b6378b2b9c74e6` (CI #172 y #173, 14/14 según revisión independiente). PWA-6D.2-A integrada en `fc054ca54acf8d7267f8cc00cad66b88ad1edd00` (CI #174 y #175, 14/14 según revisión independiente). PWA-6D.2-B integrada en `c26b74c773b19865cc5f435f2043ac362a77ae77` (CI #176 y #177, 14/14 según revisión independiente). [6D.3](ARCHITECTURE.md#web-push-del-piloto) integrada en `bdff743da3ac60802a1377bb367ef49e94644b4d` (CI #178 y #179, 14/14 según evidencia acreditada), desplegada con migraciones 032–034 registradas y activa en piloto cerrado. G6.13 aprobado con observaciones. Admisiones generales cerradas y aceptación integral pendiente. Actualización del 14/12: PWA-6D-UX integrada en `cd5df6b` y desplegada según el propietario. Recepción y badge aprobados en Android. [Corrección móvil R2](iterations/2026-12-pwa-6-facilitators.md#aceptación-móvil-r2) integrada en `b29ef2ee5c8ad2c546d507d596a1df35323d72a3`, incluido en el historial del SHA productivo `34d74fa78303e5a4363738c63c5500de10c4b00e`; desplegada como parte de ese SHA. Su aceptación física definitiva sigue pendiente.

### Antecedentes de PWA-6C

PWA-6C-UX-R3 se integró y desplegó en SG-2027 el 10/12/2026 a las 02:22 sobre `4e00216543bb9783e0af2c93249724b41f7f9901`. Las CI candidata #162 e integrada #163 aprobaron 13/13. El propietario acreditó el smoke productivo del CRM 5/5 y la aceptación física en Xiaomi 11 con observaciones y 80 % de satisfacción UX. Aprobó autoguardado y minimización/restauración. Rechazó la cursiva y aprobó retirar su control en R4. [Informe](iterations/2026-12-pwa-6c-ux.md).

PWA-6C-UX-R4.1 se integró en `8ecfc5e1938e4a8a6bade9833a0dcc863e92fd13` y se desplegó en SG-2027 el 10/12/2026 a las 05:50, release `1796892656-imvkrk`, build exit code 0. CI candidata #164 e integrada #165 aprobaron 13/13. El propietario acreditó smoke CRM 5/5. La aceptación en Xiaomi 11 sigue abierta por observaciones UX/UI y dos defectos de ingreso, tema híbrido y logo roto.

R4.2 está integrada en `752c1f818570d0a9cb8d1bad08340add99121c8e`. El propietario acreditó ambas CI 13/13 (#166 y #167), el despliegue en SG-2027 el 10/12/2026 a las 14:12, release `1796922734-gzhnhh`, build con salida 0 y smoke CRM 5/5. Informó 90 % de satisfacción UX en Xiaomi 11 con observaciones. R4-24 y las regresiones funcionales siguen pendientes de aceptación física. [Informe](iterations/2026-12-pwa-6c-ux.md).

R4.3 está integrada en `9a052a15d470190e905a066e58616bc81b126abd`, desplegada en SG-2027 el 11/12/2026 (release `1796971407-bqia1s`) y aceptada por el propietario. Las CI #168 y #169 aprobaron 13/13. El propietario acreditó smoke del CRM 5/5 y aprobó R4-25 en Xiaomi 11. [Informe](iterations/2026-12-pwa-6c-ux.md).

PWA-6C.2-R1 y PWA-6C.3-R1 están integradas. La CI integrada #157 aprobó 13/13 en 38a14bf. PWA-6C-UX-R2 se integró en `c7c7f9fce7eef145d2d36dbf11c198bc8d8f53e1` y el propietario acreditó su despliegue en SG-2027 el 09/12/2026. La validación funcional resultó favorable con observaciones de UX. El cierre productivo previo acreditó la aplicación y el registro de las migraciones 028–031. PWA-6D y PWA-7 siguen pendientes en el orden previsto. [PWA-6C-UX](iterations/2026-12-pwa-6c-ux.md).

PWA-6B.3 F2/F3 integrada y desplegada en `c6c4c1a24fafd54188f99874e811e4afc640126b`. CI F2 #147/#148 y F3 #149/#150 aprobadas 12/12. `app.oberon.com.ar` usa dominio aparcado, HTTPS y redirecciones verificados. F3 desplegada el 06/12/2026 a las 17:30, exit code 0. Android: coexistencia, icono tras reinstalación, passkey existente, UUID recordado, temas, navegación, agenda y WhatsApp verificados por el propietario. CRM operativo. Siete sesiones antiguas revocadas con siete auditorías persistentes. Sin migraciones nuevas. Backup preventivo en `C:\dev\backups\OBERON\2026-12-06-pre-F2\`, estructura y datos comprobados, restauración no ensayada. Drenaje estricto no acreditado. Transición proporcionada al piloto sin usuarios externos, con riesgo residual aceptado. Pendientes: reanudación personal física, iOS y actualización natural del icono. Checkbox del UUID, mejora estética no bloqueante. [Informe](iterations/2026-12-pwa-6b3-f2.md)

PWA-6A integrada por PR #17 en `bdd1a4140139bc0781da0f7248c134bf0290a0d6`. Ambos eventos fueron `push` del mismo SHA y aprobaron 12/12 jobs. La [candidata #138](https://github.com/hernan-go/prisma-crm/actions/runs/47405308674) corresponde a `codex/pwa-6a-facilitator-auth` y la [integrada #140](https://github.com/hernan-go/prisma-crm/actions/runs/47410872249) a `main`. PWA-6B.1-R1 está integrada con F1 corregido y revisión GPT favorable. La CI candidata [#141](https://github.com/hernan-go/prisma-crm/actions/runs/47476182134) y la CI integrada [#142](https://github.com/hernan-go/prisma-crm/actions/runs/47480211148) aprobaron 12/12 jobs sobre `4bdac4bc08e092887dbd2c5713d914fc82309ea0`. La #142 se verificó como `main` y evento `push`. La candidata anterior fue retirada después de verificar que no tenía commits exclusivos. PWA-6B.2 recibió revisión GPT favorable y aceptación visual del propietario, integrada en `153f060dcafa9601e6544761f54a3f3bf5556ab1` con CI #144 aprobada 12/12. [Informe de PWA-6B.2](iterations/2026-12-pwa-6b2-facilitator-ux.md)

Último despliegue acreditado PWA-6B.2 en SG-2027, salida 0 y CRM operativo según el propietario. Las migraciones 026 y 027 están aplicadas y registradas. Portal, admisiones y piloto Google permanecen cerrados. Pendientes PWA-6B.2: instalación y restauración física Android/iOS, WebAuthn físico y CLI humana, fotografía de perfil, compatibilidad y rollback en SG-2027. F1 tiene regresión versionada ejecutada localmente, aún fuera de CI. Validar editores, comunicaciones y reproducción futuros; definir retención antes de operación sostenida.

## Antecedente PWA-6.0 — estado al aprobar el contrato (04/12/2026)

A4 integrada por fast-forward en `a3df91c81d485ffe44f2afcad7e21a2158743a5b` y publicada en `main` tras reconfirmar con el propietario que el autodeploy estaba deshabilitado. CI candidata y CI del SHA integrado aprobadas 11/11, verificadas el 04/12/2026. [CI candidata](https://github.com/hernan-go/prisma-crm/actions/runs/47184032276) · [CI del SHA en main](https://github.com/hernan-go/prisma-crm/actions/runs/47364883497)

El [contrato funcional de PWA-6](iterations/2026-12-pwa-6-facilitators.md) quedó aprobado. PWA-6A cuenta con una propuesta técnica y criterios de aceptación. Su implementación sigue pendiente de autorización. El portal permanece deshabilitado.

## A4 — cierre preventivo QA-1B

[QG-036](DECISIONS.md#qg-036--crm-y-portal-pwa-03122026) aprobada, pendiente de implementación. El CRM conserva su identidad y alcance en `/`. El portal único para facilitadores y participantes se proyecta en `/app/`. [Cierre y evidencia de A4](iterations/2026-12-a4-pwa-readiness.md)

## A3 — integrada y desplegada (03/12/2026)

Auditoría financiera transversal e idempotencia del importador genérico pendientes. [Cierre de A3](iterations/2026-12-a3-financial-hardening.md)

## Admisión de solicitudes administrativas — desplegada (03/12/2026)

A2-F2 se integró por fast-forward en `6a0e0bb9f7b1497b56ac0bd96f00f4d56c21bbf9`. El propietario acreditó el despliegue manual en SG-2027. El smoke anónimo aprobó. Quedan pendientes la continuidad de una sesión administrativa existente y la topología real del proxy. [Evidencia de cierre](iterations/2026-12-auth-request-admission.md)

## Inicialización OIDC administrativa — desplegada (02/12/2026)

A2-F1 integrada y desplegada manualmente en SG-2027 en `c9582f602d8e831087a006dcec8fbbf4de36fb53`. Smoke productivo de sesión anónima aprobado. [Evidencia y límites](iterations/2026-12-oidc-init-recovery.md)

## Selección inicial del período — desplegada y aceptada (02/12/2026)

El SHA `e389426b85e247eca0c379a0cd86516133c1a83a` se integró por fast-forward. La CI candidata #118 y la CI de main #119 aprobaron 11/11 jobs. El propietario informó despliegue en SG-2027 el 02/12/2026 a las 02:06 según SiteGround, salida 0 y smoke aceptado. El despliegue fue sin migraciones.

El selector compartido elige el mes calendario vigente en Córdoba al montar el CRM. Un período vigente cerrado queda disponible para consulta. Si falta el vigente, se requiere elección explícita. El alta y la baja con backend real y los demás escenarios integrados residuales conservan su estado. [Issue #15](https://github.com/hernan-go/prisma-crm/issues/15) · [Informe de la intervención](iterations/2026-12-initial-period-selection.md)

## N2 — Recibos integrada y desplegada (01/12/2026)

El propietario informó integración y despliegue manual de `0e1b55ffa22cf1fad34c3daf8200fe4789e50a66` en SG-2027 a las 02:14 (Argentina), con CI candidata y `main` aprobadas 11/11 y build completado con salida 0. La preview institucional R5 fue aceptada. G1 permanece integrada y desplegada en `25acadc4081abd9734bc834566f0dc29e8ab7074`; CI acreditada 10/10 y smoke productivo de lectura aceptado. Esta actualización documental registra evidencia aportada por el propietario; Codex no consultó GitHub, SiteGround ni producción en este cierre.

Según el propietario, 001–025 están aplicadas y registradas; 024 se aplicó después de 025. El DDL histórico permanece inmutable y 025 conserva su excepción de exclusividad ya delimitada. El respaldo recuperable del SQL pre-024 y los recursos institucionales vigentes fueron verificados; las copias externas se confirmaron por el propietario. Esos recursos no equivalen a los originales históricos.

Quedan pendientes la primera emisión legítima, numeración, histórico y exportación observables, y QA residual de zoom real al 200 %, retorno de foco, recuperación integrada con backend real, impresión física, `no-store` y denegación no autorizada. No se declaran aprobadas sin evidencia. Google OAuth administrativo sigue diferido; importes por actividad excluidos y pulido estético menor diferido a UX/UI. [Cierre y evidencia de QA](iterations/2026-11-n2-reconciliation.md#oberon-codex-08--cierre-documental-01122026)

## N1.1 — G1 desplegada en SG-2027 (29/11/2026)

G1 fue aprobada, implementada y probada. El propietario la integró por avance rápido en GitHub `main` en `25acadc4081abd9734bc834566f0dc29e8ab7074`, sobre `9701c0b7b5cead60429f2a147ef2bae3f26a52ff`. Para ese SHA se acreditaron 10/10 jobs en [CI de rama](https://github.com/hernan-go/prisma-crm/actions/runs/46311416943) mediante captura y 10/10 en [CI de main](https://github.com/hernan-go/prisma-crm/actions/runs/46324025242) mediante consulta directa de GPT.

El propietario acreditó el despliegue manual de ese SHA en SG-2027 el 29/11, con estado **COMPLETADO**, salida 0 y smoke de lectura aceptado. La primera alta productiva legítima queda pendiente de observación. [Cierre de iteración](iterations/2026-11-n1-payment-idempotency.md)

- **Esquema productivo.** Consultá el [inventario de migraciones](PRODUCTION_MIGRATIONS.md#estado-productivo-al-01122026).
- **Publicación (antecedente histórico, superado).** La nota anterior sobre autodeploy pausado y reconfirmación antes de integrar no rige. Prevalece el procedimiento vigente de [WORKFLOW §10](WORKFLOW.md#10-deploy-productivo).
- **Continuidad.** Siguen pendientes la habilitación/verificación de modo mantenimiento o solo lectura con drenaje, el cifrado de respaldos y una restauración aislada completa de la base. El propietario informó respaldo recuperable de SQL pre-024 y recursos institucionales vigentes; esto no resuelve esos controles ni acredita la restauración completa. La custodia independiente de medios de recuperación también debe mantenerse. [Procedimiento de respaldo y ventana](PRODUCTION_MIGRATIONS.md#respaldo-y-ventana)
- **N1.3 — seguridad de acceso administrativo.** Parcialmente pendiente. Sigue vigente el modelo administrativo compartido temporal y Google OAuth administrativo queda diferido. Quedan pendientes la QA de identidad individual en navegador y los controles de seguridad aún sin acreditar. El portal sigue deshabilitado y se mantienen los controles separados para aperturas externas y PWA. Estos pendientes se evalúan según el alcance afectado. [Decisiones vigentes](DECISIONS.md#vigencia-operativa-al-01122026)
- **Recibos.** N2 está integrada y desplegada en el SHA indicado arriba; la observación de primera emisión legítima sigue pendiente. [N2](ROADMAP.md#seguimiento-n2--recibos)
- **N3.** Vinculación GitHub–SiteGround, CI y publicación controlada acreditadas. Pendientes de normalización, renombrado y protección de `main` en el [roadmap](ROADMAP.md#n3--normalización-de-repositorio-y-cicd).

Los cortes siguientes son históricos. Los SHA anteriores, las configuraciones de hosting y las afirmaciones de alcance local corresponden a sus fechas.

## PWA-4 — cierre productivo acreditado (25/11/2026)

`main` local y remota en `a09ee5ce8caca2098f30a99d1e6956061d22c82f`;
integración fast-forward de los 15 commits acumulados completada según el propietario.
Codex confirmó en esta tarea únicamente rama/HEAD locales y árbol inicialmente limpio;
no volvió a consultar GitHub, SiteGround ni producción.

CI candidata [45589315621](https://github.com/hernan-go/prisma-crm/actions/runs/45589315621):
9/9 jobs aprobados, verificación independiente de Codex en el cierre técnico previo.
CI main [45704454259](https://github.com/hernan-go/prisma-crm/actions/runs/45704454259):
9/9 según el propietario. SiteGround completado el 25/11 a las 18:27 (Argentina),
build exit 0 y aceptación productiva desktop/mobile confirmados por el propietario.
WhatsApp operativo en Personas, Inscriptos y Cobros; apertura en escritorio sin envío
de mensajes, Accesos PWA y búsqueda administrativa operativos según su comprobación.
Portal `/app/` deshabilitado. Migración 023 ya aplicada y registrada; no repetir.

Respaldo automático del 25/11 a las 12:58 acreditado por captura del propietario;
respaldo manual anterior conservado, restauración no ensayada. No se incorporan
capturas, datos personales, firmas ni documentación privada al repositorio.
Issue [#12](https://github.com/hernan-go/prisma-crm/issues/12) cerrada/completada y
verificada por GPT según el informe del propietario; no es una verificación nueva
de Codex. [#13](https://github.com/hernan-go/prisma-crm/issues/13) abierta, diseño V3
y flujo híbrido aprobados. Ampliación de cuentas administrativas descartada.

La secuencia prevista en ese corte quedó actualizada en [N2 — Recibos](ROADMAP.md#seguimiento-n2--recibos).

La aprobación productiva no certifica accesibilidad integral ni resuelve las
observaciones históricas de QA; zoom exacto 200 % no acreditado por Codex.
Los apartados inferiores son antecedentes: sus pendientes de integración y despliegue
quedan superados por este cierre, sin implicar activación del portal educativo.

## PWA-3B.3 — correcciones administrativas locales (25/11/2026)

PWA-3B.2 cerrada por el propietario como **APTO CON OBSERVACIONES — aceptación
parcial**. Baseline local confirmado: `codex/pwa-2b3-participant-binding`,
`0f33b1a2a7108ec9737a98f477844761ea51f6a6`, árbol e índice inicialmente limpios.
CI 9/9 del baseline informada por el propietario; no consultada ni repetida.

Accesos PWA es ahora sección principal en `/accesos-pwa`; la URL anterior
`/configuracion/accesos-digitales` redirige con reemplazo de historial. Cabecera,
menú y título reconocen el módulo. Vinculación Google administrativa solicita
`prompt=select_account`; login ordinario y reautenticación conservan su conducta.
Diálogos educativos enfocan errores. Corrección posterior a revisión: captura del
disparador antes de preparar, restauración explícita y destino estable de resultado.
Ver alcance de evidencia posterior en el informe; no implica aceptación integral.

151 pruebas focalizadas sin DB, typecheck, lint focalizado, build y `git diff --check`
aprobados. [Informe y evidencia](iterations/2026-11-pwa-3b3.md).
Laboratorio existente reutilizado desde navegador integrado, sin nuevas operaciones
educativas. Cobertura integrada parcial aceptada; limitaciones conservadas en registro privado.
El propietario informó una comprobación manual satisfactoria en Chrome al 200 %
para búsqueda, formularios, teclado y apertura/cancelación de diálogos; no acredita
conformidad integral con WCAG. Los recibos históricos de concesión y renovación
se presentan en formato administrativo legible; ver evidencia y límites en el informe.

023 productiva aplicada según el propietario; sin nueva consulta productiva.
Portal y admisiones conservan su política cerrada, sin cambios ni activación.
Integración, despliegue y activación pendientes. Siguiente bloque propuesto:
PWA de facilitadores, sin iniciarlo. Cambios de PWA-3B.3 incluidos en el commit
`a023abe9e505386bc1308c6ba38cd8a4ebff843a`; sin nueva verificación remota.
Los cortes inferiores conservan sus fechas y alcances históricos.

## PWA-3A.4 — reconciliación documental y estructural (24/11/2026)

Producción: `023.sql` aplicada y registrada según el propietario; portal
deshabilitado, piloto sellado y admisiones cerradas. El [cierre 3A.3](iterations/2026-11-pwa-3a-integration-readiness.md#pwa-3a3--cierre-productivo-informado-de-023-24112026)
conserva evidencia, respaldo y límite de restauración no ensayada. Codex no hizo
una comprobación productiva independiente. No repetir 023 ni su registro.

Candidato local: `codex/pwa-2b3-participant-binding` en `746f1cea495ebfda07a1df85fc3fc28aba2869c9`,
árbol inicial limpio y 11 commits por delante de `main` local, sin divergencia
según Git local. No se consultó GitHub ni el SHA desplegado en esta tarea.
PWA-2B.1–2B.3 y la administración `Accesos digitales` existen en ese candidato,
pero no están integradas ni desplegadas. CI #102 solo acredita `5a47432`.

Desarrollo futuro: el [MVP educativo priorizado](ROADMAP.md) incorpora clases
persistentes por actividad, materiales y Multiple Choice, publicación por
facilitadores autorizados y acceso por actividad para participantes autenticados.
El [contraste estructural](ARCHITECTURE.md#pwa-3a4--contraste-estructural-del-mvp-educativo-24112026)
separa contratos existentes y faltantes. No hay contenido, autenticación
educativa operativa de docentes/participantes ni pantallas participantes
implementadas. Persistencia de respuestas,
intentos o calificaciones sigue abierta; no es requisito cerrado.
Esta 3A.4 solo edita documentación, sin SQL, código, integración ni activación.

## PWA-3A.3 — migración 023 productiva cerrada (24/11/2026)

**023.sql aplicada, verificada y registrada en producción según el operador**,
mediante phpMyAdmin de SiteGround: seis sentencias originales sin errores, cinco
tablas verificadas y 23 registros de migración (001–023). Portal deshabilitado,
piloto sellado y admisiones cerradas. Codex registra evidencia de la sesión
supervisada y capturas aportadas; no realizó consultas ni comprobación productiva
independiente. [Cierre, postflight y límites](iterations/2026-11-pwa-3a-integration-readiness.md#pwa-3a3--cierre-productivo-informado-de-023-24112026).

Respaldo manual `PRISMA_PRE_PWA_023_2026-11-24`, 12:57 según panel;
restauración no ensayada, riesgo residual aceptado expresamente por el responsable.
La operación no integró ni desplegó el código PWA. Integración, push manual del
propietario, despliegue y activación conservan autorizaciones independientes;
siguen vigentes las observaciones y decisiones pendientes de 3A.2.
Los cortes inferiores son antecedentes: no repetir 023 ni su registro.

## PWA-3A.2 — cierre sintético y preflight preparado (24/11/2026)

PWA-3A.1 cerrada documentalmente con observaciones: aceptación visual sintética
favorable; 403 manual aprobado, 409 y recuperación aprobados en navegador integrado
de Codex, 503 aprobado con recuperación por nueva consulta. Persistencia del error
al cambiar escenarios: observación del fixture; reintento explícito pendiente de
evaluación UX. Zoom 200 % favorable solo en el área observada; accesibilidad
integral y autenticación real no verificadas. [Evidencia, límites y checklist 023
de solo lectura](iterations/2026-11-pwa-3a-integration-readiness.md).

Inspección local en `codex/pwa-2b3-participant-binding`, HEAD `fad690d`, árbol
inicial limpio; main local `20777b2`, diez commits de diferencia sin divergencia.
Sin consulta nueva a GitHub ni producción. Checksum local 023 coincidente.
Preflight únicamente preparado, no ejecutado; destino, inventario, respaldo nuevo
y recuperación siguen sin acreditar. Sin DB, CI nueva, commits, integración,
despliegue ni activación en esta tarea. Cortes inferiores históricos.

## PWA-3 / Etapa 3A — preparación sin operaciones productivas (24/11/2026)

Rama candidata `codex/pwa-2b3-participant-binding` publicada en `5a47432`;
[Actions #102](https://github.com/hernan-go/prisma-crm/actions/runs/45332985401)
aprobó 9/9 jobs para ese SHA, incluidos los 14 casos MySQL educativos. SiteGround
vinculado a main con despliegue automático activo según comprobación visual del
propietario del 24/11. Main permanece en `20777b2`; sin integración, despliegue,
activación ni aplicación de 023. La CI no acredita aceptación administrativa real,
accesibilidad completa ni esquema productivo. [Plan específico, aceptación y
recuperación de 023](iterations/2026-11-pwa-3a-integration-readiness.md).
Las secciones inferiores conservan el estado de sus cortes anteriores.

## PWA-3 — corrección puntual previa a CI (24/11/2026)

Corregido localmente el rechazo de eliminación de actividades con referencias:
la FK conserva los datos y el servicio devuelve 409 con indicación de archivar,
revirtiendo la transacción completa. Sin cambios SQL ni de autorización educativa.
[Corrección, pruebas y límites](iterations/2026-11-pwa-3-activity-deletion.md).
23 pruebas focalizadas sin DB aprobadas; 14 MySQL omitidas, incluidas seis nuevas
regresiones preparadas para CI aislada. Typecheck y lint aprobados. Sin aplicación
de 023, integración, push, despliegue o activación; main conservada en `20777b2`.
CI remota y aceptación integrada siguen pendientes; cortes inferiores históricos.

## PWA-2 — Etapa 1, reconciliación local (24/11/2026)

Baseline confirmado en `codex/pwa-2b3-participant-binding`, `42012b4`, árbol limpio;
main local/remoto `20777b2`, siete commits locales de diferencia sin divergencia.
PWA-2B.1–2B.3 implementadas localmente; sin integración, despliegue ni activación.
Actions [#101](https://github.com/hernan-go/prisma-crm/actions/runs/44939115058)
verificada completed/success, ocho jobs para `20777b2`; resuelve el «en curso»
histórico inferior, no valida la octava suite educativa pendiente de publicación.
023 solo acreditada en ensayos descartables; pendiente de aplicación controlada
donde no esté acreditada, incluidas bases conservadas y producción según informes.
[Auditoría del candidato, 385 omisiones, PWA-1D y condiciones de Etapa 2](iterations/2026-11-pwa-2-stage-1.md).
Esta etapa modifica solo documentación y no ejecuta tests funcionales ni MySQL.

## PWA-2B.3 — vinculación y presencial local (22/11/2026)

Implementadas asociación administrativa 1:1 de participantes existentes y gestión
explícita de la fuente presencial desde inscripciones reales. No autentican al
participante ni verifican titularidad. Continuidad confirmada por el propietario:
sin baja automática por mes, deuda o cancelación mensual. Esquema 023 reutilizado.
[Informe y evidencia](iterations/2026-11-pwa-2b3.md). Sin integración, despliegue ni
operaciones sobre datos reales. PWA-2B.4 no iniciada. Cortes siguientes históricos.

## PWA-2B.2 — administración digital local (22/11/2026)

Autorizada e implementada localmente: Configuración → Accesos digitales,
consultas e historial con sesión Google individual institucional; concesión,
renovación y revocación mediante servicios 2B.1, confirmación manual auditada,
preview de fechas y recuperación idempotente. Sin cobros mensuales ficticios.
023 reutilizada; sin nueva migración ni aplicación a bases conservadas.
[Informe, endpoints, evidencia y límites](iterations/2026-11-pwa-2b2.md).
Sin integración, push, PR, merge, despliegue ni activación; main y piloto intactos.
PWA-2B.3 queda propuesta y requiere autorización posterior.
Los cortes siguientes conservan su estado histórico.

## PWA-2B.1 — fundamento local (22/11/2026)

Implementados servicios internos de vinculación identidad/persona, habilitación
presencial explícita y derechos digitales trimestrales independientes, con
autorización administrativa individual, recibos idempotentes y evaluación OR.
Nueva 023 probada exclusivamente en MySQL descartable; sin integración, despliegue
ni aplicación en bases conservadas. Portal deshabilitado y piloto intacto.
Semántica temporal: UTC-03:00 fijo, tres meses calendario ajustados a fin de mes,
intervalo [inicio,fin); renovación desde max(ahora, fin no revocado).
[Implementación, evidencia y límites](iterations/2026-11-pwa-2b1.md).
PWA-2B.2 requiere autorización nueva; los cortes siguientes conservan su historial.

## PWA-2A.1 — reconciliación funcional y arquitectónica (22/11/2026)

PWA-010 a PWA-019 aprobadas por el propietario: contenido persistente por actividad,
recursos externos en Drive, publicación autónoma de facilitadores con supervisión,
vinculación vigente administrada en CRM y acceso a todas las clases publicadas.
Facilitadores operativos: correo/contraseña temporal con cambio obligatorio;
participantes: activación de un uso y passkeys, condicionadas a seguridad,
compatibilidad, recuperación y alternativa accesible. Google administrativo intacto.

Complemento aprobado: HOME de todas las disciplinas comercialmente disponibles,
animaciones omitibles y muestras comerciales explícitas. Clases autorizadas por
vinculación presencial CRM habilitada O derecho digital trimestral comprado y
habilitado administrativamente, con verificación de fechas backend. Fuentes
independientes: vencimiento digital no elimina identidad ni otros accesos. Sin
matrícula ficticia, cupo presencial, acceso indefinido o renovación automática.
[Modelo comercial y ajustes de PWA-2B](iterations/2026-11-pwa-2a.md#complemento-final-pwa-018019--home-y-fuentes-de-autorización).

**Reconciliación exclusivamente documental; ninguna de esas extensiones está
implementada.** [Diseño vigente, matriz y plan PWA-2B](iterations/2026-11-pwa-2a.md#pwa-2a1--reconciliación-vigente-22112026).
Quedan superadas las propuestas educativas anteriores de clases por oferta/turno,
acceso por inscripción histórica, Google para participantes, edición solo
administrativa y archivos privados en SiteGround. El contenido no se duplica por
mes, persona ni facilitador. La implementación PWA-2B requiere autorización posterior.

Producción conserva el estado acreditado del corte siguiente: 022 y sellado
completados, portal deshabilitado y admisiones cerradas. No hubo nueva consulta
ni operación productiva. El piloto de dos vínculos permanece inmutable.

## PWA-2A — reconciliación y diseño para revisión (21/11/2026)

**Estado productivo confirmado por el propietario:** 022 aplicada/verificada y
registrada una vez; `main` desplegada en
`20777b258b2305d26f4a14807bf91911897fc66c`, SiteGround COMPLETADO/exit 0 y smoke
administrativo aprobado. Sellado institucional completado: Hernán → instructor 3;
Jesica → instructor 2. `status` posterior confirmó `pilot_sealed=true`,
`enabled=false`, `admissions_open=false`, `revision=1`, `security_seq=1`,
`emergency_epoch=0` y exactamente dos vínculos correctos. `seal-receipt` recuperó
el resultado original `{changed:true, revision:'1', securitySeq:'1', emergencyEpoch:'0'}`.
Estas operaciones privadas son evidencia del propietario, no verificaciones nuevas
de Codex. No repetir migración, sellado ni sus preflights.

PWA-2A entrega únicamente reconciliación documental, procedimiento de futura
activación y propuesta educativa. `/app/` sigue DESHABILITADO; admisiones CERRADAS.
Activación y smoke real de ambas personas requieren autorización independiente.
PWA-008 (clases/materiales, inicialmente Inclusión Digital +50) tiene prioridad
funcional aprobada; arquitectura y rutas PWA-009 siguen propuestas, sin implementar.
[Informe, procedimiento y decisiones pendientes](iterations/2026-11-pwa-2a.md).

Los cortes inferiores son históricos: los pendientes de integración, despliegue y
sellado quedaron superados por este cierre; no se atribuye un resultado nuevo al
CI de main ni a ensayos OAuth que no fueron informados.

## PWA-1DA — desplegada; sellado autorizado pendiente de TTY privada (21/11/2026)

Con autorización expresa, Codex integró por fast-forward y publicó main en
`20777b258b2305d26f4a14807bf91911897fc66c`; SHA confirmado directamente en GitHub.
CI de rama 44935496225 aprobado sobre ese SHA; CI nuevo de main 44939115058
en curso en la última consulta directa. 022 conserva su cierre productivo informado.
Lecturas HTTP nuevas: /gestion responde 200 con HTML del CRM; /app/ responde
503 portal_unavailable; /api/people devuelve 401 sin sesión.
No acreditan por sí solas SHA activo ni smoke autenticado.
El propietario confirmó SiteGround COMPLETADO, build exit 0 para el SHA aprobado
y smoke CRM autenticado satisfactorio. Codex no inspeccionó el panel ni esa sesión.
Sellado institucional autorizado para Hernán → instructor 3 y Jesica → instructor 2,
manteniendo portal y admisiones apagados. No ejecutado: la CLI exige TTY privada,
sesión individual CRM y referencias privadas inaccesibles al agente. Procedimiento
preparado; ningún grant, cambio de rol, SQL de escritura, sellado ni enable ejecutados.
Cierre preparado sin commit en rama local codex/pwa-1da-deployment-closure.
[Evidencia y recuperación](iterations/2026-11-pwa-1da.md#integración-y-publicación--21112026).

Los cortes inferiores conservan la cronología previa a esta publicación.

## PWA-2 — 022 aplicada; integración preparada (21/11/2026)

El propietario confirmó aplicación productiva satisfactoria de 022, respaldo
`PRISMA_PRE_PWA_022_2026-11-21` con DB incluida y recuperación disponible, no
ensayada; UUID cotejado privadamente, ALTER único correcto, CHECK estándar
ENFORCED, estructura/índices/relaciones conservados, 61 auditorías y cero
incompatibles. Historial 001–022 con 22 registros. Smoke administrativo aprobado
por el propietario; portal/admisiones apagados, piloto sin sellar y cero vínculos.
Codex registra esa evidencia sin nueva consulta productiva ni repetición de pruebas.

Codex comprobó directamente Git local y remoto: rama de corrección `57cccae`,
main `ed57d1c`, árbol inicialmente limpio y ascendencia apta para fast-forward.
Solo se actualiza documentación local; sin commits, integración ni despliegue.
Los dos CI anteriores 8/8 se conservan como evidencia; el futuro SHA documental
requerirá su CI antes de publicar main. [Preparación y límites](iterations/2026-11-pwa-1da.md#preparación-de-integración-y-despliegue--21112026).

El corte siguiente describe el estado anterior a la aplicación productiva de 022.

## PWA-1DA — corrección 022 publicada y CI aprobado (21/11/2026)

Rama aislada `codex/pwa-1da-audit-check-022`, base `ed57d1c`. Corrección del CHECK
de auditoría mediante nueva 022 y preflight acotado: 12 casos focalizados aprobados
en MySQL 8.4.8 descartable, 967 pruebas sin DB aprobadas y checks estándar correctos.
021 y lógica de sellado conservadas; instancia propia apagada al finalizar.
Corrección publicada en `aaf2745`; GitHub Actions
[44870164372](https://github.com/hernan-go/prisma-crm/actions/runs/44870164372)
completó con éxito sus 8/8 jobs sobre ese commit. Integración y operaciones
productivas pendientes de autorización independiente.
El propietario acreditó por lectura producción en revisión/secuencia 0, cero
vínculos y recibos tras el rechazo del sellado; CHECK efectivo con un grupo UUID
extra, distinto del archivo 021. Portal y admisiones cerrados. La procedencia de
esa diferencia es desconocida. [Evidencia, alcance y validación](iterations/2026-11-pwa-1da.md).

Los cortes siguientes conservan sus estados históricos; no describen la nueva 022.

## PWA-1C — cierre técnico local previo a integración (20/11/2026)

**IMPLEMENTADA Y VALIDADA LOCALMENTE — APTO CON OBSERVACIONES para preparar
integración, manteniendo el portal productivo apagado.** Sin commits de PWA-1C,
integración ni despliegue; base `main` en `dfebe3df74883d39ea8c58fa774794bc66dd4886`.
PWA-1B.2 conserva su cierre integrado y desplegado previo.

En MySQL descartable `prisma_disposable_oauth_live_e4c4ff4c22e9`, puerto 33319:
vinculación Google CRM de A/B y concesiones H2 auditadas, ambas habilitadas con
`admin` + `facilitator`; pares A→1/B→2 sellados en revisión 1. Mantenimiento
correcto, una pasada sin registros procesados ni purgados. Activación local
auditada en revisión 2, admisiones cerradas. Login administrativo Google nuevo de
A y login Google PWA de A comprobados; sesión portal persistida, inicialmente
vigente, con TTL absoluto de ocho horas y facilitador 1. Tras logout y F5 informado
por el propietario, lectura DB confirmó cuatro sesiones portal históricas de A
revocadas, cuatro eventos de revocación y cero sesiones portal vigentes de A.

Backend actualizado tras recuperación del mismo datadir, sin repetir migraciones.
Corrección CSRF probada; causa exacta del 403 original no demostrada. Producción,
portal productivo e identidades institucionales reales sin cambios de PWA-1C.
Pendientes: PWA de B, determinados conflictos/cancelaciones, expiración efectiva
a las ocho horas y CI del futuro SHA. Activación productiva requiere autorización
independiente. [Evidencia, validaciones y límites](iterations/2026-11-pwa-1c.md#cierre-técnico-local-y-preparación-de-integración-20112026).

Los cortes fechados siguientes conservan el historial. Sus bloqueos OAuth, backend
anterior y estados del ensayo describen cada corte, no el estado vigente superior.

## PWA-1C — corrección focalizada CSRF local (19/11/2026)

Diagnóstico seguro de rechazos Origin/CSRF y recuperación explícita del formulario
de vinculación implementados localmente, con plazo de cinco minutos conservado.
La causa exacta del 403 histórico sigue no demostrada. Autorización expuesta A
vencida, rechazada por el backend y código retirado del archivo privado; sin nueva
autorización ni OAuth. MySQL descartable y cambios previos conservados. Backend
vivo pendiente de recarga controlada antes de futuros ensayos; no se reinició.
Sin commits, publicación ni cambios productivos. [Detalle y verificación](iterations/2026-11-pwa-1c.md#corrección-focalizada-de-origincsrf-y-recuperación-19112026).

## PWA-1C — preflight OAuth local, bloqueo externo (19/11/2026)

Ensayo local con MySQL descartable expresamente autorizado. Instancia nueva
8.4.11/InnoDB acreditada; tres casos focalizados de TTL/vencimiento/logout aprobados,
fixture manual con 001–021 y dos identidades ficticias sin cuentas ni sesiones
preparado. Recursos apagados con SHUTDOWN exit 0. Google real rechazó el callback
portal local con `redirect_uri_mismatch` para el cliente de pruebas existente.
Pendientes: registro manual del callback por el propietario e identificación de
dos cuentas dedicadas. Sin login Google ni nuevo recorrido de navegador acreditados;
no se configuró un piloto elegible para suplirlos. Cambios locales conservados,
sin commits/publicación, producción intacta y portal apagado. [Evidencia y pasos para retomar](iterations/2026-11-pwa-1c.md#ensayo-oauth-real-local--preflight-y-bloqueo-externo-19112026).

## PWA-1C — Bloque 2 visual local (19/11/2026)

Primera interfaz React responsive de acceso portal implementada localmente:
bienvenida/Google, identidad autorizada mínima, vencimiento, errores y logout.
Preview sintético exclusivo de desarrollo visible sin DB ni cuentas habilitadas.
Retorno técnico único y recuperación persistente conservan controles backend.
Navegador Chrome comprobado en escritorio/tablet/móvil; OAuth Google real y ensayo
de ocho horas pendientes de destino/cuentas expresamente autorizados. Portal
productivo desactivado, identidades intactas; sin ramas, commits ni publicaciones.
Bloque 1 y documentación previa conservados. [Entrega, pruebas y límites](iterations/2026-11-pwa-1c.md#entrega-local-del-bloque-2--19112026).

## PWA-1C — Bloque 1 local (19/11/2026)

Herramientas H2, operación supervisada del piloto y runner de mantenimiento
implementados sobre los servicios existentes. Validación sintética: 61 pruebas
de servicios, 74 de autenticación/HTTP y 12 casos MySQL/InnoDB focalizados
aprobados. Las cuentas y el portal productivos conservan el estado del cierre
de PWA-1B.2. Rama local `main` en `dfebe3df`, cambios pendientes de revisión.
Bloque 2 pendiente de entorno OAuth autorizado con cuentas de prueba.
[Procedimiento, evidencia y autorizaciones pendientes](iterations/2026-11-pwa-1c.md).

## PWA-1B.2 — cierre productivo (19/11/2026)

**IMPLEMENTADA — PROBADA — INTEGRADA — DESPLEGADA en su alcance de infraestructura
de autenticación.** Commit productivo `dfebe3df74883d39ea8c58fa774794bc66dd4886`;
main local/remoto confirmados en ese SHA al publicar, conservando los tres commits
originales. CI de validación [#84](https://github.com/hernan-go/prisma-crm/actions/runs/44559952188):
8/8 jobs, incluida la suite portal MySQL/InnoDB completa, 54/54 sin omisiones.
Según comprobación comunicada por el propietario: Actions **#85 SUCCESS, 8/8**,
SiteGround completado para ese SHA, build exit code 0; Google administrativo de
Hernán y Jesica, Dashboard, economía, consultas, logout y protección de `/gestion`
correctos. `/app/` responde `portal_unavailable`, como corresponde.
Codex registra esa evidencia; no supervisó Actions #85 ni SiteGround en este cierre.

021 ya aplicada y verificada anteriormente; no se repitió ni hay migraciones nuevas
en esta entrega. **Portal desactivado; sin activación de identidades reales.**
No se entregaron funcionalidades de participantes, facilitadores, asistencia,
notificaciones ni materiales. Los cortes locales siguientes son antecedentes y
sus pendientes de integración/despliegue quedan superados por este cierre.

En aquel cierre se propuso [PWA-1C — plan técnico](iterations/2026-11-pwa-1c.md),
entonces sin implementar: herramientas supervisadas H2/piloto y mantenimiento,
acceso mínimo con OAuth real y posterior operación productiva autorizada por etapas.
Roles reales, configuración, sellado y activación requieren autorizaciones separadas.

## PWA-1B.2 — cierre técnico local, Bloque 6 (19/11/2026)

**APTO CON OBSERVACIONES para iniciar integración CI/CD con portal desactivado.**
Recovery desacoplado de OAuth con origen/CSRF/persistencia obligatorios; 103 pruebas
focalizadas aprobadas y dos casos H2 sintéticos MySQL acreditados. Tipos/lint/build/
diff-check aprobados. Navegador sobre fixture cerrado comprobado; Google real,
herramienta supervisada de grant, operación recurrente de mantenimiento y PWA-1C
pendientes. Sin commits, CI remoto, integración, despliegue ni activación. HEAD
`fdf3d680` y cambios anteriores conservados. [Runbooks y límites](iterations/2026-11-pwa-1b2.md).

## PWA-1B.2 — Bloque 5 local (19/11/2026)

Logout persistente y mantenimiento interno implementados localmente; 14 casos
MySQL nuevos distintos aprobados en instancias acreditadas, sin repetir los 38
anteriores. HTTP/CSRF y regresiones: 101 aprobadas, cero fallidas/omitidas;
typecheck/lint/build/diff-check aprobados. Sin commits, publicación
ni activación; checkpoint `fdf3d680` y Bloque 4 conservados. H2/Bloque 6 pendientes.
[Contrato y evidencia](iterations/2026-11-pwa-1b2.md).

## PWA-1B.2 — integración MySQL acreditada (19/11/2026)

Suite portal real sobre MySQL 8.4.11/InnoDB descartable independiente: **38/38
aprobadas, cero fallidas/omitidas**, incluidos los 21 casos pendientes de Bloques
2–4. Correcciones limitadas a fixtures/aserciones; código funcional conservado.
Rollback real y concurrencia con conexiones independientes comprobados en los
escenarios de la suite. Destinos propios apagados y descartados; sin bases reales,
commits o publicación. Este registro supera la falta de acreditación de los cortes
inferiores. Bloque 5 y OAuth real pendientes; portal desactivado.
[Destino, evidencias y límites](iterations/2026-11-pwa-1b2.md).

## PWA-1B.2 — Bloque 4 local (19/11/2026)

Checkpoint `fdf3d680` conservado. Sesiones/guard portal y finish transaccional
implementados y probados localmente; corte final 97 aprobadas/38 omitidas,
typecheck/lint/build/diff-check aprobados. Sin commits,
integración, despliegue ni activación; cuentas reales intactas. Logout completo
permanece en Bloque 5. Ocho casos MySQL nuevos preparados, sin ejecutar; total
pendiente Bloques 2–4: 21. [Contratos y evidencia](iterations/2026-11-pwa-1b2.md).

## PWA-1B.2 — Bloque 3 local (19/11/2026)

Hooks de identidad (incluido Google supervisado), roles, estado y actividad de
facilitadores implementados sobre la transacción original. Barreras selectivas,
revocación portal y auditoría atómicas; no-ops/renombres sin invalidación. Diez
pruebas nuevas aprobadas; corte focalizado final 90 aprobadas/30 omitidas.
Typecheck/lint/build/diff-check aprobados. Siete integraciones MySQL nuevas y seis
del Bloque 2 pendientes, sin destino acreditado. HTTP cerrado; sin cuentas reales,
activación, commits, integración ni despliegue. HEAD `55f5e58` y bloques previos
conservados. Bloques 4–6 pendientes. [Matriz y límites](iterations/2026-11-pwa-1b2.md).

## PWA-1B.2 — Bloque 2 local (18/11/2026)

Núcleo Google compartido con factories CRM/portal separadas, store de intentos 021
y contrato de correlación implementados y probados sin MySQL localmente. Typecheck,
lint, build y diff-check aprobados; 829 pruebas aprobadas y 328 omitidas. Seis casos
MySQL nuevos preparados, no ejecutados por falta de destino acreditado.
HTTP del Bloque 1 permanece cerrado: sin login portal, sesiones, hooks, roles reales
ni activación. Sin commits/integración/despliegue; trabajo previo y HEAD `55f5e58`
conservados. Bloques 3–6 pendientes. [Informe](iterations/2026-11-pwa-1b2.md).

## PWA-1B.2 — Bloque 1 local (18/11/2026)

Composición HTTP implementada localmente: `/api/portal` terminal antes del CRM,
cinco contratos de autenticación cerrados (503), métodos incorrectos 405 y rutas
desconocidas 404. `/app/` reservado sin SPA administrativa. Sin configuración de
activación, DB, OAuth portal, cookies ni sesiones nuevas. Typecheck/lint/build y
diff-check aprobados; 793 pruebas sin MySQL aprobadas, 322 omitidas (incluye 19 nuevas).
Sin commits, integración ni despliegue; `55f5e58` conservado. Solo Bloque 1 autorizado;
Store/OIDC y bloques 3–6 pendientes, cuentas reales/sellado/activación en PWA-1C.
[Informe y evidencia](iterations/2026-11-pwa-1b2.md). Supera la condición de propuesta
sin implementación de los cortes anteriores exclusivamente para este bloque.

## PWA-1B.1 — cierre productivo (18/11/2026)

**IMPLEMENTADA — PROBADA — INTEGRADA — DESPLEGADA.** Main local y remoto
verificados en `98b0d1f66f61e86f1643449ffd4887ca5e079598`, merge explícito.
Actions [#82](https://github.com/hernan-go/prisma-crm/actions/runs/44244273348)
y [#83](https://github.com/hernan-go/prisma-crm/actions/runs/44247993959):
8/8 jobs exitosos cada una sobre ese SHA, consultados sin relanzar pruebas.
El propietario confirmó SiteGround build `98b0d1f` COMPLETADO, salida 0,
Google Login de Hernán y Jesica, Dashboard, consultas, montos/cobros y bloqueo
de `/gestion` tras logout. Estas comprobaciones productivas fueron comunicadas
por el propietario; Codex no las ejecutó ni inspeccionó el panel en este cierre.

021 estaba aplicada y registrada previamente en producción; no se repite.
**Portal todavía desactivado, sin interfaz ni autenticación portal operativa.**
PWA-1B.2 queda en propuesta para revisión, sin implementación iniciada ni cambios
de cuentas o permisos reales. Los pendientes de integración/despliegue de los
cortes históricos siguientes quedan superados por este cierre; los límites de
recuperación no ensayada y reproducibilidad de dependencias permanecen vigentes.

## PWA-1B.1 — cierre de migración productiva (18/11/2026)

**021.sql APLICADA, REGISTRADA Y VERIFICADA EN PRODUCCIÓN**, según ejecución
manual del propietario mediante phpMyAdmin. Cinco sentencias originales correctas,
sin errores reportados; tres tablas InnoDB y dos columnas de auditoría incorporadas,
restricciones e índices comprobados por metadatos. Registro único de 021 y 21
migraciones totales. Portal deshabilitado, estado inicial correcto y cero vínculos,
intentos OIDC y sesiones portal. Codex no realizó una conexión productiva independiente.
Detalle, respaldo y límites de recuperación en
[Migraciones productivas, anexo 021](PRODUCTION_MIGRATIONS.md#anexo--021--pwa-1b1).

Implementación y pruebas locales completadas. CI remoto #80 aprobado sobre
`3d740218e4ed99156daa06438547223062c09eba`: ocho jobs exitosos (verify y siete
suites MySQL), consultados nuevamente el 18/11 sin relanzarlos. Los recuentos
previamente documentados son 774 unitarias y 268 integraciones, incluidas 17 portal.
El commit posterior `a161b85` es exclusivamente documental; no se le atribuye esa CI.

Diagnóstico Git del 18/11, tras `git fetch origin`: `origin/main` permanece en
`86e786e35445b0ae3f41d4552454d6a527698cd9`; rama remota PWA en `3d740218`, HEAD
local en `a161b85`, un commit documental pendiente de publicación. Main es ancestro
de HEAD, sin divergencia; cuatro commits de la rama todavía no integrados.
**Código PWA-1B.1 sin integración a main ni despliegue en SiteGround; portal sin
habilitar.** La migración aplicada no cambia estos estados ni inicia PWA-1B.2.
La configuración efectiva de SiteGround y el smoke posterior se confirmarán antes
y después de una publicación autorizada, respectivamente.

Los cortes del 17/11 siguientes conservan su evidencia histórica; sus pendientes
de CI y aplicación productiva de 021 quedan superados por este cierre. H2 y los
consumidores/hooks futuros siguen pendientes para la activación, fuera de este hito.

## PWA-1B.1-CI — séptima suite configurada localmente (17/11/2026)

Baseline local limpio comprobado: `codex/pwa-1b1-data-security`,
`8b4ef62883bc4a08d5fea193b44896b929c2ea67`, commit de cierre PWA-1B.1.
La matriz MySQL incorpora `tests/portal-db.test.ts` como séptima suite sin alterar
las seis anteriores, sus baselines, el servicio independiente por entrada ni la
acreditación. El inventario elimina la excepción temporal portal y comprueba las
siete suites y los límites estructurales del YAML. Detalle operativo en WORKFLOW §6.

Configuración implementada y validada localmente, sin commit de este subhito.
Typecheck, lint, build y diff-check aprobados; suite sin MySQL: 774 aprobadas,
cero fallidas y 322 omitidas; cinco pruebas de configuración focalizadas aprobadas.
YAML analizado y siete suites sin duplicados; el resto del workflow coincide con
el baseline. Las 17 integraciones MySQL previamente aprobadas no se repiten aquí.
**Nueva configuración CI aún no ejecutada ni verificada en GitHub Actions**.
Sin publicación, integración a main, despliegue ni inicio de PWA-1B.2.

## PWA-1B.1 — modelo y políticas locales (17/11/2026)

**IMPLEMENTADO LOCALMENTE — PROBADO LOCALMENTE — APTO PARA CIERRE DOCUMENTAL**, según
revisión externa comunicada por el propietario. Consolidado en el commit local
`8b4ef62883bc4a08d5fea193b44896b929c2ea67`, sin integración a main, despliegue ni
activación del portal. Rama `codex/pwa-1b1-data-security`, base original
`86e786e35445b0ae3f41d4552454d6a527698cd9`.

Modelo aditivo 021 y servicios internos de piloto de dos miembros, preparación
firmada, auditoría/idempotencia, barreras individuales y emergencia. Validaciones
anteriores conservadas: 36 focalizadas aprobadas; suite general sin MySQL con
774 aprobadas, cero fallidas y 322 omitidas. Typecheck, lint y build aprobados.

Validación MySQL local posterior: **17 aprobadas, cero fallidas y cero omitidas**
en instancia MySQL 8.4.11/InnoDB nueva, descartable y acreditada. Se comprobaron
001–021, preflight parcial, restricciones, rollback, idempotencia, concurrencia,
revocación selectiva/readmisión y emergencia. Las incidencias anteriores de
preparación fueron ambientales, sin cambios de código; recursos propios eliminados.
No se conectaron bases conservadas ni producción. La incorporación local a la
configuración CI se registra en PWA-1B.1-CI arriba; esa configuración aún no fue
ejecutada remotamente. La ejecución local no acredita CI remoto ni aplicación de
021 fuera de ese destino.

H1 corregido, opción B: revocar sesiones conserva el estado del vínculo y retirar
acceso exige `setLinkEnabled(false)`. La distinción semántica tiene pruebas unitarias;
las 17 MySQL ejercitan barreras/revocación/readmisión mediante `setLinkEnabled`, sin
llamar directamente a `revokePortalSessions`. H2 sigue como dependencia futura de
concesión supervisada de `facilitator`, preservando `admin`, sin cuentas modificadas.

Portal sin activación: sin rutas, callback, emisión de sesiones, interfaz ni
cuentas reales modificadas. Google administrativo, sesiones CRM y guards intactos.
Los hooks institucionales/instructores y el consumidor OIDC quedan para PWA-1B.2;
esta entrega no habilita el portal. Detalle y validaciones de cierre en
[PWA-1B.1](iterations/2026-11-pwa-1b1.md).

## Iteración 12.2 — cierre productivo aceptado (13/11/2026)

**IMPLEMENTADO — PROBADO — INTEGRADO — DESPLEGADO — ACEPTADO FUNCIONALMENTE EN PRODUCCIÓN.** Incidencia «Autenticación con Google defectuosa» resuelta y cerrada.

Publicado en main afd3cce3d749fc124deabf00912f819f06c148cd, fix(auth): stabilize Google login navigation and recovery. El propietario confirmó push, GitHub Actions correcto y despliegue SiteGround del 13/11/2026 a las 19:59 (Argentina). Confirmó ingreso de Hernán y Jesica en Chrome normal, identidad/Dashboard correctos, logout de ambos, bloqueo posterior y rechazo comprensible de cuenta no autorizada en /login?google=denied. Identidades institucionales habilitadas/vinculadas y bootstrap cerrado (initialized=1). Evidencia del propietario respaldada por capturas; Codex no ejecutó estas comprobaciones productivas.

Corregidos y aceptados Origin: null, CSP form-action, recuperación de sesiones compartidas anteriores y errores fuera de contexto. La aceptación funcional no acredita auditoría integral de seguridad ni ensayo completo de recuperación administrativa/revocación manual en producción.

Acceso compartido habilitado por al menos uno o dos meses más como contingencia deliberada y transitoria. Revisión aproximada diciembre de 2026–enero de 2027, sin retirada automática ni autorización actual para retirarlo. Requiere decisión expresa y evaluación previa de recuperación. [Decisiones operativas vigentes](DECISIONS.md#decisiones-operativas--google-login-y-builds-siteground-13112026).

SiteGround conserva actual afd3cce y anterior dbe4e97; cinco builds antiguos eliminados por el propietario. Conservar ambos es la política para futuros despliegues. [Cierre, evidencia y límites](iterations/2026-11-google-login.md#cierre-productivo-aceptado--13112026).

Los registros siguientes son antecedentes fechados. Sus pendientes de integración, despliegue, configuración y aceptación funcional Google quedan superados por este cierre. Los límites de recuperación y seguridad expresados arriba permanecen vigentes.

## Iteración 12.2 — aceptación funcional local aprobada (10/11/2026)

El propietario confirmó en navegador real sobre prisma_test el ingreso Google de Hernán y Jesica con identidad correcta y Dashboard accesible. Ambos cerraron sesión y el acceso posterior al Dashboard quedó bloqueado. Dos cuentas Google no autorizadas fueron rechazadas. La corrección local devuelve HTTP 303 a /login?google=denied y presenta el mensaje comprensible, sin acceso administrativo. Esta evidencia corresponde a los recorridos informados por el propietario.

020.sql fue aplicada y verificada exclusivamente en prisma_test, después de respaldo completo verificado por tamaño, salida exitosa y SHA-256. La restauración del respaldo no fue probada. Las identidades y vinculaciones institucionales permanecieron intactas y el acceso legacy se conserva. La revocación administrativa manual mediante CLI todavía no fue comprobada.

Bloques 1–5 publicados en la rama codex/iteration-12-identity-foundations hasta b260677c8af903ad22ecb5a33d5fa3513b17dd1c. Actions #73 aprobó 729 pruebas sin MySQL y 251 integraciones MySQL. La corrección posterior de experiencia de rechazo tuvo 21 pruebas focalizadas aprobadas, typecheck, lint, build y diff-check correctos. En este cierre se actualiza documentación y se prepara un único commit de la corrección con su CI remota pendiente de verificar sobre el nuevo SHA. No se repiten suites locales ya aprobadas.

**Aceptación funcional local aprobada.** Permanecen pendientes la comprobación manual de revocación administrativa, integración autorizada a main, respaldo/preflight y preparación de migraciones/configuración productivas, despliegue y aceptación productiva. Antes de habilitar producción se debe verificar allí el estado de migraciones e intentos históricos consumidos sin asociación. La retirada del acceso compartido requiere decisión expresa posterior. No se realizaron operaciones productivas en este cierre.

Los apartados siguientes conservan antecedentes de implementación y validación. Sus menciones de aceptación local, migración 020 en prisma_test o pruebas de navegador pendientes quedan superadas únicamente por los resultados anteriores.

## 12.2.B3 — Bloques 4 y 5 implementados localmente (10/11/2026)

Base comprobada: `codex/iteration-12-identity-foundations`, HEAD `537c573cd5fc6d344427b6173ba1c3a5f893f43d`, árbol inicialmente limpio. El propietario confirma Bloques 1–3 publicados y Actions #70/#71/#72 aprobados; cierre B3 de 700 pruebas sin MySQL y 251 MySQL. No se repitieron esas auditorías ni se afirma un nuevo despliegue productivo. Las menciones inferiores a publicación pendiente de B1–B3 son antecedentes superados por esa confirmación.

**Bloque 4:** `identity:admin revoke-sessions <base> <UUID>` amplía la CLI privilegiada existente. Exige terminal interactiva de entrada/salida, base explícita coincidente con configuración y conexión verificada, y frase exacta con base/comando/UUID. Revalida destino después de confirmar y reutiliza `revokeIdentitySessions(UUID, null)`: existencia bajo lock, revocación y auditoría transaccionales, reintento seguro. Sin nuevas rutas ni cambios de vínculos, credenciales o acceso legacy. Este último sigue siendo temporal; la contraseña compartida permite crear nuevas sesiones y no equivale a recuperación individual definitiva.

**Bloque 5:** interfaz Google disponible solo con disponibilidad y CSRF del servidor; formulario HTTP POST nativo compatible con redirección 303. Reconoce identidad sin exigir contraseña legacy y muestra el nombre junto al cierre de sesión. Estados de credencial inválida/401, conflicto/409 e indisponibilidad/503 bloquean los métodos hasta verificación o logout. Los 409/503 de negocio provocan verificación de sesión, sin confundirse automáticamente con un fallo de autenticación. Logout usa el backend existente y elimina la caché privada después de éxito. Formulario compartido explícito conservado durante la transición. Cambios de estilo acotados y sin dependencias nuevas.

Validación final: typecheck, lint, build y diff-check aprobados; suite sin MySQL **729 aprobadas, cero fallidas y 305 omitidas**. Revisión independiente sin defectos materiales confirmados. **APTO para revisión y eventual commit local**; ocho archivos modificados y uno nuevo, índice vacío y HEAD intacto. Evidencia y límites en [entrega B4/B5](iterations/2026-11-google-login.md#bloques-4-y-5--entrega-local-10112026). Pruebas sintéticas de CLI y renderizado/handlers; no se ejecutaron MySQL, migraciones, cuentas Google reales ni vinculaciones. **Aceptación visual en navegador y recorrido real Google pendientes**; la simulación de hooks no acredita montaje real ni comportamiento completo de React Query.

Antes de la primera prueba real se requiere autorización posterior del entorno: preparar/aplicar controladamente `020.sql` y verificar esquema/registro; comprobar intentos históricos consumidos sin asociación y resolver explícitamente su transición; configurar/habilitar Google Login; probar ingreso, nombre, rutas protegidas y logout con Hernán y Jesica. Después siguen retirada expresa del acceso compartido e integración/despliegue autorizados. Ninguna base conservada ni producción fue consultada/modificada; sin staging, commits, push, merge o PR en esta intervención. Facilitadores fuera de alcance, sin decidir su autenticación futura.

## Antecedente — 12.2.B3: corrección de logout aceptada localmente (10/11/2026)

Sobre `codex/iteration-12-identity-foundations`, HEAD `cdacb5235c4bac321b099a63be61aee7395e10e5`, se preservó el Bloque 3 local y se corrigió el bloqueo de logout mediante la asociación persistente `identity_oidc_attempts.issued_session_hash`. Nueva migración aditiva **020.sql**, nullable/única/FK con protección de contexto; 017–019 intactas. Consumo, sesión aleatoria, auditoría y asociación se confirman o revierten juntos. Logout revoca la sesión asociada antes de declarar éxito, aunque su Set-Cookie todavía esté en vuelo; no revoca sesiones ajenas. La limpieza conserva asociaciones necesarias y el preflight exige 020 solo para Google Login.

Aceptación MySQL final: **85 aprobadas, cero fallidas/omitidas** (B2/B3 67, OIDC 13 y fundamentos 5), exclusivamente en instancias MySQL 8.4.11 nuevas acreditadas por Paso 3C y ya eliminadas. Se demostraron tres fallos del comportamiento anterior y dos bordes adicionales de configuración rotada/correlaciones duplicadas antes de corregirlos. Sin ampliación criptográfica ni cambios al guard o a las vinculaciones aprobadas. Evidencia en [B3](iterations/2026-11-google-login.md#corrección-definitiva-de-logout--10112026).

Controles finales aprobados: typecheck, lint, build y diff-check; suite sin MySQL **700 aprobadas, cero fallidas, 305 omitidas**, sin presentar omisiones como aceptación. Comprobación final de cero procesos/directorios temporales remanentes; script efímero eliminado. Avisos conocidos de Rollup/Zod y finales de línea, sin nuevos errores. Git: nueve archivos modificados y dos nuevos, índice vacío y HEAD sin cambios.

**APTO para revisión final y eventual commit posterior**, sin staging, commits ni publicación. 020 no se aplicó a ninguna base conservada ni producción. No hay evidencia suficiente para afirmar ausencia de intentos login históricos consumidos en esas bases: no se consultaron. Registros antiguos sin asociación fallan cerrado y no se reconstruyen por inferencia; su comprobación/transición es requisito operativo anterior a habilitar Google Login. Navegador/Google reales y frontend de Bloque 5 pendientes; B4 no implementado. Google OAuth queda restringido a los dos administradores institucionales; no se implementa para facilitadores.

## Antecedente — aceptación MySQL realizada; cierre NO APTO (10/11/2026)

Base confirmada localmente: rama `codex/iteration-12-identity-foundations`, HEAD `cdacb5235c4bac321b099a63be61aee7395e10e5`, working tree inicialmente limpio. El propietario confirma Bloques 1/2 publicados y Actions #70/#71 aprobados (684 sin MySQL, 221 MySQL, incluidas 37 B2/B3); no se repitió la consulta remota. Esta actualización supera las menciones históricas inferiores de publicación pendiente.

Bloque 3 incorpora guard individual transaccional, principal discriminado, comprobación institucional continua, conflicto explícito de autoridades y logout con revocación de las credenciales presentadas. El intento Google presentado se invalida en logout; si ya fue consumido, logout falla cerrado y exige reintento tras recibir la cookie del callback. Sin fallback ante identidad inválida ni caída DB. Contrato HTTP, límites de concurrencia y validación en [B3](iterations/2026-11-google-login.md#bloque-3--guard-sesiones-y-logout-local).

Aceptación focalizada MySQL 8.4.11: **82 aprobadas, cero fallidas/omitidas**, resultados finales por suite: B2/B3 57, fundamentos 5, vinculaciones 7 y OIDC 13. Los 17 casos pendientes pasaron, junto con cookies individuales duplicadas y fallo legacy posterior a revocación individual. Cada suite tuvo instancia/datadir/puerto/UUID/marcador nuevos y usuario limitado a su esquema `prisma_disposable_b3_*`; procesos y directorios eliminados al finalizar, con comprobación final de cero remanentes. Suite sin MySQL: 700 aprobadas, cero fallidas y 295 omitidas (se reportan separadas de las integraciones ejecutadas). Typecheck, lint, build y diff-check finales aprobados. Evidencia detallada en [B3](iterations/2026-11-google-login.md#aceptación-mysql-y-cierre-de-cobertura--10112026).

**Bloqueante reproducido:** una cookie OAuth consumida retenida junto con identidad válida provoca 503 repetidos de logout, aunque la sesión presentada sí queda revocada e inutilizable. La prueba diagnóstica pasa al reproducir el bloqueo, no acredita su corrección. El modelo no conserva relación entre intento consumido y sesión emitida; eliminar o ignorar esa cookie puede perder una sesión todavía en vuelo. Una correlación persistente, escrita atómicamente con consumo/emisión, permitiría revocar la sesión exacta desde la cookie temporal. Requiere diseño y migración aditiva fuera de esta autorización: no implementados. No se acepta la expiración corta como solución. Dictamen **NO APTO para cierre técnico, commit y publicación controlada** hasta resolverlo. Bases conservadas e identidades reales intactas; migraciones solamente en instancias descartables. Sin cambios productivos, staging, commits, workflows, CLI ni frontend; navegador/Google reales y Bloques 4/5 siguen pendientes.

## Antecedente — 12.2.B3 Bloque 2 local (10/11/2026)

Transporte HTTP optativo y callback compartido binding/login implementados en working tree. CSRF de login obtenido mediante extensión compatible de sesión; cookie individual solo después del commit de Bloque 1. Cookies administrativas presentadas bloquean cambio de método hasta Bloque 3. Login individual aún sin guard/logout integrado. Bloque 1 publicado en 5d85c64 y Actions #70 aprobado. Validación Bloque 2: 37/37 MySQL descartable, cero omitidas; sin MySQL 684 aprobadas/275 omitidas; typecheck/lint/build/diff-check aprobados. Instancias temporales eliminadas, bases conservadas intactas. Contratos, configuración y límites en [B3](iterations/2026-11-google-login.md). Sin commit/publicación del Bloque 2.

## 12.2.B3 — Bloque 1 local (10/11/2026)

Núcleo interno pendiente de commit. completeGoogleLogin recibe la referencia de evidencia de B1 y revalida el vínculo supervisado, estado y rol bajo bloqueo institucional. Consumo, sesión CRM de ocho horas absolutas y auditoría comparten transacción. Transporte, guard, CLI y frontend quedan pendientes. Se mantiene la convivencia con el acceso compartido hasta B4. Sin publicación.

Aceptación MySQL del Bloque 1 completada el 10/11/2026: `tests/binding-b2-db.test.ts`, 24 aprobadas, cero fallidas y cero omitidas, incluidos los siete casos nuevos. Instancia independiente MySQL 8.4.11, puerto temporal 58811, esquema `prisma_disposable_b3`, UUID `9c0d4224-dcd2-11f1-ba93-ec4c8cf2114b`, marcador Paso 3C y usuario limitado al esquema. Migraciones 001–019 y fixtures exclusivamente sintéticos. Pasaron emisión única concurrente/hash/TTL, rechazo de subject desconocido/propósito cruzado/vencimiento, rollback de inserción de sesión y auditoría, y carreras con suspensión/retiro de rol/reemplazo. Proceso detenido y datadir temporal eliminado al terminar. Sin cambios de código durante la aceptación ni acceso a bases conservadas. No equivale a CI remoto aprobado. Remoto consultado: main en 77c451983167bdc008098654a9b4b8fad55ff1a0; rama de trabajo aún ausente. El workflow local ejecutará los siete casos en su entrada B2; la configuración externa de despliegue SiteGround requiere confirmación del propietario antes de publicar la rama.

## SEC-01 — parser HTTP corregido localmente (10/11/2026)

Corrección independiente implementada y validada, sin commit ni publicación, sobre `b5040171f222f5bc8bce86eb88818b311877cae4`. Express 5.2.1 incorpora ahora `body-parser@2.4.0` mediante actualización transitiva puntual del lockfile; `qs` pasa a 6.17.1 para satisfacer el nuevo requisito. Sin cambios en package.json, middleware ni contratos HTTP. El aviso GHSA-27r3-jxmh-p828 confirma 2.4.0 como corregida.

Typecheck, lint y build aprobados; suite sin MySQL: 684 aprobadas y 255 omitidas, incluidas diez regresiones HTTP nuevas. Prueba coordinada de bytes tardíos tras finalizar el decoder aprobada. Las bases conservadas, B2/B3/B4 y el Paso 3C no se modificaron; GitHub Actions y producción no se validaron en esta intervención. Detalle, límites y tratamiento HTTP previo de errores en [SEC-01](iterations/2026-11-sec-01-http-parser.md). Las menciones anteriores a body-parser pendiente quedan superadas exclusivamente para esta corrección local; su publicación continúa pendiente.

## Paso 3C — protección de integraciones (10/11/2026)

Implementado en working tree local, sin commit ni publicación: acreditación central de conexiones MySQL de Vitest, destino CI efímero explícito y protección de limpieza QA. La revisión final detectó concurrencia entre reset, migraciones y lecturas en la fase general: corregida mediante matriz secuencial con servicio MySQL nuevo por suite y baseline sintético propio para Estadísticas anual. Las cuatro bases locales se conservan, incluida prisma_test con las vinculaciones reales de Hernán y Jesica. Las menciones históricas a prisma_test como descartable no autorizan nuevas corridas. Procedimiento único: [WORKFLOW §6](WORKFLOW.md#6-tests-db).

No se conectó a MySQL ni se ejecutaron migraciones, suites destructivas, respaldos o restauraciones en esta intervención. B3/B4 y autenticación heredada permanecen fuera del cambio. Corrección final validada: typecheck/lint/build/diff-check aprobados; suite sin MySQL 674 aprobadas/255 omitidas, focalizada 35 aprobadas (26 guardas anteriores y 9 nuevas). Dictamen para commit local: APTO CON OBSERVACIONES, por ejecución remota pendiente. Evidencias en el [informe técnico e inventario](iterations/2026-11-db-test-safety.md). Las pruebas locales no equivalen a integración real de GitHub Actions/MySQL.

## Iteración 12.2.B2 — vinculación supervisada local

Implementación local consolidada en el commit `e3779cb`, rama `codex/iteration-12-identity-foundations`, sin push, merge ni despliegue. Incluye vinculación supervisada Google OIDC, CLI administrativa, aprobación mediante huella, bootstrap institucional, controles CSRF, cookies, límites y mantenimiento. El cierre técnico original registró 95 pruebas focalizadas aprobadas.

Aceptación funcional local posterior con Google real completada en `prisma_test`: Jesica y Hernán realizaron individualmente la autenticación, presentaron sus candidaturas y fueron aprobados mediante el procedimiento supervisado. Ambas identidades quedaron habilitadas, con `google_bound = 1`, y el bootstrap se cerró con `initialized = 1`.

Durante el ensayo se corrigieron tres problemas HTTP: `Referrer-Policy` cambiado a `same-origin`, CSP habilitada para formularios hacia `https://accounts.google.com` y patrón HTML UUID compatible con navegadores modernos. Se incorporaron dos pruebas de regresión independientes de MySQL, ambas aprobadas. La expectativa de la suite de integración existente fue actualizada, pero no se reejecutó para preservar las vinculaciones reales de `prisma_test`. Estas correcciones posteriores aún no tienen commit.

Validaciones posteriores aprobadas: typecheck, lint, build y dos regresiones HTTP; `git diff --check` sin errores, con advertencias de finales de línea. No se realizaron nuevas pruebas integrales ni despliegues.

B2 dispone de aceptación funcional local para las dos vinculaciones reales, pero no constituye una certificación integral de seguridad ni aceptación productiva. B3 (inicio de sesión Google y sesiones administrativas individuales), verificación operativa SiteGround y corrección independiente de body-parser permanecen pendientes. El login heredado continúa sin modificaciones.

## Iteración 12.2.B1 — núcleo Google OIDC local

Revisión técnica final local del 08/11: **APTO CON OBSERVACIONES**, consolidada posteriormente en `adf27d4`, sin publicación. Sin bloqueantes B1 demostrados ni cambios de código en la revisión. Las 18 entradas de npm audit son versiones preexistentes a B1; ninguna de las tres dependencias nuevas OIDC figura en el informe. Seguimiento separado prioritario de body-parser antes de publicación (JSON comprimido previo a auth; diagnóstico aislado 500 controlado, sin crash reproducido). B2 requiere adaptar la composición de submitCandidate para compartir transacción con el consumo y conectar mantenimiento. No se repitieron las 76 pruebas ni se escribieron DB; [clasificación completa y evidencia](iterations/2026-11-google-oidc-core.md#revisión-técnica-final--08112026).

Núcleo interno consolidado en `adf27d4` sobre `7dd8234`, sin publicación: openid-client 6.8.9, PKCE S256/state/nonce, firma JWS RS256 explícita, cifrado AES-GCM y evidencia persistente de un solo uso. 019 aplicada exclusivamente en prisma_test; 017/018 intactas. Sin rutas, UI, Google Login funcional ni cambios al login heredado. Consumo en transacción del futuro llamador, sin conectar B2. [Implementación, pruebas y límites](iterations/2026-11-google-oidc-core.md). Validación focalizada: 76 aprobadas, cero fallidas/omitidas en corridas finales, con suites DB secuenciales. Typecheck/lint/build/diff-check aprobados; CI remoto, Google real y ensayo MySQL vacío pendientes.

## Iteración 12.2.A — operaciones internas locales

Consolidada en `7dd8234` sobre `6641189`, sin publicación: vinculación y reemplazo supervisados, candidaturas de 15 minutos, cierre persistente del bootstrap y protección transaccional del último administrador. 018 aditiva aplicada solo en prisma_test; 017 intacta. Corregido consumo atómico con vencimiento por reloj MySQL; vinculaciones separadas obligatoriamente de la fase paralela en CI. Siete integraciones de vinculaciones y 16 previas aprobadas secuencialmente; general 593 aprobadas, cero fallidas, 225 omitidas; typecheck/lint/build y diff-check aprobados. Workflow nuevo comprobado estructuralmente, no ejecutado en GitHub Actions. Adaptadores reales de autorización, prueba Google y canal privilegiado de SiteGround pendientes; login heredado intacto. Ensayo MySQL vacío sigue pendiente. [Diseño, evidencia y límites](iterations/2026-11-identity-binding-operations.md).

## Corrección independiente — Dashboard domingo local (08/11/2026)

Consolidada en `6641189`: domingo=0 se selecciona correctamente, selector de siete días y vacío del día actual explícito. Tests con reloj determinista y fixture visual sintético. Validación conjunta final ya realizada: 593 aprobadas, cero fallidas, 218 omitidas; 34 focalizadas aprobadas; typecheck/lint/build y diff-check aprobados. Selección manual lunes → domingo y vacío comprobados en navegador; validación visual completa de tablet/escritorio pendiente por escalado de la herramienta, no declarada realizada. Sin publicación. [Detalle y límites](iterations/2026-11-dashboard-sunday.md). Identidad está registrada separadamente en `2b0ddb8`.

## Iteración 12 — Etapa 1 local (08/11/2026)

Fundamentos internos de identidad, roles y sesiones individuales consolidados en `2b0ddb8` en `codex/iteration-12-identity-foundations`, base `1d0d402`, sin publicación. 017 aditiva aplicada y probada exclusivamente en prisma_test; cinco tablas nuevas, login heredado intacto y ninguna ruta nueva. La suite prepara explícitamente 001–016 mediante el runner, sin depender de otras suites ni reinicializar datos. Typecheck/lint/build y diff-check aprobados; 16 pruebas focalizadas de identidad y compatibilidad aprobadas. Arranque desde MySQL completamente vacío pendiente por falta de destino limpio autorizado; no se presenta como probado. APTO CON OBSERVACIONES. Google Login, vinculación inicial, recuperación y transición pendientes de Etapa 2; PWA corresponde a 13. [Alcance, evidencia y límites](iterations/2026-11-identity-foundations.md).

## Iteración 11 — Estadísticas v2 mensual y anual: publicada en producción (07/11/2026)

Estadísticas v2 mensual y anual completada, con diseño definitivo y paleta sobria aprobados por el propietario. Resumen mensual con seis KPI, cuatro paneles principales y Eventos Especiales; evolución anual de obligaciones/cobros, participantes únicos, continuidad e incorporaciones/reincorporaciones. Endpoint autenticado y de solo lectura `GET /api/statistics/annual?year=AAAA`. Sin migraciones nuevas, modificaciones de esquema ni cambios de MCP.

Commits integrados mediante fast-forward a `main` y publicados mediante push del propietario:

- `e3a3bb292412a9918009c8d85734463ed4d1baf5` — `docs(workflow): document frontend visual testing procedure`.
- `77c451983167bdc008098654a9b4b8fad55ff1a0` — `feat(statistics): complete monthly redesign and annual trends`.

Validación local registrada: typecheck, lint y build aprobados; 582 pruebas aprobadas y 213 omitidas, que no equivalen a pruebas aprobadas. Integración focalizada de lectura en `prisma_test` aprobada. Auditoría final de economía, clasificación histórica y Eventos: **APTO**, según informe de Codex. QA visual sintética realizada en escritorio, tablet y móvil. No se repitieron pruebas ni auditorías técnicas en este cierre documental.

GitHub Actions: workflow `Validate PRISMA CRM` del commit `77c4519`, ejecución [42353884056](https://github.com/hernan-go/prisma-crm/actions/runs/42353884056), resultado `success`, según la información aportada por el propietario; sin consulta independiente de Codex en este cierre.

El propietario confirmó en el panel de SiteGround el despliegue Node.js de `77c4519` con estado **COMPLETADO**. También confirmó mediante capturas una **aceptación visual productiva satisfactoria del propietario**: resumen mensual de noviembre de 2026 con seis KPI, Cobranzas, Inscripciones, Gastos, Honorarios y Eventos; vista anual 2026 con los cuatro gráficos, información histórica real y tratamiento explícito de meses sin datos. Estas evidencias no acreditan pruebas productivas de escritura, auditoría exhaustiva de seguridad, recuperación ni verificaciones de otros módulos en este cierre.

Límites deliberados: meses inexistentes no representan cero; las clasificaciones dependen del historial disponible; los períodos abiertos pueden cambiar y la evolución histórica no representa snapshots contables congelados al cierre. Flujo de caja, utilidad neta e histórico del IPC no forman parte de esta iteración. No son fallas ni pendientes que reabran el desarrollo.

Trazabilidad técnica y antecedentes: [Iteración 11](iterations/2026-11-statistics-monthly-v2.md). Sus menciones a commit, integración o despliegue pendientes describen el corte local anterior y quedan superadas por este cierre productivo. Se conservan debajo el antecedente 11.1 y el cierre técnico de 10.2.

## Aceptación del asesor consultivo P0 — 06/11/2026

Según confirmación del propietario en la consolidación del 07/11, la issue #2 fue cerrada por aceptación funcional del asesor empresarial en su alcance consultivo. MCP privado versión 6, Know-How real/propuestas y consulta de Eventos operativos. No implica rentabilidad certificada, atribución financiera por actividad ni simulaciones deterministas automáticas, que no están implementadas; sin escritura económica autónoma. [Contrato y límites](AI_COMMERCIAL_PLANNING.md). Las referencias posteriores a P0 todavía pendiente corresponden a cortes históricos anteriores.

## Antecedente histórico — Iteración 11.1: rediseño mensual local (07/11/2026)

Implementación en `codex/iteration-11-1-statistics-monthly` sobre `3077d19`: seis KPI prioritarios, cuatro paneles mensuales y Eventos con detalle individual del contrato existente. Paneles visibles en escritorio/tablet y desplegables accesibles en móvil; paleta sobria limitada a Estadísticas. Sin cambios económicos, DB, migraciones ni MCP; sin commits ni publicación. Revisión visual pendiente por bloqueo de las herramientas de navegador. Alcance, decisiones sustituidas, QA y límites: [Iteración 11.1](iterations/2026-11-statistics-monthly-v2.md).

## Estado vigente — Iteración 10.2 cerrada técnicamente (06/11/2026)

**Fuente de verdad para 10.2.** Commit funcional de CRM desplegado: `92d97edea2a333782d469c8ff35fee995b5be29a` (`92d97ed`; `main` y `origin/main` en el momento del corte). Commits documentales posteriores pueden avanzar `main` sin cambiar este commit funcional de referencia. Despliegue SiteGround `COMPLETADO` el 06/11/2026; inspección visual satisfactoria de Dashboard, Eventos, Estadísticas, Personas, Cobros, Pago Facilitadores, Gastos, Know-How y Configuración. La inspección visual **no equivale** a prueba productiva de escrituras de Eventos.

MySQL productiva: `014.sql`, `015.sql` y `016.sql` importadas y verificadas; 16 registros en `schema_migrations`. Respaldo anterior a las migraciones: hash verificado y restauración probada en una base local aislada; ubicación e identificación exacta conservadas fuera del repositorio público. No es una copia posterior a migración ni rollback automático.

QA: 184 integraciones MySQL previamente pendientes aprobadas (26 + 158); resto de pruebas, lint, typecheck y build según evidencia previa de la iteración. No reejecutar migraciones ni suites históricas sin cambio técnico que lo justifique.

MCP: `hernan-go/prisma-mcp` `main` `4350bcbf1ae1e5e99fc6bc5ad17c0d1850b8608f`. Site privado existente «PRISMA — Análisis de Gestión», **versión 6**, despliegue identificado y verificado como `succeeded` (identificadores operativos completos conservados en la documentación privada del MCP); cuatro herramientas anteriores conservadas y quinta `consultar_eventos_especiales` disponible tras usar **Actualizar herramientas** en la configuración del complemento de ChatGPT. Consulta real de Eventos de `2026-11` satisfactoria: cero eventos y montos cero; también se verificaron lecturas de estadísticas y Know-How. No se ejecutaron propuestas de escritura como prueba. Versión 5 recuperable según confirmación de Work, sin ensayo de rollback.

Incidente Git local `tests/remaining-skeletons.test.ts`: resuelto sin cambios de contenido, commit ni tests adicionales. El índice registraba tamaño 9548 y el archivo medía 9326 bytes; `git diff --exit-code` y hashes filtrado/sin filtros coincidían con HEAD. Tras `git -c core.autocrlf=false update-index -- tests/remaining-skeletons.test.ts`, `git status --short` quedó vacío, diff staged vacío y tamaño del índice corregido a 9326. No atribuir a una única causa la discrepancia de metadatos más allá de la evidencia observada.

**Alcance de cierre:** implementación, QA, migraciones productivas, despliegue CRM, despliegue MCP y lectura real de Eventos confirmados. No se comprobó una escritura real de Eventos en producción, una restauración del Site versión 5 ni una auditoría integral de seguridad. Esas limitaciones no se deben presentar como pruebas realizadas. Historial y evidencia ampliada: [cierre 10.2](iterations/2026-11-special-events-stage-3.md). Procedimiento preventivo: [workflow](WORKFLOW.md).

**Los apartados siguientes son antecedentes históricos anteriores a este cierre y no describen el estado vigente de 10.2.**

## Estado local — Iteración 10.2, corrección técnica previa a commits (06/11/2026)

Implementación local en `codex/iteration-10-2-events-stage-1`, base `244f80c`, sin commits. Conserva etapas anteriores: numeración persistente, tres indicadores de evento, Carteras separadas, bajas sin restaurar pagos, cancelación transaccional con reclasificación de gastos y reapertura temporal explícitamente autorizada. MCP local en `codex/iteration-10-2-events`, base `cd2816b`, sin publicación. Los cinco hallazgos de auditoría están corregidos: activación común 014+015+016 con rechazo explícito de estados intermedios, cobros/reintegros consistentes API–MCP y registros excluidos diferenciados, fecha inicial argentina de Gastos, Skeleton de cuatro KPI y documentación consolidada.

Validación actual: CRM 509 pruebas aprobadas, 212 omitidas; 24 financieras y cuatro de migraciones aprobadas separadamente en `prisma_qa_events_102_20261106`, creado vacío por el propietario y único destino de escritura autorizado para esta intervención. Las 184 integraciones generales restantes no se ejecutaron. MCP 44/44; typecheck/lint/build CRM y lint/build Site MCP aprobados. `014–016` inmutables, previamente aplicadas en prisma_test y ahora también en QA; no nuevas escrituras en prisma_test ni dev/demo/producción. QA conservado con 16 migraciones y sin fixtures de negocio. APTO CON OBSERVACIONES para preparar commits locales; aceptación manual y publicación pendientes.

Pruebas, límites y revisión manual: [Iteración 10.2](iterations/2026-11-special-events-stage-3.md). Pendiente aceptación manual del propietario y publicación separadamente autorizada. No se modificaron dev/demo/producción; el estado productivo siguiente sigue vigente.

## Estado vigente — Iteración 10.1 cerrada en producción (02/11/2026)

CRM publicado en ae3cea9eb81115f0edb5a665016fa1661e9e6b19; migraciones 001–013 aplicadas y registradas en producción según confirmación del propietario. Centro de Conocimiento real y propuestas operativos. Worker respaldado en c80fc8b61392bb3425cec187c0341e83ef80710b; Site privado versión 5, commit interno e57be72e758ad2ea2e8f0d1fa16aae2651b8d937. Lectura y propuestas usan credenciales independientes ya configuradas. La compilación oficial pendiente en Windows quedó completada en Work/Sites según informe aportado por el propietario.

Evidencia previa CRM: 662 pruebas aprobadas, lint/typecheck/build aprobados; Worker: 40/40 y typecheck/lint/build/artefacto aprobados en Work/Sites. Circuito real autorizado sobre documento sintético: propuesta pending → aprobación administrativa → approved, revisión 3 y versión 2; lectura posterior correcta. Documento luego desactivado, recibo conservado y lectura directa no disponible. No se modificaron los seis documentos empresariales reales. Detalles y límites: [cierre de Iteración 10.1](iterations/2026-11-knowledge-proposals.md#cierre-productivo--02112026).

prisma_dev tiene 013 aplicada y QA aprobada por el propietario; respaldo exportado sin prueba de restauración. prisma_demo no fue migrado ni revalidado: pendiente ambiental independiente. Siguen pendientes asistente comercial completo, Estadísticas, Google Login e informes/PDF según roadmap, sin cambio de prioridad.

Los apartados siguientes son antecedentes fechados: sus menciones a 012/013, conexión de conocimiento, compilación o publicación pendientes quedan superadas para esta entrega. Este cierre documental no repite consultas DB, pruebas ni despliegues y no constituye auditoría exhaustiva de seguridad o recuperación.

## Antecedentes conservados

## Extensión Know-How MCP — desarrollo local 30/10/2026

API privada `GET /api/integrations/ai/knowledge` implementada para listado paginado y documento activo vigente, con autenticación de servicio existente. Sin migraciones ni cambios administrativos/estadísticos. Publicación pendiente; el Worker se desarrolla y valida por separado. [Contrato, pruebas y publicación](iterations/2026-10-knowledge-mcp.md). El propietario confirmó 012/Know-How publicados y fallback SPA ba7fff7 validado en producción; las referencias anteriores a esos pendientes son históricas.

**Corte:** 2026-10-29

## Estado local aprobado — Know-How IA y Facilitadores (29/10/2026)

Know-How IA, Entrega 1 y sus cinco mejoras UX/UI integradas con la corrección de nombres de facilitadores en `0a164246ae3072d14fb7ab8dc56c21a585daf496`, rama `integration/iteration-9-knowledge-facilitators`, respaldada en GitHub y aprobada manualmente por el propietario en `prisma_dev`. No publicada en producción. Typecheck/lint/build aprobados; 448 pruebas normales, 606 generales MySQL, 9 documentales MySQL y 23 focalizadas aprobadas, en suites secuenciales e integración exclusivamente en `prisma_test`. Conflicto de fixtures resuelto conservando ambas funcionalidades y orden de FK.

`012.sql` aplicada y registrada en `prisma_dev`: 29 tablas, cuatro documentales nuevas y esquema/restricciones verificados; las 25 tablas originales conservaron esquema y registros. Respaldo previo verificado por integridad/cobertura, sin restaurabilidad demostrada. El mismatch inicial de CHECK fue textual: MySQL normaliza OCTET_LENGTH como LENGTH, ambas en bytes; postflight completo aprobado sin alterar la migración. La posterior QA del propietario creó datos ficticios y pilares explícitamente en desarrollo. [Evidencia y alcance de QA manual](iterations/2026-10-knowledge-library.md#cierre-local-integrado-y-qa-del-propietario--29102026).

Siguiente paso pendiente: preflight productivo de solo lectura y preparación de respaldo/procedimiento. `012.sql` sigue pendiente de producción, cuyo estado registrado continúa en `001–011`; no se realizó una nueva verificación productiva en este cierre. Know-How todavía no se conecta al asesor IA; MCP y autenticación intactos. Iteración 9 abierta, conservando sus demás pendientes. Sin autorización de migración productiva ni despliegue en este cierre.

## Prioridad estratégica P0 — planificación comercial con IA

**Hito funcional del 27/10/2026: conexión ChatGPT ↔ MCP privado ↔ API empresarial de lectura completada.** El propietario confirmó consulta real exitosa de octubre de 2026 desde Work y desde ChatGPT normal. Backend desplegado en SiteGround: `GET /api/integrations/ai/monthly-context?period=AAAA-MM`, contrato JSON 2.0, acceso autorizado sin escritura operativa ni API paga de modelos. Este hito no declara completado el asistente comercial P0.

- Sistema administrativo: [hernan-go/prisma-crm](https://github.com/hernan-go/prisma-crm), `main` publicado en `448554fb38e65ac753161c83616594ccec832eac`.
- Worker MCP: [hernan-go/prisma-mcp](https://github.com/hernan-go/prisma-mcp), repositorio privado, respaldo en `25487c43778370fce101e24f697b011ff7201219`, tag `v1.0.0`. [Site privado funcional](https://prisma-prueba-conexion-ficticia.astutewave257.chatgpt.site/). Las fuentes originales del ZIP fueron preservadas y 23 pruebas sintéticas aprobaron; no son validación productiva ni cotejo contable con Dashboard. No existe todavía un procedimiento independiente comprobado para redesplegar ese mismo Site desde Codex.

La planificación comercial con IA conserva PRIORIDAD P0 — MÁXIMA y la [especificación funcional aprobada](AI_COMMERCIAL_PLANNING.md). Quedan pendientes el asistente comercial completo, escenarios y simulaciones con datos/modelos suficientes, el Centro de Conocimiento empresarial real y el contexto externo verificable. `consultar_estadisticas_comerciales` consulta datos reales; `consultar_conocimiento_empresarial` conserva cinco documentos ficticios y no constituye conocimiento real de PRISMA. D020–D024 mantienen sus límites económicos y protección personal, sin supresión de agregados por tamaño. La IA asesora y los administradores deciden. La Iteración 9 continúa abierta.

Estado de producto: Estadísticas tiene 3 de 6 gráficos principales publicados (Gastos, Honorarios y Cobranzas), dos acordeones independientes y Skeleton Loaders exclusivamente en Estadísticas. Los demás gráficos, la extensión de Skeletons y Google Login siguen pendientes; su prioridad no cambia. Los documentos de [implementación](iterations/2026-10-ai-read-context.md) y [publicación controlada](iterations/2026-10-ai-controlled-deployment.md) se conservan como antecedentes, sin actualizarlos en esta regularización.

Antecedente de validación del 25/10: corrección D024 conciliada en 70 períodos existentes de prisma_test mediante SELECT en transacción READ ONLY, sin cambios de datos; varios horarios por inscripción y gastos recurrentes cubiertos solo con datos sintéticos. Typecheck/lint/build aprobados, 330 pruebas normales y 162 integraciones DB omitidas. Adaptación posterior siteground_managed: 427 pruebas normales aprobadas, 162 DB omitidas. La publicación y conexión pendientes de aquellas etapas quedaron superadas por el hito del 27/10 confirmado por el propietario. Esta actualización documental no repite pruebas ni consultas productivas y no acredita un cotejo contable MCP/Dashboard.

## Estado vigente — Skeleton Loaders en Estadísticas publicados

Publicados en `05686232fcf6786c9779fc6c74260ea0329bcc85`, con GitHub `main` verificado por Codex. El propietario confirmó build SiteGround `1792863714-2i7gpw`, Exit Code `0` y funcionamiento productivo satisfactorio: los Skeleton Loaders aparecen brevemente durante la carga real y desaparecen al llegar los datos. `react-loading-skeleton@3.5.0` incorporada con versión exacta; aplicación limitada a Estadísticas y componentes compartidos preparados para reutilización. Los datos disponibles, períodos vacíos y errores conservan sus estados propios; una actualización del mismo período mantiene los datos válidos. El build y el funcionamiento productivo son confirmaciones del propietario, sin auditoría exhaustiva de accesibilidad ni prueba con lector de pantalla real. [Cierre de Skeleton Loaders](iterations/2026-10-statistics-design.md#cierre-productivo-de-skeleton-loaders-en-estadísticas--2026-10-24). La Iteración 9 continúa abierta.

## Antecedente — Segunda entrega de Iteración 9 cerrada en producción

Segunda entrega publicada en `b4b8408` el 24/10/2026. Codex realizó, con autorizaciones expresas y separadas, la integración local por fast-forward y el push de `c3eb268` y `b4b8408`; verificó mediante `git ls-remote` que GitHub `main` quedó en `b4b8408`, sin commits adicionales y con árbol local limpio. El propietario confirmó build SiteGround `1792822475-rkhsme`, Exit Code `0` y revisión personal satisfactoria de Estadísticas en producción para octubre y noviembre de 2026: seis KPI, gráficos de Cobranzas, Gastos y Honorarios y cambios de período correctos, sin problemas detectados en las capturas revisadas. Implementación visual y funcional aprobada. Codex no verificó independientemente el build ni la aplicación productiva. Sin nuevas migraciones SQL. [Registro de cierre](iterations/2026-10-statistics-design.md#cierre-productivo-de-la-segunda-entrega-de-iteración-9--2026-10-24). La Iteración 9 continúa abierta.

PRISMA es el emprendimiento cliente de esta instalación, no el nombre genérico del sistema de gestión.

## Antecedente — Iteración 8 cerrada en producción

Según las operaciones y verificaciones realizadas por el propietario y confirmadas el 23/10/2026: Iteración 8 implementada y publicada en `51e247e`, migraciones `001–011` aplicadas y registradas en producción, build SiteGround con exit code `0` y smoke productivo aprobado. Estadísticas v1, IPC, desglose de Gastos y Gastos Recurrentes con independencia mensual funcionan en producción. Octubre 2026 quedó reclasificado y conciliado económicamente; es un cierre con fecha de corte, no un parámetro permanente. La reclasificación por UI recreó movimientos y cambió IDs/timestamps; no acredita identidad histórica de registros.

Codex comprobó independientemente en la inspección local de Iteración 9: working tree limpio, `main` y referencias locales `origin/main`, `origin/HEAD` y rama de Iteración 8 en `51e247e`, y presencia del código y migraciones correspondientes. No consultó GitHub ni producción ni verificó allí la DB. El despliegue, las migraciones y la conciliación productivos se registran como confirmaciones del propietario, aportadas en los handoffs del 23/10; el handoff del 22/10 es antecedente anterior al despliegue.

## Iteración 9 — Alcance entregado y continuidad

D020–D023 conservan la arquitectura analítica compartida, límites económicos y diseño futuro de conocimiento empresarial/asesor IA. Gastos por concepto y Honorarios por facilitador, publicados en la primera entrega `ab7e321`, se conservan en la segunda entrega `b4b8408`, que incorpora Cobranzas y refinamientos de KPI y acordeones. Dos acordeones independientes, «Ingresos y cobranzas» y «Gastos operativos y honorarios», mantienen su apertura al cambiar de mes. Se conservan los seis KPI, el desglose, tooltips y alternativas tabulares accesibles, responsive y movimiento reducido. Recharts 3.10.1 y react-is 19.3.0 están incorporados; los demás bloques siguen pendientes.

Base documental `3370c45`; primera entrega en `1665851`, `32bc12e` y `ab7e321`, integrada y publicada por el propietario. Segunda entrega en `b4b8408`, precedida por el cierre documental `c3eb268`: Cobranzas representa aplicado/pendiente de obligaciones definidas y su porcentaje; sin base positiva, «No calculable». Créditos, cobros de cuentas indefinidas y cobertura se informan separados de la pila. La extensión compatible del resumen calcula agregados exactos en backend con Decimal, sin compensar personas ni mezclar períodos. Skeleton Loaders con Shimmer publicados posteriormente solo en Estadísticas; quedan pendientes su extensión a otros módulos e Inscripciones por actividad, con alcances independientes; después anual e histórica según [ROADMAP](ROADMAP.md). La conexión IA de lectura se completó posteriormente el 27/10; el asistente comercial completo sigue pendiente. Los registros siguientes preservan la evidencia histórica; las menciones a revisión, commit o publicación pendientes quedan superadas únicamente para las entregas expresamente completadas.

## Antecedentes de cierre y validación

Los registros siguientes conservan el estado y la evidencia de cada intervención anterior. Las menciones a pantalla vacía, producción hasta 009, activación 010–011, integración o despliegue pendientes quedan superadas por el estado vigente anterior; no representan tareas actuales. La aprobación productiva no amplía los casos automatizados a pruebas manuales que no fueron informadas.

## Iteración 8 — Cierre local aprobado

Hernán aprobó manualmente en prisma_dev, para diciembre de 2026: importes y conciliación de $860.000, posiciones independientes, renumeración, retiro de Luz sin importe, persistencia entre períodos y reincorporación. No se declara aprobación manual de los casos cubiertos solo por pruebas automatizadas. Se autorizaron tres commits locales (010–011, implementación integrada y documentación). Integración a main y despliegue pendientes; ninguna operación DB en este cierre. Los apartados anteriores de esta iteración conservan el contexto histórico y sus pendientes de revisión quedan superados únicamente para los recorridos expresamente aprobados.

## Git / producción

- Iteración 7 completada, publicada y validada visualmente en producción. Ocho commits desde `e13f952` integrados por fast-forward a `main`, con HEAD publicado `06f3d1f69ef6e84be55279b4dbd394a888a74b6b` en `hernan-go/prisma-crm`. El propietario realizó el push manual y confirmó SiteGround con `build_script_exit_code = 0` y aprobación visual desktop/mobile, incluida la corrección final de BBDD Personas. [Registro de cierre e historial técnico](iterations/2026-10-maintenance.md).
- Iteración 6 cerrada en producción: Dashboard y MET Norway integrados a `main`, push productivo realizado y HEAD final `e13f952`. El propietario confirmó build SiteGround con exit code `0` y verificación visual productiva del Dashboard y clima. Base `c20b451`, implementación meteorológica en `41860a0`; sin cambios de esquema ni nuevas migraciones. Confirmación registrada el 2026-10-20; no se repitieron pruebas productivas desde Codex.
- Mobile, quitar cuenta mensual estrictamente vacía y configuración eliminable están integrados, desplegados y aprobados por el propietario en producción, confirmado en el pedido de Iteración 6. Noviembre 2026 creado por error fue eliminado satisfactoriamente. Los apartados anteriores de validación local se conservan como evidencia histórica y quedan superados por este cierre.
- Codex no realizó operaciones ni verificaciones productivas adicionales: el build de SiteGround y la revisión visual en producción fueron comprobados por el propietario. Iteración 7 sin nuevas migraciones SQL ni operaciones DB; `001–009` siguen inmutables. Este cierre no implica una auditoría adicional de datos.
- Nueva política: autonomía de Git local/archivos/validaciones/commits en iteraciones aprobadas; pushes e integración a main manuales del propietario después de revisión.

## Iteración 7 — Unificación UX/UI y responsive completada

- Regularización documental de la iteración 6, corrección responsive del header a 701px y actualización del README al entorno MySQL vigente.
- Agrupación de horarios no vigentes y rediseño UX/UI de Configuración.
- Unificación estética y responsive de los módulos administrativos, ajustes mobile del Dashboard y refinamientos de tablas, Agenda y componentes financieros.
- Regresión mobile de BBDD Personas corregida: hasta 700px, Persona/Teléfono/Estado circular accesible, nombres completos y sin scroll horizontal; desde 701px se conservan las seis columnas aprobadas.
- Validación local de cierre aprobada: typecheck, lint, 169 pruebas, build y diff check; 157 integraciones DB omitidas. Revisión funcional/visual local y revisión visual productiva desktop/mobile aprobadas por el propietario. Iteración cerrada; no quedan integración, revisión ni despliegue pendientes de esta iteración.

## Próximos desarrollos pendientes

Autenticación mediante Google decidida expresamente por el propietario y pendiente de desarrollo; el diseño técnico definitivo aún debe realizarse. También permanecen pendientes la definición del resultado económico mensual, las siguientes etapas e integración de Estadísticas e informes/exportaciones PDF, sin cambiar sus prioridades. Alcances y dependencias en [ROADMAP](ROADMAP.md). La siguiente iteración funcional partirá de este estado aprobado, sin reabrir la iteración 7.

## Iteración 8 — Diseño funcional de Estadísticas

Definiciones principales aprobadas por Hernán el 2026-10-22; documentación local preparada para revisión. Resumen ejecutivo económico, siete acordeones con apertura exclusiva, motor determinista reutilizable, subtotales con cobertura y continuidad principal por personas inscriptas en meses consecutivos. Recharts es primera opción pendiente de instalación/validación. No mostrar ganancia neta sin modelo contable aprobado.

El propietario confirmó pagos a facilitadores exclusivamente en su módulo, separados de Gastos; no se constató ni se presume duplicación efectiva. Se incorpora a la planificación una tarea diferenciada de Gastos recurrentes/adicionales, configurable por instalación y con importes propios de cada período. No modifica D006 ni autoriza categorías automáticas.

Etapa 1 autorizada después del cierre documental: resumen ejecutivo local, contratos tipados, motor Decimal y endpoint autenticado de lectura consistente. Validación local aprobada; pendiente de revisión del propietario, integración y producción. Sin nuevas dependencias, migraciones, commits ni despliegue. Base local `dcee416` preservada en `main` y en la rama documental `codex/iteration-8-statistics-design`; `origin/main` y `origin/HEAD` locales siguen en `06f3d1f`, sin sincronización ni nueva verificación productiva. Detalle: [diseño, indicadores v1, etapas y pendientes](iterations/2026-10-statistics-design.md).

Correcciones funcionales posteriores implementadas localmente: Quitar importe borra un único movimiento recurrente confirmado dentro del período abierto, preserva tarjeta/categoría y refresca consultas. Estadísticas incorpora desglose read-only por recurrentes/adicionales con cantidades, subtotales y reconciliación del KPI. El esquema 010 carece de presencia/posición mensual; **Quitar del período** y Posición editable quedan detenidos hasta diseñar, autorizar y validar una migración nueva. El propietario informó que los ocho conceptos ya fueron configurados y probados manualmente en prisma_dev; esta intervención no modificó esa base. Suite DB específica aprobada exclusivamente en `prisma_test`; revisión visual autenticada pendiente. Sin migración, commits ni publicación. [Implementación y propuesta de esquema](iterations/2026-10-recurring-expenses-implementation.md).

## Iteración 8 — Activación 011 en prisma_dev completada

011 aplicada con autorización expresa a prisma_dev el 2026-10-22, después de preflight y respaldo externo SHA256 verificado. Postflight: 22 tablas originales idénticas por conteo/hash, tres settings, 22 presencias; diciembre conserva cuatro movimientos por $860.000. Lecturas autenticadas de recurrentes, categorías y Estadísticas responden 200 y concilian. Backend local restablecido. Sin pruebas destructivas, commits ni publicación; prisma_test/demo/producción no modificadas en esta activación. El estado siguiente describe la etapa anterior y queda superado para prisma_dev. [Registro de activación y respaldo](iterations/2026-10-recurring-period-independence.md#activación-controlada-de-011-en-prisma_dev--completada-2026-10-22).

## Iteración 8 — Independencia mensual 011 implementada localmente

El bloqueo documental previo de presencia/posición queda superado por la autorización y la implementación de 011, backend, frontend y pruebas. 011 aplicada y verificada exclusivamente en prisma_test con respaldo externo verificado. prisma_dev permanece en 010 y producción en 001–009 según el estado previamente confirmado, sin nuevas operaciones sobre esos entornos. El código requiere 011 para recurrentes y alta/edición/eliminación de períodos: devuelve error explícito hasta su activación independiente. No hay commits, staging, push, merge ni deploy. [Informe, evidencia, riesgos y procedimiento posterior](iterations/2026-10-recurring-period-independence.md).

Estadísticas anuales e históricas queda registrada como pendiente en Roadmap y diseño funcional; no implementada.

## Dashboard — Iteración 6 desplegada y verificada

- Operación diaria y resumen administrativo separados, responsive acotado al Dashboard. Widget de fecha/hora argentina actual; programación del día semanal dentro del período seleccionado; nombres siempre visibles también en mobile, según corrección fina posterior aprobada. Cabecera operativa en dos tiles y ayudas KPI ancladas individualmente.
- KPIs mantienen cálculos backend: personas del período e inscripciones a actividades son conceptos distintos. Carteras, saldos y gráfico CSS conservados.
- Agenda y finanzas independientes, claves por período, sin fallback a otro mes. Clima integrado mediante GET /api/weather y proxy/caché en memoria hacia MET Norway para Rosario. Temperatura, icono Lucide y condición exclusivamente dentro del tile gris, después de la hora; fuente y licencia visibles. Sin DB ni dependencias nuevas. Se conserva el estado «Clima no disponible» ante fallas.
- Validación local histórica: typecheck, lint, build y diff check aprobados; 162 tests aprobados, 157 integraciones omitidas; 36 casos nuevos de clima. QA meteorológico aislado en los siete anchos, éxito y error; consulta real a MET Norway aprobada. Desbordamiento previo del selector global en 701px documentado. Revisión visual desktop/mobile y clima aprobada explícitamente por el propietario. Cierre posterior: build y verificación visual productiva confirmados por el propietario, sin verificaciones productivas adicionales desde Codex.
- Detalle de implementación, QA y limitaciones: `docs/iterations/2026-10-dashboard-redesign.md`. Las referencias históricas a integración y despliegue pendientes quedan superadas por el cierre productivo en `e13f952`.

## Producción — referencia vigente y antecedentes de Cobros

- Web pública: `https://prismacomunidad.com.ar`
- CRM: `https://crm.prismacomunidad.com.ar`
- Migraciones aplicadas y registradas: `001.sql` → `011.sql`, según confirmación del propietario del 23/10/2026. Backend vigente: `448554fb38e65ac753161c83616594ccec832eac`, desplegado y con lectura MCP funcional confirmados por el propietario el 27/10; no se informó aquí un ID nuevo de build. Antecedente de Skeleton Loaders: `0568623`, build `1792863714-2i7gpw`, Exit Code `0`, validado el 24/10/2026. Sin nuevas migraciones en Iteración 9. Los puntos siguientes conservan la evidencia histórica de Cobros.
- `008.sql` aplicada en producción; membresías desplegadas y smoke test aprobado, confirmado por el usuario.
- `009.sql` aplicada y registrada también en producción, confirmado por el usuario.
- Deploy productivo de Cobros: `1791429132-5kurej`; build exit code `0`, smoke productivo aprobado e históricos agosto/septiembre/octubre reconciliados, según confirmación del usuario. No se repitieron verificaciones productivas desde Codex.
- Backup previo a `007.sql`: `pre-gastos-periodo-007`.
- `007.sql` fue validada, aplicada y registrada correctamente.

## Iteraciones completadas recientes

### Nomenclatura + Estadísticas

- H1 sincronizados con sidebar.
- Nueva entrada `Estadísticas` con icono y ruta `/estadisticas`.
- En la entrega inicial de nomenclatura, Estadísticas era una pantalla vacía salvo su H1; ese estado histórico fue superado por la v1 publicada en Iteración 8.

### Gastos Período

- Ruta visible actual: `/publicidad` (se mantiene por compatibilidad interna).
- Nuevo modelo: categorías por período + movimientos por categoría.
- Sin categorías predeterminadas.
- CRUD de categorías y gastos implementado.
- Fecha obligatoriamente dentro del período seleccionado.
- Períodos cerrados quedan en modo consulta y bloquean escrituras.
- Reapertura vuelve a habilitar escrituras.
- Aislamiento por período verificado manualmente.
- API antigua de publicidad responde `410` / queda fuera de uso operativo.
- `advertising_investments` permanece como respaldo histórico.

### Clonar configuración al crear período

- Implementada, validada y aprobada manualmente; incorporada a `main` en `a073783`, según Git verificado.
- El modal del `+` permite crear vacío o copiar el período existente cronológicamente anterior, resuelto por backend.
- Si la fuente está vacía, no se busca otro período más antiguo.
- Se copian ofertas, días, múltiples horarios y facilitadores con IDs nuevos, conservando estados y reiniciando `ever_used=0` en ofertas/horarios.
- No se copian personas, inscripciones, cuentas, cobros, pagos, categorías de gastos ni gastos.
- Operación transaccional y rollback verificados.
- Typecheck, lint, tests normales (102 aprobados), integración exclusivamente en `prisma_test` (190 aprobados), build y `git diff --check`: OK.
- Revisión manual: Diciembre 2026 clonó correctamente desde Noviembre 2026 las ofertas, días, múltiples horarios y facilitadores.
- No requirió migración; la posterior `008.sql` se dedica a pertenencia explícita de personas.
- Documento de cierre: `docs/iterations/2026-10-clone-period-config.md`.

### Inscriptos Período — pertenencia explícita

- `period_memberships` es la fuente canónica persona ↔ período, independiente de actividades y cuentas.
- Agregar crea únicamente membresía; cancelar la última actividad conserva la pertenencia.
- Corrección local validada el 2026-10-08: Quitar elimina membresía y, si existe, cuenta estrictamente vacía (`amount_due NULL`, cero pagos y cero inscripciones), atómicamente. Inscripciones, pagos o importe definido (incluido cero) bloquean con `409`. Pendiente de revisión/deploy; producción conserva la regla anterior hasta desplegar.
- Período cerrado bloquea altas/bajas. Personas archivadas conservan membresías históricas visibles; no pueden incorporarse nuevamente.
- Lista principal separada del buscador global; Cobros utiliza personas del período.
- `008.sql` aplicada en `prisma_test` y, con autorización explícita después de preflight de solo lectura, en `prisma_dev`. Integración destructiva y pruebas de recuperación exclusivamente en `prisma_test`.
- Aplicación en `prisma_dev` verificada: tabla de membresías, registro único de `008.sql`, ambas FK compuestas y cero membresías iniciales, sin crear datos de prueba durante la migración.
- Cierre posterior confirmado por el usuario: `008.sql` aplicada en producción, membresías desplegadas en `a599378` y smoke test aprobado.
- Validación: typecheck, lint, 104 tests normales, 202 tests con DB, build y diff check. Revisión manual satisfactoria confirmada por el usuario: búsqueda global, incorporación sin actividades, asignación, bloqueo de baja con inscripción, cancelación conservando membresía, baja posterior y persona global intacta. Detalle en `docs/iterations/2026-10-period-enrollees-membership.md`.

## Migración histórica de publicidad

`007.sql`:

- No crea períodos.
- Migra históricos solo si el período correspondiente ya existe.
- Preflight impide una migración silenciosamente incompleta si encuentra históricos sin período.
- Agosto 2026: 7 movimientos migrados, total $174.216,44.
- Septiembre 2026: 5 movimientos migrados, total $103.551,67.
- Los 4 gastos reales de julio que no tenían período fueron documentados, retirados antes de `007`, luego se creó Julio 2026 manualmente y fueron reingresados mediante el nuevo modelo.

## Entorno local

Ruta estándar:

`C:\dev\personal\prisma-crm`

MySQL:

- Community Server 8.4.11
- servicio `MySQL84`
- puerto `3306`
- usuario app local `prisma_local@127.0.0.1`

Scripts privados:

```powershell
.\private\run-dev.ps1
.\private\run-demo.ps1
```

## Validación conocida de Iteración Gastos

- Typecheck: OK
- Lint: OK
- Tests normales: OK
- Suite MySQL sobre `prisma_test`: 182 tests OK
- Build: OK (warnings no bloqueantes conocidos de Zod/Rollup)
- `git diff --check`: OK

## Completado — Cobros Período

- `payments.recipient`: `VARCHAR(6) ascii_bin NOT NULL`, CHECK jesica/hernan y sin default.
- Históricos materializan cash → jesica, transfer → hernan. `009.sql` preserva campos y timestamps y admite recuperación de DDL parcial.
- Nuevos pagos requieren receptor y medio independientes; ambos selectores empiezan vacíos.
- Forms conserva duplicados por persona/período/fecha/monto/medio. Compatibilidad legacy solo para reconocer receipts existentes, sin modificar hashes.
- Dashboard conserva Carteras del mes y desglosa efectivo/transferencia/total por receptor.
- Modelo financiero único para PRISMA. Cartera Independiente y separación especial de Informática evaluadas y descartadas.
- Validación aprobada: typecheck, lint, 116 tests normales aprobados (114 de integración omitidos), suite completa en `prisma_test` con 230 aprobados y ninguno omitido, build y `git diff --check`. Build con warnings no bloqueantes conocidos de Zod/Rollup.
- `009.sql` aplicada en `prisma_test` y, tras preflight de solo lectura y autorización explícita, exclusivamente esa migración en `prisma_dev`. Se verificaron receptor obligatorio sin default, CHECK activo, registro único y cero pagos antes/después; las otras 20 tablas conservaron datos y esquema, y solo se agregó el registro de 009 en `schema_migrations`.
- Revisión manual en `prisma_dev` aprobada por el usuario: cuatro combinaciones, independencia receptor/medio, movimientos correctos y cuenta mensual conservando A cobrar / Pagado / Debe, sin regresiones funcionales visibles. Jésica: efectivo $15.000 + transferencia $20.000 = $35.000; Hernán: efectivo $5.000 + transferencia $20.000 = $25.000; total cobrado $60.000, igual a la suma de carteras.
- Cierre productivo confirmado por el usuario: `009.sql` aplicada y registrada; `main` en `df04f17`, deploy `1791429132-5kurej`, build exit code `0`, smoke aprobado e históricos agosto/septiembre/octubre reconciliados correctamente.
- Documento: `docs/iterations/2026-10-payment-recipients.md`.

## Historial de validación local — Rediseño mobile (desplegado y aprobado posteriormente)

- Alcance exclusivo `max-width: 700px`; desde `701px` tablet/desktop preservados. Header mobile común sin sticky/fixed: PRISMA + hamburguesa / título + ayuda / período + selector + creación `+`, con alineación compartida entre rutas.
- Menú desplegable con nueve secciones e íconos actuales, cierre de sesión al final y ayudas accesibles con las descripciones existentes.
- CTAs principales alineados a izquierda. Personas: Persona/Teléfono/Estado con indicador de estado accesible y label de archivadas clickeable de 44px. Cobros: Persona/A cobrar/Saldo, sin cambios financieros. Dashboard con métricas 2x2; Agenda/Gastos y demás pantallas con adaptaciones conservadoras. Footer oculto solo en mobile.
- Sin dependencias nuevas, SQL, cambios de API ni datos ficticios. Integración destructiva DB no necesaria para esta iteración UI.
- Validación automática local aprobada: Prettier una vez por pasada sobre los archivos compatibles tocados, typecheck, lint, 116 tests aprobados/114 integraciones DB omitidas, build y diff check. Integración DB desactivada; sin cambios DB, migraciones ni lógica de negocio.
- Revisión visual manual final aprobada por el usuario: 390×900, menú cerrado/abierto y todas las secciones principales; 700/701px, tablet 768px y tablet/notebook 1024px. Sin overflow horizontal observado; header, menú, CTAs y tablas/listados aprobados. Layout anterior preservado desde 701px. Servidores locales sobre `prisma_dev` detenidos al cierre documental; sin autorización de commits ni deploy.
- Documento: `docs/iterations/2026-10-mobile-redesign.md`.

## Historial de validación local — Quitar cuenta mensual vacía (desplegado y aprobado posteriormente)

- Rama actual `fix/remove-empty-monthly-account`, base `19eae35`. Sin add, commit, push, merge ni cambio de rama desde Codex.
- Corrige la imposibilidad de deshacer una incorporación errónea después de eliminar actividades/pagos: la cuenta automática persistía y bloqueaba la baja por su sola existencia.
- D014 actualizada con autorización explícita: únicamente una cuenta con importe NULL, sin pagos ni inscripciones, puede borrarse junto con la membresía. Cero definido sigue protegido. Se conserva `peopleTransaction`, período abierto, lookup por ID/período, bloqueos y FK sin cascadas nuevas.
- Modal y mensaje 409 adaptados; sin cambios de estilos, creación de cuentas, pagos, importaciones, dashboard, dependencias, esquema ni migraciones.
- Validaciones: typecheck, lint, 116 tests normales (122 integraciones omitidas), suite completa 238 aprobados exclusivamente en `prisma_test`, build y diff check. Preflight `SELECT DATABASE()` devolvió exactamente `prisma_test`. Tests/build requirieron reintento fuera del sandbox por EPERM; warnings conocidos de Zod/Rollup no bloqueantes.
- Evidencia productiva de solo lectura comunicada por el usuario: Noviembre 2026, cuentas 147/148 con NULL y 149 con cero; todas sin inscripciones ni pagos. No se conectó a producción ni se modificó `prisma_dev` o SiteGround. Revisión manual, deploy y smoke productivo pendientes de autorización del usuario.
- Documento: `docs/iterations/2026-10-remove-empty-monthly-account.md`.

## Historial de validación local — Configuración eliminable (desplegado y aprobado posteriormente)

- Eliminar período abierto ahora retira atómicamente su configuración y categorías vacías cuando no quedan membresías, inscripciones, cuentas/cobros, cuentas/pagos de facilitadores, gastos, publicidad histórica del mes ni referencias externas sobre horarios. Flags de oferta/horario en 1 por inscripciones canceladas no bloquean el período completo.
- Editar fecha mantiene regla conservadora: período abierto sin configuración ni datos. Cerrado bloquea edición/eliminación hasta reapertura.
- DELETE individual de oferta/horario preparatorios, conservando historial, catálogos y finanzas. Los flags de oferta/horario siguen protegiendo edición y borrado individual; no se resetean.
- Catálogos globales derivan protección desde relaciones, sin bloquear solo por flags legacy. Actividad exige retirar primero sus ofertas; facilitador puede retirarse de horarios nunca usados sin cuentas/historia y solo en períodos abiertos. QA comparte la misma lógica de catálogos.
- UI con acciones y confirmaciones específicas, sin rediseño ni nuevas dependencias. Cuentas de facilitador, incluso NULL, siempre bloquean; categorías con gastos no se eliminan desde el período.
- Evidencia productiva aportada por el usuario: Noviembre 2026 conserva 7 ofertas, 19 días, 17 horarios y 17 asignaciones; 2 ofertas/3 horarios tienen flag 1 por inscripciones eliminadas; cero entidades operativas/financieras, categorías y publicidad histórica del mes. No se conectó a producción; el smoke real queda pendiente de deploy manual.
- Validaciones: typecheck/lint/build/diff-check OK; 117 tests normales aprobados y 157 integraciones omitidas; suite completa 274 aprobados, ninguna omisión, exclusivamente en `prisma_test` tras preflight. Incluye 35 casos nuevos de integración: Noviembre, bloqueos, aislamiento, rollback y concurrencia. Tests/build requirieron reintento fuera del sandbox por EPERM; warnings conocidos de Zod/Rollup no bloqueantes.
- Sin migración `010.sql`, cambios a `001–009`, resets de flags, commits ni deploy. Revisión manual local preparada exclusivamente en `prisma_test`; confirmaciones destructivas pendientes del usuario.
- Documento: `docs/iterations/2026-10-configuration-cleanup-rules.md`.

## Iteración 8 — Refinamiento del resumen e IPC local

El propietario confirmó los cálculos y la actualización de montos de Etapa 1. Se refinó el resumen: seis tarjetas en una fila cuando el área de contenido supera 1300 px, tres en anchos intermedios, dos en tablet estrecha y una en móvil; sin bordes superiores de colores. Encabezado único con estado del período a la derecha (también junto al título mobile) y ayudas por tarjeta con cierre por Escape/clic exterior y retorno de foco.

IPC mínimo autorizado e implementado localmente: `GET /api/statistics/inflation`, detrás de la autenticación actual, consulta página y CSV oficiales del INDEC, identifica publicación y nivel general Nacional y calcula acumulado desde diciembre anterior. Caché de seis horas, reintento tras 15 minutos si falla y respaldo verificado de septiembre 2026 (1,9 % mensual, 23,6 % acumulado, 33,4 % interanual; publicado 13/10/2026, contrastado 22/10/2026). La UI muestra referencia y advierte si usa el último verificado sin actualización confirmada. Sin DB ni persistencia histórica; al reiniciar sin acceso al proveedor queda el respaldo incluido, con sus fechas explícitas. No modifica las fórmulas financieras. Validaciones del refinamiento: typecheck, lint, 188 pruebas (158 casos DB omitidos), build y diff check aprobados; consulta real al adaptador INDEC aprobada. QA con datos ficticios a 390/700/701/768/1024/1440/1920 px sin scroll horizontal, seis tiles en una fila a 1920 px, todas las ayudas operativas, apertura por teclado, cierre exterior/Escape y retorno de foco comprobados. No se ejecutaron pruebas DB; revisión del propietario, integración y producción pendientes. Acordeones y Recharts continúan pendientes.

## Iteración 8 — Registro previo: evaluación de Gastos antes de autorizar esquema

Este registro previo queda superado por la implementación local descrita debajo. El pedido de esa etapa autorizó reorganizar Gastos y exigió detener la parte que requiriera ampliar MySQL. La inspección confirmó que las categorías son exclusivamente por período y carecen de catálogo/vínculo recurrente. Se preparó una propuesta aditiva: tabla transversal de conceptos y referencia nullable/única por período en las categorías actuales. No se implementó todavía la reorganización ni se creó/ejecutó una migración. Las categorías y movimientos actuales permanecen intactos; D006 sigue vigente.

Propuesta, DDL, tratamiento de históricos, efectos en Estadísticas/clonación y pruebas posteriores: [Gastos recurrentes](iterations/2026-10-recurring-expenses-design.md). Maqueta independiente para revisión: tmp/expenses-reorganization-preview.html, sin datos, almacenamiento ni acciones activas. La captura mencionada no estaba incluida en el adjunto. Estadísticas/IPC y el resto del trabajo pendiente se preservaron. La implementación de configuración/vínculos y nueva pantalla queda pendiente de autorización expresa; no se declara desplegada.

## Iteración 8 — Registro de implementación inicial de Gastos Recurrentes (prisma_test)

Implementación real en /publicidad: ocho tarjetas mediante configuración explícita PRISMA, catálogo transversal, importe mensual con corrección por el mismo ID y asociación histórica por IDs. Adicionales conserva su CRUD. 010 aplicada y registrada solo en prisma_test (MySQL 8.4.11), con respaldo verificado, recuperación de DDL parcial y replay completo; campos económicos originales preservados. Catálogo de prisma_test vacío al terminar la limpieza de fixtures; no se configuró la instalación real.

Validaciones y revisión responsive: [cierre técnico](iterations/2026-10-recurring-expenses-implementation.md). Sin modificación de prisma_dev, prisma_demo o producción; sin commits, push, merge ni deploy. Producción continúa en 001–009. Se preservan Estadísticas e IPC y el HEAD dcee416 en codex/iteration-8-statistics-design. Próximo paso: revisión y autorización separada para activación en prisma_dev.

## Iteración 8 — Migración 010 aplicada controladamente en prisma_dev

Autorización posterior de Hernán completada el 2026-10-22. MySQL 8.4.11, host local, DATABASE prisma_dev, permisos verificados, 001–009 registradas y ninguna estructura parcial de 010. Archivo idéntico al validado en prisma_test. Backend y watcher pausados; sin otras sesiones de prisma_dev durante preflight/respaldo, con bloqueo cooperativo de escrituras durante DDL. Respaldo completo verificado fuera del repositorio; 010 aplicada y registrada mediante runner del proyecto.

Postflight: tabla/campos/FK/índices/CHECK correctos; 21 tablas originales de negocio con hashes idénticos. Publicidad ID 3 $50.000, Insumos ID 4 $40.000, diciembre 2026 total $90.000 intacto. Smoke HTTP autenticado de lectura: categorías, recurrentes, catálogo y Estadísticas responden 200; sesiones del smoke solo en memoria, sin cambios de admin_sessions. Catálogo vacío, sin configurar PRISMA ni crear movimientos. Backend restablecido en 3001 para UI localhost:5173. [Respaldo, SHA256, recuperación y evidencia](iterations/2026-10-recurring-expenses-implementation.md#aplicación-controlada-posterior-en-prisma_dev).

No se modificaron prisma_test, prisma_demo ni producción en esta operación. Producción sigue en 001–009. Sin cambios de código, suites destructivas, commits, push, merge ni deploy. Próximo paso: revisión del propietario y autorización expresa para configurar los ocho conceptos, separada de la aplicación productiva.

## Correcciones de aceptación manual — 05/11/2026

Restaurados cuatro KPI de talleres con sus dos ayudas, Carteras del mes y Saldos del mes independientes, y composición original consultada en HEAD por ausencia de captura en el adjunto recibido. Total horizontal y bloque rosa con selector en encabezado y paneles independientes. Selector lunes–sábado reutiliza agenda cargada; domingo inicia lunes sin llamarlo hoy. Orden español por apellido/nombre limitado a Inscriptos Período y Cobros Período. Eventos: píldoras, encabezado compacto, selección de persona alineada, alta directa de cobro sin movimientos, baja sin campos de precio/condiciones, avisos económicos condicionales y cantidades activas/históricas explícitas.

Backend financiero, Gastos y MCP sin cambios. Sin nuevas migraciones, consultas/escrituras DB ni creación/eliminación de períodos. No se repitió la integración que genera fixtures: 22/22 MySQL y 44/44 MCP son evidencia anterior, no validaciones nuevas. Reprogramación, reapertura temporal y consulta MCP siguen pendientes de aceptación manual con períodos preparados por el propietario. Incidencia de recurrentes de abril 2098 fuera de esta corrección.

Revisión visual sintética nueva en escritorio, tablet y móvil: cuatro KPI, separación de paneles, cambio de día/evento conservando total, ocultamiento sin eventos, fondos sólidos y sin overflow. Comparación exacta contra captura productiva pendiente por falta del archivo. Para aceptación: iniciar local exclusivamente con DB_NAME=prisma_test, ingresar personalmente, comprobar días/KPI/ayudas y formularios con personas sintéticas existentes; no crear ni limpiar períodos masivamente. Sin commits, push, merge ni deploy.

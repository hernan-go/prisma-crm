# A4 — cierre preventivo QA-1B · 03/12/2026

Revisión estática focalizada sobre [A3 desplegada](2026-12-a3-financial-hardening.md). Sin defecto material de la instalación vigente con corrección inequívoca dentro del alcance. La arquitectura de QG-036 está aprobada. PWA-6 sigue sin iniciar y requiere delimitación y aprobación de alcance. La apertura del portal, OAuth y admisiones sigue separada. PWA-7 queda después.

## Fundamentos y límites

- index.html enlaza public/manifest.webmanifest. PRISMA CRM declara id, inicio y alcance en /, standalone e íconos 192 y 512 presentes. portal.html carece de manifest propio. Declaración no acredita instalación.
- client/main.tsx registra /sw.js en producción sin avisar si falla. public/sw.js salta la espera y reclama clientes. Solo intercepta navegación, consulta la red y ante rechazo devuelve HTML estático 503 no-store con reintento a /. También alcanza /app. No guarda respuestas en Cache Storage ni encola escrituras. Una actualización del worker no reemplaza el JavaScript abierto.
- server/app.ts monta /app y /api/portal antes del CRM, bloquea acceso estático directo a portal.html y aplica no-store en el middleware administrativo /api. server/portal-http.ts aplica no-store propio. El caché HTTP de archivos públicos es independiente. Verificar en hosting que HTML, manifest y worker revaliden y que el proxy respete no-store. Reservar caché prolongado para assets con hash.
- server/auth.ts y server/portal-http.ts distinguen credenciales administrativas y de portal. Conservar validación por solicitud, rechazo de combinaciones incompatibles y CSRF. Instalaciones del mismo origen pueden compartir cookies y almacenamiento. Ningún alcance sustituye autorización.
- client/Auth.tsx cancela consultas y limpia datos locales tras logout exitoso. El evento auth-reset es local y el cliente CRM desactiva refetch general al enfocar. client/portal/usePortalAuth.ts revalida al enfocar y restaurar y oculta la identidad al salir. No hay garantía de borrado inmediato en otra ventana ni de sesión revocada sin red. Antes de abrir, probar dos cuentas, pestañas suspendidas y respuestas tardías. Ocultar datos y bloquear acciones hasta revalidar, descartar respuestas de la identidad anterior. Preservar los marcadores de recuperación financiera existentes.
- Vite genera assets versionados y Statistics carga módulos diferidos. Una pestaña vieja puede pedir un archivo retirado y recibir HTML del fallback SPA. El límite de errores de React ofrece recarga manual si captura el fallo. No cubre un fallo previo al montaje. No recargar durante escrituras ni reenviarlas automáticamente. Conciliar operaciones inciertas antes de continuar.

## QG-036 — alternativa B aprobada

| Opción | Instalación y operación |
| --- | --- |
| A · compartida | Conserva / y un solo ciclo de actualización. Mezcla entrada, marca y destino de avisos. Acopla recuperación de ambos públicos. |
| B · CRM y portal | Conserva CRM. Una identidad adicional y un único portal para ambos roles, incluso si coinciden. Permite separar entradas y registros push con dos ciclos de prueba. |
| C · por perfil | Conserva CRM, agrega dos identidades, rutas y registros. Duplica validaciones de actualización, rollback y suscripción para personas con ambos roles sin aislar cookies por sí sola. |

El propietario aprobó la alternativa B el 03/12/2026. El CRM conserva su identidad y alcance en `/`. Habrá un único portal PWA en `/app/` para facilitadores y participantes, con interfaces y funciones autorizadas por el servidor. Ambas aplicaciones compartirán backend, dominio y base de datos y se actualizarán sin reinstalación habitual. La decisión está pendiente de implementación. [Registro de la decisión](../DECISIONS.md#qg-036--crm-y-portal-pwa-03122026)

La transición técnica sigue propuesta.

1. Mantener id, inicio, alcance y worker raíz del CRM. Proponer /app/ como id, inicio y alcance del portal, con manifest exclusivo y worker /app/sw.js. Normalizar /app a /app/ preservando los contratos de acceso y recuperación. Servir explícitamente recursos públicos con MIME correcto dentro del router terminal, sin exponer HTML privado.
2. Primero excluir las navegaciones del portal del fallback raíz. En nuevas navegaciones el registro más específico puede controlar /app/, pero el alcance instalado raíz sigue superpuesto. Probar enlaces, primera visita sin worker, clientes ya controlados y ambos órdenes de instalación. Si el navegador captura la entrada equivocada, reevaluar origen separado antes de publicar. No estrechar / ni desregistrar workers globalmente.
3. Mantener URLs e identidades estables para actualizar sin reinstalación habitual. Futuro push por registro, cuenta y consentimiento, desvinculado al salir o cambiar de cuenta. Evitar contenido privado y reautorizar al abrir.
4. En SG-2027 seguir [WORKFLOW §§10–13](../WORKFLOW.md). Publicación manual con CI aprobada. Mantener API compatible con clientes actual y anterior en ambos sentidos y comprobar disponibilidad de ambos juegos de chunks bajo el límite de inodos. Conservar builds no garantiza servir sus assets. Ante incompatibilidad bloquear escrituras y pedir recarga segura. Para volver, cerrar portal, conciliar pendientes y restaurar código compatible con datos y registros ya instalados. Mantener disponible un worker compatible en la misma URL.

## Evidencia de cierre y validaciones pendientes

Se reutilizan CI de A3 y contratos existentes de tests/pwa-navigation.test.tsx, tests/auth-identity.test.ts y tests/portal-http-flow.test.ts. Sin nuevas suites, dispositivos, instalación, actualización, inspección del proxy ni rollback real.

La base de `main` para A4 fue `9b69a4cc42e5bbae3b34ad76805e18fa9bf7159f`. El propietario informó que GPT verificó independientemente los 11/11 jobs aprobados de [CI #133](https://github.com/hernan-go/prisma-crm/commit/2e2c345c4b112ba082b90a122d4a579e1e362c1a/checks) para la candidata `2e2c345c4b112ba082b90a122d4a579e1e362c1a` en `codex/a4-pwa-readiness`. Esa evidencia corresponde a la candidata anterior a este cierre documental.

Delimitar y aprobar permisos y recorridos de facilitadores antes de iniciar PWA-6. Antes de habilitar el portal, validar instalación, convivencia y actualización de service workers, cierre de sesión, compatibilidad entre versiones y rollback con red interrumpida en los navegadores y dispositivos objetivo.

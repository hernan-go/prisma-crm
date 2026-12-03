# Recuperación de la inicialización OIDC administrativa

Implementación local sobre `1e25cc573c3eb131926134ab9987479c55990124`. Las solicitudes concurrentes comparten el preflight y el mantenimiento inicial. Un fallo conserva la respuesta segura de cada ruta y permite que la siguiente solicitud vuelva a comprobar los requisitos. Tras el primer éxito, el router reutiliza la inicialización.

La regresión HTTP en `tests/binding-csrf-http.test.ts` controla el preflight en memoria. En el baseline, la página de vinculación seguía respondiendo 503 después de recuperarse la dependencia. La prueba exige que esa misma aplicación vuelva a servir el formulario, anuncie disponibilidad de Google en la sesión y conserve el contador de preflights en dos. El alcance de la validación es local, con dependencias simuladas.

## Integración y producción (02/12/2026)

Integración fast-forward en main. [CI de rama #123](https://github.com/hernan-go/prisma-crm/actions/runs/46963660534) y [CI de main #124](https://github.com/hernan-go/prisma-crm/actions/runs/46999207081) aprobadas, 11/11 cada una según la evidencia acreditada.

SiteGround registró el despliegue manual de main en SG-2027 a las 23:45, del SHA anterior 1e25cc573c3eb131926134ab9987479c55990124 a c9582f602d8e831087a006dcec8fbbf4de36fb53. Estado COMPLETADO, salida 0, sin migraciones.

Smoke de lectura sin credenciales: GET /api/auth/session respondió HTTP 200, authenticated=false y Cache-Control: no-store. Google no se anunció disponible. El control acredita respuesta del proceso y sesión pública. La recuperación tras un fallo transitorio se verificó únicamente con dependencias simuladas; no se indujeron fallos ni se activó OAuth en producción.

# Recuperación de la inicialización OIDC administrativa

Implementación local sobre `1e25cc573c3eb131926134ab9987479c55990124`. Las solicitudes concurrentes comparten el preflight y el mantenimiento inicial. Un fallo conserva la respuesta segura de cada ruta y permite que la siguiente solicitud vuelva a comprobar los requisitos. Tras el primer éxito, el router reutiliza la inicialización.

La regresión HTTP en `tests/binding-csrf-http.test.ts` controla el preflight en memoria. En el baseline, la página de vinculación seguía respondiendo 503 después de recuperarse la dependencia. La prueba exige que esa misma aplicación vuelva a servir el formulario, anuncie disponibilidad de Google en la sesión y conserve el contador de preflights en dos. El alcance de la validación es local, con dependencias simuladas.

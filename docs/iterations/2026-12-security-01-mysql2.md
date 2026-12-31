# OBERON-SECURITY-01 · Transporte MySQL

Candidato local sobre `b29ef2ee5c8ad2c546d507d596a1df35323d72a3`. El driver fijado en `mysql2@3.27.0` incorpora las correcciones de [GHSA-f763-mv98-7rv9](https://github.com/advisories/GHSA-f763-mv98-7rv9) y [GHSA-cc6q-ch5m-cffx](https://github.com/sidorares/node-mysql2/security/advisories/GHSA-cc6q-ch5m-cffx).

| Transporte  | Configuración del proceso                                                                                                                                                                                                                       |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TCP local   | `DB_HOST=127.0.0.1`, `::1` o `localhost` (este último usa IPv4). Configurar `DB_SERVER_PUBLIC_KEY_FILE` con la ruta absoluta al PEM público RSA de autenticación de esa instancia. `DB_SSL=false` o ausente.                                    |
| TCP remoto  | `DB_HOST` debe ser un nombre DNS cubierto por el certificado y `DB_SSL=true`. Se verifican cadena y nombre. Para una CA privada configurar la ruta absoluta del bundle PEM en `DB_SSL_CA_FILE`. En su ausencia se usa la confianza TLS de Node. |
| Socket Unix | Configurar la ruta absoluta y normalizada en `DB_SOCKET_PATH` y omitir `DB_HOST`. Usar un socket y directorio controlados por el proveedor. Omitir pin y CA, con `DB_SSL=false` o ausente.                                                      |

Conservar `DB_NAME`, `DB_USER` y `DB_PASSWORD` privados. En TCP, `DB_PORT` selecciona el puerto. Para las CLI supervisadas de portal, mantenimiento y notificaciones, el primer argumento de destino debe coincidir con el host o la ruta del socket. El segundo debe coincidir con `DB_PORT` explícito y con `@@port` del servidor aun cuando se use socket. Se verifican además el esquema, el UUID y el baseline de migración.

Obtener el pin desde el datadir autorizado por el administrador, acreditando de forma independiente la instancia y su UUID. En CI se lee exclusivamente `public_key.pem` con el ID del servicio efímero asignado al job. Proteger la integridad de los archivos de confianza y sus directorios. El pin protege el intercambio de contraseña; los datos de aplicación por TCP local viajan sin cifrado. El transporte remoto requiere TLS. Durante una rotación, aprovisionar por canal confiable el material de reemplazo, reiniciar los procesos con pools y verificar autenticación completa y reconexión de web, migrador, CLI y cron.

Los helpers de negocio usan sentencias preparadas. El pool conserva ocho conexiones, fechas como texto, UTC y utf8mb4. El migrador sigue usando el journal existente. El candidato no introduce DDL ni requiere ejecutar migraciones en bases conservadas.

## Validación local del 30/12/2026

La instalación limpia del checkpoint y el lockfile resuelven una sola copia de `mysql2@3.27.0`. Se retiró `named-placeholders` y `sql-escaper` pasó a 1.10.6. Los avisos de inyección con `NO_BACKSLASH_ESCAPES` y de obtención de clave RSA se corrigieron en 3.25.0 y 3.26.0, respectivamente. La auditoría de dependencias de producción dejó siete hallazgos altos y uno moderado ajenos a estos dos paquetes.

- Node 24.15.0, npm 11.12.1, MySQL 8.4.9 en Windows. Pasaron TypeScript, lint, build y 1.240 pruebas sin DB con tres trabajadores. Las 497 pruebas omitidas por esa invocación incluyen las suites que requieren acreditación separada.
- Pasaron las 13 suites locales de la matriz (443 pruebas). Se conservaron 11 resultados del checkpoint. Se repitieron portal (72) y facilitadores (7) en esquemas nuevos después del fallo de la guarda sobre métodos de solo lectura y de la salida de un trabajador, respectivamente. La guarda verifica cada adquisición también en el proceso de recuperación de 022.
- Se verificaron autenticación en frío con `caching_sha2_password`, rechazo sin pin y con pin erróneo, sustitución del pool, TLS con identidad válida, CA ajena y nombre incorrecto. El helper preparado y el protocolo de texto conservaron apóstrofo, barra inversa y Unicode con ambos modos SQL.
- Se comprobaron ocho adquisiciones simultáneas, recuperación tras descarte, transacciones, fechas, importes, períodos, pagos, recibos, replay del journal hasta 034, mantenimiento y rechazo de destino y autenticación incorrectos. Drive y Push se simularon para probar recuperación y evitar duplicados.

Se retiró el único servidor sintético después de las pruebas. Los esquemas locales tuvieron cuentas y marcadores separados en esa instancia. GitHub utiliza un servicio por suite. El socket Unix real y el entorno de alojamiento siguen pendientes.

## Acreditación previa al release

El propietario debe confirmar para OBERON los endpoints, plugins de cuenta y transporte disponibles en SiteGround. Acreditar por proceso el destino, la legibilidad del material de confianza, la identidad del servidor y la apertura de conexiones nuevas. Para socket, incluir ruta, permisos, puerto reportado y UUID. Comprobar disponibilidad de configuración para la web y la ejecución fuera de HTTP de mantenimiento, respaldo mensual y despacho de notificaciones.

Tras la revisión independiente y la autorización del propietario, exigir las 14 comprobaciones de GitHub sobre el SHA publicado y de nuevo sobre el SHA integrado. Antes del despliegue manual, confirmar la versión realmente instalada en SiteGround por la [limitación del lockfile](../WORKFLOW.md#10-deploy-productivo). Si falla la conexión en frío, detener la liberación y corregir el perfil o la provisión de confianza. Una reversión de aplicación y configuración requiere decisión del propietario porque la versión anterior vuelve a quedar alcanzada por ambos avisos.

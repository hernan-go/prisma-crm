# OBERON-SYSTEM

OBERON-SECURITY-01 tiene aceptación técnica productiva al 31/12/2026; el registro y sus límites están en [cierre documental](docs/iterations/2026-12-security-01-mysql2.md). Ocho hallazgos de dependencias (7 altos, 1 moderado) siguen como deuda independiente, sin exposición efectiva acreditada.

PWA-6C está integrada, desplegada y aceptada con [R4.4](docs/iterations/2026-12-pwa-6c-ux.md). [PWA-6D.1](docs/iterations/2026-12-pwa-6-facilitators.md#comunicaciones) integró el backend de Notificaciones. 6D.2-A y 6D.2-B integradas incorporan identidad participante Google OIDC e interfaces. [PWA-6D.3](docs/ARCHITECTURE.md#web-push-del-piloto) está desplegada con Web Push voluntario en un piloto cerrado y migraciones 032–034 registradas. Las admisiones generales siguen cerradas. PWA-6D-UX está integrada y desplegada según el propietario; recepción y badge aprobados en Android. La aceptación física definitiva de R2 sigue pendiente. [Roadmap y continuidad](docs/ROADMAP.md).

PWA-6B.3 F2/F3 está integrada y desplegada en `c6c4c1a24fafd54188f99874e811e4afc640126b`. El CRM conserva `oberon.com.ar` y el portal común usa `app.oberon.com.ar`. El propietario acreditó coexistencia Android, passkey existente, agenda, navegación y WhatsApp. Pendientes físicos: reanudación personal, iOS y actualización natural del icono. [Estado PWA-6B](docs/iterations/2026-12-pwa-6b3-f2.md).

PWA-6A agrega accesos de facilitadores y administración reforzada, deshabilitados por defecto. [Informe de 6A](docs/iterations/2026-12-pwa-6a-facilitator-auth.md)

OBERON-SYSTEM es el nombre vigente del producto. PRISMA identifica a la institución y se conserva en registros históricos. El repositorio público mantiene su nombre histórico mientras queda pendiente el renombrado. [hernan-go/prisma-crm](https://github.com/hernan-go/prisma-crm)

El alta manual de pagos requiere un cliente actualizado y una clave por intención. Ante una respuesta incierta, usá **Verificar registro** o **Cancelar intento de registro** con confirmación explícita. Cancelar el intento no elimina un pago confirmado; no descartes una referencia sin resolución del servidor. [Procedimiento de recuperación](docs/iterations/2026-11-n1-payment-idempotency.md).

Administración interna de personas, inscripciones mensuales, talleres, pagos, gastos y eventos especiales. Aplicación React y API Express con MySQL. No usa PHP, microservicios ni Docker en producción.

N2 — Recibos está integrada y desplegada en SG-2027 desde `main` (`0e1b55ffa22cf1fad34c3daf8200fe4789e50a66`), según el cierre del propietario del 01/12/2026. Incluye emisión, consulta por número, anulación y sustitución para autoridad compartida o individual, además de recuperación persistente. La migración 024 está aplicada y registrada después de 025. La primera emisión legítima, numeración, histórico y exportación quedan pendientes de observación. Ante un resultado incierto, usá **Verificar operación** o **Cancelar intento** con la misma autoridad. [Reconciliación de N2](docs/iterations/2026-11-n2-reconciliation.md).

## Estado y alcance

Implementa personas con archivo lógico y contacto de emergencia; períodos vacíos; actividades con días configurables; múltiples horarios; agenda filtrada; cuentas manuales, pagos divididos, deuda y saldo a favor; dashboard; Gastos Período con recurrentes e independencia mensual; Eventos Especiales; Estadísticas mensuales y anuales; Know-How empresarial con propuestas controladas; importador XLSX/CSV con mapeo, revisión, duplicados y transacciones.

El acceso administrativo vigente usa una autoridad compartida temporal, aceptada por el propietario. El acceso compartido excluye el módulo educativo administrativo. Google OAuth administrativo queda diferido. El portal educativo sigue deshabilitado y la apertura de accesos externos tiene controles de seguridad propios. [Decisiones de acceso](docs/DECISIONS.md#vigencia-operativa-al-01122026)

El [contrato de PWA-6 para facilitadores](docs/iterations/2026-12-pwa-6-facilitators.md) está aprobado. 6A y [6B.1](docs/iterations/2026-12-pwa-6b1-portal-infrastructure.md) están integradas. [PWA-6B.2](docs/iterations/2026-12-pwa-6b2-facilitator-ux.md) implementa Inicio, agenda y Cuenta en `/app/facilitadores`, con continuidad de sesión personal en el mismo perfil. Recibió revisión técnica GPT favorable y aceptación visual del propietario. Las migraciones 026/027 y el despliegue en SG-2027 están acreditados. F1 habilitó el piloto personal. La separación de instalaciones sigue en revisión local. Ver [configuración y transición F2](docs/iterations/2026-12-pwa-6b3-f2.md). Para probar el portal ejecutá `npm run build` antes de iniciar el servidor. Vite delega la entrada y sus assets a Express. Volvé a compilar tras cambiar el cliente del portal.

G1 y N2 están desplegadas en SG-2027. Sigue pendiente observar el primer cobro legítimo de G1 y la primera emisión legítima de N2, junto con numeración, histórico y exportación. [Estado operativo](docs/PROJECT_STATE.md) · [Prioridades](docs/ROADMAP.md)

Incluye pagos parciales a facilitadores por actividad y período y un asesor empresarial consultivo mediante MCP privado, sin escritura económica autónoma. El alcance actual excluye registro público, acceso educativo operativo, Inglés, inversiones generales y copia automática de inscripciones. [Arquitectura](docs/ARCHITECTURE.md)

Modelo de períodos y migración 005: [docs/MODELO-PERIODOS.md](docs/MODELO-PERIODOS.md).

Pago a facilitadores y migración 006: [docs/PAGO-FACILITADORES.md](docs/PAGO-FACILITADORES.md).

Guía de cierre y operación: [docs/V1.md](docs/V1.md). Resultados verificables: [docs/QA.md](docs/QA.md).

## Estructura y decisiones

```text
client/              React, Router, Query, formularios, diseño responsive oscuro
server/app.ts        Seguridad, autenticación y errores centralizados
server/routes.ts     Rutas/controladores REST y validación de peticiones
server/services.ts   Operaciones transaccionales de negocio
server/repositories.ts Consultas reutilizables y persistencia de personas
server/db.ts         Pool mysql2 y transacciones
server/migrations/   Esquema versionado SQL
server/importer.ts   Lectura y preparación XLSX/CSV
shared/domain.ts     Zod, horarios, teléfonos y cálculos decimales
scripts/             Vista previa de migración y preparación local opcional
tests/               Unitarias, HTTP e integración MySQL
docs/                Análisis de fuentes, modelo y verificación
.github/workflows/   Validación automática con MySQL aislado
```

- React, TypeScript estricto, Vite, React Router, TanStack Query, React Hook Form, Zod, Tailwind CSS y Lucide React.
- Express 5, TypeScript y mysql2 con consultas parametrizadas. Se eligió mysql2 directo para evitar una capa adicional; las consultas no interpolan datos del usuario.
- Dinero: `DECIMAL(12,2)`, strings decimales en API y Decimal.js para operaciones en JavaScript. No se usa FLOAT. Los totales del dashboard se agregan por cuenta para evitar multiplicación por joins de horarios.
- Catálogo global → oferta independiente por período → horarios compartidos → inscripciones. Una inscripción por persona/período/actividad selecciona N horarios existentes; no crea horarios implícitamente.
- Facilitadores administrativos separados de personas, con nombre obligatorio y demás datos opcionales. Cada horario admite 0..N facilitadores. Oferta y asignaciones guardan nombres históricos; un horario utilizado conserva día, horas y facilitadores. Para cambios se crea otro horario y puede deshabilitarse el anterior.
- Días no permitidos bloqueados en cliente y servidor. Reglas modificadas no borran inscripciones anteriores; se validan al crear o editar.
- Fechas operativas `DATE` y cadenas `YYYY-MM-DD`; horarios semanales `HH:mm`, sin conversiones UTC. Creación de movimientos usa fecha actual en America/Argentina/Cordoba.
- IDs `P-0001` asignados a partir de la clave autoincremental. Los IDs del Excel no reemplazan los IDs nuevos.
- Saldos sin importe definido permanecen `null`. Pendiente suma deudas positivas; saldo a favor se informa separado y no oculta la deuda de otra persona.
- Teléfono original conservado. Índices en nombre, teléfono normalizado, DNI y email. Búsqueda parcial con debounce y páginas de 40 registros; una búsqueda `%texto%` puede escanear filas, apropiado para esta escala, no se promete búsqueda indexada de millones de registros.
- Escrituras de personas e importaciones comparten un bloqueo MySQL para prevenir carreras en la detección de duplicados. Importación atómica: una falla revierte el lote completo.

## Requisitos

Node.js 22.12+ o 24 LTS, npm, MySQL 8.0.16+ (entorno local vigente: Community Server 8.4.11), base UTF-8 y usuario con acceso a esa base. Git para versionar. No requiere Docker. CI usa un contenedor MySQL únicamente como servicio de pruebas.

## Instalación local

Los comandos de esta sección son locales. Para bases productivas es obligatoria la guía [Migraciones productivas de PRISMA](docs/PRODUCTION_MIGRATIONS.md); no reutilizar estos comandos sin verificar el destino y contar con autorización específica.

```sh
npm ci
```

Copiar `.env.example` a `.env`. Crear base y usuario en la instalación MySQL local o en su administrador:

```sql
CREATE DATABASE prisma CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER 'prisma'@'localhost' IDENTIFIED BY '<contraseña elegida localmente>';
GRANT ALL PRIVILEGES ON prisma.* TO 'prisma'@'localhost';
```

Los nombres/permisos en SiteGround deben crearse desde su panel. No ejecutar estas sentencias con nombres ajenos a la base del CRM.

```sh
npm run db:migrate
npm run db:seed
npm run auth:configure
npm run dev
```

Abrir `http://localhost:5173`. Vite redirige `/api` al puerto 3001. Para desarrollo usar `APP_URL=http://localhost:5173`. Para revisar el build con `npm start`, usar `APP_URL=http://localhost:3001`.

Las migraciones aplicadas quedan en `schema_migrations`. El runner usa un bloqueo exclusivo. MySQL realiza commit implícito de DDL: no asumir rollback completo de una migración de esquema. La inicial es reejecutable con `IF NOT EXISTS`; respaldar antes de futuras migraciones y no editar migraciones ya aplicadas. La seed actual no inserta ni modifica configuración operativa. En instalaciones nuevas, cargar manualmente catálogo, facilitadores, períodos, ofertas y horarios desde Configuración. No carga personas ni asignaciones predefinidas.

### Entorno local vigente en Windows

MySQL Community Server 8.4.11 funciona como servicio Windows `MySQL84`, en `127.0.0.1:3306`. La antigua instancia portátil en `tmp/mysql` y el puerto 3307 ya no corresponden al entorno vigente.

- `prisma_dev`: desarrollo normal.
- `prisma_demo`: demos y datos ficticios.
- `prisma_test`: base conservada con vinculaciones administrativas reales.
- `prisma_qa_events_102_20261106`: QA histórica conservada.

Con el servicio activo, iniciar el proyecto desde PowerShell con el script correspondiente:

```powershell
.\private\run-dev.ps1
# O bien, para demo:
.\private\run-demo.ps1
```

Los scripts privados seleccionan la base correspondiente; las credenciales permanecen en configuración local excluida de Git. `scripts/setup-local-db.ts` está retirado y aborta sin conectarse. Las cuatro bases locales se conservan. Integraciones destructivas únicamente en destinos acreditados según [WORKFLOW §6](docs/WORKFLOW.md#6-tests-db).

## Variables de entorno

| Variable                        | Uso                                                                                                    |
| ------------------------------- | ------------------------------------------------------------------------------------------------------ |
| NODE_ENV                        | `development` local, `production` en hosting                                                           |
| PORT                            | Puerto entregado por el proveedor; fallback 3001                                                       |
| HOST                            | Opcional: por defecto `127.0.0.1` local y `0.0.0.0` en producción                                      |
| APP_URL                         | Origen exacto, sin barra final; HTTPS en producción                                                    |
| DB_HOST / DB_PORT               | Servidor y puerto MySQL provistos por SiteGround                                                       |
| DB_NAME / DB_USER / DB_PASSWORD | Credenciales exclusivamente del servidor                                                               |
| DB_SSL                          | `true` para TCP con hostname DNS, CA confiable y verificación de identidad. Ver [perfiles de transporte MySQL](docs/iterations/2026-12-security-01-mysql2.md). |
| TRUST_PROXY                     | Número de proxies confiables; por defecto 0, confirmar topología con el proveedor antes de cambiar     |
| ADMIN_PASSWORD_HASH             | Hash scrypt generado por `npm run auth:configure`; nunca contraseña plaintext                          |
| SESSION_SECRET                  | Secreto aleatorio de al menos 64 caracteres; generado por el mismo comando                             |

No prefijar secretos con `VITE_`, no copiarlos al frontend ni subir `.env` a Git. Variables de build no deben contener datos personales. Las credenciales del servicio MySQL de CI son ficticias, efímeras y sin acceso a producción.

## Build y validación

```sh
npm run typecheck
npm run lint
npm run test:unit
npm run build
npm start
```

`npm run test:unit` desactiva todas las flags DB conocidas y la autorización destructiva, incluso heredadas; no abre MySQL. `npm test` conserva los opt-ins de integración, sujetos a la guarda central obligatoria de Vitest. Procedimiento único para destinos descartables y CI: [WORKFLOW §6](docs/WORKFLOW.md#6-tests-db). Evidencias históricas: [QA](docs/QA.md).

## Importación y migración del Excel existente

```sh
npm run import:preview -- "C:/ruta/PRISMA GESTIÓN .xlsx"
```

Lee `Personas`, encabezados fila 3. Produce `private/import-preview.json` con filas, validaciones, coincidencias dentro del archivo y conteos. No escribe en MySQL ni modifica el Excel. Es un archivo sensible: mantenerlo local, excluido de Git y eliminarlo cuando no sea necesario mediante el administrador de archivos.

Resultado del archivo suministrado: 32 filas con datos personales, 31 válidas por campos obligatorios, 1 incompleta, 0 duplicados fuertes entre filas y 968 filas sin datos personales descartadas. **Las 32 requieren revisar nombre/apellido.** Validez sintáctica no garantiza una separación correcta.

Google Forms admite hasta 1000 respuestas por archivo. La vista previa rechaza los lotes mayores antes de la revisión.

Proceso definitivo:

1. Personas → Importar. Seleccionar XLSX o CSV (máximo 5 MB, 10.000 filas y 100 columnas por hoja).
2. Para el Excel actual, indicar fila 3, leer y elegir Personas si no es la primera hoja. Volver a leer tras cambiar hoja/fila.
3. Corregir la correspondencia de columnas y pulsar aplicar.
4. Revisar cada registro. El último término del nombre combinado se propone como apellido, siempre requiere revisión. Corregir nombres compuestos y el registro sin teléfono.
5. Coincidencias por teléfono normalizado, DNI o email se omiten inicialmente. Elegir omitir, actualizar coincidencia o crear igualmente de forma explícita.
6. Revisar las filas marcadas como duplicadas entre sí. Se vuelven a comprobar contra DB al confirmar, inclusive si otros registros se crearon mientras se revisaba.
7. Actualizar reemplaza los campos personales básicos de la fila, incluidos vacíos. Conserva contacto de emergencia, estado, inscripciones y pagos existentes.
8. Confirmar revisión de cada fila elegida y confirmar el lote. Si surge un conflicto, el lote completo se revierte; no hay importación parcial silenciosa.

No se migran pagos históricos desde las casillas TRANS/EFECTIVO: no permiten reconstruir fechas ni importes por medio con suficiente certeza. Tampoco se infieren inscripciones desde fórmulas/vistas del libro. Cargar esos movimientos solo después de una conciliación humana. Los importes publicitarios originales con coma/punto y notas sobre crédito requieren revisión antes de cargarlos; el CRM conserva únicamente fecha, concepto, importe y notas, sin inventar contabilidad de créditos.

## Despliegue y recuperación

La aplicación Express se ejecuta en SiteGround SG-2027 con Node 24 y npm. El propietario despliega manualmente desde GitHub `main` con CI aprobada. [Flujo de publicación](docs/WORKFLOW.md#10-deploy-productivo)

El inventario de SQL aplicado y el procedimiento de cambios de esquema, respaldo y restauración están en [Migraciones productivas](docs/PRODUCTION_MIGRATIONS.md). Los pendientes de continuidad están en el [estado operativo](docs/PROJECT_STATE.md).

## Troubleshooting

- **503 acceso no configurado:** generar ADMIN_PASSWORD_HASH y SESSION_SECRET, configurar el entorno y reiniciar el servidor.
- **401 sesión:** ingresar nuevamente; las sesiones vencen a las 8 horas. Cambiar hash o secreto invalida sesiones anteriores.
- **500 / error DB:** revisar host, permisos, base creada y migraciones. Logs muestran códigos de error, sin datos personales, consultas ni secretos.
- **403 al guardar:** APP_URL debe coincidir exactamente con el origen de navegador, incluido puerto local. Reiniciar después de cambiar variables.
- **Sitio en blanco / assets 404:** construir primero, ejecutar desde raíz y conservar `dist/client`. No servir una carpeta de build distinta.
- **Duplicado al inscribir:** la persona ya tiene esa actividad ese mes; abrir Editar horarios para agregar slots.
- **Reglas de día:** editar Configuración; no cambiar componentes. Verificar oferta y horarios del período. Los facilitadores inactivos conservan sus asignaciones históricas pero no admiten nuevas asignaciones.
- **Importación rechazada:** revisar fila de encabezados, campos obligatorios, teléfono con al menos seis dígitos, tamaño y duplicados. No se aceptan ZIP64 ni libros con más de 40 MB descomprimidos; exportar solo la hoja de personas si el libro es grande.
- **Windows / esbuild / tsx con Access denied:** ejecutar el comando autorizado en una terminal normal fuera del sandbox de la herramienta, no cambiar permisos del sistema de forma global.
- **Cerrar entorno local:** detener Node con Ctrl+C. El servicio Windows `MySQL84` se administra por separado; no ejecutar el procedimiento histórico de apagado de MySQL portátil ni detener otras instalaciones.

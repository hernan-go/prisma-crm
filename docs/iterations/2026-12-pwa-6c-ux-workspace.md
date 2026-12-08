# PWA-6C-UX · PDF institucionales

El editor ofrece enlace HTTPS externo y PDF institucional. Guardá primero la clase para que el archivo quede en una carpeta de actividad y clase con IDs estables. Quitar un material del borrador mantiene el original disponible para el historial.

## Configuración privada

El backend requiere `LEARNING_DRIVE_ENABLED`, `LEARNING_DRIVE_ID`, `LEARNING_DRIVE_ROOT_ID` y la ruta privada `LEARNING_DRIVE_CREDENTIALS`. Configurar una carpeta operativa privada dentro de la unidad compartida. Usar derechos de colaborador y mantener estable la ubicación de operación. La prueba local apunta a una carpeta de QA independiente. La activación productiva requiere la migración 030 y su autorización.

## Transferencia e integridad

El navegador pide una sesión para un PDF de hasta 10 MiB y transfiere los bytes a Drive. La cuenta de servicio queda en el servidor. La URL temporal vive en memoria y debe quedar fuera de registros, telemetría y almacenamiento del navegador. Drive define su expiración. Una revocación impide emitir sesiones nuevas, verificar, consolidar o descargar desde OBERON. Una sesión que Drive ya recibió puede seguir aceptando bytes hasta agotarse o expirar.

La combinación clase y SHA-256 reserva un ID estable de Drive. El reintento primero busca el original confirmado, luego consulta el progreso de la sesión si está disponible. Si el navegador perdió la sesión o no puede leer el rango, reabrir con el mismo archivo conserva la identidad y puede reiniciar la transferencia. El backend verifica destino, identidad, tipo declarado por Drive, tamaño, firma PDF, final de archivo y SHA-256 antes de habilitar la referencia. Esto valida el formato básico y la integridad. El contenido del archivo se entrega como adjunto. OBERON sólo acepta referencias verificadas de la propia clase en el guardado registrado. Los enlaces externos se representan como tales; el servidor no descarga su contenido.

La descarga privada pasa por OBERON y valida el alcance y los bytes antes de entregar el adjunto. Cada finalización lee el PDF una vez desde Drive. Cada descarga consume el tamaño del archivo desde Drive y nuevamente hacia el navegador. El servidor limita a dos lecturas PDF concurrentes y reserva hasta 10 MiB por lectura. Los originales permanecen en Workspace. Los archivos cargados que nunca llegan a guardarse en un borrador pueden quedar en la carpeta de su clase; se reutilizan al seleccionar los mismos bytes. La PWA de estudiantes deberá aplicar sus propias reglas de lectura sobre la versión publicada antes de habilitar descargas.

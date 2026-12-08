# PWA-6C-UX · Respaldo educativo

En Accesos PWA, el Super Admin individual verificado puede generar y descargar un ZIP privado. El sistema vuelve a validar la autoridad antes de entregar el archivo. El respaldo incluye actividades con clases, sus borradores, versiones, historial y los PDF originales referenciados. El manifiesto registra ruta, tamaño y SHA-256 por entrada. Abrí index.html tras extraer el ZIP. El JSON conserva el contenido y distingue los enlaces externos. Los enlaces se incluyen como referencias.

## Programación mensual

Después de la activación autorizada, configurar una sola ejecución mensual de `npm run learning:backup-monthly` mediante el programador existente. Usar el primer día de cada mes en hora de Buenos Aires, fuera de la franja de uso. La fecha del respaldo corresponde al mes de ejecución. Mantener `LEARNING_BACKUP_MONTHLY_ENABLED=false` hasta ese momento. El comando requiere 031, credencial privada de Drive y `LEARNING_DRIVE_BACKUP_FOLDER_ID` dentro de la unidad compartida y fuera de la carpeta operativa. Revisar el acceso de esa carpeta antes de activarla.

El registro mensual reserva un único ID de Drive. El comando serializa las ejecuciones y coteja el archivo previo antes de reusar el resultado. Ante fallo o timeout, repetir en el mismo mes conserva la identidad del archivo. El respaldo parte de una lectura consistente de MySQL y consulta sólo los PDF referenciados por las clases y versiones de esa lectura. Los ZIP previos quedan fuera del origen. No se programó ninguna tarea productiva. El respaldo educativo acepta hasta un mes de trabajo perdido entre copias y opera separado de los respaldos generales y financieros.

## Recursos y recuperación

Cada generación usa un único ZIP temporal de hasta 128 MiB y agrega los PDF de a uno. El servidor baja desde Drive cada original incluido y luego transmite el ZIP al usuario o a la carpeta mensual. La salida se limpia al completar o fallar la operación. Una terminación forzada del proceso puede dejar un temporal bajo la carpeta privada del sistema. El archivo es privado y contiene borradores e identificadores de auditoría. Custodialo con el mismo criterio que los originales.

Para comprobar una recuperación, extraé el ZIP y cotejá la huella del PDF con el manifiesto. La recuperación de contenido se prepara con los JSON y los originales. La restauración automática queda fuera de esta etapa.

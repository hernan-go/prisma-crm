# Admisión de solicitudes administrativas — A2-F2

A2-F2 ajustó la validación de proxy, el orden del limitador de API, la concurrencia del login heredado y el rechazo de cookies ambiguas. El límite de una derivación simultánea por proceso acota el uso de memoria y puede responder 429 a intentos concurrentes.

## Integración y producción (03/12/2026)

La revisión independiente aprobó la integración condicionada a la CI de rama. El SHA `6a0e0bb9f7b1497b56ac0bd96f00f4d56c21bbf9` se integró por fast-forward. La [CI de rama #127](https://github.com/hernan-go/prisma-crm/actions/runs/47038312832) y la [CI de main #128](https://github.com/hernan-go/prisma-crm/actions/runs/47042827893) aprobaron 11/11 jobs cada una.

Según la evidencia aportada por el propietario y revisada independientemente, SiteGround registró el despliegue manual en SG-2027 a las 03:30, con prefijo visible coincidente con el SHA autorizado, estado COMPLETADO y `build_script.exit_code` igual a 0. El propietario retiró los dos builds más antiguos y conservó el actual y el inmediato anterior, cuyo SHA acreditado era `c9582f602d8e831087a006dcec8fbbf4de36fb53`.

El smoke de lectura en `oberon.com.ar` consultó `GET /api/auth/session` sin credenciales. El proceso respondió HTTP 200 con `Cache-Control: no-store`, `authenticated=false` y `configured=true`. La respuesta anunció el login heredado como configurado y no anunció Google. La continuidad de una sesión administrativa existente queda pendiente por falta de una sesión autorizada disponible para el smoke.

El preflight de SiteGround acreditó la compatibilidad sintáctica de `TRUST_PROXY`. Queda pendiente verificar la topología real, incluyendo los saltos de todas las rutas de ingreso y el control de los encabezados reenviados.

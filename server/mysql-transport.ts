import { createPublicKey, X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { isAbsolute, posix } from 'node:path';
import type { PoolOptions } from 'mysql2/promise';

function invalid(): never {
  throw Error(
    'Configuración de transporte MySQL inválida. Revisá el endpoint y su material de confianza.',
  );
}

function readTrustFile(path: string) {
  if (!isAbsolute(path)) invalid();
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return invalid();
  }
}

export function mysqlTransport(env: NodeJS.ProcessEnv): PoolOptions {
  const { DB_SOCKET_PATH: socketPath, DB_SERVER_PUBLIC_KEY_FILE: pin, DB_SSL_CA_FILE: ca } = env;
  const host = env.DB_HOST ?? '127.0.0.1';
  const port = Number(env.DB_PORT ?? 3306);
  if (!/^[1-9]\d{0,4}$/.test(env.DB_PORT ?? '3306') || port > 65535) invalid();
  if (env.DB_SSL !== undefined && !['true', 'false'].includes(env.DB_SSL)) invalid();
  const tls = env.DB_SSL === 'true';
  if (socketPath) {
    // DB_PORT remains the expected @@port for CLI target verification.
    if (
      process.platform === 'win32' ||
      !posix.isAbsolute(socketPath) ||
      posix.normalize(socketPath) !== socketPath ||
      env.DB_HOST ||
      pin ||
      ca ||
      tls
    )
      invalid();
    return { socketPath };
  }
  if (tls) {
    // mysql2 verifies the certificate name only for DNS hosts. Reject numeric aliases too.
    if (
      pin ||
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(
        host,
      ) ||
      isIP(new URL('https://' + host).hostname)
    )
      invalid();
    const ssl = { rejectUnauthorized: true, verifyIdentity: true };
    if (!ca) return { host, port, ssl };
    const bundle = readTrustFile(ca).trim();
    const certificates = bundle.match(
      /-----BEGIN CERTIFICATE-----[A-Za-z0-9+/=\r\n]+-----END CERTIFICATE-----/g,
    );
    if (!certificates || certificates.join('').replace(/\s/g, '') !== bundle.replace(/\s/g, ''))
      invalid();
    try {
      for (const cert of certificates) new X509Certificate(cert);
    } catch {
      return invalid();
    }
    return { host, port, ssl: { ...ssl, ca: certificates } };
  }
  if (!['127.0.0.1', '::1', 'localhost'].includes(host) || ca || !pin) invalid();
  // MySQL can append one NUL to the SPKI public PEM in its datadir.
  const file = readTrustFile(pin);
  const pem = file.endsWith('\0') ? file.slice(0, -1) : file;
  if (
    !/^-----BEGIN PUBLIC KEY-----[\r\n]+[A-Za-z0-9+/=\r\n]+-----END PUBLIC KEY-----[\r\n]*$/.test(
      pem,
    )
  )
    invalid();
  try {
    const key = createPublicKey(pem);
    if (key.asymmetricKeyType !== 'rsa') invalid();
    return {
      host: host === 'localhost' ? '127.0.0.1' : host,
      port,
      serverPublicKey: key.export({ type: 'spki', format: 'pem' }).toString(),
    };
  } catch {
    return invalid();
  }
}

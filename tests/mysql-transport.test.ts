import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { mysqlTransport } from '../server/mysql-transport';
import { parseTarget } from '../server/portal-operations';

const dir = mkdtempSync(join(tmpdir(), 'oberon-public-pem-'));
afterAll(() => rmSync(dir, { recursive: true }));
const pin = join(dir, 'public.pem');
const key = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({
  type: 'spki',
  format: 'pem',
});
writeFileSync(pin, key + '\0');
it('pins only a trusted RSA public PEM on numeric loopback', () => {
  expect(mysqlTransport({ DB_HOST: 'localhost', DB_SERVER_PUBLIC_KEY_FILE: pin })).toMatchObject({
    host: '127.0.0.1',
    port: 3306,
    serverPublicKey: key,
  });
  const invalid = join(dir, 'invalid.pem');
  writeFileSync(invalid, 'not a public PEM');
  expect(() => mysqlTransport({ DB_SERVER_PUBLIC_KEY_FILE: invalid })).toThrow();
  expect(() =>
    mysqlTransport({ DB_HOST: 'db.example.org', DB_SSL: 'true', DB_SSL_CA_FILE: invalid }),
  ).toThrow();
});
it('uses CA and hostname verification for remote DNS', () => {
  expect(mysqlTransport({ DB_HOST: 'db.example.org', DB_SSL: 'true' })).toMatchObject({
    ssl: { rejectUnauthorized: true, verifyIdentity: true },
  });
});
it.each([
  {},
  { DB_SSL: 'off' },
  { DB_HOST: 'db.example.org', DB_SERVER_PUBLIC_KEY_FILE: pin },
  { DB_HOST: '127.0.0.1', DB_SSL: 'true' },
  { DB_HOST: '0x7f000001', DB_SSL: 'true' },
  { DB_HOST: 'db.example.org', DB_SSL: 'true', DB_SERVER_PUBLIC_KEY_FILE: pin },
  { DB_SERVER_PUBLIC_KEY_FILE: pin, DB_SSL_CA_FILE: 'unused' },
  { DB_SOCKET_PATH: 'relative.sock' },
  { DB_SOCKET_PATH: '/db/mysql.sock', DB_HOST: 'localhost' },
  { DB_SOCKET_PATH: '/db/mysql.sock', DB_SERVER_PUBLIC_KEY_FILE: pin },
  { DB_SERVER_PUBLIC_KEY_FILE: 'relative.pem' },
  { DB_SERVER_PUBLIC_KEY_FILE: pin, DB_PORT: '65536' },
])('rejects missing or ambiguous trust', (env) => {
  expect(() => mysqlTransport(env)).toThrow();
});
it('binds a supervised socket target to path, expected port, schema and UUID', () => {
  const path = '/run/mysqld/mysqld.sock';
  const uuid = '12345678-1234-4234-8234-123456789abc';
  const env = { DB_SOCKET_PATH: path, DB_PORT: '3306', DB_NAME: 'qa', DB_USER: 'qa' };
  if (process.platform === 'win32') expect(() => mysqlTransport(env)).toThrow();
  else expect(mysqlTransport(env)).toEqual({ socketPath: path });
  expect(parseTarget([path, '3306', 'qa', uuid], env).host).toBe(path);
  expect(() => parseTarget(['localhost', '3306', 'qa', uuid], env)).toThrow();
});

import { generateKeyPairSync } from 'node:crypto';
import assert from 'node:assert/strict';
import mysql from 'mysql2/promise';
import { query } from '../server/db.js';
import {
  assertDisposableConnection,
  requireDestructiveAuthorization,
} from '../server/disposable-database.js';
import { mysqlTransport } from '../server/mysql-transport.js';

// Run directly after provisioning and before the first successful login by the suite account.
const database = requireDestructiveAuthorization();
const options = mysqlTransport(process.env);
assert.equal(options.host, '127.0.0.1');
assert.ok(options.serverPublicKey);
const account = {
  ...options,
  database,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
};
assert.ok(account.user && account.password);
async function rejected(pin: typeof options.serverPublicKey, code: string) {
  await assert.rejects(
    async () => {
      const c = await mysql.createConnection({ ...account, serverPublicKey: pin });
      await c.end();
    },
    { code },
  );
}
await rejected(undefined, 'PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED');
const wrong = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey;
await rejected(wrong.export({ type: 'spki', format: 'pem' }), 'ER_ACCESS_DENIED_ERROR');
for (let attempt = 0; attempt < 2; attempt++) {
  const pool = mysql.createPool({ ...account, connectionLimit: 1, charset: 'utf8mb4' });
  try {
    const c = await pool.getConnection();
    try {
      await assertDisposableConnection(
        async (sql) => (await c.query<mysql.RowDataPacket[]>(sql))[0],
      );
      for (const mode of ['', 'NO_BACKSLASH_ESCAPES']) {
        await c.execute('SET SESSION sql_mode=?', [mode]);
        const value = "D'Ávila \\ Córdoba 🌿";
        const sql = 'SELECT ? AS sample, @@SESSION.sql_mode AS mode';
        // The application helper uses execute. Check the text protocol separately.
        const prepared = await query<{ sample: string; mode: string }>(sql, [value], c);
        const [text] = await c.query<mysql.RowDataPacket[]>(sql, [value]);
        for (const [row] of [prepared, text]) {
          assert.equal(row.mode, mode);
          assert.equal(row.sample, value);
        }
      }
    } finally {
      c.release();
    }
  } finally {
    await pool.end();
  }
}
console.log('Verified cold authentication, negative pins, reconnect and SQL-mode round trips.');

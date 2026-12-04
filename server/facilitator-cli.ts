import 'dotenv/config';
import { createInterface } from 'node:readline/promises';
import { z } from 'zod';
import { pool, query } from './db.js';
import { supervise } from './facilitator-webauthn.js';

async function run() {
  const [action, database, operator, user, capability, evidence] = z
    .tuple([
      z.enum(['enroll', 'recover', 'revoke']),
      z.string().min(1),
      z.uuid(),
      z.uuid(),
      z.enum(['delegate', 'ordinary']),
      z.uuid(),
    ])
    .parse(process.argv.slice(2));
  if (!process.stdin.isTTY || !process.stdout.isTTY || database !== process.env.DB_NAME)
    throw Error('Private terminal and matching target required');
  if (action === 'revoke' && capability !== 'ordinary') throw Error('Unexpected capability');
  const [target] = await query<{ db: string; uuid: string }>(
    'SELECT DATABASE() db,@@server_uuid uuid',
  );
  if (target.db !== database) throw Error('Unexpected database');
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const phrase = [action, database, target.uuid, operator, user, capability, evidence].join(' ');
    const answer = await terminal.question(
      'Verificá en forma independiente al operador, al destinatario, el alcance y el destino institucional. Registrá esa comprobación bajo la referencia indicada. Para confirmar, escribí ' +
        phrase +
        '\n',
    );
    if (answer !== phrase) throw Error('Cancelled');
    const ticket = await supervise(user, action, action !== 'revoke' && capability === 'delegate', {
      operator,
      evidence,
      database,
      serverUUID: target.uuid,
    });
    if (ticket)
      process.stdout.write(
        'Entregá en privado esta autorización de un uso. Vence en cinco minutos.\n' + ticket + '\n',
      );
    else process.stdout.write('Revocación registrada.\n');
  } finally {
    terminal.close();
  }
}
try {
  await run();
} catch {
  console.error(
    'Operación sin confirmar. Verificá destino, autoridad y auditoría antes de reintentar.',
  );
  process.exitCode = 1;
} finally {
  await pool.end();
}

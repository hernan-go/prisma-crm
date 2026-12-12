import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { discardConnection, pool } from './db.js';
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { inspectPaymentSchema } from './payment-schema.js';
import { preflight022 } from './migration-022.js';

async function requireHistoricalExpensePeriods(c: PoolConnection) {
  const [orphans] = await c.query<RowDataPacket[]>(
    `SELECT a.id,a.date FROM advertising_investments a
     WHERE NOT EXISTS (SELECT 1 FROM periods p WHERE p.year=YEAR(a.date) AND p.month=MONTH(a.date))
     ORDER BY a.id`,
  );
  if (orphans.length)
    throw new Error(
      `007.sql detenida: ${orphans.length} registro(s) histórico(s) de publicidad sin período existente. ` +
        `IDs y fechas: ${orphans.map((row) => `${row.id} (${row.date})`).join(', ')}. ` +
        'No se crearon períodos ni se modificaron los históricos. Revisá estos registros antes de reintentar.',
    );
}

async function checkPushSchema(c: PoolConnection, installed: boolean) {
  const [baseline] = await c.query<RowDataPacket[]>(
    "SELECT name FROM schema_migrations WHERE name IN ('032.sql','033.sql')",
  );
  const [tables] = await c.query<RowDataPacket[]>(
    "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('notification_push_jobs','notification_push_subscriptions')",
  );
  const [triggers] = await c.query<RowDataPacket[]>(
    "SELECT TRIGGER_NAME FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE() AND TRIGGER_NAME IN ('notification_push_link_update','notification_push_link_delete','notification_push_person','notification_push_identity','notification_push_role_add','notification_push_role_delete','notification_push_role_change','notification_push_google_delete','notification_push_google_update','notification_push_instructor','notification_push_portal','notification_push_session') AND ACTION_TIMING='AFTER'",
  );
  if (
    baseline.length !== 2 ||
    tables.length !== (installed ? 2 : 0) ||
    triggers.length !== (installed ? 12 : 0)
  )
    throw Error('034.sql: baseline o esquema parcial.');
  if (installed) {
    await c.query(
      'SELECT id,pilot,generation,user_id,person_id,installation,endpoint_hash,session_hash,sealed,created_at,expires_at FROM notification_push_subscriptions LIMIT 0',
    );
    await c.query(
      'SELECT id,message_id,person_id,subscription_id,due_at,expires_at,attempts,state FROM notification_push_jobs LIMIT 0',
    );
  }
}

export async function migrate(through?: string, directory = resolve('server/migrations')) {
  const c = await pool.getConnection();
  let acquired = false;
  try {
    const [lock] = await c.query<RowDataPacket[]>("SELECT GET_LOCK('prisma_migrate',30) acquired");
    acquired = lock[0]?.acquired === 1;
    if (!acquired) throw new Error('No se obtuvo el bloqueo de migración.');
    await c.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations (name VARCHAR(200) PRIMARY KEY, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)',
    );
    for (const name of (await readdir(directory))
      .filter((x) => x.endsWith('.sql') && (!through || x <= through))
      .sort()) {
      const [found] = await c.execute('SELECT name FROM schema_migrations WHERE name=?', [name]);
      if (name === '025.sql')
        await inspectPaymentSchema(c, (found as RowDataPacket[]).length ? 'registered' : 'before');
      if (name === '033.sql') {
        const [objects] = await c.query<
          RowDataPacket[]
        >(`SELECT COLUMN_NAME object_name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='portal_access_state' AND COLUMN_NAME='participant_min_seq' UNION ALL SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='identity_portal_oidc_attempts' AND COLUMN_NAME='participant_pilot'
          UNION ALL SELECT TRIGGER_NAME FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE() AND TRIGGER_NAME IN ('participant_link_update_barrier','participant_link_update_revoke','participant_link_delete_barrier','participant_link_delete_revoke')`);
        const [baseline] = await c.query<RowDataPacket[]>(
          "SELECT name FROM schema_migrations WHERE name='032.sql'",
        );
        if (baseline.length !== 1 || objects.length !== ((found as RowDataPacket[]).length ? 6 : 0))
          throw Error('033.sql: baseline o esquema parcial.');
      }
      if (name === '034.sql') await checkPushSchema(c, !!(found as RowDataPacket[]).length);
      if ((found as any[]).length) continue;
      if (name === '032.sql') {
        const [baseline] = await c.query<RowDataPacket[]>(
          "SELECT name FROM schema_migrations WHERE name='031.sql'",
        );
        const [partial] = await c.query<RowDataPacket[]>(
          `SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME LIKE 'notification_pilot_%'
           UNION ALL SELECT TRIGGER_NAME FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE() AND TRIGGER_NAME LIKE 'notification_revoke_%'`,
        );
        if (baseline.length !== 1 || partial.length)
          throw Error('032.sql detenida: baseline 031 ausente o esquema parcial.');
      }
      if (name === '031.sql') {
        const [baseline] = await c.query<RowDataPacket[]>(
          "SELECT name FROM schema_migrations WHERE name='030.sql'",
        );
        const [partial] = await c.query<RowDataPacket[]>(
          "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='learning_backup_months'",
        );
        if (baseline.length !== 1 || partial.length)
          throw Error('031.sql detenida: baseline 030 ausente o esquema parcial.');
      }
      if (name === '030.sql') {
        const [baseline] = await c.query<RowDataPacket[]>(
          "SELECT name FROM schema_migrations WHERE name='029.sql'",
        );
        const [partial] = await c.query<RowDataPacket[]>(
          "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('learning_drive_folders','learning_pdfs')",
        );
        if (baseline.length !== 1 || partial.length)
          throw Error('030.sql detenida: baseline 029 ausente o esquema parcial.');
      }
      if (name === '029.sql') {
        const [baseline] = await c.query<RowDataPacket[]>(
          "SELECT name FROM schema_migrations WHERE name='028.sql'",
        );
        const [partial] = await c.query<RowDataPacket[]>(
          "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='learning_intents'",
        );
        if (baseline.length !== 1 || partial.length)
          throw Error(
            '029.sql detenida: baseline 028 ausente o esquema parcial. Revisá el inventario.',
          );
      }
      if (name === '028.sql') {
        const [baseline] = await c.query<RowDataPacket[]>(
          "SELECT name FROM schema_migrations WHERE name='027.sql'",
        );
        const [partial] = await c.query<RowDataPacket[]>(
          "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('learning_classes','learning_versions','learning_operations','learning_events')",
        );
        if (baseline.length !== 1 || partial.length)
          throw new Error(
            '028.sql detenida: baseline incompleto o esquema parcial. Revisá el inventario.',
          );
      }
      if (name === '026.sql') {
        const [baseline] = await c.query<RowDataPacket[]>(
          "SELECT name FROM schema_migrations WHERE name IN ('021.sql','022.sql','023.sql','024.sql','025.sql')",
        );
        const [partial] = await c.query<RowDataPacket[]>(
          `SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()
           AND TABLE_NAME IN ('facilitator_profiles','facilitator_assignments','facilitator_owners',
             'facilitator_keys','facilitator_sessions','facilitator_challenges','facilitator_delegations','facilitator_events')`,
        );
        if (baseline.length !== 5 || partial.length)
          throw new Error(
            '026.sql detenida: baseline incompleto o esquema parcial. Revisá el inventario.',
          );
      }
      if (name === '027.sql') {
        const [baseline] = await c.query<RowDataPacket[]>(
          "SELECT name FROM schema_migrations WHERE name='026.sql'",
        );
        const [partial] = await c.query<RowDataPacket[]>(`
          SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()
            AND TABLE_NAME='facilitator_sessions' AND COLUMN_NAME='resume_digest'
          UNION ALL
          SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=DATABASE()
            AND TABLE_NAME='facilitator_sessions' AND CONSTRAINT_NAME='chk_facilitator_personal_resume'
        `);
        if (!baseline.length || partial.length)
          throw new Error(
            '027.sql detenida: baseline incompleto o esquema parcial. Revisá el inventario.',
          );
      }
      if (name === '024.sql') {
        const [paymentHistory] = await c.execute<RowDataPacket[]>(
          "SELECT name FROM schema_migrations WHERE name='025.sql'",
        );
        await inspectPaymentSchema(c, paymentHistory.length ? 'registered' : 'before');
        const [baseline] = await c.execute<RowDataPacket[]>(
          "SELECT name FROM schema_migrations WHERE name='023.sql'",
        );
        const [partial] = await c.query<RowDataPacket[]>(
          "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('payment_receipts','payment_receipt_operations')",
        );
        if (!baseline.length || partial.length)
          throw new Error(
            '024.sql detenida: baseline 023 ausente o esquema parcial; inspeccionar antes de recuperar.',
          );
      }
      if (name === '023.sql') {
        const [baseline] = await c.execute<RowDataPacket[]>(
          "SELECT name FROM schema_migrations WHERE name='022.sql'",
        );
        if (!baseline.length) throw new Error('023.sql requiere 022.sql registrada.');
        const [partial] = await c.query<RowDataPacket[]>(
          "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('education_state','education_person_links','education_presential','education_digital_rights','education_operations')",
        );
        if (partial.length)
          throw new Error(
            '023.sql detenida: esquema educativo parcial; inspeccionar antes de recuperar.',
          );
      }
      if (name === '022.sql') await preflight022(c);
      if (name === '021.sql') {
        const [baseline] = await c.execute<RowDataPacket[]>(
          "SELECT name FROM schema_migrations WHERE name='020.sql'",
        );
        if (!baseline.length) throw new Error('021.sql requiere 020.sql registrada.');
        const [tables] = await c.query<RowDataPacket[]>(
          "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('portal_access_state','identity_instructor_links','identity_portal_oidc_attempts')",
        );
        const [columns] = await c.query<RowDataPacket[]>(
          "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='identity_audit_events' AND COLUMN_NAME IN ('details_json','operation_id')",
        );
        if (tables.length || columns.length)
          throw new Error(
            '021.sql detenida: esquema portal parcial o sin registro. Inspeccionar antes de recuperar.',
          );
      }
      if (name === '020.sql') {
        const [baseline] = await c.execute<RowDataPacket[]>(
          "SELECT name FROM schema_migrations WHERE name='019.sql'",
        );
        if (!baseline.length) throw new Error('020.sql requiere 019.sql registrada.');
        const [partial] = await c.query<RowDataPacket[]>(
          "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='identity_oidc_attempts' AND COLUMN_NAME='issued_session_hash'",
        );
        if (partial.length)
          throw new Error(
            '020.sql detenida: asociación parcial o sin registro. Inspeccionar antes de recuperar.',
          );
      }
      if (name === '019.sql') {
        const [baseline] = await c.execute<RowDataPacket[]>(
          "SELECT name FROM schema_migrations WHERE name='018.sql'",
        );
        if (!baseline.length) throw new Error('019.sql requiere 018.sql registrada.');
        const [partial] = await c.query<RowDataPacket[]>(
          "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='identity_oidc_attempts'",
        );
        if (partial.length)
          throw new Error(
            '019.sql detenida: estructura parcial o sin registro. Inspeccionar antes de recuperar.',
          );
      }
      if (name === '018.sql') {
        const [baseline] = await c.execute<RowDataPacket[]>(
          "SELECT name FROM schema_migrations WHERE name='017.sql'",
        );
        if (!baseline.length) throw new Error('018.sql requiere 017.sql registrada.');
        const [partial] = await c.query<RowDataPacket[]>(
          "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('identity_institution','identity_binding_operations')",
        );
        if (partial.length)
          throw new Error(
            '018.sql detenida: estructuras parciales o sin registro. Inspeccionar antes de recuperar.',
          );
      }
      if (name === '017.sql') {
        const [baseline] = await c.execute<RowDataPacket[]>(
          "SELECT name FROM schema_migrations WHERE name='016.sql'",
        );
        if (!baseline.length) throw new Error('017.sql requiere 016.sql registrada.');
        const [partial] = await c.query<RowDataPacket[]>(
          "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('identity_users','identity_external_accounts','identity_user_roles','identity_sessions','identity_audit_events')",
        );
        if (partial.length)
          throw new Error(
            '017.sql detenida: esquema de identidad parcial o sin registro. Inspeccionar y recuperar manualmente antes de continuar.',
          );
      }
      // MySQL DDL commits implicitly: reject orphaned history before any 007 statement.
      if (name === '007.sql') await requireHistoricalExpensePeriods(c);
      if (name === '013.sql') {
        const [existing] = await c.query<RowDataPacket[]>(
          "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='knowledge_edit_proposals'",
        );
        if (existing.length)
          throw new Error(
            '013.sql detenida: existe tabla de propuestas sin registro. Inspeccionar aplicación parcial.',
          );
      }
      if (name === '014.sql') {
        const [baseline] = await c.execute<RowDataPacket[]>(
          "SELECT name FROM schema_migrations WHERE name='013.sql'",
        );
        if (!baseline.length) throw new Error('014.sql requiere 013.sql registrada.');
        const [existing] = await c.query<RowDataPacket[]>(
          "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('special_events','event_participants','event_money_movements')",
        );
        if (existing.length)
          throw new Error(
            '014.sql detenida: existen tablas de Eventos sin registro. Inspeccionar aplicación parcial antes de continuar.',
          );
      }
      if (name === '012.sql') {
        // Applied migration handling remains unchanged.
        const [existing] = await c.query<RowDataPacket[]>(
          "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('knowledge_categories','knowledge_documents','knowledge_document_versions','knowledge_library_state')",
        );
        if (existing.length)
          throw new Error(
            '012.sql detenida: existen estructuras documentales sin registro de migración. Inspeccionar la aplicación parcial antes de continuar. No se modificaron estas tablas.',
          );
      }
      if (name === '015.sql') {
        const [baseline] = await c.execute<RowDataPacket[]>(
          "SELECT name FROM schema_migrations WHERE name='014.sql'",
        );
        if (!baseline.length) throw new Error('015.sql requiere 014.sql registrada.');
        const [partial] = await c.query<RowDataPacket[]>(
          "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='period_expenses' AND COLUMN_NAME IN ('special_event_id','voided_at','void_reason')",
        );
        if (partial.length)
          throw new Error(
            '015.sql detenida: ampliación parcial de Gastos sin registro. Inspeccionar antes de continuar.',
          );
      }
      if (name === '016.sql') {
        const [baseline] = await c.execute<RowDataPacket[]>(
          "SELECT name FROM schema_migrations WHERE name='015.sql'",
        );
        if (!baseline.length) throw new Error('016.sql requiere 015.sql registrada.');
        const [partial] = await c.query<RowDataPacket[]>(
          "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND ((TABLE_NAME='special_events' AND COLUMN_NAME IN ('event_number','location')) OR (TABLE_NAME='periods' AND COLUMN_NAME IN ('event_sequence','event_delete_receipts')))",
        );
        if (partial.length)
          throw new Error(
            '016.sql detenida: ampliación parcial sin registro. Inspeccionar antes de continuar.',
          );
      }
      const sql = await readFile(resolve(directory, name), 'utf8');
      for (const statement of sql.split(';').filter((x) => x.trim())) {
        if (name === '007.sql' && statement.trim().toUpperCase() === 'COMMIT')
          await requireHistoricalExpensePeriods(c);
        await c.query(statement);
      }
      if (name === '033.sql') {
        const [installed] = await c.query<RowDataPacket[]>(
          "SELECT TRIGGER_NAME FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE() AND EVENT_OBJECT_TABLE='education_person_links' AND ACTION_TIMING='AFTER' AND TRIGGER_NAME IN ('participant_link_update_barrier','participant_link_update_revoke','participant_link_delete_barrier','participant_link_delete_revoke')",
        );
        if (installed.length !== 4) throw Error('033.sql: postflight incompleto.');
      }
      if (name === '034.sql') await checkPushSchema(c, true);
      if (name === '025.sql') await inspectPaymentSchema(c, 'created');
      try {
        await c.execute('INSERT INTO schema_migrations(name) VALUES (?)', [name]);
      } catch (error) {
        if (name === '022.sql') {
          throw new Error(
            '022.sql: DDL completado pero registro no confirmado. Detenerse; NO reejecutar. ' +
              'Reconciliar esquema e historial manualmente según docs/PRODUCTION_MIGRATIONS.md.',
          );
        }
        throw error;
      }
      console.log('Migración aplicada:', name);
    }
    const [unlock] = await c.query<RowDataPacket[]>(
      "SELECT RELEASE_LOCK('prisma_migrate') released",
    );
    if (unlock[0]?.released !== 1)
      throw new Error(
        'No se confirmó la liberación del bloqueo de migración. Revisá el historial.',
      );
  } catch (error) {
    if (acquired) {
      try {
        await c.rollback();
      } catch {
        console.error(
          'Falló el rollback del runner. Revisá el esquema y el historial antes de continuar.',
        );
      }
    }
    // Disconnect to drop session locks and any temporary DDL state before another run.
    discardConnection(c);
    throw error;
  }
  c.release();
}
if (process.argv[1]?.endsWith('migrate.ts') || process.argv[1]?.endsWith('migrate.js')) {
  try {
    await migrate();
  } finally {
    await pool.end();
  }
}

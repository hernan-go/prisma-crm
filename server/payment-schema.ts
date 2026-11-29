import { query, type Connection } from './db.js';
import { AppError } from './errors.js';

const columns = [
  'operation_id:char(36)',
  "owner_kind:enum('identity','legacy')",
  'owner_ref:varchar(64)',
  "status:enum('confirmed','cancelled')",
  'canonical_version:tinyint unsigned',
  'request_hash:char(64)',
  'original_payment_id:int unsigned',
  'resolved_at:timestamp(3)',
];
export async function inspectPaymentSchema(
  db: Connection,
  phase: 'registered' | 'before' | 'created',
) {
  const unavailable = () =>
    new AppError(503, 'Alta de pagos no disponible.', { code: 'PAYMENT_SCHEMA_UNAVAILABLE' });
  const history = await query<{ name: string }>(
    "SELECT name FROM schema_migrations WHERE name IN ('023.sql','025.sql')",
    [],
    db,
  );
  if (
    !history.some((r) => r.name === '023.sql') ||
    history.some((r) => r.name === '025.sql') !== (phase === 'registered')
  )
    throw unavailable();
  const table = 'payment_creation_operations';
  const tables = await query<{ engine: string; collation: string }>(
    'SELECT ENGINE engine,TABLE_COLLATION collation FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?',
    [table],
    db,
  );
  if (phase === 'before') {
    if (tables.length) throw unavailable();
    return;
  }
  if (tables[0]?.engine !== 'InnoDB' || tables[0]?.collation !== 'ascii_bin') throw unavailable();
  const fields = await query<{
    name: string;
    t: string;
    n: string;
    c: string | null;
    d: string | null;
    extra: string;
  }>(
    'SELECT COLUMN_NAME name,COLUMN_TYPE t,IS_NULLABLE n,COLLATION_NAME c,COLUMN_DEFAULT d,EXTRA extra FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY ORDINAL_POSITION',
    [table],
    db,
  );
  if (
    fields.length !== columns.length ||
    fields.some(
      (f, i) =>
        f.name + ':' + f.t !== columns[i] ||
        f.n !== ([4, 5, 6].includes(i) ? 'YES' : 'NO') ||
        (i === 0 || i === 1 || i === 2 || i === 3 || i === 5
          ? f.c !== 'ascii_bin'
          : f.c !== null) ||
        (i === 7
          ? f.d?.toUpperCase() !== 'CURRENT_TIMESTAMP(3)' || /on update/i.test(f.extra)
          : f.d !== null || f.extra !== ''),
    )
  )
    throw unavailable();
  const keys = await query<{ name: string; col: string }>(
    'SELECT CONSTRAINT_NAME name,COLUMN_NAME col FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?',
    [table],
    db,
  );
  if (keys.length !== 1 || keys[0].name !== 'PRIMARY' || keys[0].col !== 'operation_id')
    throw unavailable();
  const checks = await query<{ name: string; enforced: string; clause: string }>(
    "SELECT tc.CONSTRAINT_NAME name,tc.ENFORCED enforced,cc.CHECK_CLAUSE clause FROM information_schema.TABLE_CONSTRAINTS tc JOIN information_schema.CHECK_CONSTRAINTS cc ON cc.CONSTRAINT_SCHEMA=tc.CONSTRAINT_SCHEMA AND cc.CONSTRAINT_NAME=tc.CONSTRAINT_NAME WHERE tc.TABLE_SCHEMA=DATABASE() AND tc.TABLE_NAME=? AND tc.CONSTRAINT_TYPE='CHECK'",
    [table],
    db,
  );
  const normalize = (value: string) =>
    value
      .toLowerCase()
      .replace(/\\/g, '')
      .replace(/_[a-z0-9]+(?=')/g, '')
      .replace(/[\s`()]/g, '');
  const expected =
    "(status = 'confirmed' AND canonical_version IS NOT NULL AND canonical_version = 1 AND request_hash IS NOT NULL AND REGEXP_LIKE(request_hash, '^[0-9a-f]{64}$', 'c') AND original_payment_id IS NOT NULL AND original_payment_id > 0) OR (status = 'cancelled' AND canonical_version IS NULL AND request_hash IS NULL AND original_payment_id IS NULL)";
  if (
    checks.length !== 1 ||
    checks[0].name !== 'payment_operation_terminal' ||
    checks[0].enforced !== 'YES' ||
    normalize(checks[0].clause) !== normalize(expected)
  )
    throw unavailable();
}

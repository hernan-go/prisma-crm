import { afterEach, expect, it, vi } from 'vitest';
import type { PoolConnection } from 'mysql2/promise';
import { pool } from '../server/db';
import { migrate } from '../server/migrate';

afterEach(() => {
  vi.restoreAllMocks();
});

function migrationConnection() {
  const connection = {
    query: vi.fn().mockResolvedValue([[{ acquired: 1, released: 1 }]]),
    rollback: vi.fn().mockResolvedValue(undefined),
    destroy: vi.fn(),
    release: vi.fn(),
  };
  vi.spyOn(pool, 'getConnection').mockResolvedValue(connection as unknown as PoolConnection);
  return connection;
}

it.each([0, null])('discards a migration session on unconfirmed unlock (%s)', async (released) => {
  const db = migrationConnection();
  db.query.mockImplementation(async (sql: string) =>
    sql.includes('RELEASE_LOCK') ? [[{ released }]] : [[{ acquired: 1 }]],
  );
  await expect(migrate('000.sql')).rejects.toThrow(/bloqueo/);
  expect(db.destroy).toHaveBeenCalledOnce();
  expect(db.release).not.toHaveBeenCalled();
});

it('preserves the migration error when rollback also fails', async () => {
  const db = migrationConnection();
  const original = new Error('history unavailable');
  db.query.mockResolvedValueOnce([[{ acquired: 1 }]]).mockRejectedValueOnce(original);
  db.rollback.mockRejectedValueOnce(new Error('rollback unavailable'));
  await expect(migrate('000.sql')).rejects.toBe(original);
  expect(db.destroy).toHaveBeenCalledOnce();
  expect(db.release).not.toHaveBeenCalled();
});

it('discards an uncertain migration lock acquisition', async () => {
  const db = migrationConnection();
  const original = new Error('lock response lost');
  db.query.mockRejectedValueOnce(original);
  await expect(migrate('000.sql')).rejects.toBe(original);
  expect(db.destroy).toHaveBeenCalledOnce();
  expect(db.release).not.toHaveBeenCalled();
});

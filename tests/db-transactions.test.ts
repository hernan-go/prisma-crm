import { afterEach, expect, it, vi } from 'vitest';
import type { PoolConnection } from 'mysql2/promise';
import { peopleTransaction, pool, transaction, readSnapshot } from '../server/db';

afterEach(() => {
  vi.restoreAllMocks();
});

function connect() {
  const db = {
    query: vi
      .fn()
      .mockResolvedValueOnce([[{ acquired: 1 }]])
      .mockResolvedValue([[{ released: 1 }]]),
    beginTransaction: vi.fn(),
    commit: vi.fn(),
    rollback: vi.fn(),
    destroy: vi.fn(),
    release: vi.fn(),
  };
  vi.spyOn(pool, 'getConnection').mockResolvedValue(db as unknown as PoolConnection);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  return db;
}

it('returns a clean connection on lock timeout without starting a transaction', async () => {
  const db = connect();
  db.query.mockReset().mockResolvedValue([[{ acquired: 0 }]]);
  await expect(peopleTransaction(vi.fn())).rejects.toThrow('Person write lock timeout');
  expect(db.beginTransaction).not.toHaveBeenCalled();
  expect(db.rollback).not.toHaveBeenCalled();
  expect(db.release).toHaveBeenCalledOnce();
});

it('discards a connection when GET_LOCK may have succeeded', async () => {
  const db = connect();
  const error = Error('lost lock response');
  db.query.mockReset().mockRejectedValue(error);
  await expect(peopleTransaction(vi.fn())).rejects.toBe(error);
  expect(db.destroy).toHaveBeenCalledOnce();
  expect(db.release).not.toHaveBeenCalled();
  expect(db.beginTransaction).not.toHaveBeenCalled();
});

it('discards a partially configured snapshot', async () => {
  const db = connect();
  db.query.mockRejectedValue(Error('snapshot'));
  await expect(readSnapshot(vi.fn())).rejects.toThrow('snapshot');
  expect(db.destroy).toHaveBeenCalledOnce();
  expect(db.release).not.toHaveBeenCalled();
});

for (const run of [transaction, peopleTransaction]) {
  it.each(['beginTransaction', 'commit'] as const)(
    run.name + ' %s uncertainty discards without replay',
    async (step) => {
      const db = connect();
      const error = Error(step);
      db[step].mockRejectedValue(error);
      const work = vi.fn().mockResolvedValue(42);
      await expect(run(work)).rejects.toBe(error);
      expect(work).toHaveBeenCalledTimes(step === 'commit' ? 1 : 0);
      expect(db.destroy).toHaveBeenCalledOnce();
      expect(db.release).not.toHaveBeenCalled();
      expect(db.rollback).not.toHaveBeenCalled();
    },
  );

  it(run.name + ' keeps the original failure if rollback fails', async () => {
    const db = connect();
    db.rollback.mockRejectedValue(Error('rollback'));
    const error = Error('write');
    await expect(
      run(async () => {
        throw error;
      }),
    ).rejects.toBe(error);
    expect(db.destroy).toHaveBeenCalledOnce();
    expect(db.release).not.toHaveBeenCalled();
    if (run === peopleTransaction) expect(db.query).toHaveBeenCalledOnce();
  });
}

it.each([0, null])('keeps a confirmed commit when RELEASE_LOCK returns %s', async (released) => {
  const db = connect();
  db.query.mockResolvedValue([[{ released }]]);
  await expect(peopleTransaction(async () => 42)).resolves.toBe(42);
  expect(db.commit).toHaveBeenCalledOnce();
  expect(db.destroy).toHaveBeenCalledOnce();
  expect(db.release).not.toHaveBeenCalled();
});

it('keeps the write error if unlock fails after rollback', async () => {
  const db = connect();
  db.query.mockRejectedValue(Error('unlock'));
  const error = Error('write');
  await expect(
    peopleTransaction(async () => {
      throw error;
    }),
  ).rejects.toBe(error);
  expect(db.rollback).toHaveBeenCalledOnce();
  expect(db.destroy).toHaveBeenCalledOnce();
  expect(db.release).not.toHaveBeenCalled();
});

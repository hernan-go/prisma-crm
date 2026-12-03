import { readSnapshot, query } from '../db.js';
import { AppError } from '../errors.js';
import { readEventEconomy } from '../event-economy.js';
export async function eventsContext(period: string) {
  return readSnapshot(async (db) => {
    const [p] = await query<{ id: number }>(
      'SELECT id FROM periods WHERE year=? AND month=?',
      [Number(period.slice(0, 4)), Number(period.slice(5))],
      db,
    );
    if (!p) throw new AppError(404, 'Período inexistente.');
    return readEventEconomy(p.id, db);
  });
}

import 'dotenv/config';
import mysql, {
  type PoolConnection,
  type RowDataPacket,
  type ResultSetHeader,
} from 'mysql2/promise';
import { mysqlTransport } from './mysql-transport.js';

function createPool() {
  return mysql.createPool({
    ...mysqlTransport(process.env),
    user: process.env.DB_USER || 'prisma',
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME || 'prisma',
    connectionLimit: 8,
    charset: 'utf8mb4',
    dateStrings: true,
    timezone: 'Z',
  });
}

// Modules used by offline tools and unit tests need no credentials at import time.
let sharedPool: ReturnType<typeof createPool> | undefined;
let closed = false;
function activePool() {
  if (closed) throw Error('Pool is closed.');
  return (sharedPool ??= createPool());
}
export const pool = {
  async getConnection() {
    return activePool().getConnection();
  },
  get execute() {
    const db = activePool();
    return db.execute.bind(db);
  },
  get query() {
    const db = activePool();
    return db.query.bind(db);
  },
  async end() {
    closed = true;
    await sharedPool?.end();
  },
};
export type Connection = Pick<PoolConnection, 'execute'>;
export async function query<T = Record<string, any>>(
  sql: string,
  values: any[] = [],
  db: Connection = pool,
): Promise<T[]> {
  const [rows] = await db.execute<RowDataPacket[]>(sql, values);
  return rows as T[];
}
export async function execute(sql: string, values: any[] = [], db: Connection = pool) {
  const [r] = await db.execute<ResultSetHeader>(sql, values);
  return r;
}
type Work<T> = (db: PoolConnection) => Promise<T>;
const discarded = new WeakSet<PoolConnection>();

export function discardConnection(db: PoolConnection) {
  if (discarded.has(db)) return;
  discarded.add(db);
  try {
    db.destroy();
  } catch {
    console.error('Failed to destroy an unusable MySQL connection');
  }
}

async function withConnection<T>(fn: Work<T>) {
  const db = await pool.getConnection();
  try {
    return await fn(db);
  } finally {
    if (!discarded.has(db)) db.release();
  }
}

export function transaction<T>(fn: Work<T>) {
  return withConnection((db) => onConnection(db, fn));
}

export function readSnapshot<T>(fn: Work<T>) {
  return withConnection((db) => onConnection(db, fn, true));
}

export async function onConnection<T>(db: PoolConnection, fn: Work<T>, snapshot = false) {
  try {
    if (snapshot) {
      await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
      await db.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
    } else {
      await db.beginTransaction();
    }
  } catch (error) {
    discardConnection(db);
    throw error;
  }
  let result: T;
  try {
    result = await fn(db);
  } catch (error) {
    try {
      await db.rollback();
    } catch {
      discardConnection(db);
      console.warn('MySQL rollback failed; connection discarded');
    }
    throw error;
  }
  try {
    await db.commit();
  } catch (error) {
    // The server may have committed before the reply was lost.
    discardConnection(db);
    throw error;
  }
  return result;
}

// Serialize person writes across processes so duplicate checks cannot race imports.
export function peopleTransaction<T>(fn: Work<T>) {
  return withConnection(async (db) => {
    let acquired: unknown;
    try {
      const [rows] = await db.query<RowDataPacket[]>(
        "SELECT GET_LOCK(CONCAT(DATABASE(), ':people'),15) acquired",
      );
      acquired = rows[0]?.acquired;
      if (acquired !== 0 && acquired !== 1) throw new Error('Person write lock unavailable');
    } catch (error) {
      discardConnection(db);
      throw error;
    }
    if (acquired === 0) throw new Error('Person write lock timeout');
    try {
      return await onConnection(db, fn);
    } finally {
      await unlockPeople(db);
    }
  });
}

async function unlockPeople(db: PoolConnection) {
  if (!discarded.has(db)) {
    try {
      const [rows] = await db.query<RowDataPacket[]>(
        "SELECT RELEASE_LOCK(CONCAT(DATABASE(), ':people')) released",
      );
      if (rows[0]?.released !== 1) throw new Error('Person write unlock unconfirmed');
    } catch {
      // Preserve either the confirmed result or the original transaction error.
      discardConnection(db);
      console.warn('Person write unlock failed; connection discarded');
    }
  }
}

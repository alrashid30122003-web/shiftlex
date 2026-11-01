// The only door to the database. Every query runs inside a transaction that first switches to the limited role
// shiftlex_app and tells PostgreSQL who is asking (app.user_id), so the row-level security rules in the schema
// migration (netlify/database/migrations) decide what comes back — not the page.
import { Pool, types } from 'pg';
import { getConnectionString } from '@netlify/database';

// Return dates as 'YYYY-MM-DD' text (not JavaScript Date objects, which shift by time zone) and numbers as numbers.
types.setTypeParser(1082, (v) => v);              // date
types.setTypeParser(1700, (v) => parseFloat(v));  // numeric (pay rate 1.0 / 2.0)

// One shared pool of connections, created on first use (kept on globalThis so the dev server's reloads don't open new ones).
// On this computer: DATABASE_URL from .env.local. Online on Netlify: the Netlify Database connection string.
const g = globalThis as unknown as { pgPool?: Pool };
function pool() {
  if (!g.pgPool) {
    g.pgPool = new Pool({ connectionString: process.env.DATABASE_URL || getConnectionString(), max: 5 });
    // A dropped idle connection (e.g. during `npm run db:reset`) must not crash the website; the pool simply opens a new one.
    g.pgPool.on('error', (e) => console.error('database connection lost:', e.message));
  }
  return g.pgPool;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- rows come from SQL; each page names the columns it reads
export type Row = Record<string, any>;
export type Query = <R = Row>(sql: string, params?: unknown[]) => Promise<R[]>;

// asUser(userId, async (q) => { ... q('select …', [params]) ... })
// If anything inside fails, the whole transaction is rolled back, so nothing is half-saved.
export async function asUser<T>(userId: string | null, work: (q: Query) => Promise<T>): Promise<T> {
  const client = await pool().connect();
  try {
    await client.query('begin');
    await client.query('set local role shiftlex_app'); // never the owner: no delete rights, row-level security applies
    await client.query("select set_config('app.user_id', $1, true)", [userId ?? '']);
    const result = await work(async (sql, params) => (await client.query(sql, params)).rows);
    await client.query('commit');
    return result;
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }
}

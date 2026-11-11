// The local ShiftLex database. Two commands:
//   npm run db:reset    WIPES the local `shiftlex` database and builds it again from every migration
//                       in netlify/database/migrations (tables + rules, then the demo data).
//   npm run db:update   keeps your data and applies only the migrations that are new since last time.
// Needs in .env.local: PG_ADMIN_URL (the PostgreSQL admin "postgres") and DATABASE_URL (the website's limited role).
import pg from 'pg';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const update = process.argv.includes('--update');
const env = Object.fromEntries(
  readFileSync('.env.local', 'utf8').split(/\r?\n/).filter((l) => l.includes('=') && !l.startsWith('#'))
    .map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; })
);
if (!env.PG_ADMIN_URL || !env.DATABASE_URL) { console.error('Missing PG_ADMIN_URL or DATABASE_URL in .env.local'); process.exit(1); }
const app = new URL(env.DATABASE_URL);
const dbName = app.pathname.slice(1), appRole = decodeURIComponent(app.username), appPassword = decodeURIComponent(app.password);
const ident = (s) => '"' + s.replace(/"/g, '""') + '"';
const literal = (s) => "'" + s.replace(/'/g, "''") + "'";

// 1. (reset only) as admin: the website's role (no admin rights, no delete rights) and a fresh, empty database
if (!update) {
  const admin = new pg.Client({ connectionString: env.PG_ADMIN_URL });
  await admin.connect();
  const { rowCount: roleExists } = await admin.query('select 1 from pg_roles where rolname = $1', [appRole]);
  await admin.query(`${roleExists ? 'alter' : 'create'} role ${ident(appRole)} login password ${literal(appPassword)}`);
  await admin.query('select pg_terminate_backend(pid) from pg_stat_activity where datname = $1 and pid <> pg_backend_pid()', [dbName]);
  await admin.query(`drop database if exists ${ident(dbName)}`);
  await admin.query(`create database ${ident(dbName)}`);
  await admin.end();
  console.log(`✓ database "${dbName}" created, website role "${appRole}" ready`);
}

// 2. as admin, inside the database: the migrations, in order. This database remembers which ones it already has
//    in the table _local_migrations (online, Netlify keeps its own list), so db:update runs only the new ones.
const adminUrl = new URL(env.PG_ADMIN_URL); adminUrl.pathname = '/' + dbName;
const db = new pg.Client({ connectionString: adminUrl.toString() });
await db.connect();
if (!update) {
  await db.query('create table _local_migrations (name text primary key, applied_at timestamptz not null default now())');
} else if (!(await db.query("select to_regclass('public._local_migrations') as t")).rows[0].t) {
  console.error('This database does not remember its migrations yet. Run `npm run db:reset` once (it wipes the local data).');
  process.exit(1);
}
const have = new Set((await db.query('select name from _local_migrations')).rows.map((r) => r.name));
const dir = 'netlify/database/migrations';
let applied = 0;
for (const name of readdirSync(dir).sort()) {
  if (have.has(name)) continue;
  await db.query('begin');   // all or nothing: a migration that fails leaves the database as it was
  try {
    await db.query(readFileSync(`${dir}/${name}/migration.sql`, 'utf8'));
    await db.query('insert into _local_migrations (name) values ($1)', [name]);
    await db.query('commit');
  } catch (e) {
    await db.query('rollback');
    console.error(`✗ ${name}: ${e.message}`);
    process.exit(1);
  }
  console.log(`✓ ${dir}/${name}/migration.sql`);
  applied++;
}
if (update && applied === 0) console.log('✓ nothing new: the database is already up to date');

// 3. (reset only) private data that must never leave this computer: every .sql file in local/ (git-ignored).
//    `npm run db:reset:demo` skips this and gives the demo exactly as it is online.
if (!update && !process.argv.includes('--demo') && existsSync('local')) {
  for (const file of readdirSync('local').filter((f) => f.endsWith('.sql')).sort()) {
    await db.query(readFileSync(`local/${file}`, 'utf8'));
    console.log(`✓ local/${file} (only on this computer)`);
  }
}
const { rows: [c] } = await db.query(`select (select count(*) from workers)::int as workers, (select count(*) from shifts)::int as shifts, (select count(*) from users)::int - 1 as logins`);
console.log(`✓ ${c.workers} workers, ${c.shifts} shifts, ${c.logins} logins (password demo-demo)`);
await db.end();

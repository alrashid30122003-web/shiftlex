// Creates (or re-creates) the ShiftLex database with the demo data. Run:  npm run db:reset
// WARNING: it wipes the local `shiftlex` database and starts again from the migrations in netlify/database/migrations.
// Needs in .env.local: PG_ADMIN_URL (the PostgreSQL admin "postgres") and DATABASE_URL (the website's limited role).
import pg from 'pg';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const env = Object.fromEntries(
  readFileSync('.env.local', 'utf8').split(/\r?\n/).filter((l) => l.includes('=') && !l.startsWith('#'))
    .map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; })
);
if (!env.PG_ADMIN_URL || !env.DATABASE_URL) { console.error('Missing PG_ADMIN_URL or DATABASE_URL in .env.local'); process.exit(1); }
const app = new URL(env.DATABASE_URL);
const dbName = app.pathname.slice(1), appRole = decodeURIComponent(app.username), appPassword = decodeURIComponent(app.password);
const ident = (s) => '"' + s.replace(/"/g, '""') + '"';
const literal = (s) => "'" + s.replace(/'/g, "''") + "'";

// 1. as admin: the website's role (no admin rights, no delete rights) and a fresh, empty database
const admin = new pg.Client({ connectionString: env.PG_ADMIN_URL });
await admin.connect();
const { rowCount: roleExists } = await admin.query('select 1 from pg_roles where rolname = $1', [appRole]);
await admin.query(`${roleExists ? 'alter' : 'create'} role ${ident(appRole)} login password ${literal(appPassword)}`);
await admin.query('select pg_terminate_backend(pid) from pg_stat_activity where datname = $1 and pid <> pg_backend_pid()', [dbName]);
await admin.query(`drop database if exists ${ident(dbName)}`);
await admin.query(`create database ${ident(dbName)}`);
await admin.end();
console.log(`✓ database "${dbName}" created, website role "${appRole}" ready`);

// 2. as admin, inside the new database: every migration in order (tables + rules, then the demo restaurant)
const adminUrl = new URL(env.PG_ADMIN_URL); adminUrl.pathname = '/' + dbName;
const db = new pg.Client({ connectionString: adminUrl.toString() });
await db.connect();
const dir = 'netlify/database/migrations';
for (const file of readdirSync(dir).sort().map((m) => `${dir}/${m}/migration.sql`)) {
  await db.query(readFileSync(file, 'utf8'));
  console.log(`✓ ${file}`);
}

// 3. private data that must never leave this computer: every .sql file in local/ (git-ignored), e.g. real names.
//    `npm run db:reset:demo` skips this and gives the fictional demo exactly as it is online.
if (!process.argv.includes('--demo') && existsSync('local')) {
  for (const file of readdirSync('local').filter((f) => f.endsWith('.sql')).sort()) {
    await db.query(readFileSync(`local/${file}`, 'utf8'));
    console.log(`✓ local/${file} (only on this computer)`);
  }
}
const { rows: [c] } = await db.query(`select (select count(*) from workers)::int as workers, (select count(*) from shifts)::int as shifts, (select count(*) from users)::int - 1 as logins`);
console.log(`✓ ${c.workers} workers, ${c.shifts} shifts, ${c.logins} logins (password demo-demo)`);
await db.end();

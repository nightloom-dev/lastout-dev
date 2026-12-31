import { execFileSync } from 'node:child_process';
import pg from 'pg';

// Creates the database of the scenarios when it is missing and brings it to the current schema.
const url = new URL(process.env.DATABASE_URL ?? '');
const name = url.pathname.slice(1);
const server = new URL(url);
server.pathname = '/postgres';
const client = new pg.Client({ connectionString: server.href });
await client.connect();
const { rowCount } = await client.query('select 1 from pg_database where datname = $1', [name]);
if (!rowCount) await client.query(`create database ${pg.escapeIdentifier(name)}`);
await client.end();
execFileSync('npm', ['run', '-s', 'migrate'], { stdio: 'inherit' });

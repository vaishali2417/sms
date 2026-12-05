import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';

export { demoPassword, seedDemo } from './seed.js';

export async function openDatabase(location = 'memory://') {
  const db = new PGlite(location);
  await db.exec(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
  await db.exec("SET TIME ZONE 'Asia/Kolkata'");
  return db;
}

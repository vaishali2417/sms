import { randomBytes } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createApp } from './app.js';
import { openDatabase, seedDemo } from './db.js';

const root = resolve(process.env.DEMO_DATA_DIR ?? '.data');
await mkdir(root, { recursive: true });
const db = await openDatabase(resolve(root, 'postgres'));
await seedDemo(db);
const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? '127.0.0.1';
const app = createApp(db, {
  secret: process.env.JWT_SECRET ?? randomBytes(32).toString('hex'),
  deliverCode: ({ address, purpose, code }) => console.info(`[demo OTP] ${purpose} ${address}: ${code}`),
  staticRoot: resolve('dist'),
});
const server = app.listen(port, host, () => console.info(`Bloom Demo API on http://${host}:${port}`));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(async () => {
    await db.close();
    process.exitCode = 0;
  }));
}

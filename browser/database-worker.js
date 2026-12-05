import { PGlite } from '@electric-sql/pglite';
import { worker } from '@electric-sql/pglite/worker';
import schema from '../server/schema.sql?raw';

worker({
  async init(options) {
    const db = new PGlite(options);
    await db.exec(schema);
    await db.exec("SET TIME ZONE 'Asia/Kolkata'");
    return db;
  },
});

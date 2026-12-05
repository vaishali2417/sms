import { PGliteWorker } from '@electric-sql/pglite/worker';
import { apiError, apiRoutes } from '../server/api-routes.js';
import { seedDemo } from '../server/seed.js';
import { handle } from './router.js';

const database = 'bloom-salon-pages-v1';
const otpKey = 'bloom.browser.otp-key';
let initialization;

function initialize() {
  if (!initialization) {
    initialization = (async () => {
      const worker = new Worker(new URL('./database-worker.js', import.meta.url), { type: 'module' });
      try {
        const db = await PGliteWorker.create(worker, { id: database, dataDir: `idb://${database}` });
        await seedDemo(db);
        let secret = sessionStorage.getItem(otpKey);
        if (!secret) {
          secret = crypto.randomUUID();
          sessionStorage.setItem(otpKey, secret);
        }
        return apiRoutes(db, { secret, showDemoCodes: true });
      } catch (error) {
        worker.terminate();
        console.error('Could not initialize the browser demo:', error);
        throw new Error('The demo database could not start. Allow site storage or try another browser.');
      }
    })().catch((error) => { initialization = undefined; throw error; });
  }
  return initialization;
}

export async function sendRequest(path, { signal, ...options }) {
  signal?.throwIfAborted();
  const router = await initialize();
  signal?.throwIfAborted();
  try {
    return await handle(router, new URL(path, 'https://bloom.invalid'), options);
  } catch (error) {
    const { status, message } = apiError(error);
    return Response.json({ error: message }, { status });
  }
}

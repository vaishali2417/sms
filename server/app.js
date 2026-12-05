import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { resolve } from 'node:path';
import { apiError, apiRoutes } from './api-routes.js';

export function createApp(db, { secret, deliverCode, staticRoot } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));
  app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 60, message: { error: 'Too many attempts. Try again later.' } }));
  app.use('/api', apiRoutes(db, { secret, deliverCode }));
  if (staticRoot) {
    app.use(express.static(staticRoot));
    app.get('/{*path}', (_req, res) => res.sendFile(resolve(staticRoot, 'index.html')));
  }
  app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    const { status, message } = apiError(error);
    return res.status(status).json({ error: message });
  });
  return app;
}

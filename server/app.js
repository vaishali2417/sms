import express, { Router } from 'express';
import { resolve } from 'node:path';
import { ZodError } from 'zod';
import { appointmentsRoutes } from './appointments.js';
import { authRoutes } from './auth.js';
import { billingRoutes } from './billing.js';
import { catalogRoutes } from './catalog.js';
import { engagementRoutes } from './engagement.js';
import { insightsRoutes } from './insights.js';
import { inventoryRoutes, staffRoutes } from './operations.js';
import { platformRoutes, usersRoutes } from './platform.js';
import { authenticate, HttpError, id, requireBranch } from './security.js';

export function createApp(db, { secret, deliverCode, staticRoot } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));
  app.get('/api/health', async (_req, res) => {
    await db.query('SELECT 1');
    res.json({ status: 'ok', mode: 'local-demo' });
  });
  app.use('/api/auth', authRoutes(db, secret, deliverCode));
  const privateApi = Router();
  privateApi.use(authenticate(db, secret));
  privateApi.get('/me', (req, res) => res.json(req.user));
  privateApi.use(platformRoutes(db));
  const branch = Router({ mergeParams: true });
  branch.use(async (req, _res, next) => {
    req.branch = await requireBranch(db, req.user, id.parse(req.params.branchId));
    next();
  });
  branch.use('/appointments', appointmentsRoutes(db));
  branch.use('/inventory', inventoryRoutes(db));
  branch.use('/staff', staffRoutes(db));
  branch.use('/users', usersRoutes(db));
  branch.use(catalogRoutes(db), billingRoutes(db), engagementRoutes(db), insightsRoutes(db));
  privateApi.use('/branches/:branchId', branch);
  app.use('/api', privateApi, (_req, res) => res.status(404).json({ error: 'API route not found.' }));
  if (staticRoot) {
    app.use(express.static(staticRoot));
    app.get('/{*path}', (_req, res) => res.sendFile(resolve(staticRoot, 'index.html')));
  }
  app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof HttpError) return res.status(error.status).json({ error: error.message });
    if (error instanceof ZodError) return res.status(422).json({
      error: error.issues.map((issue) => `${issue.path.join('.') || 'Input'}: ${issue.message}`).join(' · '),
    });
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON request.' });
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large.' });
    if (error.code === '23505') return res.status(409).json({ error: 'A matching record already exists.' });
    console.error(error);
    res.status(500).json({ error: 'Something went wrong on the demo server.' });
  });
  return app;
}

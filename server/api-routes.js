import { Router } from 'express';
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

export function apiRoutes(db, options) {
  const router = Router();
  router.get('/health', async (_req, res) => {
    await db.query('SELECT 1');
    res.json({ status: 'ok', mode: options.showDemoCodes ? 'browser-demo' : 'local-demo' });
  });
  router.use('/auth', authRoutes(db, options));
  const privateApi = Router();
  privateApi.use(authenticate(db, options.secret));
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
  router.use(privateApi, (_req, res) => res.status(404).json({ error: 'API route not found.' }));
  return router;
}

export function apiError(error) {
  if (error instanceof HttpError) return { status: error.status, message: error.message };
  if (error instanceof ZodError) return {
    status: 422, message: error.issues.map((issue) => `${issue.path.join('.') || 'Input'}: ${issue.message}`).join(' · '),
  };
  if (error.type === 'entity.parse.failed') return { status: 400, message: 'Invalid JSON request.' };
  if (error.type === 'entity.too.large') return { status: 413, message: 'Request is too large.' };
  if (error.code === '23505') return { status: 409, message: 'A matching record already exists.' };
  console.error(error);
  return { status: 500, message: 'Something went wrong in the demo API.' };
}

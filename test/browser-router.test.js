import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handle, Router } from '../browser/router.js';

const url = (path) => new URL(path, 'https://demo.example.test');

test('the browser transport applies async branch middleware and preserves nested route parameters', async () => {
  const api = Router();
  const branch = Router({ mergeParams: true });
  const bookings = Router();
  branch.use(async (req, _res, next) => {
    await Promise.resolve();
    req.branchId = req.params.branchId;
    next();
  });
  bookings.patch('/:id', (req, res) => res.json({
    branchId: req.branchId, appointmentId: req.params.id, source: req.query.source, status: req.body.status,
  }));
  branch.use('/appointments', bookings);
  api.use('/branches/:branchId', branch);
  const response = await handle(api, url('/branches/2/appointments/4?source=calendar'), {
    method: 'PATCH', body: { status: 'confirmed' },
  });
  assert.deepEqual(await response.json(), { branchId: '2', appointmentId: '4', source: 'calendar', status: 'confirmed' });
  assert.equal((await handle(api, url('/branches/2/appointments/4'), { method: 'GET' })).status, 404);
});

test('the browser transport stops at the first response and preserves invoice bytes', async () => {
  const api = Router();
  api.get('/invoice', (_req, res) => res.type('pdf').attachment('invoice.pdf').end(Uint8Array.of(37, 80, 68, 70)));
  api.use(() => assert.fail('Router continued past the completed response'));
  const response = await handle(api, url('/invoice'), {});
  assert.equal(response.headers.get('content-type'), 'application/pdf');
  assert.equal(response.headers.get('content-disposition'), 'attachment; filename="invoice.pdf"');
  assert.equal(await response.text(), '%PDF');
});

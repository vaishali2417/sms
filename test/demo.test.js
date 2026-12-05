import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../server/app.js';
import { demoPassword, openDatabase, seedDemo } from '../server/db.js';

let db;
let server;
let base;
const tokens = {};
const codes = [];

before(async () => {
  db = await openDatabase();
  await seedDemo(db);
  server = createApp(db, { secret: 'only-for-local-integration-tests', deliverCode: (entry) => codes.push(entry) }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}/api`;
  for (const role of ['admin', 'owner', 'reception', 'stylist', 'inventory', 'customer']) {
    tokens[role] = await login(`${role}@bloom.demo`, demoPassword);
  }
});

after(async () => {
  if (server) {
    server.close();
    await once(server, 'close');
  }
  if (db) await db.close();
});

async function call(path, { role, token = tokens[role], method = 'GET', body, status = 200 } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.headers.get('content-type')?.includes('application/pdf')) {
    assert.equal(response.status, status);
    return Buffer.from(await response.arrayBuffer());
  }
  const data = await response.json();
  assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(data)}`);
  return data;
}
async function login(email, password) {
  return (await call('/auth/login', { method: 'POST', body: { email, password } })).token;
}
const branch = (path, id = 1) => `/branches/${id}${path}`;

test('registration and reset use local one-time codes and revoke old sessions', async () => {
  const email = 'new.customer@example.test';
  const password = 'FictionalPassword26!';
  const credentials = { email, password };
  await call('/auth/register', { method: 'POST', body: { ...credentials, name: 'Demo Customer', branchId: 2 }, status: 202 });
  const registered = codes.at(-1);
  assert.equal(registered.address, email);
  assert.equal(registered.purpose, 'register');
  const incorrect = registered.code === '000000' ? '111111' : '000000';
  await call('/auth/verify', { method: 'POST', body: { email, code: incorrect }, status: 400 });
  await call('/auth/verify', { method: 'POST', body: { email, code: registered.code } });
  await call('/auth/verify', { method: 'POST', body: { email, code: registered.code }, status: 400 });
  const token = await login(email, password);
  assert.equal((await call('/me', { token })).role, 'customer');
  await call(branch('/wallet', 2), { token });
  await call(branch('/wallet'), { token, status: 404 });
  await call('/auth/forgot-password', { method: 'POST', body: { email }, status: 202 });
  const reset = codes.at(-1);
  assert.equal(reset.purpose, 'reset');
  await call('/auth/reset-password', { method: 'POST', body: { email, code: reset.code, password: 'ChangedPassword26!' } });
  await call('/me', { token, status: 401 });
  await login(email, 'ChangedPassword26!');
});

test('appointments enforce tenant scope, customer privacy, and collision rules', async () => {
  const branches = await call('/branches', { role: 'owner' });
  assert.deepEqual(branches.map((row) => row.id), [1, 2]);
  await call(branch('/customers', 3), { role: 'owner', status: 404 });
  await call(branch('/customers'), { role: 'stylist', status: 403 });
  const date = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  const startAt = `${date}T13:00:00+05:30`;
  const payload = { serviceId: 1, employeeId: 4, customerId: 2, startAt };
  const booking = await call(branch('/appointments'), { role: 'customer', method: 'POST', body: payload, status: 201 });
  assert.equal(booking.customer_id, 1);
  await call(branch('/appointments'), { role: 'reception', method: 'POST', body: payload, status: 409 });
  await call(branch('/appointments'), { role: 'reception', method: 'POST', body: { ...payload, startAt: `${date}T08:00:00+05:30` }, status: 409 });
  await call(branch(`/appointments/${booking.id}`), { role: 'stylist', method: 'PATCH', body: { status: 'confirmed' }, status: 403 });
  const status = await call(branch(`/appointments/${booking.id}`), { role: 'customer', method: 'PATCH', body: { status: 'cancelled' } });
  assert.equal(status.status, 'cancelled');
  const rebooked = await call(branch('/appointments'), { role: 'reception', method: 'POST', body: payload, status: 201 });
  for (const [role, status] of [['reception', 'confirmed'], ['reception', 'checked_in'], ['stylist', 'in_progress'], ['stylist', 'completed']]) {
    await call(branch(`/appointments/${rebooked.id}`), { role, method: 'PATCH', body: { status, notes: 'Internal service note' } });
  }
  const customerRows = await call(branch('/appointments'), { role: 'customer' });
  assert.ok(customerRows.every((row) => row.customer_id === 1 && !Object.hasOwn(row, 'notes')));
});

test('billing applies loyalty and tax atomically and serves a customer-scoped PDF', async () => {
  const body = { appointmentId: 4, paymentMode: 'razorpay', coupon: 'BLOOM10', points: 100 };
  const invoice = await call(branch('/invoices'), { role: 'reception', method: 'POST', body, status: 201 });
  assert.deepEqual([invoice.subtotal, invoice.tax_amount, invoice.total, invoice.points_earned], [130000, 23400, 153400, 75]);
  await call(branch('/invoices'), { role: 'reception', method: 'POST', body, status: 409 });
  const wallet = await call(branch('/wallet'), { role: 'customer' });
  assert.equal(wallet.points, 125);
  assert.equal(wallet.membership.active, true);
  const pdf = await call(branch(`/invoices/${invoice.id}/pdf`), { role: 'customer' });
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
});

test('inventory and attendance operations persist; purchase receipt cannot be repeated', async () => {
  const before = await call(branch('/inventory'), { role: 'inventory' });
  assert.equal(before.products.find((row) => row.name === 'Wax').low, true);
  const order = before.orders[0];
  const path = branch(`/inventory/orders/${order.id}`);
  await call(path, { role: 'inventory', method: 'PATCH' });
  await call(path, { role: 'inventory', method: 'PATCH', status: 409 });
  const after = await call(branch('/inventory'), { role: 'inventory' });
  assert.equal(after.products.find((row) => row.name === 'Wax').stock, 45);
  await call(branch(`/inventory/products/${order.product_id}`), { role: 'inventory', method: 'PATCH', body: { minimum: 50 } });
  assert.equal((await call(branch('/inventory'), { role: 'inventory' })).products.find((row) => row.name === 'Wax').low, true);
  await call(branch('/inventory/movements'), { role: 'inventory', method: 'POST',
    body: { productId: order.product_id, direction: 'out', quantity: 46, reason: 'Demo usage' }, status: 422 });
  const employee = (await call(branch('/staff'), { role: 'owner' })).employees.find((row) => row.id === 4);
  assert.ok(employee.commissions > 0);
  await call(branch('/staff/attendance'), { role: 'stylist', method: 'POST', body: { action: 'start' }, status: 201 });
  const clockOut = await call(branch('/staff/attendance'), { role: 'stylist', method: 'POST', body: { action: 'end' } });
  assert.ok(clockOut.ended_at);
});

test('campaigns queue only opted-in contacts and reviews are limited to completed visits', async () => {
  const campaign = await call(branch('/campaigns'), { role: 'owner', method: 'POST', status: 201,
    body: { name: 'Festive offers', channel: 'email', audience: 'festival', message: 'Explore our seasonal menu.' } });
  assert.equal(campaign.recipients, 1);
  const result = await call(branch(`/campaigns/${campaign.id}/simulate`), { role: 'owner', method: 'POST' });
  assert.equal(result.simulated, 1);
  assert.equal((await call(branch('/campaigns'), { role: 'owner' })).outbox[0].destination, 'customer@bloom.demo');
  const body = { appointmentId: 1, cleanliness: 5, service: 4, staff: 5, wait: 4 };
  await call(branch('/reviews'), { role: 'customer', method: 'POST', body, status: 409 });
  await call(branch('/reviews'), { role: 'customer', method: 'POST', body: { ...body, appointmentId: 5 }, status: 201 });
  await call(branch('/reviews'), { role: 'customer', method: 'POST', body: { ...body, appointmentId: 5 }, status: 409 });
});

test('assistant proposes a real slot without booking, and reports use recorded data', async () => {
  const input = { message: 'Book haircut tomorrow evening' };
  const proposal = await call(branch('/assistant'), { role: 'customer', method: 'POST', body: input });
  assert.equal(proposal.booking.serviceId, 1);
  assert.match(proposal.answer, /16:00 IST/);
  const before = await call(branch('/appointments'), { role: 'customer' });
  assert.ok(!before.some((row) => new Date(row.start_at).toISOString() === proposal.booking.startAt));
  await call(branch('/appointments'), { role: 'customer', method: 'POST', body: proposal.booking, status: 201 });
  const next = await call(branch('/assistant'), { role: 'customer', method: 'POST', body: input });
  assert.notEqual(next.booking.startAt, proposal.booking.startAt);
  assert.ok((await call(branch('/recommendations'), { role: 'customer' })).length > 0);
  const report = await call(branch('/reports'), { role: 'owner' });
  assert.ok(report.revenue.month >= 153400);
  assert.equal(report.customers.repeat, 1);
  assert.equal(report.products.find((row) => row.name === 'Wax').next_week_units, 8);
});

test('platform settings and account suspension enforce privileges', async () => {
  await call('/platform', { role: 'owner', status: 403 });
  assert.equal((await call('/platform', { role: 'admin' })).revenue.length, 2);
  const settings = { assistantEnabled: false, campaignSimulationEnabled: true };
  await call('/platform', { role: 'admin', method: 'PATCH', body: settings });
  await call(branch('/assistant'), { role: 'customer', method: 'POST', body: { message: 'Show prices' }, status: 403 });
  await call('/platform', { role: 'admin', method: 'PATCH', body: { ...settings, assistantEnabled: true } });
  await call(branch('/users/6'), { role: 'owner', method: 'PATCH', body: { enabled: false }, status: 404 });
  await call(branch('/users/6'), { role: 'admin', method: 'PATCH', body: { enabled: false } });
  await call('/me', { role: 'customer', status: 401 });
});

import { Router } from 'express';
import { z } from 'zod';
import { allow, category, email, HttpError, id, name } from './security.js';
import { canManage, desk, found, many, money, nullable, one, percent, send, text } from './helpers.js';

export function catalogRoutes(db) {
  const router = Router();
  const profile = z.object({
    name, email: nullable(email), mobile: nullable(z.string().trim().regex(/^\+?[0-9 ()-]{7,25}$/)),
    gender: nullable(z.enum(['Woman', 'Man', 'Nonbinary', 'Other', 'Prefer not to say'])),
    birthday: nullable(z.iso.date()), anniversary: nullable(z.iso.date()), address: nullable(text(350)),
    marketingOptIn: z.boolean().default(false),
  });
  const profileParams = (input) => [input.name, input.email, input.mobile, input.gender,
    input.birthday, input.anniversary, input.address, input.marketingOptIn];
  router.get('/customers', allow(...desk), async (req, res) => {
    res.json(await many(db, `SELECT c.*,
      (SELECT count(*)::integer FROM appointments a WHERE a.customer_id=c.id AND status='completed') AS visits,
      (SELECT COALESCE(sum(i.total),0)::float8 FROM invoices i JOIN appointments a ON a.id=i.appointment_id
        WHERE a.customer_id=c.id) AS spend
      FROM customers c WHERE c.branch_id=$1 ORDER BY c.name`, [req.branch.id]));
  });
  router.post('/customers', allow(...desk), async (req, res) => {
    send(res, await one(db, `INSERT INTO customers (branch_id,name,email,mobile,gender,birthday,anniversary,address,marketing_opt_in)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`, [req.branch.id, ...profileParams(profile.parse(req.body))]));
  });
  router.put('/customers/:id', allow(...desk, 'customer'), async (req, res) => {
    const { role, id: userId } = req.user;
    res.json(found(await one(db, `UPDATE customers SET name=$3,email=$4,mobile=$5,gender=$6,birthday=$7,
      anniversary=$8,address=$9,marketing_opt_in=$10 WHERE branch_id=$1 AND id=$2
      AND ($11<>'customer' OR user_id=$12) RETURNING *`,
    [req.branch.id, id.parse(req.params.id), ...profileParams(profile.parse(req.body)), role, userId]), 'Customer'));
  });
  router.get('/customers/:id/history', allow(...desk), async (req, res) => {
    const customerId = id.parse(req.params.id);
    found(await one(db, 'SELECT id FROM customers WHERE branch_id=$1 AND id=$2', [req.branch.id, customerId]), 'Customer');
    res.json(await many(db, `SELECT a.id,a.start_at,a.service_name,a.status,i.total FROM appointments a
      LEFT JOIN invoices i ON i.appointment_id=a.id WHERE a.branch_id=$1 AND a.customer_id=$2 ORDER BY a.start_at DESC`,
    [req.branch.id, customerId]));
  });
  router.get('/stylists', allow(...desk, 'stylist', 'customer'), async (req, res) =>
    res.json(await many(db, `SELECT id,name FROM users WHERE branch_id=$1 AND role='stylist' AND enabled ORDER BY name`, [req.branch.id])));
  router.get('/services', async (req, res) =>
    res.json(await many(db, 'SELECT * FROM services WHERE branch_id=$1 ORDER BY name', [req.branch.id])));
  const service = z.object({ name, category, duration: z.coerce.number().int().min(5).max(480), price: money,
    tax: percent, employeeId: nullable(id) });
  async function serviceArgs(req) {
    const input = service.parse(req.body);
    if (input.employeeId && !await one(db, `SELECT id FROM users WHERE id=$1 AND branch_id=$2 AND role='stylist' AND enabled`,
      [input.employeeId, req.branch.id])) throw new HttpError(422, 'Choose a stylist from this branch.');
    return [req.branch.id, input.name, input.category, input.duration, input.price, input.tax, input.employeeId];
  }
  router.post('/services', allow(...canManage), async (req, res) =>
    send(res, await one(db, `INSERT INTO services (branch_id,name,category,duration,price,tax,employee_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`, await serviceArgs(req))));
  router.put('/services/:id', allow(...canManage), async (req, res) =>
    res.json(found(await one(db, `UPDATE services SET name=$2,category=$3,duration=$4,price=$5,tax=$6,employee_id=$7
      WHERE branch_id=$1 AND id=$8 RETURNING *`, [...await serviceArgs(req), id.parse(req.params.id)]), 'Service')));
  return router;
}

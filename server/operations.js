import { Router } from 'express';
import { z } from 'zod';
import { allow, HttpError, id, name } from './security.js';
import { canManage, count, found, many, money, nullable, one, percent, send, staff, stockRoles, text } from './helpers.js';

export function inventoryRoutes(db) {
  const router = Router();
  router.use(allow(...stockRoles));
  router.get('/', async (req, res) => res.json({
    products: await many(db, 'SELECT *,stock<minimum_stock AS low FROM products WHERE branch_id=$1 ORDER BY name', [req.branch.id]),
    movements: await many(db, `SELECT m.*,p.name FROM stock_movements m JOIN products p ON p.id=m.product_id
      WHERE m.branch_id=$1 ORDER BY m.id DESC LIMIT 50`, [req.branch.id]),
    orders: await many(db, `SELECT o.*,p.name FROM purchase_orders o JOIN products p ON p.id=o.product_id
      WHERE o.branch_id=$1 ORDER BY o.id DESC`, [req.branch.id]),
  }));
  router.post('/products', async (req, res) => {
    const input = z.object({ name, minimum: count }).parse(req.body);
    send(res, await one(db, 'INSERT INTO products (branch_id,name,minimum_stock) VALUES ($1,$2,$3) RETURNING *',
      [req.branch.id, input.name, input.minimum]));
  });
  router.patch('/products/:id', async (req, res) => {
    const { minimum } = z.object({ minimum: count }).parse(req.body);
    res.json(found(await one(db, `UPDATE products SET minimum_stock=$1 WHERE branch_id=$2 AND id=$3 RETURNING *`,
      [minimum, req.branch.id, id.parse(req.params.id)]), 'Product'));
  });
  async function move(tx, branch, product, change, reason) {
    const item = found(await one(tx, 'SELECT stock FROM products WHERE branch_id=$1 AND id=$2 FOR UPDATE', [branch, product]), 'Product');
    if (item.stock + change < 0 || item.stock + change > 1000000) throw new HttpError(422, 'Stock must remain between 0 and 1,000,000.');
    await tx.query('UPDATE products SET stock=stock+$1 WHERE id=$2', [change, product]);
    return one(tx, `INSERT INTO stock_movements (branch_id,product_id,change,reason) VALUES ($1,$2,$3,$4) RETURNING *`,
      [branch, product, change, reason]);
  }
  router.post('/movements', async (req, res) => {
    const input = z.object({ productId: id, direction: z.enum(['in', 'out']), quantity: count.refine((value) => value > 0), reason: name }).parse(req.body);
    send(res, await db.transaction((tx) => move(tx, req.branch.id, input.productId,
      input.direction === 'in' ? input.quantity : -input.quantity, input.reason)));
  });
  router.post('/orders', async (req, res) => {
    const input = z.object({ productId: id, supplier: name, quantity: count.refine((value) => value > 0) }).parse(req.body);
    found(await one(db, 'SELECT id FROM products WHERE branch_id=$1 AND id=$2', [req.branch.id, input.productId]), 'Product');
    send(res, await one(db, 'INSERT INTO purchase_orders (branch_id,product_id,supplier,quantity) VALUES ($1,$2,$3,$4) RETURNING *',
      [req.branch.id, input.productId, input.supplier, input.quantity]));
  });
  router.patch('/orders/:id', async (req, res) => {
    res.json(await db.transaction(async (tx) => {
      const order = found(await one(tx, 'SELECT * FROM purchase_orders WHERE branch_id=$1 AND id=$2 FOR UPDATE',
        [req.branch.id, id.parse(req.params.id)]), 'Purchase order');
      if (order.status === 'received') throw new HttpError(409, 'This order was already received.');
      await move(tx, req.branch.id, order.product_id, order.quantity, `Purchase order #${order.id}`);
      return one(tx, "UPDATE purchase_orders SET status='received' WHERE id=$1 RETURNING *", [order.id]);
    }));
  });
  return router;
}

export function staffRoutes(db) {
  const router = Router();
  router.use(allow(...staff));
  const filter = `u.branch_id=$1 AND u.role IN ('owner','receptionist','stylist','inventory_manager')
    AND ($2 IN ('admin','owner') OR u.id=$3)`;
  router.get('/', async (req, res) => {
    const args = [req.branch.id, req.user.role, req.user.id];
    res.json({
      employees: await many(db, `SELECT u.id,u.name,u.role,p.*,
        COALESCE((SELECT ROUND(sum(i.subtotal::numeric)*p.commission/10000)::float8 FROM invoices i
          JOIN appointments a ON a.id=i.appointment_id WHERE a.employee_id=u.id
          AND i.created_at>=date_trunc('month',CURRENT_DATE::timestamp)),0) AS commissions
        FROM users u LEFT JOIN staff_profiles p ON p.user_id=u.id WHERE ${filter} ORDER BY u.name`, args),
      attendance: await many(db, `SELECT a.*,u.name FROM attendance a JOIN users u ON u.id=a.employee_id
        WHERE ${filter} ORDER BY a.id DESC LIMIT 50`, args),
      leaves: await many(db, `SELECT l.*,u.name FROM leaves l JOIN users u ON u.id=l.employee_id
        WHERE ${filter} ORDER BY l.id DESC`, args),
    });
  });
  const time = nullable(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/));
  router.put('/profiles/:id', allow(...canManage), async (req, res) => {
    const input = z.object({ salary: money, incentive: money, commission: percent, shiftStart: time, shiftEnd: time }).parse(req.body);
    if (Boolean(input.shiftStart) !== Boolean(input.shiftEnd) || (input.shiftStart && input.shiftStart === input.shiftEnd)) {
      throw new HttpError(422, 'Provide two different shift times, or leave both blank.');
    }
    const employee = found(await one(db, `SELECT id FROM users WHERE ${filter.replaceAll('u.', 'users.')} AND id=$4`,
      [req.branch.id, req.user.role, req.user.id, id.parse(req.params.id)]), 'Employee');
    res.json(await one(db, `INSERT INTO staff_profiles (user_id,salary,incentive,commission,shift_start,shift_end)
      VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (user_id) DO UPDATE SET salary=excluded.salary,incentive=excluded.incentive,
      commission=excluded.commission,shift_start=excluded.shift_start,shift_end=excluded.shift_end RETURNING *`,
    [employee.id, input.salary, input.incentive, input.commission, input.shiftStart, input.shiftEnd]));
  });
  router.post('/attendance', allow('owner', 'receptionist', 'stylist', 'inventory_manager'), async (req, res) => {
    const { action } = z.object({ action: z.enum(['start', 'end']) }).parse(req.body);
    if (req.user.branch_id !== req.branch.id) throw new HttpError(403, 'Use your home branch to record attendance.');
    if (action === 'start') {
      send(res, await one(db, 'INSERT INTO attendance (employee_id) VALUES ($1) RETURNING *', [req.user.id]));
      return;
    }
    const entry = await one(db, 'UPDATE attendance SET ended_at=now() WHERE employee_id=$1 AND ended_at IS NULL RETURNING *', [req.user.id]);
    if (!entry) throw new HttpError(409, 'There is no open attendance entry.');
    res.json(entry);
  });
  router.post('/leaves', allow('owner', 'receptionist', 'stylist', 'inventory_manager'), async (req, res) => {
    const input = z.object({ from: z.iso.date(), to: z.iso.date(), reason: text(350).min(2) }).parse(req.body);
    if (input.to < input.from) throw new HttpError(422, 'Leave end cannot be before leave start.');
    if (req.user.branch_id !== req.branch.id) throw new HttpError(403, 'Use your home branch to request leave.');
    send(res, await one(db, `INSERT INTO leaves (employee_id,starts_on,ends_on,reason) VALUES ($1,$2,$3,$4) RETURNING *`,
      [req.user.id, input.from, input.to, input.reason]));
  });
  router.patch('/leaves/:id', allow(...canManage), async (req, res) => {
    const { status } = z.object({ status: z.enum(['approved', 'declined']) }).parse(req.body);
    res.json(found(await one(db, `UPDATE leaves l SET status=$3 FROM users u WHERE l.employee_id=u.id AND u.branch_id=$1
      AND l.id=$2 AND l.status='requested' RETURNING l.*`, [req.branch.id, id.parse(req.params.id), status]), 'Pending leave request'));
  });
  return router;
}

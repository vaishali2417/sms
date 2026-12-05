import { Router } from 'express';
import { z } from 'zod';
import { hashPassword } from './credentials.js';
import { allow, category, email, HttpError, id, name, password } from './security.js';
import { canManage, found, many, one, send, staffRoles } from './helpers.js';

const subscription = z.object({
  plan: z.enum(['Starter', 'Growth', 'Franchise']),
  status: z.enum(['Trial', 'Active', 'Paused']),
});

export function platformRoutes(db) {
  const router = Router();
  router.get('/platform', allow('admin'), async (_req, res) => res.json({
    settings: await one(db, 'SELECT assistant_enabled,campaign_simulation_enabled FROM platform_settings WHERE id=1'),
    revenue: await many(db, `SELECT s.id,s.name,count(DISTINCT b.id)::int AS branches,
      count(i.id)::int AS invoices,COALESCE(sum(i.total),0)::float8 AS revenue
      FROM salons s LEFT JOIN branches b ON b.salon_id=s.id LEFT JOIN invoices i ON i.branch_id=b.id
      GROUP BY s.id ORDER BY s.name`),
  }));
  router.patch('/platform', allow('admin'), async (req, res) => {
    const input = z.object({ assistantEnabled: z.boolean(), campaignSimulationEnabled: z.boolean() }).parse(req.body);
    res.json(await one(db, `UPDATE platform_settings SET assistant_enabled=$1,campaign_simulation_enabled=$2 WHERE id=1
      RETURNING assistant_enabled,campaign_simulation_enabled`, [input.assistantEnabled, input.campaignSimulationEnabled]));
  });
  router.get('/branches', async (req, res) => {
    const { role, salon_id, branch_id } = req.user;
    res.json(await many(db, `SELECT b.*,s.name AS salon,s.category FROM branches b JOIN salons s ON s.id=b.salon_id
      WHERE $1='admin' OR ($1='owner' AND b.salon_id=$2) OR b.id=$3 ORDER BY s.name,b.name`, [role, salon_id, branch_id]));
  });
  router.get('/salons', allow(...canManage), async (req, res) => {
    res.json(await many(db, `SELECT s.*,t.plan,t.status FROM salons s LEFT JOIN subscriptions t ON t.salon_id=s.id
      WHERE $1='admin' OR s.id=$2 ORDER BY s.name`, [req.user.role, req.user.salon_id]));
  });
  router.post('/salons', allow('admin'), async (req, res) => {
    const input = z.object({ name, category, branch: name }).parse(req.body);
    send(res, await db.transaction(async (tx) => {
      const salon = await one(tx, 'INSERT INTO salons (name,category) VALUES ($1,$2) RETURNING *', [input.name, input.category]);
      await tx.query('INSERT INTO branches (salon_id,name) VALUES ($1,$2)', [salon.id, input.branch]);
      await tx.query("INSERT INTO subscriptions (salon_id,plan,status) VALUES ($1,'Starter','Trial')", [salon.id]);
      return salon;
    }));
  });
  router.patch('/salons/:id/subscription', allow('admin'), async (req, res) => {
    const input = subscription.parse(req.body);
    const salon = found(await one(db, 'SELECT id FROM salons WHERE id=$1', [id.parse(req.params.id)]), 'Salon');
    res.json(await one(db, `INSERT INTO subscriptions (salon_id,plan,status) VALUES ($1,$2,$3)
      ON CONFLICT (salon_id) DO UPDATE SET plan=excluded.plan,status=excluded.status RETURNING *`, [salon.id, input.plan, input.status]));
  });
  router.post('/branches', allow(...canManage), async (req, res) => {
    const input = z.object({ salonId: id, name }).parse(req.body);
    const salon = found(await one(db, `SELECT id FROM salons WHERE id=$1 AND ($2='admin' OR id=$3)`,
      [input.salonId, req.user.role, req.user.salon_id]), 'Salon');
    send(res, await one(db, 'INSERT INTO branches (salon_id,name) VALUES ($1,$2) RETURNING *', [salon.id, input.name]));
  });
  return router;
}

export function usersRoutes(db) {
  const router = Router();
  router.use(allow(...canManage));
  router.get('/', async (req, res) =>
    res.json(await many(db, 'SELECT id,name,email,role,enabled FROM users WHERE branch_id=$1 ORDER BY name', [req.branch.id])));
  router.post('/', async (req, res) => {
    const roles = req.user.role === 'admin' ? ['owner', ...staffRoles] : staffRoles;
    const input = z.object({ name, email, password, role: z.enum(roles) }).parse(req.body);
    send(res, await one(db, `INSERT INTO users (name,email,password,role,branch_id)
      VALUES ($1,$2,$3,$4,$5) RETURNING id,name,email,role`, [input.name, input.email, await hashPassword(input.password), input.role, req.branch.id]));
  });
  router.patch('/:id', async (req, res) => {
    const { enabled } = z.object({ enabled: z.boolean() }).parse(req.body);
    const userId = id.parse(req.params.id);
    if (req.user.id === userId) throw new HttpError(403, 'You cannot suspend your own account.');
    const account = await one(db, `UPDATE users SET enabled=$1,token_version=token_version+1
      WHERE branch_id=$2 AND id=$3 AND ($4='admin' OR role IN ('receptionist','stylist','inventory_manager'))
      RETURNING id,name,email,role,enabled`, [enabled, req.branch.id, userId, req.user.role]);
    res.json(found(account, 'Manageable account'));
  });
  return router;
}

import { Router } from 'express';
import { z } from 'zod';
import { allow, HttpError, id, name } from './security.js';
import { canManage, found, many, one, requireFeature, send, text } from './helpers.js';

export function engagementRoutes(db) {
  const router = Router();
  const manage = allow(...canManage);
  router.get('/campaigns', manage, async (req, res) => res.json({
    campaigns: await many(db, `SELECT c.*,count(o.id)::int AS recipients,count(o.simulated_at)::int AS simulated
      FROM campaigns c LEFT JOIN outbox o ON o.campaign_id=c.id WHERE c.branch_id=$1 GROUP BY c.id ORDER BY c.id DESC`, [req.branch.id]),
    outbox: await many(db, `SELECT o.*,c.name AS campaign FROM outbox o JOIN campaigns c ON c.id=o.campaign_id
      WHERE o.branch_id=$1 ORDER BY o.id DESC LIMIT 100`, [req.branch.id]),
  }));
  router.post('/campaigns', manage, async (req, res) => {
    const input = z.object({ name, channel: z.enum(['sms', 'whatsapp', 'email']),
      audience: z.enum(['birthday', 'anniversary', 'renewal', 'festival']), message: text(1000).min(2) }).parse(req.body);
    const campaign = await db.transaction(async (tx) => {
      const campaign = await one(tx, `INSERT INTO campaigns (branch_id,name,channel,audience,message)
        VALUES ($1,$2,$3,$4,$5) RETURNING *`, [req.branch.id, input.name, input.channel, input.audience, input.message]);
      const { affectedRows } = await tx.query(`INSERT INTO outbox (branch_id,campaign_id,customer_id,destination)
        SELECT c.branch_id,$2,c.id,CASE WHEN $3='email' THEN c.email ELSE c.mobile END FROM customers c
        WHERE c.branch_id=$1 AND c.marketing_opt_in AND (CASE WHEN $3='email' THEN c.email ELSE c.mobile END) IS NOT NULL
        AND ($4='festival' OR ($4='birthday' AND to_char(c.birthday,'MM-DD')=to_char(CURRENT_DATE,'MM-DD'))
        OR ($4='anniversary' AND to_char(c.anniversary,'MM-DD')=to_char(CURRENT_DATE,'MM-DD'))
        OR ($4='renewal' AND EXISTS (SELECT 1 FROM memberships m WHERE m.customer_id=c.id
          AND m.ends_on BETWEEN CURRENT_DATE AND CURRENT_DATE+30)))`,
      [req.branch.id, campaign.id, input.channel, input.audience]);
      return { ...campaign, recipients: affectedRows };
    });
    send(res, campaign);
  });
  router.post('/campaigns/:id/simulate', manage, async (req, res) => {
    await requireFeature(db, 'campaign_simulation_enabled');
    const campaign = found(await one(db, 'SELECT * FROM campaigns WHERE branch_id=$1 AND id=$2',
      [req.branch.id, id.parse(req.params.id)]), 'Campaign');
    const { affectedRows } = await db.query(`UPDATE outbox o SET simulated_at=now() FROM customers c
      WHERE o.customer_id=c.id AND c.marketing_opt_in AND o.campaign_id=$1 AND o.simulated_at IS NULL
      AND o.destination=(CASE WHEN $2='email' THEN c.email ELSE c.mobile END)`, [campaign.id, campaign.channel]);
    res.json({ simulated: affectedRows });
  });
  router.get('/reviews', manage, async (req, res) =>
    res.json(await many(db, `SELECT r.*,a.service_name,c.name AS customer FROM reviews r
      JOIN appointments a ON a.id=r.appointment_id JOIN customers c ON c.id=a.customer_id
      WHERE r.branch_id=$1 ORDER BY r.created_at DESC`, [req.branch.id])));
  router.post('/reviews', allow('customer'), async (req, res) => {
    const stars = z.coerce.number().int().min(1).max(5);
    const input = z.object({ appointmentId: id, cleanliness: stars, service: stars, staff: stars, wait: stars,
      comment: text(1000).default('') }).parse(req.body);
    const a = found(await one(db, `SELECT a.id,a.status FROM appointments a JOIN customers c ON c.id=a.customer_id
      WHERE a.id=$1 AND a.branch_id=$2 AND c.user_id=$3`, [input.appointmentId, req.branch.id, req.user.id]), 'Appointment');
    if (a.status !== 'completed') throw new HttpError(409, 'Only completed appointments can be reviewed.');
    send(res, await one(db, `INSERT INTO reviews (appointment_id,branch_id,cleanliness,service,staff,wait,comment)
      VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`, [a.id, req.branch.id, input.cleanliness, input.service, input.staff, input.wait, input.comment]));
  });
  return router;
}

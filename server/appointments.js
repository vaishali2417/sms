import { Router } from 'express';
import { z } from 'zod';
import { allow, HttpError, id } from './security.js';
import { desk, found, many, one, send, text } from './helpers.js';

const transitions = {
  pending: ['confirmed', 'cancelled', 'no_show'],
  confirmed: ['checked_in', 'cancelled', 'no_show'],
  checked_in: ['in_progress', 'cancelled'],
  in_progress: ['completed'],
  completed: [],
  cancelled: [],
  no_show: [],
};
const sources = ['walk_in', 'website', 'mobile', 'phone'];
const booking = z.object({
  customerId: id.optional(),
  serviceId: id,
  employeeId: id,
  startAt: z.iso.datetime({ offset: true }),
  source: z.enum(sources).default('website'),
});

const overlaps = `employee_id=$1 AND status NOT IN ('cancelled','no_show')
  AND start_at < $3::timestamptz AND end_at > $2::timestamptz`;

export async function slotIssue(db, employee, start, end, excluding = null) {
  const dates = [employee, start.toISOString(), end.toISOString()];
  const off = await one(db, `SELECT EXISTS (SELECT 1 FROM leaves WHERE employee_id=$1 AND status='approved'
    AND starts_on<=($3::timestamptz AT TIME ZONE 'Asia/Kolkata')::date
    AND ends_on>=($2::timestamptz AT TIME ZONE 'Asia/Kolkata')::date) AS on_leave,
    ($2::timestamptz AT TIME ZONE 'Asia/Kolkata')::time AS local_start,
    ($3::timestamptz AT TIME ZONE 'Asia/Kolkata')::time AS local_end,
    ($3::timestamptz AT TIME ZONE 'Asia/Kolkata')::date-($2::timestamptz AT TIME ZONE 'Asia/Kolkata')::date AS days,
    (SELECT shift_start FROM staff_profiles WHERE user_id=$1),
    (SELECT shift_end FROM staff_profiles WHERE user_id=$1)`, dates);
  if (off.on_leave) return 'That stylist is on approved leave.';
  if (off.shift_start) {
    const { local_start: from, local_end: to, shift_start: shiftStart, shift_end: shiftEnd, days } = off;
    const within = shiftStart < shiftEnd
      ? days === 0 && from >= shiftStart && to <= shiftEnd
      : (days === 0 && ((from >= shiftStart && to >= from) || (from <= shiftEnd && to <= shiftEnd))) ||
        (days === 1 && from >= shiftStart && to <= shiftEnd);
    if (!within) return 'That time is outside the stylist’s shift (IST).';
  }
  if (await one(db, `SELECT id FROM appointments WHERE ${overlaps}
    AND ($4::integer IS NULL OR id<>$4) LIMIT 1`, [...dates, excluding])) {
    return 'That stylist already has an appointment during this time.';
  }
  return null;
}

export async function book(db, branchId, user, input, existingId = null) {
  return db.transaction(async (tx) => {
    const service = found(await one(tx, 'SELECT * FROM services WHERE branch_id=$1 AND id=$2',
      [branchId, input.serviceId]), 'Service');
    found(await one(tx, `SELECT id FROM users WHERE branch_id=$1 AND id=$2 AND role='stylist' AND enabled`,
      [branchId, input.employeeId]), 'Stylist');
    if (service.employee_id && service.employee_id !== input.employeeId) {
      throw new HttpError(422, 'This service must be booked with its assigned stylist.');
    }
    const client = found(user.role === 'customer'
      ? await one(tx, 'SELECT id FROM customers WHERE branch_id=$1 AND user_id=$2', [branchId, user.id])
      : await one(tx, 'SELECT id FROM customers WHERE branch_id=$1 AND id=$2', [branchId, input.customerId ?? null]), 'Customer');
    const start = new Date(input.startAt);
    if (user.role === 'customer' && start <= new Date()) throw new HttpError(422, 'Choose a future appointment time.');
    const end = new Date(start.getTime() + service.duration * 60000);
    const issue = await slotIssue(tx, input.employeeId, start, end, existingId);
    if (issue) throw new HttpError(409, issue);
    const source = user.role === 'customer' && input.source !== 'mobile' ? 'website' : input.source;
    const params = [branchId, client.id, service.id, input.employeeId, start.toISOString(), end.toISOString(),
      source, service.name, service.price, service.tax];
    if (existingId) {
      const updated = await one(tx, `UPDATE appointments SET customer_id=$2,service_id=$3,employee_id=$4,
        start_at=$5,end_at=$6,source=$7,service_name=$8,price=$9,tax=$10
        WHERE branch_id=$1 AND id=$11 AND status IN ('pending','confirmed') RETURNING *`, [...params, existingId]);
      if (!updated) throw new HttpError(409, 'Only pending or confirmed appointments can be rescheduled.');
      return updated;
    }
    return one(tx, `INSERT INTO appointments
      (branch_id,customer_id,service_id,employee_id,start_at,end_at,source,service_name,price,tax,status)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'pending') RETURNING *`, params);
  });
}

export function appointmentsRoutes(db) {
  const router = Router();
  const view = allow(...desk, 'customer', 'stylist');
  router.get('/', view, async (req, res) => {
    const { role, id: userId } = req.user;
    const rows = await many(db, `SELECT a.*,c.name AS customer,u.name AS employee,
      (r.appointment_id IS NOT NULL) AS reviewed
      FROM appointments a JOIN customers c ON c.id=a.customer_id JOIN users u ON u.id=a.employee_id
      LEFT JOIN reviews r ON r.appointment_id=a.id
      WHERE a.branch_id=$1 AND ($2<>'customer' OR c.user_id=$3) AND ($2<>'stylist' OR a.employee_id=$3)
      ORDER BY a.start_at DESC`, [req.branch.id, role, userId]);
    if (role === 'customer') for (const row of rows) delete row.notes;
    res.json(rows);
  });
  router.post('/', allow(...desk, 'customer'), async (req, res) =>
    send(res, await book(db, req.branch.id, req.user, booking.parse(req.body))));
  router.put('/:id', allow(...desk), async (req, res) =>
    res.json(await book(db, req.branch.id, req.user, booking.parse(req.body), id.parse(req.params.id))));
  router.patch('/:id', view, async (req, res) => {
    const input = z.object({ status: z.enum(Object.keys(transitions)).optional(), notes: text(2000).optional() }).parse(req.body);
    if (input.status === undefined && input.notes === undefined) throw new HttpError(422, 'Provide a status or notes.');
    const appointment = await db.transaction(async (tx) => {
      const { role, id: userId } = req.user;
      const a = found(await one(tx, `SELECT a.* FROM appointments a JOIN customers c ON a.customer_id=c.id
        WHERE a.branch_id=$1 AND a.id=$2 AND ($3<>'customer' OR c.user_id=$4) AND ($3<>'stylist' OR a.employee_id=$4) FOR UPDATE OF a`,
      [req.branch.id, id.parse(req.params.id), role, userId]), 'Appointment');
      if (role === 'customer' && (input.notes !== undefined || input.status !== 'cancelled' ||
        !['pending', 'confirmed'].includes(a.status) || new Date(a.start_at) <= new Date())) {
        throw new HttpError(403, 'Customers can only cancel their own future pending or confirmed appointments.');
      }
      if (role === 'stylist' && input.status && !['in_progress', 'completed'].includes(input.status)) {
        throw new HttpError(403, 'Stylists can only start or complete assigned services.');
      }
      if (input.status && !transitions[a.status].includes(input.status)) {
        throw new HttpError(409, 'That status change is not available.');
      }
      return one(tx, `UPDATE appointments SET status=COALESCE($1,status),notes=COALESCE($2,notes)
        WHERE id=$3 RETURNING *`, [input.status ?? null, input.notes ?? null, a.id]);
    });
    if (req.user.role === 'customer') delete appointment.notes;
    res.json(appointment);
  });
  return router;
}

import { Router } from 'express';
import { z } from 'zod';
import { allow } from './security.js';
import { canManage, many, one, requireFeature, text } from './helpers.js';
import { slotIssue } from './appointments.js';

const zone = 'Asia/Kolkata';
const inr = (paise) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(paise / 100);
const todayInSalon = () => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date());

export function insightsRoutes(db) {
  const router = Router();
  router.get('/reports', allow(...canManage), async (req, res) => {
    const args = [req.branch.id];
    const revenue = await one(db, `SELECT
      COALESCE(sum(total) FILTER (WHERE created_at>=date_trunc('day',now(),$2)),0)::float8 AS today,
      COALESCE(sum(total) FILTER (WHERE created_at>=date_trunc('week',now(),$2)),0)::float8 AS week,
      COALESCE(sum(total) FILTER (WHERE created_at>=date_trunc('month',now(),$2)),0)::float8 AS month
      FROM invoices WHERE branch_id=$1`, [...args, zone]);
    const customers = await one(db, `WITH visits AS (
      SELECT c.id,count(a.id) AS visits FROM customers c LEFT JOIN appointments a ON a.customer_id=c.id
      AND a.status='completed' WHERE c.branch_id=$1 GROUP BY c.id
    ) SELECT count(*)::int AS total,count(*) FILTER (WHERE visits=1)::int AS new,
      count(*) FILTER (WHERE visits>1)::int AS repeat,count(*) FILTER (WHERE visits>0)::int AS visited FROM visits`, args);
    const services = await many(db, `SELECT service_name AS name,count(*)::int AS visits FROM appointments
      WHERE branch_id=$1 AND status='completed' GROUP BY service_name ORDER BY visits DESC,name LIMIT 8`, args);
    const staff = await many(db, `SELECT u.id,u.name,count(*)::int AS visits,COALESCE(sum(i.total),0)::float8 AS revenue
      FROM appointments a JOIN users u ON u.id=a.employee_id LEFT JOIN invoices i ON i.appointment_id=a.id
      WHERE a.branch_id=$1 AND a.status='completed' GROUP BY u.id ORDER BY visits DESC,u.name LIMIT 8`, args);
    const hours = await many(db, `SELECT extract(hour FROM start_at AT TIME ZONE $2)::int AS hour,count(*)::int AS visits
      FROM appointments WHERE branch_id=$1 AND status='completed' AND start_at>=now()-interval '28 days'
      GROUP BY 1 ORDER BY visits DESC,hour LIMIT 5`, [...args, zone]);
    const products = await many(db, `SELECT p.id,p.name,p.stock,ceil(COALESCE(sum(-m.change),0)/4.0)::int AS next_week_units
      FROM products p LEFT JOIN stock_movements m ON m.product_id=p.id AND m.change<0
      AND m.created_at>=now()-interval '28 days' WHERE p.branch_id=$1 GROUP BY p.id ORDER BY next_week_units DESC,p.name LIMIT 10`, args);
    res.json({ revenue, customers, services, staff, hours: hours.map((entry) => ({
      ...entry, suggestedStylists: Math.ceil(entry.visits / 28),
    })), products });
  });

  router.get('/recommendations', allow('customer'), async (req, res) => {
    const args = [req.branch.id, req.user.id];
    res.json(await many(db, `WITH history AS (
      SELECT s.category,count(*)::int AS visits FROM appointments a JOIN services s ON s.id=a.service_id
      JOIN customers c ON c.id=a.customer_id WHERE a.branch_id=$1 AND c.user_id=$2 AND a.status='completed'
      GROUP BY s.category
    ), recent AS (
      SELECT a.service_id FROM appointments a JOIN customers c ON c.id=a.customer_id
      WHERE c.user_id=$2 AND a.status='completed' ORDER BY a.start_at DESC LIMIT 1
    ) SELECT s.id,s.name,s.price,s.category,CASE WHEN h.visits>0 THEN 'Matches your visit history' ELSE 'Explore the branch menu' END AS reason
      FROM services s LEFT JOIN history h ON h.category=s.category WHERE s.branch_id=$1
      AND NOT EXISTS (SELECT 1 FROM recent r WHERE r.service_id=s.id)
      ORDER BY COALESCE(h.visits,0) DESC,s.name LIMIT 3`, args));
  });
  router.post('/assistant', allow('customer'), async (req, res) => {
    await requireFeature(db, 'assistant_enabled');
    const { message } = z.object({ message: text(240).min(2) }).parse(req.body);
    const prompt = message.toLowerCase();
    const args = [req.branch.id];
    const services = await many(db, 'SELECT * FROM services WHERE branch_id=$1 ORDER BY length(name) DESC,name', args);
    const service = services.find((item) => prompt.includes(item.name.toLowerCase())) ??
      services.find((item) => item.name.toLowerCase().split(/\s+/).some((word) => word.length >= 4 && prompt.includes(word)));
    if (/\b(book|appointment|schedule)\b/.test(prompt)) {
      const day = prompt.match(/\b(today|tomorrow)\b/)?.[1];
      if (!service || !day) return res.json({ answer: 'Include a service and either today or tomorrow, for example “Book haircut tomorrow evening”.' });
      const date = new Date(`${todayInSalon()}T00:00:00Z`);
      if (day === 'tomorrow') date.setUTCDate(date.getUTCDate() + 1);
      const dateLabel = date.toISOString().slice(0, 10);
      const employees = await many(db, `SELECT id,name FROM users WHERE branch_id=$1 AND role='stylist' AND enabled
        AND ($2::int IS NULL OR id=$2) ORDER BY name`, [...args, service.employee_id]);
      const [first, last] = prompt.includes('evening') ? [16, 18] : prompt.includes('morning') ? [10, 12] :
        prompt.includes('afternoon') ? [12, 16] : [10, 18];
      for (let minutes = first * 60; minutes + service.duration <= last * 60; minutes += 30) {
        const hour = String(Math.floor(minutes / 60)).padStart(2, '0');
        const minute = String(minutes % 60).padStart(2, '0');
        const start = new Date(`${dateLabel}T${hour}:${minute}:00+05:30`);
        if (start <= new Date()) continue;
        const end = new Date(start.getTime() + service.duration * 60000);
        for (const employee of employees) {
          if (await slotIssue(db, employee.id, start, end)) continue;
          return res.json({ answer: `${service.name} with ${employee.name} at ${hour}:${minute} IST on ${dateLabel}. Confirm to book.`,
            booking: { serviceId: service.id, employeeId: employee.id, startAt: start.toISOString() } });
        }
      }
      return res.json({ answer: 'No available slot in that window. Try another time, day, or service.' });
    }
    if (/\b(member|memberships?|silver|gold|platinum)\b/.test(prompt)) {
      return res.json({ answer: 'Annual plans: Silver ₹999 (5%), Gold ₹2,999 (15%), Platinum ₹4,999 (20%). Ask reception to activate a plan.' });
    }
    if (/\b(hours|timings?|open|close)\b/.test(prompt)) return res.json({ answer: 'Demo assistant booking hours are 10:00–18:00 IST.' });
    if (service) return res.json({ answer: `${service.name} costs ${inr(service.price)} before ${service.tax / 100}% GST and takes ${service.duration} minutes.` });
    if (/\b(price|prices|menu|services)\b/.test(prompt)) return res.json({
      answer: services.length ? services.map((item) => `${item.name}: ${inr(item.price)}`).join(' · ') : 'This branch has not published a service menu yet.',
    });
    res.json({ answer: 'I can look up prices, hours, membership plans, and suggest a slot for today or tomorrow. I’m a local rules-based demo.' });
  });
  return router;
}

import { Router } from 'express';
import { z } from 'zod';
import { allow, HttpError, id } from './security.js';
import { count, desk, found, many, one, percent, plans, send, text } from './helpers.js';

const modes = ['cash', 'upi', 'card', 'razorpay', 'paytm'];
const coupons = new Map([['BLOOM10', 1000], ['WELCOME5', 500]]);
const applicable = `SELECT discount FROM memberships WHERE customer_id=$1
  AND CURRENT_DATE>=starts_on AND CURRENT_DATE<ends_on ORDER BY id DESC LIMIT 1`;
const balance = `SELECT COALESCE(sum(points),0)::int AS points FROM loyalty_credits
  WHERE customer_id=$1 AND expires_at>CURRENT_DATE`;
const invoiceView = `SELECT i.*,a.customer_id,a.service_name,c.name AS customer,u.name AS employee,
  b.name AS branch,s.name AS salon FROM invoices i JOIN appointments a ON a.id=i.appointment_id
  JOIN customers c ON c.id=a.customer_id JOIN users u ON u.id=a.employee_id
  JOIN branches b ON b.id=i.branch_id JOIN salons s ON s.id=b.salon_id`;

export function billingRoutes(db) {
  const router = Router();
  const view = allow(...desk, 'customer');
  router.get('/invoices', view, async (req, res) => {
    res.json(await many(db, `${invoiceView} WHERE i.branch_id=$1 AND ($2<>'customer' OR c.user_id=$3) ORDER BY i.id DESC`,
      [req.branch.id, req.user.role, req.user.id]));
  });
  router.post('/invoices', allow(...desk), async (req, res) => {
    const input = z.object({ appointmentId: id, paymentMode: z.enum(modes), discount: percent.default(0),
      coupon: text(30).default(''), points: count.default(0) }).parse(req.body);
    const coupon = input.coupon.toUpperCase();
    if (coupon && !coupons.has(coupon)) throw new HttpError(422, 'That demo coupon is not valid.');
    const invoice = await db.transaction(async (tx) => {
      const a = found(await one(tx, 'SELECT * FROM appointments WHERE branch_id=$1 AND id=$2 FOR UPDATE',
        [req.branch.id, input.appointmentId]), 'Appointment');
      if (a.status !== 'completed') throw new HttpError(409, 'Only completed appointments can be billed.');
      if (await one(tx, 'SELECT id FROM invoices WHERE appointment_id=$1', [a.id])) {
        throw new HttpError(409, 'This appointment has already been billed.');
      }
      const membership = await one(tx, applicable, [a.customer_id]);
      const discount = Math.max(input.discount, coupons.get(coupon) ?? 0, membership?.discount ?? 0);
      const discounted = a.price - Math.round(a.price * discount / 10000);
      const redemption = input.points * 50;
      if (redemption > discounted) throw new HttpError(422, 'Points exceed the discounted service amount.');
      if (input.points) {
        const credits = await many(tx, `SELECT id,points FROM loyalty_credits WHERE customer_id=$1 AND points>0
          AND expires_at>CURRENT_DATE ORDER BY expires_at,id FOR UPDATE`, [a.customer_id]);
        if (credits.reduce((sum, credit) => sum + credit.points, 0) < input.points) {
          throw new HttpError(422, 'Not enough unexpired points.');
        }
        let remaining = input.points;
        for (const credit of credits) {
          if (!remaining) break;
          const redeemed = Math.min(credit.points, remaining);
          await tx.query('UPDATE loyalty_credits SET points=points-$1 WHERE id=$2', [redeemed, credit.id]);
          remaining -= redeemed;
        }
      }
      const subtotal = discounted - redemption;
      const tax = Math.round(subtotal * a.tax / 10000);
      const total = subtotal + tax;
      const earned = Math.floor(total / 10000) * 5;
      if (earned) await tx.query('INSERT INTO loyalty_credits (branch_id,customer_id,points) VALUES ($1,$2,$3)',
        [a.branch_id, a.customer_id, earned]);
      return one(tx, `INSERT INTO invoices
        (branch_id,appointment_id,payment_mode,discount,coupon,points_redeemed,points_earned,redemption,subtotal,tax_amount,total)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [a.branch_id, a.id, input.paymentMode, discount, coupon || null, input.points, earned, redemption, subtotal, tax, total]);
    });
    send(res, invoice);
  });
  router.get('/invoices/:id/pdf', view, async (req, res) => {
    const invoice = found(await one(db, `${invoiceView} WHERE i.branch_id=$1 AND i.id=$2
      AND ($3<>'customer' OR c.user_id=$4)`, [req.branch.id, id.parse(req.params.id), req.user.role, req.user.id]), 'Invoice');
    const number = `BLM-${String(invoice.id).padStart(6, '0')}`;
    const amount = (value) => `INR ${(value / 100).toFixed(2)}`;
    const { default: PDFDocument } = await import('pdfkit');
    const pdf = new PDFDocument({ size: 'A4', margin: 56 });
    const output = new Promise((resolve, reject) => {
      const chunks = [];
      let length = 0;
      pdf.on('data', (chunk) => { chunks.push(chunk); length += chunk.length; });
      pdf.on('error', reject);
      pdf.on('end', () => {
        const bytes = new Uint8Array(length);
        let offset = 0;
        for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
        resolve(bytes);
      });
    });
    pdf.fillColor('#684034').fontSize(28).text(invoice.salon);
    pdf.fillColor('#202020').fontSize(13).text(invoice.branch).moveDown();
    pdf.fontSize(20).text(`Demo GST Invoice ${number}`).moveDown();
    pdf.fontSize(12).text(`Customer: ${invoice.customer}`).text(`Date: ${new Date(invoice.created_at).toISOString().slice(0, 10)}`)
      .text(`Service: ${invoice.service_name}`).text(`Payment: ${invoice.payment_mode} (simulated)`).moveDown();
    pdf.text(`Discount: ${invoice.discount / 100}%`).text(`Loyalty redemption: ${amount(invoice.redemption)}`)
      .text(`Taxable amount: ${amount(invoice.subtotal)}`).text(`GST: ${amount(invoice.tax_amount)}`).moveDown();
    pdf.fontSize(17).text(`Total: ${amount(invoice.total)}`).moveDown();
    pdf.fontSize(10).text('Demonstration only. This document is not a statutory tax invoice. No payment was collected.');
    pdf.end();
    res.type('pdf').attachment(`${number}.pdf`).end(await output);
  });
  router.get('/wallet', view, async (req, res) => {
    const customer = found(await one(db, `SELECT * FROM customers WHERE branch_id=$1
      AND (($2='customer' AND user_id=$3) OR ($2<>'customer' AND id=$4))`,
    [req.branch.id, req.user.role, req.user.id, req.user.role === 'customer' ? null : id.parse(req.query.customerId)]), 'Customer');
    const membership = await one(db, `SELECT *,CURRENT_DATE>=starts_on AND CURRENT_DATE<ends_on AS active
      FROM memberships WHERE customer_id=$1 ORDER BY id DESC LIMIT 1`, [customer.id]);
    res.json({ customer, membership: membership ?? null, ...await one(db, balance, [customer.id]), plans });
  });
  router.post('/memberships', allow(...desk), async (req, res) => {
    const input = z.object({ customerId: id, plan: z.enum(Object.keys(plans)) }).parse(req.body);
    const membership = await db.transaction(async (tx) => {
      found(await one(tx, 'SELECT id FROM customers WHERE id=$1 AND branch_id=$2 FOR UPDATE', [input.customerId, req.branch.id]), 'Customer');
      if (await one(tx, applicable, [input.customerId])) throw new HttpError(409, 'This customer already has an active membership.');
      const plan = plans[input.plan];
      return one(tx, `INSERT INTO memberships (branch_id,customer_id,plan,price,discount)
        VALUES ($1,$2,$3,$4,$5) RETURNING *`, [req.branch.id, input.customerId, input.plan, plan.price, plan.discount]);
    });
    send(res, membership);
  });
  return router;
}

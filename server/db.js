import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import { hashPassword } from './security.js';

export const demoPassword = 'BloomDemo!2026';

export async function openDatabase(location = 'memory://') {
  const db = new PGlite(location);
  await db.exec(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
  await db.exec("SET TIME ZONE 'Asia/Kolkata'");
  return db;
}

export async function seedDemo(db) {
  const password = await hashPassword(demoPassword);
  await db.transaction(async (tx) => {
    const { rows } = await tx.query('SELECT id FROM salons LIMIT 1');
    if (rows.length) return;
    const ids = async (sql, values = []) => (await tx.query(`${sql} RETURNING id`, values)).rows.map((row) => row.id);
    const [bloom, barber] = await ids(`INSERT INTO salons (name, category)
      VALUES ('Bloom Salon Studio', 'Unisex'), ('The Barber Room', 'Men')`);
    const [east, west, central] = await ids(`INSERT INTO branches (salon_id, name)
      VALUES ($1, 'Indiranagar'), ($1, 'Whitefield'), ($2, 'Central')`, [bloom, barber]);
    await tx.query("INSERT INTO subscriptions VALUES ($1, 'Growth', 'Active'), ($2, 'Starter', 'Trial')", [bloom, barber]);
    const [haircut, beard, facial, spa] = await ids(`INSERT INTO services (branch_id, name, category, duration, price, tax) VALUES
      ($1, 'Signature Haircut', 'Unisex', 45, 50000, 1800), ($1, 'Beard Trim', 'Men', 25, 30000, 1800),
      ($1, 'Botanical Facial', 'Women', 60, 120000, 1800), ($1, 'Hair Spa', 'Unisex', 60, 150000, 1800),
      ($2, 'Signature Haircut', 'Unisex', 45, 55000, 1800), ($3, 'Classic Haircut', 'Men', 30, 45000, 1800)`,
    [east, west, central]);
    const accounts = {};
    for (const [name, email, role, branch] of [
      ['Platform Admin', 'admin', 'admin', null],
      ['Maya Rao', 'owner', 'owner', east],
      ['Anika Shah', 'reception', 'receptionist', east],
      ['Ishaan Mehta', 'stylist', 'stylist', east],
      ['Dev Patel', 'inventory', 'inventory_manager', east],
      ['Riya Sen', 'customer', 'customer', east],
      ['Neha Kumar', 'stylist.west', 'stylist', west],
      ['Arjun Das', 'stylist.barber', 'stylist', central],
    ]) {
      [accounts[email]] = await ids('INSERT INTO users (name, email, password, role, branch_id) VALUES ($1,$2,$3,$4,$5)',
        [name, `${email}@bloom.demo`, password, role, branch]);
    }
    const [riya, aarav, naina] = await ids(`INSERT INTO customers (branch_id,user_id,name,email,mobile,marketing_opt_in,birthday) VALUES
      ($1,$3,'Riya Sen','customer@bloom.demo','9876501234',true,CURRENT_DATE - interval '25 years'),
      ($1,NULL,'Aarav Kapoor','aarav@example.test','9876501235',false,NULL),
      ($1,NULL,'Naina Thomas','naina@example.test','9876501236',false,NULL),
      ($2,NULL,'Kabir Verma','kabir@example.test','9876501237',false,NULL)`, [east, central, accounts.customer]);
    await tx.query("INSERT INTO memberships (branch_id,customer_id,plan,price,discount) VALUES ($1,$2,'Silver',99900,500)", [east, riya]);
    await tx.query('INSERT INTO loyalty_credits (branch_id,customer_id,points) VALUES ($1,$2,150)', [east, riya]);
    await tx.query(`INSERT INTO staff_profiles (user_id,salary,commission,incentive,shift_start,shift_end)
      VALUES ($1,2500000,1000,100000,'10:00','18:00')`, [accounts.stylist]);
    const [shampoo, wax] = await ids(`INSERT INTO products (branch_id,name,stock,minimum_stock)
      VALUES ($1,'Shampoo',42,15),($1,'Wax',15,20),($1,'Hair Color',25,10),($1,'Facial Cream',12,8)`, [east]);
    await tx.query(`INSERT INTO stock_movements (branch_id,product_id,change,reason) VALUES
      ($1,$2,-20,'Styling usage'),($1,$3,-32,'Waxing usage')`, [east, shampoo, wax]);
    await tx.query("INSERT INTO purchase_orders (branch_id,product_id,quantity,supplier) VALUES ($1,$2,30,'Bloom Supply Demo')", [east, wax]);
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    const slot = (days, hour) => {
      const date = new Date(`${today}T00:00:00Z`);
      date.setUTCDate(date.getUTCDate() + days);
      return `${date.toISOString().slice(0, 10)}T${String(hour).padStart(2, '0')}:00:00+05:30`;
    };
    let seedInvoiceAppointment;
    for (const [customer, service, days, hour, status] of [
      [riya, haircut, 1, 11, 'confirmed'], [aarav, beard, 1, 13, 'pending'], [naina, facial, -1, 14, 'completed'],
      [riya, spa, -2, 14, 'completed'], [riya, haircut, -4, 14, 'completed'],
    ]) {
      [seedInvoiceAppointment] = await ids(`INSERT INTO appointments
        (branch_id, customer_id, service_id, employee_id, start_at, end_at, source, status, service_name, price, tax)
        SELECT $1,$2,id,$3,$5::timestamptz,$5::timestamptz + duration * interval '1 minute',
          'phone',$6,name,price,tax FROM services WHERE id=$4`, [east, customer, accounts.stylist, service, slot(days, hour), status]);
    }
    await tx.query(`INSERT INTO invoices (branch_id,appointment_id,payment_mode,discount,subtotal,tax_amount,total)
      VALUES ($1,$2,'upi',0,50000,9000,59000)`, [east, seedInvoiceAppointment]);
  });
}

import { useState } from 'react';
import { Alert, Button, Stack } from '@mui/material';
import { api, branchPath, useResource } from '../api.js';
import { Action, atDesk, Card, choices, dateOnly, dateTime, field, Form, GridTable, managing, money,
  numberField, options, Page, Resource, Status, title } from '../ui.jsx';

const customerFields = [
  field('name', 'Full name'), field('email', 'Contact email', { type: 'email', required: false }),
  field('mobile', 'Mobile', { type: 'tel', required: false }),
  field('gender', 'Gender', { options: choices(['Woman', 'Man', 'Nonbinary', 'Other', 'Prefer not to say']), required: false }),
  field('birthday', 'Birthday', { type: 'date', required: false }), field('anniversary', 'Anniversary', { type: 'date', required: false }),
  field('address', 'Address', { required: false }), field('marketingOptIn', 'Allow demo marketing messages', { type: 'checkbox' }),
];
export function CustomerProfile({ client, path, onSaved, onCancel }) {
  return <Form key={client?.id ?? 'new'} fields={customerFields} initial={client ? {
    ...client, birthday: client.birthday ? dateOnly(client.birthday) : '', anniversary: client.anniversary ? dateOnly(client.anniversary) : '',
    marketingOptIn: client.marketing_opt_in,
  } : {}} onCancel={onCancel} label={client?.id ? 'Save profile' : 'Add customer'}
  onSubmit={async (body) => {
    await api(client?.id ? `${path}/${client.id}` : path, { method: client?.id ? 'PUT' : 'POST', body });
    onSaved();
  }} />;
}

export function Customers({ branch }) {
  const path = branchPath(branch, '/customers');
  const customers = useResource(path);
  const [editing, setEditing] = useState(null);
  const [view, setView] = useState(null);
  const history = useResource(view ? `${path}/${view.id}/history` : null);
  const wallet = useResource(view ? branchPath(branch, `/wallet?customerId=${view.id}`) : null);
  return <Page eyebrow="Front desk" heading="Customer directory" description="Keep profiles, visit history, and marketing preferences in one place."
    action={<Button variant="contained" onClick={() => setEditing({})}>New customer</Button>}>
    {editing && <Card heading={editing.id ? 'Edit profile' : 'New customer'}><CustomerProfile client={editing} path={path}
      onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); customers.reload(); if (view) wallet.reload(); }} /></Card>}
    <Card heading="Customers"><Resource resource={customers}>{(rows) => <GridTable rows={rows} columns={[
      ['Name', (row) => row.name], ['Contact', (row) => row.mobile || row.email || '—'], ['Visits', (row) => row.visits],
      ['Spend', (row) => money(row.spend)], ['History', (row) => <Button onClick={() => setView(row)}>View</Button>],
      ['Profile', (row) => <Button onClick={() => setEditing(row)}>Edit</Button>],
    ]} />}</Resource></Card>
    {view && <Card heading={`${view.name} · activity`}>
      <Stack spacing={2}><Resource resource={wallet}>{(data) => <Alert severity="info">{data.points} points · Membership: {data.membership?.plan ?? 'None'}</Alert>}</Resource>
        <Resource resource={history}>{(rows) => <GridTable rows={rows} columns={[
          ['When', (row) => dateTime(row.start_at)], ['Service', (row) => row.service_name],
          ['Status', (row) => <Status value={row.status} />], ['Billed', (row) => row.total == null ? '—' : money(row.total)],
        ]} />}</Resource>
        <Button sx={{ alignSelf: 'flex-start' }} onClick={() => setView(null)}>Close history</Button>
      </Stack>
    </Card>}
  </Page>;
}

export function Services({ branch, user }) {
  const canEdit = managing(user);
  const path = branchPath(branch, '/services');
  const services = useResource(path);
  const stylists = useResource(canEdit ? branchPath(branch, '/stylists') : null);
  const [edit, setEdit] = useState(null);
  return <Page eyebrow="Catalog" heading="Service menu" description="Men’s, women’s, and unisex services with duration and GST."
    action={canEdit && <Button variant="contained" onClick={() => setEdit({})}>New service</Button>}>
    {edit && <Card heading={edit.id ? 'Edit service' : 'New service'}><Resource resource={stylists}>{(rows) =>
      <Form key={edit.id ?? 'new'} initial={edit.id ? {
        ...edit, price: edit.price / 100, tax: edit.tax / 100, employeeId: edit.employee_id ?? '',
      } : { category: 'Unisex', duration: 45, tax: 18, employeeId: '' }}
      fields={[
        field('name', 'Service name'), field('category', 'Category', { options: choices(['Men', 'Women', 'Unisex']) }),
        numberField('duration', 'Duration (minutes)', { min: 5, max: 480 }), numberField('price', 'Price (INR)', { step: '0.01' }),
        numberField('tax', 'GST (%)', { max: 100, step: '0.01' }),
        field('employeeId', 'Assigned stylist', { options: [['', 'Any stylist'], ...options(rows)], required: false }),
      ]} onCancel={() => setEdit(null)} onSubmit={async (body) => {
        await api(edit.id ? `${path}/${edit.id}` : path, { method: edit.id ? 'PUT' : 'POST', body });
        setEdit(null); services.reload();
      }} />
    }</Resource></Card>}
    <Card heading="Available services"><Resource resource={services}>{(rows) => <GridTable rows={rows} columns={[
      ['Service', (row) => row.name], ['Category', (row) => row.category], ['Duration', (row) => `${row.duration} min`],
      ['Price (before GST)', (row) => money(row.price)], ['GST', (row) => `${row.tax / 100}%`],
      ...(canEdit ? [['Manage', (row) => <Button onClick={() => setEdit(row)}>Edit</Button>]] : []),
    ]} />}</Resource></Card>
  </Page>;
}

export function Billing({ user, branch }) {
  const desk = atDesk(user);
  const path = branchPath(branch, '/invoices');
  const invoices = useResource(path);
  const appointments = useResource(desk ? branchPath(branch, '/appointments') : null);
  async function download(row) {
    const blob = await api(`${path}/${row.id}/pdf`, { pdf: true });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = `BLM-${String(row.id).padStart(6, '0')}.pdf`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
  return <Page eyebrow="Front desk" heading={desk ? 'Billing & invoices' : 'My invoices'}
    description="Review demo payments and download GST-style PDF invoices. No money is collected.">
    <Resource resource={invoices}>{(rows) => <>
      {desk && <Card heading="Create an invoice" caption="The highest of the manual, coupon, or membership discount applies. Points reduce the taxable subtotal. Try BLOOM10.">
        <Resource resource={appointments}>{(items) => {
          const eligible = items.filter((item) => item.status === 'completed' && !rows.some((row) => row.appointment_id === item.id));
          if (!eligible.length) return <Alert severity="info">Complete an unbilled appointment to create an invoice.</Alert>;
          return <Form initial={{ paymentMode: 'cash', discount: 0, points: 0 }}
            fields={[field('appointmentId', 'Completed appointment', { options: eligible.map((row) => [row.id, `${row.customer} · ${row.service_name}`]) }),
              field('paymentMode', 'Simulated payment method', { options: choices(['cash', 'upi', 'card', 'razorpay', 'paytm']) }),
              numberField('discount', 'Manual discount (%)', { max: 100, step: '0.01' }),
              field('coupon', 'Coupon', { required: false }), numberField('points', 'Points to redeem')]}
            label="Record demo payment" onSubmit={async (body) => { await api(path, { method: 'POST', body }); invoices.reload(); }} />;
        }}</Resource>
      </Card>}
      <Card heading="Invoices"><GridTable rows={rows} columns={[
        ['Invoice', (row) => `BLM-${String(row.id).padStart(6, '0')}`], ['Service', (row) => row.service_name],
        ['Date', (row) => dateTime(row.created_at)], ['Method', (row) => title(row.payment_mode)],
        ['GST', (row) => money(row.tax_amount)], ['Total', (row) => money(row.total)],
        ['PDF', (row) => <Action run={() => download(row)}>Download</Action>],
      ]} /></Card>
    </>}</Resource>
  </Page>;
}

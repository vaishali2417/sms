import { useState } from 'react';
import { Alert, Button, Stack, Typography } from '@mui/material';
import { api, branchPath, useResource } from '../api.js';
import { Action, Card, choices, dateOnly, dateTime, field, Form, GridTable, managing, money,
  numberField, options, Page, Resource, Status, title } from '../ui.jsx';

const request = (path, method = 'POST') => (body) => api(path, { method, body });

export function Inventory({ branch }) {
  const path = branchPath(branch, '/inventory');
  const inventory = useResource(path);
  const [threshold, setThreshold] = useState(null);
  const save = (child) => async (body) => { await request(`${path}/${child}`)(body); inventory.reload(); };
  return <Page eyebrow="Operations" heading="Inventory" description="Track supplies, replenish stock, and receive purchase orders.">
    <Resource resource={inventory}>{({ products, movements, orders }) => <>
      <Card heading="Product stock"><GridTable rows={products} columns={[
        ['Product', (row) => row.name], ['On hand', (row) => row.stock], ['Minimum', (row) => row.minimum_stock],
        ['Alert', (row) => <Status value={row.low ? 'low stock' : 'stocked'} />],
        ['Manage', (row) => <Button onClick={() => setThreshold(row)}>Edit minimum</Button>],
      ]} /></Card>
      {threshold && <Card heading={`Low-stock alert · ${threshold.name}`}>
        <Form key={threshold.id} initial={{ minimum: threshold.minimum_stock }} fields={[numberField('minimum', 'Minimum stock')]}
          onCancel={() => setThreshold(null)} onSubmit={async (body) => {
            await request(`${path}/products/${threshold.id}`, 'PATCH')(body); setThreshold(null); inventory.reload();
          }} />
      </Card>}
      <div className="panel-grid">
        <Card heading="Add a product"><Form fields={[field('name', 'Product name'), numberField('minimum', 'Minimum stock')]}
          onSubmit={save('products')} label="Add product" /></Card>
        <Card heading="Record stock in or out">
          {products.length ? <Form initial={{ direction: 'in' }} fields={[
            field('productId', 'Product', { options: options(products) }),
            field('direction', 'Movement', { options: [['in', 'Stock in'], ['out', 'Stock out']] }),
            numberField('quantity', 'Units', { min: 1 }), field('reason', 'Reason'),
          ]} onSubmit={save('movements')} label="Update stock" /> : <Alert severity="info">Add a product to track its stock.</Alert>}
        </Card>
      </div>
      <Card heading="Purchase orders"><Stack spacing={2}>
        {products.length > 0 && <Form fields={[field('productId', 'Product', { options: options(products) }),
          numberField('quantity', 'Units', { min: 1 }), field('supplier', 'Supplier')]} onSubmit={save('orders')} label="Create purchase order" />}
        <GridTable rows={orders} columns={[
          ['Product', (row) => row.name], ['Supplier', (row) => row.supplier], ['Units', (row) => row.quantity],
          ['Status', (row) => <Status value={row.status} />],
          ['Receive', (row) => row.status === 'ordered' && <Action
            run={() => request(`${path}/orders/${row.id}`, 'PATCH')()} onSuccess={inventory.reload}>Receive stock</Action>],
        ]} />
      </Stack></Card>
      <Card heading="Stock history"><GridTable rows={movements} columns={[
        ['Date', (row) => dateTime(row.created_at)], ['Product', (row) => row.name],
        ['Change', (row) => row.change > 0 ? `+${row.change}` : row.change], ['Reason', (row) => row.reason],
      ]} /></Card>
    </>}</Resource>
  </Page>;
}

const profileFields = [
  numberField('salary', 'Monthly salary (INR)', { step: '0.01' }), numberField('incentive', 'Monthly incentive (INR)', { step: '0.01' }),
  numberField('commission', 'Commission (%)', { step: '0.01', max: 100 }),
  field('shiftStart', 'Shift start', { type: 'time', required: false }), field('shiftEnd', 'Shift end', { type: 'time', required: false }),
];
const profileValues = (row) => ({
  salary: (row.salary ?? 0) / 100, incentive: (row.incentive ?? 0) / 100, commission: (row.commission ?? 0) / 100,
  shiftStart: row.shift_start?.slice(0, 5) ?? '', shiftEnd: row.shift_end?.slice(0, 5) ?? '',
});

export function Accounts({ user, branch, onSaved }) {
  const path = branchPath(branch, '/users');
  const accounts = useResource(path);
  const roles = [...(user.role === 'admin' ? ['owner'] : []), 'receptionist', 'stylist', 'inventory_manager'];
  return <Card heading="Branch accounts" caption="Customer accounts are created through customer registration.">
    <Stack spacing={2}>
      <Form fields={[field('name', 'Full name'), field('email', 'Email', { type: 'email' }),
        field('role', 'Role', { options: choices(roles) }), field('password', 'Initial password', { type: 'password', autoComplete: 'new-password' })]}
      label="Create staff account" onSubmit={async (body) => { await request(path)(body); accounts.reload(); onSaved?.(); }} />
      <Resource resource={accounts}>{(rows) => <GridTable rows={rows} columns={[
        ['Name', (row) => row.name], ['Email', (row) => row.email], ['Role', (row) => title(row.role)],
        ['Status', (row) => <Status value={row.enabled ? 'active' : 'suspended'} />],
        ['Account', (row) => row.id !== user.id && (roles.includes(row.role) || (user.role === 'admin' && row.role === 'customer'))
          ? <Action run={() => request(`${path}/${row.id}`, 'PATCH')({ enabled: !row.enabled })}
            onSuccess={() => { accounts.reload(); onSaved?.(); }}>{row.enabled ? 'Suspend' : 'Restore'}</Action> : null],
      ]} />}</Resource>
    </Stack>
  </Card>;
}

export function Staff({ user, branch }) {
  const manage = managing(user);
  const self = user.branch_id === branch;
  const path = branchPath(branch, '/staff');
  const team = useResource(path);
  const [editing, setEditing] = useState(null);
  return <Page eyebrow="Operations" heading={manage ? 'Staff & payroll' : 'My shifts'} description="Set shifts, track attendance, approve leave, and estimate monthly pay.">
    <Resource resource={team}>{({ employees, attendance, leaves }) => <>
      <Card heading="Team" caption="Monthly commission uses this month’s invoiced service subtotals and the current rate.">
        <GridTable rows={employees} columns={[
          ['Employee', (row) => row.name], ['Role', (row) => title(row.role)],
          ['Shift', (row) => row.shift_start ? `${row.shift_start.slice(0, 5)}–${row.shift_end.slice(0, 5)}` : 'Not set'],
          ['Commission', (row) => money(row.commissions)], ['Estimated pay', (row) => money((row.salary ?? 0) + row.commissions + (row.incentive ?? 0))],
          ...(manage ? [['Profile', (row) => <Button onClick={() => setEditing(row)}>Edit profile</Button>]] : []),
        ]} />
      </Card>
      {editing && <Card heading={`Edit ${editing.name}`}><Form key={editing.id} initial={profileValues(editing)}
        fields={profileFields} onCancel={() => setEditing(null)} onSubmit={async (body) => {
          await request(`${path}/profiles/${editing.id}`, 'PUT')(body); setEditing(null); team.reload();
        }} /></Card>}
      <div className="panel-grid">
        <Card heading="Attendance"><Stack spacing={2}>
          {self && <Action variant="outlined" run={() => request(`${path}/attendance`)({
            action: attendance.some((row) => row.employee_id === user.id && !row.ended_at) ? 'end' : 'start',
          })} onSuccess={team.reload}>{attendance.some((row) => row.employee_id === user.id && !row.ended_at) ? 'Clock out' : 'Clock in'}</Action>}
          <GridTable rows={attendance} columns={[
            ['Employee', (row) => row.name], ['In', (row) => dateTime(row.started_at)],
            ['Out', (row) => row.ended_at ? dateTime(row.ended_at) : 'On shift'],
          ]} />
        </Stack></Card>
        {self && <Card heading="Request leave"><Form fields={[
          field('from', 'From', { type: 'date' }), field('to', 'To', { type: 'date' }), field('reason', 'Reason', { multiline: true }),
        ]} label="Request leave" onSubmit={async (body) => { await request(`${path}/leaves`)(body); team.reload(); }} /></Card>}
      </div>
      <Card heading="Leave requests"><GridTable rows={leaves} columns={[
        ['Employee', (row) => row.name], ['Dates', (row) => `${dateOnly(row.starts_on)} – ${dateOnly(row.ends_on)}`],
        ['Reason', (row) => row.reason], ['Status', (row) => <Status value={row.status} />],
        ...(manage ? [['Decision', (row) => row.status === 'requested' && <Stack direction="row">
          {['approved', 'declined'].map((status) => <Action key={status} run={() => request(`${path}/leaves/${row.id}`, 'PATCH')({ status })}
            onSuccess={team.reload}>{status === 'approved' ? 'Approve' : 'Decline'}</Action>)}
        </Stack>]] : []),
      ]} /></Card>
    </>}</Resource>
    {manage && <Accounts user={user} branch={branch} onSaved={team.reload} />}
  </Page>;
}

export function Platform({ user, onBranchesChanged }) {
  const salons = useResource('/salons');
  const admin = user.role === 'admin';
  const platform = useResource(admin ? '/platform' : null);
  const [editing, setEditing] = useState(null);
  function reload() { salons.reload(); if (admin) platform.reload(); onBranchesChanged(); }
  return <Page eyebrow="Organization" heading={admin ? 'Platform administration' : 'Salon & branches'} description="Manage salon locations and demo SaaS subscriptions.">
    <Resource resource={salons}>{(rows) => <>
      <Card heading="Salon accounts"><GridTable rows={rows} columns={[
        ['Salon', (row) => row.name], ['Category', (row) => row.category], ['Plan', (row) => row.plan ?? '—'],
        ['Status', (row) => <Status value={row.status ?? 'not set'} />],
        ...(admin ? [['Manage', (row) => <Button onClick={() => setEditing(row)}>Edit subscription</Button>]] : []),
      ]} /></Card>
      {editing && <Card heading={editing.name}><Form key={editing.id} initial={{ plan: editing.plan, status: editing.status }}
        fields={[field('plan', 'Plan', { options: choices(['Starter', 'Growth', 'Franchise']) }),
          field('status', 'Status', { options: choices(['Trial', 'Active', 'Paused']) })]}
        onCancel={() => setEditing(null)} onSubmit={async (body) => {
          await request(`/salons/${editing.id}/subscription`, 'PATCH')(body); setEditing(null); salons.reload();
        }} /></Card>}
      <div className="panel-grid">
        {admin && <Card heading="Create a salon"><Form initial={{ category: 'Unisex' }}
          fields={[field('name', 'Salon name'), field('category', 'Type', { options: choices(['Men', 'Women', 'Unisex']) }),
            field('branch', 'First branch name')]} label="Create salon" onSubmit={async (body) => { await request('/salons')(body); reload(); }} /></Card>}
        <Card heading="Add a branch">
          {rows.length ? <Form fields={[field('salonId', 'Salon', { options: options(rows) }), field('name', 'Branch name')]}
            initial={{ salonId: rows.length === 1 ? rows[0].id : '' }} label="Add branch"
            onSubmit={async (body) => { await request('/branches')(body); reload(); }} />
            : <Typography color="text.secondary">Create a salon first.</Typography>}
        </Card>
      </div>
    </>}</Resource>
    {admin && <Resource resource={platform}>{({ settings, revenue }) => <>
      <Card heading="Demo platform settings">
        <Form fields={[field('assistantEnabled', 'Enable local booking assistant', { type: 'checkbox' }),
          field('campaignSimulationEnabled', 'Enable simulated campaign delivery', { type: 'checkbox' })]}
        initial={{ assistantEnabled: settings.assistant_enabled, campaignSimulationEnabled: settings.campaign_simulation_enabled }}
        onSubmit={request('/platform', 'PATCH')} />
      </Card>
      <Card heading="Platform revenue" caption="All recorded demo invoice totals by salon.">
        <GridTable rows={revenue} columns={[
          ['Salon', (row) => row.name], ['Branches', (row) => row.branches],
          ['Invoices', (row) => row.invoices], ['Recorded revenue', (row) => money(row.revenue)],
        ]} />
      </Card>
    </>}</Resource>}
  </Page>;
}

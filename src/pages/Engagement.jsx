import { useState } from 'react';
import { Alert, Box, Button, Chip, Stack, Typography } from '@mui/material';
import { api, branchPath, useResource } from '../api.js';
import { Action, Card, choices, dateOnly, dateTime, field, Form, GridTable, money, numberField, options, Page,
  Resource, Status, title } from '../ui.jsx';
import { CustomerProfile } from './FrontDesk.jsx';

export function Memberships({ user, branch }) {
  const customer = user.role === 'customer';
  const customers = useResource(customer ? null : branchPath(branch, '/customers'));
  const [selected, setSelected] = useState('');
  const wallet = useResource(customer || selected ? branchPath(branch, `/wallet${customer ? '' : `?customerId=${selected}`}`) : null);
  return <Page eyebrow="Customer care" heading={customer ? 'My wallet' : 'Memberships & loyalty'}
    description="Annual plans and points that reward repeat visits. All purchases are simulated.">
    <div className="stat-grid">
      {[['Silver', 99900, 5], ['Gold', 299900, 15], ['Platinum', 499900, 20]].map(([name, price, discount]) =>
        <Card key={name} heading={name}><Typography variant="h3">{money(price)}</Typography>
          <Typography color="text.secondary">Per year · {discount}% service discount</Typography></Card>)}
    </div>
    {!customer && <Card heading="Find customer wallet">
      <Resource resource={customers}>{(rows) => rows.length ? <Form fields={[field('customerId', 'Customer', { options: options(rows) })]}
        label="Open wallet" successMessage={null} onSubmit={(body) => setSelected(body.customerId)} /> : <Alert severity="info">Add a customer first.</Alert>}</Resource>
    </Card>}
    {(customer || selected) && <Resource resource={wallet}>{(data) => <Stack spacing={3}>
      <Card heading={`${data.customer.name} · wallet`} caption="Earn 5 points per ₹100 paid. Redeem 100 points for ₹50. Points expire after a year.">
        <Stack direction="row" gap={1} flexWrap="wrap">
          <Chip color="primary" label={`${data.points} available points`} />
          <Chip variant="outlined" label={data.membership ? `${data.membership.plan} · ends ${dateOnly(data.membership.ends_on)}` : 'No membership'} />
        </Stack>
        {!customer && (!data.membership || !data.membership.active) && <Box sx={{ mt: 2 }}>
          <Form key={data.customer.id} fields={[field('plan', 'Annual plan', { options: choices(Object.keys(data.plans)) })]}
            label="Activate demo membership" onSubmit={async (body) => {
              await api(branchPath(branch, '/memberships'), { method: 'POST', body: { ...body, customerId: data.customer.id } });
              wallet.reload();
            }} />
        </Box>}
      </Card>
      {customer && <Card heading="My profile"><CustomerProfile client={data.customer} path={branchPath(branch, '/customers')} onSaved={wallet.reload} /></Card>}
    </Stack>}</Resource>}
  </Page>;
}

export function Campaigns({ branch }) {
  const path = branchPath(branch, '/campaigns');
  const data = useResource(path);
  const [message, setMessage] = useState('');
  return <Page eyebrow="CRM & marketing" heading="Campaigns" description="Queue opted-in recipients and simulate email, SMS, or WhatsApp delivery. No messages are sent.">
    <Card heading="Create campaign" caption="Birthday and anniversary campaigns match today; renewal matches the next 30 days; festival includes all opted-in customers.">
      <Form initial={{ channel: 'email', audience: 'festival' }} fields={[
        field('name', 'Campaign name'), field('channel', 'Channel', { options: [['email', 'Email'], ['sms', 'SMS'], ['whatsapp', 'WhatsApp']] }),
        field('audience', 'Audience', { options: choices(['birthday', 'anniversary', 'renewal', 'festival']) }),
        field('message', 'Message', { multiline: true }),
      ]} label="Queue campaign" onSubmit={async (body) => {
        const result = await api(path, { method: 'POST', body });
        setMessage(`${result.recipients} recipients queued. No messages were sent.`);
        data.reload();
      }} successMessage={null} />
    </Card>
    {message && <Alert severity="info">{message}</Alert>}
    <Resource resource={data}>{({ campaigns, outbox }) => <>
      <Card heading="Campaign queue"><GridTable rows={campaigns} columns={[
        ['Campaign', (row) => row.name], ['Channel', (row) => row.channel], ['Audience', (row) => title(row.audience)],
        ['Simulated', (row) => `${row.simulated} / ${row.recipients}`],
        ['Action', (row) => row.simulated < row.recipients && <Action
          run={() => api(`${path}/${row.id}/simulate`, { method: 'POST' })}
          onSuccess={(result) => { setMessage(`${result.simulated} deliveries simulated. No messages were sent.`); data.reload(); }}>Simulate delivery</Action>],
      ]} /></Card>
      <Card heading="Local outbox"><GridTable rows={outbox} columns={[
        ['Campaign', (row) => row.campaign], ['Destination', (row) => row.destination],
        ['State', (row) => <Status value={row.simulated_at ? 'simulated' : 'queued'} />],
      ]} /></Card>
    </>}</Resource>
  </Page>;
}

export function Reviews({ user, branch }) {
  const customer = user.role === 'customer';
  const path = branchPath(branch, '/reviews');
  const data = useResource(customer ? branchPath(branch, '/appointments') : path);
  return <Page eyebrow="Customer care" heading={customer ? 'Rate your visit' : 'Customer reviews'}
    description="Review cleanliness, service, staff behavior, and waiting time for completed appointments.">
    <Resource resource={data}>{(rows) => {
      const eligible = customer ? rows.filter((row) => row.status === 'completed' && !row.reviewed) : [];
      return customer ? <Card heading="Leave a review">
        {eligible.length ? <Form initial={{ cleanliness: 5, service: 5, staff: 5, wait: 5 }} fields={[
          field('appointmentId', 'Appointment', { options: eligible.map((row) => [row.id, `${row.service_name} · ${dateTime(row.start_at)}`]) }),
          ...[['cleanliness', 'Cleanliness'], ['service', 'Service'], ['staff', 'Staff behavior'], ['wait', 'Waiting time']]
            .map(([key, label]) => numberField(key, `${label} (1–5)`, { min: 1, max: 5 })),
          field('comment', 'Comment', { multiline: true, required: false }),
        ]} label="Submit review" onSubmit={async (body) => { await api(path, { method: 'POST', body }); data.reload(); }} />
          : <Alert severity="info">You have no completed appointments waiting for a review.</Alert>}
      </Card> : <Card heading="Feedback"><GridTable rows={rows} rowKey={(row) => row.appointment_id} columns={[
        ['Customer', (row) => row.customer], ['Service', (row) => row.service_name],
        ['Ratings', (row) => `Cleanliness ${row.cleanliness} · Service ${row.service} · Staff ${row.staff} · Wait ${row.wait}`],
        ['Comment', (row) => row.comment || '—'],
      ]} /></Card>;
    }}</Resource>
  </Page>;
}

export function Assistant({ branch }) {
  const [result, setResult] = useState(null);
  const [confirmed, setConfirmed] = useState(false);
  const recommendations = useResource(branchPath(branch, '/recommendations'));
  return <Page eyebrow="Bloom assistant" heading="Ask about your next visit"
    description="Try the local booking assistant. It uses rules and existing salon data, not an external AI service.">
    <Card heading="Ask the assistant" caption="Try: “Book haircut tomorrow evening”, “How much is a facial?”, or “What memberships are available?”">
      <Stack spacing={2}>
        <Form fields={[field('message', 'Your message', { multiline: true })]} label="Ask assistant" successMessage={null}
          onSubmit={async (body) => {
            setResult(null); setConfirmed(false);
            setResult(await api(branchPath(branch, '/assistant'), { method: 'POST', body }));
          }} />
        {result && <Alert severity="info">{result.answer}</Alert>}
        {result?.booking && !confirmed && <Action variant="contained"
          run={() => api(branchPath(branch, '/appointments'), { method: 'POST', body: { ...result.booking, source: 'website' } })}
          onSuccess={() => setConfirmed(true)}>Confirm booking</Action>}
        {confirmed && <Alert severity="success">Appointment booked. View it in Appointments.</Alert>}
      </Stack>
    </Card>
    <Card heading="Recommended services"><Resource resource={recommendations}>{(rows) => <GridTable rows={rows} columns={[
      ['Service', (row) => row.name], ['Price', (row) => money(row.price)], ['Why this service?', (row) => row.reason],
    ]} />}</Resource></Card>
  </Page>;
}

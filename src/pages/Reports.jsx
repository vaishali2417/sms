import { Box, Button, LinearProgress, Stack, Typography } from '@mui/material';
import { Link } from 'react-router-dom';
import { branchPath, browserDemo, useResource } from '../api.js';
import { atDesk, Card, dateTime, GridTable, managing, money, Page, Resource, Status, title } from '../ui.jsx';

function Stats({ entries }) {
  return <div className="stat-grid">{entries.map(([label, value, caption]) => <Card key={label} className="stat-card">
    <Typography variant="overline" color="text.secondary">{label}</Typography>
    <Typography variant="h3" color="primary.dark">{value}</Typography>
    {caption && <Typography variant="body2" color="text.secondary">{caption}</Typography>}
  </Card>)}</div>;
}

export function Dashboard({ user, branch, location }) {
  const manager = managing(user);
  const canBook = atDesk(user) || user.role === 'customer';
  const canViewCalendar = user.role !== 'inventory_manager';
  const report = useResource(manager ? branchPath(branch, '/reports') : null);
  const appointments = useResource(canViewCalendar ? branchPath(branch, '/appointments') : null);
  return <Page eyebrow={`${location.salon} · ${location.name}`} heading="Overview" description="Your salon workspace at a glance.">
    <Box className="dashboard-hero">
      <Box><Typography variant="overline" sx={{ letterSpacing: '0.2em' }}>The studio today</Typography>
        <Typography variant="h2" className="welcome">Welcome, {user.name.split(' ')[0]}.</Typography>
        <Typography sx={{ opacity: 0.85 }}>A little organization goes a long way.</Typography></Box>
      <Button component={Link} to={canBook || canViewCalendar ? '/appointments' : '/inventory'} variant="contained"
        sx={{ bgcolor: '#fff8f0', color: '#593644', '&:hover': { bgcolor: '#f2e0dc' } }}>
        {canViewCalendar ? 'Open appointments' : 'Open inventory'}
      </Button>
    </Box>
    {manager && <Resource resource={report}>{({ revenue, customers }) => <Stats entries={[
      ['Revenue today', money(revenue.today), 'Demo payments'], ['Revenue this month', money(revenue.month), 'Current calendar month'],
      ['Customer profiles', customers.total, `${customers.repeat} repeat customers`],
    ]} />}</Resource>}
    {canViewCalendar && <Card heading="Upcoming appointments" caption="The next bookings visible to your role.">
      <Resource resource={appointments}>{(rows) => <GridTable
        rows={rows.filter((row) => ['confirmed', 'pending', 'checked_in', 'in_progress'].includes(row.status) && new Date(row.end_at) > new Date())
          .sort((a, b) => new Date(a.start_at) - new Date(b.start_at)).slice(0, 5)}
        columns={[
          ['When', (row) => dateTime(row.start_at)], ['Service', (row) => row.service_name],
          ['Stylist', (row) => row.employee], ['Status', (row) => <Status value={row.status} />],
        ]} empty="There are no upcoming appointments." />}</Resource>
    </Card>}
    <Card heading={browserDemo ? 'This is a browser demo' : 'This is a local demo'}>
      <Typography color="text.secondary">You’re signed in as {title(user.role)}. Transactions and deliveries are simulated. Use only fictional data.</Typography>
    </Card>
  </Page>;
}

export function Reports({ branch }) {
  const report = useResource(branchPath(branch, '/reports'));
  return <Page eyebrow="Analytics" heading="Reports & forecasts"
    description="Branch-level revenue, customer trends, and local estimates based on the last 28 days.">
    <Resource resource={report}>{({ revenue, customers, services, staff, hours, products }) => <Stack spacing={3}>
      <Stats entries={[[ 'Revenue today', money(revenue.today)], ['This week', money(revenue.week)], ['This month', money(revenue.month)]]} />
      <Stats entries={[
        ['One-time customers', customers.new], ['Repeat customers', customers.repeat],
        ['Repeat visit rate', `${customers.visited ? Math.round(100 * customers.repeat / customers.visited) : 0}%`, 'Repeat / all customers with a completed visit'],
      ]} />
      <div className="panel-grid">
        <Card heading="Popular services">
          {services.length ? <Stack spacing={1.5}>{services.map((service) => <Box key={service.name}>
            <Typography variant="body2">{service.name} · {service.visits}</Typography>
            <LinearProgress aria-label={`${service.name}: ${service.visits} completed visits`} variant="determinate"
              value={100 * service.visits / services[0].visits} sx={{ height: 7, borderRadius: 4, mt: 0.5 }} />
          </Box>)}</Stack> : <Typography color="text.secondary">No completed services yet.</Typography>}
        </Card>
        <Card heading="Top performers"><GridTable rows={staff} rowKey={(row) => row.id} columns={[
          ['Stylist', (row) => row.name], ['Visits', (row) => row.visits], ['Invoiced', (row) => money(row.revenue)],
        ]} /></Card>
        <Card heading="Busy hours & staff estimates" caption="Suggested staffing rounds up average daily visits in each hour over 28 days, assuming one visit per stylist per hour.">
          <GridTable rows={hours} rowKey={(row) => row.hour} columns={[
            ['Hour (IST)', (row) => `${String(row.hour).padStart(2, '0')}:00`],
            ['Visits (28 days)', (row) => row.visits], ['Estimated stylists', (row) => row.suggestedStylists],
          ]} />
        </Card>
        <Card heading="Product consumption estimate" caption="Weekly estimate is the prior 28 days of stock-out units divided by four, rounded up.">
          <GridTable rows={products} rowKey={(row) => row.id} columns={[
            ['Product', (row) => row.name], ['Stock', (row) => row.stock], ['Estimated next week', (row) => row.next_week_units],
          ]} />
        </Card>
      </div>
    </Stack>}</Resource>
  </Page>;
}

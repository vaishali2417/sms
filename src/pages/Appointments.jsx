import { useState } from 'react';
import { Alert, Box, Button, Dialog, DialogContent, DialogTitle, Stack, Typography } from '@mui/material';
import FullCalendar from '@fullcalendar/react';
import dayGrid from '@fullcalendar/daygrid';
import timeGrid from '@fullcalendar/timegrid';
import { api, branchPath, useResource } from '../api.js';
import { Action, atDesk, Card, choices, dateTime, field, Form, GridTable, localTime, options, Page, Resource, Status, title } from '../ui.jsx';

const transitions = { pending: ['confirmed', 'cancelled', 'no_show'], confirmed: ['checked_in', 'cancelled', 'no_show'],
  checked_in: ['in_progress', 'cancelled'], in_progress: ['completed'] };

export function Appointments({ user, branch }) {
  const isDesk = atDesk(user);
  const customer = user.role === 'customer';
  const path = branchPath(branch, '/appointments');
  const appointments = useResource(path);
  const services = useResource(branchPath(branch, '/services'));
  const stylists = useResource(branchPath(branch, '/stylists'));
  const customers = useResource(isDesk ? branchPath(branch, '/customers') : null);
  const [editor, setEditor] = useState(null);
  const [selected, setSelected] = useState(null);
  function saved() { appointments.reload(); setEditor(null); setSelected(null); }
  const actions = (row) => {
    if (isDesk) return transitions[row.status] ?? [];
    if (customer && ['pending', 'confirmed'].includes(row.status) && new Date(row.start_at) > new Date()) return ['cancelled'];
    if (!customer) return (transitions[row.status] ?? []).filter((status) => ['in_progress', 'completed'].includes(status));
    return [];
  };
  function bookingForm(serviceRows, stylistRows, customerRows = []) {
    const fields = [
      ...(isDesk ? [field('customerId', 'Customer', { options: options(customerRows) })] : []),
      field('serviceId', 'Service', { options: serviceRows.map((service) => [service.id,
        `${service.name} (${service.duration} min)${service.employee_id ? ` · ${stylistRows.find((stylist) => stylist.id === service.employee_id)?.name ?? 'assigned stylist'}` : ''}`]) }),
      field('employeeId', 'Stylist', { options: options(stylistRows) }),
      field('time', 'Start time (your local time)', { type: 'datetime-local' }),
      ...(isDesk ? [field('source', 'Booking source', { options: choices(['walk_in', 'website', 'mobile', 'phone']) })] : []),
    ];
    if (!serviceRows.length || !stylistRows.length || (isDesk && !customerRows.length)) {
      return <Alert severity="info">Add at least one service, stylist, and customer before booking.</Alert>;
    }
    return <Form fields={fields} initial={editor.id ? {
      customerId: editor.customer_id, serviceId: editor.service_id, employeeId: editor.employee_id,
      time: localTime(editor.start_at), source: editor.source,
    } : { time: localTime(new Date(Date.now() + 3600000)), source: isDesk ? 'phone' : 'website' }}
    label={editor.id ? 'Reschedule appointment' : 'Book appointment'}
    onSubmit={async ({ time, ...body }) => {
      await api(editor.id ? `${path}/${editor.id}` : path,
        { method: editor.id ? 'PUT' : 'POST', body: { ...body, startAt: new Date(time).toISOString() } });
      saved();
    }} />;
  }
  return <Page eyebrow="Scheduling" heading="Appointments" description="Manage bookings, stylist availability, and service status."
    action={(isDesk || customer) && <Button variant="contained" onClick={() => setEditor({})}>New appointment</Button>}>
    <Resource resource={appointments}>{(rows) => <>
      <Card heading="Salon calendar" className="calendar-card">
        <Box sx={{ overflowX: 'auto' }}><Box sx={{ minWidth: 540 }}>
          <FullCalendar plugins={[dayGrid, timeGrid]} initialView="timeGridWeek"
            headerToolbar={{ left: 'prev,next today', center: 'title', right: 'dayGridMonth,timeGridWeek,timeGridDay' }}
            height="auto" allDaySlot={false} slotMinTime="08:00:00" slotMaxTime="22:00:00"
            events={rows.filter((row) => !['cancelled', 'no_show'].includes(row.status)).map((row) => ({
              id: String(row.id), title: `${row.service_name} · ${customer ? row.employee : row.customer}`,
              start: row.start_at, end: row.end_at, backgroundColor: row.status === 'pending' ? '#92623e' : '#795368',
            }))} eventClick={({ event }) => setSelected(rows.find((row) => String(row.id) === event.id))} />
        </Box></Box>
      </Card>
      <Card heading="Appointment register">
        <GridTable rows={rows} columns={[
          ['Date', (row) => dateTime(row.start_at)], ['Service', (row) => row.service_name],
          [customer ? 'Stylist' : 'Customer', (row) => customer ? row.employee : row.customer],
          ['Status', (row) => <Status value={row.status} />],
          ['Manage', (row) => <Button size="small" onClick={() => setSelected(row)}>Details</Button>],
        ]} />
      </Card>
    </>}</Resource>
    <Dialog open={Boolean(selected)} onClose={() => setSelected(null)} fullWidth>
      {selected && <>
        <DialogTitle>{selected.service_name}</DialogTitle>
        <DialogContent><Stack spacing={2} sx={{ pt: 1 }}>
          <Typography>{dateTime(selected.start_at)} · {selected.employee} · {selected.customer}</Typography>
          <Box><Status value={selected.status} /></Box>
          <Stack direction="row" gap={1} flexWrap="wrap">
            {actions(selected).map((status) => <Action key={status} variant="outlined"
              run={() => api(`${path}/${selected.id}`, { method: 'PATCH', body: { status } })} onSuccess={saved}>
              {{ cancelled: 'Cancel booking', checked_in: 'Check in', in_progress: 'Start service', completed: 'Complete service' }[status] ?? title(status)}
            </Action>)}
            {isDesk && ['pending', 'confirmed'].includes(selected.status) && <Button onClick={() => {
              setEditor(selected); setSelected(null);
            }}>Reschedule</Button>}
          </Stack>
          {!customer && <Form key={selected.id} fields={[field('notes', 'Service notes and product recommendations',
            { multiline: true, required: false })]} initial={{ notes: selected.notes }} label="Save notes"
          onSubmit={async (body) => { await api(`${path}/${selected.id}`, { method: 'PATCH', body }); saved(); }} />}
        </Stack></DialogContent>
      </>}
    </Dialog>
    <Dialog open={Boolean(editor)} onClose={() => setEditor(null)} fullWidth>
      {editor && <>
        <DialogTitle>{editor.id ? 'Reschedule appointment' : 'New appointment'}</DialogTitle>
        <DialogContent>
          <Box sx={{ pt: 1 }}><Resource resource={services}>{(serviceRows) =>
            <Resource resource={stylists}>{(stylistRows) => isDesk
              ? <Resource resource={customers}>{(customerRows) => bookingForm(serviceRows, stylistRows, customerRows)}</Resource>
              : bookingForm(serviceRows, stylistRows)
            }</Resource>
          }</Resource></Box>
        </DialogContent>
      </>}
    </Dialog>
  </Page>;
}

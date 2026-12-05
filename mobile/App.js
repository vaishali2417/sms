import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';

const apiBase = process.env.EXPO_PUBLIC_API_URL ?? (Platform.OS === 'android' ? 'http://10.0.2.2:3001' : 'http://127.0.0.1:3001');
const labels = (value) => String(value).replaceAll('_', ' ');
const when = (value) => new Date(value).toLocaleString();
const colors = { background: '#f8f5f1', panel: '#fffdf9', accent: '#70485e', text: '#30232b', border: '#e7ddd9' };
const ratings = [['cleanliness', 'Cleanliness'], ['service', 'Service'], ['staff', 'Staff behavior'], ['wait', 'Waiting time']];

async function request(path, token, method = 'GET', body) {
  const response = await fetch(`${apiBase}/api${path}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? `The API returned ${response.status}.`);
  return data;
}

function Button({ label, onPress, outline, disabled }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
    style={[styles.button, outline && styles.outline, disabled && { opacity: 0.5 }]}>
    <Text style={[styles.buttonLabel, outline && { color: colors.accent }]}>{label}</Text>
  </Pressable>;
}
function Input({ label, ...props }) {
  return <View style={styles.inputGroup}><Text style={styles.label}>{label}</Text>
    <TextInput accessibilityLabel={label} style={styles.input} placeholderTextColor="#74666d" {...props} /></View>;
}
function Panel({ title, children }) {
  return <View style={styles.panel}><Text style={styles.panelHeading}>{title}</Text>{children}</View>;
}

function Appointment({ row, customer, busy, send }) {
  const [notes, setNotes] = useState(row.notes ?? '');
  const [reviewing, setReviewing] = useState(false);
  const [stars, setStars] = useState({ cleanliness: 5, service: 5, staff: 5, wait: 5 });
  const [comment, setComment] = useState('');
  const patch = (body) => send(`/appointments/${row.id}`, 'PATCH', body);
  const staffStatus = { checked_in: 'in_progress', in_progress: 'completed' }[row.status];
  return <Panel title={row.service_name}>
    <Text style={styles.label}>{when(row.start_at)} · {labels(row.status)}</Text>
    <Text>{customer ? row.employee : row.customer}</Text>
    {customer && ['confirmed', 'pending'].includes(row.status) && new Date(row.start_at) > new Date() &&
      <Button label="Cancel visit" outline disabled={busy} onPress={() => patch({ status: 'cancelled' })} />}
    {!customer && <>
      {staffStatus && <Button label={staffStatus === 'completed' ? 'Complete service' : 'Start service'} disabled={busy}
        onPress={() => patch({ status: staffStatus })} />}
      <Input label="Notes and product recommendations" multiline value={notes} onChangeText={setNotes} />
      <Button label="Save notes" outline disabled={busy} onPress={() => patch({ notes })} />
    </>}
    {customer && row.status === 'completed' && !row.reviewed && (reviewing ? <View style={styles.group}>
      {ratings.map(([key, caption]) => <View key={key}>
        <Text>{caption}: {stars[key]}/5</Text>
        <View style={styles.row}>{[1, 2, 3, 4, 5].map((value) =>
          <Button key={value} outline={stars[key] !== value} label={String(value)} onPress={() => setStars({ ...stars, [key]: value })} />)}</View>
      </View>)}
      <Input label="Comment" value={comment} onChangeText={setComment} />
      <Button label="Submit review" disabled={busy} onPress={() =>
        send('/reviews', 'POST', { ...stars, comment, appointmentId: row.id })} />
    </View> : <Button label="Rate this visit" outline onPress={() => setReviewing(true)} />)}
  </Panel>;
}

export default function App() {
  const [token, setToken] = useState('');
  const [user, setUser] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [data, setData] = useState(null);
  const [selected, setSelected] = useState({ date: '', time: '' });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const customer = user?.role === 'customer';
  const base = user ? `/branches/${user.branch_id}` : '';

  async function load(session, path, isCustomer) {
    const [appointments, a, b, c] = await Promise.all([
      request(`${path}/appointments`, session),
      request(`${path}${isCustomer ? '/services' : '/staff'}`, session),
      isCustomer ? request(`${path}/stylists`, session) : null,
      isCustomer ? request(`${path}/wallet`, session) : null,
    ]);
    return isCustomer ? { appointments, services: a, stylists: b, wallet: c } : { appointments, staff: a };
  }
  useEffect(() => {
    if (!token || !base) return;
    let active = true;
    load(token, base, customer).then((result) => { if (active) setData(result); })
      .catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [token, base, customer]);
  async function run(action) {
    setBusy(true); setError(''); setNotice('');
    try { await action(); } catch (failure) { setError(failure.message); } finally { setBusy(false); }
  }
  function signIn(address, value) {
    return run(async () => {
      const session = await request('/auth/login', '', 'POST', { email: address, password: value });
      const account = await request('/me', session.token);
      if (!['stylist', 'customer'].includes(account.role)) throw new Error('This mobile demo supports customer and stylist accounts.');
      setToken(session.token); setUser(account); setPassword('');
    });
  }
  function send(path, method, body) {
    return run(async () => {
      await request(`${base}${path}`, token, method, body);
      setNotice('Saved.');
      setData(await load(token, base, customer));
    });
  }
  function book() {
    const start = new Date(`${selected.date}T${selected.time}`);
    if (!selected.serviceId || !selected.employeeId || !/^\d{4}-\d{2}-\d{2}$/.test(selected.date) ||
      !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(selected.time) || Number.isNaN(start.getTime())) {
      setError('Choose a service and stylist and enter a date (YYYY-MM-DD) and time (HH:MM).');
      return;
    }
    return send('/appointments', 'POST', { serviceId: selected.serviceId, employeeId: selected.employeeId,
      startAt: start.toISOString(), source: 'mobile' });
  }
  return <SafeAreaView style={styles.safe}><StatusBar barStyle="dark-content" />
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.brand}>BLOOM / SALON STUDIO</Text>
      <Text style={styles.heading}>{user ? `Hi, ${user.name.split(' ')[0]}.` : 'Bloom on the go'}</Text>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {notice ? <Text accessibilityRole="alert" style={styles.notice}>{notice}</Text> : null}
      {!user ? <Panel title="Sign in">
        <Input label="Email" keyboardType="email-address" autoCapitalize="none" value={email} onChangeText={setEmail} />
        <Input label="Password" secureTextEntry value={password} onChangeText={setPassword} />
        <Button label="Sign in" disabled={busy} onPress={() => signIn(email, password)} />
        <View style={styles.row}>{[['customer', 'Customer demo'], ['stylist', 'Stylist demo']].map(([role, label]) =>
          <Button key={role} outline label={label} disabled={busy} onPress={() => signIn(`${role}@bloom.demo`, 'BloomDemo!2026')} />)}</View>
      </Panel> : <>
        <View style={styles.row}>
          <Button label="Refresh" disabled={busy} outline onPress={() => run(async () => setData(await load(token, base, customer)))} />
          <Button label="Sign out" disabled={busy} outline onPress={() => { setUser(null); setToken(''); setData(null); setError(''); setNotice('');
            setSelected({ date: '', time: '' }); }} />
        </View>
        {!data && !error && <ActivityIndicator color={colors.accent} />}
        {data && customer && <>
          <Panel title="Membership wallet">
            <Text>{data.wallet.points} available loyalty points</Text>
            <Text>{data.wallet.membership?.active ? `${data.wallet.membership.plan} membership` : 'No active membership'}</Text>
          </Panel>
          <Panel title="Book a visit">
            <Text style={styles.label}>Choose a service</Text>
            <View style={styles.row}>{data.services.map((service) => <Button key={service.id}
              outline={selected.serviceId !== service.id} label={service.name} onPress={() =>
                setSelected({ ...selected, serviceId: service.id, employeeId: service.employee_id ?? undefined })} />)}</View>
            <Text style={styles.label}>Choose a stylist</Text>
            <View style={styles.row}>{data.stylists.filter((stylist) => {
              const assigned = data.services.find((service) => service.id === selected.serviceId)?.employee_id;
              return !assigned || stylist.id === assigned;
            }).map((stylist) => <Button key={stylist.id} outline={selected.employeeId !== stylist.id}
              label={stylist.name} onPress={() => setSelected({ ...selected, employeeId: stylist.id })} />)}</View>
            <Input label="Date (YYYY-MM-DD)" value={selected.date} onChangeText={(date) => setSelected({ ...selected, date })} />
            <Input label="Local time (HH:MM)" value={selected.time} onChangeText={(time) => setSelected({ ...selected, time })} />
            <Button label="Book appointment" disabled={busy} onPress={book} />
          </Panel>
        </>}
        {data && !customer && <Panel title="Attendance">
          <Button disabled={busy} label={data.staff.attendance.some((entry) => !entry.ended_at) ? 'Clock out' : 'Clock in'}
            onPress={() => send('/staff/attendance', 'POST', { action: data.staff.attendance.some((entry) => !entry.ended_at) ? 'end' : 'start' })} />
        </Panel>}
        {data && <Text style={styles.panelHeading}>{customer ? 'My appointments' : 'Assigned appointments'}</Text>}
        {data?.appointments.length === 0 && <Text>No appointments yet.</Text>}
        {data?.appointments.map((row) => <Appointment key={row.id} row={row} customer={customer} busy={busy} send={send} />)}
      </>}
      <Text style={styles.label}>Local demo. No payments or messages are sent.</Text>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background, paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0 },
  content: { padding: 20, gap: 14 },
  brand: { color: colors.accent, letterSpacing: 2, fontSize: 12, fontWeight: '800' },
  heading: { fontSize: 34, color: colors.text, fontWeight: '800' },
  panel: { backgroundColor: colors.panel, borderColor: colors.border, borderWidth: 1, borderRadius: 14, padding: 16, gap: 11 },
  panelHeading: { fontSize: 20, color: colors.text, fontWeight: '700' },
  label: { fontSize: 14, color: '#60515a' },
  group: { gap: 8 }, row: { flexDirection: 'row', gap: 7, flexWrap: 'wrap' },
  inputGroup: { gap: 4 }, input: { borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: 10, color: colors.text },
  button: { alignSelf: 'flex-start', backgroundColor: colors.accent, borderColor: colors.accent, borderWidth: 1, borderRadius: 9, paddingHorizontal: 12, paddingVertical: 9 },
  outline: { backgroundColor: 'transparent' }, buttonLabel: { color: '#fffdf9', fontWeight: '700' },
  error: { padding: 12, backgroundColor: '#f7e1e1', color: '#731e28' }, notice: { padding: 12, backgroundColor: '#e1efe2', color: '#254b29' },
});

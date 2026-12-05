import { useState } from 'react';
import { Alert, Box, Button, Chip, Paper, Stack, Typography } from '@mui/material';
import { api, browserDemo, useResource } from './api.js';
import { Icon } from './icons.jsx';
import { field, Form, Resource } from './ui.jsx';

const demoRoles = [
  ['owner', 'Salon owner'], ['reception', 'Reception'], ['stylist', 'Stylist'],
  ['inventory', 'Inventory'], ['customer', 'Customer'], ['admin', 'Super admin'],
];
const email = field('email', 'Email address', { type: 'email', autoComplete: 'username' });
const password = (autocomplete) => field('password', 'Password', { type: 'password', autoComplete: autocomplete });

export function Auth({ onLogin, sessionMessage }) {
  const [mode, setMode] = useState('login');
  const [address, setAddress] = useState('');
  const [message, setMessage] = useState(sessionMessage);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const locations = useResource('/auth/locations');
  const choose = (next) => { setError(''); setMessage(''); setMode(next); };
  async function signIn(body) {
    const { token } = await api('/auth/login', { method: 'POST', body });
    onLogin(token);
  }
  async function authStep(path, body, next) {
    const result = await api(`/auth/${path}`, { method: 'POST', body });
    setAddress(body.email);
    setMessage(result.demoCode ? `${result.message} Code: ${result.demoCode}` : result.message);
    if (result.demoCode !== null) setMode(next);
  }
  return <Box className="auth-shell">
    <Box className="auth-hero">
      <Box className="brand"><Icon name="spa" /> BLOOM / SALON STUDIO</Box>
      <Box>
        <Typography variant="overline">The modern salon workspace</Typography>
        <Typography className="auth-display">Make room<br />for good hair.</Typography>
        <Typography sx={{ maxWidth: 380, opacity: 0.9 }}>Bookings, the front desk, stock, and customer care in one calm, connected workspace.</Typography>
      </Box>
      <Chip label={browserDemo ? 'Interactive demo · Fictional data only' : 'Independent local demo · No live integrations'}
        sx={{ alignSelf: 'flex-start', color: 'inherit', borderColor: 'currentColor' }} variant="outlined" />
    </Box>
    <Box className="auth-pane">
      <Paper variant="outlined" sx={{ maxWidth: 475, width: '100%', p: { xs: 2.5, sm: 4 } }}>
        <Stack spacing={2.25}>
          <Typography variant="overline" color="primary.main">Bloom workspace</Typography>
          <Typography variant="h1" sx={{ fontSize: '2.3rem !important' }}>{{
            login: 'Welcome back', register: 'Create an account', verify: 'Verify your email',
            forgot: 'Reset your password', reset: 'Set a new password',
          }[mode]}</Typography>
          {browserDemo && mode === 'login' && <Typography color="text.secondary">Choose a demo role to start. Changes stay in this browser.</Typography>}
          {browserDemo && mode === 'login' && locations.loading && <Typography role="status" color="text.secondary">Preparing sample data…</Typography>}
          {message && <Alert severity="info">{message}</Alert>}
          {error && <Alert severity="error">{error}</Alert>}
          {mode === 'login' && <>
            <Form key="login" fields={[email, password('current-password')]} label="Sign in" onSubmit={signIn} />
            <Stack direction="row" flexWrap="wrap">
              <Button onClick={() => choose('register')}>Create customer account</Button>
              <Button onClick={() => choose('forgot')}>Forgot password</Button>
            </Stack>
            <Typography variant="subtitle2">Or explore with a demo account</Typography>
            <Stack direction="row" gap={1} flexWrap="wrap">
              {demoRoles.map(([role, label]) => <Button key={role} size="small" variant="outlined" disabled={busy} onClick={async () => {
                setBusy(true);
                setError('');
                try { await signIn({ email: `${role}@bloom.demo`, password: 'BloomDemo!2026' }); }
                catch (failure) { setError(failure.message); }
                finally { setBusy(false); }
              }}>{label}</Button>)}
            </Stack>
          </>}
          {mode === 'register' && <Resource resource={locations}>{(branches) =>
            <Form key="register" fields={[field('name', 'Full name'), email, password('new-password'),
              field('branchId', 'Home branch', { options: branches.map((branch) => [branch.id, `${branch.salon} · ${branch.name}`]) })]}
            label="Request verification code" onSubmit={(body) => authStep('register', body, 'verify')} />
          }</Resource>}
          {mode === 'verify' && <Form key="verify" initial={{ email: address }}
            fields={[email, field('code', 'Six-digit code', { autoComplete: 'one-time-code' })]}
            label="Verify account" onSubmit={(body) => authStep('verify', body, 'login')} />}
          {mode === 'forgot' && <Form key="forgot" fields={[email]} label="Request reset code"
            onSubmit={(body) => authStep('forgot-password', body, 'reset')} />}
          {mode === 'reset' && <Form key="reset" initial={{ email: address }}
            fields={[email, field('code', 'Six-digit code', { autoComplete: 'one-time-code' }), password('new-password')]}
            label="Change password" onSubmit={(body) => authStep('reset-password', body, 'login')} />}
          {mode !== 'login' && <Box><Button onClick={() => choose('login')}>Back to sign in</Button></Box>}
        </Stack>
      </Paper>
    </Box>
  </Box>;
}

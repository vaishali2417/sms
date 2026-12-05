import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, HashRouter, Navigate, NavLink, Route, Routes } from 'react-router-dom';
import {
  Alert, Avatar, Box, Button, Chip, createTheme, CssBaseline, Drawer, IconButton, MenuItem, Stack, TextField,
  ThemeProvider, Typography,
} from '@mui/material';
import { browserDemo, readToken, useResource, writeToken } from './api.js';
import { Auth } from './Auth.jsx';
import { Icon } from './icons.jsx';
import { Resource, atDesk, managing, title } from './ui.jsx';
import { Appointments } from './pages/Appointments.jsx';
import { Assistant, Campaigns, Memberships, Reviews } from './pages/Engagement.jsx';
import { Billing, Customers, Services } from './pages/FrontDesk.jsx';
import { Inventory, Platform, Staff } from './pages/Operations.jsx';
import { Dashboard, Reports } from './pages/Reports.jsx';
import './styles.css';

const theme = createTheme({
  palette: {
    primary: { main: '#70485e', dark: '#513343' },
    background: { default: '#f8f5f1', paper: '#fffdf9' },
    text: { primary: '#30232b', secondary: '#665a60' },
    divider: '#e7ddd9',
  },
  shape: { borderRadius: 12 },
  typography: {
    fontFamily: 'Inter, "Segoe UI", sans-serif',
    h1: { fontFamily: 'Georgia, serif', fontSize: 'clamp(2.15rem,5vw,3.3rem)', fontWeight: 500, lineHeight: 1.08 },
    h2: { fontFamily: 'Georgia, serif', fontSize: '1.55rem', fontWeight: 500 },
    h3: { fontFamily: 'Georgia, serif', fontSize: '1.8rem', fontWeight: 500 },
    overline: { fontWeight: 700, letterSpacing: '0.14em' },
    button: { textTransform: 'none', fontWeight: 650 },
  },
  components: {
    MuiButton: { defaultProps: { disableElevation: true } },
    MuiTableCell: { styleOverrides: { head: { color: '#665a60', fontWeight: 700, background: '#f8f2ef' }, root: { paddingBlock: 12 } } },
  },
});
const AppRouter = browserDemo ? HashRouter : BrowserRouter;

function menu(user) {
  const manager = managing(user);
  const desk = atDesk(user);
  const customer = user.role === 'customer';
  const stock = user.role === 'inventory_manager';
  return [
    ['/', 'Overview', 'overview', Dashboard],
    !stock && ['/appointments', 'Appointments', 'calendar', Appointments],
    desk && ['/customers', 'Customers', 'customers', Customers],
    ['/services', 'Services', 'spa', Services],
    (desk || customer) && ['/billing', customer ? 'My invoices' : 'Billing', 'billing', Billing],
    (desk || customer) && ['/memberships', customer ? 'My wallet' : 'Memberships', 'gift', Memberships],
    (manager || stock) && ['/inventory', 'Inventory', 'stock', Inventory],
    !customer && ['/staff', manager ? 'Staff' : 'My shifts', 'staff', Staff],
    manager && ['/campaigns', 'Campaigns', 'campaign', Campaigns],
    (manager || customer) && ['/reviews', 'Reviews', 'star', Reviews],
    manager && ['/reports', 'Reports & forecasts', 'reports', Reports],
    manager && ['/platform', user.role === 'admin' ? 'Platform' : 'My branches', 'store', Platform],
    customer && ['/assistant', 'Bloom assistant', 'assistant', Assistant],
  ].filter(Boolean);
}

function Workspace({ user, onSignOut }) {
  const branches = useResource('/branches');
  const [branchId, setBranchId] = useState(user.branch_id);
  const [mobileOpen, setMobileOpen] = useState(false);
  const pages = menu(user);
  const side = <Box className="sidebar">
    <Box className="brand"><Box className="brand-icon"><Icon name="spa" /></Box><Box><Typography className="brand-name">Bloom</Typography>
      <Typography className="brand-subtitle">SALON STUDIO</Typography></Box></Box>
    <Typography variant="overline" color="text.secondary" sx={{ px: 1.2, mt: 3, mb: 0.5 }}>Workspace</Typography>
    <nav aria-label="Main navigation">
      {pages.map(([path, label, icon]) => <NavLink key={path} to={path} end={path === '/'} onClick={() => setMobileOpen(false)}>
        <Icon name={icon} fontSize="small" /> {label}
      </NavLink>)}
    </nav>
    <Box className="sidebar-footer"><Chip size="small" variant="outlined" label={`${browserDemo ? 'Browser demo' : 'Local demo'} · ${title(user.role)}`} /></Box>
  </Box>;

  return <Box className="app-shell">
    <Box className="desktop-sidebar">{side}</Box>
    <Drawer open={mobileOpen} onClose={() => setMobileOpen(false)} slotProps={{ paper: { sx: { width: 248 } } }}>{side}</Drawer>
    <Box className="work-area">
      <Box component="header" className="topbar">
        <IconButton className="menu-toggle" aria-label="Open navigation" onClick={() => setMobileOpen(true)}><Icon name="menu" /></IconButton>
        <Box sx={{ flex: 1, minWidth: 0 }}><Resource resource={branches}>{(rows) => {
          const active = rows.find((row) => row.id === branchId) ?? rows[0];
          if (!active) return <Typography color="text.secondary">No branches available</Typography>;
          if (rows.length === 1) return <Stack direction="row" gap={0.75} alignItems="center">
            <Icon name="room" color="primary" fontSize="small" /><Typography noWrap>{active.salon} · {active.name}</Typography>
          </Stack>;
          return <TextField select size="small" label="Branch" value={active.id} onChange={(event) => setBranchId(event.target.value)}
            sx={{ width: 'min(100%, 270px)' }}>
            {rows.map((row) => <MenuItem key={row.id} value={row.id}>{row.salon} · {row.name}</MenuItem>)}
          </TextField>;
        }}</Resource></Box>
        <Stack direction="row" alignItems="center" gap={1} sx={{ flexShrink: 0 }}>
          <Avatar sx={{ bgcolor: '#efe0e5', color: 'primary.dark', width: 34, height: 34, fontSize: 14 }}>{user.name[0]}</Avatar>
          <Typography sx={{ display: { xs: 'none', md: 'block' } }} variant="body2">{user.name}</Typography>
          <IconButton aria-label="Sign out" title="Sign out" onClick={onSignOut}><Icon name="logout" fontSize="small" /></IconButton>
        </Stack>
      </Box>
      <Box component="main" className="content">
        <Resource resource={branches}>{(rows) => {
          const active = rows.find((row) => row.id === branchId) ?? rows[0];
          return <Routes>
            {pages.map(([path, , , Screen]) => <Route key={path} path={path} element={active || Screen === Platform
              ? <Screen key={active?.id} user={user} branch={active?.id} location={active} onBranchesChanged={branches.reload} />
              : <Alert severity="info">No branch is available. Ask an administrator to set one up.</Alert>} />)}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>;
        }}</Resource>
      </Box>
    </Box>
  </Box>;
}

function SignedIn({ onSignOut }) {
  const me = useResource('/me');
  return <Box><Resource resource={me}>{(user) => <Workspace user={user} onSignOut={onSignOut} />}</Resource>
    {me.error && <Button onClick={onSignOut}>Return to sign in</Button>}</Box>;
}

function App() {
  const [token, setToken] = useState(readToken);
  const [message, setMessage] = useState('');
  const setSession = (next) => { writeToken(next); setToken(next); };
  useEffect(() => {
    function expire() {
      setMessage('Your session expired. Sign in to continue.');
      setSession(null);
    }
    window.addEventListener('bloom-session-expired', expire);
    return () => window.removeEventListener('bloom-session-expired', expire);
  }, []);
  return <ThemeProvider theme={theme}><CssBaseline />
    <AppRouter>
      {token ? <SignedIn onSignOut={() => { setMessage(''); setSession(null); }} /> : <Auth onLogin={setSession} sessionMessage={message} />}
    </AppRouter>
  </ThemeProvider>;
}

createRoot(document.getElementById('root')).render(<App />);

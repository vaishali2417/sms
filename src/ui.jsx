import { useState } from 'react';
import {
  Alert, Box, Button, Checkbox, Chip, CircularProgress, FormControlLabel, MenuItem, Paper, Stack, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';

export const money = (paise) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format((paise ?? 0) / 100);
export const dateTime = (value) => new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
export const dateOnly = (value) => value ? String(value).slice(0, 10) : '—';
export const title = (value) => String(value ?? '').replaceAll('_', ' ').replace(/\b\w/g, (char) => char.toUpperCase());
export const options = (items) => items.map((item) => [item.id, item.name]);
export const choices = (items) => items.map((item) => [item, title(item)]);
export const managing = (user) => ['admin', 'owner'].includes(user.role);
export const atDesk = (user) => managing(user) || user.role === 'receptionist';
export const localTime = (value = new Date()) => {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export function Page({ eyebrow, heading, description, action, children }) {
  return <Stack spacing={3}>
    <Box className="page-heading">
      <Box>
        <Typography variant="overline" color="primary.main">{eyebrow}</Typography>
        <Typography variant="h1">{heading}</Typography>
        {description && <Typography color="text.secondary" sx={{ mt: 0.75 }}>{description}</Typography>}
      </Box>
      {action}
    </Box>
    {children}
  </Stack>;
}

export function Card({ heading, caption, children, className }) {
  return <Paper className={className} variant="outlined" sx={{ p: { xs: 2, sm: 2.75 }, minWidth: 0 }}>
    {heading && <Typography variant="h2" sx={{ mb: caption ? 0.5 : 2 }}>{heading}</Typography>}
    {caption && <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>{caption}</Typography>}
    {children}
  </Paper>;
}

export function Resource({ resource, children }) {
  if (resource.error) return <Alert severity="error" action={<Button onClick={resource.reload}>Retry</Button>}>{resource.error}</Alert>;
  if (resource.loading || resource.data === undefined) return <Box sx={{ py: 3 }}><CircularProgress size={24} aria-label="Loading" /></Box>;
  return children(resource.data);
}

export function Form({ fields, initial = {}, onSubmit, label = 'Save', onCancel, successMessage = 'Saved.' }) {
  const [values, setValues] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      await onSubmit(values);
      setSaved(true);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }
  return <Stack component="form" spacing={2} onSubmit={submit}>
    <Box className="form-grid">
      {fields.map((field) => {
        const value = values[field.key] ?? '';
        const change = (event) => {
          const next = field.type === 'checkbox' ? event.target.checked : event.target.value;
          setValues((current) => ({ ...current, [field.key]: next }));
          setSaved(false);
        };
        if (field.type === 'checkbox') return <FormControlLabel key={field.key} label={field.label}
          control={<Checkbox checked={Boolean(value)} onChange={change} />} />;
        const inputType = field.type ?? 'text';
        return <TextField key={field.key} label={field.label} required={field.required ?? true} size="small"
          select={Boolean(field.options)} type={inputType} value={value} onChange={change} fullWidth
          multiline={field.multiline} minRows={field.multiline ? 2 : undefined}
          helperText={field.help} slotProps={{
            inputLabel: ['date', 'datetime-local', 'time'].includes(inputType) ? { shrink: true } : undefined,
            htmlInput: { min: field.min, max: field.max, step: field.step, autoComplete: field.autoComplete },
          }}>
          {field.options?.map(([id, name]) => <MenuItem key={id} value={id}>{name}</MenuItem>)}
        </TextField>;
      })}
    </Box>
    {error && <Alert severity="error">{error}</Alert>}
    {saved && successMessage && <Alert severity="success">{successMessage}</Alert>}
    <Stack direction="row" spacing={1}>
      <Button type="submit" variant="contained" disabled={busy}>{busy ? 'Saving…' : label}</Button>
      {onCancel && <Button onClick={onCancel}>Cancel</Button>}
    </Stack>
  </Stack>;
}

export function GridTable({ columns, rows, empty = 'Nothing to show yet.', rowKey = (row) => row.id }) {
  if (!rows.length) return <Typography color="text.secondary">{empty}</Typography>;
  return <TableContainer>
    <Table size="small">
      <TableHead><TableRow>{columns.map(([label]) => <TableCell key={label}>{label}</TableCell>)}</TableRow></TableHead>
      <TableBody>{rows.map((row) => <TableRow key={rowKey(row)}>
        {columns.map(([label, render]) => <TableCell key={label}>{render(row)}</TableCell>)}
      </TableRow>)}</TableBody>
    </Table>
  </TableContainer>;
}

export function Status({ value }) {
  return <Chip size="small" label={title(value)} color={
    ['confirmed', 'completed', 'received', 'approved', 'active', 'simulated'].includes(String(value).toLowerCase()) ? 'success' :
      ['cancelled', 'declined', 'low stock'].includes(String(value).toLowerCase()) ? 'warning' : 'default'
  } variant="outlined" />;
}

export function Action({ run, onSuccess, children, ...props }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return <Stack spacing={1} alignItems="flex-start">
    <Button size="small" {...props} disabled={busy || props.disabled} onClick={async () => {
      setBusy(true);
      setError('');
      try {
        const data = await run();
        onSuccess?.(data);
      } catch (failure) {
        setError(failure.message);
      } finally {
        setBusy(false);
      }
    }}>{children}</Button>
    {error && <Alert severity="error" variant="outlined">{error}</Alert>}
  </Stack>;
}

export const field = (key, label, props = {}) => ({ key, label, ...props });
export const numberField = (key, label, props = {}) => field(key, label, { type: 'number', min: 0, ...props });

import { SvgIcon } from '@mui/material';

const paths = {
  spa: 'M12 21C6 21 3 17 3 12c4 0 7 2 9 5 2-3 5-5 9-5 0 5-3 9-9 9Zm0-4c-4-4-4-8 0-13 4 5 4 9 0 13Z',
  menu: 'M4 6h16M4 12h16M4 18h16',
  room: 'M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0ZM14 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  logout: 'M10 4H4v16h6m-1-8h11m-4-4 4 4-4 4',
  overview: 'M4 4h6v6H4zm10 0h6v6h-6zM4 14h6v6H4zm10 0h6v6h-6z',
  calendar: 'M4 6h16v14H4zM8 4v4m8-4v4M4 10h16m-6 4h2m-8 0h2m-2 3h2',
  customers: 'M15 20v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2m18 0v-2a4 4 0 0 0-3-4M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm4-4a4 4 0 0 1 0 8',
  billing: 'M5 3v18l3-2 4 2 4-2 3 2V3l-3 2-4-2-4 2zm3 6h8m-8 4h8',
  gift: 'M3 8h18v4H3zm2 4v8h14v-8M12 8v12m0-12C4 8 6 2 9 4c2 1 3 4 3 4Zm0 0c8 0 6-6 3-4-2 1-3 4-3 4Z',
  stock: 'M3 5h18v4H3zm2 4v11h14V9m-10 4h6',
  staff: 'M16 20v-2a4 4 0 0 0-4-4h0a4 4 0 0 0-4 4v2m-6-1v-1a4 4 0 0 1 4-4m16 5v-1a4 4 0 0 0-4-4m-3-6a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  campaign: 'M3 9h5l11-5v16L8 15H3zm5 6 2 5H7l-2-5',
  star: 'm12 3 2.8 5.8 6.4.9-4.6 4.5 1.1 6.4-5.7-3-5.7 3 1.1-6.4-4.6-4.5 6.4-.9z',
  reports: 'M3 3v18h18m-12-5v-4m5 4V8m5 8V5',
  store: 'M4 10v11h16V10M3 10l2-6h14l2 6c-2 3-4 3-6 0-2 3-4 3-6 0-2 3-4 3-6 0Zm6 11v-5h6v5',
  assistant: 'M12 3c0 6 3 9 9 9-6 0-9 3-9 9 0-6-3-9-9-9 6 0 9-3 9-9Z',
};

export function Icon({ name, ...props }) {
  return <SvgIcon {...props}><path d={paths[name]} fill="none" stroke="currentColor" strokeWidth="1.65"
    strokeLinecap="round" strokeLinejoin="round" /></SvgIcon>;
}

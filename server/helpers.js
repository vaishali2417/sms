import { z } from 'zod';
import { HttpError } from './security.js';

export const percent = z.coerce.number().min(0).max(100).transform((value) => Math.round(value * 100));
export const money = z.coerce.number().min(0).max(10000000).transform((value) => Math.round(value * 100));
export const count = z.coerce.number().int().min(0).max(1000000);
export const text = (max) => z.string().trim().max(max);
export const nullable = (schema) => z.preprocess((value) => value === '' || value === undefined ? null : value, schema.nullable());
export const one = async (db, sql, params = []) => (await db.query(sql, params)).rows[0];
export const many = async (db, sql, params = []) => (await db.query(sql, params)).rows;
export const send = (res, rows) => res.status(201).json(rows);
export function found(row, label) {
  if (!row) throw new HttpError(404, `${label} not found.`);
  return row;
}

export const canManage = ['admin', 'owner'];
export const desk = [...canManage, 'receptionist'];
export const staff = [...desk, 'stylist', 'inventory_manager'];
export const staffRoles = ['receptionist', 'stylist', 'inventory_manager'];
export const stockRoles = [...canManage, 'inventory_manager'];
export const plans = {
  Silver: { price: 99900, discount: 500 },
  Gold: { price: 299900, discount: 1500 },
  Platinum: { price: 499900, discount: 2000 },
};

export async function requireFeature(db, feature) {
  const settings = await one(db, 'SELECT assistant_enabled,campaign_simulation_enabled FROM platform_settings WHERE id=1');
  if (!settings[feature]) throw new HttpError(403, 'This demo feature is disabled in platform settings.');
}

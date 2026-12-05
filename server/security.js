import { z } from 'zod';
import { verifyToken } from './credentials.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const id = z.coerce.number().int().positive().max(2147483647);
export const name = z.string().trim().min(2).max(100);
export const email = z.email().max(254).transform((value) => value.toLowerCase());
export const password = z.string().min(10).max(128);
export const category = z.enum(['Men', 'Women', 'Unisex']);

export function authenticate(db, secret) {
  return async (req, _res, next) => {
    const header = req.get('authorization');
    if (!header?.startsWith('Bearer ')) throw new HttpError(401, 'Please sign in.');
    const claims = verifyToken(header.slice(7), secret);
    if (!claims) throw new HttpError(401, 'Your session is invalid or expired.');
    const { rows: [user] } = await db.query(`SELECT u.id,u.name,u.email,u.role,u.branch_id,b.salon_id
      FROM users u LEFT JOIN branches b ON b.id=u.branch_id WHERE u.id=$1 AND u.token_version=$2 AND u.enabled`, [claims.sub, claims.version]);
    if (!user) throw new HttpError(401, 'Your account is no longer available.');
    req.user = user;
    next();
  };
}

export const allow = (...roles) => (req, _res, next) => {
  if (!roles.includes(req.user.role)) throw new HttpError(403, 'This action is not available for your role.');
  next();
};

export async function requireBranch(db, user, branchId) {
  const { rows: [branch] } = await db.query('SELECT * FROM branches WHERE id=$1', [branchId]);
  if (!branch || !(user.role === 'admin' ||
    (user.role === 'owner' ? user.salon_id === branch.salon_id : user.branch_id === branch.id))) {
    throw new HttpError(404, 'Branch not found.');
  }
  return branch;
}

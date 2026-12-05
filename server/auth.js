import { Router } from 'express';
import { z } from 'zod';
import { codeDigest, equalDigests, hashPassword, issueToken, randomCode, verifyPassword } from './credentials.js';
import { email, HttpError, id, name, password } from './security.js';

const codeInput = z.string().regex(/^\d{6}$/, 'Enter the six-digit code.');

export function authRoutes(db, { secret, deliverCode, showDemoCodes }) {
  const router = Router();
  const digest = (address, purpose, code) => codeDigest(secret, `${address}:${purpose}:${code}`);

  async function issue(address, purpose, payload) {
    const code = randomCode();
    await db.query(`INSERT INTO auth_codes (email,purpose,digest,expires_at,payload)
      VALUES ($1,$2,$3,now()+interval '10 minutes',$4)
      ON CONFLICT (email,purpose) DO UPDATE SET digest=excluded.digest,expires_at=excluded.expires_at,
      attempts=0,payload=excluded.payload`, [address, purpose, await digest(address, purpose, code), payload]);
    deliverCode?.({ address, purpose, code });
    return code;
  }

  async function consume(address, purpose, code, complete) {
    const accepted = await db.transaction(async (tx) => {
      const { rows: [entry] } = await tx.query(`SELECT * FROM auth_codes
        WHERE email=$1 AND purpose=$2 AND expires_at>now() AND attempts<5 FOR UPDATE`, [address, purpose]);
      if (!entry) return false;
      if (!equalDigests(entry.digest, await digest(address, purpose, code))) {
        await tx.query('UPDATE auth_codes SET attempts=attempts+1 WHERE email=$1 AND purpose=$2', [address, purpose]);
        return false;
      }
      await complete(tx, entry.payload);
      await tx.query('DELETE FROM auth_codes WHERE email=$1 AND purpose=$2', [address, purpose]);
      return true;
    });
    if (!accepted) throw new HttpError(400, 'The code is invalid or expired. Request a new code.');
  }

  router.get('/locations', async (_req, res) => {
    const { rows } = await db.query(`SELECT b.id,b.name,s.name AS salon FROM branches b JOIN salons s ON s.id=b.salon_id ORDER BY s.name,b.name`);
    res.json(rows);
  });
  router.post('/login', async (req, res) => {
    const input = z.object({ email, password: z.string().min(1).max(128) }).parse(req.body);
    const { rows: [user] } = await db.query('SELECT id,password,token_version FROM users WHERE email=$1 AND enabled', [input.email]);
    if (!user || !await verifyPassword(input.password, user.password)) throw new HttpError(401, 'Incorrect email or password.');
    res.json({ token: issueToken(user, secret) });
  });
  router.post('/register', async (req, res) => {
    const input = z.object({ name, email, password, branchId: id }).parse(req.body);
    if (!(await db.query('SELECT id FROM branches WHERE id=$1', [input.branchId])).rows.length) {
      throw new HttpError(404, 'Branch not found.');
    }
    const exists = (await db.query('SELECT id FROM users WHERE email=$1', [input.email])).rows.length;
    const code = exists ? null : await issue(input.email, 'register', {
      name: input.name, branchId: input.branchId, password: await hashPassword(input.password),
    });
    res.status(202).json(showDemoCodes ? {
      message: code ? 'Use this simulated verification code. No email was sent.' : 'This browser already has an account for that email.',
      demoCode: code,
    } : { message: 'If the address can be registered, its code appears in the local server terminal.' });
  });
  router.post('/verify', async (req, res) => {
    const input = z.object({ email, code: codeInput }).parse(req.body);
    await consume(input.email, 'register', input.code, async (tx, payload) => {
      const { rows: [user] } = await tx.query(`INSERT INTO users (branch_id,name,email,password,role)
        VALUES ($1,$2,$3,$4,'customer') RETURNING id`, [payload.branchId, payload.name, input.email, payload.password]);
      await tx.query('INSERT INTO customers (branch_id,user_id,name,email) VALUES ($1,$2,$3,$4)',
        [payload.branchId, user.id, payload.name, input.email]);
    });
    res.json({ message: 'Account verified. You can now sign in.' });
  });
  router.post('/forgot-password', async (req, res) => {
    const input = z.object({ email }).parse(req.body);
    const exists = (await db.query('SELECT id FROM users WHERE email=$1', [input.email])).rows.length;
    const code = exists ? await issue(input.email, 'reset', null) : null;
    res.status(202).json(showDemoCodes ? {
      message: code ? 'Use this simulated reset code. No email was sent.' : 'No account with that email exists in this browser.',
      demoCode: code,
    } : { message: 'If the account exists, its reset code appears in the local server terminal.' });
  });
  router.post('/reset-password', async (req, res) => {
    const input = z.object({ email, code: codeInput, password }).parse(req.body);
    const hash = await hashPassword(input.password);
    await consume(input.email, 'reset', input.code, (tx) =>
      tx.query('UPDATE users SET password=$1,token_version=token_version+1 WHERE email=$2', [hash, input.email]));
    res.json({ message: 'Password updated. Sign in with your new password.' });
  });
  return router;
}

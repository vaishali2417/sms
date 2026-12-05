import { createHmac, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import jwt from 'jsonwebtoken';

const derive = promisify(scrypt);

export async function hashPassword(value) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${(await derive(value, salt, 64)).toString('hex')}`;
}

export async function verifyPassword(value, hash) {
  const [salt, digest] = hash.split(':');
  return timingSafeEqual(await derive(value, salt, 64), Buffer.from(digest, 'hex'));
}

export function issueToken(user, secret) {
  return jwt.sign({ version: user.token_version }, secret, { subject: String(user.id), expiresIn: '8h', algorithm: 'HS256' });
}

export function verifyToken(token, secret) {
  try {
    return jwt.verify(token, secret, { algorithms: ['HS256'] });
  } catch (error) {
    if (!(error instanceof jwt.JsonWebTokenError)) throw error;
    return null;
  }
}

export const randomCode = () => String(randomInt(0, 1000000)).padStart(6, '0');
export const codeDigest = (secret, value) => createHmac('sha256', secret).update(value).digest('hex');
export const equalDigests = (left, right) => timingSafeEqual(Buffer.from(left), Buffer.from(right));

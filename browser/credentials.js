const sessionKey = 'bloom.browser.credentials';
const encoder = new TextEncoder();
const hex = (bytes) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

async function derive(value, salt) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(value), 'PBKDF2', false, ['deriveBits']);
  return hex(new Uint8Array(await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt: encoder.encode(salt),
  }, key, 256)));
}

export async function hashPassword(value) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  return `${salt}:${await derive(value, salt)}`;
}

export async function verifyPassword(value, hash) {
  const [salt, digest] = hash.split(':');
  return equalDigests(await derive(value, salt), digest);
}

export function issueToken(user) {
  const token = crypto.randomUUID();
  sessionStorage.setItem(sessionKey, [token, user.id, user.token_version, Date.now() + 8 * 3600000].join(':'));
  return token;
}

export function verifyToken(token) {
  const [stored, sub, version, expires] = (sessionStorage.getItem(sessionKey) ?? '').split(':');
  if (!token || token !== stored || !/^\d+$/.test(sub) || !/^\d+$/.test(version) || !(Number(expires) > Date.now())) return null;
  return { sub, version: Number(version) };
}

export const randomCode = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');

export async function codeDigest(secret, value) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(value))));
}

export function equalDigests(left, right) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let i = 0; i < left.length; i++) difference |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return difference === 0;
}

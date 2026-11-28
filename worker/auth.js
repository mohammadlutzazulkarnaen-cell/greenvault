import { newId, nowIso } from './http.js';

const encoder = new TextEncoder();
const COOKIE_NAME = 'gv_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7;
// Cloudflare Workers WebCrypto rejects PBKDF2 iteration counts above 100000.
const PBKDF2_ITERATIONS = 100000;

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function fromBase64(value) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function sha256Hex(value) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function derive(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: fromBase64(salt), iterations, hash: 'SHA-256' },
    key,
    256,
  );
  return toBase64(bits);
}

export async function hashPassword(password) {
  const salt = toBase64(crypto.getRandomValues(new Uint8Array(16)));
  const iterations = PBKDF2_ITERATIONS;
  const hash = await derive(password, salt, iterations);
  return { hash, salt, iterations };
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verifyPassword(password, row) {
  const candidate = await derive(password, row.password_salt, row.password_iterations);
  return safeEqual(candidate, row.password_hash);
}

function readCookie(request, name) {
  const header = request.headers.get('cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) return decodeURIComponent(part.slice(index + 1).trim());
  }
  return null;
}

function cookie(value, maxAge, secure) {
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

function isSecure(request) {
  return new URL(request.url).protocol === 'https:';
}

export async function createSession(request, env, profileId) {
  const token = toBase64(crypto.getRandomValues(new Uint8Array(32))).replace(/[^a-zA-Z0-9]/g, '');
  const tokenHash = await sha256Hex(token);
  const createdAt = nowIso();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  await env.DB.prepare(
    'INSERT INTO sessions (id, profile_id, token_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?)',
  )
    .bind(newId('ses'), profileId, tokenHash, createdAt, expiresAt)
    .run();
  return cookie(token, Math.floor(SESSION_TTL_MS / 1000), isSecure(request));
}

export function clearSessionCookie(request) {
  return cookie('', 0, isSecure(request));
}

export async function getSessionUser(request, env) {
  const token = readCookie(request, COOKIE_NAME);
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  const row = await env.DB.prepare(
    `SELECT p.id, p.email, p.display_name, s.expires_at
       FROM sessions s JOIN profiles p ON p.id = s.profile_id
      WHERE s.token_hash = ? AND s.expires_at > ?`,
  )
    .bind(tokenHash, nowIso())
    .first();
  if (!row) return null;
  return { id: row.id, email: row.email, displayName: row.display_name };
}

export async function destroySession(request, env) {
  const token = readCookie(request, COOKIE_NAME);
  if (!token) return;
  const tokenHash = await sha256Hex(token);
  await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
}

export function redirectToLogin() {
  return new Response('Unauthorized', { status: 401 });
}

import { hashPassword } from './auth.js';
import { newId, nowIso } from './http.js';

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS profiles (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL DEFAULT 'Owner', password_hash TEXT NOT NULL, password_salt TEXT NOT NULL, password_iterations INTEGER NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, profile_id TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL, expires_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS photos (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, filename TEXT NOT NULL, format TEXT NOT NULL, mime_type TEXT NOT NULL, size_bytes INTEGER NOT NULL DEFAULT 0, width INTEGER, height INTEGER, storage_key TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE (owner_id, filename))`,
  `CREATE TABLE IF NOT EXISTS photo_metadata (photo_id TEXT PRIMARY KEY, original_name TEXT NOT NULL, storage_location TEXT NOT NULL, checksum TEXT, uploaded_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS albums (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, name TEXT NOT NULL, slug TEXT NOT NULL, description TEXT, cover_photo_id TEXT, created_at TEXT NOT NULL, UNIQUE (owner_id, slug))`,
  `CREATE TABLE IF NOT EXISTS album_photos (album_id TEXT NOT NULL, photo_id TEXT NOT NULL, added_at TEXT NOT NULL, PRIMARY KEY (album_id, photo_id))`,
  `CREATE TABLE IF NOT EXISTS videos (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, filename TEXT NOT NULL, format TEXT NOT NULL, mime_type TEXT NOT NULL, size_bytes INTEGER NOT NULL DEFAULT 0, duration_ms INTEGER, width INTEGER, height INTEGER, thumbnail_key TEXT, storage_key TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE (owner_id, filename))`,
  `CREATE TABLE IF NOT EXISTS video_metadata (video_id TEXT PRIMARY KEY, original_name TEXT NOT NULL, storage_location TEXT NOT NULL, checksum TEXT, uploaded_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_photos_owner_created ON photos (owner_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_photos_owner_name ON photos (owner_id, filename)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions (token_hash)`,
  `CREATE INDEX IF NOT EXISTS idx_album_photos_photo ON album_photos (photo_id)`,
  `CREATE INDEX IF NOT EXISTS idx_videos_owner_created ON videos (owner_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_videos_owner_name ON videos (owner_id, filename)`,
];

let bootstrap = null;

async function seedOwner(env) {
  const existing = await env.DB.prepare('SELECT id FROM profiles LIMIT 1').first();
  if (existing) return;
  const email = (env.OWNER_EMAIL || '').trim().toLowerCase();
  const password = env.OWNER_PASSWORD || '';
  if (!email || !password) {
    console.warn('[greenvault] OWNER_EMAIL / OWNER_PASSWORD not set; owner account not seeded.');
    return;
  }
  const { hash, salt, iterations } = await hashPassword(password);
  await env.DB.prepare(
    `INSERT INTO profiles (id, email, display_name, password_hash, password_salt, password_iterations, created_at)
     VALUES (?, ?, 'Owner', ?, ?, ?, ?)`,
  )
    .bind(newId('owner'), email, hash, salt, iterations, nowIso())
    .run();
  console.log('[greenvault] owner profile seeded.');
}

export async function ensureDatabase(env) {
  if (!bootstrap) {
    bootstrap = (async () => {
      await env.DB.batch(SCHEMA_STATEMENTS.map((sql) => env.DB.prepare(sql)));
      await seedOwner(env);
    })().catch((err) => {
      bootstrap = null;
      throw err;
    });
  }
  return bootstrap;
}

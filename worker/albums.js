import { error, json, newId, nowIso, readJson } from './http.js';
import { sanitizeFilename, serializePhoto } from './photos.js';

function slugify(name) {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 60);
}

function sanitizeAlbumName(input) {
  return sanitizeFilename(input).replace(/\s+/g, ' ').trim().slice(0, 60);
}

async function albumWithCounts(env, user, albumIds) {
  if (!albumIds.length) return new Map();
  const placeholders = albumIds.map(() => '?').join(',');
  const { results } = await env.DB.prepare(
    `SELECT album_id, COUNT(*) AS count FROM album_photos WHERE album_id IN (${placeholders}) GROUP BY album_id`,
  )
    .bind(...albumIds)
    .all();
  return new Map((results || []).map((row) => [row.album_id, row.count]));
}

async function resolveCover(env, user, album) {
  if (album.cover_photo_id) {
    const cover = await env.DB.prepare('SELECT id, filename FROM photos WHERE id = ? AND owner_id = ?')
      .bind(album.cover_photo_id, user.id)
      .first();
    if (cover) return cover;
  }
  const latest = await env.DB.prepare(
    `SELECT p.id, p.filename FROM photos p JOIN album_photos ap ON ap.photo_id = p.id
      WHERE ap.album_id = ? AND p.owner_id = ? ORDER BY ap.added_at DESC LIMIT 1`,
  )
    .bind(album.id, user.id)
    .first();
  return latest || null;
}

export async function listAlbums(request, env, user) {
  const { results } = await env.DB.prepare(
    'SELECT * FROM albums WHERE owner_id = ? ORDER BY name COLLATE NOCASE ASC',
  )
    .bind(user.id)
    .all();
  const albums = results || [];
  const counts = await albumWithCounts(env, user, albums.map((album) => album.id));
  const payload = [];
  for (const album of albums) {
    const cover = await resolveCover(env, user, album);
    payload.push({
      id: album.id,
      name: album.name,
      slug: album.slug,
      description: album.description || '',
      createdAt: album.created_at,
      photoCount: counts.get(album.id) || 0,
      coverPhotoId: cover?.id ?? null,
      coverPhotoName: cover?.filename ?? null,
    });
  }
  return json({ albums: payload, total: payload.length });
}

export async function getAlbum(request, env, user, idOrSlug) {
  const album = await env.DB.prepare('SELECT * FROM albums WHERE owner_id = ? AND (id = ? OR slug = ?)')
    .bind(user.id, idOrSlug, slugify(idOrSlug))
    .first();
  if (!album) return error(404, 'album_not_found', 'Album not found.');
  const { results } = await env.DB.prepare(
    `SELECT p.* FROM photos p JOIN album_photos ap ON ap.photo_id = p.id
      WHERE ap.album_id = ? AND p.owner_id = ? ORDER BY ap.added_at DESC`,
  )
    .bind(album.id, user.id)
    .all();
  const cover = await resolveCover(env, user, album);
  const photos = (results || []).map(serializePhoto);
  return json({
    album: {
      id: album.id,
      name: album.name,
      slug: album.slug,
      description: album.description || '',
      createdAt: album.created_at,
      photoCount: photos.length,
      coverPhotoId: cover?.id ?? null,
      coverPhotoName: cover?.filename ?? null,
    },
    photos,
  });
}

export async function createAlbum(request, env, user) {
  const body = await readJson(request);
  const name = sanitizeAlbumName(body.name);
  if (!name) return error(400, 'missing_album_name', 'Missing album name.');
  const slug = slugify(name) || `album-${Date.now()}`;
  const existing = await env.DB.prepare('SELECT id FROM albums WHERE owner_id = ? AND (slug = ? OR name = ? COLLATE NOCASE)')
    .bind(user.id, slug, name)
    .first();
  if (existing) return error(409, 'album_exists', 'Album already exists.');
  const id = newId('al');
  await env.DB.prepare(
    'INSERT INTO albums (id, owner_id, name, slug, description, cover_photo_id, created_at) VALUES (?, ?, ?, ?, ?, NULL, ?)',
  )
    .bind(id, user.id, name, slug, (body.description || '').slice(0, 200), nowIso())
    .run();
  return json({ album: { id, name, slug, description: body.description || '', photoCount: 0, createdAt: nowIso() } }, { status: 201 });
}

export async function renameAlbum(request, env, user, id) {
  const body = await readJson(request);
  const name = sanitizeAlbumName(body.name);
  if (!name) return error(400, 'missing_album_name', 'Missing album name.');
  const album = await env.DB.prepare('SELECT * FROM albums WHERE id = ? AND owner_id = ?').bind(id, user.id).first();
  if (!album) return error(404, 'album_not_found', 'Album not found.');
  const slug = slugify(name) || `album-${Date.now()}`;
  const clash = await env.DB.prepare(
    'SELECT id FROM albums WHERE owner_id = ? AND (slug = ? OR name = ? COLLATE NOCASE) AND id <> ?',
  )
    .bind(user.id, slug, name, id)
    .first();
  if (clash) return error(409, 'album_exists', 'An album with that name already exists.');
  await env.DB.prepare('UPDATE albums SET name = ?, slug = ?, description = COALESCE(?, description) WHERE id = ? AND owner_id = ?')
    .bind(name, slug, body.description ?? null, id, user.id)
    .run();
  return json({ album: { ...album, name, slug } });
}

export async function deleteAlbum(request, env, user, id) {
  const album = await env.DB.prepare('SELECT * FROM albums WHERE id = ? AND owner_id = ?').bind(id, user.id).first();
  if (!album) return error(404, 'album_not_found', 'Album not found.');
  await env.DB.batch([
    env.DB.prepare('DELETE FROM album_photos WHERE album_id = ?').bind(album.id),
    env.DB.prepare('DELETE FROM albums WHERE id = ? AND owner_id = ?').bind(album.id, user.id),
  ]);
  return json({ removed: album.name });
}

export async function addPhotoToAlbum(request, env, user, albumId) {
  const body = await readJson(request);
  const album = await env.DB.prepare('SELECT * FROM albums WHERE id = ? AND owner_id = ?').bind(albumId, user.id).first();
  if (!album) return error(404, 'album_not_found', 'Album not found.');
  const photo = await env.DB.prepare('SELECT * FROM photos WHERE id = ? AND owner_id = ?')
    .bind(body.photoId, user.id)
    .first();
  if (!photo) return error(404, 'photo_not_found', 'Photo not found.');
  const already = await env.DB.prepare('SELECT 1 AS ok FROM album_photos WHERE album_id = ? AND photo_id = ?')
    .bind(album.id, photo.id)
    .first();
  if (already) return json({ added: false, album: album.name, photo: photo.filename });
  await env.DB.prepare('INSERT INTO album_photos (album_id, photo_id, added_at) VALUES (?, ?, ?)')
    .bind(album.id, photo.id, nowIso())
    .run();
  return json({ added: true, album: album.name, photo: photo.filename });
}

export async function removePhotoFromAlbum(request, env, user, albumId, photoId) {
  const album = await env.DB.prepare('SELECT * FROM albums WHERE id = ? AND owner_id = ?').bind(albumId, user.id).first();
  if (!album) return error(404, 'album_not_found', 'Album not found.');
  const photo = await env.DB.prepare('SELECT * FROM photos WHERE id = ? AND owner_id = ?').bind(photoId, user.id).first();
  if (!photo) return error(404, 'photo_not_found', 'Photo not found.');
  await env.DB.prepare('DELETE FROM album_photos WHERE album_id = ? AND photo_id = ?').bind(album.id, photo.id).run();
  return json({ removed: true, album: album.name, photo: photo.filename });
}

export async function findAlbumByPhoto(env, user, filename) {
  return env.DB.prepare('SELECT id, name FROM albums WHERE owner_id = ? AND (name = ? COLLATE NOCASE OR slug = ?)')
    .bind(user.id, filename, slugify(filename))
    .first();
}

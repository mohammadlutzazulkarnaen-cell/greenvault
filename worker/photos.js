import { error, json, newId, nowIso, readJson } from './http.js';

const DEFAULT_MAX_UPLOAD = 25 * 1024 * 1024;

export function serializePhoto(row) {
  return {
    id: row.id,
    filename: row.filename,
    format: row.format,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    width: row.width ?? null,
    height: row.height ?? null,
    createdAt: row.created_at,
    storageKey: row.storage_key,
    fileUrl: `/api/photos/${row.id}/file`,
    downloadUrl: `/api/photos/${row.id}/download`,
  };
}

function escapeLike(value) {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`);
}

function clampInt(value, min, max, fallback) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(parsed, min), max);
}

export function sanitizeFilename(input) {
  const base = String(input || '')
    .replace(/[\\/]/g, '-')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!base) return '';
  return base.slice(0, 120);
}

function sniffFormat(bytes) {
  const b = new Uint8Array(bytes);
  const ascii = (offset, length) => String.fromCharCode(...b.slice(offset, offset + length));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { format: 'jpg', mime: 'image/jpeg' };
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { format: 'png', mime: 'image/png' };
  if (ascii(0, 4) === 'GIF8') return { format: 'gif', mime: 'image/gif' };
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return { format: 'webp', mime: 'image/webp' };
  if (ascii(4, 4) === 'ftyp') {
    const brand = ascii(8, 4).toLowerCase();
    if (['heic', 'heix', 'heif', 'mif1', 'msf1'].includes(brand)) return { format: 'heic', mime: 'image/heic' };
  }
  return null;
}

async function findPhotoById(env, user, id) {
  return env.DB.prepare('SELECT * FROM photos WHERE id = ? AND owner_id = ?').bind(id, user.id).first();
}

async function findPhotoByName(env, user, name) {
  return env.DB.prepare('SELECT * FROM photos WHERE owner_id = ? AND filename = ? COLLATE NOCASE')
    .bind(user.id, name)
    .first();
}

export async function listPhotos(request, env, url, user) {
  const q = (url.searchParams.get('q') || '').trim();
  const limit = clampInt(url.searchParams.get('limit'), 1, 60, 12);
  const offset = clampInt(url.searchParams.get('offset'), 0, 100000, 0);
  const sort = url.searchParams.get('sort') || 'recent';
  const order = sort === 'oldest' ? 'created_at ASC' : sort === 'name' ? 'filename COLLATE NOCASE ASC' : 'created_at DESC';

  const filters = ['owner_id = ?'];
  const params = [user.id];
  if (q) {
    const like = `%${escapeLike(q)}%`;
    filters.push(`(filename LIKE ? ESCAPE '\\' OR format LIKE ? ESCAPE '\\')`);
    params.push(like, like);
  }
  const where = filters.join(' AND ');

  const total = await env.DB.prepare(`SELECT COUNT(*) AS count FROM photos WHERE ${where}`)
    .bind(...params)
    .first();
  const { results } = await env.DB.prepare(
    `SELECT * FROM photos WHERE ${where} ORDER BY ${order} LIMIT ? OFFSET ?`,
  )
    .bind(...params, limit, offset)
    .all();

  return json({
    photos: (results || []).map(serializePhoto),
    total: total?.count ?? 0,
    limit,
    offset,
    query: q,
    sort,
  });
}

export async function getPhoto(request, env, user, id) {
  const row = await findPhotoById(env, user, id);
  if (!row) return error(404, 'photo_not_found', 'Photo not found.');
  const metadata = await env.DB.prepare('SELECT * FROM photo_metadata WHERE photo_id = ?').bind(row.id).first();
  const { results } = await env.DB.prepare(
    `SELECT a.id, a.name FROM albums a JOIN album_photos ap ON ap.album_id = a.id
      WHERE ap.photo_id = ? AND a.owner_id = ? ORDER BY a.name COLLATE NOCASE`,
  )
    .bind(row.id, user.id)
    .all();
  return json({
    photo: {
      ...serializePhoto(row),
      checksum: metadata?.checksum ?? null,
      originalName: metadata?.original_name ?? row.filename,
      storageLocation: metadata?.storage_location ?? 'r2://greenvault-media',
    },
    albums: results || [],
  });
}

function contentDisposition(kind, filename) {
  const ascii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

async function streamPhoto(env, user, id, disposition) {
  const row = await findPhotoById(env, user, id);
  if (!row) return error(404, 'photo_not_found', 'Photo not found.');
  const object = await env.FILES.get(row.storage_key);
  if (!object) return error(404, 'file_missing', 'Photo file is missing from storage.');
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('content-type', row.mime_type);
  headers.set('cache-control', 'private, max-age=3600');
  headers.set('etag', object.httpEtag);
  headers.set('content-disposition', contentDisposition(disposition, row.filename));
  headers.set('x-content-type-options', 'nosniff');
  return new Response(object.body, { headers });
}

export async function servePhoto(request, env, user, id) {
  return streamPhoto(env, user, id, 'inline');
}

export async function downloadPhoto(request, env, user, id) {
  return streamPhoto(env, user, id, 'attachment');
}

export async function renamePhoto(request, env, user, id) {
  const body = await readJson(request);
  const filename = sanitizeFilename(body.filename);
  if (!filename) return error(400, 'missing_filename', 'Missing filename.');
  const row = await findPhotoById(env, user, id);
  if (!row) return error(404, 'photo_not_found', 'Photo not found.');
  const clash = await env.DB.prepare(
    'SELECT id FROM photos WHERE owner_id = ? AND filename = ? COLLATE NOCASE AND id <> ?',
  )
    .bind(user.id, filename, id)
    .first();
  if (clash) return error(409, 'filename_taken', 'A photo with that name already exists.');
  await env.DB.prepare('UPDATE photos SET filename = ? WHERE id = ? AND owner_id = ?')
    .bind(filename, id, user.id)
    .run();
  const updated = await findPhotoById(env, user, id);
  return json({ photo: serializePhoto(updated) });
}

async function deletePhotoRecords(env, user, ids) {
  let removed = 0;
  for (const id of ids) {
    const row = await findPhotoById(env, user, id);
    if (!row) continue;
    await env.DB.batch([
      env.DB.prepare('DELETE FROM album_photos WHERE photo_id = ?').bind(id),
      env.DB.prepare('DELETE FROM photo_metadata WHERE photo_id = ?').bind(id),
      env.DB.prepare('UPDATE albums SET cover_photo_id = NULL WHERE cover_photo_id = ? AND owner_id = ?').bind(id, user.id),
      env.DB.prepare('DELETE FROM photos WHERE id = ? AND owner_id = ?').bind(id, user.id),
    ]);
    try {
      await env.FILES.delete(row.storage_key);
    } catch (err) {
      console.error('[greenvault] r2 delete failed', row.storage_key, err);
    }
    removed += 1;
  }
  return removed;
}

export async function deletePhoto(request, env, user, id) {
  const removed = await deletePhotoRecords(env, user, [id]);
  if (!removed) return error(404, 'photo_not_found', 'Photo not found.');
  return json({ removed });
}

export async function deleteManyPhotos(request, env, user) {
  const body = await readJson(request);
  const ids = Array.isArray(body.ids) ? body.ids.filter((value) => typeof value === 'string') : [];
  if (!ids.length) return error(400, 'missing_selection', 'No photos selected.');
  const removed = await deletePhotoRecords(env, user, ids.slice(0, 200));
  return json({ removed });
}

export async function uploadPhotos(request, env, user) {
  const maxBytes = Number.parseInt(env.MAX_UPLOAD_BYTES || '', 10) || DEFAULT_MAX_UPLOAD;
  let form;
  try {
    form = await request.formData();
  } catch {
    return error(400, 'invalid_form', 'Upload payload could not be parsed.');
  }

  const entries = form.getAll('files').filter((entry) => typeof entry !== 'string');
  if (!entries.length) return error(400, 'no_files', 'No files received.');

  let meta = [];
  try {
    meta = JSON.parse(form.get('meta') || '[]');
    if (!Array.isArray(meta)) meta = [];
  } catch {
    meta = [];
  }

  const uploaded = [];
  const failed = [];

  for (let index = 0; index < entries.length; index += 1) {
    const file = entries[index];
    const originalName = sanitizeFilename(file.name || `photo-${index + 1}`);
    try {
      if (file.size > maxBytes) {
        failed.push({ name: originalName, reason: `File exceeds ${(maxBytes / (1024 * 1024)).toFixed(0)} MB limit.` });
        continue;
      }
      const buffer = await file.arrayBuffer();
      const sniffed = sniffFormat(buffer);
      if (!sniffed) {
        failed.push({ name: originalName, reason: 'Unsupported format. Use JPG, PNG, WEBP, GIF or HEIC.' });
        continue;
      }

      let filename = originalName;
      const hasExtension = /\.[a-z0-9]{2,5}$/i.test(filename);
      if (!hasExtension) filename = `${filename}.${sniffed.format}`;

      let suffix = 1;
      while (
        await env.DB.prepare('SELECT id FROM photos WHERE owner_id = ? AND filename = ? COLLATE NOCASE')
          .bind(user.id, filename)
          .first()
      ) {
        suffix += 1;
        filename = hasExtension
          ? filename.replace(/(\.[a-z0-9]{2,5})$/i, `-${suffix}$1`)
          : `${originalName}-${suffix}.${sniffed.format}`;
      }

      const id = newId('ph');
      const storageKey = `photos/${user.id}/${crypto.randomUUID()}.${sniffed.format}`;
      await env.FILES.put(storageKey, buffer, {
        httpMetadata: { contentType: sniffed.mime, cacheControl: 'private, max-age=31536000, immutable' },
      });

      const dims = meta[index] || {};
      const width = Number.isFinite(dims.width) && dims.width > 0 ? Math.round(dims.width) : null;
      const height = Number.isFinite(dims.height) && dims.height > 0 ? Math.round(dims.height) : null;
      const createdAt = nowIso();
      const digest = await crypto.subtle.digest('SHA-256', buffer);
      const checksum = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');

      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO photos (id, owner_id, filename, format, mime_type, size_bytes, width, height, storage_key, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(id, user.id, filename, sniffed.format, sniffed.mime, buffer.byteLength, width, height, storageKey, createdAt),
        env.DB.prepare(
          `INSERT INTO photo_metadata (photo_id, original_name, storage_location, checksum, uploaded_at)
           VALUES (?, ?, ?, ?, ?)`,
        ).bind(id, originalName, `r2://greenvault-media/${storageKey}`, checksum, createdAt),
      ]);

      const row = await findPhotoById(env, user, id);
      uploaded.push(serializePhoto(row));
    } catch (err) {
      console.error('[greenvault] upload failed', originalName, err);
      failed.push({ name: originalName, reason: 'Upload failed. Please try again.' });
    }
  }

  return json({ uploaded, failed }, { status: uploaded.length ? 200 : 400 });
}

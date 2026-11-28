import { error, json, newId, nowIso, readJson } from './http.js';
import { sanitizeFilename } from './photos.js';

const DEFAULT_MAX_VIDEO_BYTES = 100 * 1024 * 1024;
const THUMBNAIL_MAX_BYTES = 2 * 1024 * 1024;

export function serializeVideo(row) {
  return {
    id: row.id,
    filename: row.filename,
    format: row.format,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    durationMs: row.duration_ms ?? null,
    width: row.width ?? null,
    height: row.height ?? null,
    createdAt: row.created_at,
    storageKey: row.storage_key,
    hasThumbnail: Boolean(row.thumbnail_key),
    fileUrl: `/api/videos/${row.id}/file`,
    downloadUrl: `/api/videos/${row.id}/download`,
    thumbnailUrl: row.thumbnail_key ? `/api/videos/${row.id}/thumbnail` : null,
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

function ascii(bytes, offset, length) {
  return String.fromCharCode(...bytes.slice(offset, offset + length));
}

function sniffVideoFormat(buffer) {
  const head = new Uint8Array(buffer.slice(0, 256));
  if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) {
    const marker = ascii(head, 0, 256).toLowerCase();
    return marker.includes('webm')
      ? { format: 'webm', mime: 'video/webm' }
      : { format: 'mkv', mime: 'video/x-matroska' };
  }
  if (ascii(head, 4, 4) === 'ftyp') {
    const brand = ascii(head, 8, 4).toLowerCase();
    if (brand.startsWith('qt')) return { format: 'mov', mime: 'video/quicktime' };
    return { format: 'mp4', mime: 'video/mp4' };
  }
  return null;
}

function isJpeg(buffer) {
  const bytes = new Uint8Array(buffer.slice(0, 3));
  return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

async function findVideoById(env, user, id) {
  return env.DB.prepare('SELECT * FROM videos WHERE id = ? AND owner_id = ?').bind(id, user.id).first();
}

async function findVideoByName(env, user, name) {
  return env.DB.prepare('SELECT * FROM videos WHERE owner_id = ? AND filename = ? COLLATE NOCASE')
    .bind(user.id, name)
    .first();
}

export async function listVideos(request, env, url, user) {
  const q = (url.searchParams.get('q') || '').trim();
  const limit = clampInt(url.searchParams.get('limit'), 1, 40, 9);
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

  const total = await env.DB.prepare(`SELECT COUNT(*) AS count FROM videos WHERE ${where}`)
    .bind(...params)
    .first();
  const { results } = await env.DB.prepare(
    `SELECT * FROM videos WHERE ${where} ORDER BY ${order} LIMIT ? OFFSET ?`,
  )
    .bind(...params, limit, offset)
    .all();

  return json({
    videos: (results || []).map(serializeVideo),
    total: total?.count ?? 0,
    limit,
    offset,
    query: q,
    sort,
  });
}

export async function getVideo(request, env, user, id) {
  const row = await findVideoById(env, user, id);
  if (!row) return error(404, 'video_not_found', 'Video not found.');
  const metadata = await env.DB.prepare('SELECT * FROM video_metadata WHERE video_id = ?').bind(row.id).first();
  return json({
    video: {
      ...serializeVideo(row),
      checksum: metadata?.checksum ?? null,
      originalName: metadata?.original_name ?? row.filename,
      storageLocation: metadata?.storage_location ?? 'r2://greenvault-media',
    },
  });
}

function contentDisposition(kind, filename) {
  const asciiName = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `${kind}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

function parseRange(header, size) {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;
  let start = match[1] === '' ? null : Number.parseInt(match[1], 10);
  let end = match[2] === '' ? null : Number.parseInt(match[2], 10);
  if (start === null && end === null) return null;
  if (start === null) {
    start = Math.max(size - end, 0);
    end = size - 1;
  } else if (end === null || end >= size) {
    end = size - 1;
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end) return null;
  return { start, end };
}

async function streamVideo(request, env, user, id, disposition) {
  const row = await findVideoById(env, user, id);
  if (!row) return error(404, 'video_not_found', 'Video not found.');

  const headers = new Headers();
  headers.set('content-type', row.mime_type);
  headers.set('accept-ranges', 'bytes');
  headers.set('cache-control', 'private, max-age=3600');
  headers.set('content-disposition', contentDisposition(disposition, row.filename));
  headers.set('x-content-type-options', 'nosniff');

  const range = parseRange(request.headers.get('range'), row.size_bytes);
  const object = await env.FILES.get(
    row.storage_key,
    range ? { range: { offset: range.start, length: range.end - range.start + 1 } } : undefined,
  );
  if (!object) return error(404, 'video_missing', 'Video file is missing from storage.');

  if (range) {
    headers.set('content-range', `bytes ${range.start}-${range.end}/${row.size_bytes}`);
    headers.set('content-length', String(range.end - range.start + 1));
    return new Response(object.body, { status: 206, headers });
  }

  headers.set('content-length', String(row.size_bytes));
  headers.set('etag', object.httpEtag);
  return new Response(object.body, { headers });
}

export async function serveVideo(request, env, user, id) {
  return streamVideo(request, env, user, id, 'inline');
}

export async function downloadVideo(request, env, user, id) {
  return streamVideo(request, env, user, id, 'attachment');
}

export async function serveVideoThumbnail(request, env, user, id) {
  const row = await findVideoById(env, user, id);
  if (!row || !row.thumbnail_key) return error(404, 'thumbnail_not_found', 'Thumbnail not available.');
  const object = await env.FILES.get(row.thumbnail_key);
  if (!object) return error(404, 'thumbnail_not_found', 'Thumbnail not available.');
  const headers = new Headers();
  headers.set('content-type', 'image/jpeg');
  headers.set('cache-control', 'private, max-age=86400');
  headers.set('etag', object.httpEtag);
  headers.set('x-content-type-options', 'nosniff');
  return new Response(object.body, { headers });
}

export async function deleteVideo(request, env, user, id) {
  const row = await findVideoById(env, user, id);
  if (!row) return error(404, 'video_not_found', 'Video not found.');
  await env.DB.batch([
    env.DB.prepare('DELETE FROM video_metadata WHERE video_id = ?').bind(row.id),
    env.DB.prepare('DELETE FROM videos WHERE id = ? AND owner_id = ?').bind(row.id, user.id),
  ]);
  for (const key of [row.storage_key, row.thumbnail_key]) {
    if (!key) continue;
    try {
      await env.FILES.delete(key);
    } catch (err) {
      console.error('[greenvault] r2 delete failed', key, err);
    }
  }
  return json({ removed: 1, video: { id: row.id, filename: row.filename } });
}

async function uniqueFilename(env, user, originalName, format) {
  let filename = originalName;
  const hasExtension = /\.[a-z0-9]{2,5}$/i.test(filename);
  if (!hasExtension) filename = `${filename}.${format}`;
  let suffix = 1;
  while (
    await env.DB.prepare('SELECT id FROM videos WHERE owner_id = ? AND filename = ? COLLATE NOCASE')
      .bind(user.id, filename)
      .first()
  ) {
    suffix += 1;
    filename = hasExtension
      ? filename.replace(/(\.[a-z0-9]{2,5})$/i, `-${suffix}$1`)
      : `${originalName}-${suffix}.${format}`;
  }
  return filename;
}

export async function uploadVideos(request, env, user) {
  const maxBytes = Number.parseInt(env.MAX_VIDEO_UPLOAD_BYTES || '', 10) || DEFAULT_MAX_VIDEO_BYTES;
  let form;
  try {
    form = await request.formData();
  } catch {
    return error(400, 'invalid_form', 'Upload payload could not be parsed.');
  }

  const entries = form.getAll('files').filter((entry) => typeof entry !== 'string');
  if (!entries.length) return error(400, 'no_files', 'No files received.');

  const thumbnails = new Map();
  for (const entry of form.getAll('thumbnails')) {
    if (typeof entry === 'string') continue;
    const match = /^thumb-(\d+)\./i.exec(entry.name || '');
    if (match) thumbnails.set(Number.parseInt(match[1], 10), entry);
  }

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
    const originalName = sanitizeFilename(file.name || `video-${index + 1}`);
    try {
      if (file.size > maxBytes) {
        failed.push({
          name: originalName,
          code: 'too_large',
          reason: 'Video exceeds the maximum file size.',
          detail: `Maximum allowed size: ${(maxBytes / (1024 * 1024)).toFixed(0)} MB.`,
        });
        continue;
      }
      const buffer = await file.arrayBuffer();
      const sniffed = sniffVideoFormat(buffer);
      if (!sniffed) {
        failed.push({
          name: originalName,
          code: 'unsupported_format',
          reason: 'Unsupported video format.',
          detail: 'Use MP4, MOV, WEBM or MKV.',
        });
        continue;
      }

      const filename = await uniqueFilename(env, user, originalName, sniffed.format);
      const id = newId('vd');
      const storageKey = `videos/${user.id}/${crypto.randomUUID()}.${sniffed.format}`;
      await env.FILES.put(storageKey, buffer, {
        httpMetadata: { contentType: sniffed.mime, cacheControl: 'private, max-age=31536000, immutable' },
      });

      let thumbnailKey = null;
      const thumb = thumbnails.get(index);
      if (thumb && thumb.size > 0 && thumb.size <= THUMBNAIL_MAX_BYTES) {
        try {
          const thumbBuffer = await thumb.arrayBuffer();
          if (isJpeg(thumbBuffer)) {
            thumbnailKey = `videos/${user.id}/thumbs/${crypto.randomUUID()}.jpg`;
            await env.FILES.put(thumbnailKey, thumbBuffer, {
              httpMetadata: { contentType: 'image/jpeg', cacheControl: 'private, max-age=31536000, immutable' },
            });
          }
        } catch (err) {
          console.error('[greenvault] thumbnail store failed', err);
        }
      }

      const info = meta[index] || {};
      const durationMs = Number.isFinite(info.durationMs) && info.durationMs > 0 ? Math.round(info.durationMs) : null;
      const width = Number.isFinite(info.width) && info.width > 0 ? Math.round(info.width) : null;
      const height = Number.isFinite(info.height) && info.height > 0 ? Math.round(info.height) : null;
      const createdAt = nowIso();
      const digest = await crypto.subtle.digest('SHA-256', buffer);
      const checksum = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');

      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO videos (id, owner_id, filename, format, mime_type, size_bytes, duration_ms, width, height, thumbnail_key, storage_key, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(
          id,
          user.id,
          filename,
          sniffed.format,
          sniffed.mime,
          buffer.byteLength,
          durationMs,
          width,
          height,
          thumbnailKey,
          storageKey,
          createdAt,
        ),
        env.DB.prepare(
          `INSERT INTO video_metadata (video_id, original_name, storage_location, checksum, uploaded_at)
           VALUES (?, ?, ?, ?, ?)`,
        ).bind(id, originalName, `r2://greenvault-media/${storageKey}`, checksum, createdAt),
      ]);

      const row = await findVideoById(env, user, id);
      uploaded.push(serializeVideo(row));
    } catch (err) {
      console.error('[greenvault] video upload failed', originalName, err);
      failed.push({ name: originalName, code: 'upload_failed', reason: 'Upload failed. Please try again.' });
    }
  }

  return json({ uploaded, failed }, { status: uploaded.length ? 200 : 400 });
}

export { findVideoByName };

import { json } from './http.js';

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** exponent;
  return `${value.toFixed(exponent === 0 ? 0 : 1)} ${units[exponent]}`;
}

async function formatBreakdown(env, user, table) {
  const { results } = await env.DB.prepare(
    `SELECT format, COUNT(*) AS count, COALESCE(SUM(size_bytes), 0) AS bytes
       FROM ${table} WHERE owner_id = ? GROUP BY format ORDER BY bytes DESC`,
  )
    .bind(user.id)
    .all();
  return (results || []).map((row) => ({
    format: row.format,
    count: row.count,
    bytes: row.bytes,
    size: formatBytes(row.bytes),
  }));
}

export async function storageReport(request, env, user, detailed) {
  const quota = Number.parseInt(env.STORAGE_QUOTA_BYTES || '', 10) || 5 * 1024 * 1024 * 1024;

  const photos = await env.DB.prepare(
    'SELECT COUNT(*) AS count, COALESCE(SUM(size_bytes), 0) AS bytes FROM photos WHERE owner_id = ?',
  )
    .bind(user.id)
    .first();
  const videos = await env.DB.prepare(
    'SELECT COUNT(*) AS count, COALESCE(SUM(size_bytes), 0) AS bytes FROM videos WHERE owner_id = ?',
  )
    .bind(user.id)
    .first();
  const albums = await env.DB.prepare('SELECT COUNT(*) AS albums FROM albums WHERE owner_id = ?')
    .bind(user.id)
    .first();

  const photoBytes = photos?.bytes ?? 0;
  const videoBytes = videos?.bytes ?? 0;
  const used = photoBytes + videoBytes;
  const percent = quota > 0 ? Math.min(100, (used / quota) * 100) : 0;

  const payload = {
    totalPhotos: photos?.count ?? 0,
    totalVideos: videos?.count ?? 0,
    totalAlbums: albums?.albums ?? 0,
    photoBytes,
    videoBytes,
    photoStorage: formatBytes(photoBytes),
    videoStorage: formatBytes(videoBytes),
    usedBytes: used,
    used: formatBytes(used),
    quotaBytes: quota,
    quota: formatBytes(quota),
    availableBytes: Math.max(quota - used, 0),
    available: formatBytes(Math.max(quota - used, 0)),
    percent: Number(percent.toFixed(2)),
    status: percent > 95 ? 'CRITICAL' : percent > 80 ? 'WARNING' : 'OPERATIONAL',
    checkedAt: new Date().toISOString(),
  };

  if (detailed) {
    payload.formats = await formatBreakdown(env, user, 'photos');
    payload.videoFormats = await formatBreakdown(env, user, 'videos');

    const largestPhoto = await env.DB.prepare(
      'SELECT filename, size_bytes FROM photos WHERE owner_id = ? ORDER BY size_bytes DESC LIMIT 1',
    )
      .bind(user.id)
      .first();
    const largestVideo = await env.DB.prepare(
      'SELECT filename, size_bytes FROM videos WHERE owner_id = ? ORDER BY size_bytes DESC LIMIT 1',
    )
      .bind(user.id)
      .first();
    const recentPhoto = await env.DB.prepare(
      'SELECT filename, created_at FROM photos WHERE owner_id = ? ORDER BY created_at DESC LIMIT 1',
    )
      .bind(user.id)
      .first();
    const recentVideo = await env.DB.prepare(
      'SELECT filename, created_at FROM videos WHERE owner_id = ? ORDER BY created_at DESC LIMIT 1',
    )
      .bind(user.id)
      .first();
    const orphanAlbums = await env.DB.prepare(
      `SELECT COUNT(*) AS count FROM albums a
        WHERE a.owner_id = ? AND NOT EXISTS (SELECT 1 FROM album_photos ap WHERE ap.album_id = a.id)`,
    )
      .bind(user.id)
      .first();

    payload.largest = largestPhoto ? { filename: largestPhoto.filename, size: formatBytes(largestPhoto.size_bytes) } : null;
    payload.largestVideo = largestVideo
      ? { filename: largestVideo.filename, size: formatBytes(largestVideo.size_bytes) }
      : null;
    payload.latest = recentPhoto ? { filename: recentPhoto.filename, createdAt: recentPhoto.created_at } : null;
    payload.latestVideo = recentVideo ? { filename: recentVideo.filename, createdAt: recentVideo.created_at } : null;
    payload.emptyAlbums = orphanAlbums?.count ?? 0;
    payload.backend = {
      database: 'Cloudflare D1 (SQLite)',
      media: 'Cloudflare R2 private bucket',
      access: 'Owner session required',
      videoStreaming: 'Private range requests (owner session)',
    };
  }

  return json({ storage: payload });
}

import { ensureDatabase } from './db.js';
import { clearSessionCookie, createSession, destroySession, getSessionUser, verifyPassword } from './auth.js';
import { error, json, nowIso, readJson } from './http.js';
import {
  deleteManyPhotos,
  deletePhoto,
  downloadPhoto,
  getPhoto,
  listPhotos,
  renamePhoto,
  servePhoto,
  uploadPhotos,
} from './photos.js';
import {
  addPhotoToAlbum,
  createAlbum,
  deleteAlbum,
  getAlbum,
  listAlbums,
  removePhotoFromAlbum,
  renameAlbum,
} from './albums.js';
import { storageReport } from './storage.js';
import { deleteVideo, downloadVideo, getVideo, listVideos, serveVideo, serveVideoThumbnail, uploadVideos } from './videos.js';

const VERSION = '1.0.0';

function isMutation(method) {
  return method !== 'GET' && method !== 'HEAD';
}

function sameOrigin(request, url) {
  if (!isMutation(request.method)) return true;
  const origin = request.headers.get('origin');
  if (!origin) return true;
  return origin === url.origin;
}

async function handleLogin(request, env) {
  const body = await readJson(request);
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  if (!email || !password) {
    return error(400, 'missing_credentials', 'Email and password are required.');
  }
  const profile = await env.DB.prepare('SELECT * FROM profiles WHERE email = ?').bind(email).first();
  if (!profile || !(await verifyPassword(password, profile))) {
    await new Promise((resolve) => setTimeout(resolve, 450));
    return error(401, 'invalid_credentials', 'Invalid credentials.');
  }
  const cookie = await createSession(request, env, profile.id);
  return json(
    { authenticated: true, owner: { email: profile.email, displayName: profile.display_name } },
    { headers: { 'set-cookie': cookie } },
  );
}

async function requireUser(request, env) {
  const user = await getSessionUser(request, env);
  if (!user) return { user: null, response: error(401, 'unauthorized', 'Unauthorized access.') };
  return { user };
}

async function routeApi(request, env, url) {
  const { pathname } = url;
  const method = request.method;
  const segments = pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);

  if (!sameOrigin(request, url)) {
    return error(403, 'forbidden_origin', 'Cross-origin request rejected.');
  }

  // Public endpoints
  if (segments[0] === 'auth' && segments[1] === 'login' && method === 'POST') {
    return handleLogin(request, env);
  }
  if (segments[0] === 'auth' && segments[1] === 'logout' && method === 'POST') {
    await destroySession(request, env);
    return json({ authenticated: false }, { headers: { 'set-cookie': clearSessionCookie(request) } });
  }
  if (segments[0] === 'auth' && segments[1] === 'session' && method === 'GET') {
    const user = await getSessionUser(request, env);
    return json({ authenticated: Boolean(user), owner: user || null, version: VERSION });
  }
  if (segments[0] === 'status' && method === 'GET') {
    const user = await getSessionUser(request, env);
    return json({
      online: true,
      version: VERSION,
      authenticated: Boolean(user),
      accessLevel: user ? 'OWNER' : 'GUEST',
      checkedAt: nowIso(),
    });
  }

  const { user, response } = await requireUser(request, env);
  if (!user) return response;

  if (segments[0] === 'photos') {
    if (segments.length === 1 && method === 'GET') return listPhotos(request, env, url, user);
    if (segments[1] === 'bulk-delete' && method === 'POST') return deleteManyPhotos(request, env, user);
    const id = segments[1];
    if (segments.length === 2 && id) {
      if (method === 'GET') return getPhoto(request, env, user, id);
      if (method === 'PATCH') return renamePhoto(request, env, user, id);
      if (method === 'DELETE') return deletePhoto(request, env, user, id);
    }
    if (segments.length === 3 && id) {
      if (segments[2] === 'file' && method === 'GET') return servePhoto(request, env, user, id);
      if (segments[2] === 'download' && method === 'GET') return downloadPhoto(request, env, user, id);
    }
  }

  if (segments[0] === 'upload' && segments.length === 1 && method === 'POST') return uploadPhotos(request, env, user);
  if (segments[0] === 'upload' && segments[1] === 'video' && segments.length === 2 && method === 'POST') {
    return uploadVideos(request, env, user);
  }

  if (segments[0] === 'videos') {
    if (segments.length === 1 && method === 'GET') return listVideos(request, env, url, user);
    const videoId = segments[1];
    if (segments.length === 2 && videoId) {
      if (method === 'GET') return getVideo(request, env, user, videoId);
      if (method === 'DELETE') return deleteVideo(request, env, user, videoId);
    }
    if (segments.length === 3 && videoId) {
      if (segments[2] === 'file' && method === 'GET') return serveVideo(request, env, user, videoId);
      if (segments[2] === 'download' && method === 'GET') return downloadVideo(request, env, user, videoId);
      if (segments[2] === 'thumbnail' && method === 'GET') return serveVideoThumbnail(request, env, user, videoId);
    }
  }

  if (segments[0] === 'albums') {
    if (segments.length === 1 && method === 'GET') return listAlbums(request, env, user);
    if (segments.length === 1 && method === 'POST') return createAlbum(request, env, user);
    const albumId = segments[1];
    if (segments.length === 2 && albumId) {
      if (method === 'GET') return getAlbum(request, env, user, albumId);
      if (method === 'PATCH') return renameAlbum(request, env, user, albumId);
      if (method === 'DELETE') return deleteAlbum(request, env, user, albumId);
    }
    if (segments[2] === 'photos' && albumId) {
      if (segments.length === 3 && method === 'POST') return addPhotoToAlbum(request, env, user, albumId);
      if (segments.length === 4 && method === 'DELETE') return removePhotoFromAlbum(request, env, user, albumId, segments[3]);
    }
  }

  if (segments[0] === 'storage' && method === 'GET') {
    return storageReport(request, env, user, url.searchParams.get('details') === '1');
  }

  return error(404, 'not_found', 'Endpoint not found.');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }
    try {
      await ensureDatabase(env);
      return await routeApi(request, env, url);
    } catch (err) {
      console.error('[greenvault] unhandled error', err);
      return error(500, 'internal_error', 'Internal server error.');
    }
  },
};

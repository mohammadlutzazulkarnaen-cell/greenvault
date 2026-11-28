export class ApiError extends Error {
  constructor(message, status = 0, code = 'request_failed') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function request(path, { method = 'GET', body, headers } = {}) {
  const response = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    throw new ApiError(
      data?.error?.message || 'Request failed.',
      response.status,
      data?.error?.code || 'request_failed',
    );
  }
  return data;
}

function query(params = {}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

export const api = {
  session: () => request('/api/auth/session'),
  login: (email, password) => request('/api/auth/login', { method: 'POST', body: { email, password } }),
  logout: () => request('/api/auth/logout', { method: 'POST' }),
  status: () => request('/api/status'),

  photos: (params = {}) => request(`/api/photos${query(params)}`),
  photo: (id) => request(`/api/photos/${encodeURIComponent(id)}`),
  renamePhoto: (id, filename) => request(`/api/photos/${encodeURIComponent(id)}`, { method: 'PATCH', body: { filename } }),
  deletePhoto: (id) => request(`/api/photos/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  deletePhotos: (ids) => request('/api/photos/bulk-delete', { method: 'POST', body: { ids } }),

  albums: () => request('/api/albums'),
  album: (idOrSlug) => request(`/api/albums/${encodeURIComponent(idOrSlug)}`),
  createAlbum: (name, description) => request('/api/albums', { method: 'POST', body: { name, description } }),
  renameAlbum: (id, name) => request(`/api/albums/${encodeURIComponent(id)}`, { method: 'PATCH', body: { name } }),
  deleteAlbum: (id) => request(`/api/albums/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  addToAlbum: (albumId, photoId) =>
    request(`/api/albums/${encodeURIComponent(albumId)}/photos`, { method: 'POST', body: { photoId } }),
  removeFromAlbum: (albumId, photoId) =>
    request(`/api/albums/${encodeURIComponent(albumId)}/photos/${encodeURIComponent(photoId)}`, { method: 'DELETE' }),

  videos: (params = {}) => request(`/api/videos${query(params)}`),
  video: (id) => request(`/api/videos/${encodeURIComponent(id)}`),
  deleteVideo: (id) => request(`/api/videos/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  storage: (details = false) => request(`/api/storage${details ? '?details=1' : ''}`),
};

// Upload video memakai endpoint terpisah: batas 100 MB dan thumbnail hasil capture browser.
export function createVideoUpload(files, thumbnails, meta, onProgress) {
  const form = new FormData();
  files.forEach((file) => form.append('files', file, file.name));
  thumbnails.forEach((blob, index) => {
    if (blob) form.append('thumbnails', blob, `thumb-${index}.jpg`);
  });
  form.append('meta', JSON.stringify(meta));

  const xhr = new XMLHttpRequest();
  const promise = new Promise((resolve, reject) => {
    xhr.open('POST', '/api/upload/video');
    xhr.withCredentials = true;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) onProgress(Math.min(event.loaded / event.total, 1));
    };
    xhr.onload = () => {
      let data = null;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        data = null;
      }
      if ((xhr.status >= 200 && xhr.status < 300) || (data && Array.isArray(data.failed))) resolve(data);
      else reject(new ApiError(data?.error?.message || 'Upload failed.', xhr.status, data?.error?.code));
    };
    xhr.onerror = () => reject(new ApiError('Upload failed. Please try again.', 0, 'network_error'));
    xhr.onabort = () => reject(new ApiError('Upload cancelled.', 0, 'aborted'));
    xhr.send(form);
  });

  return { promise, abort: () => xhr.abort() };
}

export function createUpload(files, meta, onProgress) {
  const form = new FormData();
  files.forEach((file) => form.append('files', file, file.name));
  form.append('meta', JSON.stringify(meta));

  const xhr = new XMLHttpRequest();
  const promise = new Promise((resolve, reject) => {
    xhr.open('POST', '/api/upload');
    xhr.withCredentials = true;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) onProgress(Math.min(event.loaded / event.total, 1));
    };
    xhr.onload = () => {
      let data = null;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        data = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new ApiError(data?.error?.message || 'Upload failed.', xhr.status, data?.error?.code));
    };
    xhr.onerror = () => reject(new ApiError('Upload failed. Please try again.', 0, 'network_error'));
    xhr.onabort = () => reject(new ApiError('Upload cancelled.', 0, 'aborted'));
    xhr.send(form);
  });

  return { promise, abort: () => xhr.abort() };
}

export function json(data, init = {}) {
  const headers = new Headers({
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'private, no-store',
  });
  for (const [key, value] of Object.entries(init.headers || {})) headers.set(key, value);
  return new Response(JSON.stringify(data), { status: init.status ?? 200, headers });
}

export function error(status, code, message, extra = {}) {
  return json({ error: { code, message, ...extra } }, { status });
}

export async function readJson(request) {
  try {
    const body = await request.json();
    return body && typeof body === 'object' ? body : {};
  } catch {
    return {};
  }
}

export function newId(prefix) {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 22)}`;
}

export function nowIso() {
  return new Date().toISOString();
}

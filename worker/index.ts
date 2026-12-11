/**
 * ShopClock API (Cloudflare Worker)
 *
 * Serves the React app from static assets and a small JSON API that keeps the
 * manager's data in sync across devices (computer + phone).
 *
 *   POST /api/login   { password }              -> { token }
 *   GET  /api/state                              -> { docs: [{ key, version, data }] }
 *   PUT  /api/state   { docs: [{ key, baseVersion, data }] }
 *                                                -> { versions } | 409 { error, docs }
 *
 * Data is split into documents so no single D1 row grows too large:
 *   "core"             -> { employees, dayOverrides }  (shared company events live here)
 *   "records:YYYY-MM"  -> attendance records for one month
 *
 * Secret required:  ADMIN_PASSWORD  (Worker > Settings > Variables and Secrets)
 */

interface D1Result<T> {
  results: T[];
}
interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<unknown>;
}
interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<unknown[]>;
}
interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  DB: D1Database;
  ADMIN_PASSWORD?: string;
}

interface DocRow {
  key: string;
  version: number;
  data: string;
}

const SESSION_DAYS = 90;
const MAX_DOC_BYTES = 1_800_000; // stay below D1's ~2 MB per-value limit
const KEY_PATTERN = /^(core|records:\d{4}-\d{2})$/;

let schemaReady = false;

async function ensureSchema(db: D1Database): Promise<void> {
  if (schemaReady) return;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS docs (
        key TEXT PRIMARY KEY,
        data TEXT NOT NULL,
        version INTEGER NOT NULL,
        updated_at TEXT NOT NULL
      )`
    )
    .run();
  schemaReady = true;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
  });
}

function base64Url(bytes: ArrayBuffer): string {
  let bin = '';
  for (const b of new Uint8Array(bytes)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sign(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return base64Url(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message)));
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function createToken(secret: string): Promise<string> {
  const exp = Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000;
  return `${exp}.${await sign(secret, `shopclock-session:${exp}`)}`;
}

async function isAuthorized(request: Request, env: Env): Promise<boolean> {
  if (!env.ADMIN_PASSWORD) return false;
  const header = request.headers.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const [expStr, sig] = token.split('.');
  const exp = Number(expStr);
  if (!sig || !Number.isFinite(exp) || exp < Date.now()) return false;
  const expected = await sign(env.ADMIN_PASSWORD, `shopclock-session:${exp}`);
  return safeEqual(sig, expected);
}

async function readAllDocs(db: D1Database): Promise<DocRow[]> {
  const { results } = await db
    .prepare('SELECT key, version, data FROM docs ORDER BY key')
    .all<DocRow>();
  return results;
}

/** data is stored as validated JSON text, so it can be embedded without re-parsing */
function docsResponse(rows: DocRow[], status = 200, extra: Record<string, unknown> = {}): Response {
  const docs = rows
    .map((r) => `{"key":${JSON.stringify(r.key)},"version":${Number(r.version)},"data":${r.data}}`)
    .join(',');
  const extraJson = Object.entries(extra)
    .map(([k, v]) => `,${JSON.stringify(k)}:${JSON.stringify(v)}`)
    .join('');
  return new Response(`{"docs":[${docs}]${extraJson}}`, {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
  });
}

async function handleLogin(request: Request, env: Env): Promise<Response> {
  if (!env.ADMIN_PASSWORD) {
    return json({ error: 'ADMIN_PASSWORD is not set on the server yet.' }, 503);
  }
  let password = '';
  try {
    const body = (await request.json()) as { password?: unknown };
    password = typeof body.password === 'string' ? body.password : '';
  } catch {
    return json({ error: 'Invalid request' }, 400);
  }
  if (!safeEqual(password, env.ADMIN_PASSWORD)) {
    await new Promise((r) => setTimeout(r, 800)); // slow down guessing
    return json({ error: 'Wrong password' }, 401);
  }
  return json({ token: await createToken(env.ADMIN_PASSWORD) });
}

async function handlePut(request: Request, env: Env): Promise<Response> {
  const incoming: { key: string; baseVersion: number; data: string }[] = [];
  try {
    const body = (await request.json()) as { docs?: unknown };
    if (!Array.isArray(body.docs) || body.docs.length === 0 || body.docs.length > 60) {
      return json({ error: 'docs must be a non-empty array' }, 400);
    }
    for (const d of body.docs as { key?: unknown; baseVersion?: unknown; data?: unknown }[]) {
      if (typeof d.key !== 'string' || !KEY_PATTERN.test(d.key)) {
        return json({ error: `Invalid key` }, 400);
      }
      if (typeof d.baseVersion !== 'number' || !Number.isInteger(d.baseVersion) || d.baseVersion < 0) {
        return json({ error: `Invalid baseVersion for ${d.key}` }, 400);
      }
      if (typeof d.data !== 'object' || d.data === null || Array.isArray(d.data)) {
        return json({ error: `Invalid data for ${d.key}` }, 400);
      }
      const text = JSON.stringify(d.data);
      if (text.length > MAX_DOC_BYTES) {
        return json({ error: `${d.key} is too large` }, 413);
      }
      incoming.push({ key: d.key, baseVersion: d.baseVersion, data: text });
    }
  } catch {
    return json({ error: 'Invalid JSON' }, 400);
  }

  // Optimistic concurrency: every doc must still be at the version the client started from.
  const current = new Map((await readAllDocs(env.DB)).map((r) => [r.key, Number(r.version)]));
  const conflicts = incoming.filter((d) => (current.get(d.key) ?? 0) !== d.baseVersion);
  if (conflicts.length > 0) {
    return docsResponse(await readAllDocs(env.DB), 409, {
      error: 'conflict',
      conflictKeys: conflicts.map((c) => c.key)
    });
  }

  const now = new Date().toISOString();
  const versions: Record<string, number> = {};
  const statements = incoming.map((d) => {
    const next = d.baseVersion + 1;
    versions[d.key] = next;
    return env.DB
      .prepare(
        `INSERT INTO docs (key, data, version, updated_at) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(key) DO UPDATE SET data = excluded.data, version = excluded.version,
           updated_at = excluded.updated_at
         WHERE docs.version = ?5`
      )
      .bind(d.key, d.data, next, now, d.baseVersion);
  });
  await env.DB.batch(statements);
  return json({ versions, updatedAt: now });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (!url.pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    try {
      if (url.pathname === '/api/health') {
        return json({ ok: true, passwordConfigured: Boolean(env.ADMIN_PASSWORD) });
      }

      if (url.pathname === '/api/login' && request.method === 'POST') {
        return await handleLogin(request, env);
      }

      if (url.pathname === '/api/state') {
        if (!(await isAuthorized(request, env))) {
          return json({ error: 'Not signed in' }, 401);
        }
        await ensureSchema(env.DB);
        if (request.method === 'GET') return docsResponse(await readAllDocs(env.DB));
        if (request.method === 'PUT') return await handlePut(request, env);
        return json({ error: 'Method not allowed' }, 405);
      }

      return json({ error: 'Not found' }, 404);
    } catch (err) {
      console.error('API error', err);
      return json({ error: 'Server error' }, 500);
    }
  }
};

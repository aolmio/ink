const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';

function b64u(bytes) {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function unb64u(str) {
  const s = str.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '==='.slice((s.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function key(env) {
  const raw = new TextEncoder().encode(env.SESSION_KEY);
  const digest = await crypto.subtle.digest('SHA-256', raw);
  return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function seal(env, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(env), new TextEncoder().encode(text));
  const out = new Uint8Array(12 + ct.byteLength);
  out.set(iv, 0);
  out.set(new Uint8Array(ct), 12);
  return b64u(out);
}

async function unseal(env, blob) {
  const all = unb64u(blob);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, await key(env), all.slice(12));
  return new TextDecoder().decode(pt);
}

function allowedList(env) {
  return String(env.ALLOWED_ORIGIN || '').split(',').map(x => x.trim()).filter(Boolean).map(x => {
    try { return new URL(x).origin; } catch (e) { return x.replace(/\/+$/, ''); }
  });
}

function cors(env, req) {
  const origin = req.headers.get('Origin') || '';
  const allowed = allowedList(env);
  const ok = allowed.includes(origin);
  return {
    ok,
    origin,
    allowed,
    headers: {
      'Access-Control-Allow-Origin': origin || '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin'
    }
  };
}

function json(data, status, headers) {
  return new Response(JSON.stringify(data), { status: status || 200, headers: Object.assign({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, headers) });
}

async function google(env, params) {
  const body = new URLSearchParams(Object.assign({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET }, params));
  const r = await fetch(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  let j = {};
  try { j = await r.json(); } catch (e) { j = {}; }
  return { status: r.status, data: j };
}

export default {
  async fetch(req, env) {
    const c = cors(env, req);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: c.headers });
    const url = new URL(req.url);
    const missing = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'SESSION_KEY'].filter(k => !env[k]);
    if (url.pathname === '/') return json({ name: 'inkloom-auth', ok: missing.length === 0, missing, allowedOrigins: c.allowed.length, originAllowed: c.ok }, 200, c.headers);
    if (!c.ok) return json({ error: 'origin_not_allowed', detail: 'Set ALLOWED_ORIGIN to ' + (c.origin || 'your app address, for example https://yourname.github.io') + ' (no path, no trailing slash) and redeploy.' }, 403, c.headers);
    if (missing.length) return json({ error: 'not_configured', detail: 'The service is missing: ' + missing.join(', ') + '. Add them with wrangler secret put.' }, 500, c.headers);
    try {
      if (url.pathname === '/config' && req.method === 'GET') {
        return json({ clientId: env.GOOGLE_CLIENT_ID }, 200, c.headers);
      }
      if (req.method !== 'POST') return json({ error: 'not_found' }, 404, c.headers);
      const body = await req.json();
      if (url.pathname === '/exchange') {
        const redirect = String(body.redirectUri || '');
        let redirectOrigin = '';
        try { redirectOrigin = new URL(redirect).origin; } catch (e) { redirectOrigin = ''; }
        if (!c.allowed.includes(redirectOrigin)) return json({ error: 'bad_redirect', detail: 'Redirect address ' + redirect + ' is not on the allowed list.' }, 400, c.headers);
        if (!body.code || !body.verifier) return json({ error: 'missing' }, 400, c.headers);
        const g = await google(env, { grant_type: 'authorization_code', code: body.code, code_verifier: body.verifier, redirect_uri: redirect });
        if (g.status !== 200) return json({ error: g.data.error || 'exchange_failed', detail: g.data.error_description || '' }, 400, c.headers);
        if (!g.data.refresh_token) return json({ error: 'no_refresh_token', detail: 'Google did not return a refresh token. Remove Inkloom at myaccount.google.com/permissions and sign in again.' }, 400, c.headers);
        return json({ access_token: g.data.access_token, expires_in: g.data.expires_in, session: await seal(env, g.data.refresh_token) }, 200, c.headers);
      }
      if (url.pathname === '/refresh') {
        let refresh;
        try { refresh = await unseal(env, String(body.session || '')); } catch (e) { return json({ error: 'bad_session' }, 401, c.headers); }
        const g = await google(env, { grant_type: 'refresh_token', refresh_token: refresh });
        if (g.status === 200) return json({ access_token: g.data.access_token, expires_in: g.data.expires_in }, 200, c.headers);
        if (g.data.error === 'invalid_grant') return json({ error: 'revoked' }, 401, c.headers);
        return json({ error: 'upstream', detail: g.data.error || String(g.status) }, 502, c.headers);
      }
      if (url.pathname === '/revoke') {
        try {
          const refresh = await unseal(env, String(body.session || ''));
          await fetch(REVOKE_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: refresh }) });
        } catch (e) {}
        return json({ ok: true }, 200, c.headers);
      }
      return json({ error: 'not_found' }, 404, c.headers);
    } catch (e) {
      return json({ error: 'server', detail: String(e && e.message || e) }, 500, c.headers);
    }
  }
};

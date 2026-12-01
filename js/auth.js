const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const TOKEN = 'inkloom.token';
const STATE = 'inkloom.state';
const SEEN = 'inkloom.consented';

export function redirectUri() {
  return location.origin + location.pathname.replace(/index\.html$/, '');
}

export function readReturn() {
  const h = location.hash.replace(/^#/, '');
  if (!h) return null;
  const p = new URLSearchParams(h);
  if (p.get('access_token')) {
    const ok = p.get('state') && p.get('state') === localStorage.getItem(STATE);
    history.replaceState(null, '', redirectUri());
    if (!ok) return { error: 'state_mismatch' };
    localStorage.setItem(TOKEN, JSON.stringify({ t: p.get('access_token'), exp: Date.now() + Number(p.get('expires_in') || 3600) * 1000 }));
    localStorage.setItem(SEEN, '1');
    return { ok: true };
  }
  if (p.get('error')) {
    history.replaceState(null, '', redirectUri());
    return { error: p.get('error') };
  }
  return null;
}

export function hasToken() {
  try {
    const j = JSON.parse(localStorage.getItem(TOKEN) || 'null');
    return !!j && j.exp - 60000 > Date.now();
  } catch (e) {
    return false;
  }
}

export function token() {
  if (!hasToken()) {
    const e = new Error('Sign in to Google first');
    e.code = 'auth';
    throw e;
  }
  return JSON.parse(localStorage.getItem(TOKEN)).t;
}

export function everSignedIn() {
  return localStorage.getItem(SEEN) === '1';
}

export function signOut() {
  localStorage.removeItem(TOKEN);
  localStorage.removeItem(SEEN);
}

export function startSignIn(clientId, interactive) {
  const state = Math.random().toString(36).slice(2) + Date.now().toString(36);
  localStorage.setItem(STATE, state);
  const q = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri(),
    response_type: 'token',
    scope: SCOPE,
    state,
    include_granted_scopes: 'true',
    prompt: !interactive && everSignedIn() ? 'none' : 'select_account'
  });
  location.href = 'https://accounts.google.com/o/oauth2/v2/auth?' + q.toString();
}

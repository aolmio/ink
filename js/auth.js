const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const TOKEN = 'inkloom.token';
const STATE = 'inkloom.state';
const SEEN = 'inkloom.consented';
const WORKER = 'inkloom.worker';
const SESSION = 'inkloom.session';
const VERIFIER = 'inkloom.verifier';

import { CONFIG } from './config.js';

export function redirectUri() {
  return location.origin + location.pathname.replace(/index\.html$/, '');
}

export function workerUrl() {
  return (localStorage.getItem(WORKER) || CONFIG.workerUrl || '').replace(/\/+$/, '');
}

export function setWorkerUrl(v) {
  v = (v || '').trim().replace(/\/+$/, '');
  if (v) localStorage.setItem(WORKER, v);
  else localStorage.removeItem(WORKER);
}

export function workerOn() {
  return !!workerUrl();
}

function b64u(bytes) {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function wpost(path, body) {
  const r = await fetch(workerUrl() + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  let j = {};
  try { j = await r.json(); } catch (e) { j = {}; }
  return { status: r.status, data: j };
}

function saveToken(t, expiresIn) {
  localStorage.setItem(TOKEN, JSON.stringify({ t, exp: Date.now() + Number(expiresIn || 3600) * 1000 }));
  localStorage.setItem(SEEN, '1');
}

export function readReturn() {
  const q = new URLSearchParams(location.search);
  if (workerOn() && (q.get('code') || q.get('error'))) {
    const ok = q.get('state') && q.get('state') === localStorage.getItem(STATE);
    const code = q.get('code');
    const err = q.get('error');
    history.replaceState(null, '', redirectUri());
    if (err) return { error: err };
    if (!ok || !code) return { error: 'state_mismatch' };
    return { code, verifier: localStorage.getItem(VERIFIER) || '' };
  }
  const h = location.hash.replace(/^#/, '');
  if (!h) return null;
  const p = new URLSearchParams(h);
  if (p.get('access_token')) {
    const ok = p.get('state') && p.get('state') === localStorage.getItem(STATE);
    history.replaceState(null, '', redirectUri());
    if (!ok) return { error: 'state_mismatch' };
    saveToken(p.get('access_token'), p.get('expires_in'));
    return { ok: true };
  }
  if (p.get('error')) {
    history.replaceState(null, '', redirectUri());
    return { error: p.get('error') };
  }
  return null;
}

export async function finishCode(ret) {
  let r;
  try {
    r = await wpost('/exchange', { code: ret.code, verifier: ret.verifier, redirectUri: redirectUri() });
  } catch (e) {
    throw new Error('Cannot reach the sign-in service. Check the address in Settings.');
  }
  localStorage.removeItem(VERIFIER);
  if (r.status !== 200) throw new Error((r.data.detail || r.data.error || 'Sign-in failed'));
  localStorage.setItem(SESSION, r.data.session);
  saveToken(r.data.access_token, r.data.expires_in);
  return { ok: true };
}

function fresh() {
  try {
    const j = JSON.parse(localStorage.getItem(TOKEN) || 'null');
    return !!j && j.exp - 60000 > Date.now();
  } catch (e) {
    return false;
  }
}

export function hasToken() {
  if (workerOn() && localStorage.getItem(SESSION)) return true;
  return fresh();
}

export function token() {
  if (!fresh()) {
    const e = new Error('Sign in to Google first');
    e.code = 'auth';
    throw e;
  }
  return JSON.parse(localStorage.getItem(TOKEN)).t;
}

let pending = null;

export async function ensureToken() {
  if (fresh()) return token();
  const session = localStorage.getItem(SESSION);
  if (!workerOn() || !session) return token();
  if (!pending) {
    pending = (async () => {
      let r;
      try {
        r = await wpost('/refresh', { session });
      } catch (e) {
        const n = new Error('No connection. Will retry later.');
        n.code = 'net';
        throw n;
      }
      if (r.status === 200) {
        saveToken(r.data.access_token, r.data.expires_in);
        return r.data.access_token;
      }
      if (r.status === 401) {
        localStorage.removeItem(SESSION);
        localStorage.removeItem(TOKEN);
        const e = new Error('Google ended this sign-in. Sign in again.');
        e.code = 'auth';
        throw e;
      }
      const e = new Error('Sign-in service is busy. Will retry later.');
      e.code = 'net';
      throw e;
    })().finally(() => { pending = null; });
  }
  return pending;
}

export function dropToken() {
  localStorage.removeItem(TOKEN);
}

export async function probeWorker() {
  const out = { reachable: false };
  try {
    const r = await fetch(workerUrl() + '/', { cache: 'no-store' });
    out.reachable = r.ok;
    out.data = await r.json();
  } catch (e) {
    out.error = String(e && e.message || e);
  }
  return out;
}

export function everSignedIn() {
  return localStorage.getItem(SEEN) === '1';
}

export async function signOut() {
  const session = localStorage.getItem(SESSION);
  localStorage.removeItem(TOKEN);
  localStorage.removeItem(SEEN);
  localStorage.removeItem(SESSION);
  if (workerOn() && session) { try { await wpost('/revoke', { session }); } catch (e) {} }
}

export async function startSignIn(clientId, interactive) {
  const state = Math.random().toString(36).slice(2) + Date.now().toString(36);
  localStorage.setItem(STATE, state);
  if (workerOn()) {
    let cfg;
    try {
      const r = await fetch(workerUrl() + '/config');
      cfg = await r.json();
    } catch (e) {
      throw new Error('Cannot reach the sign-in service. Check the address in Settings.');
    }
    if (!cfg.clientId) throw new Error(cfg.detail || cfg.error || 'The sign-in service has no client ID set.');
    const verifier = b64u(crypto.getRandomValues(new Uint8Array(48)));
    const challenge = b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    localStorage.setItem(VERIFIER, verifier);
    const q = new URLSearchParams({
      client_id: cfg.clientId,
      redirect_uri: redirectUri(),
      response_type: 'code',
      scope: SCOPE,
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      access_type: 'offline',
      prompt: 'consent select_account'
    });
    location.href = 'https://accounts.google.com/o/oauth2/v2/auth?' + q.toString();
    return;
  }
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

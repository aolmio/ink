const enc = new TextEncoder();
const dec = new TextDecoder();

export const ITERATIONS = 200000;

export function toB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromB64(text) {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function randomBytes(n) {
  return crypto.getRandomValues(new Uint8Array(n));
}

export function randomId(n = 10) {
  const b = randomBytes(n);
  let s = '';
  for (const x of b) s += (x & 15).toString(16);
  return s.slice(0, n);
}

export async function deriveKey(pass, salt) {
  const base = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function gzip(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function gunzip(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function seal(key, text) {
  let data = enc.encode(text);
  let ver = 1;
  if (typeof CompressionStream !== 'undefined') {
    data = await gzip(data);
    ver = 2;
  }
  const iv = randomBytes(12);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data));
  const out = new Uint8Array(13 + ct.length);
  out[0] = ver;
  out.set(iv, 1);
  out.set(ct, 13);
  return out;
}

export async function open(key, bytes) {
  const ver = bytes[0];
  if (ver !== 1 && ver !== 2) throw new Error('Unknown file version');
  const iv = bytes.slice(1, 13);
  const ct = bytes.slice(13);
  let data = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct));
  if (ver === 2) data = await gunzip(data);
  return dec.decode(data);
}

export async function sha256Hex(text) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(text)));
  let s = '';
  for (const x of d) s += x.toString(16).padStart(2, '0');
  return s;
}

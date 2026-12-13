import { listAll, getObject } from './s3.js';
import * as R from './rcrypt.js';

export const FORMATS = [
  { v: 'rclone64', label: 'RClone Crypt (Remotely Save default)' },
  { v: 'rclone32', label: 'RClone Crypt, base32 names' },
  { v: 'openssl', label: 'OpenSSL enc' },
  { v: 'none', label: 'Not encrypted' }
];

export function emptyConfig() {
  return { endpoint: '', bucket: '', region: 'auto', accessKey: '', secretKey: '', style: 'path', prefix: '', format: 'rclone64', password: '', salt: '', remember: true };
}

export function normPrefix(p) {
  const s = String(p || '').trim().replace(/^\/+/, '').replace(/\/+$/, '');
  return s ? s + '/' : '';
}

export function checkConfig(c) {
  if (!c.endpoint.trim()) return 'Enter the endpoint';
  if (!c.bucket.trim()) return 'Enter the bucket name';
  if (!c.accessKey.trim() || !c.secretKey.trim()) return 'Enter the access key ID and secret access key';
  if (c.format !== 'none' && !c.password) return 'Enter the encryption password';
  return '';
}

export function s3Cfg(c) {
  return { endpoint: c.endpoint.trim(), bucket: c.bucket.trim(), region: (c.region || 'auto').trim(), accessKey: c.accessKey.trim(), secretKey: c.secretKey.trim(), style: c.style };
}

let keyCache = null;

export async function keysFor(c) {
  if (c.format === 'none' || c.format === 'openssl') return null;
  const id = c.password + '\u0000' + (c.salt || '');
  if (keyCache && keyCache.id === id) return keyCache.keys;
  const keys = await R.deriveKeys(c.password, c.salt || '');
  keyCache = { id, keys };
  return keys;
}

export function forget() {
  keyCache = null;
}

async function decodePath(c, keys, rel) {
  if (c.format === 'none') return rel;
  if (c.format === 'openssl') {
    const whole = await R.opensslName(c.password, rel);
    if (whole !== null) return whole;
    const parts = rel.split('/');
    const out = [];
    for (const s of parts) {
      const d = await R.opensslName(c.password, s);
      if (d === null) return null;
      out.push(d);
    }
    return out.join('/');
  }
  return R.rclonePath(keys, c.format === 'rclone32' ? 'base32' : 'base64', rel);
}

export async function buildIndex(c, onProgress, shouldStop) {
  const prefix = normPrefix(c.prefix);
  const raw = await listAll(s3Cfg(c), prefix, n => onProgress && onProgress('Listing… ' + n));
  const keys = await keysFor(c);
  const entries = [];
  let files = 0;
  let skipped = 0;
  for (let i = 0; i < raw.length; i++) {
    if (shouldStop && shouldStop()) throw new Error('Cancelled');
    const it = raw[i];
    const rel = it.key.slice(prefix.length);
    if (!rel || rel.endsWith('/')) continue;
    files++;
    if (onProgress && i % 25 === 0) onProgress('Decrypting names… ' + i + ' / ' + raw.length);
    if (c.format === 'openssl' && i % 10 === 0) await new Promise(r => setTimeout(r));
    const path = await decodePath(c, keys, rel);
    if (path === null || path === '') { skipped++; continue; }
    if (path.split('/').some(s => s.startsWith('.'))) continue;
    entries.push({ path, key: it.key, size: it.size, modified: it.modified });
  }
  if (files > 0 && entries.length === 0 && skipped > 0) throw new Error('None of the ' + skipped + ' files could be decrypted. Check the password, the encryption format and the folder prefix.');
  entries.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: 'base' }));
  return { entries, skipped };
}

export async function readEntry(c, entry) {
  const bytes = await getObject(s3Cfg(c), entry.key);
  if (c.format === 'none') return bytes;
  if (R.rcloneIsCrypt(bytes)) return R.rcloneData(await keysFor(c), bytes);
  if (R.opensslIs(bytes)) return R.opensslData(c.password, bytes);
  throw new Error('This file is not in the selected encryption format');
}

export function isNote(path) {
  return /\.md$/i.test(path);
}

export function isImage(path) {
  return /\.(png|jpe?g|gif|webp|bmp|avif|svg)$/i.test(path);
}

export function resolve(entries, target, from) {
  let t = String(target || '').split('#')[0].split('^')[0].trim();
  if (!t) return null;
  try { t = decodeURI(t); } catch (e) { t = String(t); }
  t = t.replace(/^\.\//, '').replace(/^\/+/, '');
  const low = t.toLowerCase();
  const cands = [low, low + '.md'];
  if (from) {
    const dir = from.includes('/') ? from.slice(0, from.lastIndexOf('/') + 1) : '';
    for (const c of [...cands]) if (dir) cands.unshift((dir + c).toLowerCase());
  }
  for (const c of cands) {
    const hit = entries.find(e => e.path.toLowerCase() === c);
    if (hit) return hit;
  }
  const bases = [low, low + '.md'];
  const hits = entries.filter(e => {
    const b = e.path.slice(e.path.lastIndexOf('/') + 1).toLowerCase();
    return bases.includes(b) || (t.includes('/') && (e.path.toLowerCase().endsWith('/' + low) || e.path.toLowerCase().endsWith('/' + low + '.md')));
  });
  if (!hits.length) return null;
  hits.sort((a, b) => a.path.length - b.path.length);
  return hits[0];
}

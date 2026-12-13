import nacl from './nacl.js';

const DEFAULT_SALT = new Uint8Array([0xA8, 0x0D, 0xF4, 0x3A, 0x8F, 0xBD, 0x03, 0x08, 0xA7, 0xCA, 0xB8, 0x3E, 0x58, 0x1F, 0x86, 0xB1]);
const MAGIC = new Uint8Array([82, 67, 76, 79, 78, 69, 0, 0]);
const BLOCK = 65536;
const OVERHEAD = 16;
const subtle = () => globalThis.crypto.subtle;
const enc = new TextEncoder();
const dec = new TextDecoder();

function rotl(a, b) {
  return (a << b) | (a >>> (32 - b));
}

function salsa8(B, bo, X) {
  const x = X;
  for (let i = 0; i < 16; i++) x[i] = B[bo + i];
  for (let i = 0; i < 8; i += 2) {
    x[4] ^= rotl(x[0] + x[12] | 0, 7); x[8] ^= rotl(x[4] + x[0] | 0, 9);
    x[12] ^= rotl(x[8] + x[4] | 0, 13); x[0] ^= rotl(x[12] + x[8] | 0, 18);
    x[9] ^= rotl(x[5] + x[1] | 0, 7); x[13] ^= rotl(x[9] + x[5] | 0, 9);
    x[1] ^= rotl(x[13] + x[9] | 0, 13); x[5] ^= rotl(x[1] + x[13] | 0, 18);
    x[14] ^= rotl(x[10] + x[6] | 0, 7); x[2] ^= rotl(x[14] + x[10] | 0, 9);
    x[6] ^= rotl(x[2] + x[14] | 0, 13); x[10] ^= rotl(x[6] + x[2] | 0, 18);
    x[3] ^= rotl(x[15] + x[11] | 0, 7); x[7] ^= rotl(x[3] + x[15] | 0, 9);
    x[11] ^= rotl(x[7] + x[3] | 0, 13); x[15] ^= rotl(x[11] + x[7] | 0, 18);
    x[1] ^= rotl(x[0] + x[3] | 0, 7); x[2] ^= rotl(x[1] + x[0] | 0, 9);
    x[3] ^= rotl(x[2] + x[1] | 0, 13); x[0] ^= rotl(x[3] + x[2] | 0, 18);
    x[6] ^= rotl(x[5] + x[4] | 0, 7); x[7] ^= rotl(x[6] + x[5] | 0, 9);
    x[4] ^= rotl(x[7] + x[6] | 0, 13); x[5] ^= rotl(x[4] + x[7] | 0, 18);
    x[11] ^= rotl(x[10] + x[9] | 0, 7); x[8] ^= rotl(x[11] + x[10] | 0, 9);
    x[9] ^= rotl(x[8] + x[11] | 0, 13); x[10] ^= rotl(x[9] + x[8] | 0, 18);
    x[12] ^= rotl(x[15] + x[14] | 0, 7); x[13] ^= rotl(x[12] + x[15] | 0, 9);
    x[14] ^= rotl(x[13] + x[12] | 0, 13); x[15] ^= rotl(x[14] + x[13] | 0, 18);
  }
  for (let i = 0; i < 16; i++) B[bo + i] = B[bo + i] + x[i] | 0;
}

function blockMix(B, Y, r, X, T) {
  const n = 2 * r;
  for (let i = 0; i < 16; i++) T[i] = B[(n - 1) * 16 + i];
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 16; k++) T[k] ^= B[i * 16 + k];
    salsa8(T, 0, X);
    const dst = (i % 2 === 0 ? i / 2 : r + (i - 1) / 2) * 16;
    for (let k = 0; k < 16; k++) Y[dst + k] = T[k];
  }
  for (let i = 0; i < n * 16; i++) B[i] = Y[i];
}

function roMix(B, N, r) {
  const words = 32 * r;
  const V = new Uint32Array(N * words);
  const X = new Uint32Array(16);
  const T = new Uint32Array(16);
  const Y = new Uint32Array(words);
  for (let i = 0; i < N; i++) {
    V.set(B, i * words);
    blockMix(B, Y, r, X, T);
  }
  for (let i = 0; i < N; i++) {
    const j = B[(2 * r - 1) * 16] >>> 0 & (N - 1);
    const o = j * words;
    for (let k = 0; k < words; k++) B[k] ^= V[o + k];
    blockMix(B, Y, r, X, T);
  }
}

async function pbkdf2(pass, salt, iter, bytes) {
  const k = await subtle().importKey('raw', pass, 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await subtle().deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, k, bytes * 8));
}

export async function scrypt(pass, salt, N, r, p, len) {
  const blk = 128 * r;
  const b = await pbkdf2(pass, salt, 1, p * blk);
  for (let i = 0; i < p; i++) {
    const part = b.slice(i * blk, (i + 1) * blk);
    const w = new Uint32Array(part.buffer, part.byteOffset, blk / 4);
    roMix(w, N, r);
    b.set(part, i * blk);
  }
  return pbkdf2(pass, b, 1, len);
}

const SBOX = new Uint8Array(256);
const INV = new Uint8Array(256);
const RCON = [1, 2, 4, 8, 16, 32, 64, 128, 27, 54];

(function () {
  let p = 1, q = 1;
  do {
    p = p ^ (p << 1 ^ (p & 0x80 ? 0x11B : 0)) & 255;
    q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255;
    if (q & 0x80) q ^= 0x09;
    const x = q ^ (q << 1 | q >> 7) ^ (q << 2 | q >> 6) ^ (q << 3 | q >> 5) ^ (q << 4 | q >> 4);
    const v = (x ^ 0x63) & 255;
    SBOX[p] = v;
    INV[v] = p;
  } while (p !== 1);
  SBOX[0] = 0x63;
  INV[0x63] = 0;
})();

function xt(a) {
  return (a << 1 ^ (a & 0x80 ? 0x11B : 0)) & 255;
}

function mul(a, b) {
  let r = 0;
  while (b) {
    if (b & 1) r ^= a;
    a = xt(a);
    b >>= 1;
  }
  return r;
}

function expandKey(key) {
  const nk = key.length / 4;
  const rounds = nk + 6;
  const w = new Uint8Array(16 * (rounds + 1));
  w.set(key);
  const t = new Uint8Array(4);
  for (let i = nk; i < 4 * (rounds + 1); i++) {
    for (let k = 0; k < 4; k++) t[k] = w[(i - 1) * 4 + k];
    if (i % nk === 0) {
      const a = t[0];
      t[0] = SBOX[t[1]] ^ RCON[i / nk - 1];
      t[1] = SBOX[t[2]];
      t[2] = SBOX[t[3]];
      t[3] = SBOX[a];
    } else if (nk > 6 && i % nk === 4) {
      for (let k = 0; k < 4; k++) t[k] = SBOX[t[k]];
    }
    for (let k = 0; k < 4; k++) w[i * 4 + k] = w[(i - nk) * 4 + k] ^ t[k];
  }
  return { w, rounds };
}

function addKey(s, w, r) {
  for (let i = 0; i < 16; i++) s[i] ^= w[r * 16 + i];
}

function aesEnc(ks, inp, out) {
  const s = Uint8Array.from(inp);
  addKey(s, ks.w, 0);
  const t = new Uint8Array(16);
  for (let r = 1; r <= ks.rounds; r++) {
    for (let i = 0; i < 16; i++) s[i] = SBOX[s[i]];
    for (let c = 0; c < 4; c++) for (let row = 0; row < 4; row++) t[c * 4 + row] = s[((c + row) % 4) * 4 + row];
    if (r < ks.rounds) {
      for (let c = 0; c < 4; c++) {
        const a0 = t[c * 4], a1 = t[c * 4 + 1], a2 = t[c * 4 + 2], a3 = t[c * 4 + 3];
        s[c * 4] = xt(a0) ^ xt(a1) ^ a1 ^ a2 ^ a3;
        s[c * 4 + 1] = a0 ^ xt(a1) ^ xt(a2) ^ a2 ^ a3;
        s[c * 4 + 2] = a0 ^ a1 ^ xt(a2) ^ xt(a3) ^ a3;
        s[c * 4 + 3] = xt(a0) ^ a0 ^ a1 ^ a2 ^ xt(a3);
      }
    } else s.set(t);
    addKey(s, ks.w, r);
  }
  out.set(s);
}

function aesDec(ks, inp, out) {
  const s = Uint8Array.from(inp);
  const t = new Uint8Array(16);
  addKey(s, ks.w, ks.rounds);
  for (let r = ks.rounds - 1; r >= 0; r--) {
    for (let c = 0; c < 4; c++) for (let row = 0; row < 4; row++) t[((c + row) % 4) * 4 + row] = s[c * 4 + row];
    for (let i = 0; i < 16; i++) s[i] = INV[t[i]];
    addKey(s, ks.w, r);
    if (r > 0) {
      for (let c = 0; c < 4; c++) {
        const a0 = s[c * 4], a1 = s[c * 4 + 1], a2 = s[c * 4 + 2], a3 = s[c * 4 + 3];
        s[c * 4] = mul(a0, 14) ^ mul(a1, 11) ^ mul(a2, 13) ^ mul(a3, 9);
        s[c * 4 + 1] = mul(a0, 9) ^ mul(a1, 14) ^ mul(a2, 11) ^ mul(a3, 13);
        s[c * 4 + 2] = mul(a0, 13) ^ mul(a1, 9) ^ mul(a2, 14) ^ mul(a3, 11);
        s[c * 4 + 3] = mul(a0, 11) ^ mul(a1, 13) ^ mul(a2, 9) ^ mul(a3, 14);
      }
    }
  }
  out.set(s);
}

export function aesBlock(key, block, decrypt) {
  const out = new Uint8Array(16);
  const ks = expandKey(key);
  (decrypt ? aesDec : aesEnc)(ks, block, out);
  return out;
}

function mulTwo(a) {
  const o = new Uint8Array(16);
  o[0] = (2 * a[0]) & 255;
  if (a[15] >= 128) o[0] ^= 135;
  for (let j = 1; j < 16; j++) {
    o[j] = (2 * a[j]) & 255;
    if (a[j - 1] >= 128) o[j] += 1;
  }
  return o;
}

function xor16(a, b) {
  const o = new Uint8Array(16);
  for (let i = 0; i < 16; i++) o[i] = a[i] ^ b[i];
  return o;
}

export function emeTransform(key, tweak, data, decrypt) {
  const ks = expandKey(key);
  const fn = decrypt ? aesDec : aesEnc;
  const m = data.length / 16;
  const L = new Uint8Array(16);
  aesEnc(ks, new Uint8Array(16), L);
  const table = [];
  let li = L;
  for (let i = 0; i < m; i++) {
    li = mulTwo(li);
    table.push(li);
  }
  const C = new Uint8Array(data.length);
  const tmp = new Uint8Array(16);
  for (let j = 0; j < m; j++) {
    const pp = xor16(data.subarray(j * 16, j * 16 + 16), table[j]);
    fn(ks, pp, tmp);
    C.set(tmp, j * 16);
  }
  let mp = xor16(C.subarray(0, 16), tweak);
  for (let j = 1; j < m; j++) mp = xor16(mp, C.subarray(j * 16, j * 16 + 16));
  const mc = new Uint8Array(16);
  fn(ks, mp, mc);
  let M = xor16(mp, mc);
  for (let j = 1; j < m; j++) {
    M = mulTwo(M);
    C.set(xor16(C.subarray(j * 16, j * 16 + 16), M), j * 16);
  }
  let c1 = xor16(mc, tweak);
  for (let j = 1; j < m; j++) c1 = xor16(c1, C.subarray(j * 16, j * 16 + 16));
  C.set(c1, 0);
  for (let j = 0; j < m; j++) {
    fn(ks, C.subarray(j * 16, j * 16 + 16), tmp);
    C.set(xor16(tmp, table[j]), j * 16);
  }
  return C;
}

const B32 = '0123456789abcdefghijklmnopqrstuv';

export function b32Encode(b) {
  let out = '';
  let bits = 0;
  let v = 0;
  for (const x of b) {
    v = v << 8 | x;
    bits += 8;
    while (bits >= 5) {
      out += B32[v >>> (bits - 5) & 31];
      bits -= 5;
    }
    v &= (1 << bits) - 1;
  }
  if (bits > 0) out += B32[v << (5 - bits) & 31];
  return out;
}

export function b32Decode(s) {
  const out = [];
  let bits = 0;
  let v = 0;
  for (const ch of s.toLowerCase()) {
    const i = B32.indexOf(ch);
    if (i < 0) return null;
    v = v << 5 | i;
    bits += 5;
    if (bits >= 8) {
      out.push(v >>> (bits - 8) & 255);
      bits -= 8;
    }
    v &= (1 << bits) - 1;
  }
  return Uint8Array.from(out);
}

export function b64uEncode(b) {
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function b64uDecode(s) {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null;
  const p = s.replace(/-/g, '+').replace(/_/g, '/');
  try {
    const t = atob(p + '==='.slice((p.length + 3) % 4));
    const o = new Uint8Array(t.length);
    for (let i = 0; i < t.length; i++) o[i] = t.charCodeAt(i);
    return o;
  } catch (e) {
    return null;
  }
}

export async function deriveKeys(password, salt) {
  if (!password) return { data: new Uint8Array(32), name: new Uint8Array(32), tweak: new Uint8Array(16) };
  const s = salt ? enc.encode(salt) : DEFAULT_SALT;
  const k = await scrypt(enc.encode(password), s, 16384, 8, 1, 80);
  return { data: k.slice(0, 32), name: k.slice(32, 64), tweak: k.slice(64, 80) };
}

export function rcloneName(keys, encoding, seg) {
  if (!seg) return '';
  const raw = encoding === 'base32' ? b32Decode(seg) : b64uDecode(seg);
  if (!raw || raw.length === 0 || raw.length % 16 !== 0 || raw.length > 2048) return null;
  const p = emeTransform(keys.name, keys.tweak, raw, true);
  const pad = p[p.length - 1];
  if (pad < 1 || pad > 16 || pad > p.length) return null;
  for (let i = p.length - pad; i < p.length; i++) if (p[i] !== pad) return null;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(p.subarray(0, p.length - pad));
  } catch (e) {
    return null;
  }
}

export function rcloneEncName(keys, encoding, seg) {
  if (!seg) return '';
  const raw = enc.encode(seg);
  const pad = 16 - raw.length % 16;
  const p = new Uint8Array(raw.length + pad);
  p.set(raw);
  p.fill(pad, raw.length);
  const c = emeTransform(keys.name, keys.tweak, p, false);
  return encoding === 'base32' ? b32Encode(c) : b64uEncode(c);
}

export function rclonePath(keys, encoding, path) {
  const parts = path.split('/');
  const out = [];
  for (const s of parts) {
    if (s === '') { out.push(''); continue; }
    const d = rcloneName(keys, encoding, s);
    if (d === null) return null;
    out.push(d);
  }
  return out.join('/');
}

function addNonce(n, k) {
  let c = k;
  for (let i = 0; i < 24 && c > 0; i++) {
    c += n[i];
    n[i] = c & 255;
    c = Math.floor(c / 256);
  }
}

export function rcloneIsCrypt(buf) {
  const b = new Uint8Array(buf);
  if (b.length < 32) return false;
  for (let i = 0; i < 8; i++) if (b[i] !== MAGIC[i]) return false;
  return true;
}

export function rcloneData(keys, buf) {
  const b = new Uint8Array(buf);
  if (!rcloneIsCrypt(b)) throw new Error('Not an rclone crypt file');
  const nonce = b.slice(8, 32);
  const total = b.length - 32;
  const out = [];
  let size = 0;
  for (let off = 32, i = 0; off < b.length; off += BLOCK + OVERHEAD, i++) {
    const end = Math.min(off + BLOCK + OVERHEAD, b.length);
    if (end - off <= OVERHEAD) throw new Error('Truncated encrypted file');
    const n = nonce.slice();
    addNonce(n, i);
    const plain = nacl.secretbox.open(b.subarray(off, end), n, keys.data);
    if (!plain) throw new Error('Wrong password or corrupt data');
    out.push(plain);
    size += plain.length;
  }
  const res = new Uint8Array(size);
  let o = 0;
  for (const p of out) {
    res.set(p, o);
    o += p.length;
  }
  return res;
}

export function rcloneEncData(keys, plain, nonce0) {
  const nonce = nonce0 ? nonce0.slice() : nacl.randomBytes(24);
  const parts = [MAGIC, nonce.slice()];
  for (let off = 0, i = 0; off < plain.length; off += BLOCK, i++) {
    const n = nonce.slice();
    addNonce(n, i);
    parts.push(nacl.secretbox(plain.subarray(off, Math.min(off + BLOCK, plain.length)), n, keys.data));
  }
  let len = 0;
  for (const p of parts) len += p.length;
  const res = new Uint8Array(len);
  let o = 0;
  for (const p of parts) {
    res.set(p, o);
    o += p.length;
  }
  return res;
}

const SALTED = [83, 97, 108, 116, 101, 100, 95, 95];

export function opensslIs(buf) {
  const b = new Uint8Array(buf);
  if (b.length < 32) return false;
  for (let i = 0; i < 8; i++) if (b[i] !== SALTED[i]) return false;
  return true;
}

export async function opensslData(password, buf) {
  const b = new Uint8Array(buf);
  if (!opensslIs(b)) throw new Error('Not an OpenSSL enc file');
  const salt = b.slice(8, 16);
  const bits = await pbkdf2Raw(enc.encode(password), salt, 20000, 48);
  const key = await subtle().importKey('raw', bits.slice(0, 32), 'AES-CBC', false, ['decrypt']);
  try {
    return new Uint8Array(await subtle().decrypt({ name: 'AES-CBC', iv: bits.slice(32, 48) }, key, b.slice(16)));
  } catch (e) {
    throw new Error('Wrong password or corrupt data');
  }
}

async function pbkdf2Raw(pass, salt, iter, bytes) {
  return pbkdf2(pass, salt, iter, bytes);
}

export async function opensslName(password, seg) {
  const raw = b64uDecode(seg);
  if (!raw || raw.length < 32 || !opensslIs(raw)) return null;
  try {
    return dec.decode(await opensslData(password, raw));
  } catch (e) {
    return null;
  }
}

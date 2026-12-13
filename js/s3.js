const enc = new TextEncoder();
const subtle = () => globalThis.crypto.subtle;
const EMPTY = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

function hex(buf) {
  return [...new Uint8Array(buf)].map(x => x.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(data) {
  return hex(await subtle().digest('SHA-256', typeof data === 'string' ? enc.encode(data) : data));
}

async function hmac(key, data) {
  const k = await subtle().importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await subtle().sign('HMAC', k, typeof data === 'string' ? enc.encode(data) : data));
}

function uriEncode(s, slash) {
  let o = '';
  for (const b of enc.encode(s)) {
    const c = String.fromCharCode(b);
    if (/[A-Za-z0-9\-._~]/.test(c) || (slash && c === '/')) o += c;
    else o += '%' + b.toString(16).toUpperCase().padStart(2, '0');
  }
  return o;
}

export async function signV4(o) {
  const names = Object.keys(o.headers).map(h => h.toLowerCase()).sort();
  const lower = {};
  for (const h of Object.keys(o.headers)) lower[h.toLowerCase()] = String(o.headers[h]).trim().replace(/\s+/g, ' ');
  const canonHeaders = names.map(n => n + ':' + lower[n] + '\n').join('');
  const signed = names.join(';');
  const q = Object.keys(o.query || {}).sort().map(k => uriEncode(k) + '=' + uriEncode(String(o.query[k]))).join('&');
  const canon = [o.method, o.path, q, canonHeaders, signed, o.payloadHash].join('\n');
  const day = o.amzDate.slice(0, 8);
  const scope = day + '/' + o.region + '/' + (o.service || 's3') + '/aws4_request';
  const sts = ['AWS4-HMAC-SHA256', o.amzDate, scope, await sha256Hex(canon)].join('\n');
  let k = await hmac(enc.encode('AWS4' + o.secret), day);
  k = await hmac(k, o.region);
  k = await hmac(k, o.service || 's3');
  k = await hmac(k, 'aws4_request');
  const sig = hex(await hmac(k, sts));
  return { signature: sig, signedHeaders: signed, canonical: canon, authorization: 'AWS4-HMAC-SHA256 Credential=' + o.accessKey + '/' + scope + ', SignedHeaders=' + signed + ', Signature=' + sig };
}

function amzNow() {
  return new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
}

function base(cfg) {
  let u = String(cfg.endpoint || '').trim();
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  return new URL(u.replace(/\/+$/, ''));
}

function target(cfg, key) {
  const u = base(cfg);
  const pre = u.pathname.replace(/\/+$/, '');
  const virtual = cfg.style === 'virtual';
  const host = virtual ? cfg.bucket + '.' + u.host : u.host;
  const path = pre + (virtual ? '' : '/' + uriEncode(cfg.bucket)) + '/' + uriEncode(key || '', true);
  return { origin: u.protocol + '//' + host, host, path: path.replace(/\/+$/, key ? '' : '') || '/' };
}

async function call(cfg, key, query) {
  const t = target(cfg, key);
  const date = amzNow();
  const headers = { host: t.host, 'x-amz-content-sha256': EMPTY, 'x-amz-date': date };
  const s = await signV4({ method: 'GET', path: t.path, query, headers, region: cfg.region || 'auto', accessKey: cfg.accessKey, secret: cfg.secretKey, amzDate: date, payloadHash: EMPTY });
  const qs = Object.keys(query || {}).sort().map(k => uriEncode(k) + '=' + uriEncode(String(query[k]))).join('&');
  const f = cfg.fetch || globalThis.fetch.bind(globalThis);
  const res = await f(t.origin + t.path + (qs ? '?' + qs : ''), { method: 'GET', headers: { 'x-amz-content-sha256': EMPTY, 'x-amz-date': date, authorization: s.authorization }, cache: 'no-store' });
  if (!res.ok) {
    let msg = '';
    try { msg = (await res.text()).slice(0, 300); } catch (e) { msg = ''; }
    const code = (/<Code>([^<]*)<\/Code>/.exec(msg) || [])[1];
    throw new Error('S3 ' + res.status + (code ? ' ' + code : '') + (res.status === 403 ? ' (check keys, bucket name and permissions)' : ''));
  }
  return res;
}

function unxml(s) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#x([0-9a-fA-F]+);/g, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(Number(d))).replace(/&amp;/g, '&');
}

export function parseList(xml) {
  const items = [];
  const re = /<Contents>([\s\S]*?)<\/Contents>/g;
  let m;
  while ((m = re.exec(xml))) {
    const b = m[1];
    const key = /<Key>([\s\S]*?)<\/Key>/.exec(b);
    const size = /<Size>(\d+)<\/Size>/.exec(b);
    const lm = /<LastModified>([^<]*)<\/LastModified>/.exec(b);
    if (key) items.push({ key: unxml(key[1]), size: size ? Number(size[1]) : 0, modified: lm ? lm[1] : '' });
  }
  const trunc = /<IsTruncated>true<\/IsTruncated>/.test(xml);
  const nx = /<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/.exec(xml);
  return { items, truncated: trunc, token: nx ? unxml(nx[1]) : '' };
}

export async function listAll(cfg, prefix, onPage) {
  const all = [];
  let token = '';
  for (let guard = 0; guard < 500; guard++) {
    const q = { 'list-type': '2', 'max-keys': '1000' };
    if (prefix) q.prefix = prefix;
    if (token) q['continuation-token'] = token;
    const res = await call(cfg, '', q);
    const page = parseList(await res.text());
    for (const it of page.items) all.push(it);
    if (onPage) onPage(all.length);
    if (!page.truncated || !page.token) break;
    token = page.token;
  }
  return all;
}

export async function getObject(cfg, key) {
  const res = await call(cfg, key, {});
  return new Uint8Array(await res.arrayBuffer());
}

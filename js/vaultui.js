import { store } from './store.js';
import { parse, plain } from './md.js';
import { FORMATS, emptyConfig, checkConfig, buildIndex, readEntry, resolve, isNote, isImage, forget } from './vaultcore.js';

let root = null;
let cfg = null;
let index = null;
let notify = () => {};
let stack = [];
let blobs = [];
let token = 0;
const textCache = new Map();
const dec = new TextDecoder();

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function icon(path) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('class', 'i');
  s.setAttribute('viewBox', '0 0 24 24');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', path);
  s.appendChild(p);
  return s;
}

const BACK = 'm15 18-6-6 6-6';
const CLOSE = 'M18 6 6 18M6 6l12 12';

function ensureRoot() {
  if (root) return root;
  root = el('section');
  root.id = 'vault';
  document.body.appendChild(root);
  return root;
}

function head(title, onBack, extra) {
  const h = el('header', 'vhead');
  const b = el('button');
  b.setAttribute('aria-label', 'Back');
  b.appendChild(icon(onBack ? BACK : CLOSE));
  b.addEventListener('click', onBack || close);
  h.appendChild(b);
  h.appendChild(el('div', 'vtitle', title));
  const right = el('div', 'vright');
  if (extra) for (const x of extra) right.appendChild(x);
  h.appendChild(right);
  return h;
}

function clearBlobs() {
  for (const u of blobs) URL.revokeObjectURL(u);
  blobs = [];
}

function close() {
  token++;
  clearBlobs();
  if (root) root.hidden = true;
}

async function loadCfg() {
  const saved = await store.kvGet('vaultcfg');
  cfg = Object.assign(emptyConfig(), saved || {});
  return !!saved;
}

async function saveCfg() {
  const copy = Object.assign({}, cfg);
  if (!copy.remember) copy.password = '';
  await store.kvSet('vaultcfg', copy);
}

export async function openVault(toast) {
  notify = toast || notify;
  ensureRoot().hidden = false;
  const had = await loadCfg();
  if (index && had) return showFolder('');
  if (had && checkConfig(cfg) === '') return connect(false);
  showSetup();
}

function field(card, label, key, opts) {
  const o = opts || {};
  const row = el('label', 'vf');
  row.appendChild(el('span', 'vl', label));
  let inp;
  if (o.options) {
    inp = el('select', 'dinput');
    for (const x of o.options) {
      const op = el('option', '', x.label);
      op.value = x.v;
      inp.appendChild(op);
    }
  } else {
    inp = el('input', 'dinput');
    inp.type = o.secret ? 'password' : 'text';
    inp.autocapitalize = 'off';
    inp.autocomplete = 'off';
    inp.spellcheck = false;
    if (o.ph) inp.placeholder = o.ph;
  }
  inp.value = cfg[key] || '';
  inp.addEventListener('input', () => { cfg[key] = inp.value; });
  row.appendChild(inp);
  if (o.secret) {
    const t = el('button', 'vshow', 'Show');
    t.type = 'button';
    t.addEventListener('click', () => {
      inp.type = inp.type === 'password' ? 'text' : 'password';
      t.textContent = inp.type === 'password' ? 'Show' : 'Hide';
    });
    row.appendChild(t);
  }
  card.appendChild(row);
  return inp;
}

function showSetup(msg) {
  const r = ensureRoot();
  r.textContent = '';
  r.appendChild(head('Obsidian vault', null));
  const body = el('div', 'vbody');
  const card = el('div', 'vcard');
  card.appendChild(el('p', 'vhint', 'Read-only. Your vault is fetched from your S3 bucket and decrypted on this device. Nothing is ever written to the bucket.'));
  field(card, 'Endpoint', 'endpoint', { ph: 'https://ACCOUNT.r2.cloudflarestorage.com' });
  field(card, 'Bucket name', 'bucket');
  field(card, 'Access key ID', 'accessKey');
  field(card, 'Secret access key', 'secretKey', { secret: true });
  field(card, 'URL style', 'style', { options: [{ v: 'path', label: 'Path-style' }, { v: 'virtual', label: 'Virtual-hosted' }] });
  field(card, 'Encryption', 'format', { options: FORMATS });
  field(card, 'Encryption password', 'password', { secret: true });
  field(card, 'Folder prefix in bucket (optional)', 'prefix', { ph: 'for example MyVault' });
  field(card, 'Region', 'region', { ph: 'auto' });
  field(card, 'Custom salt (rarely needed)', 'salt');
  const rem = el('label', 'vchk');
  const cb = el('input');
  cb.type = 'checkbox';
  cb.checked = cfg.remember !== false;
  cb.addEventListener('change', () => { cfg.remember = cb.checked; });
  rem.append(cb, el('span', '', 'Keep the encryption password on this device'));
  card.appendChild(rem);
  const err = el('div', 'verr', msg || '');
  card.appendChild(err);
  const go = el('button', 'dok vgo', 'Connect and read');
  go.addEventListener('click', () => {
    const e = checkConfig(cfg);
    if (e) { err.textContent = e; return; }
    connect(true);
  });
  card.appendChild(go);
  const rm = el('button', 'dno vrm', 'Remove vault from this device');
  rm.addEventListener('click', async () => {
    await clearVault();
    await loadCfg();
    ensureRoot().hidden = false;
    showSetup();
  });
  card.appendChild(rm);
  card.appendChild(el('p', 'vhint', 'Stored only in this browser on this device. It is not part of sync, backups or diagnostics. The bucket must allow cross-origin requests (CORS) from this app’s address with GET, plus the headers authorization, x-amz-date and x-amz-content-sha256.'));
  body.appendChild(card);
  r.appendChild(body);
}

function showBusy(text, onCancel) {
  const r = ensureRoot();
  r.textContent = '';
  r.appendChild(head('Obsidian vault', null));
  const body = el('div', 'vbody vbusy');
  const t = el('div', 'vstat', text);
  body.appendChild(t);
  if (onCancel) {
    const c = el('button', 'dno', 'Cancel');
    c.addEventListener('click', onCancel);
    body.appendChild(c);
  }
  r.appendChild(body);
  return s => { t.textContent = s; };
}

async function connect(save) {
  const my = ++token;
  const upd = showBusy('Connecting…', () => { token++; showSetup(); });
  try {
    const res = await buildIndex(cfg, s => upd(s), () => my !== token);
    if (my !== token) return;
    index = res;
    textCache.clear();
    if (save) await saveCfg();
    stack = [];
    showFolder('');
  } catch (e) {
    if (my !== token) return;
    index = null;
    showSetup(e && e.message ? e.message : String(e));
  }
}

function visible(e) {
  const base = e.path.slice(e.path.lastIndexOf('/') + 1);
  if (base.startsWith('_remotely-save')) return false;
  return isNote(e.path);
}

function toolbar() {
  const out = [];
  const gear = el('button');
  gear.setAttribute('aria-label', 'Connection settings');
  gear.appendChild(icon('M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z'));
  gear.addEventListener('click', () => { token++; showSetup(); });
  out.push(gear);
  return out;
}

function showFolder(dir, query) {
  token++;
  clearBlobs();
  const r = ensureRoot();
  r.textContent = '';
  const parent = dir ? dir.replace(/[^/]+\/$/, '') : null;
  r.appendChild(head(dir ? dir.slice(0, -1).split('/').pop() : 'Vault', parent === null ? null : () => showFolder(parent), toolbar()));
  const bar = el('div', 'vsearch');
  const inp = el('input', 'dinput');
  inp.type = 'search';
  inp.placeholder = 'Search note names';
  inp.value = query || '';
  inp.autocapitalize = 'off';
  bar.appendChild(inp);
  r.appendChild(bar);
  const list = el('div', 'vlist');
  r.appendChild(list);
  const notes = index.entries.filter(visible);
  const fill = () => {
    list.textContent = '';
    const q = inp.value.trim().toLowerCase();
    if (q) {
      const hits = notes.filter(e => e.path.toLowerCase().includes(q)).slice(0, 150);
      for (const e of hits) list.appendChild(row(e.path.slice(e.path.lastIndexOf('/') + 1).replace(/\.md$/i, ''), e.path.includes('/') ? e.path.slice(0, e.path.lastIndexOf('/')) : '', () => openNote(e, true)));
      const deep = el('button', 'vrow vdeep', 'Search inside all notes for “' + inp.value.trim() + '”');
      deep.addEventListener('click', () => deepSearch(inp.value.trim()));
      list.appendChild(deep);
      if (!hits.length) list.appendChild(el('p', 'vhint', 'No note names match.'));
      return;
    }
    const folders = new Set();
    const here = [];
    for (const e of notes) {
      if (!e.path.startsWith(dir)) continue;
      const rest = e.path.slice(dir.length);
      const k = rest.indexOf('/');
      if (k >= 0) folders.add(rest.slice(0, k));
      else here.push(e);
    }
    for (const f of [...folders].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))) list.appendChild(row(f, '', () => showFolder(dir + f + '/'), true));
    for (const e of here) list.appendChild(row(e.path.slice(dir.length).replace(/\.md$/i, ''), '', () => openNote(e, true)));
    if (!folders.size && !here.length) list.appendChild(el('p', 'vhint', 'No notes here.'));
    if (!dir && index.skipped) list.appendChild(el('p', 'vhint', index.skipped + ' item(s) in the bucket are not vault files and were skipped.'));
  };
  inp.addEventListener('input', fill);
  fill();
}

function row(title, sub, fn, folder) {
  const b = el('button', 'vrow' + (folder ? ' vfolder' : ''));
  b.appendChild(el('span', 'vname', (folder ? '📁 ' : '') + title));
  if (sub) b.appendChild(el('small', 'vsub', sub));
  b.addEventListener('click', fn);
  return b;
}

async function fetchText(entry) {
  if (textCache.has(entry.key)) return textCache.get(entry.key);
  const t = dec.decode(await readEntry(cfg, entry));
  textCache.set(entry.key, t);
  return t;
}

async function deepSearch(q) {
  const my = ++token;
  const notes = index.entries.filter(visible);
  const upd = showBusy('Searching 0 / ' + notes.length, () => { token++; showFolder('', q); });
  const low = q.toLowerCase();
  const hits = [];
  let next = 0;
  let done = 0;
  let failed = 0;
  const work = async () => {
    while (next < notes.length && my === token) {
      const e = notes[next++];
      try {
        const t = await fetchText(e);
        const at = t.toLowerCase().indexOf(low);
        if (at >= 0) hits.push({ e, snip: t.slice(Math.max(0, at - 30), at + q.length + 60).replace(/\s+/g, ' ') });
      } catch (x) { failed++; }
      done++;
      if (done % 5 === 0) upd('Searching ' + done + ' / ' + notes.length);
    }
  };
  await Promise.all([work(), work(), work(), work()]);
  if (my !== token) return;
  const r = ensureRoot();
  r.textContent = '';
  r.appendChild(head('Results for “' + q + '”', () => showFolder('', q)));
  const list = el('div', 'vlist');
  for (const h of hits.slice(0, 200)) list.appendChild(row(h.e.path.replace(/\.md$/i, ''), '…' + h.snip + '…', () => openNote(h.e, true, q)));
  if (!hits.length) list.appendChild(el('p', 'vhint', 'No matches.'));
  if (failed) list.appendChild(el('p', 'vhint', failed + ' note(s) could not be read.'));
  r.appendChild(list);
}

async function openNote(entry, push, mark) {
  const my = ++token;
  clearBlobs();
  if (push) stack.push(entry);
  const r = ensureRoot();
  r.textContent = '';
  const back = () => {
    token++;
    stack.pop();
    const prev = stack.pop();
    if (prev) openNote(prev, true);
    else showFolder(entry.path.includes('/') ? entry.path.slice(0, entry.path.lastIndexOf('/') + 1) : '');
  };
  const title = entry.path.slice(entry.path.lastIndexOf('/') + 1).replace(/\.md$/i, '');
  r.appendChild(head(title, back));
  const body = el('div', 'vbody vnote');
  r.appendChild(body);
  body.appendChild(el('div', 'vstat', 'Loading…'));
  let text;
  try {
    text = await fetchText(entry);
  } catch (e) {
    if (my !== token) return;
    body.textContent = '';
    body.appendChild(el('p', 'verr', e && e.message ? e.message : String(e)));
    return;
  }
  if (my !== token) return;
  body.textContent = '';
  const doc = parse(text);
  const col = el('div', 'vmd');
  renderBlocks(col, doc.blocks, entry, 0, my);
  body.appendChild(col);
  if (mark) highlight(col, mark);
}

function highlight(col, q) {
  const low = q.toLowerCase();
  const w = document.createTreeWalker(col, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (w.nextNode()) nodes.push(w.currentNode);
  let first = null;
  for (const n of nodes) {
    const at = n.nodeValue.toLowerCase().indexOf(low);
    if (at < 0) continue;
    const m = document.createElement('mark');
    m.textContent = n.nodeValue.slice(at, at + q.length);
    const after = n.splitText(at);
    after.nodeValue = after.nodeValue.slice(q.length);
    n.parentNode.insertBefore(m, after);
    if (!first) first = m;
  }
  if (first) first.scrollIntoView({ block: 'center' });
}

function renderBlocks(parent, bl, entry, depth, my) {
  for (const b of bl) {
    if (b.t === 'h') {
      const h = el('h' + Math.min(6, b.level));
      inl(h, b.kids, entry, depth, my);
      h.dataset.text = b.text.toLowerCase();
      parent.appendChild(h);
    } else if (b.t === 'p') {
      const p = el('p');
      inl(p, b.kids, entry, depth, my);
      parent.appendChild(p);
    } else if (b.t === 'hr') parent.appendChild(el('hr'));
    else if (b.t === 'code') {
      const pre = el('pre');
      const c = el('code', '', b.v);
      pre.appendChild(c);
      parent.appendChild(pre);
    } else if (b.t === 'quote') {
      const q = el('blockquote');
      renderBlocks(q, b.kids, entry, depth, my);
      parent.appendChild(q);
    } else if (b.t === 'callout') {
      const d = el(b.fold ? 'details' : 'div', 'callout ck-' + b.kind.replace(/[^a-z]/g, ''));
      if (b.fold === '+') d.open = true;
      const t = el(b.fold ? 'summary' : 'div', 'ctitle', b.title || b.kind.charAt(0).toUpperCase() + b.kind.slice(1));
      d.appendChild(t);
      const inner = el('div', 'cbody');
      renderBlocks(inner, b.kids, entry, depth, my);
      d.appendChild(inner);
      parent.appendChild(d);
    } else if (b.t === 'list') parent.appendChild(renderList(b, entry, depth, my));
    else if (b.t === 'table') {
      const wrap = el('div', 'tblwrap');
      const tb = el('table', 'rtable');
      const hr = el('tr');
      b.head.forEach((c, k) => {
        const th = el('th');
        if (b.align[k]) th.style.textAlign = b.align[k];
        inl(th, c, entry, depth, my);
        hr.appendChild(th);
      });
      tb.appendChild(hr);
      for (const row0 of b.rows) {
        const tr = el('tr');
        row0.forEach((c, k) => {
          const td = el('td');
          if (b.align[k]) td.style.textAlign = b.align[k];
          inl(td, c, entry, depth, my);
          tr.appendChild(td);
        });
        tb.appendChild(tr);
      }
      wrap.appendChild(tb);
      parent.appendChild(wrap);
    }
  }
}

function renderList(b, entry, depth, my) {
  const l = el(b.ordered ? 'ol' : 'ul');
  if (b.ordered && b.start > 1) l.start = b.start;
  for (const it of b.items) {
    const li = el('li');
    if (it.task) {
      li.className = 'task';
      const cb = el('input');
      cb.type = 'checkbox';
      cb.checked = it.checked;
      cb.disabled = true;
      li.appendChild(cb);
    }
    const span = el('span');
    inl(span, it.kids, entry, depth, my);
    li.appendChild(span);
    if (it.sub) li.appendChild(renderList(it.sub, entry, depth, my));
    l.appendChild(li);
  }
  return l;
}

function safeUrl(u) {
  return /^(https?:|mailto:)/i.test(u) ? u : '';
}

function inl(parent, nodes, entry, depth, my) {
  for (const n of nodes) {
    if (n.t === 'text') {
      const parts = n.v.split('\n');
      parts.forEach((s, i) => {
        if (i) parent.appendChild(el('br'));
        if (s) parent.appendChild(document.createTextNode(s));
      });
    } else if (n.t === 'code') parent.appendChild(el('code', '', n.v));
    else if (n.t === 'b' || n.t === 'i' || n.t === 's' || n.t === 'mark') {
      const e = el(n.t === 'b' ? 'strong' : n.t === 'i' ? 'em' : n.t === 's' ? 'del' : 'mark');
      inl(e, n.kids, entry, depth, my);
      parent.appendChild(e);
    } else if (n.t === 'tag') parent.appendChild(el('span', 'vtag', '#' + n.v));
    else if (n.t === 'a') {
      const href = safeUrl(n.url);
      if (href) {
        const a = el('a');
        a.href = href;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        inl(a, n.kids, entry, depth, my);
        parent.appendChild(a);
      } else {
        const hit = resolve(index.entries, n.url, entry.path);
        if (hit && isNote(hit.path)) parent.appendChild(wikilink(hit, plain(n.kids), n.url));
        else inl(parent, n.kids, entry, depth, my);
      }
    } else if (n.t === 'wl') {
      const hit = resolve(index.entries, n.target, entry.path);
      if (hit && isNote(hit.path)) parent.appendChild(wikilink(hit, n.label, n.target));
      else parent.appendChild(el('span', 'wl miss', n.label));
    } else if (n.t === 'embed' || n.t === 'img') {
      const target = n.t === 'embed' ? n.target : n.url;
      const href = n.t === 'img' ? safeUrl(target) : '';
      if (href) {
        const im = el('img', 'vimg');
        im.alt = n.alt || '';
        im.loading = 'lazy';
        im.referrerPolicy = 'no-referrer';
        im.src = href;
        parent.appendChild(im);
        continue;
      }
      const hit = resolve(index.entries, target, entry.path);
      if (!hit) { parent.appendChild(el('span', 'wl miss', '![[' + target + ']]')); continue; }
      if (isImage(hit.path)) parent.appendChild(imageEl(hit, n.size, n.alt, my));
      else if (isNote(hit.path) && depth < 2) {
        const box = el('div', 'vembed');
        box.appendChild(el('div', 'vembt', hit.path.replace(/\.md$/i, '')));
        parent.appendChild(box);
        fetchText(hit).then(t => {
          if (my !== token) return;
          const sec = pickSection(t, target);
          renderBlocks(box, parse(sec).blocks, hit, depth + 1, my);
        }).catch(() => box.appendChild(el('p', 'verr', 'Could not load this note')));
      } else parent.appendChild(el('span', 'wl', hit.path));
    }
  }
}

function pickSection(text, target) {
  const k = String(target).indexOf('#');
  if (k < 0 || String(target)[k + 1] === '^') return text;
  const want = target.slice(k + 1).trim().toLowerCase();
  const lines = text.split('\n');
  let start = -1;
  let lvl = 0;
  for (let i = 0; i < lines.length; i++) {
    const m = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(lines[i]);
    if (!m) continue;
    if (start < 0 && m[2].toLowerCase() === want) { start = i; lvl = m[1].length; continue; }
    if (start >= 0 && m[1].length <= lvl) return lines.slice(start, i).join('\n');
  }
  return start >= 0 ? lines.slice(start).join('\n') : text;
}

function wikilink(hit, label, target) {
  const a = el('a', 'wl', label || hit.path);
  a.setAttribute('role', 'link');
  a.addEventListener('click', async ev => {
    ev.preventDefault();
    await openNote(hit, true);
    const k = String(target).indexOf('#');
    if (k >= 0 && target[k + 1] !== '^') {
      const want = target.slice(k + 1).trim().toLowerCase();
      const h = [...document.querySelectorAll('#vault .vmd h1,#vault .vmd h2,#vault .vmd h3,#vault .vmd h4,#vault .vmd h5,#vault .vmd h6')].find(x => x.dataset.text === want);
      if (h) h.scrollIntoView({ block: 'start' });
    }
  });
  return a;
}

function mime(p) {
  const e = p.slice(p.lastIndexOf('.') + 1).toLowerCase();
  return { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif', svg: 'image/svg+xml' }[e] || 'application/octet-stream';
}

function imageEl(hit, size, alt, my) {
  const box = el('span', 'vimgbox');
  const im = el('img', 'vimg');
  im.alt = alt || hit.path;
  const w = parseInt(size, 10);
  if (w > 0) im.style.width = Math.min(w, 900) + 'px';
  box.appendChild(im);
  const load = () => {
    readEntry(cfg, hit).then(bytes => {
      if (my !== token) return;
      const u = URL.createObjectURL(new Blob([bytes], { type: mime(hit.path) }));
      blobs.push(u);
      im.src = u;
    }).catch(() => { box.textContent = '[image could not be loaded: ' + hit.path + ']'; });
  };
  if ('IntersectionObserver' in window) {
    const ob = new IntersectionObserver(es => {
      if (es.some(x => x.isIntersecting)) { ob.disconnect(); load(); }
    }, { rootMargin: '300px' });
    ob.observe(box);
  } else load();
  return box;
}

export async function clearVault() {
  await store.kvDel('vaultcfg');
  forget();
  index = null;
  textCache.clear();
  cfg = null;
  if (root) root.hidden = true;
}

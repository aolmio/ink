import { store } from './store.js';
import { randomId, seal, open, toB64, fromB64 } from './crypto.js';
import { Drive } from './drive.js';
import { runSync, nowIso, pendingCount } from './sync.js';
import { searchRecords } from './lifesearch.js';
import { memoryForm } from './journalui.js';
import { capSheet } from './flowui.js';
import { readReturn, hasToken, ensureToken, finishCode, workerOn, workerUrl, setWorkerUrl, everSignedIn, signOut, startSignIn, redirectUri, probeWorker, embedded } from './auth.js';
import { recognize } from './recog.js';
import { render, bbox, hit, measure, fitText, docBounds, lum, hasMap } from './ink.js';
import { CONFIG } from './config.js';
import { initLife, lifeRecs, replaceLife, mergeLife } from './life.js';
import { initLifeUI, openLife, closeLife, lifeOpen, showDiary } from './lifeui.js';
import { initJournal } from './journalui.js';
import { initBrain } from './brainui.js';
import { initFlow } from './flowui.js';
import { initLearn } from './learnui.js';
import { kit } from './lifekit.js';
import { pick, ask, sure, palette } from './dialogs.js';
import { dropLimits, applyDrop } from './dragplan.js';
import { splitLinks, resolveLink, backlinksFor } from './pagelinks.js';
import { buildIndex } from './sindex.js';
import { captureFromQuery, captureLink } from './quick.js';
import { makeThumb } from './thumbs.js';
import { binAdd, binRestore, binPurge, binSheet } from './bin.js';
import { openVault } from './vaultui.js';
import { textOf, plainOf, searchIndex, findItems, appendMarked, matchRanges, appendRanged } from './reader.js';

const $ = id => document.getElementById(id);
const cv = $('cv');
const ctx = cv.getContext('2d');

const LANGS = [
  { code: 'my', label: 'အမြ', name: 'Burmese', space: false },
  { code: 'th', label: 'ไทย', name: 'Thai', space: false },
  { code: 'zh_CN', label: '中', name: 'Chinese', space: false },
  { code: 'en', label: 'EN', name: 'English', space: true }
];

const WIDTHS = [2, 3, 5, 8];
const PUNCT = ['၊', '။', '.', ',', '?', '!', ':', ';', '“', '”', ' ', '⌫'];

const S = {
  ents: [],
  nb: '',
  sec: '',
  page: '',
  doc: null,
  tool: 'pen',
  lang: 'my',
  color: '#1f2937',
  width: 3,
  clientId: CONFIG.clientId || '',
  undo: [],
  redo: [],
  pass: '',
  syncing: false,
  mode: 'read',
  startMode: 'read',
  zoomMode: 'fit',
  theme: 'paper',
  view: 'ink',
  textSize: 20,
  q: '',
  hl: [],
  index: null,
  dirty: false,
  bb: null
};

const view = { zoom: 1, px: 0, py: 0, dpr: 1 };
let cssW = 0, cssH = 0;
let live = null;
let dirtyDraw = true;
let saveTimer = null;
let convTimer = null;
let syncTimer = null;
let converting = false;
let lastSize = 0;
let sugTimer = null;

function logError(m) {
  store.kvGet('errlog').then(l => {
    l = l || [];
    l.push(new Date().toISOString() + ' ' + String(m).slice(0, 300));
    return store.kvSet('errlog', l.slice(-20));
  }).catch(() => { });
}

window.addEventListener('error', e => logError((e.message || 'error') + ' @' + (e.filename || '').split('/').pop() + ':' + (e.lineno || 0)));
window.addEventListener('unhandledrejection', e => logError('promise: ' + ((e.reason && e.reason.message) || e.reason)));

async function diagnostics() {
  const st = (await store.kvGet('sync')) || {};
  const ents = await store.entsAll();
  const recs = Object.values(lifeRecs());
  const bin = (await store.kvGet('bin')) || [];
  const keys = window.caches ? await caches.keys().catch(() => []) : [];
  const est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate().catch(() => null) : null;
  const errs = (await store.kvGet('errlog')) || [];
  const lb = await store.kvGet('lastBackup');
  const L = [];
  L.push('Inkloom ' + CONFIG.version + ' (PWA)');
  L.push('Cache: ' + (keys.join(', ') || 'none'));
  L.push('Time: ' + new Date().toISOString());
  L.push('Standalone: ' + (window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches));
  L.push('Online: ' + navigator.onLine);
  L.push('Agent: ' + navigator.userAgent);
  L.push('Signed in: ' + hasToken() + ', ever: ' + everSignedIn() + ', service: ' + (workerOn() ? 'worker' : S.clientId ? 'client id' : 'none'));
  L.push('Last sync: ' + (st.last || 'never'));
  L.push('Last result: ' + (st.lastStats ? JSON.stringify(st.lastStats) : 'none'));
  L.push('Waiting changes: ' + (await pendingCount(store).catch(() => '?')));
  L.push('Last error: ' + (lastSyncError || 'none'));
  L.push('Notebooks ' + ents.filter(e => e.type === 'nb').length + ', sections ' + ents.filter(e => e.type === 'sec').length + ', pages ' + ents.filter(e => e.type === 'page').length);
  L.push('Second Brain records ' + recs.filter(r => !r.del).length + ', deleted ' + recs.filter(r => r.del).length);
  L.push('Recently deleted entries: ' + bin.length);
  L.push('Last backup: ' + (lb ? new Date(lb).toISOString() : 'never'));
  if (est) L.push('Storage: ' + Math.round((est.usage || 0) / 1048576) + ' MB of ' + Math.round((est.quota || 0) / 1048576) + ' MB');
  L.push('Recent errors:' + (errs.length ? '\n' + errs.join('\n') : ' none'));
  return L.join('\n');
}

async function copyDiagnostics() {
  const text = await diagnostics();
  try {
    await navigator.clipboard.writeText(text);
    toast('Diagnostics copied');
  } catch (e) {
    const box = $('diag');
    box.hidden = false;
    box.textContent = text;
    toast('Select the text below and copy it', 3500);
  }
}

function toast(text, ms = 2200, act) {
  const t = $('toast');
  t.textContent = text;
  t.classList.toggle('act', !!act);
  if (act) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = act.label;
    b.addEventListener('click', ev => {
      ev.stopPropagation();
      clearTimeout(toast.h);
      t.classList.remove('show');
      act.fn();
    });
    t.appendChild(b);
  }
  t.classList.add('show');
  clearTimeout(toast.h);
  toast.h = setTimeout(() => t.classList.remove('show'), ms);
}

function status(text, ms = 2500) {
  const s = $('status');
  s.textContent = text;
  s.classList.add('show');
  clearTimeout(status.h);
  if (ms) status.h = setTimeout(() => s.classList.remove('show'), ms);
}

function redraw() {
  dirtyDraw = true;
}

function loop() {
  if (dirtyDraw && S.doc) {
    dirtyDraw = false;
    render(ctx, S.doc, view, cssW, cssH, live, redraw);
    drawHighlights();
  }
  requestAnimationFrame(loop);
}

function resize() {
  const r = cv.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return;
  cssW = r.width;
  cssH = r.height;
  view.dpr = Math.min(3, window.devicePixelRatio || 1);
  cv.width = Math.round(cssW * view.dpr);
  cv.height = Math.round(cssH * view.dpr);
  clampView();
  redraw();
}

function toWorld(x, y) {
  return { X: (x - view.px) / view.zoom, Y: (y - view.py) / view.zoom };
}

function newDoc(name) {
  return { Name: name, Items: [], Zoom: 1, PanX: 0, PanY: 0, Background: null, Grid: true, Snap: true, Sketch: false, Paper: 'Lined', Bookmarks: [], PaperSize: 36, Layout: null };
}

function kids(parent, type) {
  return S.ents.filter(e => e.parent === parent && e.type === type).sort((a, b) => (a.order || 0) - (b.order || 0));
}

function ent(id) {
  return S.ents.find(e => e.id === id);
}

async function loadEnts() {
  S.ents = await store.entsAll();
}

let PINS = [];
let RECENT = [];
const RECENT_MAX = 6;

async function loadNav() {
  const p = await store.kvGet('pins');
  const r = await store.kvGet('recent');
  PINS = Array.isArray(p) ? p : [];
  RECENT = Array.isArray(r) ? r : [];
}

function liveIds(list) {
  return list.filter(id => { const e = ent(id); return e && e.type === 'page'; });
}

function pathOf(e) {
  const sec = ent(e.parent);
  const nb = sec ? ent(sec.parent) : null;
  return [nb ? nb.name : '', sec ? sec.name : ''].filter(Boolean).join(' \u203A ');
}

async function togglePin(id) {
  if (PINS.includes(id)) PINS = PINS.filter(x => x !== id);
  else PINS = [id].concat(PINS.filter(x => x !== id));
  await store.kvSet('pins', PINS);
  buildTree();
}

async function noteRecent(id) {
  RECENT = [id].concat(RECENT.filter(x => x !== id)).slice(0, RECENT_MAX + 2);
  await store.kvSet('recent', RECENT);
}

async function thumbInto(img, id) {
  try {
    const rev = (await store.docRev(id)) || '';
    const hit = await store.kvGet('th:' + id);
    if (hit && hit.r === rev && hit.u) { img.src = hit.u; return; }
    const doc = await store.docGet(id);
    if (!doc) return;
    const u = makeThumb(doc, render, docBounds, 96, 128);
    await store.kvSet('th:' + id, { r: rev, u });
    img.src = u;
  } catch (e) { }
}

function snapKids(parent, type) {
  return kids(parent, type).map(x => ({ id: x.id, order: x.order | 0, level: x.level | 0 }));
}

async function applySnap(snap) {
  const t = nowIso();
  for (const x of snap) {
    const e = ent(x.id);
    if (!e) continue;
    if ((e.order | 0) !== x.order || (e.level | 0) !== x.level) {
      e.order = x.order;
      e.level = x.level;
      e.modified = t;
      await store.entPut(e);
    }
  }
}

async function undoOrder(snap) {
  await loadEnts();
  await applySnap(snap);
  await loadEnts();
  buildTree();
  saveSoon();
  toast('Undone');
}

async function seed() {
  const t = nowIso();
  const nb = { id: randomId(10), type: 'nb', parent: '', name: 'My Notebook', color: '#1D4ED8', group: '', order: 0, level: 0, tags: [], modified: t };
  const sc = { id: randomId(10), type: 'sec', parent: nb.id, name: 'Notes', color: '#0F766E', group: '', order: 0, level: 0, tags: [], modified: t };
  const pg = { id: randomId(10), type: 'page', parent: sc.id, name: 'Untitled page', color: '', group: '', order: 0, level: 0, tags: [], modified: t };
  for (const e of [nb, sc, pg]) await store.entPut(e);
  await store.docPut(pg.id, newDoc(pg.name));
}

async function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  if (!S.doc || !S.page) return;
  if (!S.dirty) {
    await store.kvSet('cur', { nb: S.nb, sec: S.sec, page: S.page });
  noteRecent(S.page).catch(() => { });
    return;
  }
  S.dirty = false;
  S.index = null;
  S.doc.Zoom = view.zoom;
  S.doc.PanX = view.px;
  S.doc.PanY = view.py;
  const e = ent(S.page);
  if (e) {
    e.modified = nowIso();
    await store.entPut(e);
  }
  await store.docPut(S.page, S.doc);
  await store.kvSet('cur', { nb: S.nb, sec: S.sec, page: S.page });
  refreshPending();
}

function saveSoon() {
  S.dirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 600);
  clearTimeout(syncTimer);
  if (hasToken()) syncTimer = setTimeout(() => doSync(false), 15000);
}

function pushUndo() {
  S.undo.push(JSON.stringify(S.doc.Items));
  if (S.undo.length > 60) S.undo.shift();
  S.redo = [];
}

function undo() {
  if (!S.undo.length) return;
  S.redo.push(JSON.stringify(S.doc.Items));
  S.doc.Items = JSON.parse(S.undo.pop());
  redraw();
  saveSoon();
}

function redo() {
  if (!S.redo.length) return;
  S.undo.push(JSON.stringify(S.doc.Items));
  S.doc.Items = JSON.parse(S.redo.pop());
  redraw();
  saveSoon();
}

async function openPage(id, opts) {
  await saveNow();
  if (!opts || !opts.q) { S.q = ''; S.hl = []; }
  const e = ent(id);
  if (!e) return;
  const sec = ent(e.parent);
  const nb = sec ? ent(sec.parent) : null;
  let doc = await store.docGet(id);
  if (!doc) { doc = newDoc(e.name); await store.docPut(id, doc); }
  if (!Array.isArray(doc.Items)) doc.Items = [];
  S.page = id;
  S.sec = sec ? sec.id : '';
  S.nb = nb ? nb.id : '';
  S.doc = doc;
  S.undo = [];
  S.redo = [];
  view.zoom = doc.Zoom || 1;
  view.px = doc.PanX || 0;
  view.py = doc.PanY || 0;
  if (!doc.Zoom && !doc.PanX && !doc.PanY) { view.zoom = 1; view.px = 8; view.py = 8; }
  $('title').textContent = e.name;
  await store.kvSet('cur', { nb: S.nb, sec: S.sec, page: S.page });
  S.bb = null;
  if (S.view === 'text' && hasMap(doc)) { S.autoInk = true; showView('ink'); }
  else if (S.autoInk && !hasMap(doc)) { S.autoInk = false; showView('text'); }
  if (S.mode === 'read') applyZoomMode();
  if (opts && opts.q) { S.q = opts.q; S.hl = findItems(doc, opts.q); }
  if (opts && opts.end && S.view !== 'text') scrollEnd();
  redraw();
  revealCur();
  buildTree();
  if (S.view === 'text') renderTextView(opts && opts.end);
  else if (S.hl.length) focusHit();
}

function firstPage() {
  for (const nb of kids('', 'nb'))
    for (const sc of kids(nb.id, 'sec')) {
      const p = kids(sc.id, 'page')[0];
      if (p) return p.id;
    }
  return '';
}

const O = { nb: '', sec: '', pg: new Set() };
const MAXD = 4;
const NB_COLORS = ['#1D4ED8', '#0F766E', '#7C3AED', '#BE185D', '#C2410C', '#A16207', '#15803D', '#475569'];

function pageTree(secId) {
  const out = [];
  const stack = [];
  for (const p of kids(secId, 'page')) {
    const lv = Math.max(0, p.level | 0);
    while (stack.length && stack[stack.length - 1].lv >= lv) stack.pop();
    const parent = stack.length ? stack[stack.length - 1].node : null;
    const node = { p, depth: Math.min(stack.length, MAXD), parent, kids: 0 };
    if (parent) parent.kids++;
    out.push(node);
    stack.push({ lv, node });
  }
  return out;
}

function subEnd(nodes, i) {
  let j = i + 1;
  while (j < nodes.length && nodes[j].depth > nodes[i].depth) j++;
  return j;
}

function revealCur() {
  const e = ent(S.page);
  const sec = e ? ent(e.parent) : null;
  if (!sec) return;
  O.nb = sec.parent;
  O.sec = sec.id;
  const nodes = pageTree(sec.id);
  const me = nodes.find(n => n.p.id === e.id);
  for (let n = me && me.parent; n; n = n.parent) O.pg.add(n.p.id);
}

function svgChev() {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', 'M9 5l7 7-7 7');
  s.appendChild(p);
  return s;
}

function buildTree() {
  const root = $('tree');
  root.textContent = '';
  const cur = ent(S.page);
  const curSec = cur ? ent(cur.parent) : null;
  const curNb = curSec ? ent(curSec.parent) : null;
  if (cur && curSec && curNb) {
    const nodes = pageTree(curSec.id);
    const chain = [];
    for (let n = nodes.find(x => x.p.id === cur.id); n; n = n.parent) chain.unshift(n.p.name);
    const c = document.createElement('div');
    c.className = 'crumb';
    c.textContent = [curNb.name, curSec.name].concat(chain).join('  ›  ');
    root.appendChild(c);
  }
  const quick = (label, ids) => {
    if (!ids.length) return;
    const h = document.createElement('div');
    h.className = 'qh';
    h.textContent = label;
    root.appendChild(h);
    for (const id of ids) {
      const e = ent(id);
      const d = document.createElement('div');
      d.className = 'pg quick' + (id === S.page ? ' cur' : '');
      const t = document.createElement('span');
      t.className = 't';
      t.textContent = e.name;
      const w = document.createElement('span');
      w.className = 'where';
      w.textContent = pathOf(e);
      const b = document.createElement('button');
      b.className = 'tree-btn pinb' + (PINS.includes(id) ? ' on' : '');
      b.setAttribute('aria-label', PINS.includes(id) ? 'Unpin' : 'Pin to top');
      b.textContent = PINS.includes(id) ? '\u2605' : '\u2606';
      b.addEventListener('click', ev => { ev.stopPropagation(); togglePin(id); });
      const th = document.createElement('img');
      th.className = 'th';
      th.alt = '';
      thumbInto(th, id);
      d.append(th, t, w, b);
      d.addEventListener('click', async () => { closeDrawer(); await openPage(id); });
      root.appendChild(d);
    }
  };
  quick('Pinned', liveIds(PINS));
  quick('Recent', liveIds(RECENT).filter(id => id !== S.page && !PINS.includes(id)).slice(0, 4));
  const mk = (cls, text, onTap, onMenu, count, hasKids, isOpen) => {
    const d = document.createElement('div');
    d.className = cls + (isOpen ? ' open' : '');
    const ch = document.createElement('span');
    ch.className = 'chev' + (hasKids === false ? ' none' : '');
    if (hasKids !== false) ch.appendChild(svgChev());
    d.appendChild(ch);
    return { d, ch, finish() {
      const t = document.createElement('span');
      t.className = 't';
      t.textContent = text;
      d.appendChild(t);
      if (count != null) {
        const n = document.createElement('span');
        n.className = 'cnt';
        n.textContent = count;
        d.appendChild(n);
      }
      const b = document.createElement('button');
      b.className = 'tree-btn';
      b.setAttribute('aria-label', 'Options');
      b.textContent = '⋯';
      b.addEventListener('click', ev => { ev.stopPropagation(); onMenu(); });
      d.appendChild(b);
      d.addEventListener('click', onTap);
      return d;
    } };
  };
  for (const nb of kids('', 'nb')) {
    const secs = kids(nb.id, 'sec');
    const isOpen = O.nb === nb.id;
    const r = mk('nb', nb.name, () => { O.nb = isOpen ? '' : nb.id; if (!isOpen) { const c2 = ent(S.sec); O.sec = c2 && c2.parent === nb.id ? c2.id : (secs[0] ? secs[0].id : ''); } buildTree(); }, () => menuFor(nb), secs.length, true, isOpen);
    const row = r.finish();
    row.style.setProperty('--c', nb.color || '#0f766e');
    root.appendChild(row);
    if (!isOpen) continue;
    for (const sc of secs) {
      const sOpen = O.sec === sc.id;
      const pgs = kids(sc.id, 'page');
      const sr = mk('sec', sc.name, () => { O.sec = sOpen ? '' : sc.id; buildTree(); }, () => menuFor(sc), pgs.length, true, sOpen).finish();
      sr.style.setProperty('--sc', sc.color || '#0F766E');
      const sw = document.createElement('span');
      sw.className = 'sw';
      sr.insertBefore(sw, sr.children[1]);
      root.appendChild(sr);
      if (!sOpen) continue;
      const wrap = document.createElement('div');
      wrap.className = 'pages';
      const nodes = pageTree(sc.id);
      const rows = [];
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        let hidden = false;
        for (let a = n.parent; a; a = a.parent) if (!O.pg.has(a.p.id)) hidden = true;
        if (hidden) continue;
        const pOpen = O.pg.has(n.p.id);
        const pr = mk('pg' + (n.depth ? ' sub' : '') + (n.p.id === S.page ? ' cur' : ''), n.p.name, async () => { closeDrawer(); await openPage(n.p.id); }, () => menuFor(n.p, nodes), n.kids ? n.kids : null, n.kids > 0, pOpen);
        const d = pr.finish();
        for (let g = 0; g < n.depth; g++) {
          const gd = document.createElement('i');
          gd.className = 'gd';
          d.insertBefore(gd, d.firstChild);
        }
        if (n.kids > 0) pr.ch.addEventListener('click', ev => { ev.stopPropagation(); if (O.pg.has(n.p.id)) O.pg.delete(n.p.id); else O.pg.add(n.p.id); buildTree(); });
        if (n.p.dev === 'win' || n.p.dev === 'pwa') {
          const bd = document.createElement('span');
          bd.className = 'dev';
          bd.textContent = n.p.dev === 'win' ? 'Windows' : 'iPhone';
          d.insertBefore(bd, d.querySelector('.cnt') || d.querySelector('.tree-btn'));
        }
        const grip = document.createElement('span');
        grip.className = 'grip';
        grip.setAttribute('aria-label', 'Drag to move');
        grip.addEventListener('click', ev => ev.stopPropagation());
        grip.addEventListener('pointerdown', ev => { ev.preventDefault(); ev.stopPropagation(); beginDrag(ev, sc, nodes, i, rows, wrap, grip); });
        d.insertBefore(grip, d.querySelector('.tree-btn'));
        rows.push({ d, k: i });
        wrap.appendChild(d);
      }
      root.appendChild(wrap);
    }
  }
  updateReader();
}

const GD = 21;

function beginDrag(ev, sec, nodes, i, rows, wrap, grip) {
  const end = subEnd(nodes, i);
  const depths = nodes.map(n => n.depth);
  const tree = $('tree');
  const srcRow = rows.find(r => r.k === i).d;
  const srcRect = srcRow.getBoundingClientRect();
  const startX = ev.clientX;
  const ghost = srcRow.cloneNode(true);
  ghost.classList.add('ghost');
  ghost.style.width = srcRect.width + 'px';
  ghost.style.left = srcRect.left + 'px';
  ghost.style.top = srcRect.top + 'px';
  document.body.appendChild(ghost);
  for (const r of rows) if (r.k >= i && r.k < end) r.d.classList.add('lift');
  const line = document.createElement('div');
  line.className = 'dropline';
  line.hidden = true;
  wrap.appendChild(line);
  let cx = ev.clientX;
  let cy = ev.clientY;
  let plan = null;
  let raf = 0;
  try { grip.setPointerCapture(ev.pointerId); } catch (e) { }
  const frame = () => {
    const tr = tree.getBoundingClientRect();
    if (cy < tr.top + 48) tree.scrollTop -= 10;
    else if (cy > tr.bottom - 48) tree.scrollTop += 10;
    ghost.style.top = (cy - srcRect.height / 2) + 'px';
    plan = null;
    line.hidden = true;
    let hit = null;
    for (const r of rows) {
      if (r.k >= i && r.k < end) continue;
      const b = r.d.getBoundingClientRect();
      if (cy >= b.top && cy < b.bottom) { hit = { r, b }; break; }
    }
    if (hit) {
      const upper = cy < hit.b.top + hit.b.height / 2;
      const n = nodes[hit.r.k];
      let at;
      if (upper) at = hit.r.k;
      else at = n.kids > 0 && !O.pg.has(n.p.id) ? subEnd(nodes, hit.r.k) : hit.r.k + 1;
      if (!(at > i && at < end)) {
        const lim = dropLimits(depths, i, end, at, MAXD);
        const want = depths[i] + Math.round((cx - startX) / GD);
        const depth = Math.max(lim.min, Math.min(lim.max, want));
        plan = { at, depth };
        const wr = wrap.getBoundingClientRect();
        const y = upper ? hit.b.top : hit.b.bottom;
        line.hidden = false;
        line.style.top = (y - wr.top) + 'px';
        line.style.left = (4 + depth * GD) + 'px';
      }
    }
    raf = requestAnimationFrame(frame);
  };
  const onMove = e2 => { cx = e2.clientX; cy = e2.clientY; };
  const finish = async cancel => {
    cancelAnimationFrame(raf);
    grip.removeEventListener('pointermove', onMove);
    grip.removeEventListener('pointerup', onUp);
    grip.removeEventListener('pointercancel', onCancel);
    ghost.remove();
    line.remove();
    for (const r of rows) r.d.classList.remove('lift');
    if (cancel || !plan) return;
    const pl = plan;
    await reshape(sec, (nodes2, items2) => {
      const res = applyDrop(nodes2.map(n => n.depth), i, end, pl.at, pl.depth);
      const old = items2.slice();
      for (let k = 0; k < res.order.length; k++) {
        items2[k] = old[res.order[k]];
        items2[k].depth = res.depths[k];
      }
      let need = res.depths[res.pos];
      for (let k = res.pos - 1; k >= 0 && need > 0; k--) {
        if (items2[k].depth < need) { O.pg.add(items2[k].p.id); need = items2[k].depth; }
      }
    }, 'Moved \u201C' + nodes[i].p.name + '\u201D');
  };
  const onUp = () => finish(false);
  const onCancel = () => finish(true);
  grip.addEventListener('pointermove', onMove);
  grip.addEventListener('pointerup', onUp);
  grip.addEventListener('pointercancel', onCancel);
  raf = requestAnimationFrame(frame);
}

function newEnt(type, parent, name, extra) {
  return Object.assign({ id: randomId(10), type, parent, name, color: '', group: '', order: 0, level: 0, tags: [], modified: nowIso() }, extra || {});
}

async function writeOrder(items) {
  const t = nowIso();
  let n = 0;
  for (let i = 0; i < items.length; i++) {
    const p = items[i].p;
    const lv = items[i].depth;
    if ((p.order | 0) !== i || (p.level | 0) !== lv) {
      p.order = i;
      p.level = lv;
      p.modified = t;
      await store.entPut(p);
      n++;
    }
  }
  return n;
}

async function addPage(sec, nodes, after, depth, label) {
  const name = await ask(label, 'Untitled page', { ok: 'Create' });
  if (!name) return;
  const flat = (nodes || pageTree(sec.id)).map(n => ({ p: n.p, depth: n.depth }));
  let at = flat.length;
  if (after) {
    const full = nodes || pageTree(sec.id);
    const i = full.findIndex(n => n.p.id === after.id);
    at = subEnd(full, i);
  }
  const e = newEnt('page', sec.id, name, { order: at, level: depth });
  flat.splice(at, 0, { p: e, depth });
  await store.entPut(e);
  await store.docPut(e.id, newDoc(e.name));
  await writeOrder(flat);
  await loadEnts();
  if (after) O.pg.add(after.id);
  O.sec = sec.id;
  O.nb = sec.parent;
  closeDrawer();
  await openPage(e.id);
  saveSoon();
}

async function addSection(nb) {
  const name = await ask('New section', 'Notes', { ok: 'Create' });
  if (!name) return;
  const list = kids(nb.id, 'sec');
  const sc = newEnt('sec', nb.id, name, { color: '#0F766E', order: list.length ? list[list.length - 1].order + 1 : 0 });
  const pg = newEnt('page', sc.id, 'Untitled page');
  await store.entPut(sc);
  await store.entPut(pg);
  await store.docPut(pg.id, newDoc(pg.name));
  await loadEnts();
  O.nb = nb.id;
  O.sec = sc.id;
  closeDrawer();
  await openPage(pg.id);
  saveSoon();
}

async function addNotebook() {
  const name = await ask('New notebook', 'New notebook', { ok: 'Create' });
  if (!name) return;
  const list = kids('', 'nb');
  const nb = newEnt('nb', '', name, { color: '#1D4ED8', order: list.length ? list[list.length - 1].order + 1 : 0 });
  const sc = newEnt('sec', nb.id, 'Notes', { color: '#0F766E' });
  const pg = newEnt('page', sc.id, 'Untitled page');
  for (const e of [nb, sc, pg]) await store.entPut(e);
  await store.docPut(pg.id, newDoc(pg.name));
  await loadEnts();
  O.nb = nb.id;
  O.sec = sc.id;
  closeDrawer();
  await openPage(pg.id);
  saveSoon();
}

async function descendants(e) {
  const out = [e];
  for (const c of S.ents.filter(x => x.parent === e.id)) out.push(...(await descendants(c)));
  return out;
}

async function afterDelete() {
  await loadEnts();
  if (!ent(S.page)) {
    let id = firstPage();
    if (!id) { await seed(); await loadEnts(); id = firstPage(); }
    S.page = '';
    await openPage(id);
  }
  await loadEnts();
  buildTree();
  saveSoon();
}

async function rename(e) {
  const n = await ask('Rename ' + (e.type === 'nb' ? 'notebook' : e.type === 'sec' ? 'section' : 'page'), e.name);
  if (!n) return;
  e.name = n;
  e.modified = nowIso();
  await store.entPut(e);
  if (e.id === S.page) $('title').textContent = e.name;
  await loadEnts();
  buildTree();
  saveSoon();
}

async function moveSibling(e, dir) {
  const list = kids(e.parent, e.type);
  const i = list.findIndex(x => x.id === e.id);
  const j = i + dir;
  if (j < 0 || j >= list.length) return;
  const snap = snapKids(e.parent, e.type);
  [list[i], list[j]] = [list[j], list[i]];
  const t = nowIso();
  for (let k = 0; k < list.length; k++) {
    if ((list[k].order | 0) !== k) { list[k].order = k; list[k].modified = t; await store.entPut(list[k]); }
  }
  await loadEnts();
  buildTree();
  saveSoon();
  toast('Moved \u201C' + e.name + '\u201D', 5000, { label: 'Undo', fn: () => undoOrder(snap) });
}

async function reshape(sec, fn, msg) {
  const nodes = pageTree(sec.id);
  const snap = snapKids(sec.id, 'page');
  const items = nodes.map(n => ({ p: n.p, depth: n.depth }));
  fn(nodes, items);
  const changed = await writeOrder(items);
  await loadEnts();
  buildTree();
  saveSoon();
  if (changed) toast(msg || 'Moved', 5000, { label: 'Undo', fn: () => undoOrder(snap) });
}

async function removeIt(e, count) {
  const extra = count > 1 ? ' and ' + (count - 1) + (e.type === 'page' ? ' subpage' : ' item') + (count > 2 ? 's' : '') : '';
  const ok = await sure('Delete “' + e.name + '”?', 'This removes it' + extra + ' on every synced device.', 'Delete');
  if (!ok) return;
  let all;
  if (e.type === 'page') {
    const nodes = pageTree(e.parent);
    const i = nodes.findIndex(n => n.p.id === e.id);
    all = nodes.slice(i, subEnd(nodes, i)).map(n => n.p);
  } else all = await descendants(e);
  const docs = {};
  for (const x of all) if (x.type === 'page') docs[x.id] = await store.docGet(x.id);
  const snap = snapKids(e.parent, e.type);
  const bid = await binAdd(e.name, all.map(x => Object.assign({}, x)), docs);
  for (const x of all) {
    await store.entDel(x.id);
    if (x.type === 'page') await store.docDel(x.id);
  }
  await afterDelete();
  toast('Deleted \u201C' + e.name + '\u201D', 7000, { label: 'Undo', fn: async () => {
    const r = await binRestore('p:' + bid);
    if (!r.ok) { toast(r.msg || 'Could not undo', 4000); return; }
    await loadEnts();
    await applySnap(snap);
    await loadEnts();
    buildTree();
    saveSoon();
    toast('Restored');
  } });
}

async function menuFor(e, nodes) {
  const items = [{ label: 'Rename', value: 'ren', icon: '✎' }];
  let ctx = null;
  if (e.type === 'nb') {
    items.push({ label: 'New section', value: 'sec', icon: '＋' }, { label: 'Colour', value: 'col', icon: '●' });
  } else if (e.type === 'sec') {
    items.push({ label: 'New page', value: 'pg', icon: '＋' });
  } else {
    const all = nodes || pageTree(e.parent);
    const i = all.findIndex(n => n.p.id === e.id);
    ctx = { all, i, n: all[i] };
    if (ctx.n.depth < MAXD) items.push({ label: 'New subpage inside', value: 'sub', icon: '↳' });
    items.push({ label: 'New page below', value: 'sib', icon: '＋' });
    items.push({ label: PINS.includes(e.id) ? 'Unpin from top' : 'Pin to top', value: 'pin', icon: '\u2605' });
    items.push({ sep: true });
    if (i > 0 && all[i - 1].depth >= ctx.n.depth && ctx.n.depth < MAXD) items.push({ label: 'Make subpage of the page above', value: 'in', icon: '→' });
    if (ctx.n.depth > 0) items.push({ label: 'Move out one level', value: 'out', icon: '←' });
  }
  items.push({ sep: true }, { label: 'Move up', value: 'up', icon: '↑' }, { label: 'Move down', value: 'down', icon: '↓' }, { sep: true }, { label: 'Delete', value: 'del', danger: true, icon: '🗑' });
  const what = await pick(e.name, items);
  if (!what) return;
  const sec = e.type === 'page' ? ent(e.parent) : null;
  if (what === 'ren') return rename(e);
  if (what === 'sec') return addSection(e);
  if (what === 'col') {
    const c = await palette('Notebook colour', NB_COLORS, e.color);
    if (!c) return;
    e.color = c;
    e.modified = nowIso();
    await store.entPut(e);
    await loadEnts();
    buildTree();
    saveSoon();
    return;
  }
  if (what === 'pin') return togglePin(e.id);
  if (what === 'pg') return addPage(e, null, null, 0, 'New page');
  if (what === 'sub') return addPage(sec, ctx.all, e, ctx.n.depth + 1, 'New subpage');
  if (what === 'sib') return addPage(sec, ctx.all, e, ctx.n.depth, 'New page');
  if (what === 'del') {
    if (e.type === 'page') return removeIt(e, subEnd(ctx.all, ctx.i) - ctx.i);
    return removeIt(e, (await descendants(e)).length);
  }
  if (what === 'up' || what === 'down') {
    if (e.type !== 'page') return moveSibling(e, what === 'up' ? -1 : 1);
    return reshape(sec, (nodes2, items2) => {
      const i = ctx.i;
      const end = subEnd(nodes2, i);
      const d = nodes2[i].depth;
      if (what === 'up') {
        let k = i - 1;
        while (k >= 0 && nodes2[k].depth > d) k--;
        if (k < 0 || nodes2[k].depth < d) return;
        const block = items2.splice(i, end - i);
        items2.splice(k, 0, ...block);
      } else {
        if (end >= nodes2.length || nodes2[end].depth !== d) return;
        const e2 = subEnd(nodes2, end);
        const block = items2.splice(i, end - i);
        items2.splice(e2 - block.length, 0, ...block);
      }
    });
  }
  if (what === 'in' || what === 'out') {
    return reshape(sec, (nodes2, items2) => {
      const i = ctx.i;
      const end = subEnd(nodes2, i);
      const delta = what === 'in' ? 1 : -1;
      if (what === 'in') {
        for (let k = i; k < end; k++) items2[k].depth += 1;
        const pp = nodes2[i - 1];
        for (let a = pp; a; a = a.parent) O.pg.add(a.p.id);
        return;
      }
      const par = nodes2[i].parent;
      const pi = nodes2.indexOf(par);
      const block = items2.splice(i, end - i);
      for (const b of block) b.depth += delta;
      let at = pi + 1;
      while (at < items2.length && items2[at].depth > nodes2[pi].depth) at++;
      items2.splice(at, 0, ...block);
    });
  }
}

function openDrawer() { buildTree(); $('drawer').hidden = false; $('shade').hidden = false; }
function closeDrawer() { $('drawer').hidden = true; if ($('sheet').hidden) $('shade').hidden = true; }
function applyEmbedded() {
  const emb = embedded();
  $('stepSvc').hidden = emb;
  $('lblClient').hidden = !!CONFIG.clientId;
  $('nPass').textContent = emb ? '1' : '2';
  $('verText').textContent = CONFIG.version || '';
}

async function updateApp() {
  const b = $('sUpdate');
  b.disabled = true;
  b.textContent = 'Updating\u2026';
  try {
    await saveNow();
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      for (const r of regs) { try { await r.update(); } catch (e) {} }
      for (const r of regs) { try { await r.unregister(); } catch (e) {} }
    }
    if (window.caches) {
      const keys = await caches.keys();
      for (const k of keys) await caches.delete(k);
    }
  } catch (e) {}
  location.reload();
}

function openSheet() {
  applyEmbedded();
  $('fClient').value = S.clientId;
  $('fWorker').value = workerUrl();
  $('fPass').value = '';
  $('fPass').type = 'password';
  $('tPass').textContent = 'Show';
  $('redir').textContent = redirectUri();
  $('rngSize').value = String(S.textSize);
  $('sizeVal').textContent = S.textSize + ' px';
  refreshSegs();
  updateSyncInfo();
  $('sheet').hidden = false;
  $('shade').hidden = false;
}
function closeSheet() { $('sheet').hidden = true; if ($('drawer').hidden && $('find').hidden) $('shade').hidden = true; }

function refreshSegs() {
  const map = { segTheme: S.theme, segZoom: S.zoomMode, segMode: S.startMode };
  for (const id of Object.keys(map))
    document.querySelectorAll('#' + id + ' button').forEach(b => b.classList.toggle('on', b.dataset.v === map[id]));
}

async function updateSyncInfo() {
  const st = await store.kvGet('sync');
  const key = await store.kvGet('key');
  let state, cls;
  if (hasToken()) { state = 'Signed in to Google'; cls = 'ok'; }
  else if (everSignedIn()) { state = 'Sign-in expired. Tap Sync now to sign in again.'; cls = 'warn'; }
  else { state = 'Not signed in'; cls = 'off'; }
  $('sState').textContent = state;
  $('sDot').className = 'dot ' + cls;
  const parts = [];
  parts.push(key ? 'Passphrase saved on this device' : 'Passphrase not entered yet');
  parts.push(st && st.last ? 'Last sync ' + new Date(st.last).toLocaleString() : 'Never synced');
  const ls = st && st.lastStats;
  if (ls) parts.push(statsText(ls));
  const pc = await pendingCount(store).catch(() => 0);
  if (pc) parts.push(pc + ' waiting to upload');
  $('sLast').textContent = parts.join(' \u00B7 ');
  const lb = await store.kvGet('lastBackup');
  const bl = $('sBackup');
  if (bl) bl.textContent = lb ? 'Last backup ' + ago(lb) + (Date.now() - lb > 30 * 864e5 ? '. Time for a new one.' : '') : 'No backup made yet. Export one to keep a copy outside Drive.';
  $('sErr').hidden = !lastSyncError;
  $('sErr').textContent = lastSyncError;
}

let lastSyncError = '';

function ago(t) {
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return m + ' min ago';
  const h = Math.round(m / 60);
  if (h < 24) return h + ' h ago';
  return Math.round(h / 24) + ' d ago';
}

function statsText(x) {
  const b = [];
  if (x.up) b.push(x.up + ' sent');
  if (x.down) b.push(x.down + ' received');
  if (x.removed) b.push(x.removed + ' removed');
  if (x.conflicts) b.push(x.conflicts + ' conflict copy');
  return b.length ? b.join(', ') : 'nothing changed';
}

let pendTimer = 0;
function pendText(n) {
  if (!n) return '';
  if (!hasToken() && !everSignedIn()) return '';
  const w = n + (n === 1 ? ' change' : ' changes');
  if (!hasToken()) return w + ' saved on this device. Sign in again to upload.';
  if (!navigator.onLine) return w + ' saved on this device. They upload when you are online.';
  return w + ' saved on this device, waiting to upload.';
}

function refreshPending() {
  clearTimeout(pendTimer);
  pendTimer = setTimeout(async () => {
    const n = await pendingCount(store).catch(() => 0);
    $('bSync').classList.toggle('pend', n > 0 && hasToken());
    $('bSync').dataset.pend = n;
    const note = $('pendNote');
    const msg = pendText(n);
    note.textContent = msg;
    note.hidden = !msg;
  }, 600);
}

async function syncSheet() {
  const st = await store.kvGet('sync');
  const n = await pendingCount(store).catch(() => 0);
  const bits = [];
  if (!hasToken()) bits.push(everSignedIn() ? 'Sign-in expired' : 'Not signed in');
  bits.push(st && st.last ? 'Last synced ' + ago(new Date(st.last).getTime()) : 'Never synced');
  if (st && st.lastStats) bits.push('Last result: ' + statsText(st.lastStats));
  bits.push(n ? pendText(n) || n + ' change(s) saved on this device' : 'Nothing waiting');
  if (lastSyncError) bits.push('Problem: ' + lastSyncError);
  const c = await pick('Sync', [{ label: 'Sync now', value: 'now', icon: '\u21BB' }, { label: 'Sync settings', value: 'set', icon: '\u2699' }], bits.join('\n'));
  if (c === 'now') doSync(true);
  else if (c === 'set') openSheet();
}

async function testConnection() {
  const box = $('diag');
  box.hidden = false;
  box.textContent = 'Testing\u2026';
  const L = [];
  L.push('App address: ' + redirectUri());
  if (workerOn()) {
    const p = await probeWorker();
    if (!p.reachable && p.error) L.push('Service: cannot reach ' + workerUrl() + ' (' + p.error + ')');
    else if (p.data) {
      L.push('Service: reachable');
      L.push(p.data.originAllowed ? 'Origin: allowed' : 'Origin: NOT allowed. Set ALLOWED_ORIGIN to ' + location.origin);
      L.push(p.data.missing && p.data.missing.length ? 'Missing on service: ' + p.data.missing.join(', ') : 'Service secrets: all set');
    } else L.push('Service: answered with an error');
  } else L.push(S.clientId ? 'Mode: client ID (token lasts one hour)' : 'Nothing configured yet');
  L.push('Signed in: ' + (hasToken() ? 'yes' : 'no'));
  if (hasToken()) {
    try {
      const d = new Drive(() => ensureToken());
      const f = await d.list();
      L.push('Google Drive: OK, ' + Object.keys(f).length + ' file(s) in the app folder');
    } catch (e) {
      L.push('Google Drive: ' + (e.message || 'failed'));
    }
  }
  box.textContent = L.join('\n');
}

async function saveAndSync() {
  if (!CONFIG.clientId) S.clientId = $('fClient').value.trim();
  if (!CONFIG.workerUrl) setWorkerUrl($('fWorker').value);
  const pw = $('fPass').value;
  if (pw) S.pass = pw;
  await saveSettings();
  closeSheet();
  doSync(true);
}

function setSyncState(s) {
  const b = $('bSync');
  b.classList.toggle('busy', s === 'busy');
  b.classList.toggle('err', s === 'err');
}

function signIn(interactive) {
  startSignIn(S.clientId, interactive).catch(e => { lastSyncError = 'Sign-in: ' + e.message; toast(lastSyncError, 5000); openSheet(); });
}

async function doSync(manual) {
  if (S.syncing) return;
  if (!S.clientId && !workerOn()) {
    if (manual) { openSheet(); toast('Enter your Google client ID first'); }
    return;
  }
  if (!hasToken()) {
    if (manual) {
      await saveNow();
      sessionStorage.setItem('inkloom.resume', '1');
      if (S.pass) sessionStorage.setItem('inkloom.pass', S.pass);
      signIn(false);
    }
    return;
  }
  S.syncing = true;
  setSyncState('busy');
  try {
    await saveNow();
    const drive = new Drive(() => ensureToken());
    const stats = await runSync({ drive, store, pass: S.pass || null });
    S.pass = '';
    await loadEnts();
    S.index = null;
    let reopen = false;
    if (!ent(S.page)) reopen = true;
    else if (stats.changedPages.includes(S.page)) reopen = true;
    if (reopen) {
      let id = ent(S.page) ? S.page : firstPage();
      if (!id) { await seed(); await loadEnts(); id = firstPage(); }
      S.page = '';
      await openPage(id);
    } else buildTree();
    setSyncState('ok');
    lastSyncError = '';
    const bits = [];
    if (stats.up) bits.push(stats.up + ' sent');
    if (stats.down) bits.push(stats.down + ' received');
    if (stats.removed) bits.push(stats.removed + ' removed');
    if (stats.conflicts) bits.push(stats.conflicts + ' conflict copy');
    if (manual || bits.length) toast(bits.length ? 'Synced: ' + bits.join(', ') : 'Everything is up to date');
  } catch (e) {
    setSyncState('err');
    lastSyncError = e.message || 'Sync failed';
    if (e.code === 'auth') {
      if (manual) { sessionStorage.setItem('inkloom.resume', '1'); if (S.pass) sessionStorage.setItem('inkloom.pass', S.pass); signIn(false); }
      else toast('Sign-in expired. Tap the cloud to sign in.');
    } else if (e.code === 'net') {
      if (manual) toast(e.message, 3500);
    } else if (e.code === 'pass') {
      openSheet();
      toast(e.message);
    } else toast(e.message || 'Sync failed', 4000);
  } finally {
    S.syncing = false;
    updateSyncInfo();
    refreshPending();
  }
}

async function exportBackup() {
  await saveNow();
  const ents = await store.entsAll();
  const docs = {};
  for (const e of ents) if (e.type === 'page') docs[e.id] = await store.docGet(e.id);
  const life = lifeRecs();
  const photos = {};
  for (const r of Object.values(life)) if (r.kind === 'memory' && !r.del && r.photo) { const d = await store.docGet('ph-' + r.photo); if (d) photos[r.photo] = d; }
  const payload = JSON.stringify({ v: 2, ents, docs, life, photos });
  const kk = await store.kvGet('key');
  let text = payload;
  if (kk) text = JSON.stringify({ enc: true, salt: kk.salt, data: toB64(await seal(kk.key, payload)) });
  const name = 'inkloom-backup-' + new Date().toISOString().slice(0, 10) + '.inkbackup';
  const file = new File([text], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); await store.kvSet('lastBackup', Date.now()); updateSyncInfo(); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  await store.kvSet('lastBackup', Date.now());
  updateSyncInfo();
}

async function importBackup(file) {
  let j = JSON.parse(await file.text());
  if (j.enc) {
    const kk = await store.kvGet('key');
    if (!kk || kk.salt !== j.salt) throw new Error('Sync once with the same passphrase first, then import');
    j = JSON.parse(await open(kk.key, fromB64(j.data)));
  }
  let n = 0;
  const have = new Map((await store.entsAll()).map(e => [e.id, e]));
  for (const e of j.ents || []) {
    const cur = have.get(e.id);
    if (cur && (cur.modified || '') >= (e.modified || '')) continue;
    await store.entPut(e);
    if (e.type === 'page' && j.docs && j.docs[e.id]) await store.docPut(e.id, j.docs[e.id]);
    n++;
  }
  if (Array.isArray(j.life)) {
    const m = mergeLife(lifeRecs(), j.life);
    await replaceLife(m.merged);
    n += Object.keys(j.life).length;
  }
  if (j.photos) for (const k of Object.keys(j.photos)) if (!(await store.docHas('ph-' + k))) await store.docPut('ph-' + k, j.photos[k]);
  await loadEnts();
  const cur = ent(S.page);
  if (cur && j.docs && j.docs[S.page]) { S.page = ''; await openPage(cur.id); } else buildTree();
  toast(n + ' item(s) imported');
}

function bboxOf(items) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const it of items) {
    const r = bbox(it);
    a = Math.min(a, r.x); b = Math.min(b, r.y); c = Math.max(c, r.x + r.w); d = Math.max(d, r.y + r.h);
  }
  return { x: a, y: b, w: c - a, h: d - b };
}

function langInfo() {
  return LANGS.find(l => l.code === S.lang) || LANGS[0];
}

function findPrev(bb) {
  let best = null, gapBest = Infinity;
  for (const t of S.doc.Items) {
    if (t.Kind !== 'Text' || !t.FromInk) continue;
    const fs = t.FontSize || 16;
    const gap = bb.x - (t.X + t.W - 8);
    if (gap < -0.5 * fs || gap > 1.6 * fs) continue;
    const dy = Math.abs(bb.y + bb.h / 2 - (t.Y + t.H / 2));
    if (dy > Math.max(t.H * 0.7, bb.h * 0.7)) continue;
    if (Math.abs(gap) < gapBest) { gapBest = Math.abs(gap); best = t; }
  }
  return best;
}

function placeText(pens, text) {
  const bb = bboxOf(pens);
  const ids = new Set(pens.map(p => p.Id));
  const prev = findPrev(bb);
  const li = langInfo();
  let item;
  let prefix = '';
  if (prev) {
    const fs = prev.FontSize || 16;
    const gap = bb.x - (prev.X + prev.W - 8);
    const space = li.space || gap > fs * 0.9;
    prefix = prev.Text + (space && !/\s$/.test(prev.Text) ? ' ' : '');
    prev.Text = prefix + text;
    fitText(prev);
    item = prev;
    S.doc.Items = S.doc.Items.filter(i => !ids.has(i.Id));
  } else {
    let size = Math.max(14, Math.min(72, bb.h * 0.8));
    if (lastSize && size / lastSize > 0.5 && size / lastSize < 2) size = lastSize;
    lastSize = size;
    item = { Id: randomId(8), Kind: 'Text', X: 0, Y: 0, W: 100, H: 30, Text: text, Fill: 'none', Stroke: pens[0].Stroke || '#1F2937', StrokeWidth: 0, FontSize: size, FromInk: true };
    fitText(item);
    item.X = bb.x - 8;
    item.Y = bb.y + bb.h / 2 - item.H / 2;
    S.doc.Items = S.doc.Items.filter(i => !ids.has(i.Id));
    S.doc.Items.push(item);
  }
  redraw();
  saveSoon();
  return { item, prefix };
}

function showSuggestions(item, prefix, cands) {
  const box = $('sug');
  box.textContent = '';
  clearTimeout(sugTimer);
  cands.slice(0, 6).forEach((c, i) => {
    const b = document.createElement('button');
    b.textContent = c;
    if (i === 0) b.className = 'first';
    b.addEventListener('click', () => {
      pushUndo();
      item.Text = prefix + c;
      fitText(item);
      redraw();
      saveSoon();
      box.textContent = '';
    });
    box.appendChild(b);
  });
  sugTimer = setTimeout(() => { box.textContent = ''; }, 8000);
}

async function convertPending() {
  convTimer = null;
  if (converting || !S.doc) return;
  const pens = S.doc.Items.filter(i => i.Kind === 'Pen' && i.Pending);
  if (!pens.length) return;
  converting = true;
  status('Recognizing…', 0);
  try {
    const cands = await recognize(pens.map(p => p.Pts), S.lang);
    const alive = pens.filter(p => S.doc.Items.includes(p));
    if (!cands.length || !alive.length) {
      for (const p of alive) p.Pending = false;
      status('No ' + langInfo().name + ' text recognised — strokes kept');
    } else {
      pushUndo();
      const r = placeText(alive, cands[0]);
      status('“' + cands[0] + '”');
      if (cands.length > 1) showSuggestions(r.item, r.prefix, cands);
    }
  } catch (e) {
    status('Recognition unavailable — kept as ink for the desktop app', 4000);
  } finally {
    converting = false;
    saveSoon();
  }
}

function armConvert() {
  clearTimeout(convTimer);
  convTimer = setTimeout(convertPending, 1300);
}

function appendPunct(ch) {
  if (!S.doc) return;
  let t = null;
  for (let i = S.doc.Items.length - 1; i >= 0; i--) {
    const it = S.doc.Items[i];
    if (it.Kind === 'Text' && it.FromInk) { t = it; break; }
  }
  if (!t) { toast('Write something first'); return; }
  pushUndo();
  if (ch === '⌫') t.Text = Array.from(t.Text).slice(0, -1).join('');
  else t.Text += ch;
  fitText(t);
  redraw();
  saveSoon();
}

const ptrs = new Map();
let gesture = null;
let stroke = null;
let erasing = false;
let panning = null;
let moved = 0;

function pt(e) {
  const r = cv.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

function startGesture() {
  const [a, b] = [...ptrs.values()];
  gesture = {
    d: Math.hypot(a.x - b.x, a.y - b.y) || 1,
    cx: (a.x + b.x) / 2,
    cy: (a.y + b.y) / 2,
    zoom: view.zoom,
    px: view.px,
    py: view.py
  };
}

function updateGesture() {
  const [a, b] = [...ptrs.values()];
  const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
  const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
  const z = Math.max(0.25, Math.min(6, gesture.zoom * d / gesture.d));
  const wx = (gesture.cx - gesture.px) / gesture.zoom;
  const wy = (gesture.cy - gesture.py) / gesture.zoom;
  view.zoom = z;
  view.px = cx - wx * z;
  view.py = cy - wy * z;
  clampView();
  redraw();
}

function eraseAt(x, y) {
  const w = toWorld(x, y);
  const r = 12 / view.zoom;
  const before = S.doc.Items.length;
  const keep = S.doc.Items.filter(it => !hit(it, w.X, w.Y, r));
  if (keep.length !== before) {
    if (!erasing) pushUndo();
    erasing = true;
    S.doc.Items = keep;
    redraw();
  }
}

cv.addEventListener('pointerdown', e => {
  if (!S.doc) return;
  animTok++;
  cv.setPointerCapture(e.pointerId);
  const p = pt(e);
  ptrs.set(e.pointerId, p);
  moved = 0;
  if (ptrs.size >= 2) {
    stroke = null;
    live = null;
    erasing = false;
    panning = null;
    startGesture();
    redraw();
    return;
  }
  clearTimeout(convTimer);
  if (tool() === 'pen') {
    const w = toWorld(p.x, p.y);
    const pr = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5;
    stroke = { pts: [{ X: w.X, Y: w.Y, P: pr }], len: 0 };
    live = { Kind: 'Pen', Stroke: S.color, StrokeWidth: S.width, Pts: stroke.pts };
  } else if (tool() === 'erase') {
    erasing = false;
    eraseAt(p.x, p.y);
  } else if (tool() === 'hand') {
    panning = { x: p.x, y: p.y, px: view.px, py: view.py, lx: p.x, ly: p.y, t: performance.now(), vx: 0, vy: 0 };
  }
  redraw();
});

cv.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) return;
  const p = pt(e);
  ptrs.set(e.pointerId, p);
  if (ptrs.size >= 2 && gesture) { updateGesture(); return; }
  if (tool() === 'pen' && stroke) {
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of evs.length ? evs : [e]) {
      const q = pt(ev);
      const w = toWorld(q.x, q.y);
      const last = stroke.pts[stroke.pts.length - 1];
      const d = Math.hypot(w.X - last.X, w.Y - last.Y);
      if (d * view.zoom < 0.8) continue;
      stroke.len += d;
      const pr = ev.pointerType === 'pen' && ev.pressure > 0 ? ev.pressure : 0.5;
      stroke.pts.push({ X: w.X, Y: w.Y, P: pr });
    }
    redraw();
  } else if (tool() === 'erase') {
    eraseAt(p.x, p.y);
  } else if (tool() === 'hand' && panning) {
    moved = Math.max(moved, Math.hypot(p.x - panning.x, p.y - panning.y));
    const now = performance.now();
    const dt = Math.max(1, now - panning.t);
    panning.vx = 0.6 * panning.vx + 0.4 * ((p.x - panning.lx) / dt);
    panning.vy = 0.6 * panning.vy + 0.4 * ((p.y - panning.ly) / dt);
    panning.lx = p.x;
    panning.ly = p.y;
    panning.t = now;
    view.px = panning.px + (p.x - panning.x);
    view.py = panning.py + (p.y - panning.y);
    clampView();
    redraw();
  }
});

function finish(e) {
  const had = ptrs.has(e.pointerId);
  const p = ptrs.get(e.pointerId);
  ptrs.delete(e.pointerId);
  if (!had) return;
  if (gesture) {
    if (ptrs.size < 2) gesture = null;
    if (ptrs.size === 0 && !reading()) saveSoon();
    return;
  }
  if (tool() === 'pen' && stroke) {
    const s = stroke;
    stroke = null;
    live = null;
    if (s.pts.length >= 2 && s.len * view.zoom >= 3) {
      pushUndo();
      if (s.pts.length < 2) s.pts.push({ X: s.pts[0].X + 0.1, Y: s.pts[0].Y, P: 0.5 });
      S.doc.Items.push({ Id: randomId(8), Kind: 'Pen', Stroke: S.color, StrokeWidth: S.width, Pts: s.pts, Pending: true, Hw: true });
      saveSoon();
      armConvert();
    }
    redraw();
  } else if (tool() === 'erase') {
    erasing = false;
    saveSoon();
  } else if (tool() === 'hand') {
    const pn = panning;
    panning = null;
    if (moved < 6 && p) {
      if (reading()) readTap(p); else tapHand(p);
    } else if (reading() && pn && performance.now() - pn.t < 80) fling(pn.vx, pn.vy);
    if (!reading()) saveSoon();
  } else if (tool() === 'text' && p) {
    addTextAt(p);
  }
}

cv.addEventListener('pointerup', finish);
cv.addEventListener('pointercancel', e => { stroke = null; live = null; ptrs.delete(e.pointerId); gesture = null; redraw(); });

cv.addEventListener('wheel', e => {
  e.preventDefault();
  const p = pt(e);
  const z = Math.max(0.25, Math.min(6, view.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
  const w = toWorld(p.x, p.y);
  view.zoom = z;
  view.px = p.x - w.X * z;
  view.py = p.y - w.Y * z;
  clampView();
  redraw();
  if (!reading()) saveSoon();
}, { passive: false });

async function tapHand(p) {
  const w = toWorld(p.x, p.y);
  for (let i = S.doc.Items.length - 1; i >= 0; i--) {
    const it = S.doc.Items[i];
    if (it.Kind !== 'Text') continue;
    if (!hit(it, w.X, w.Y, 4)) continue;
    const t = await ask('Edit text', it.Text, { multiline: true, empty: true, hint: 'Leave empty to delete this text' });
    if (t === null) return;
    pushUndo();
    if (t === '') S.doc.Items.splice(i, 1);
    else { it.Text = t; fitText(it); }
    redraw();
    saveSoon();
    return;
  }
}

async function addTextAt(p) {
  const t = await ask('Add text', '', { multiline: true, ok: 'Add' });
  if (!t) return;
  const w = toWorld(p.x, p.y);
  pushUndo();
  const item = { Id: randomId(8), Kind: 'Text', X: w.X, Y: w.Y, W: 100, H: 30, Text: t, Fill: 'none', Stroke: S.color, StrokeWidth: 0, FontSize: lastSize || 24 };
  fitText(item);
  S.doc.Items.push(item);
  redraw();
  saveSoon();
}

function reading() {
  return S.mode === 'read';
}

function tool() {
  return reading() ? 'hand' : S.tool;
}

let animTok = 0;
let lastTap = { t: 0, x: 0, y: 0 };
let tapTimer = null;
let wl = null;
let findTimer = null;

function contentBox() {
  if (!S.doc) return null;
  if (S.bb === null) S.bb = docBounds(S.doc) || false;
  return S.bb || null;
}

function limits() {
  const b = contentBox();
  if (!b) return null;
  const m = 24, z = view.zoom;
  return { b, z, xlo: cssW - m - (b.x + b.w) * z, xhi: m - b.x * z, ylo: cssH - m - (b.y + b.h) * z, yhi: m - b.y * z };
}

function clampView() {
  if (!reading() || S.view === 'text' || !cssW) return;
  const l = limits();
  if (!l) return;
  if (l.xlo >= l.xhi) view.px = (cssW - l.b.w * l.z) / 2 - l.b.x * l.z;
  else view.px = Math.min(l.xhi, Math.max(l.xlo, view.px));
  if (l.ylo >= l.yhi) view.py = l.yhi;
  else view.py = Math.min(l.yhi, Math.max(l.ylo, view.py));
}

function fitZoom() {
  const b = contentBox();
  return b && b.w > 0 ? Math.max(0.2, Math.min(3, (cssW - 32) / b.w)) : 1;
}

function fitWidth() {
  animTok++;
  const b = contentBox();
  if (!b || !(b.w > 0)) {
    view.zoom = 1;
    view.px = 8;
    view.py = 8;
    redraw();
    return;
  }
  view.zoom = fitZoom();
  view.px = 0;
  view.py = 24 - b.y * view.zoom;
  clampView();
  redraw();
}

const ACTUAL = 1.6;

function actualSize() {
  animTok++;
  const b = contentBox();
  view.zoom = ACTUAL;
  view.px = b ? 24 - b.x * ACTUAL : 8;
  view.py = b ? 24 - b.y * ACTUAL : 8;
  clampView();
  redraw();
}

function applyZoomMode() {
  if (S.zoomMode === 'actual') actualSize();
  else fitWidth();
  updateFitLabel();
}

function updateFitLabel() {
  $('rFit').textContent = S.zoomMode === 'actual' ? '1:1' : 'Fit';
  $('rFit').setAttribute('aria-label', S.zoomMode === 'actual' ? 'Actual size' : 'Fit width');
}

function scrollEnd() {
  const l = limits();
  if (!l) return;
  view.py = l.ylo < l.yhi ? l.ylo : l.yhi;
  redraw();
}

function tween(to, ms) {
  const id = ++animTok;
  const from = { zoom: view.zoom, px: view.px, py: view.py };
  const t0 = performance.now();
  const dur = ms || 220;
  const pick = (k, f) => (to[k] === undefined ? f : to[k]);
  const step = t => {
    if (id !== animTok) return;
    const k = Math.min(1, (t - t0) / dur);
    const e = 1 - Math.pow(1 - k, 3);
    view.zoom = from.zoom + (pick('zoom', from.zoom) - from.zoom) * e;
    view.px = from.px + (pick('px', from.px) - from.px) * e;
    view.py = from.py + (pick('py', from.py) - from.py) * e;
    clampView();
    redraw();
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function fling(vx, vy) {
  if (Math.hypot(vx, vy) < 0.3) return;
  const id = ++animTok;
  let last = performance.now();
  const step = t => {
    if (id !== animTok) return;
    const dt = Math.min(32, t - last);
    last = t;
    view.px += vx * dt;
    view.py += vy * dt;
    const f = Math.exp(-dt / 320);
    vx *= f;
    vy *= f;
    clampView();
    redraw();
    if (Math.hypot(vx, vy) > 0.03) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function toggleFit(x, y) {
  const fz = fitZoom();
  const b = contentBox();
  if (Math.abs(view.zoom - fz) > 0.06) {
    tween({ zoom: fz, px: b ? (cssW - b.w * fz) / 2 - b.x * fz : 8, py: b ? 24 - b.y * fz : 8 });
  } else {
    const z2 = Math.min(6, fz * 2.2);
    const w = toWorld(x, y);
    tween({ zoom: z2, px: x - w.X * z2, py: y - w.Y * z2 });
  }
}

function pageList() {
  const out = [];
  for (const nb of kids('', 'nb'))
    for (const sc of kids(nb.id, 'sec'))
      for (const pg of kids(sc.id, 'page')) out.push(pg.id);
  return out;
}

async function goPage(dir, end) {
  const l = pageList();
  const j = l.indexOf(S.page) + dir;
  if (j < 0 || j >= l.length) { toast(dir > 0 ? 'Last page' : 'First page'); return; }
  await openPage(l[j], { end: !!end });
}

function pageStep(dir) {
  if (S.view === 'text') { goPage(dir); return; }
  const l = limits();
  if (!l) { goPage(dir); return; }
  const step = cssH * 0.85;
  if (dir > 0) {
    if (view.py > l.ylo + 6) tween({ py: Math.max(l.ylo, view.py - step) });
    else goPage(1);
  } else {
    if (view.py < l.yhi - 6) tween({ py: Math.min(l.yhi, view.py + step) });
    else goPage(-1, true);
  }
}

function readTap(p) {
  const now = performance.now();
  clearTimeout(tapTimer);
  if (now - lastTap.t < 300 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 30) {
    lastTap.t = 0;
    toggleFit(p.x, p.y);
    return;
  }
  lastTap = { t: now, x: p.x, y: p.y };
  tapTimer = setTimeout(() => {
    if (p.x < cssW * 0.22) pageStep(-1);
    else if (p.x > cssW * 0.78) pageStep(1);
    else {
      const on = document.body.classList.toggle('immersive');
      setTimeout(resize, 30);
      if (on) status('Tap the middle to show controls', 2500);
    }
  }, 300);
}

function updateReader() {
  const l = pageList();
  const i = l.indexOf(S.page);
  $('rPos').textContent = i >= 0 ? (i + 1) + ' / ' + l.length : '';
}

function renderTextView(end) {
  const box = $('txt');
  box.textContent = '';
  const col = document.createElement('div');
  col.className = 'col';
  const blocks = S.doc ? textOf(S.doc) : [];
  let first = null;
  for (const b of blocks) {
    if (b.table) {
      const wrap = document.createElement('div');
      wrap.className = 'tblwrap';
      const tb = document.createElement('table');
      tb.className = 'rtable';
      const t = b.table;
      t.cells.forEach((row, r) => {
        const tr = document.createElement('tr');
        const head = t.header && r === 0;
        row.forEach((txt, k) => {
          const td = document.createElement(head ? 'th' : 'td');
          const fill = t.fills[r][k] || (head ? t.headerFill : '') || (t.banded && !head && r % 2 === 0 ? '#F3F4F6' : '');
          if (/^#[0-9a-f]{6}$/i.test(fill)) {
            td.style.background = fill;
            td.style.color = lum(fill) > 0.55 ? '#1F2937' : '#FFFFFF';
          }
          td.style.textAlign = t.align === 'Center' ? 'center' : t.align === 'Right' ? 'right' : 'left';
          if (t.bold) td.style.fontWeight = '700';
          if (t.italic) td.style.fontStyle = 'italic';
          const lines = String(txt).split('\n');
          lines.forEach((ln, li) => {
            if (li) td.appendChild(document.createElement('br'));
            if (appendMarked(td, ln, S.q) && !first) first = wrap;
          });
          tr.appendChild(td);
        });
        tb.appendChild(tr);
      });
      wrap.appendChild(tb);
      col.appendChild(wrap);
      continue;
    }
    const p = document.createElement('p');
    if (b.gap) p.className = 'gap';
    p.style.fontSize = Math.round(b.size * 100) + '%';
    if (b.bold || b.head) p.style.fontWeight = '700';
    if (b.italic) p.style.fontStyle = 'italic';
    const deco = [];
    if (b.underline) deco.push('underline');
    if (b.strike) deco.push('line-through');
    if (deco.length) p.style.textDecoration = deco.join(' ');
    p.style.textAlign = b.align === 'Center' ? 'center' : b.align === 'Right' ? 'right' : b.align === 'Justify' ? 'justify' : 'left';
    if (b.shade) {
      p.style.background = b.shade;
      p.style.padding = '.2em .55em';
      p.style.borderRadius = '6px';
      p.style.color = lum(b.shade) > 0.55 ? '#1F2937' : '#FFFFFF';
    } else {
      if (b.highlight) p.style.background = b.highlight + '78';
      if (b.color && b.color.toUpperCase() !== '#1F2937' && /^#[0-9a-f]{6}$/i.test(b.color)) p.style.color = b.color;
    }
    if (b.mono) p.style.fontFamily = 'ui-monospace,Menlo,monospace';
    if (b.lineGap > 0) p.style.lineHeight = String(Math.max(1.2, 1.75 * b.lineGap / 1.33));
    if (b.spans) {
      let hit = 0;
      const ranges = matchRanges(b.spans.map(x => x.t).join(''), S.q);
      let off = 0;
      for (const sp of b.spans) {
        const e = document.createElement('span');
        if (sp.size) e.style.fontSize = Math.round(sp.size * 100) / 100 + 'em';
        if (sp.bold !== undefined) e.style.fontWeight = sp.bold ? '700' : '400';
        if (sp.italic !== undefined) e.style.fontStyle = sp.italic ? 'italic' : 'normal';
        const dec = [];
        if (sp.underline) dec.push('underline');
        if (sp.strike) dec.push('line-through');
        if (dec.length) e.style.textDecoration = dec.join(' ');
        if (sp.color && /^#[0-9a-f]{6}$/i.test(sp.color)) e.style.color = sp.color;
        if (sp.highlight && /^#[0-9a-f]{6}$/i.test(sp.highlight)) e.style.background = sp.highlight + '78';
        if (sp.font) e.style.fontFamily = /consolas|mono|courier/i.test(sp.font) ? 'ui-monospace,Menlo,monospace' : /times|georgia|cambria|serif/i.test(sp.font) ? 'Georgia,serif' : '"' + sp.font + '",sans-serif';
        hit += appendRanged(e, sp.t, off, ranges);
        off += sp.t.length;
        p.appendChild(e);
      }
      if (hit && !first) first = p;
    } else if (appendMarked(p, b.text, S.q) && !first) first = p;
    col.appendChild(p);
  }
  const note = text => {
    const p = document.createElement('p');
    p.className = 'note';
    p.textContent = text;
    col.appendChild(p);
  };
  const pens = S.doc ? S.doc.Items.filter(i => i.Kind === 'Pen').length : 0;
  if (!blocks.length) note('No typed text on this page.');
  if (pens) note('Drawings and unconverted handwriting are only visible in page view (Aa).');
  linkify(col);
  box.appendChild(col);
  addBacklinks(col, S.page);
  box.scrollTop = 0;
  if (first) first.scrollIntoView({ block: 'center' });
  else if (end) box.scrollTop = box.scrollHeight;
}

function pageEntries() {
  return S.ents.filter(e => e.type === 'page').map(e => ({ id: e.id, title: e.name || '', parent: e.parent }));
}

function linkify(col) {
  const walker = document.createTreeWalker(col, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) if (walker.currentNode.nodeValue.indexOf('[[') >= 0) nodes.push(walker.currentNode);
  const pages = pageEntries();
  const here = ent(S.page);
  for (const n of nodes) {
    const parts = splitLinks(n.nodeValue);
    if (!parts.some(x => x.link)) continue;
    const frag = document.createDocumentFragment();
    for (const x of parts) {
      if (!x.link) { frag.appendChild(document.createTextNode(x.t)); continue; }
      const hit = resolveLink(x.link, pages, here ? here.parent : '');
      const a = document.createElement('a');
      a.className = 'wl' + (hit ? '' : ' miss');
      a.textContent = x.link;
      a.setAttribute('role', 'link');
      a.addEventListener('click', ev => { ev.preventDefault(); followLink(x.link, hit); });
      frag.appendChild(a);
    }
    n.parentNode.replaceChild(frag, n);
  }
}

async function followLink(title, hit) {
  if (hit) { await saveNow(); await openPage(hit.id); return; }
  const here = ent(S.page);
  const sec = here ? ent(here.parent) : null;
  if (!sec) return;
  if (!(await sure('Create page', 'There is no page called \u201C' + title + '\u201D. Create it in this section?', 'Create'))) return;
  await saveNow();
  const list = kids(sec.id, 'page');
  const e = newEnt('page', sec.id, title.slice(0, 80), { order: list.length ? list[list.length - 1].order + 1 : 0, level: 0 });
  await store.entPut(e);
  await store.docPut(e.id, newDoc(e.name));
  await loadEnts();
  S.index = null;
  buildTree();
  saveSoon();
  await openPage(e.id);
}

async function addBacklinks(col, pageId) {
  const e = ent(pageId);
  if (!e || !e.name) return;
  const idx = await ensureIndex();
  if (S.page !== pageId || !col.isConnected) return;
  const list = backlinksFor(idx, { id: e.id, title: e.name });
  if (!list.length) return;
  const h = document.createElement('p');
  h.className = 'note';
  h.textContent = 'Linked from ' + list.length + (list.length === 1 ? ' page' : ' pages');
  col.appendChild(h);
  for (const b of list) {
    const d = document.createElement('div');
    d.className = 'bl';
    const t = document.createElement('b');
    t.textContent = b.title || 'Untitled';
    const sn = document.createElement('small');
    sn.textContent = b.path + '  \u00B7  ' + b.snippet;
    d.append(t, sn);
    d.addEventListener('click', async () => { await saveNow(); await openPage(b.id); });
    col.appendChild(d);
  }
}

function showView(v) {
  S.view = v;
  $('stage').classList.toggle('textview', v === 'text');
  $('rView').classList.toggle('on', v === 'text');
  if (v === 'text') renderTextView();
  else requestAnimationFrame(() => { resize(); clampView(); redraw(); });
}

function setView(v) {
  S.autoInk = false;
  S.view = v;
  $('stage').classList.toggle('textview', v === 'text');
  $('rView').classList.toggle('on', v === 'text');
  if (v === 'text') renderTextView();
  else requestAnimationFrame(() => { resize(); clampView(); redraw(); });
  saveSettings();
}

const THEMES = ['paper', 'sepia', 'dark'];

function applyTheme() {
  $('stage').dataset.theme = S.theme;
  document.documentElement.dataset.theme = S.theme;
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.content = S.theme === 'dark' ? '#0d1013' : S.theme === 'sepia' ? '#ece2cb' : '#f5f2ec';
}

function cycleTheme() {
  S.theme = THEMES[(THEMES.indexOf(S.theme) + 1) % THEMES.length];
  applyTheme();
  toast(S.theme === 'paper' ? 'Paper' : S.theme === 'sepia' ? 'Sepia' : 'Dark');
  saveSettings();
}

function bump(dir) {
  if (S.view === 'text') {
    S.textSize = Math.max(14, Math.min(40, S.textSize + dir * 2));
    $('txt').style.setProperty('--ts', S.textSize + 'px');
    saveSettings();
    return;
  }
  const z = Math.max(0.2, Math.min(6, view.zoom * (dir > 0 ? 1.25 : 0.8)));
  const cx = cssW / 2, cy = cssH / 2;
  const w = toWorld(cx, cy);
  tween({ zoom: z, px: cx - w.X * z, py: cy - w.Y * z }, 180);
}

function applyMode() {
  document.body.classList.toggle('reading', S.mode === 'read');
  document.body.classList.remove('immersive');
  $('bMode').setAttribute('aria-label', S.mode === 'read' ? 'Switch to editing' : 'Switch to reading');
  if (S.mode === 'edit' && S.view === 'text') {
    S.view = 'ink';
    $('stage').classList.remove('textview');
    $('rView').classList.remove('on');
  }
}

async function setMode(m) {
  await saveNow();
  S.mode = m;
  applyMode();
  S.bb = null;
  requestAnimationFrame(() => {
    resize();
    if (m === 'read') applyZoomMode();
    redraw();
  });
  keepAwake(m === 'read');
  saveSettings();
}

async function keepAwake(on) {
  try {
    if (!on) {
      if (wl) { await wl.release(); wl = null; }
      return;
    }
    if ('wakeLock' in navigator && !wl) {
      wl = await navigator.wakeLock.request('screen');
      wl.addEventListener('release', () => { wl = null; });
    }
  } catch (e) { wl = null; }
}

function drawHighlights() {
  if (!S.hl.length || S.view === 'text') return;
  ctx.save();
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  ctx.fillStyle = 'rgba(250,204,21,.35)';
  ctx.strokeStyle = 'rgba(202,138,4,.9)';
  ctx.lineWidth = 2;
  for (const it of S.hl) {
    const x = it.X * view.zoom + view.px, y = it.Y * view.zoom + view.py, w = it.W * view.zoom, h = it.H * view.zoom;
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
  }
  ctx.restore();
}

function focusHit() {
  if (!S.hl.length) return;
  tween({ py: cssH * 0.3 - S.hl[0].Y * view.zoom }, 260);
}

async function ensureIndex() {
  if (S.index) return S.index;
  const cache = await store.kvGet('sindex');
  const r = await buildIndex({
    pages: S.ents.filter(x => x.type === 'page'),
    pathOf: e => { const sc = ent(e.parent); const nb = sc ? ent(sc.parent) : null; return (nb ? nb.name : '') + ' \u203A ' + (sc ? sc.name : ''); },
    getRev: id => store.docRev(id),
    getDoc: id => store.docGet(id),
    plain: plainOf,
    cache
  });
  if (r.changed) await store.kvSet('sindex', r.cache);
  S.index = r.index;
  return r.index;
}

function openFind() {
  $('find').hidden = false;
  $('shade').hidden = false;
  $('fq').value = '';
  $('fres').textContent = '';
  setTimeout(() => $('fq').focus(), 60);
}

function closeFind() {
  $('find').hidden = true;
  if ($('drawer').hidden && $('sheet').hidden) $('shade').hidden = true;
}

function hitRow(box, title, small, snippet, q, onTap) {
  const d = document.createElement('div');
  d.className = 'hit';
  const t = document.createElement('b');
  t.textContent = title || 'Untitled';
  const sm = document.createElement('small');
  sm.textContent = small;
  d.appendChild(t);
  d.appendChild(sm);
  if (snippet) {
    const sp = document.createElement('span');
    appendMarked(sp, snippet, q);
    d.appendChild(sp);
  }
  d.addEventListener('click', onTap);
  box.appendChild(d);
}

function groupHead(box, text) {
  const h = document.createElement('div');
  h.className = 'ghead';
  h.textContent = text;
  box.appendChild(h);
}

async function openLifeHit(r) {
  closeFind();
  if (r.kind === 'diary') { openLife('journal', 'diary'); showDiary(r.rec.date); }
  else if (r.kind === 'memory') { openLife('journal', 'memories'); memoryForm(r.rec); }
  else if (r.kind === 'cap') { openLife('brain', 'flow'); capSheet(r.rec, 'capture', false); }
  else openLife(r.tab, r.sub);
}

async function runFind() {
  const q = $('fq').value.trim();
  const box = $('fres');
  box.textContent = '';
  if (!q) return;
  const idx = await ensureIndex();
  if ($('fq').value.trim() !== q) return;
  await initLife();
  const res = searchIndex(idx, q, 60);
  const lres = searchRecords(Object.values(lifeRecs()), q, 40);
  if (!res.length && !lres.length) {
    const d = document.createElement('div');
    d.className = 'none';
    d.textContent = 'Nothing found.';
    box.appendChild(d);
    return;
  }
  if (res.length) {
    if (lres.length) groupHead(box, 'Pages');
    for (const r of res) hitRow(box, r.title, r.path + (r.count ? '  \u00B7  ' + r.count + (r.count === 1 ? ' match' : ' matches') : ''), r.snippet, q, async () => { closeFind(); await openPage(r.id, { q }); });
  }
  if (lres.length) {
    groupHead(box, 'Second Brain');
    for (const r of lres) hitRow(box, r.title, r.label + (r.date ? '  \u00B7  ' + r.date : ''), r.snippet, q, () => openLifeHit(r));
  }
}

function saveSettings() {
  return store.kvSet('settings', { lang: S.lang, color: S.color, width: S.width, clientId: S.clientId, startMode: S.startMode, zoomMode: S.zoomMode, theme: S.theme, view: S.autoInk ? 'text' : S.view, textSize: S.textSize });
}


function setTool(t) {
  S.tool = t;
  document.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
}

function setLang(code) {
  S.lang = code;
  $('bLang').textContent = langInfo().label;
  saveSettings();
}

function setColor(c) {
  S.color = c;
  $('sw').style.background = c;
  saveSettings();
}

function setWidth(w) {
  S.width = w;
  $('bWidth').textContent = String(w);
  saveSettings();
}

function wire() {
  document.querySelectorAll('[data-tool]').forEach(b => b.addEventListener('click', () => setTool(b.dataset.tool)));
  $('bLang').addEventListener('click', () => {
    const i = LANGS.findIndex(l => l.code === S.lang);
    setLang(LANGS[(i + 1) % LANGS.length].code);
    toast(langInfo().name);
  });
  $('color').addEventListener('input', e => setColor(e.target.value));
  $('bWidth').addEventListener('click', () => {
    const i = WIDTHS.indexOf(S.width);
    setWidth(WIDTHS[(i + 1) % WIDTHS.length]);
  });
  $('bUndo').addEventListener('click', undo);
  $('bRedo').addEventListener('click', redo);
  $('bConv').addEventListener('click', () => { clearTimeout(convTimer); convertPending(); });
  $('bMenu').addEventListener('click', openDrawer);
  $('dClose').addEventListener('click', closeDrawer);
  $('shade').addEventListener('click', () => { closeDrawer(); closeSheet(); closeFind(); });
  $('addNb').addEventListener('click', addNotebook);
  $('bGear').addEventListener('click', openSheet);
  $('bFind').addEventListener('click', openFind);
  $('bLife').addEventListener('click', () => openLife());
  $('rLinks').addEventListener('click', () => { openLife('brain', 'notes'); kit.hooks.openNote('p:' + S.page); });
  $('fClose').addEventListener('click', closeFind);
  $('fq').addEventListener('input', () => { clearTimeout(findTimer); findTimer = setTimeout(runFind, 220); });
  $('bMode').addEventListener('click', () => setMode(S.mode === 'read' ? 'edit' : 'read'));
  $('rPrev').addEventListener('click', () => goPage(-1));
  $('rNext').addEventListener('click', () => goPage(1));
  $('rFit').addEventListener('click', () => { if (S.view === 'text') { S.textSize = 20; $('txt').style.setProperty('--ts', '20px'); saveSettings(); } else { S.zoomMode = S.zoomMode === 'fit' ? 'actual' : 'fit'; applyZoomMode(); saveSettings(); toast(S.zoomMode === 'actual' ? 'Actual size, same as Windows at 100%' : 'Fit width'); } });
  $('rSmall').addEventListener('click', () => bump(-1));
  $('rBig').addEventListener('click', () => bump(1));
  $('rView').addEventListener('click', () => setView(S.view === 'text' ? 'ink' : 'text'));
  $('rTheme').addEventListener('click', cycleTheme);
  $('sClose').addEventListener('click', closeSheet);
  $('bSync').addEventListener('click', () => syncSheet());
  $('sSave').addEventListener('click', saveAndSync);
  $('sNow').addEventListener('click', saveAndSync);
  $('bTest').addEventListener('click', testConnection);
  $('sUpdate').addEventListener('click', updateApp);
  $('bDiag').addEventListener('click', () => copyDiagnostics());
  $('bQuick').addEventListener('click', async () => {
    closeSheet();
    await initLife();
    openLife('brain', 'flow');
    capSheet({ kind: 'cap', text: '', url: '', source: '', status: 'capture', tags: [], coll: '', link: '', summary: '', ideas: [], created: new Date().toISOString() }, 'capture', true);
  });
  $('bQuickLink').addEventListener('click', async () => {
    const link = captureLink(location.href);
    try { await navigator.clipboard.writeText(link); toast('Capture link copied'); } catch (e) { toast(link, 6000); }
  });
  $('sVault').addEventListener('click', () => { closeSheet(); openVault(toast); });
  $('sBin').addEventListener('click', () => binSheet(toast, async () => { await loadEnts(); S.index = null; buildTree(); }));
  $('tPass').addEventListener('click', () => {
    const f = $('fPass');
    f.type = f.type === 'password' ? 'text' : 'password';
    $('tPass').textContent = f.type === 'password' ? 'Show' : 'Hide';
  });
  $('cRedir').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(redirectUri()); toast('Address copied'); } catch (e) { toast('Press and hold the address to copy'); }
  });
  $('rngSize').addEventListener('input', e => {
    S.textSize = Number(e.target.value);
    $('sizeVal').textContent = S.textSize + ' px';
    $('txt').style.setProperty('--ts', S.textSize + 'px');
    saveSettings();
  });
  document.querySelectorAll('#segTheme button').forEach(b => b.addEventListener('click', () => {
    S.theme = b.dataset.v;
    applyTheme();
    refreshSegs();
    saveSettings();
  }));
  document.querySelectorAll('#segZoom button').forEach(b => b.addEventListener('click', () => {
    S.zoomMode = b.dataset.v;
    refreshSegs();
    updateFitLabel();
    saveSettings();
    if (reading() && S.view !== 'text') applyZoomMode();
  }));
  document.querySelectorAll('#segMode button').forEach(b => b.addEventListener('click', () => {
    S.startMode = b.dataset.v;
    refreshSegs();
    saveSettings();
  }));
  $('sForget').addEventListener('click', async () => {
    signOut();
    await store.kvDel('key');
    await store.kvDel('sync');
    S.pass = '';
    updateSyncInfo();
    toast('Signed out. Local notes are kept.');
  });
  $('sExport').addEventListener('click', () => exportBackup().catch(e => toast(e.message, 4000)));
  $('sImport').addEventListener('click', () => $('fFile').click());
  $('fFile').addEventListener('change', async e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try { await importBackup(f); } catch (err) { toast(err.message || 'Import failed', 4000); }
  });
  const pb = $('punct');
  for (const ch of PUNCT) {
    const b = document.createElement('button');
    b.textContent = ch === ' ' ? '␣' : ch;
    b.addEventListener('click', () => appendPunct(ch));
    pb.appendChild(b);
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 250));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveNow();
    else if (reading()) keepAwake(true);
  });
  window.addEventListener('pagehide', () => { saveNow(); });
  document.addEventListener('gesturestart', e => e.preventDefault());
}

async function init() {
  let back = readReturn();
  wire();
  resize();
  const st = await store.kvGet('settings');
  if (st) {
    S.lang = st.lang || S.lang;
    S.color = st.color || S.color;
    S.width = st.width || S.width;
    if (st.clientId && !CONFIG.clientId) S.clientId = st.clientId;
    S.startMode = st.startMode === 'edit' || st.startMode === 'life' ? st.startMode : 'read';
    S.mode = S.startMode === 'edit' ? 'edit' : 'read';
    S.zoomMode = st.zoomMode === 'actual' ? 'actual' : 'fit';
    S.theme = THEMES.includes(st.theme) ? st.theme : 'paper';
    S.view = st.view === 'text' ? 'text' : 'ink';
    S.textSize = st.textSize || 20;
  }
  applyMode();
  applyTheme();
  updateFitLabel();
  $('txt').style.setProperty('--ts', S.textSize + 'px');
  $('stage').classList.toggle('textview', S.view === 'text');
  $('rView').classList.toggle('on', S.view === 'text');
  resize();
  if (reading()) keepAwake(true);
  setLang(S.lang);
  setColor(S.color);
  setWidth(S.width);
  await loadEnts();
  await loadNav();
  window.addEventListener('online', refreshPending);
  window.addEventListener('offline', refreshPending);
  if (!S.ents.length) { await seed(); await loadEnts(); }
  const cur = await store.kvGet('cur');
  let id = cur && ent(cur.page) ? cur.page : firstPage();
  await openPage(id);
  await initLife();
  binPurge().catch(() => { });
  refreshPending();
  initLifeUI({
    toast: (m, ms, a) => toast(m, ms, a),
    pages: async () => {
      const idx = await ensureIndex();
      return idx.map(p => { const e = ent(p.id); return { id: p.id, title: p.title, path: p.path, text: p.text, tags: (e && e.tags) || [], modified: e ? e.modified : '' }; });
    },
    ents: () => S.ents,
    openPage: async id => { await closeLife(); await openPage(id); },
    setTags: async (id, tags) => {
      const e = ent(id);
      if (!e) return;
      e.tags = tags;
      e.modified = nowIso();
      await store.entPut(e);
    },
    createPage: async (title, text) => {
      const t = nowIso();
      const nb = kids('', 'nb')[0];
      if (!nb) return '';
      let sec = kids(nb.id, 'sec').find(x => x.name === 'Second Brain');
      if (!sec) {
        const list = kids(nb.id, 'sec');
        sec = { id: randomId(10), type: 'sec', parent: nb.id, name: 'Second Brain', color: '#7C3AED', group: '', order: list.length ? list[list.length - 1].order + 1 : 0, level: 0, tags: [], modified: t };
        await store.entPut(sec);
      }
      const sibs = kids(sec.id, 'page');
      const pg = { id: randomId(10), type: 'page', parent: sec.id, name: (title || 'Untitled').slice(0, 80), color: '', group: '', order: sibs.length ? sibs[sibs.length - 1].order + 1 : 0, level: 0, tags: [], modified: t };
      const doc = newDoc(pg.name);
      doc.Items.push({ Id: randomId(8), Kind: 'Text', X: 40, Y: 40, W: 640, H: 44, Text: pg.name, Fill: 'none', Stroke: '#1F2937', StrokeWidth: 0, FontSize: 32 });
      let y = 110;
      for (const para of String(text || '').split(/\n{1,}/)) {
        if (!para.trim()) continue;
        const h = Math.max(30, Math.ceil(para.length / 38) * 30);
        doc.Items.push({ Id: randomId(8), Kind: 'Text', X: 40, Y: y, W: 640, H: h, Text: para, Fill: 'none', Stroke: '#1F2937', StrokeWidth: 0, FontSize: 22 });
        y += h + 14;
      }
      await store.entPut(pg);
      await store.docPut(pg.id, doc);
      await loadEnts();
      S.index = null;
      saveSoon();
      return pg.id;
    }
  });
  initJournal();
  initBrain();
  initFlow();
  initLearn();
  const qc = captureFromQuery(location.search);
  if (qc) {
    history.replaceState(null, '', location.pathname);
    await initLife();
    openLife('brain', 'flow');
    capSheet({ kind: 'cap', text: qc.text, url: qc.url, source: '', status: 'capture', tags: [], coll: '', link: '', summary: '', ideas: [], created: new Date().toISOString() }, 'capture', true);
  }
  if (S.startMode === 'life') openLife('today');
  requestAnimationFrame(loop);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  const resume = sessionStorage.getItem('inkloom.resume') === '1';
  S.pass = sessionStorage.getItem('inkloom.pass') || '';
  sessionStorage.removeItem('inkloom.pass');
  if (back && back.code) {
    try { back = await finishCode(back); } catch (e) { back = { error: e.message }; }
  }
  if (back && back.error) {
    sessionStorage.removeItem('inkloom.resume');
    if (back.error === 'interaction_required' || back.error === 'login_required' || back.error === 'consent_required') {
      if (resume && S.clientId) signIn(true);
      return;
    }
    toast('Google sign-in: ' + back.error, 4000);
    return;
  }
  if (back && back.ok && resume) {
    sessionStorage.removeItem('inkloom.resume');
    doSync(true);
    return;
  }
  if (hasToken() && (S.clientId || workerOn())) doSync(false);
}

init().catch(e => {
  document.body.insertAdjacentHTML('beforeend', '<pre style="position:fixed;inset:0;background:#fff;color:#b91c1c;padding:16px;z-index:99;white-space:pre-wrap">Inkloom failed to start\n' + String(e && e.stack || e) + '</pre>');
});

import { store } from './store.js';
import { lifeRecs, replaceLife, dropPhoto } from './life.js';
import { pick, sure } from './dialogs.js';

const KEEP_DAYS = 30;
const KEEP_MS = KEEP_DAYS * 864e5;
const LIFE_KINDS = { task: 'Task', habit: 'Habit', goal: 'Goal', diary: 'Diary entry', memory: 'Memory', cap: 'Capture', coll: 'Collection', lang: 'Language' };
const KEEP_FIELDS = 4;

function now() {
  return new Date().toISOString();
}

function rid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function lifeLabel(r) {
  return r.title || r.name || r.text || r.term || r.date || LIFE_KINDS[r.kind];
}

function lifeHasContent(r) {
  return Object.keys(r).length > KEEP_FIELDS;
}

function stamp(r) {
  const t = Date.parse(r.updated || '');
  return isNaN(t) ? 0 : t;
}

async function getBin() {
  return (await store.kvGet('bin')) || [];
}

export async function binAdd(label, ents, docs) {
  const list = await getBin();
  const id = rid();
  list.push({ id, at: Date.now(), label, ents, docs });
  await store.kvSet('bin', list);
  return id;
}

export async function binItems() {
  const out = [];
  for (const b of await getBin()) {
    const root = b.ents[0];
    const kind = root.type === 'nb' ? 'Notebook' : root.type === 'sec' ? 'Section' : 'Page';
    out.push({ key: 'p:' + b.id, label: b.label, kind, extra: b.ents.length > 1 ? b.ents.length - 1 : 0, at: b.at });
  }
  for (const r of Object.values(lifeRecs())) {
    if (!r.del || !LIFE_KINDS[r.kind] || !lifeHasContent(r)) continue;
    out.push({ key: 'l:' + r.id, label: lifeLabel(r), kind: LIFE_KINDS[r.kind], extra: 0, at: stamp(r) });
  }
  out.sort((a, b) => b.at - a.at);
  return out;
}

export function daysLeft(at) {
  return Math.max(0, Math.ceil((at + KEEP_MS - Date.now()) / 864e5));
}

async function restorePages(b) {
  const have = new Map((await store.entsAll()).map(e => [e.id, e]));
  const ids = new Set(b.ents.map(e => e.id));
  const root = b.ents[0];
  if (root.type !== 'nb' && !have.has(root.parent) && !ids.has(root.parent)) {
    return { ok: false, msg: 'Its ' + (root.type === 'page' ? 'section' : 'notebook') + ' was deleted too. Restore that first.' };
  }
  const sibs = new Map();
  for (const e of have.values()) sibs.set(e.parent, Math.max(sibs.has(e.parent) ? sibs.get(e.parent) : -1, e.order || 0));
  const byParent = new Map();
  for (const e of b.ents) {
    if (!byParent.has(e.parent)) byParent.set(e.parent, []);
    byParent.get(e.parent).push(e);
  }
  const t = now();
  let n = 0;
  for (const [parent, list] of byParent) {
    list.sort((a, c) => (a.order || 0) - (c.order || 0));
    let next = (sibs.has(parent) ? sibs.get(parent) : -1) + 1;
    const lift = root.type === 'page' && parent === root.parent ? Math.min(...list.map(x => x.level || 0)) : 0;
    for (const e of list) {
      if (have.has(e.id)) continue;
      const copy = Object.assign({}, e, { order: next++, level: Math.max(0, (e.level || 0) - lift), modified: t });
      await store.entPut(copy);
      if (e.type === 'page' && b.docs && b.docs[e.id]) await store.docPut(e.id, b.docs[e.id]);
      n++;
    }
  }
  const list = (await getBin()).filter(x => x.id !== b.id);
  await store.kvSet('bin', list);
  return { ok: true, n };
}

async function restoreLife(id) {
  const recs = Object.assign({}, lifeRecs());
  const r = recs[id];
  if (!r) return { ok: false, msg: 'Not found' };
  const t = now();
  recs[id] = Object.assign({}, r, { del: false, updated: t });
  if (r.kind === 'lang') {
    for (const c of Object.values(recs)) {
      if (c.del && c.lang === id && lifeHasContent(c)) recs[c.id] = Object.assign({}, c, { del: false, updated: t });
    }
  }
  await replaceLife(recs);
  return { ok: true, n: 1 };
}

export async function binRestore(key) {
  if (key.startsWith('l:')) return restoreLife(key.slice(2));
  const b = (await getBin()).find(x => 'p:' + x.id === key);
  if (!b) return { ok: false, msg: 'Not found' };
  return restorePages(b);
}

export async function binForever(key) {
  if (key.startsWith('p:')) {
    await store.kvSet('bin', (await getBin()).filter(x => 'p:' + x.id !== key));
    return;
  }
  await stripLife(x => 'l:' + x.id === key);
}

async function stripLife(test) {
  const recs = Object.assign({}, lifeRecs());
  let changed = false;
  for (const r of Object.values(recs)) {
    if (!r.del || !lifeHasContent(r) || !test(r)) continue;
    if (r.kind === 'memory' && r.photo) { try { await dropPhoto(r.photo); } catch (e) { } }
    recs[r.id] = { id: r.id, kind: r.kind, del: true, updated: r.updated };
    changed = true;
  }
  if (changed) await replaceLife(recs);
}

export async function binPurge() {
  const cut = Date.now() - KEEP_MS;
  const list = await getBin();
  const keep = list.filter(b => b.at >= cut);
  if (keep.length !== list.length) await store.kvSet('bin', keep);
  await stripLife(r => stamp(r) < cut);
}

export async function binEmpty() {
  await store.kvSet('bin', []);
  await stripLife(() => true);
}

export async function binSheet(toast, after) {
  for (;;) {
    const items = await binItems();
    const list = items.map(i => ({ label: i.label || '(untitled)', value: i.key, note: i.kind + (i.extra ? ' + ' + i.extra + ' inside' : '') + ' · ' + daysLeft(i.at) + ' d left' }));
    if (!list.length) {
      await pick('Recently deleted', [{ label: 'Nothing here', value: '' }], 'Deleted items stay ' + KEEP_DAYS + ' days.');
      return;
    }
    list.push({ sep: true }, { label: 'Empty recently deleted', value: '__empty', danger: true });
    const k = await pick('Recently deleted', list, 'Kept ' + KEEP_DAYS + ' days, then removed for good.');
    if (!k) return;
    if (k === '__empty') {
      if (await sure('Empty recently deleted?', 'These items cannot be restored afterwards.', 'Empty')) await binEmpty();
      continue;
    }
    const what = await pick('Recently deleted', [{ label: 'Restore', value: 'r', icon: '↩' }, { label: 'Delete forever', value: 'd', danger: true, icon: '🗑' }]);
    if (what === 'r') {
      const res = await binRestore(k);
      if (res.ok) { toast('Restored'); await after(); } else toast(res.msg, 4000);
    } else if (what === 'd') {
      await binForever(k);
    }
  }
}

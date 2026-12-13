import { store } from './store.js';

export const REPEATS = [
  ['', 'Never'],
  ['daily', 'Every day'],
  ['weekdays', 'Weekdays'],
  ['weekly', 'Every week'],
  ['biweekly', 'Every 2 weeks'],
  ['monthly', 'Every month'],
  ['yearly', 'Every year']
];

export const MOODS = ['\u{1F61E}', '\u{1F615}', '\u{1F610}', '\u{1F642}', '\u{1F604}'];

const KEY = 'life';
const listeners = new Set();
let recs = {};
let loaded = false;

const p2 = n => String(n).padStart(2, '0');

export function ymd(d) {
  d = d || new Date();
  return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
}

export function parseYmd(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
}

export function addDays(s, n) {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

export function addMonths(s, n) {
  const d = parseYmd(s);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return ymd(d);
}

export function nextDue(due, rep) {
  if (!due || !rep) return due;
  switch (rep) {
    case 'daily': return addDays(due, 1);
    case 'weekdays': {
      let n = addDays(due, 1);
      for (let i = 0; i < 3; i++) {
        const w = parseYmd(n).getDay();
        if (w === 0 || w === 6) n = addDays(n, 1);
      }
      return n;
    }
    case 'weekly': return addDays(due, 7);
    case 'biweekly': return addDays(due, 14);
    case 'monthly': return addMonths(due, 1);
    case 'yearly': return addMonths(due, 12);
    default: return due;
  }
}

export function advance(due, rep, today) {
  let n = nextDue(due, rep);
  let guard = 0;
  while (n <= today && guard++ < 800) n = nextDue(n, rep);
  return n;
}

export function repeatLabel(rep) {
  const f = REPEATS.find(r => r[0] === rep);
  return f && rep ? f[1] : '';
}

export function dayLabel(s, today) {
  if (!s) return '';
  today = today || ymd();
  if (s === today) return 'Today';
  if (s === addDays(today, 1)) return 'Tomorrow';
  if (s === addDays(today, -1)) return 'Yesterday';
  const d = parseYmd(s);
  const opts = { weekday: 'short', month: 'short', day: 'numeric' };
  if (d.getFullYear() !== parseYmd(today).getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString(undefined, opts);
}

export function newId() {
  const a = new Uint8Array(8);
  crypto.getRandomValues(a);
  return [...a].map(b => b.toString(16).padStart(2, '0')).join('');
}

export function mergeLife(local, remote) {
  const merged = {};
  let toLocal = false;
  let toRemote = false;
  const ids = new Set([...Object.keys(local || {}), ...Object.keys(remote || {})]);
  for (const id of ids) {
    const l = local && local[id];
    const r = remote && remote[id];
    if (l && !r) { merged[id] = l; toRemote = true; }
    else if (r && !l) { merged[id] = r; toLocal = true; }
    else if ((l.updated || '') >= (r.updated || '')) {
      merged[id] = l;
      if ((l.updated || '') > (r.updated || '')) toRemote = true;
    } else {
      merged[id] = r;
      toLocal = true;
    }
  }
  return { merged, toLocal, toRemote };
}

export function habitDue(h, date) {
  const days = h.days && h.days.length ? h.days : [0, 1, 2, 3, 4, 5, 6];
  return days.includes(parseYmd(date).getDay());
}

export function habitStats(h, checkDates, today) {
  const set = new Set(checkDates);
  let streak = 0;
  let d = today;
  if (habitDue(h, d) && !set.has(d)) d = addDays(d, -1);
  let guard = 0;
  while (guard++ < 1500) {
    if (!habitDue(h, d)) { d = addDays(d, -1); continue; }
    if (set.has(d)) { streak++; d = addDays(d, -1); } else break;
  }
  let due30 = 0;
  let done30 = 0;
  for (let i = 0; i < 30; i++) {
    const day = addDays(today, -i);
    if (!habitDue(h, day)) continue;
    due30++;
    if (set.has(day)) done30++;
  }
  return { streak, rate: due30 ? Math.round(done30 * 100 / due30) : 0 };
}

export function goalProgress(g) {
  const ms = g.milestones || [];
  if (!ms.length) return { done: 0, total: 0, pct: g.done ? 100 : 0 };
  const done = ms.filter(m => m.done).length;
  return { done, total: ms.length, pct: Math.round(done * 100 / ms.length) };
}

export async function initLife() {
  if (loaded) return;
  const saved = await store.kvGet(KEY);
  recs = (saved && saved.recs) || {};
  loaded = true;
}

export function lifeRecs() {
  return recs;
}

export function onLife(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function fire() {
  for (const fn of listeners) { try { fn(); } catch (e) { } }
}

async function persist() {
  await store.kvSet(KEY, { recs });
}

export async function replaceLife(next) {
  recs = next;
  await persist();
  fire();
}

export function all(kind) {
  return Object.values(recs).filter(r => r.kind === kind && !r.del);
}

export function get(id) {
  const r = recs[id];
  return r && !r.del ? r : null;
}

export async function put(rec) {
  if (!rec.id) rec.id = newId();
  rec.updated = new Date().toISOString();
  recs[rec.id] = rec;
  await persist();
  fire();
  return rec;
}

let watching = null;

export function watchRemovals() {
  watching = [];
}

export function takeRemovals() {
  const w = watching || [];
  watching = null;
  return w;
}

export async function undelete(ids) {
  const t = new Date().toISOString();
  let n = 0;
  for (const id of ids) {
    const r = recs[id];
    if (!r || !r.del) continue;
    recs[id] = Object.assign({}, r, { del: false, updated: t });
    n++;
  }
  if (!n) return 0;
  await persist();
  fire();
  return n;
}

export async function remove(id) {
  const r = recs[id];
  if (!r) return;
  if (watching) watching.push(id);
  recs[id] = Object.assign({}, r, { del: true, updated: new Date().toISOString() });
  await persist();
  fire();
}

export function checksOf(habitId) {
  return all('check').filter(c => c.habit === habitId).map(c => c.date);
}

export async function toggleCheck(habitId, date) {
  const id = 'c-' + habitId + '-' + date;
  if (get(id)) await remove(id);
  else await put({ id, kind: 'check', habit: habitId, date });
}

export function diaryOf(date) {
  return get('d-' + date);
}

export async function saveDiary(date, patch) {
  const cur = diaryOf(date) || { id: 'd-' + date, kind: 'diary', date, text: '', mood: 0, energy: 0 };
  await put(Object.assign({}, cur, patch));
}

export async function savePhoto(id, data) {
  await store.docPut('ph-' + id, { data });
}

export async function getPhoto(id) {
  const d = await store.docGet('ph-' + id);
  return d && d.data ? d.data : '';
}

export async function dropPhoto(id) {
  await store.docDel('ph-' + id);
}

export async function logTask(t, date) {
  await put({ id: 'tl-' + t.id + '-' + date, kind: 'tlog', task: t.id, title: t.title, date });
}

export async function completeTask(t, today) {
  await logTask(t, today);
  if (t.repeat && t.due) {
    const nxt = advance(t.due, t.repeat, today);
    await put(Object.assign({}, t, { due: nxt, lastDone: today }));
    return nxt;
  }
  await put(Object.assign({}, t, { done: true, doneAt: today }));
  return '';
}

export async function reopenTask(t) {
  if (t.doneAt) await remove('tl-' + t.id + '-' + t.doneAt);
  await put(Object.assign({}, t, { done: false, doneAt: '' }));
}

export function taskBuckets(today) {
  const tasks = all('task');
  const open = tasks.filter(t => !t.done);
  const byDue = (a, b) => (a.due || '9').localeCompare(b.due || '9') || (a.time || '').localeCompare(b.time || '');
  return {
    overdue: open.filter(t => t.due && t.due < today).sort(byDue),
    today: open.filter(t => t.due === today).sort(byDue),
    upcoming: open.filter(t => t.due && t.due > today).sort(byDue),
    someday: open.filter(t => !t.due),
    done: tasks.filter(t => t.done).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || '')).slice(0, 25)
  };
}

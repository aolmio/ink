import { all, get, put, remove, checksOf, toggleCheck, diaryOf, saveDiary, completeTask, reopenTask, taskBuckets, habitDue, habitStats, goalProgress, ymd, addDays, dayLabel, repeatLabel, REPEATS, MOODS, onLife } from './life.js';
import { taskIcs } from './ics.js';
import { kit, $, esc, svg, showSheet, closeSheet, val, shareIcs } from './lifekit.js';

const ICONS = {
  today: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/>',
  plan: '<path d="m4 7 2 2 3-4M4 17l2 2 3-4M13 8h7M13 18h7"/>',
  journal: '<path d="M5 3h12a2 2 0 0 1 2 2v16H7a2 2 0 0 1-2-2Z"/><path d="M9 8h6M9 12h6"/>',
  brain: '<circle cx="6" cy="7" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="12" cy="18" r="2.5"/><path d="m8.2 8.3 2.4 7.4M15.8 8l-2.6 7.7M8.5 7h7"/>',
  learn: '<path d="M3 7l9-4 9 4-9 4Z"/><path d="M7 9.5V15c0 1.5 2.2 3 5 3s5-1.5 5-3V9.5"/>'
};

const TABS = [['today', 'Today'], ['plan', 'Plan'], ['journal', 'Journal'], ['brain', 'Brain'], ['learn', 'Learn']];
const SUBS = { plan: [['tasks', 'Tasks'], ['habits', 'Habits'], ['goals', 'Goals']], journal: [['diary', 'Diary'], ['memories', 'Memories'], ['timeline', 'Timeline'], ['places', 'Places'], ['week', 'Week'], ['year', 'Year']], learn: [['study', 'Study'], ['words', 'Words'], ['progress', 'Progress']], brain: [['flow', 'Flow'], ['notes', 'Notes'], ['graph', 'Graph'], ['tags', 'Tags'], ['collections', 'Collections']] };
const subs = { plan: 'tasks', journal: 'diary', brain: 'flow', learn: 'study' };
const panes = {};
const extraActs = {};
const todayExtras = [];
let renderToken = 0;
const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

let tab = 'today';
let diaryDate = ymd();
let hooks = { toast() { }, close() { } };
let cur = null;
let saveTimer = null;
let open = false;

export function overdueCount() {
  return taskBuckets(ymd()).overdue.length;
}

function updateBadge() {
  const n = overdueCount() + taskBuckets(ymd()).today.length;
  const b = $('lifeBadge');
  if (b) { b.hidden = n === 0; b.textContent = n > 9 ? '9+' : String(n); }
}

function taskMeta(t, today) {
  const bits = [];
  if (t.due) bits.push(dayLabel(t.due, today) + (t.time ? ' ' + t.time : ''));
  if (t.repeat) bits.push('↻ ' + repeatLabel(t.repeat));
  if (t.goal) { const g = get(t.goal); if (g) bits.push('◎ ' + g.title); }
  return bits.join('  ·  ');
}

function taskRow(t, today) {
  const late = !t.done && t.due && t.due < today;
  return '<div class="trow' + (t.done ? ' done' : '') + '" data-id="' + t.id + '"><button class="chk' + (t.done ? ' on' : '') + '" data-act="tdone" aria-label="Complete"></button><div class="tx" data-act="tedit"><b>' + esc(t.title) + '</b>' + (taskMeta(t, today) ? '<small class="' + (late ? 'late' : '') + '">' + esc(taskMeta(t, today)) + '</small>' : '') + '</div></div>';
}

function habitRow(h, today) {
  const checks = checksOf(h.id);
  const st = habitStats(h, checks, today);
  const done = checks.includes(today);
  let dots = '';
  for (let i = 6; i >= 0; i--) {
    const d = addDays(today, -i);
    const on = checks.includes(d);
    dots += '<i class="dt' + (on ? ' on' : habitDue(h, d) ? '' : ' off') + '"></i>';
  }
  return '<div class="hrow" data-id="' + h.id + '"><button class="chk big' + (done ? ' on' : '') + '" data-act="hcheck" aria-label="Check in"></button><div class="tx" data-act="hedit"><b>' + esc(h.title) + '</b><small>' + (st.streak ? st.streak + ' day streak  ·  ' : '') + st.rate + '% last 30 days</small></div><div class="dots">' + dots + '</div></div>';
}

function goalCard(g) {
  const p = goalProgress(g);
  const linked = all('task').filter(t => t.goal === g.id);
  const open = linked.filter(t => !t.done).length;
  let ms = '';
  for (const m of g.milestones || []) ms += '<div class="mrow' + (m.done ? ' done' : '') + '" data-gid="' + g.id + '" data-mid="' + m.id + '"><button class="chk sm' + (m.done ? ' on' : '') + '" data-act="mcheck" aria-label="Milestone"></button><span>' + esc(m.t) + '</span></div>';
  return '<div class="card goal" data-id="' + g.id + '"><div class="ghead" data-act="gedit"><b>' + esc(g.title) + '</b><span class="pct">' + p.pct + '%</span></div><div class="bar"><i style="width:' + p.pct + '%"></i></div><small class="meta">' + (g.due ? 'By ' + esc(dayLabel(g.due)) + '  ·  ' : '') + (p.total ? p.done + ' of ' + p.total + ' milestones' : 'No milestones yet') + (open ? '  ·  ' + open + ' open task' + (open > 1 ? 's' : '') : '') + '</small>' + (g.why ? '<p class="why">' + esc(g.why) + '</p>' : '') + ms + '</div>';
}

function moodRow(date) {
  const e = diaryOf(date) || {};
  let m = '';
  for (let i = 1; i <= 5; i++) m += '<button class="mood' + (e.mood === i ? ' on' : '') + '" data-act="mood" data-v="' + i + '" aria-label="Mood ' + i + '">' + MOODS[i - 1] + '</button>';
  let n = '';
  for (let i = 1; i <= 5; i++) n += '<button class="en' + (e.energy >= i ? ' on' : '') + '" data-act="energy" data-v="' + i + '" aria-label="Energy ' + i + '"><i style="height:' + (6 + i * 4) + 'px"></i></button>';
  return '<div class="mrow2"><div><small>Mood</small><div class="moods">' + m + '</div></div><div><small>Energy</small><div class="ens">' + n + '</div></div></div>';
}

function chart() {
  const today = ymd();
  let bars = '';
  let any = false;
  for (let i = 13; i >= 0; i--) {
    const d = addDays(today, -i);
    const e = diaryOf(d);
    const x = (13 - i) * 22 + 4;
    const mh = e && e.mood ? e.mood * 12 : 0;
    const eh = e && e.energy ? e.energy * 12 : 0;
    if (mh || eh) any = true;
    bars += '<rect class="bm" x="' + x + '" y="' + (64 - mh) + '" width="8" height="' + mh + '" rx="3"/><rect class="be" x="' + (x + 9) + '" y="' + (64 - eh) + '" width="8" height="' + eh + '" rx="3"/>';
  }
  if (!any) return '<p class="empty">Log mood and energy for a few days to see your pattern here.</p>';
  return '<svg class="chart" viewBox="0 0 316 70" preserveAspectRatio="none">' + bars + '</svg><div class="legend"><span><i class="bm"></i>Mood</span><span><i class="be"></i>Energy</span><span>Last 14 days</span></div>';
}

function renderToday() {
  const today = ymd();
  const b = taskBuckets(today);
  const dueNow = b.overdue.concat(b.today);
  const habits = all('habit').filter(h => habitDue(h, today));
  const left = habits.filter(h => !checksOf(h.id).includes(today)).length;
  const d = new Date();
  let h = '<div class="hello"><small>' + esc(d.toLocaleDateString(undefined, { weekday: 'long' })) + '</small><b>' + esc(d.toLocaleDateString(undefined, { month: 'long', day: 'numeric' })) + '</b><span>' + dueNow.length + ' to do  ·  ' + left + ' habit' + (left === 1 ? '' : 's') + ' left</span></div>';
  h += '<h4>To do</h4><div class="card list">' + (dueNow.length ? dueNow.map(t => taskRow(t, today)).join('') : '<p class="empty">Nothing due today. Add a task with the plus button.</p>') + '</div>';
  if (habits.length) h += '<h4>Habits</h4><div class="card list">' + habits.map(x => habitRow(x, today)).join('') + '</div>';
  h += '<h4>How is today</h4><div class="card">' + moodRow(today) + '<button class="wide soft" data-act="godiary">Write in your diary</button></div>';
  for (const f of todayExtras) { try { h += f(today) || ''; } catch (e) { } }
  const goals = all('goal').filter(g => goalProgress(g).pct < 100).slice(0, 3);
  if (goals.length) h += '<h4>Goals</h4>' + goals.map(goalCard).join('');
  return h;
}

function section(title, list, today, cls) {
  if (!list.length) return '';
  return '<h4 class="' + (cls || '') + '">' + title + '  ·  ' + list.length + '</h4><div class="card list">' + list.map(t => taskRow(t, today)).join('') + '</div>';
}

function renderTasks() {
  const today = ymd();
  const b = taskBuckets(today);
  let h = section('Overdue', b.overdue, today, 'late') + section('Today', b.today, today) + section('Upcoming', b.upcoming, today) + section('Someday', b.someday, today);
  if (!h) h = '<p class="empty big">No open tasks. Tap the plus button to add one. Pick a repeat to make it recurring.</p>';
  if (b.done.length) h += '<details class="card fold"><summary>Completed  ·  ' + b.done.length + '</summary><div class="list">' + b.done.map(t => taskRow(t, today)).join('') + '</div></details>';
  return h;
}

function renderHabits() {
  const today = ymd();
  const hs = all('habit');
  if (!hs.length) return '<p class="empty big">Habits are small things you repeat. Add one, then check it in each day to build a streak.</p>';
  return '<div class="card list">' + hs.map(h => habitRow(h, today)).join('') + '</div>';
}

function renderGoals() {
  const gs = all('goal');
  if (!gs.length) return '<p class="empty big">Add a goal and break it into milestones. Tasks can link to a goal so progress stays visible.</p>';
  const act = gs.filter(g => goalProgress(g).pct < 100);
  const done = gs.filter(g => goalProgress(g).pct >= 100);
  return act.map(goalCard).join('') + (done.length ? '<h4>Achieved</h4>' + done.map(goalCard).join('') : '');
}

function renderDiary() {
  const today = ymd();
  const e = diaryOf(diaryDate) || {};
  const label = dayLabel(diaryDate, today);
  let h = '<div class="card"><div class="dhd"><b>' + esc(label) + '</b>' + (diaryDate !== today ? '<button class="mini" data-act="dtoday">Back to today</button>' : '') + '</div>' + moodRow(diaryDate) + '<textarea id="dtext" placeholder="What happened today? What did you notice, feel or learn?">' + esc(e.text || '') + '</textarea></div>';
  h += '<h4>Mood and energy</h4><div class="card">' + chart() + '</div>';
  const es = all('diary').filter(x => x.date !== diaryDate && ((x.text && x.text.trim()) || x.mood || x.energy)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 60);
  if (es.length) h += '<h4>Earlier</h4><div class="card list">' + es.map(x => '<div class="drow" data-date="' + x.date + '" data-act="dopen"><span class="dm">' + (x.mood ? MOODS[x.mood - 1] : '·') + '</span><div class="tx"><b>' + esc(dayLabel(x.date, today)) + '</b><small>' + esc((x.text || '').replace(/\s+/g, ' ').slice(0, 90)) + '</small></div></div>').join('') + '</div>';
  return h;
}

function key() {
  if (tab === 'today') return tab;
  return tab + ':' + subs[tab];
}

function builtin() {
  return {
    'today': { render: renderToday, add: () => taskForm(null) },
    'plan:tasks': { render: renderTasks, add: () => taskForm(null) },
    'plan:habits': { render: renderHabits, add: () => habitForm(null) },
    'plan:goals': { render: renderGoals, add: () => goalForm(null) },
    'journal:diary': { render: renderDiary }
  };
}

function pane() {
  return panes[key()] || builtin()[key()] || { render: () => '<p class="empty big">Coming soon</p>' };
}

async function render() {
  if (!open) { updateBadge(); return; }
  const body = $('lbody');
  const keepTop = body.scrollTop;
  const my = ++renderToken;
  const p = pane();
  let html = p.render();
  if (html && typeof html.then === 'function') html = await html;
  if (my !== renderToken) return;
  const subHtml = SUBS[tab] ? '<div class="subs">' + SUBS[tab].map(x => '<button data-act="sub" data-sub="' + x[0] + '" class="' + (subs[tab] === x[0] ? 'on' : '') + '">' + x[1] + '</button>').join('') + '</div>' : '';
  body.innerHTML = subHtml + html;
  body.scrollTop = keepTop;
  if (p.after) p.after(body);
  $('lTitle').textContent = TABS.find(t => t[0] === tab)[1];
  document.querySelectorAll('#lnav button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  $('lAdd').hidden = !p.add;
  updateBadge();
}

function rowOf(el, sel) {
  return el.closest(sel);
}

function goalOptions(sel) {
  return '<option value="">No goal</option>' + all('goal').map(g => '<option value="' + g.id + '"' + (g.id === sel ? ' selected' : '') + '>' + esc(g.title) + '</option>').join('');
}

function taskForm(t) {
  const isNew = !t;
  t = t || { kind: 'task', title: '', due: tab === 'plan' ? '' : ymd(), time: '', repeat: '', goal: '', notes: '' };
  const html = '<label>Task<input type="text" name="title" value="' + esc(t.title) + '" placeholder="What needs doing?" autocomplete="off"></label>'
    + '<div class="two"><label>Date<input type="date" name="due" value="' + esc(t.due || '') + '"></label><label>Time<input type="time" name="time" value="' + esc(t.time || '') + '"></label></div>'
    + '<div class="chips" id="qd"><button type="button" data-d="0">Today</button><button type="button" data-d="1">Tomorrow</button><button type="button" data-d="7">Next week</button><button type="button" data-d="">No date</button></div>'
    + '<label>Repeat<select name="repeat">' + REPEATS.map(r => '<option value="' + r[0] + '"' + (r[0] === (t.repeat || '') ? ' selected' : '') + '>' + r[1] + '</option>').join('') + '</select></label>'
    + '<label>Goal<select name="goal">' + goalOptions(t.goal) + '</select></label>'
    + '<label>Notes<input type="text" name="notes" value="' + esc(t.notes || '') + '" placeholder="Optional" autocomplete="off"></label>'
    + '<div class="chips"><button type="button" id="tIcs">Add an alert to Calendar</button></div><small class="meta">Calendar shows the alert on this phone. The app itself cannot ring while it is closed.</small>';
  showSheet(isNew ? 'New task' : 'Edit task', html, async () => {
    const title = val('title');
    if (!title) { hooks.toast('Give the task a name'); return false; }
    let due = val('due');
    const repeat = val('repeat');
    if (repeat && !due) due = ymd();
    await put(Object.assign({}, t, { kind: 'task', title, due, time: val('time'), repeat, goal: val('goal'), notes: val('notes'), done: false }));
    return true;
  }, isNew ? null : async () => { await remove(t.id); });
  $('tIcs').onclick = async () => {
    const s = taskIcs({ id: t.id, title: val('title'), due: val('due'), time: val('time'), repeat: val('repeat'), notes: val('notes') });
    if (!s) { hooks.toast('Add a name and a date first'); return; }
    await shareIcs('Inkloom reminder.ics', s);
  };
  $('lsheet').querySelectorAll('#qd button').forEach(b => b.onclick = () => {
    const d = b.dataset.d;
    $('lsheet').querySelector('[name="due"]').value = d === '' ? '' : addDays(ymd(), Number(d));
  });
}

function habitForm(h) {
  const isNew = !h;
  h = h || { kind: 'habit', title: '', days: [] };
  const days = h.days && h.days.length ? h.days : [0, 1, 2, 3, 4, 5, 6];
  const html = '<label>Habit<input type="text" name="title" value="' + esc(h.title) + '" placeholder="Read 10 pages, walk, study Thai" autocomplete="off"></label><small class="lab">Days</small><div class="chips days" id="hd">' + DAYS.map((d, i) => '<button type="button" data-d="' + i + '" class="' + (days.includes(i) ? 'on' : '') + '">' + d + '</button>').join('') + '</div>';
  showSheet(isNew ? 'New habit' : 'Edit habit', html, async () => {
    const title = val('title');
    if (!title) { hooks.toast('Give the habit a name'); return false; }
    const sel = [...$('lsheet').querySelectorAll('#hd button.on')].map(b => Number(b.dataset.d));
    if (!sel.length) { hooks.toast('Pick at least one day'); return false; }
    await put(Object.assign({}, h, { kind: 'habit', title, days: sel.length === 7 ? [] : sel }));
    return true;
  }, isNew ? null : async () => { await remove(h.id); });
  $('lsheet').querySelectorAll('#hd button').forEach(b => b.onclick = () => b.classList.toggle('on'));
}

function goalForm(g) {
  const isNew = !g;
  g = g || { kind: 'goal', title: '', why: '', due: '', milestones: [] };
  const html = '<label>Goal<input type="text" name="title" value="' + esc(g.title) + '" placeholder="Speak Thai in daily life" autocomplete="off"></label>'
    + '<label>Why it matters<input type="text" name="why" value="' + esc(g.why || '') + '" placeholder="Optional" autocomplete="off"></label>'
    + '<label>Target date<input type="date" name="due" value="' + esc(g.due || '') + '"></label>'
    + '<label>Milestones, one per line<textarea name="ms" rows="5" placeholder="Finish unit 1&#10;Hold a 5 minute conversation">' + esc((g.milestones || []).map(m => m.t).join('\n')) + '</textarea></label>';
  showSheet(isNew ? 'New goal' : 'Edit goal', html, async () => {
    const title = val('title');
    if (!title) { hooks.toast('Give the goal a name'); return false; }
    const old = g.milestones || [];
    const lines = ($('lsheet').querySelector('[name="ms"]').value || '').split('\n').map(x => x.trim()).filter(Boolean);
    const ms = lines.map((t, i) => {
      const f = old.find(m => m.t === t);
      return f || { id: Date.now().toString(36) + i, t, done: false };
    });
    await put(Object.assign({}, g, { kind: 'goal', title, why: val('why'), due: val('due'), milestones: ms }));
    return true;
  }, isNew ? null : async () => { await remove(g.id); });
}

async function onClick(e) {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  const today = ymd();
  const dd = key() === 'journal:diary' ? diaryDate : today;
  if (extraActs[act]) { await extraActs[act](el, e); return; }
  if (act === 'sub') { if (key() === 'journal:diary') await flushDiary(); subs[tab] = el.dataset.sub; render(); $('lbody').scrollTop = 0; }
  else if (act === 'tdone') {
    const r = rowOf(el, '.trow');
    const t = get(r.dataset.id);
    if (!t) return;
    if (t.done) await reopenTask(t);
    else {
      const nxt = await completeTask(t, today);
      if (nxt) hooks.toast('Next: ' + dayLabel(nxt, today));
    }
  } else if (act === 'tedit') taskForm(get(rowOf(el, '.trow').dataset.id));
  else if (act === 'hcheck') await toggleCheck(rowOf(el, '.hrow').dataset.id, today);
  else if (act === 'hedit') habitForm(get(rowOf(el, '.hrow').dataset.id));
  else if (act === 'gedit') goalForm(get(rowOf(el, '.goal').dataset.id));
  else if (act === 'mcheck') {
    const r = rowOf(el, '.mrow');
    const g = get(r.dataset.gid);
    if (!g) return;
    const ms = g.milestones.map(m => m.id === r.dataset.mid ? Object.assign({}, m, { done: !m.done }) : m);
    await put(Object.assign({}, g, { milestones: ms }));
    if (ms.every(m => m.done)) hooks.toast('Goal complete');
  } else if (act === 'mood') await saveDiary(dd, { mood: Number(el.dataset.v) === (diaryOf(dd) || {}).mood ? 0 : Number(el.dataset.v) });
  else if (act === 'energy') await saveDiary(dd, { energy: Number(el.dataset.v) === (diaryOf(dd) || {}).energy ? 0 : Number(el.dataset.v) });
  else if (act === 'godiary') { diaryDate = today; subs.journal = 'diary'; setTab('journal'); }
  else if (act === 'dopen') { diaryDate = el.dataset.date; render(); $('lbody').scrollTop = 0; }
  else if (act === 'dtoday') { diaryDate = today; render(); }
}

async function flushDiaryNow() {
  await flushDiary();
}

function flushDiary() {
  const ta = $('dtext');
  if (!ta) return Promise.resolve();
  clearTimeout(saveTimer);
  return saveDiary(diaryDate, { text: ta.value });
}

export async function setTab(t) {
  if (key() === 'journal:diary') await flushDiary();
  tab = t;
  render();
  $('lbody').scrollTop = 0;
}

export function openLife(t, sub) {
  open = true;
  if (t) tab = t;
  if (t && sub) subs[t] = sub;
  $('life').hidden = false;
  document.body.classList.add('lifeopen');
  render();
}

export async function closeLife() {
  if (key() === 'journal:diary') await flushDiary();
  open = false;
  $('life').hidden = true;
  closeSheet();
  document.body.classList.remove('lifeopen');
  updateBadge();
  hooks.close();
}

export function registerPane(k, p) {
  panes[k] = p;
}

export function registerToday(fn) {
  todayExtras.push(fn);
}

export function registerActs(a) {
  Object.assign(extraActs, a);
}

export function rerender() {
  return render();
}

export function showDiary(date) {
  diaryDate = date;
  subs.journal = 'diary';
  setTab('journal');
}

export function showSub(t, sub) {
  subs[t] = sub;
  setTab(t);
}

export function currentTab() {
  return tab;
}

export function lifeOpen() {
  return open;
}

export function initLifeUI(h) {
  hooks = Object.assign(hooks, h);
  Object.assign(kit.hooks, h);
  kit.hooks.rerender = render;
  $('lnav').innerHTML = TABS.map(t => '<button data-tab="' + t[0] + '">' + svg(ICONS[t[0]]) + '<span>' + t[1] + '</span></button>').join('');
  $('lnav').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setTab(b.dataset.tab); });
  $('lbody').addEventListener('click', onClick);
  $('lbody').addEventListener('input', e => {
    if (e.target.id !== 'dtext') return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveDiary(diaryDate, { text: e.target.value }), 500);
  });
  $('lClose').addEventListener('click', closeLife);
  $('lscrim').addEventListener('click', closeSheet);
  $('lAdd').addEventListener('click', () => { const p = pane(); if (p.add) p.add(); });
  onLife(() => { if (open && document.activeElement && document.activeElement.id === 'dtext') { updateBadge(); return; } render(); });
  kit.hooks.setTab = setTab;
  updateBadge();
}

import { all, get, put, remove, ymd, dayLabel, getPhoto, savePhoto, dropPhoto, MOODS, newId } from './life.js';
import { kit, $, esc, svg, showSheet, closeSheet, val, resizeImage, whereAmI, fillPhotos } from './lifekit.js';
import { registerPane, registerActs, rerender, showDiary, showSub } from './lifeui.js';
import { weekStart, shiftWeek, weekStats, weekText, weekTitle } from './weekly.js';
import { onThisDay, timelineOf, placeGroups, distanceKm, yearStats, allTags, buildNotes } from './brain.js';

let tlFilter = 'all';
let tlLimit = 80;
let myPos = null;
let reviewYear = new Date().getFullYear();
let weekFrom = weekStart(ymd());
let yearList = [];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function memCard(m, today) {
  const bits = [dayLabel(m.date, today)];
  if (m.place) bits.push(m.place);
  else if (typeof m.lat === 'number') bits.push(m.lat.toFixed(3) + ', ' + m.lon.toFixed(3));
  return '<div class="mem" data-act="medit" data-id="' + m.id + '">' + (m.photo ? '<img data-ph="' + m.photo + '" alt="">' : '') + '<div class="mt"><b>' + esc(m.title || 'Untitled memory') + '</b><small>' + esc(bits.join('  ·  ')) + '</small>' + (m.text ? '<p>' + esc(m.text.replace(/\s+/g, ' ').slice(0, 140)) + '</p>' : '') + '</div></div>';
}

function memoriesPane() {
  const today = ymd();
  const mems = all('memory').sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const diary = all('diary');
  const otd = onThisDay(diary, mems, today);
  let h = '';
  if (otd.length) {
    h += '<h4>On this day</h4><div class="card list">' + otd.map(x => x.type === 'memory'
      ? '<div class="drow" data-act="medit" data-id="' + x.rec.id + '"><span class="dm">\u{1F4F7}</span><div class="tx"><b>' + esc(x.rec.title || 'Memory') + '</b><small>' + esc(x.date.slice(0, 4)) + '</small></div></div>'
      : '<div class="drow" data-act="dgo" data-date="' + x.date + '"><span class="dm">' + (x.rec.mood ? MOODS[x.rec.mood - 1] : '·') + '</span><div class="tx"><b>' + esc(x.date.slice(0, 4)) + ' diary</b><small>' + esc((x.rec.text || '').replace(/\s+/g, ' ').slice(0, 90)) + '</small></div></div>').join('') + '</div>';
  }
  if (!mems.length) return h + '<p class="empty big">Save moments with a photo, a few words, a date and a place. Tap the plus button to add your first memory.</p>';
  return h + '<h4>Memories  ·  ' + mems.length + '</h4>' + mems.slice(0, 80).map(m => memCard(m, today)).join('');
}

export function memoryForm(m) {
  const isNew = !m;
  m = m || { kind: 'memory', title: '', text: '', date: ymd(), place: '', photo: '' };
  let pending = null;
  let lat = typeof m.lat === 'number' ? m.lat : null;
  let lon = typeof m.lon === 'number' ? m.lon : null;
  const html = '<div class="photobox" id="pbox">' + (m.photo ? '<img data-ph="' + m.photo + '" alt="">' : '<span>No photo yet</span>') + '</div>'
    + '<label class="filebtn">Choose or take a photo<input type="file" accept="image/*" id="pfile"></label>'
    + '<label>Title<input type="text" name="title" value="' + esc(m.title || '') + '" placeholder="A name for this moment" autocomplete="off"></label>'
    + '<label>What happened<textarea name="text" rows="4" placeholder="Write a few words. Use #tags and [[links]]">' + esc(m.text || '') + '</textarea></label>'
    + '<div class="two"><label>Date<input type="date" name="date" value="' + esc(m.date || ymd()) + '"></label><label>Place<input type="text" name="place" value="' + esc(m.place || '') + '" placeholder="Name of the place" autocomplete="off"></label></div>'
    + '<div class="locrow"><button type="button" id="locBtn" class="mini">Use my location</button><small id="locTxt">' + (lat !== null ? esc(lat.toFixed(4) + ', ' + lon.toFixed(4)) : 'No location saved') + '</small>' + (lat !== null ? '<button type="button" id="locClr" class="mini">Clear</button>' : '') + '</div>';
  const s = showSheet(isNew ? 'New memory' : 'Edit memory', html, async () => {
    const title = val('title');
    if (!title && !pending && !m.photo && !val('text')) { kit.hooks.toast('Add a photo, title or a few words'); return false; }
    let photo = m.photo || '';
    if (pending) {
      const id = newId();
      await savePhoto(id, pending);
      if (photo) await dropPhoto(photo);
      photo = id;
    }
    const rec = Object.assign({}, m, { kind: 'memory', title, text: $('lsheet').querySelector('[name="text"]').value.trim(), date: val('date') || ymd(), place: val('place'), photo });
    if (lat !== null) { rec.lat = lat; rec.lon = lon; } else { delete rec.lat; delete rec.lon; }
    await put(rec);
    return true;
  }, isNew ? null : async () => {
    await remove(m.id);
  });
  fillPhotos(s, getPhoto);
  $('pfile').onchange = async e => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    try {
      pending = await resizeImage(f, 1000, 0.72);
      $('pbox').innerHTML = '<img alt="">';
      $('pbox').querySelector('img').src = pending;
    } catch (err) { kit.hooks.toast(err.message); }
  };
  $('locBtn').onclick = async () => {
    $('locTxt').textContent = 'Finding you…';
    try {
      const p = await whereAmI();
      lat = p.lat; lon = p.lon;
      $('locTxt').textContent = lat.toFixed(4) + ', ' + lon.toFixed(4);
    } catch (err) { $('locTxt').textContent = err.message; }
  };
  if ($('locClr')) $('locClr').onclick = () => { lat = null; lon = null; $('locTxt').textContent = 'No location saved'; };
}

const TL_ICON = { diary: '\u{1F4D3}', memory: '\u{1F4F7}', task: '✅', goal: '\u{1F3AF}', note: '✎' };

function timelinePane() {
  const today = ymd();
  const items = timelineOf({ diary: all('diary'), memories: all('memory'), tlogs: all('tlog'), goals: all('goal'), pages: kit.hooks.ents().filter(e => e.type === 'page') });
  const f = tlFilter === 'all' ? items : items.filter(i => i.type === tlFilter);
  const chips = [['all', 'All'], ['diary', 'Diary'], ['memory', 'Memories'], ['task', 'Tasks'], ['goal', 'Goals'], ['note', 'Notes']];
  let h = '<div class="chips tl">' + chips.map(c => '<button data-act="tlf" data-f="' + c[0] + '" class="' + (tlFilter === c[0] ? 'on' : '') + '">' + c[1] + '</button>').join('') + '</div>';
  if (!f.length) return h + '<p class="empty big">Your life timeline fills in as you write diary entries, save memories, finish tasks and edit notes.</p>';
  let last = '';
  let out = '';
  for (const i of f.slice(0, tlLimit)) {
    const mk = i.date.slice(0, 7);
    if (mk !== last) { out += '<h4 class="tlm">' + MONTH_FULL[Number(mk.slice(5)) - 1] + ' ' + mk.slice(0, 4) + '</h4>'; last = mk; }
    out += '<div class="tli" data-act="tgo" data-type="' + i.type + '" data-id="' + esc(i.id) + '"><div class="tld"><i>' + (i.type === 'diary' && i.mood ? MOODS[i.mood - 1] : TL_ICON[i.type]) + '</i></div><div class="tx"><b>' + esc(i.title) + '</b>' + (i.sub ? '<small>' + esc(i.sub) + '</small>' : '') + '<em>' + esc(dayLabel(i.date, today)) + '</em></div>' + (i.photo ? '<img class="tlp" data-ph="' + i.photo + '" alt="">' : '') + '</div>';
  }
  if (f.length > tlLimit) out += '<button class="wide soft" data-act="tmore">Show more</button>';
  return h + out;
}

function placesPane() {
  const mems = all('memory');
  const groups = placeGroups(mems);
  let h = '<div class="locrow big"><button class="mini" data-act="near">' + (myPos ? 'Update my location' : 'Sort by near me') + '</button><small>' + (myPos ? 'Sorted by distance' : 'Uses your location only on this device') + '</small></div>';
  if (!groups.length) return h + '<p class="empty big">Memories saved with a location appear here. When you add a memory, tap Use my location.</p>';
  if (myPos) for (const g of groups) g.km = distanceKm(myPos.lat, myPos.lon, g.lat, g.lon);
  const list = myPos ? groups.slice().sort((a, b) => a.km - b.km) : groups;
  const lats = groups.map(g => g.lat);
  const lons = groups.map(g => g.lon);
  const minLa = Math.min(...lats), maxLa = Math.max(...lats), minLo = Math.min(...lons), maxLo = Math.max(...lons);
  const sx = v => maxLo === minLo ? 160 : 20 + (v - minLo) / (maxLo - minLo) * 280;
  const sy = v => maxLa === minLa ? 80 : 140 - (v - minLa) / (maxLa - minLa) * 120;
  let dots = '';
  for (const g of groups) dots += '<circle cx="' + sx(g.lon).toFixed(1) + '" cy="' + sy(g.lat).toFixed(1) + '" r="' + Math.min(14, 5 + g.items.length * 2) + '" class="pl"/>';
  if (myPos) dots += '<circle cx="' + sx(Math.min(maxLo, Math.max(minLo, myPos.lon))).toFixed(1) + '" cy="' + sy(Math.min(maxLa, Math.max(minLa, myPos.lat))).toFixed(1) + '" r="5" class="me"/>';
  h += '<div class="card"><svg class="chart" viewBox="0 0 320 160" preserveAspectRatio="xMidYMid meet">' + dots + '</svg><small class="meta">Places you have saved, drawn by position. Open a place in Maps to see the real map.</small></div>';
  h += list.map(g => '<div class="card place"><div class="ghead"><b>' + esc(g.name) + '</b><span class="pct">' + g.items.length + '</span></div><small class="meta">' + (g.km !== undefined ? (g.km < 1 ? Math.round(g.km * 1000) + ' m away' : g.km.toFixed(g.km < 10 ? 1 : 0) + ' km away') + '  ·  ' : '') + 'Last visit ' + esc(dayLabel(g.items[0].date)) + '</small>' + g.items.slice(0, 3).map(m => '<div class="mrow" data-act="medit" data-id="' + m.id + '"><span>' + esc(m.title || dayLabel(m.date)) + '</span></div>').join('') + '<a class="maplink" href="https://maps.apple.com/?ll=' + g.lat.toFixed(5) + ',' + g.lon.toFixed(5) + '&q=' + encodeURIComponent(g.name) + '" target="_blank" rel="noopener">Open in Maps</a></div>').join('');
  return h;
}

function weekData() {
  return weekStats({ start: weekFrom, diary: all('diary'), tlogs: all('tlog'), checks: all('check'), habits: all('habit'), tasks: all('task'), memories: all('memory'), slogs: all('slog'), pages: kit.hooks.ents().filter(e => e.type === 'page') });
}

function weekPane() {
  const st = weekData();
  const thisWeek = weekStart(ymd()) === weekFrom;
  const cell = (n, l) => '<div class="stat2"><b>' + n + '</b><small>' + l + '</small></div>';
  const names = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  let h = '<div class="yr"><button data-act="wprev">' + svg('<path d="m15 18-6-6 6-6"/>') + '</button><div><small>' + (thisWeek ? 'This week' : 'Week review') + '</small><b>' + esc(weekTitle(weekFrom)) + '</b></div><button data-act="wnext" ' + (thisWeek ? 'disabled' : '') + '>' + svg('<path d="m9 18 6-6-6-6"/>') + '</button></div>';
  h += '<div class="wk-days">' + st.days.map((d, i) => '<div class="' + (d.wrote || d.tasks || d.habits ? 'on' : '') + '"><small>' + names[i] + '</small><b>' + Number(d.date.slice(8)) + '</b>' + (d.mood ? MOODS[d.mood - 1] : '\u00B7') + '</div>').join('') + '</div>';
  h += '<div class="grid2">' + cell(st.tasksDone, 'tasks done') + cell(st.habitCheckins, 'habit check-ins') + cell(st.diaryDays, 'diary days') + cell(st.wordsWritten.toLocaleString(), 'words written') + cell(st.avgMood ? MOODS[Math.max(0, Math.round(st.avgMood) - 1)] + ' ' + st.avgMood : '\u2013', 'average mood') + cell(st.avgEnergy || '\u2013', 'average energy') + cell(st.memories, 'memories') + cell(st.studyMinutes, 'minutes studied') + '</div>';
  if (st.doneTitles.length) h += '<h4>Finished</h4><div class="card facts">' + st.doneTitles.map(t => '<p>' + esc(t) + '</p>').join('') + '</div>';
  if (st.habits.length) h += '<h4>Habits</h4><div class="card facts">' + st.habits.map(x => '<p><b>' + esc(x.title) + '</b>, ' + x.count + ' check-in' + (x.count === 1 ? '' : 's') + '</p>').join('') + '</div>';
  if (st.overdue || st.dueThisWeek) h += '<h4>Still open</h4><div class="card facts"><p>' + st.overdue + ' overdue from before this week</p><p>' + st.dueThisWeek + ' due this week, not done</p>' + st.overdueTitles.map(t => '<p class="meta">' + esc(t) + '</p>').join('') + '</div>';
  if (st.pagesTouched.length) h += '<h4>Pages worked on (' + st.pagesTouchedCount + ')</h4><div class="card list">' + st.pagesTouched.map(p => '<div class="drow" data-act="tgo" data-type="note" data-id="' + esc(p.id) + '"><div class="tx"><b>' + esc(p.title) + '</b></div></div>').join('') + '</div>';
  h += '<div class="card"><button class="btn" data-act="wsave">Save this review as a page</button><small class="meta">Creates a page in your Second Brain section with these numbers and links to the pages above. Write your plan for next week at the end.</small></div>';
  return h;
}

async function reviewPane() {
  const diary = all('diary');
  const mems = all('memory');
  const tlogs = all('tlog');
  const years = new Set([new Date().getFullYear()]);
  for (const d of diary) years.add(Number(d.date.slice(0, 4)));
  for (const t of tlogs) years.add(Number((t.date || '0').slice(0, 4)));
  for (const m of mems) years.add(Number((m.date || '0').slice(0, 4)));
  const list = [...years].filter(y => y > 1990).sort((a, b) => a - b);
  yearList = list;
  if (!list.includes(reviewYear)) reviewYear = list[list.length - 1];
  const pages = await kit.hooks.pages();
  const notes = buildNotes({ pages, diary, memories: mems, captures: all('cap') });
  const tags = allTags(notes);
  const st = yearStats({ year: reviewYear, diary, tlogs, checks: all('check'), habits: all('habit'), goals: all('goal'), memories: mems, pages: kit.hooks.ents().filter(e => e.type === 'page'), tags, slogs: all('slog') });
  const idx = list.indexOf(reviewYear);
  const cell = (n, l) => '<div class="stat2"><b>' + n + '</b><small>' + l + '</small></div>';
  let h = '<div class="yr"><button data-act="yprev" ' + (idx <= 0 ? 'disabled' : '') + '>' + svg('<path d="m15 18-6-6 6-6"/>') + '</button><div><small>Year in review</small><b>' + reviewYear + '</b></div><button data-act="ynext" ' + (idx >= list.length - 1 ? 'disabled' : '') + '>' + svg('<path d="m9 18 6-6-6-6"/>') + '</button></div>';
  h += '<div class="grid2">' + cell(st.diaryDays, 'diary days') + cell(st.wordsWritten.toLocaleString(), 'words written') + cell(st.bestStreak, 'best writing streak') + cell(st.avgMood ? MOODS[Math.max(0, Math.round(st.avgMood) - 1)] + ' ' + st.avgMood : '–', 'average mood') + cell(st.avgEnergy || '–', 'average energy') + cell(st.tasksDone, 'tasks done') + cell(st.habitCheckins, 'habit check-ins') + cell(st.goalsAchieved, 'goals achieved') + cell(st.memories, 'memories') + cell(st.photos, 'photos') + cell(st.places, 'places') + cell(st.notesTouched, 'notes updated') + cell(st.studyMinutes.toLocaleString(), 'minutes studied') + cell(st.studyCards.toLocaleString(), 'cards reviewed') + '</div>';
  let bars = '';
  for (let i = 0; i < 12; i++) {
    const mh = st.moodMonthly[i] * 12;
    const eh = st.energyMonthly[i] * 12;
    const x = i * 26 + 4;
    bars += '<rect class="bm" x="' + x + '" y="' + (64 - mh) + '" width="10" height="' + mh + '" rx="3"/><rect class="be" x="' + (x + 11) + '" y="' + (64 - eh) + '" width="10" height="' + eh + '" rx="3"/>';
  }
  h += '<h4>Mood and energy by month</h4><div class="card"><svg class="chart" viewBox="0 0 316 70" preserveAspectRatio="none">' + bars + '</svg><div class="mlabels">' + MONTHS.map(m => '<span>' + m[0] + '</span>').join('') + '</div><div class="legend"><span><i class="bm"></i>Mood</span><span><i class="be"></i>Energy</span></div></div>';
  const facts = [];
  if (st.topHabit) facts.push('Most consistent habit: <b>' + esc(st.topHabit.title) + '</b>, ' + st.topHabit.count + ' check-ins.');
  if (st.studyDays) facts.push('You studied on <b>' + st.studyDays + '</b> day' + (st.studyDays === 1 ? '' : 's') + ', about ' + Math.round(st.studyMinutes / st.studyDays) + ' minutes a day.');
  if (st.busiestMonth >= 0) facts.push('Busiest month: <b>' + MONTH_FULL[st.busiestMonth] + '</b>.');
  if (st.longest) facts.push('Longest diary entry: <b>' + esc(dayLabel(st.longest.date)) + '</b>, ' + st.longest.words + ' words.');
  if (facts.length) h += '<h4>Highlights</h4><div class="card facts">' + facts.map(f => '<p>' + f + '</p>').join('') + '</div>';
  if (st.happiest) h += '<h4>Brightest day</h4><div class="card"><div class="dhd"><b>' + esc(dayLabel(st.happiest.date)) + '</b><span>' + MOODS[st.happiest.mood - 1] + '</span></div>' + (st.happiest.text ? '<p class="why">' + esc(st.happiest.text) + '</p>' : '<small class="meta">Mood ' + st.happiest.mood + ' and energy ' + st.happiest.energy + '</small>') + '</div>';
  if (st.topTags.length) {
    const mx = st.topTags[0].count;
    h += '<h4>Top tags</h4><div class="card">' + st.topTags.map(t => '<div class="tbar"><span>#' + esc(t.tag) + '</span><i style="width:' + Math.max(8, Math.round(t.count * 100 / mx)) + '%"></i><em>' + t.count + '</em></div>').join('') + '</div>';
  }
  if (!st.diaryDays && !st.tasksDone && !st.memories && !st.studyDays) h += '<p class="empty">Nothing recorded for ' + reviewYear + ' yet. Use the diary, tasks and memories and this page fills in.</p>';
  return h;
}

export function initJournal() {
  registerPane('journal:memories', { render: memoriesPane, add: () => memoryForm(null), after: b => fillPhotos(b, getPhoto) });
  registerPane('journal:timeline', { render: timelinePane, after: b => fillPhotos(b, getPhoto) });
  registerPane('journal:places', { render: placesPane, add: () => memoryForm(null) });
  registerPane('journal:week', { render: weekPane });
  registerPane('journal:year', { render: reviewPane });
  registerActs({
    medit: el => memoryForm(get(el.dataset.id)),
    dgo: el => showDiary(el.dataset.date),
    tlf: el => { tlFilter = el.dataset.f; tlLimit = 80; rerender(); },
    tmore: () => { tlLimit += 80; rerender(); },
    tgo: async el => {
      const t = el.dataset.type;
      const id = el.dataset.id;
      if (t === 'diary') showDiary(id);
      else if (t === 'memory') { const m = get(id); if (m) memoryForm(m); }
      else if (t === 'note') await kit.hooks.openPage(id);
      else if (t === 'goal') showSub('plan', 'goals');
      else if (t === 'task') showSub('plan', 'tasks');
    },
    near: async () => {
      try { myPos = await whereAmI(); } catch (e) { kit.hooks.toast(e.message); }
      rerender();
    },
    wprev: () => { weekFrom = shiftWeek(weekFrom, -1); rerender(); },
    wnext: () => { if (weekFrom < weekStart(ymd())) weekFrom = shiftWeek(weekFrom, 1); rerender(); },
    wsave: async () => {
      const st = weekData();
      const id = await kit.hooks.createPage('Week review ' + weekTitle(weekFrom), weekText(st));
      if (id) { kit.hooks.toast('Saved as a page'); await kit.hooks.openPage(id); }
    },
    yprev: () => { const i = yearList.indexOf(reviewYear); if (i > 0) reviewYear = yearList[i - 1]; rerender(); },
    ynext: () => { const i = yearList.indexOf(reviewYear); if (i >= 0 && i < yearList.length - 1) reviewYear = yearList[i + 1]; rerender(); }
  });
}

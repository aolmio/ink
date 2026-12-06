import { all, get, put, remove, ymd, dayLabel, newId } from './life.js';
import { kit, $, esc, svg, showSheet, closeSheet, val } from './lifekit.js';
import { registerPane, registerActs, registerToday, rerender, showSub, setTab } from './lifeui.js';
import { PRESETS, LEVELS, GRADES, newCard, schedule, cardState, dueCards, parseBulk, langStats } from './learn.js';

let curLang = '';
let session = null;
let wordFilter = '';

function langs() {
  return all('lang').sort((a, b) => (a.created || '').localeCompare(b.created || ''));
}

function current() {
  const ls = langs();
  if (!ls.length) return null;
  return ls.find(l => l.id === curLang) || ls[0];
}

function cardsOf(l) {
  return all('vocab').filter(v => v.lang === l.id);
}

function logsOf(l) {
  return all('slog').filter(x => x.lang === l.id);
}

function stats(l) {
  return langStats(cardsOf(l), logsOf(l), ymd(), l.goalWords || 500, l.goalMin || 15);
}

async function addLang(base) {
  const rec = await put(Object.assign({ kind: 'lang', name: 'Language', native: '', code: '', tts: '', level: 'Beginner', goalMin: 15, goalWords: 500, reading: 'Reading', created: new Date().toISOString() }, base));
  curLang = rec.id;
  return rec;
}

async function logInto(l, patch) {
  const today = ymd();
  const id = 'sl-' + l.id + '-' + today;
  const old = get(id) || { id, kind: 'slog', lang: l.id, date: today, minutes: 0, secs: 0, cards: 0, again: 0 };
  await put(Object.assign({}, old, {
    minutes: (old.minutes || 0) + (patch.minutes || 0),
    secs: (old.secs || 0) + (patch.secs || 0),
    cards: (old.cards || 0) + (patch.cards || 0),
    again: (old.again || 0) + (patch.again || 0)
  }));
}

function switcher(l) {
  return '<div class="chips tl">' + langs().map(x => '<button data-act="llang" data-id="' + x.id + '" class="' + (x.id === l.id ? 'on' : '') + '">' + esc(x.name) + '</button>').join('') + '<button data-act="lnew">+ Add</button></div>';
}

function onboarding() {
  return '<p class="empty big">Pick a language to study. Add words, review them with spaced repetition and watch your progress build.</p><div class="card list">' + PRESETS.map(p => '<div class="drow" data-act="lpreset" data-code="' + p.code + '"><span class="dm">' + esc(p.native.slice(0, 2)) + '</span><div class="tx"><b>' + esc(p.name) + '</b><small>' + esc(p.native) + '</small></div></div>').join('') + '<div class="drow" data-act="lnew"><span class="dm">+</span><div class="tx"><b>Another language</b><small>Name it yourself</small></div></div></div>';
}

function studyPane() {
  const l = current();
  if (!l) return onboarding();
  const today = ymd();
  const cards = cardsOf(l);
  const queue = dueCards(cards, today, 10);
  const due = cards.filter(c => c.seen && c.due <= today).length;
  const fresh = Math.min(10, cards.filter(c => !c.seen).length);
  const st = stats(l);
  let h = switcher(l);
  h += '<div class="card study"><small>' + esc(l.name) + (l.level ? '  ·  ' + esc(l.level) : '') + '</small><b class="big">' + queue.length + '</b><span>' + due + ' to review  ·  ' + fresh + ' new</span>' + (queue.length ? '<button class="primary wide" data-act="lstart">Start review</button>' : '<p class="empty">' + (cards.length ? 'All caught up. Come back tomorrow.' : 'Add your first words to begin.') + '</p>') + '</div>';
  h += '<h4>Today</h4><div class="card"><div class="ghead"><b>Study time</b><span class="pct">' + st.weekMinutes + ' min this week</span></div><div class="bar"><i style="width:' + st.minutePct + '%"></i></div><small class="meta">Goal ' + (l.goalMin || 15) + ' min a day  ·  ' + (st.streak ? st.streak + ' day streak' : 'No streak yet') + '</small><div class="chips"><button data-act="llog" data-m="5">+5 min</button><button data-act="llog" data-m="10">+10 min</button><button data-act="llog" data-m="20">+20 min</button></div></div>';
  h += '<div class="two2"><button class="wide soft" data-act="lbulk">Add many words</button><button class="wide soft" data-act="ledit">Language settings</button></div>';
  return h;
}

function wordRow(c) {
  const s = cardState(c);
  return '<div class="nrow" data-act="vedit" data-id="' + c.id + '" data-q="' + esc((c.term + ' ' + (c.reading || '') + ' ' + (c.meaning || '')).toLowerCase()) + '"><div class="tx"><b>' + esc(c.term) + '</b><small>' + esc([c.reading, c.meaning].filter(Boolean).join('  ·  ')) + '</small></div><span class="st ' + s + '">' + s + '</span></div>';
}

function wordsPane() {
  const l = current();
  if (!l) return onboarding();
  const cards = cardsOf(l).sort((a, b) => (b.created || '').localeCompare(a.created || '') || a.term.localeCompare(b.term));
  let h = switcher(l) + '<input id="wfilter" class="search" type="search" placeholder="Filter words" value="' + esc(wordFilter) + '" autocomplete="off">';
  if (!cards.length) return h + '<p class="empty big">No words yet. Tap the plus button, or use Add many words in Study.</p>';
  return h + '<h4>' + cards.length + ' words</h4><div class="card list" id="wlist">' + cards.map(wordRow).join('') + '</div>';
}

function wordsAfter(body) {
  const f = body.querySelector('#wfilter');
  if (!f) return;
  const apply = () => {
    wordFilter = f.value;
    const q = f.value.trim().toLowerCase();
    body.querySelectorAll('#wlist .nrow').forEach(r => { r.hidden = !!q && !r.dataset.q.includes(q); });
  };
  f.oninput = apply;
  apply();
}

function heatSvg(heat) {
  let r = '';
  heat.forEach((x, i) => {
    const c = Math.floor(i / 7);
    const rw = i % 7;
    const cls = x.v <= 0 ? 'h0' : x.v < 5 ? 'h1' : x.v < 15 ? 'h2' : 'h3';
    r += '<rect class="' + cls + '" x="' + (c * 14 + 2) + '" y="' + (rw * 14 + 2) + '" width="11" height="11" rx="3"/>';
  });
  return '<svg class="heat" viewBox="0 0 172 100" preserveAspectRatio="xMidYMid meet">' + r + '</svg>';
}

function progressPane() {
  const l = current();
  if (!l) return onboarding();
  const st = stats(l);
  const cell = (n, t) => '<div class="stat2"><b>' + n + '</b><small>' + t + '</small></div>';
  let h = switcher(l);
  h += '<div class="card"><div class="ghead"><b>Words learned</b><span class="pct">' + st.mature + ' / ' + (l.goalWords || 500) + '</span></div><div class="bar"><i style="width:' + st.wordPct + '%"></i></div><small class="meta">A word counts as learned when you can recall it after three weeks or more.</small></div>';
  h += '<div class="grid2">' + cell(st.total, 'words') + cell(st.dueToday, 'due now') + cell(st.streak, 'day streak') + cell(st.weekMinutes, 'minutes this week') + cell(st.weekCards, 'cards this week') + cell(st.retention === null ? '–' : st.retention + '%', 'recalled, 30 days') + '</div>';
  if (st.total) {
    const p = n => Math.round(n * 100 / st.total);
    h += '<h4>Where your words are</h4><div class="card"><div class="split"><i class="sn" style="width:' + p(st.fresh) + '%"></i><i class="sl" style="width:' + p(st.learning) + '%"></i><i class="sm" style="width:' + p(st.mature) + '%"></i></div><div class="legend"><span><i class="sn"></i>New ' + st.fresh + '</span><span><i class="sl"></i>Learning ' + st.learning + '</span><span><i class="sm"></i>Learned ' + st.mature + '</span></div></div>';
  }
  h += '<h4>Last 12 weeks</h4><div class="card">' + heatSvg(st.heat) + '<small class="meta">Darker days mean more study.</small></div>';
  h += '<h4>Level</h4><div class="card"><div class="ghead"><b>' + esc(l.level || 'Beginner') + '</b><button class="mini" data-act="ledit">Change</button></div></div>';
  return h;
}

function langForm(l) {
  const html = '<label>Name<input type="text" name="name" value="' + esc(l.name || '') + '" autocomplete="off"></label>'
    + '<label>Level<select name="level">' + LEVELS.map(x => '<option' + (x === l.level ? ' selected' : '') + '>' + x + '</option>').join('') + '</select></label>'
    + '<div class="two"><label>Minutes a day<input type="number" name="goalMin" min="1" max="600" value="' + (l.goalMin || 15) + '"></label><label>Word goal<input type="number" name="goalWords" min="10" max="20000" value="' + (l.goalWords || 500) + '"></label></div>'
    + '<div class="two"><label>Speech code<input type="text" name="tts" value="' + esc(l.tts || '') + '" placeholder="th-TH" autocomplete="off"></label><label>Reading label<input type="text" name="reading" value="' + esc(l.reading || 'Reading') + '" autocomplete="off"></label></div>';
  showSheet('Language settings', html, async () => {
    const name = val('name');
    if (!name) { kit.hooks.toast('Give the language a name'); return false; }
    await put(Object.assign({}, l, { name, level: val('level'), goalMin: Math.max(1, Number(val('goalMin')) || 15), goalWords: Math.max(10, Number(val('goalWords')) || 500), tts: val('tts'), reading: val('reading') || 'Reading' }));
    return true;
  }, async () => {
    for (const v of cardsOf(l)) await remove(v.id);
    for (const x of logsOf(l)) await remove(x.id);
    await remove(l.id);
    curLang = '';
  });
}

function vocabForm(c) {
  const l = current();
  if (!l) return;
  const isNew = !c;
  c = c || newCard({ lang: l.id }, ymd());
  const html = '<label>Word or phrase<input type="text" name="term" value="' + esc(c.term) + '" autocomplete="off"></label><label>' + esc(l.reading || 'Reading') + '<input type="text" name="reading" value="' + esc(c.reading || '') + '" placeholder="Optional" autocomplete="off"></label><label>Meaning<input type="text" name="meaning" value="' + esc(c.meaning || '') + '" autocomplete="off"></label><label>Example sentence<textarea name="example" rows="3" placeholder="Optional">' + esc(c.example || '') + '</textarea></label>';
  showSheet(isNew ? 'New word' : 'Edit word', html, async () => {
    const term = val('term');
    if (!term) { kit.hooks.toast('Enter the word'); return false; }
    const ex = $('lsheet').querySelector('[name="example"]').value.trim();
    await put(Object.assign({}, c, { kind: 'vocab', lang: l.id, term, reading: val('reading'), meaning: val('meaning'), example: ex }));
    return true;
  }, isNew ? null : async () => { await remove(c.id); });
}

function bulkForm() {
  const l = current();
  if (!l) return;
  const html = '<p class="hint tight">One word per line. Separate with | or = . Use word | reading | meaning, or word = meaning.</p><label>Words<textarea name="bulk" rows="10" placeholder="สวัสดี | sawatdee | hello&#10;ขอบคุณ = thank you"></textarea></label>';
  showSheet('Add many words', html, async () => {
    const items = parseBulk($('lsheet').querySelector('[name="bulk"]').value);
    if (!items.length) { kit.hooks.toast('Nothing to add'); return false; }
    const have = new Set(cardsOf(l).map(c => c.term.trim().toLowerCase()));
    let n = 0;
    for (const it of items) {
      const k = it.term.trim().toLowerCase();
      if (have.has(k)) continue;
      have.add(k);
      await put(newCard({ lang: l.id, term: it.term, reading: it.reading, meaning: it.meaning }, ymd()));
      n++;
    }
    kit.hooks.toast(n + ' word' + (n === 1 ? '' : 's') + ' added' + (items.length > n ? ', ' + (items.length - n) + ' already there' : ''));
    return true;
  }, null, 'Add');
}

function speak(text, code) {
  if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') { kit.hooks.toast('Speech is not available here'); return; }
  const u = new SpeechSynthesisUtterance(text);
  if (code) u.lang = code;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(u);
}

function previewLabel(c, g) {
  const r = schedule(c, g, ymd());
  if (r.interval === 0) return 'Again';
  return r.interval + 'd';
}

function sessionView() {
  const s = session;
  const l = get(s.lang);
  if (!l) { closeSheet(); session = null; return; }
  if (s.i >= s.queue.length) {
    const html = '<div class="done"><b>Session complete</b><p>' + s.graded + ' card' + (s.graded === 1 ? '' : 's') + ' reviewed' + (s.again ? ', ' + s.again + ' needed another look' : '') + '.</p></div>';
    showSheet(l.name, html, null, null);
    $('lsheet').querySelector('.lsfoot').innerHTML = '<button class="primary" id="sdone">Done</button>';
    $('sdone').onclick = () => { closeSheet(); session = null; };
    return;
  }
  const q = s.queue[s.i];
  const c = get(q.id);
  if (!c) { s.i++; sessionView(); return; }
  const front = '<div class="fcard" id="fc"><small>' + (s.i + 1) + ' of ' + s.queue.length + (q.retry ? '  ·  again' : '') + '</small><b class="term">' + esc(c.term) + '</b>' + (s.flip ? '<div class="back">' + (c.reading ? '<em>' + esc(c.reading) + '</em>' : '') + '<p>' + esc(c.meaning || 'No meaning saved') + '</p>' + (c.example ? '<small>' + esc(c.example) + '</small>' : '') + '</div>' : '') + '</div>';
  const html = front + '<div class="fact"><button class="mini" id="sSpeak">Listen</button></div>';
  showSheet(l.name, html, null, null);
  const foot = $('lsheet').querySelector('.lsfoot');
  if (!s.flip) foot.innerHTML = '<button class="primary" id="sFlip">Show answer</button>';
  else foot.innerHTML = '<div class="grades">' + GRADES.map(g => '<button data-g="' + g[1] + '" class="g' + g[1] + '"><b>' + g[0] + '</b><small>' + previewLabel(c, g[1]) + '</small></button>').join('') + '</div>';
  $('sSpeak').onclick = () => speak(c.term, l.tts);
  if (!s.flip) $('sFlip').onclick = () => { s.flip = true; sessionView(); };
  else foot.querySelectorAll('button').forEach(b => b.onclick = () => grade(Number(b.dataset.g)));
}

async function grade(g) {
  const s = session;
  const l = get(s.lang);
  const q = s.queue[s.i];
  const c = get(q.id);
  const secs = Math.min(90, Math.max(2, Math.round((Date.now() - s.t0) / 1000)));
  s.t0 = Date.now();
  if (c) {
    if (q.retry && g === 0) {
      s.queue.push({ id: q.id, retry: true });
    } else {
      const upd = schedule(c, g, ymd());
      await put(Object.assign({}, c, upd));
      if (g === 0) { s.queue.push({ id: q.id, retry: true }); }
    }
    s.graded++;
    if (g === 0 && !q.retry) s.again++;
    await logInto(l, { secs, cards: q.retry ? 0 : 1, again: g === 0 && !q.retry ? 1 : 0 });
  }
  s.i++;
  s.flip = false;
  sessionView();
}

function startSession(l) {
  const queue = dueCards(cardsOf(l), ymd(), 10).map(c => ({ id: c.id, retry: false }));
  if (!queue.length) { kit.hooks.toast('Nothing to review'); return; }
  session = { lang: l.id, queue, i: 0, flip: false, graded: 0, again: 0, t0: Date.now() };
  sessionView();
}

function todayCard(today) {
  const ls = langs();
  if (!ls.length) return '';
  const rows = ls.map(l => {
    const n = dueCards(cardsOf(l), today, 10).length;
    return '<div class="drow" data-act="lstudy" data-id="' + l.id + '"><span class="dm">' + esc((l.native || l.name).slice(0, 2)) + '</span><div class="tx"><b>' + esc(l.name) + '</b><small>' + (n ? n + ' card' + (n === 1 ? '' : 's') + ' to review' : 'All caught up') + '</small></div></div>';
  }).join('');
  return '<h4>Languages</h4><div class="card list">' + rows + '</div>';
}

export function initLearn() {
  registerPane('learn:study', { render: studyPane });
  registerPane('learn:words', { render: wordsPane, add: () => vocabForm(null), after: wordsAfter });
  registerPane('learn:progress', { render: progressPane });
  registerToday(todayCard);
  registerActs({
    llang: el => { curLang = el.dataset.id; rerender(); },
    lnew: () => {
      const html = '<label>Language<input type="text" name="name" placeholder="Japanese" autocomplete="off"></label><label>Speech code<input type="text" name="tts" placeholder="ja-JP" autocomplete="off"></label>';
      showSheet('Add language', html, async () => {
        const name = val('name');
        if (!name) { kit.hooks.toast('Give the language a name'); return false; }
        await addLang({ name, tts: val('tts') });
        return true;
      }, null, 'Add');
    },
    lpreset: async el => {
      const p = PRESETS.find(x => x.code === el.dataset.code);
      if (p) await addLang({ name: p.name, native: p.native, code: p.code, tts: p.tts, reading: p.reading });
    },
    lstart: () => { const l = current(); if (l) startSession(l); },
    lstudy: el => { const l = get(el.dataset.id); if (l) { curLang = l.id; startSession(l); } },
    llog: async el => { const l = current(); if (l) { await logInto(l, { minutes: Number(el.dataset.m) }); kit.hooks.toast('Logged ' + el.dataset.m + ' minutes'); } },
    lbulk: bulkForm,
    ledit: () => { const l = current(); if (l) langForm(l); },
    vedit: el => vocabForm(get(el.dataset.id))
  });
}

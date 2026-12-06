const LINK = /\[\[([^\[\]\n]{1,120})\]\]/g;
const TAG = /(^|[\s(])#([\p{L}\p{M}\p{N}_-]{1,40})/gu;

export function norm(s) {
  return String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function linksIn(text) {
  const out = [];
  const seen = new Set();
  let m;
  LINK.lastIndex = 0;
  while ((m = LINK.exec(text || ''))) {
    const t = m[1].trim();
    const k = norm(t);
    if (k && !seen.has(k)) { seen.add(k); out.push(t); }
  }
  return out;
}

export function tagsIn(text) {
  const out = new Set();
  let m;
  TAG.lastIndex = 0;
  while ((m = TAG.exec(text || ''))) out.add(m[2].toLowerCase());
  return [...out];
}

function words(text) {
  const t = String(text || '').trim();
  if (!t) return 0;
  const latin = (t.match(/[A-Za-z0-9À-ɏ]+/g) || []).length;
  const cjk = (t.match(/[\u3040-\u30FF\u3400-\u9FFF\u0E01-\u0E2E]/g) || []).length;
  const my = (t.match(/[\u1000-\u1021\u1025-\u102A\u103F]/g) || []).length;
  return latin + Math.round((cjk + my) / 2);
}

export function wordCount(text) {
  return words(text);
}

export function buildNotes({ pages, diary, memories, captures }) {
  const notes = [];
  for (const p of pages || []) {
    const text = p.text || '';
    notes.push({ id: 'p:' + p.id, kind: 'page', ref: p.id, title: p.title || 'Untitled', text, path: p.path || '', date: p.modified || '', manual: (p.tags || []).map(norm).filter(Boolean), tags: [...new Set([...(p.tags || []).map(norm).filter(Boolean), ...tagsIn(text)])], links: linksIn(text), out: [], missing: [], mentions: [] });
  }
  for (const d of diary || []) {
    const text = d.text || '';
    notes.push({ id: 'd:' + d.date, kind: 'diary', ref: d.date, title: d.date, text, path: 'Diary', date: d.date, manual: [], tags: tagsIn(text), links: linksIn(text), out: [], missing: [], mentions: [] });
  }
  for (const m of memories || []) {
    const text = (m.title || '') + '\n' + (m.text || '');
    notes.push({ id: 'm:' + m.id, kind: 'memory', ref: m.id, title: m.title || m.date || 'Memory', text: m.text || '', path: 'Memory', date: m.date || '', manual: [], tags: tagsIn(text), links: linksIn(text), out: [], missing: [], mentions: [] });
  }
  for (const c of captures || []) {
    if (c.archived) continue;
    const text = [c.text, c.summary, (c.ideas || []).join('\n'), c.why, c.output].filter(Boolean).join('\n');
    let title = (c.text || '').split('\n').map(x => x.trim()).find(Boolean) || '';
    if (!title && c.url) { try { title = new URL(c.url).hostname.replace(/^www\./, ''); } catch (e) { title = c.url; } }
    if (title.length > 60) title = title.slice(0, 59) + '…';
    notes.push({ id: 'c:' + c.id, kind: 'cap', ref: c.id, title: title || 'Capture', text, path: 'Capture', date: c.created || '', manual: (c.tags || []).map(norm).filter(Boolean), tags: [...new Set([...(c.tags || []).map(norm).filter(Boolean), ...tagsIn(text)])], links: linksIn(text), out: [], missing: [], mentions: [], rel: c.link || '' });
  }
  const byTitle = new Map();
  for (const n of notes) {
    const k = norm(n.title);
    if (k && !byTitle.has(k)) byTitle.set(k, n.id);
  }
  for (const n of notes) {
    for (const t of n.links) {
      const id = byTitle.get(norm(t));
      if (id && id !== n.id) { if (!n.out.includes(id)) n.out.push(id); }
      else if (!id) n.missing.push(t);
    }
  }
  const noteIds = new Set(notes.map(n => n.id));
  for (const n of notes) {
    if (n.kind === 'cap' && n.rel && noteIds.has('p:' + n.rel) && !n.out.includes('p:' + n.rel)) n.out.push('p:' + n.rel);
  }
  const pageNotes = notes.filter(n => n.kind === 'page' || n.kind === 'memory');
  for (const n of notes) {
    const low = (n.text || '').toLowerCase();
    if (!low) continue;
    for (const t of pageNotes) {
      if (t.id === n.id || n.out.includes(t.id)) continue;
      const k = norm(t.title);
      if (k.length < 3 || k === 'untitled' || k === 'untitled page') continue;
      if (low.includes(k)) n.mentions.push(t.id);
    }
  }
  return notes;
}

function snippetAround(text, needle, span) {
  const low = text.toLowerCase();
  const i = low.indexOf(needle.toLowerCase());
  if (i < 0) return text.replace(/\s+/g, ' ').slice(0, span * 2);
  const a = Math.max(0, i - span);
  return (a > 0 ? '…' : '') + text.slice(a, i + needle.length + span).replace(/\s+/g, ' ') + '…';
}

export function backlinksOf(notes, id) {
  const target = notes.find(n => n.id === id);
  if (!target) return [];
  return notes.filter(n => n.out.includes(id)).map(n => ({ id: n.id, title: n.title, kind: n.kind, snippet: snippetAround(n.text, '[[' + target.title, 60) }));
}

export function mentionsOf(notes, id) {
  return notes.filter(n => n.mentions.includes(id)).map(n => ({ id: n.id, title: n.title, kind: n.kind, snippet: snippetAround(n.text, notes.find(x => x.id === id).title, 60) }));
}

export function allTags(notes) {
  const m = new Map();
  for (const n of notes) for (const t of n.tags) m.set(t, (m.get(t) || 0) + 1);
  return [...m.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

export function graphOf(notes, opts) {
  const o = Object.assign({ tags: true, diary: true, memories: true, mentions: false, captures: false }, opts || {});
  const keep = notes.filter(n => n.kind === 'page' || (n.kind === 'diary' && o.diary) || (n.kind === 'memory' && o.memories) || (n.kind === 'cap' && o.captures));
  const ids = new Set(keep.map(n => n.id));
  const nodes = keep.map(n => ({ id: n.id, kind: n.kind, label: n.title, ref: n.ref, deg: 0 }));
  const edges = [];
  const seen = new Set();
  const add = (a, b, kind) => {
    const k = a < b ? a + '|' + b + kind : b + '|' + a + kind;
    if (a === b || seen.has(k)) return;
    seen.add(k);
    edges.push({ a, b, kind });
  };
  for (const n of keep) {
    for (const t of n.out) if (ids.has(t)) add(n.id, t, 'link');
    if (o.mentions) for (const t of n.mentions) if (ids.has(t)) add(n.id, t, 'mention');
  }
  if (o.tags) {
    const use = new Map();
    for (const n of keep) for (const t of n.tags) { if (!use.has(t)) use.set(t, []); use.get(t).push(n.id); }
    for (const [t, list] of use) {
      if (list.length < 2) continue;
      const id = 't:' + t;
      nodes.push({ id, kind: 'tag', label: '#' + t, ref: t, deg: 0 });
      for (const x of list) add(id, x, 'tag');
    }
  }
  const deg = new Map();
  for (const e of edges) { deg.set(e.a, (deg.get(e.a) || 0) + 1); deg.set(e.b, (deg.get(e.b) || 0) + 1); }
  for (const n of nodes) n.deg = deg.get(n.id) || 0;
  return { nodes, edges };
}

export function layout(nodes, edges, w, h, iters) {
  const n = nodes.length;
  if (!n) return;
  iters = iters || 160;
  const idx = new Map(nodes.map((x, i) => [x.id, i]));
  const px = new Float64Array(n);
  const py = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = Math.min(w, h) * (0.15 + 0.3 * ((i * 7919) % 100) / 100);
    px[i] = w / 2 + Math.cos(a) * r;
    py[i] = h / 2 + Math.sin(a) * r;
  }
  const k = Math.sqrt((w * h) / n) * 0.8;
  const E = edges.map(e => [idx.get(e.a), idx.get(e.b)]).filter(e => e[0] !== undefined && e[1] !== undefined);
  let t = w / 8;
  for (let it = 0; it < iters; it++) {
    const dx = new Float64Array(n);
    const dy = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let ux = px[i] - px[j];
        let uy = py[i] - py[j];
        let d = Math.sqrt(ux * ux + uy * uy) || 0.01;
        const f = (k * k) / d;
        ux /= d; uy /= d;
        dx[i] += ux * f; dy[i] += uy * f;
        dx[j] -= ux * f; dy[j] -= uy * f;
      }
    }
    for (const [a, b] of E) {
      let ux = px[a] - px[b];
      let uy = py[a] - py[b];
      const d = Math.sqrt(ux * ux + uy * uy) || 0.01;
      const f = (d * d) / k;
      ux /= d; uy /= d;
      dx[a] -= ux * f; dy[a] -= uy * f;
      dx[b] += ux * f; dy[b] += uy * f;
    }
    for (let i = 0; i < n; i++) {
      dx[i] += (w / 2 - px[i]) * 0.08;
      dy[i] += (h / 2 - py[i]) * 0.08;
      const d = Math.sqrt(dx[i] * dx[i] + dy[i] * dy[i]) || 0.01;
      const s = Math.min(d, t) / d;
      px[i] += dx[i] * s;
      py[i] += dy[i] * s;
    }
    t *= 0.97;
  }
  for (let i = 0; i < n; i++) { nodes[i].x = px[i]; nodes[i].y = py[i]; }
}

export function onThisDay(diary, memories, today) {
  const md = today.slice(5);
  const y = Number(today.slice(0, 4));
  const out = [];
  for (const d of diary) if (d.date.slice(5) === md && Number(d.date.slice(0, 4)) < y && ((d.text && d.text.trim()) || d.mood)) out.push({ type: 'diary', date: d.date, rec: d });
  for (const m of memories) if ((m.date || '').slice(5) === md && Number((m.date || '0').slice(0, 4)) < y) out.push({ type: 'memory', date: m.date, rec: m });
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

export function timelineOf({ diary, memories, tlogs, goals, pages }) {
  const items = [];
  for (const d of diary) if ((d.text && d.text.trim()) || d.mood || d.energy) items.push({ type: 'diary', date: d.date, title: 'Diary', sub: (d.text || '').replace(/\s+/g, ' ').slice(0, 120), mood: d.mood || 0, id: d.date });
  for (const m of memories) items.push({ type: 'memory', date: m.date || (m.updated || '').slice(0, 10), title: m.title || 'Memory', sub: m.place || (m.text || '').replace(/\s+/g, ' ').slice(0, 100), photo: m.photo || '', id: m.id });
  for (const t of tlogs) items.push({ type: 'task', date: t.date, title: t.title || 'Task', sub: 'Completed', id: t.task });
  for (const g of goals) {
    const total = (g.milestones || []).length;
    if (total && g.milestones.every(m => m.done)) items.push({ type: 'goal', date: (g.updated || '').slice(0, 10), title: g.title, sub: 'Goal achieved', id: g.id });
  }
  for (const p of pages) if (p.modified) items.push({ type: 'note', date: String(p.modified).slice(0, 10), title: p.name || 'Page', sub: 'Note updated', id: p.id });
  return items.filter(i => /^\d{4}-\d{2}-\d{2}$/.test(i.date)).sort((a, b) => b.date.localeCompare(a.date));
}

export function placeGroups(memories) {
  const m = new Map();
  for (const x of memories) {
    if (typeof x.lat !== 'number' || typeof x.lon !== 'number') continue;
    const key = (x.place && x.place.trim().toLowerCase()) || x.lat.toFixed(2) + ',' + x.lon.toFixed(2);
    if (!m.has(key)) m.set(key, { key, name: x.place && x.place.trim() ? x.place.trim() : x.lat.toFixed(3) + ', ' + x.lon.toFixed(3), lat: 0, lon: 0, items: [] });
    const g = m.get(key);
    g.items.push(x);
  }
  for (const g of m.values()) {
    g.lat = g.items.reduce((s, x) => s + x.lat, 0) / g.items.length;
    g.lon = g.items.reduce((s, x) => s + x.lon, 0) / g.items.length;
    g.items.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }
  return [...m.values()].sort((a, b) => b.items.length - a.items.length);
}

export function distanceKm(aLat, aLon, bLat, bLon) {
  const r = Math.PI / 180;
  const dLat = (bLat - aLat) * r;
  const dLon = (bLon - aLon) * r;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(s));
}

export function yearStats({ year, diary, tlogs, checks, habits, goals, memories, pages, tags, slogs }) {
  const y = String(year);
  const inY = d => typeof d === 'string' && d.slice(0, 4) === y;
  const dEntries = diary.filter(d => inY(d.date) && ((d.text && d.text.trim()) || d.mood || d.energy));
  const written = dEntries.filter(d => d.text && d.text.trim());
  const dates = new Set(written.map(d => d.date));
  let best = 0;
  let run = 0;
  const start = new Date(Number(y), 0, 1, 12);
  for (let i = 0; i < 366; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    if (d.getFullYear() !== Number(y)) break;
    const s = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    if (dates.has(s)) { run++; best = Math.max(best, run); } else run = 0;
  }
  const moodM = Array.from({ length: 12 }, () => ({ s: 0, n: 0 }));
  const enM = Array.from({ length: 12 }, () => ({ s: 0, n: 0 }));
  for (const d of dEntries) {
    const m = Number(d.date.slice(5, 7)) - 1;
    if (d.mood) { moodM[m].s += d.mood; moodM[m].n++; }
    if (d.energy) { enM[m].s += d.energy; enM[m].n++; }
  }
  const avg = a => { const n = a.reduce((s, x) => s + x.n, 0); return n ? Math.round(a.reduce((s, x) => s + x.s, 0) * 10 / n) / 10 : 0; };
  const monthly = a => a.map(x => x.n ? Math.round(x.s * 10 / x.n) / 10 : 0);
  const habitCounts = new Map();
  for (const c of checks) if (inY(c.date)) habitCounts.set(c.habit, (habitCounts.get(c.habit) || 0) + 1);
  let top = null;
  for (const [id, n] of habitCounts) {
    const h = habits.find(x => x.id === id);
    if (h && (!top || n > top.count)) top = { title: h.title, count: n };
  }
  const tl = tlogs.filter(t => inY(t.date));
  const mem = memories.filter(m => inY(m.date));
  const places = new Set(mem.filter(m => typeof m.lat === 'number').map(m => (m.place && m.place.trim().toLowerCase()) || m.lat.toFixed(2) + ',' + m.lon.toFixed(2)));
  const goalsDone = goals.filter(g => (g.milestones || []).length && g.milestones.every(m => m.done) && inY(g.updated));
  const happy = dEntries.filter(d => d.mood && d.energy).sort((a, b) => (b.mood + b.energy) - (a.mood + a.energy) || b.date.localeCompare(a.date))[0] || null;
  const longest = written.slice().sort((a, b) => wordCount(b.text) - wordCount(a.text))[0] || null;
  const busy = new Array(12).fill(0);
  for (const t of tl) busy[Number(t.date.slice(5, 7)) - 1]++;
  for (const m of mem) busy[Number((m.date || '').slice(5, 7)) - 1 || 0]++;
  for (const d of dEntries) busy[Number(d.date.slice(5, 7)) - 1]++;
  const bi = busy.indexOf(Math.max(...busy));
  const sl = (slogs || []).filter(x => inY(x.date));
  const studyMinutes = Math.round(sl.reduce((t, x) => t + (x.minutes || 0) + (x.secs || 0) / 60, 0));
  const studyCards = sl.reduce((t, x) => t + (x.cards || 0), 0);
  const studyDays = new Set(sl.map(x => x.date)).size;
  return {
    year: Number(year),
    studyMinutes,
    studyCards,
    studyDays,
    diaryDays: dEntries.length,
    wordsWritten: written.reduce((s, d) => s + wordCount(d.text), 0),
    bestStreak: best,
    avgMood: avg(moodM),
    avgEnergy: avg(enM),
    moodMonthly: monthly(moodM),
    energyMonthly: monthly(enM),
    tasksDone: tl.length,
    habitCheckins: [...habitCounts.values()].reduce((s, n) => s + n, 0),
    topHabit: top,
    goalsAchieved: goalsDone.length,
    memories: mem.length,
    photos: mem.filter(m => m.photo).length,
    places: places.size,
    notesTouched: pages.filter(p => inY(String(p.modified || ''))).length,
    topTags: (tags || []).slice(0, 8),
    happiest: happy ? { date: happy.date, mood: happy.mood, energy: happy.energy, text: (happy.text || '').slice(0, 140) } : null,
    longest: longest ? { date: longest.date, words: wordCount(longest.text) } : null,
    busiestMonth: Math.max(...busy) > 0 ? bi : -1
  };
}

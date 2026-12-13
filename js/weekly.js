function p2(n) {
  return String(n).padStart(2, '0');
}

function fmt(d) {
  return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
}

function parse(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12) : new Date();
}

export function weekStart(dateStr) {
  const d = parse(dateStr);
  const back = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - back);
  return fmt(d);
}

export function shiftWeek(start, n) {
  const d = parse(start);
  d.setDate(d.getDate() + 7 * n);
  return fmt(d);
}

export function weekDays(start) {
  const out = [];
  for (let i = 0; i < 7; i++) {
    const d = parse(start);
    d.setDate(d.getDate() + i);
    out.push(fmt(d));
  }
  return out;
}

function words(t) {
  const m = String(t || '').trim().match(/\S+/g);
  return m ? m.length : 0;
}

export function weekStats({ start, diary, tlogs, checks, habits, tasks, memories, slogs, pages }) {
  const days = weekDays(start);
  const set = new Set(days);
  const inW = d => set.has(d);
  const end = days[6];
  const dEntries = (diary || []).filter(d => inW(d.date));
  const written = dEntries.filter(d => d.text && d.text.trim());
  const moods = dEntries.filter(d => d.mood).map(d => d.mood);
  const energy = dEntries.filter(d => d.energy).map(d => d.energy);
  const avg = a => a.length ? Math.round(a.reduce((s, x) => s + x, 0) * 10 / a.length) / 10 : 0;
  const tl = (tlogs || []).filter(t => inW(t.date));
  const ch = (checks || []).filter(c => inW(c.date));
  const byHabit = new Map();
  for (const c of ch) byHabit.set(c.habit, (byHabit.get(c.habit) || 0) + 1);
  const hab = [];
  for (const [id, n] of byHabit) {
    const h = (habits || []).find(x => x.id === id);
    if (h) hab.push({ title: h.title, count: n });
  }
  hab.sort((a, b) => b.count - a.count);
  const open = (tasks || []).filter(t => !t.done);
  const overdue = open.filter(t => t.due && t.due < start);
  const dueThis = open.filter(t => t.due && t.due >= start && t.due <= end);
  const mem = (memories || []).filter(m => inW(m.date));
  const sl = (slogs || []).filter(x => inW(x.date));
  const touched = (pages || []).filter(p => inW(String(p.modified || '').slice(0, 10))).sort((a, b) => String(b.modified).localeCompare(String(a.modified)));
  return {
    start,
    end,
    days: days.map(d => {
      const e = dEntries.find(x => x.date === d);
      return { date: d, mood: e && e.mood ? e.mood : 0, energy: e && e.energy ? e.energy : 0, wrote: !!(e && e.text && e.text.trim()), tasks: tl.filter(t => t.date === d).length, habits: ch.filter(c => c.date === d).length };
    }),
    diaryDays: written.length,
    wordsWritten: written.reduce((s, d) => s + words(d.text), 0),
    avgMood: avg(moods),
    avgEnergy: avg(energy),
    tasksDone: tl.length,
    doneTitles: [...new Set(tl.map(t => t.title).filter(Boolean))].slice(0, 12),
    overdue: overdue.length,
    overdueTitles: overdue.slice(0, 8).map(t => t.title),
    dueThisWeek: dueThis.length,
    habitCheckins: ch.length,
    habits: hab,
    memories: mem.length,
    studyMinutes: Math.round(sl.reduce((t, x) => t + (x.minutes || 0) + (x.secs || 0) / 60, 0)),
    studyCards: sl.reduce((t, x) => t + (x.cards || 0), 0),
    pagesTouched: touched.slice(0, 15).map(p => ({ id: p.id, title: p.name || p.title || 'Untitled' })),
    pagesTouchedCount: touched.length
  };
}

export function weekTitle(start) {
  const a = parse(start);
  const b = parse(shiftWeek(start, 0));
  b.setDate(b.getDate() + 6);
  const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const l = a.getDate() + ' ' + M[a.getMonth()];
  const r = b.getDate() + ' ' + M[b.getMonth()] + ' ' + b.getFullYear();
  return l + ' to ' + r;
}

export function weekText(st) {
  const L = [];
  L.push('Week review, ' + weekTitle(st.start));
  L.push('Done: ' + st.tasksDone + ' tasks, ' + st.habitCheckins + ' habit check-ins, ' + st.diaryDays + ' diary days (' + st.wordsWritten + ' words), ' + st.memories + ' memories.');
  if (st.avgMood || st.avgEnergy) L.push('Average mood ' + (st.avgMood || '-') + ', energy ' + (st.avgEnergy || '-') + '.');
  if (st.studyMinutes) L.push('Studied ' + st.studyMinutes + ' minutes, ' + st.studyCards + ' cards.');
  if (st.doneTitles.length) L.push('Finished: ' + st.doneTitles.join('; ') + '.');
  if (st.habits.length) L.push('Habits: ' + st.habits.map(h => h.title + ' x' + h.count).join(', ') + '.');
  L.push('Still open: ' + st.overdue + ' overdue before this week' + (st.dueThisWeek ? ', ' + st.dueThisWeek + ' due this week not done' : '') + '.');
  if (st.overdueTitles.length) L.push('Overdue: ' + st.overdueTitles.join('; ') + '.');
  if (st.pagesTouched.length) L.push('Pages worked on (' + st.pagesTouchedCount + '): ' + st.pagesTouched.map(p => '[[' + p.title + ']]').join(', ') + '.');
  L.push('Next week: ');
  return L.join('\n');
}

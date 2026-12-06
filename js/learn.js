import { addDays, ymd } from './life.js';

export const PRESETS = [
  { code: 'my', name: 'Burmese', native: 'မြန်မာ', tts: 'my-MM', reading: 'Romanization' },
  { code: 'zh', name: 'Chinese', native: '中文', tts: 'zh-CN', reading: 'Pinyin' },
  { code: 'th', name: 'Thai', native: 'ไทย', tts: 'th-TH', reading: 'Romanization' },
  { code: 'en', name: 'English', native: 'English', tts: 'en-US', reading: 'Pronunciation' }
];

export const LEVELS = ['Beginner', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

export const GRADES = [['Again', 0], ['Hard', 1], ['Good', 2], ['Easy', 3]];

export function newCard(fields, today) {
  return Object.assign({ kind: 'vocab', term: '', reading: '', meaning: '', example: '', lang: '', reps: 0, lapses: 0, ease: 2.5, interval: 0, due: today || ymd(), seen: false, created: today || ymd() }, fields);
}

export function schedule(card, grade, today) {
  let { reps, lapses, ease, interval } = card;
  reps = reps || 0;
  lapses = lapses || 0;
  ease = ease || 2.5;
  interval = interval || 0;
  if (grade === 0) {
    reps = 0;
    lapses++;
    ease = Math.max(1.3, ease - 0.2);
    interval = 0;
  } else if (grade === 1) {
    ease = Math.max(1.3, ease - 0.15);
    interval = reps === 0 ? 1 : Math.max(interval + 1, Math.round(interval * 1.2));
    reps++;
  } else if (grade === 2) {
    interval = reps === 0 ? 1 : reps === 1 ? 3 : Math.max(interval + 1, Math.round(interval * ease));
    reps++;
  } else {
    interval = reps === 0 ? 3 : reps === 1 ? 6 : Math.max(interval + 2, Math.round(interval * ease * 1.3));
    ease += 0.15;
    reps++;
  }
  return { reps, lapses, ease: Math.round(ease * 100) / 100, interval, due: addDays(today, interval), seen: true };
}

export function cardState(c) {
  if (!c.seen) return 'new';
  if ((c.interval || 0) >= 21) return 'mature';
  return 'learning';
}

export function dueCards(cards, today, newLimit) {
  newLimit = newLimit === undefined ? 10 : newLimit;
  const due = cards.filter(c => c.seen && c.due <= today).sort((a, b) => a.due.localeCompare(b.due));
  const fresh = cards.filter(c => !c.seen).sort((a, b) => (a.created || '').localeCompare(b.created || '')).slice(0, newLimit);
  return due.concat(fresh);
}

export function parseBulk(text) {
  const out = [];
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    let parts;
    if (line.includes('|')) parts = line.split('|').map(x => x.trim());
    else if (line.includes('\t')) parts = line.split('\t').map(x => x.trim());
    else if (line.includes('=')) parts = line.split('=').map(x => x.trim());
    else parts = [line];
    if (parts.length >= 3) out.push({ term: parts[0], reading: parts[1], meaning: parts.slice(2).join(' | ') });
    else if (parts.length === 2) out.push({ term: parts[0], reading: '', meaning: parts[1] });
    else out.push({ term: parts[0], reading: '', meaning: '' });
  }
  return out.filter(x => x.term);
}

export function langStats(cards, logs, today, goalWords, goalMinutes) {
  const total = cards.length;
  const mature = cards.filter(c => cardState(c) === 'mature').length;
  const learning = cards.filter(c => cardState(c) === 'learning').length;
  const fresh = total - mature - learning;
  const dueToday = cards.filter(c => c.seen && c.due <= today).length;
  const days = new Map();
  for (const l of logs) days.set(l.date, (days.get(l.date) || 0) + (l.minutes || 0) + (l.secs || 0) / 60 + (l.cards ? 0.001 : 0));
  let streak = 0;
  let d = today;
  if (!days.has(d)) d = addDays(d, -1);
  while (days.has(d) && streak < 2000) { streak++; d = addDays(d, -1); }
  let weekMinutes = 0;
  let weekCards = 0;
  let month = 0;
  let monthAgain = 0;
  const heat = [];
  for (let i = 83; i >= 0; i--) {
    const day = addDays(today, -i);
    const m = logs.filter(l => l.date === day).reduce((s, l) => s + (l.minutes || 0) + (l.secs || 0) / 60, 0);
    const c = logs.filter(l => l.date === day).reduce((s, l) => s + (l.cards || 0), 0);
    heat.push({ date: day, v: m + c / 4 });
    if (i < 7) { weekMinutes += m; weekCards += c; }
    if (i < 30) { month += c; monthAgain += logs.filter(l => l.date === day).reduce((s, l) => s + (l.again || 0), 0); }
  }
  return {
    total, mature, learning, fresh, dueToday, streak,
    weekMinutes: Math.round(weekMinutes), weekCards,
    retention: month ? Math.round((1 - monthAgain / month) * 100) : null,
    wordPct: goalWords ? Math.min(100, Math.round(mature * 100 / goalWords)) : 0,
    minutePct: goalMinutes ? Math.min(100, Math.round(weekMinutes * 100 / (goalMinutes * 7))) : 0,
    heat
  };
}

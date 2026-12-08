export const KINDS = [
  { kind: 'task', label: 'Task', fields: ['title', 'notes'], tab: 'plan', sub: 'tasks' },
  { kind: 'habit', label: 'Habit', fields: ['title'], tab: 'plan', sub: 'habits' },
  { kind: 'goal', label: 'Goal', fields: ['title', 'why'], tab: 'plan', sub: 'goals' },
  { kind: 'diary', label: 'Diary', fields: ['text'], tab: 'journal', sub: 'diary' },
  { kind: 'memory', label: 'Memory', fields: ['title', 'text', 'place'], tab: 'journal', sub: 'memories' },
  { kind: 'cap', label: 'Capture', fields: ['text', 'summary', 'why', 'output', 'url', 'source'], tab: 'brain', sub: 'flow' },
  { kind: 'vocab', label: 'Word', fields: ['term', 'reading', 'meaning', 'example'], tab: 'learn', sub: 'words' },
  { kind: 'coll', label: 'Collection', fields: ['title', 'note'], tab: 'brain', sub: 'collections' }
];

function textOf(v) {
  if (v == null) return '';
  if (Array.isArray(v)) return v.map(textOf).join(' ');
  return String(v);
}

function snip(text, k) {
  const flat = text.replace(/\s+/g, ' ');
  const at = flat.toLowerCase().indexOf(k);
  if (at < 0) return flat.slice(0, 90);
  const a = Math.max(0, at - 30);
  const b = Math.min(flat.length, at + k.length + 70);
  return (a > 0 ? '…' : '') + flat.slice(a, b) + (b < flat.length ? '…' : '');
}

export function searchRecords(recs, q, limit) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const out = [];
  for (const spec of KINDS) {
    for (const r of recs) {
      if (r.kind !== spec.kind || r.del || (spec.kind === 'cap' && r.archived)) continue;
      const parts = spec.fields.map(f => textOf(r[f])).filter(Boolean);
      if (spec.kind === 'cap' && Array.isArray(r.tags)) parts.push(r.tags.join(' '));
      if (!parts.length) continue;
      const hay = parts.join('\n').toLowerCase();
      if (!words.every(w => hay.includes(w))) continue;
      const head = textOf(r[spec.fields[0]]).split('\n')[0].toLowerCase();
      let score = 10;
      for (const w of words) if (head.includes(w)) score += 40;
      score += Math.min(20, words.reduce((n, w) => n + hay.split(w).length - 1, 0));
      const title = textOf(r[spec.fields[0]]).split('\n')[0].trim() || spec.label;
      const rest = parts.join(' · ');
      out.push({
        kind: spec.kind,
        label: spec.label,
        tab: spec.tab,
        sub: spec.sub,
        id: r.id,
        title: title.length > 80 ? title.slice(0, 79) + '…' : title,
        snippet: snip(rest, words[0]),
        date: r.date || (r.created ? String(r.created).slice(0, 10) : ''),
        score,
        rec: r
      });
    }
  }
  out.sort((a, b) => b.score - a.score);
  return out.slice(0, limit || 40);
}

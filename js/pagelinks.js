const LINK = /\[\[([^\[\]\n]{1,120})\]\]/g;

export function normTitle(s) {
  return String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function splitLinks(text) {
  const out = [];
  let last = 0;
  let m;
  LINK.lastIndex = 0;
  const src = String(text || '');
  while ((m = LINK.exec(src))) {
    if (m.index > last) out.push({ t: src.slice(last, m.index) });
    out.push({ t: m[0], link: m[1].trim() });
    last = m.index + m[0].length;
  }
  if (last < src.length) out.push({ t: src.slice(last) });
  return out;
}

export function resolveLink(title, pages, prefer) {
  const k = normTitle(title);
  if (!k) return null;
  const hits = pages.filter(p => normTitle(p.title) === k);
  if (!hits.length) return null;
  if (prefer) {
    const near = hits.find(p => p.parent === prefer);
    if (near) return near;
  }
  return hits[0];
}

export function backlinksFor(index, page) {
  const k = normTitle(page.title);
  if (!k) return [];
  const out = [];
  for (const it of index) {
    if (it.id === page.id) continue;
    const text = it.text || '';
    if (text.indexOf('[[') < 0) continue;
    LINK.lastIndex = 0;
    let m;
    while ((m = LINK.exec(text))) {
      if (normTitle(m[1]) === k) {
        const a = Math.max(0, m.index - 40);
        const b = Math.min(text.length, m.index + m[0].length + 60);
        out.push({ id: it.id, title: it.title, path: it.path, snippet: (a > 0 ? '…' : '') + text.slice(a, b).replace(/\s+/g, ' ') + (b < text.length ? '…' : '') });
        break;
      }
    }
  }
  return out;
}

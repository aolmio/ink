function median(a) {
  if (!a.length) return 16;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
}

function headingLevel(it, med) {
  const st = String(it.Style || '');
  if (/title/i.test(st)) return 1;
  if (/heading[\s_]*1|^h1$/i.test(st)) return 1;
  if (/heading[\s_]*2|^h2$/i.test(st)) return 2;
  if (/heading[\s_]*3|^h3$/i.test(st)) return 3;
  const fs = it.FontSize || 16;
  if (fs >= med * 1.6) return 1;
  if (fs >= med * 1.3) return 2;
  return 0;
}

function lvl(it, k) {
  const v = Array.isArray(it.Levels) ? it.Levels[k] | 0 : 0;
  return v < 0 ? 0 : v > 5 ? 5 : v;
}

function prefixes(it, lines) {
  const done = new Set(it.Done || []);
  const counters = [];
  return lines.map((l, k) => {
    const lv = lvl(it, k);
    const pad = '\u00A0\u00A0\u00A0\u00A0'.repeat(lv);
    if (!l.trim()) return '';
    counters[lv] = (counters[lv] || 0) + 1;
    for (let q = lv + 1; q < 8; q++) counters[q] = 0;
    const n = counters[lv];
    if (it.List === 'Bullet') return pad + (lv === 0 ? '• ' : lv === 1 ? '◦ ' : '▪ ');
    if (it.List === 'Check') return pad + (done.has(k) ? '☑ ' : '☐ ');
    let m;
    if (lv % 3 === 0) m = n + '.';
    else if (lv % 3 === 1) { let r = '', v = n; do { v--; r = String.fromCharCode(97 + v % 26) + r; v = Math.floor(v / 26); } while (v > 0); m = r + '.'; }
    else { const t = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x']; m = (n >= 1 && n <= 10 ? t[n - 1] : String(n)) + '.'; }
    return pad + m + ' ';
  });
}

function listLines(it) {
  const lines = String(it.Text || '').split('\n');
  if (it.List !== 'Bullet' && it.List !== 'Number' && it.List !== 'Check') return lines;
  const pre = prefixes(it, lines);
  return lines.map((l, i) => pre[i] + l);
}

function spansOf(it) {
  if (!Array.isArray(it.Runs) || !it.Runs.length) return null;
  const fs = it.FontSize || 16;
  const lines = String(it.Text || '').split('\n');
  const pres = (it.List === 'Bullet' || it.List === 'Number' || it.List === 'Check') ? prefixes(it, lines) : null;
  const out = [];
  let off = 0;
  lines.forEach((l, k) => {
    if (k > 0) out.push({ t: '\n' });
    const pre = pres ? pres[k] : '';
    if (pre) out.push({ t: pre });
    let a = 0;
    while (a < l.length) {
      const r = it.Runs.find(x => off + a >= x.Start && off + a < x.Start + x.Len) || null;
      let b = a + 1;
      while (b < l.length && (it.Runs.find(x => off + b >= x.Start && off + b < x.Start + x.Len) || null) === r) b++;
      const sp = { t: l.slice(a, b) };
      if (r) {
        if (r.Size >= 4) sp.size = r.Size / fs;
        if (r.Bold !== undefined && r.Bold !== null) sp.bold = !!r.Bold;
        if (r.Italic !== undefined && r.Italic !== null) sp.italic = !!r.Italic;
        if (r.Underline !== undefined && r.Underline !== null) sp.underline = !!r.Underline;
        if (r.Strike !== undefined && r.Strike !== null) sp.strike = !!r.Strike;
        if (r.Color) sp.color = r.Color;
        if (r.Highlight) sp.highlight = r.Highlight;
        if (r.Font) sp.font = r.Font;
      }
      out.push(sp);
      a = b;
    }
    off += l.length + 1;
  });
  return out;
}

function tableBlock(it) {
  const t = it.Tbl;
  const rows = t.Rows | 0;
  const cols = t.Cols | 0;
  const cells = [];
  for (let r = 0; r < rows; r++) {
    const row = [];
    for (let k = 0; k < cols; k++) row.push(String((t.Cells && t.Cells[r * cols + k]) || ''));
    cells.push(row);
  }
  const fills = [];
  for (let r = 0; r < rows; r++) {
    const row = [];
    for (let k = 0; k < cols; k++) row.push((t.Fills && t.Fills[r * cols + k]) || '');
    fills.push(row);
  }
  return {
    text: cells.map(r => r.join('\t')).join('\n'),
    head: 0,
    gap: true,
    y: it.Y,
    size: 1,
    table: {
      cells,
      fills,
      header: !!t.Header,
      banded: !!t.Banded,
      headerFill: t.HeaderFill || '',
      align: t.CellAlign || 'Left',
      bold: !!it.Bold,
      italic: !!it.Italic
    }
  };
}

export function textOf(doc) {
  const all = (doc && doc.Items) || [];
  const tbls = all.filter(i => i.Kind === 'Table' && i.Tbl && (i.Tbl.Rows | 0) > 0 && (i.Tbl.Cols | 0) > 0).map(tableBlock);
  const out = textBlocks(all.filter(i => i.Kind !== 'Pen' && i.Kind !== 'Table' && typeof i.Text === 'string' && i.Text.trim() !== ''));
  if (!tbls.length) return out;
  const merged = out.concat(tbls);
  merged.sort((a, b) => a.y - b.y);
  return merged;
}

function textBlocks(items) {
  if (!items.length) return [];
  const med = median(items.map(i => i.FontSize || 16));
  const sorted = [...items].sort((a, b) => (a.Y + a.H / 2) - (b.Y + b.H / 2));
  const lines = [];
  for (const it of sorted) {
    const cy = it.Y + it.H / 2;
    const last = lines[lines.length - 1];
    if (last && Math.abs(cy - last.cy) < Math.max(last.h, it.H) * 0.45) {
      last.items.push(it);
      last.h = Math.max(last.h, it.H);
    } else lines.push({ cy, h: it.H, items: [it], top: it.Y, bottom: it.Y + it.H });
  }
  const out = [];
  let prevBottom = null;
  let prevH = 0;
  for (const ln of lines) {
    ln.items.sort((a, b) => a.X - b.X);
    let text = '';
    if (ln.items.length === 1) text = listLines(ln.items[0]).join('\n');
    else {
      let prev = null;
      for (const it of ln.items) {
        const t = listLines(it).join(' ');
        if (prev) {
          const gap = it.X - (prev.X + prev.W);
          if (gap > (prev.FontSize || 16) * 0.4 && !/\s$/.test(text)) text += ' ';
        }
        text += t;
        prev = it;
      }
    }
    const head = Math.max(...ln.items.map(i => headingLevel(i, med)));
    const top = Math.min(...ln.items.map(i => i.Y));
    const bottom = Math.max(...ln.items.map(i => i.Y + i.H));
    const gap = prevBottom !== null && top - prevBottom > Math.max(prevH, bottom - top) * 0.8;
    const lead = ln.items[0];
    const lfs = lead.FontSize || 16;
    out.push({
      text,
      head,
      gap,
      y: top,
      size: Math.max(0.6, Math.min(3, lfs / med)),
      bold: !!lead.Bold,
      italic: !!lead.Italic,
      underline: !!(lead.Underline || lead.Link),
      strike: !!lead.Strike,
      align: lead.Align || (lead.Left || lead.Kind === 'Text' ? 'Left' : 'Center'),
      shade: lead.Shade || '',
      highlight: lead.Highlight || '',
      color: lead.Stroke || '',
      mono: /consolas|mono|courier/i.test(lead.Font || ''),
      lineGap: lead.LineGap || 0,
      spans: ln.items.length === 1 ? spansOf(lead) : null
    });
    prevBottom = bottom;
    prevH = bottom - top;
  }
  return out;
}

export function plainOf(doc) {
  return textOf(doc).map(b => b.text).join('\n');
}

export function findItems(doc, q) {
  const k = String(q || '').toLowerCase();
  if (!k) return [];
  return ((doc && doc.Items) || []).filter(i => i.Kind !== 'Pen' && ((typeof i.Text === 'string' && i.Text.toLowerCase().includes(k)) || (i.Kind === 'Table' && i.Tbl && (i.Tbl.Cells || []).some(c => String(c).toLowerCase().includes(k)))));
}

export function snippet(text, q) {
  const t = String(text || '').replace(/\s+/g, ' ');
  const i = t.toLowerCase().indexOf(String(q).toLowerCase());
  if (i < 0) return t.slice(0, 60);
  const a = Math.max(0, i - 24);
  const b = Math.min(t.length, i + q.length + 40);
  return (a > 0 ? '…' : '') + t.slice(a, b) + (b < t.length ? '…' : '');
}

export function searchIndex(index, q, limit) {
  const k = String(q || '').trim().toLowerCase();
  if (!k) return [];
  const res = [];
  for (const e of index) {
    const inTitle = e.title.toLowerCase().includes(k);
    const hay = e.text.toLowerCase();
    let count = 0;
    let at = hay.indexOf(k);
    while (at >= 0 && count < 99) { count++; at = hay.indexOf(k, at + k.length); }
    if (!inTitle && !count) continue;
    res.push({ id: e.id, title: e.title, path: e.path, count, snippet: count ? snippet(e.text, q.trim()) : '', score: (inTitle ? 100 : 0) + count });
  }
  res.sort((a, b) => b.score - a.score);
  return res.slice(0, limit || 60);
}

export function appendMarked(parent, text, q) {
  const k = String(q || '').toLowerCase();
  if (!k) { parent.appendChild(document.createTextNode(text)); return 0; }
  const low = text.toLowerCase();
  let pos = 0;
  let n = 0;
  let at = low.indexOf(k);
  while (at >= 0) {
    if (at > pos) parent.appendChild(document.createTextNode(text.slice(pos, at)));
    const m = document.createElement('mark');
    m.textContent = text.slice(at, at + k.length);
    parent.appendChild(m);
    n++;
    pos = at + k.length;
    at = low.indexOf(k, pos);
  }
  if (pos < text.length) parent.appendChild(document.createTextNode(text.slice(pos)));
  return n;
}

export function matchRanges(text, q) {
  const k = String(q || '').toLowerCase();
  const out = [];
  if (!k) return out;
  const low = String(text || '').toLowerCase();
  let at = low.indexOf(k);
  while (at >= 0) {
    out.push([at, at + k.length]);
    at = low.indexOf(k, at + k.length);
  }
  return out;
}

export function appendRanged(parent, text, offset, ranges) {
  let pos = 0;
  let n = 0;
  const end = offset + text.length;
  for (const r of ranges) {
    if (r[1] <= offset || r[0] >= end) continue;
    const a = Math.max(r[0], offset) - offset;
    const b = Math.min(r[1], end) - offset;
    if (a > pos) parent.appendChild(document.createTextNode(text.slice(pos, a)));
    const m = document.createElement('mark');
    m.textContent = text.slice(a, b);
    parent.appendChild(m);
    n++;
    pos = b;
  }
  if (pos < text.length) parent.appendChild(document.createTextNode(text.slice(pos)));
  return n;
}

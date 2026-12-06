export const FONT = '-apple-system,system-ui,"Segoe UI","Noto Sans Myanmar","Myanmar Sangam MN","Myanmar Text","Padauk",Thonburi,"Sukhumvit Set","Leelawadee UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
const HAND = '"Bradley Hand",Noteworthy,"Segoe Print","Ink Free","Kaiti SC",STKaiti,"Myanmar Sangam MN",Thonburi,"PingFang SC",-apple-system,system-ui,cursive';
const SYMBOL = '"Apple Symbols","Segoe UI Symbol",-apple-system,system-ui,sans-serif';
const LINE = 1.33;
const PARA = 0.25;

let mctx = null;
let FIND = () => null;
let SKETCH = false;
let BG = '#FFFFFF';
let seg = null;

function meas() {
  if (!mctx) mctx = document.createElement('canvas').getContext('2d');
  return mctx;
}

function family(name, sketch) {
  const n = String(name || '');
  if (!n || n === 'Default') return sketch ? HAND : FONT;
  if (n === 'Handwriting') return HAND;
  if (/consolas|courier|mono/i.test(n)) return 'ui-monospace,Menlo,"SF Mono",Consolas,monospace,' + FONT;
  if (/times|georgia|cambria|serif/i.test(n)) return 'Georgia,"Times New Roman",serif,' + FONT;
  if (/kaiti|fangsong/i.test(n)) return '"Kaiti SC",STKaiti,"Songti SC",serif,' + FONT;
  if (/print|script|ink free/i.test(n)) return HAND;
  return '"' + n + '",' + FONT;
}

function fontStr(it, fs, sketch) {
  return (it.Italic ? 'italic ' : '') + (it.Bold ? 'bold ' : '') + fs + 'px ' + family(it.Font, sketch);
}

export function rgb(hex) {
  let h = String(hex || '').replace('#', '');
  if (h.length === 3) h = h.split('').map(x => x + x).join('');
  if (h.length === 8) h = h.slice(2);
  if (h.length !== 6) return null;
  const v = parseInt(h, 16);
  if (isNaN(v)) return null;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

export function lum(hex) {
  if (!hex || hex === 'none') return 1;
  const c = rgb(hex);
  if (!c) return 1;
  return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
}

function css(hex) {
  const c = rgb(hex);
  return c ? 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')' : null;
}

function tokens(text) {
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    if (!seg) seg = new Intl.Segmenter(undefined, { granularity: 'word' });
    return Array.from(seg.segment(text), s => s.segment);
  }
  return text.match(/\s+|[^\s]+/g) || [];
}

function wrap(c, text, maxW) {
  if (text === '') return [''];
  if (c.measureText(text).width <= maxW) return [text];
  const toks = [];
  for (const t of tokens(text)) {
    if (c.measureText(t).width > maxW) toks.push(...Array.from(t));
    else toks.push(t);
  }
  const lines = [];
  let cur = '';
  for (const t of toks) {
    const test = cur + t;
    if (cur !== '' && c.measureText(test.replace(/\s+$/, '')).width > maxW) {
      lines.push(cur.replace(/\s+$/, ''));
      cur = t.replace(/^\s+/, '');
    } else cur = test;
  }
  if (cur !== '') lines.push(cur);
  return lines.length ? lines : [''];
}

function styleAt(it, runs, i) {
  for (const r of runs) {
    if (i >= r.Start && i < r.Start + r.Len) return r;
  }
  return null;
}

function eff(it, r, link, done) {
  const base = Math.max(4, it.FontSize || 16);
  return {
    size: r && r.Size >= 4 ? r.Size : base,
    bold: r && r.Bold !== undefined && r.Bold !== null ? !!r.Bold : !!it.Bold,
    italic: r && r.Italic !== undefined && r.Italic !== null ? !!r.Italic : !!it.Italic,
    font: r && r.Font ? r.Font : it.Font,
    color: r && r.Color ? r.Color : null,
    hl: r && r.Highlight ? r.Highlight : null,
    u: r && r.Underline !== undefined && r.Underline !== null ? !!r.Underline : !!(it.Underline || link),
    s: done || (r && r.Strike !== undefined && r.Strike !== null ? !!r.Strike : !!it.Strike)
  };
}

function pieceFont(st, sketch) {
  return fontStr({ Font: st.font, Bold: st.bold, Italic: st.italic }, st.size, sketch);
}

function splitPieces(c, it, runs, text, start, off, link, done, sketch) {
  const pieces = [];
  let a = start;
  const end = start + text.length;
  while (a < end) {
    const r = styleAt(it, runs, off + a);
    let b = a + 1;
    while (b < end && styleAt(it, runs, off + b) === r) b++;
    const st = eff(it, r, link, done);
    c.font = pieceFont(st, sketch);
    const t = text.slice(a - start, b - start);
    pieces.push({ text: t, st, w: c.measureText(t).width });
    a = b;
  }
  return pieces;
}

function trimLine(c, pieces, sketch) {
  const out = pieces.slice();
  while (out.length && /^\s*$/.test(out[out.length - 1].text)) out.pop();
  if (out.length) {
    const last = out[out.length - 1];
    const t = last.text.replace(/\s+$/, '');
    if (t !== last.text) {
      c.font = pieceFont(last.st, sketch);
      out[out.length - 1] = { text: t, st: last.st, w: c.measureText(t).width };
    }
  }
  return out;
}

function lvOf(it, k, listed) {
  if (!listed || !Array.isArray(it.Levels)) return 0;
  const v = it.Levels[k] | 0;
  return v < 0 ? 0 : v > 5 ? 5 : v;
}

function markOf(list, counters, lv, done) {
  counters[lv] = (counters[lv] || 0) + 1;
  for (let q = lv + 1; q < 8; q++) counters[q] = 0;
  if (list === 'Bullet') return lv === 0 ? '•' : lv === 1 ? '◦' : '▪';
  if (list === 'Check') return done ? '☑' : '☐';
  const n = counters[lv];
  if (lv % 3 === 0) return n + '.';
  if (lv % 3 === 1) { let r = '', v = n; do { v--; r = String.fromCharCode(97 + v % 26) + r; v = Math.floor(v / 26); } while (v > 0); return r + '.'; }
  const t = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'];
  return (n >= 1 && n <= 10 ? t[n - 1] : String(n)) + '.';
}

function layoutRuns(c, it, maxW, sketch) {
  const runs = it.Runs;
  const fs = Math.max(4, it.FontSize || 16);
  const list = it.List || 'None';
  const listed = list === 'Bullet' || list === 'Number' || list === 'Check';
  const indent = listed ? fs * 1.5 : 0;
  const paras = String(it.Text || '').replace(/\r/g, '').split('\n');
  const free = it.Kind === 'Text' && !it.Fixed;
  const gap = fs * PARA;
  const ratio = it.LineGap > 0 ? it.LineGap : LINE;
  const link = !!it.Link;
  const wrapW = Math.max(10, maxW - indent) + 3;
  const out = [];
  let y = 0, w = 0, off = 0;
  const counters = [];
  paras.forEach((p, k) => {
    const done = list === 'Check' && Array.isArray(it.Done) && it.Done.indexOf(k) >= 0;
    const lv = lvOf(it, k, listed);
    const ox = lv * fs * 1.5;
    const wrapW = Math.max(10, maxW - indent - ox) + 3;
    let mark = null;
    if (listed && p.trim()) mark = markOf(list, counters, lv, done);
    const lines = [];
    if (p === '') lines.push([]);
    else if (free) lines.push(splitPieces(c, it, runs, p, 0, off, link, done, sketch));
    else {
      let cur = [], curW = 0, pos = 0;
      const flush = () => { lines.push(trimLine(c, cur, sketch)); cur = []; curW = 0; };
      const put = (tp) => {
        const tw = tp.reduce((a, q) => a + q.w, 0);
        const blank = tp.every(q => /^\s*$/.test(q.text));
        if (cur.length === 0 && blank) return;
        if (cur.length && curW + tw > wrapW && !blank) flush();
        cur = cur.concat(tp);
        curW += tw;
      };
      for (const tk of tokens(p)) {
        const tp = splitPieces(c, it, runs, tk, pos, off, link, done, sketch);
        const tw = tp.reduce((a, q) => a + q.w, 0);
        if (tw > wrapW) {
          let q0 = pos;
          for (const ch of Array.from(tk)) {
            put(splitPieces(c, it, runs, ch, q0, off, link, done, sketch));
            q0 += ch.length;
          }
        } else put(tp);
        pos += tk.length;
      }
      if (cur.length || lines.length === 0) flush();
    }
    lines.forEach((pcs, j) => {
      let x = 0, mx = fs;
      for (const q of pcs) { q.x = x; x += q.w; mx = Math.max(mx, q.st.size); }
      if (!pcs.length) mx = fs;
      const lh = mx * ratio;
      out.push({ text: pcs.map(q => q.text).join(''), pieces: pcs, y, w: x, lh, mx, mark: j === 0 ? mark : null, done, ox });
      w = Math.max(w, x + indent + ox);
      y += lh;
    });
    y += gap;
    off += p.length + 1;
  });
  return { lines: out, width: w, height: Math.max(0, y - gap), lh: fs * ratio, fs, indent, wrapW, runs: true };
}

function layoutText(c, it, maxW, sketch) {
  if (Array.isArray(it.Runs) && it.Runs.length) return layoutRuns(c, it, maxW, sketch);
  const fs = Math.max(4, it.FontSize || 16);
  const list = it.List || 'None';
  const listed = list === 'Bullet' || list === 'Number' || list === 'Check';
  const indent = listed ? fs * 1.5 : 0;
  const paras = String(it.Text || '').replace(/\r/g, '').split('\n');
  const free = it.Kind === 'Text' && !it.Fixed;
  const gap = fs * PARA;
  c.font = fontStr(it, fs, sketch);
  let lh = it.LineGap > 0 ? fs * it.LineGap : fs * LINE;
  if (!(it.LineGap > 0) && free && it.H > 0) {
    const calc = (it.H - 12 - (paras.length - 1) * gap) / paras.length;
    if (calc >= fs && calc <= fs * 2.4) lh = calc;
  }
  const wrapW = Math.max(10, maxW - indent) + 3;
  const out = [];
  let y = 0, w = 0;
  const counters = [];
  paras.forEach((p, k) => {
    const lv = lvOf(it, k, listed);
    const ox = lv * fs * 1.5;
    const lines = free ? [p] : wrap(c, p, Math.max(10, wrapW - ox));
    const done = list === 'Check' && Array.isArray(it.Done) && it.Done.indexOf(k) >= 0;
    let mark = null;
    if (listed && p.trim()) mark = markOf(list, counters, lv, done);
    lines.forEach((t, j) => {
      const lw = c.measureText(t === '' ? ' ' : t).width;
      out.push({ text: t, y, w: lw, mark: j === 0 ? mark : null, done, ox });
      w = Math.max(w, lw + indent + ox);
      y += lh;
    });
    y += gap;
  });
  return { lines: out, width: w, height: Math.max(0, y - gap), lh, fs, indent, wrapW };
}

const layouts = new WeakMap();

function cachedLayout(c, it, maxW, sketch) {
  const key = [it.Text, it.FontSize, it.Font, it.Bold, it.Italic, it.W, it.H, it.Fixed, it.List, it.LineGap, it.Kind, maxW, sketch, it.Levels ? it.Levels.join(',') : '', it.Runs ? JSON.stringify(it.Runs) : '', it.Link].join('\u0001');
  const hit = layouts.get(it);
  if (hit && hit.key === key) return hit.lay;
  const lay = layoutText(c, it, maxW, sketch);
  layouts.set(it, { key, lay });
  return lay;
}

export function measure(text, size, bold, italic) {
  const lay = layoutText(meas(), { Kind: 'Text', Text: text, FontSize: size, Bold: bold, Italic: italic, H: 0 }, 4000, false);
  return { w: lay.width, h: lay.height };
}

export function fitText(it) {
  const lay = layoutText(meas(), Object.assign({}, it, { Kind: 'Text', Fixed: false, H: 0 }), 4000, SKETCH);
  it.W = Math.max(40, lay.width + 16);
  it.H = lay.height + 12;
}

function center(i) {
  return { x: i.X + i.W / 2, y: i.Y + i.H / 2 };
}

function boundary(i, t) {
  const c = center(i);
  const dx = t.x - c.x, dy = t.y - c.y;
  if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) return c;
  const hw = i.W / 2, hh = i.H / 2;
  let k;
  if (i.Kind === 'Ellipse') k = 1 / Math.sqrt(dx * dx / (hw * hw) + dy * dy / (hh * hh));
  else if (i.Kind === 'Diamond') k = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh);
  else {
    const kx = Math.abs(dx) > 0 ? hw / Math.abs(dx) : 1e9;
    const ky = Math.abs(dy) > 0 ? hh / Math.abs(dy) : 1e9;
    k = Math.min(kx, ky);
  }
  return { x: c.x + dx * k, y: c.y + dy * k };
}

function ends(l) {
  const A = l.A || { X: 0, Y: 0 }, B = l.B || { X: 0, Y: 0 };
  const sa = A.Shape ? FIND(A.Shape) : null;
  const sb = B.Shape ? FIND(B.Shape) : null;
  const ra = sa ? center(sa) : { x: A.X, y: A.Y };
  const rb = sb ? center(sb) : { x: B.X, y: B.Y };
  return { a: sa ? boundary(sa, rb) : ra, b: sb ? boundary(sb, ra) : rb };
}

export function bbox(it) {
  if (it.Kind === 'Pen') {
    const p = it.Pts || [];
    if (!p.length) return { x: 0, y: 0, w: 0, h: 0 };
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const q of p) {
      if (q.X < a) a = q.X;
      if (q.Y < b) b = q.Y;
      if (q.X > c) c = q.X;
      if (q.Y > d) d = q.Y;
    }
    return { x: a, y: b, w: c - a, h: d - b };
  }
  if (it.Kind === 'Line' || it.Kind === 'Arrow') {
    const e = ends(it);
    return { x: Math.min(e.a.x, e.b.x), y: Math.min(e.a.y, e.b.y), w: Math.abs(e.a.x - e.b.x), h: Math.abs(e.a.y - e.b.y) };
  }
  return { x: it.X || 0, y: it.Y || 0, w: it.W || 0, h: it.H || 0 };
}

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l = dx * dx + dy * dy;
  let t = l === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / l;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function hit(it, x, y, r) {
  if (it.Kind === 'Pen') {
    const p = it.Pts || [];
    const lim = r + (it.StrokeWidth || 3) / 2;
    if (p.length === 1) return Math.hypot(p[0].X - x, p[0].Y - y) <= lim;
    for (let i = 1; i < p.length; i++) if (segDist(x, y, p[i - 1].X, p[i - 1].Y, p[i].X, p[i].Y) <= lim) return true;
    return false;
  }
  if (it.Kind === 'Line' || it.Kind === 'Arrow') {
    const e = ends(it);
    return segDist(x, y, e.a.x, e.a.y, e.b.x, e.b.y) <= r + 3;
  }
  const b = bbox(it);
  return x >= b.x - r && x <= b.x + b.w + r && y >= b.y - r && y <= b.y + b.h + r;
}

const SIZES = { A4: [794, 1123], A3: [1123, 1587], A5: [559, 794], Letter: [816, 1056], Legal: [816, 1344] };

export function pageDims(l) {
  let w, h;
  if (l.Size === 'Custom') {
    w = Math.max(200, l.CustomW || 794);
    h = Math.max(200, l.CustomH || 1123);
  } else [w, h] = SIZES[l.Size] || SIZES.A4;
  if (l.Landscape) [w, h] = [h, w];
  const m = l.Margin === undefined || l.Margin === null ? 72 : l.Margin;
  return { W: w, H: h, Margin: m, ContentW: Math.max(50, w - 2 * m), Header: l.Header || '', Footer: l.Footer || '', Numbers: l.Numbers !== false };
}

function pagesOf(doc) {
  return doc && doc.Layout && doc.Layout.Show !== false ? pageDims(doc.Layout) : null;
}

function pageCount(doc, lay) {
  let bottom = 0;
  for (const it of doc.Items || []) {
    const b = bbox(it);
    if (isFinite(b.y + b.h)) bottom = Math.max(bottom, b.y + b.h);
  }
  return Math.max(1, Math.floor(Math.max(0, bottom) / (lay.H + 40)) + 1);
}

export function hasMap(doc) {
  return !!doc && (doc.Items || []).some(i => i.Map && i.Map.Type);
}

function hiddenIds(items) {
  if (!items.some(i => i.Map && i.Map.Collapsed)) return null;
  const kids = new Map();
  for (const i of items) {
    if (i.Map && i.Map.Type === 'mind' && i.Map.Parent && i.Kind !== 'Line' && i.Kind !== 'Arrow') {
      if (!kids.has(i.Map.Parent)) kids.set(i.Map.Parent, []);
      kids.get(i.Map.Parent).push(i.Id);
    }
  }
  const hid = new Set();
  for (const i of items) {
    if (!(i.Map && i.Map.Collapsed)) continue;
    const st = [i.Id];
    while (st.length) {
      for (const k of kids.get(st.pop()) || []) if (!hid.has(k)) { hid.add(k); st.push(k); }
    }
  }
  for (const i of items) {
    if ((i.Kind === 'Line' || i.Kind === 'Arrow') && i.Map && ((i.A && hid.has(i.A.Shape)) || (i.B && hid.has(i.B.Shape)))) hid.add(i.Id);
  }
  return hid;
}

export function docBounds(doc) {
  if (!doc) return null;
  const items = doc.Items || [];
  FIND = makeFind(items);
  const lay = pagesOf(doc);
  if (lay) {
    const n = pageCount(doc, lay);
    const pg = { x: 0, y: 0, w: lay.W, h: n * (lay.H + 40) - 40 };
    if (!items.some(i => i.Map)) return pg;
    let a = pg.x, b = pg.y, c = pg.x + pg.w, d = pg.y + pg.h;
    for (const it of items) {
      const r = bbox(it);
      if (!isFinite(r.x + r.y + r.w + r.h)) continue;
      a = Math.min(a, r.x); b = Math.min(b, r.y); c = Math.max(c, r.x + r.w); d = Math.max(d, r.y + r.h);
    }
    return { x: a, y: b, w: c - a, h: d - b };
  }
  if (!items.length) return null;
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const it of items) {
    const r = bbox(it);
    if (!isFinite(r.x + r.y + r.w + r.h)) continue;
    a = Math.min(a, r.x); b = Math.min(b, r.y); c = Math.max(c, r.x + r.w); d = Math.max(d, r.y + r.h);
  }
  if (!isFinite(a)) return null;
  return { x: a, y: b, w: c - a, h: d - b };
}

function makeFind(items) {
  const m = new Map();
  for (const i of items) m.set(i.Id, i);
  return id => m.get(id) || null;
}

const inkCache = new WeakMap();

function inkWidth(it, p) {
  const bw = Math.max(0.6, it.StrokeWidth || 3);
  if (it.Marker) return bw;
  const pr = Math.max(0, Math.min(1, p === undefined ? 0.5 : p));
  const raw = 0.3 + 1.6 * Math.pow(pr, 0.8);
  return bw * (0.15 + 0.85 * raw);
}

function inkShape(it) {
  const pts = it.Pts || [];
  const n = pts.length;
  if (!n) return null;
  const key = [n, pts[0].X, pts[0].Y, pts[n - 1].X, pts[n - 1].Y, it.StrokeWidth, it.Marker ? 1 : 0].join('|');
  const old = inkCache.get(it);
  if (old && old.key === key) return old.shape;
  let shape;
  if (n === 1 || (n === 2 && Math.abs(pts[0].X - pts[1].X) + Math.abs(pts[0].Y - pts[1].Y) < 0.5)) {
    shape = { poly: null, caps: [[pts[0].X, pts[0].Y, inkWidth(it, pts[0].P) / 2]] };
  } else {
    const s = [];
    for (let k = 0; k < n - 1; k++) {
      const p0 = pts[Math.max(k - 1, 0)], p1 = pts[k], p2 = pts[k + 1], p3 = pts[Math.min(k + 2, n - 1)];
      const len = Math.hypot(p2.X - p1.X, p2.Y - p1.Y);
      const steps = Math.max(1, Math.min(10, Math.floor(len / 1.5) + 1));
      for (let q = 0; q < steps; q++) {
        const t = q / steps, t2 = t * t, t3 = t2 * t;
        const x = 0.5 * (2 * p1.X + (-p0.X + p2.X) * t + (2 * p0.X - 5 * p1.X + 4 * p2.X - p3.X) * t2 + (-p0.X + 3 * p1.X - 3 * p2.X + p3.X) * t3);
        const y = 0.5 * (2 * p1.Y + (-p0.Y + p2.Y) * t + (2 * p0.Y - 5 * p1.Y + 4 * p2.Y - p3.Y) * t2 + (-p0.Y + 3 * p1.Y - 3 * p2.Y + p3.Y) * t3);
        const pa = p1.P === undefined ? 0.5 : p1.P, pb = p2.P === undefined ? 0.5 : p2.P;
        const last = s[s.length - 1];
        if (last && Math.abs(last.X - x) + Math.abs(last.Y - y) < 0.05) continue;
        s.push({ X: x, Y: y, W: inkWidth(it, pa + (pb - pa) * t) });
      }
    }
    const ln = pts[n - 1];
    s.push({ X: ln.X, Y: ln.Y, W: inkWidth(it, ln.P) });
    for (let pass = 0; pass < 2; pass++) {
      const cw = s.map(e => e.W);
      for (let k = 0; k < s.length; k++) {
        let sum = 0, cnt = 0;
        for (let j = Math.max(0, k - 2); j <= Math.min(s.length - 1, k + 2); j++) { sum += cw[j]; cnt++; }
        s[k].W = sum / cnt;
      }
    }
    const L = [], R = [];
    for (let k = 0; k < s.length; k++) {
      const a = s[Math.max(k - 1, 0)], b = s[Math.min(k + 1, s.length - 1)];
      const dx = b.X - a.X, dy = b.Y - a.Y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len, hw = s[k].W / 2;
      L.push([s[k].X + nx * hw, s[k].Y + ny * hw]);
      R.push([s[k].X - nx * hw, s[k].Y - ny * hw]);
    }
    let poly = null;
    if (typeof Path2D !== 'undefined') {
      poly = new Path2D();
      poly.moveTo(L[0][0], L[0][1]);
      for (let k = 1; k < L.length; k++) poly.lineTo(L[k][0], L[k][1]);
      for (let k = R.length - 1; k >= 0; k--) poly.lineTo(R[k][0], R[k][1]);
      poly.closePath();
    }
    shape = { poly, caps: [[s[0].X, s[0].Y, s[0].W / 2], [s[s.length - 1].X, s[s.length - 1].Y, s[s.length - 1].W / 2]], L, R };
  }
  inkCache.set(it, { key, shape });
  return shape;
}

function drawPen(c, it) {
  const sh = inkShape(it);
  if (!sh) return;
  c.fillStyle = css(it.Stroke) || '#1F2937';
  if (sh.poly) c.fill(sh.poly);
  else if (sh.L) {
    c.beginPath();
    c.moveTo(sh.L[0][0], sh.L[0][1]);
    for (let k = 1; k < sh.L.length; k++) c.lineTo(sh.L[k][0], sh.L[k][1]);
    for (let k = sh.R.length - 1; k >= 0; k--) c.lineTo(sh.R[k][0], sh.R[k][1]);
    c.closePath();
    c.fill();
  }
  for (const q of sh.caps) {
    c.beginPath();
    c.arc(q[0], q[1], Math.max(0.1, q[2]), 0, Math.PI * 2);
    c.fill();
  }
}

function dashOf(it) {
  return it.Dash === 'Dashed' ? [4, 3] : it.Dash === 'Dotted' ? [0.1, 2.2] : [];
}

function strokeSetup(c, it) {
  const sw = it.StrokeWidth === undefined ? 2 : it.StrokeWidth;
  const col = css(it.Stroke);
  if (!col || sw <= 0) return false;
  c.strokeStyle = col;
  c.lineWidth = sw;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.setLineDash(dashOf(it));
  return true;
}

function shapePath(c, it) {
  const x = it.X, y = it.Y, w = it.W, h = it.H;
  c.beginPath();
  switch (it.Kind) {
    case 'Ellipse': c.ellipse(x + w / 2, y + h / 2, Math.abs(w / 2), Math.abs(h / 2), 0, 0, Math.PI * 2); break;
    case 'Diamond': c.moveTo(x + w / 2, y); c.lineTo(x + w, y + h / 2); c.lineTo(x + w / 2, y + h); c.lineTo(x, y + h / 2); c.closePath(); break;
    case 'Triangle': c.moveTo(x + w / 2, y); c.lineTo(x + w, y + h); c.lineTo(x, y + h); c.closePath(); break;
    case 'Round': {
      const r = Math.min(14, Math.abs(w) / 2, Math.abs(h) / 2);
      c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.arcTo(x + w, y, x + w, y + r, r);
      c.lineTo(x + w, y + h - r); c.arcTo(x + w, y + h, x + w - r, y + h, r);
      c.lineTo(x + r, y + h); c.arcTo(x, y + h, x, y + h - r, r);
      c.lineTo(x, y + r); c.arcTo(x, y, x + r, y, r); c.closePath();
      break;
    }
    default: c.rect(x, y, w, h);
  }
}

function textColor(it) {
  if (it.Kind === 'Text' && it.Shade) return lum(it.Shade) > 0.55 ? '#1F2937' : '#FFFFFF';
  if (it.Link) return '#2563EB';
  if (it.Kind === 'Sticky') return '#1F2937';
  const fill = it.Fill;
  const stroke = css(it.Stroke) || '#000000';
  if (it.Kind === 'Text' || !fill || fill === 'none') return stroke;
  if (String(fill).toUpperCase() === '#FFFFFF') return stroke;
  return lum(fill) > 0.55 ? '#1F2937' : '#FFFFFF';
}

function alignOf(it) {
  if (it.Align) return it.Align;
  return it.Left ? 'Left' : 'Center';
}

function roundRect(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function paintRuns(c, lay, it, ox, oy, al, color, hl, sketch) {
  const fs = lay.fs;
  c.textBaseline = 'alphabetic';
  c.textAlign = 'left';
  for (const L of lay.lines) {
    let x = ox + lay.indent + (L.ox || 0);
    if (al === 'Center') x += (lay.wrapW - L.w) / 2;
    else if (al === 'Right') x += lay.wrapW - L.w;
    const top = oy + L.y;
    const base = top + L.lh / 2 + L.mx * 0.39;
    for (const q of L.pieces) {
      const st = q.st;
      const px = x + q.x;
      const h = st.hl ? rgb(st.hl) : null;
      if (h) {
        c.fillStyle = 'rgba(' + h[0] + ',' + h[1] + ',' + h[2] + ',0.47)';
        c.fillRect(px - 0.5, top, q.w + 1, L.lh);
      } else if (hl && q.text !== '') {
        c.fillStyle = hl;
        c.fillRect(px - 0.5, top, q.w + 1, L.lh);
      }
      c.font = pieceFont(st, sketch);
      c.fillStyle = st.color ? (css(st.color) || color) : color;
      if (q.text !== '') c.fillText(q.text, px, base);
      const th = Math.max(1, st.size / 16);
      if (q.text !== '' && st.u) c.fillRect(px, base + st.size * 0.1, q.w, th);
      if (q.text !== '' && st.s) c.fillRect(px, base - st.size * 0.3, q.w, th);
    }
    if (L.mark) {
      c.font = (it.List === 'Check' ? '' : (it.Italic ? 'italic ' : '') + (it.Bold ? 'bold ' : '')) + fs + 'px ' + (it.List === 'Check' ? SYMBOL : family(it.Font, sketch));
      c.fillStyle = color;
      c.fillText(L.mark, ox + (L.ox || 0), base);
    }
  }
}

function paintLines(c, lay, it, ox, oy, al, color, hl, sketch) {
  if (lay.runs) return paintRuns(c, lay, it, ox, oy, al, color, hl, sketch);
  const fs = lay.fs;
  c.font = fontStr(it, fs, sketch);
  c.textBaseline = 'middle';
  c.textAlign = 'left';
  const th = Math.max(1, fs / 16);
  for (const L of lay.lines) {
    let x = ox + lay.indent + (L.ox || 0);
    if (al === 'Center') x += (lay.wrapW - L.w) / 2;
    else if (al === 'Right') x += lay.wrapW - L.w;
    const top = oy + L.y;
    const my = top + lay.lh / 2 + fs * 0.04;
    if (hl && L.text !== '') {
      c.fillStyle = hl;
      c.fillRect(x - 1, top, L.w + 2, lay.lh);
    }
    c.fillStyle = color;
    if (L.text !== '') c.fillText(L.text, x, my);
    if (L.text !== '' && (it.Underline || it.Link)) c.fillRect(x, my + fs * 0.42, L.w, th);
    if (L.text !== '' && (it.Strike || L.done)) c.fillRect(x, my + fs * 0.02, L.w, th);
    if (L.mark) {
      c.font = (it.List === 'Check' ? '' : (it.Italic ? 'italic ' : '') + (it.Bold ? 'bold ' : '')) + fs + 'px ' + (it.List === 'Check' ? SYMBOL : family(it.Font, sketch));
      c.fillText(L.mark, ox + (L.ox || 0), my);
      c.font = fontStr(it, fs, sketch);
    }
  }
}

function drawRich(c, it) {
  if (it.Text === undefined || it.Text === null || it.Text === '') return;
  const isText = it.Kind === 'Text';
  const maxW = isText ? (it.Fixed ? Math.max(40, it.W - 16) : 4000) : it.W - 16;
  const lay = cachedLayout(c, it, isText ? maxW : Math.max(10, maxW), SKETCH);
  const ox = it.X + 8;
  const oy = isText ? it.Y + 6 : it.Y + (it.H - lay.height) / 2;
  const al = isText && !it.Fixed ? 'Left' : alignOf(it);
  let hl = null;
  if (it.Highlight) {
    const h = rgb(it.Highlight);
    if (h) hl = 'rgba(' + h[0] + ',' + h[1] + ',' + h[2] + ',0.47)';
  }
  paintLines(c, lay, it, ox, oy, al, textColor(it), hl, SKETCH);
}

function drawBoxLike(c, it, kindLabel) {
  const fill = it.Fill && it.Fill !== 'none' ? css(it.Fill) : null;
  if (it.Kind === 'Sticky') {
    c.fillStyle = 'rgba(0,0,0,0.216)';
    c.fillRect(it.X + 3, it.Y + 4, it.W, it.H);
  }
  shapePath(c, it);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (strokeSetup(c, it)) c.stroke();
  c.setLineDash([]);
  if (kindLabel) drawRich(c, it);
}

const images = new Map();

function drawImageItem(c, it, redraw) {
  if (!it.Data) return false;
  const k = it.Id + ':' + it.Data.length;
  let img = images.get(k);
  if (!img) {
    img = new Image();
    img.onload = redraw;
    img.src = it.Data.startsWith('data:') ? it.Data : 'data:image/png;base64,' + it.Data;
    images.set(k, img);
  }
  if (img.complete && img.naturalWidth) c.drawImage(img, it.X, it.Y, it.W, it.H);
  return true;
}

const tables = new WeakMap();

function tableMetrics(c, it) {
  const t = it.Tbl;
  const rows = t.Rows || 0, cols = t.Cols || 0;
  const key = JSON.stringify([t.Cells, t.ColW, t.Header, rows, cols, it.W, it.FontSize, it.Bold, it.Italic, t.CellAlign]);
  const old = tables.get(it);
  if (old && old.key === key) return old.m;
  const cw = [];
  for (let k = 0; k < cols; k++) cw.push(t.ColW && t.ColW[k] > 0 ? t.ColW[k] : 1);
  const total = Math.max(it.W, 60 * cols);
  const sum = Math.max(0.01, cw.reduce((a, b) => a + b, 0));
  const colX = [0];
  for (let k = 0; k < cols; k++) colX.push(colX[k] + total * cw[k] / sum);
  const rowY = [0];
  const cells = [];
  const fs = it.FontSize || 16;
  for (let r = 0; r < rows; r++) {
    let h = 30;
    const head = t.Header && r === 0;
    for (let k = 0; k < cols; k++) {
      const s = (t.Cells && t.Cells[r * cols + k]) || '';
      const pseudo = { Kind: 'Cell', Text: s, FontSize: fs, Bold: head || it.Bold, Italic: it.Italic, Font: '', W: colX[k + 1] - colX[k] - 14 + 16, H: 0, Fixed: true };
      const lay = layoutText(c, pseudo, pseudo.W - 16, SKETCH);
      cells.push({ lay, pseudo });
      h = Math.max(h, lay.height + 12);
    }
    rowY.push(rowY[r] + h);
  }
  const m = { colX, rowY, cells, rows, cols };
  tables.set(it, { key, m });
  return m;
}

function drawTable(c, it) {
  const t = it.Tbl;
  if (!t || !t.Rows || !t.Cols) return;
  const m = tableMetrics(c, it);
  const bw = Math.max(0.5, it.StrokeWidth > 0 ? Math.min(it.StrokeWidth, 2) : 1);
  c.lineWidth = bw;
  c.strokeStyle = css(t.Border) || '#9CA3AF';
  c.setLineDash([]);
  const al = t.CellAlign || 'Left';
  for (let r = 0; r < m.rows; r++)
    for (let k = 0; k < m.cols; k++) {
      let fillHex = (t.Fills && t.Fills[r * m.cols + k]) || '';
      if (!fillHex) fillHex = t.Header && r === 0 ? (t.HeaderFill || '#E5E7EB') : (t.Banded && r % 2 === 0 ? '#F3F4F6' : (!it.Fill || it.Fill === 'none' ? '#FFFFFF' : it.Fill));
      const x = it.X + m.colX[k], y = it.Y + m.rowY[r], w = m.colX[k + 1] - m.colX[k], h = m.rowY[r + 1] - m.rowY[r];
      c.fillStyle = css(fillHex) || '#FFFFFF';
      c.fillRect(x, y, w, h);
      c.strokeRect(x, y, w, h);
      const cell = m.cells[r * m.cols + k];
      const color = lum(fillHex) > 0.55 ? '#1F2937' : '#FFFFFF';
      paintLines(c, cell.lay, cell.pseudo, x + 7, y + Math.max(4, (h - cell.lay.height) / 2), al, color, null, SKETCH);
    }
}

function drawLine(c, it) {
  const e = ends(it);
  const ok = strokeSetup(c, it);
  if (!ok) return;
  c.beginPath();
  c.moveTo(e.a.x, e.a.y);
  let endAng = Math.atan2(e.b.y - e.a.y, e.b.x - e.a.x);
  let mx = (e.a.x + e.b.x) / 2, my = (e.a.y + e.b.y) / 2;
  if (!SKETCH && it.Smooth) {
    c.bezierCurveTo(mx, e.a.y, mx, e.b.y, e.b.x, e.b.y);
    if (Math.abs(e.b.x - mx) > 0.01) endAng = e.b.x > mx ? 0 : Math.PI;
  } else if (!SKETCH && it.Curve) {
    const dx = e.b.x - e.a.x, dy = e.b.y - e.a.y;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    const qx = mx - dy / len * it.Curve * len, qy = my + dx / len * it.Curve * len;
    c.quadraticCurveTo(qx, qy, e.b.x, e.b.y);
    endAng = Math.atan2(e.b.y - qy, e.b.x - qx);
    mx = 0.25 * e.a.x + 0.5 * qx + 0.25 * e.b.x;
    my = 0.25 * e.a.y + 0.5 * qy + 0.25 * e.b.y;
  } else c.lineTo(e.b.x, e.b.y);
  c.stroke();
  c.setLineDash([]);
  const sw = it.StrokeWidth === undefined ? 2 : it.StrokeWidth;
  if (it.Kind === 'Arrow' && it.Head !== 'None') {
    const ang = endAng, L = 8 + sw * 2.2, sp = 0.45;
    const p1 = [e.b.x - L * Math.cos(ang - sp), e.b.y - L * Math.sin(ang - sp)];
    const p2 = [e.b.x - L * Math.cos(ang + sp), e.b.y - L * Math.sin(ang + sp)];
    c.beginPath();
    if (it.Head === 'Open') {
      c.moveTo(p1[0], p1[1]); c.lineTo(e.b.x, e.b.y); c.lineTo(p2[0], p2[1]);
      c.stroke();
    } else {
      c.moveTo(e.b.x, e.b.y); c.lineTo(p1[0], p1[1]); c.lineTo(p2[0], p2[1]); c.closePath();
      c.fillStyle = c.strokeStyle;
      c.fill();
      c.stroke();
    }
  }
  if (it.Text) {
    const fs = it.FontSize || 16;
    c.font = fs + 'px ' + (SKETCH ? HAND : FONT);
    const w = c.measureText(it.Text).width;
    const h = fs * LINE;
    c.fillStyle = BG;
    roundRect(c, mx - w / 2 - 5, my - h / 2 - 1, w + 10, h + 2, 3);
    c.fill();
    c.fillStyle = css(it.Stroke) || '#1F2937';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(it.Text, mx, my + fs * 0.04);
    c.textAlign = 'left';
  }
}

function drawItem(c, it, redraw) {
  c.save();
  c.globalAlpha = it.Opacity === undefined || it.Opacity === null ? 1 : it.Opacity;
  switch (it.Kind) {
    case 'Pen': drawPen(c, it); break;
    case 'Text': {
      if (it.Shade) {
        const col = css(it.Shade);
        if (col) { c.fillStyle = col; roundRect(c, it.X, it.Y, it.W, it.H, 6); c.fill(); }
      }
      drawRich(c, it);
      break;
    }
    case 'Line':
    case 'Arrow': drawLine(c, it); break;
    case 'Rule':
      c.strokeStyle = css(it.Stroke) || '#1F2937';
      c.lineWidth = it.StrokeWidth > 0 ? it.StrokeWidth : 1.5;
      c.setLineDash([]);
      c.beginPath();
      c.moveTo(it.X, it.Y + (it.H || 12) / 2);
      c.lineTo(it.X + it.W, it.Y + (it.H || 12) / 2);
      c.stroke();
      break;
    case 'Image': {
      if (!drawImageItem(c, it, redraw)) { c.strokeStyle = '#94a3b8'; c.lineWidth = 1; c.strokeRect(it.X, it.Y, it.W, it.H); }
      if (it.Style === 'Border' && it.StrokeWidth > 0 && strokeSetup(c, it)) c.strokeRect(it.X, it.Y, it.W, it.H);
      if (it.Caption) {
        c.font = 'italic 12px ' + FONT;
        c.fillStyle = '#4B5563';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(it.Caption, it.X + Math.max(20, it.W) / 2, it.Y + it.H + 4 + 8);
      }
      break;
    }
    case 'Table': drawTable(c, it); break;
    default: drawBoxLike(c, it, true);
  }
  c.restore();
}

const PAPER_SIZE = { Dots: 20, Grid: 30, Lined: 36, FourLine: 34, TianZiGe: 80, MiZiGe: 80, HuiGongGe: 80, CollegeRuled: 27, WideRuled: 33, Cornell: 30, LegalPad: 32, Isometric: 28 };

function snap(v) {
  return Math.floor(v) + 0.5;
}

function paper(c, style, size, zoom, px, py, W, H, lay) {
  if (!style || style === 'Blank' || W < 1 || H < 1) return;
  const s = Math.max(8, size > 0 ? size : (PAPER_SIZE[style] || 30));
  const step = s * zoom;
  const red = style === 'TianZiGe' || style === 'MiZiGe' || style === 'HuiGongGe';
  const main = red ? '#E39B9B' : '#B9CDE5';
  const soft = red ? '#EEC0C0' : '#D4DFEE';
  const accent = '#F09A9A';
  const wx0 = -px / zoom, wy0 = -py / zoom, wx1 = (W - px) / zoom, wy1 = (H - py) / zoom;
  const sx = x => snap(x * zoom + px);
  const sy = y => snap(y * zoom + py);
  c.save();
  c.setLineDash([]);
  c.lineWidth = 1;
  const seg = (col, dash, w, list) => {
    c.strokeStyle = col;
    c.lineWidth = w;
    c.setLineDash(dash);
    c.beginPath();
    for (const q of list) {
      c.moveTo(q[0], q[1]);
      for (let k = 2; k < q.length; k += 2) c.lineTo(q[k], q[k + 1]);
    }
    c.stroke();
  };
  const hl = (y, x0, x1) => [x0, y, x1, y];
  if (style === 'Dots') {
    if (step < 6) { c.restore(); return; }
    const x0 = Math.floor(wx0 / s) * s, y0 = Math.floor(wy0 / s) * s;
    if (((wx1 - x0) / s + 2) * ((wy1 - y0) / s + 2) > 40000) { c.restore(); return; }
    c.fillStyle = main;
    for (let x = x0; x <= wx1 + s; x += s)
      for (let y = y0; y <= wy1 + s; y += s) c.fillRect(x * zoom + px - 1, y * zoom + py - 1, 2, 2);
    c.restore();
    return;
  }
  if (style === 'CollegeRuled' || style === 'WideRuled' || style === 'LegalPad') {
    if (step < 6) { c.restore(); return; }
    if (style === 'LegalPad') {
      c.fillStyle = 'rgba(253,230,138,0.275)';
      c.fillRect(0, 0, W, H);
    }
    const list = [];
    for (let y = Math.floor(wy0 / s) * s; y <= wy1 + s; y += s) list.push(hl(sy(y), 0, W));
    seg(main, [], 1, list);
    const mx = lay ? lay.Margin + 40 : 72;
    const rl = [[sx(mx), 0, sx(mx), H]];
    if (style === 'LegalPad') rl.push([sx(mx + 6), 0, sx(mx + 6), H]);
    seg('#E87D7D', [], 1.3, rl);
    c.restore();
    return;
  }
  if (style === 'Cornell') {
    if (step < 6) { c.restore(); return; }
    if (!lay) {
      const list = [];
      for (let y = Math.floor(wy0 / s) * s; y <= wy1 + s; y += s) list.push(hl(sy(y), 0, W));
      seg(main, [], 1, list);
      seg(accent, [], 1.4, [[sx(220), 0, sx(220), H]]);
      c.restore();
      return;
    }
    const pitch = lay.H + 40;
    const k0 = Math.max(0, Math.floor(wy0 / pitch)), k1 = Math.max(0, Math.floor(wy1 / pitch));
    for (let k = k0; k <= k1; k++) {
      const top = k * pitch, left = lay.Margin, right = lay.W - lay.Margin;
      const head = top + lay.Margin + 70, sum = top + lay.H - lay.Margin - 150, bottom = top + lay.H - lay.Margin;
      const cue = left + lay.ContentW * 0.28;
      const a = [], b = [];
      for (let y = head + s; y < bottom; y += s) {
        if (Math.abs(y - sum) < s * 0.4) continue;
        const v = y * zoom + py;
        if (v < -2 || v > H + 2) continue;
        a.push(hl(snap(v), sx(cue), sx(right)));
      }
      for (let y = sum + s; y < bottom; y += s) {
        const v = y * zoom + py;
        if (v < -2 || v > H + 2) continue;
        b.push(hl(snap(v), sx(left), sx(cue)));
      }
      seg(main, [], 1, a.concat(b));
      seg(accent, [], 1.4, [hl(sy(head), sx(left), sx(right)), [sx(cue), sy(head), sx(cue), sy(sum)], hl(sy(sum), sx(left), sx(right))]);
      c.strokeStyle = main;
      c.lineWidth = 1;
      c.setLineDash([]);
      c.strokeRect(sx(left), sy(top + lay.Margin), (right - left) * zoom, (bottom - top - lay.Margin) * zoom);
    }
    c.restore();
    return;
  }
  if (style === 'Isometric') {
    if (step < 8) { c.restore(); return; }
    const cw = s * 0.8660254, t30 = Math.tan(Math.PI / 6);
    const list = [];
    for (let x = Math.floor(wx0 / cw) * cw; x <= wx1 + cw; x += cw) list.push([sx(x), 0, sx(x), H]);
    for (let k = Math.floor((wy0 - t30 * wx1) / s) * s; k <= wy1 - t30 * wx0 + s; k += s)
      list.push([0, (t30 * wx0 + k) * zoom + py, W, (t30 * wx1 + k) * zoom + py]);
    for (let k = Math.floor((wy0 + t30 * wx0) / s) * s; k <= wy1 + t30 * wx1 + s; k += s)
      list.push([0, (-t30 * wx0 + k) * zoom + py, W, (-t30 * wx1 + k) * zoom + py]);
    if (list.length <= 4000) seg(main, [], 1, list);
    c.restore();
    return;
  }
  if (style === 'Lined') {
    if (step < 6) { c.restore(); return; }
    const list = [];
    for (let y = Math.floor(wy0 / s) * s; y <= wy1 + s; y += s) list.push(hl(sy(y), 0, W));
    seg(main, [], 1, list);
    c.restore();
    return;
  }
  if (style === 'FourLine') {
    const pitch = s * 1.6;
    if (pitch * zoom < 20) { c.restore(); return; }
    const a = [], b = [], d = [], e = [];
    for (let y = Math.floor(wy0 / pitch) * pitch; y <= wy1 + pitch; y += pitch) {
      a.push(hl(sy(y), 0, W));
      b.push(hl(sy(y + s * 0.4), 0, W));
      d.push(hl(sy(y + s * 0.8), 0, W));
      e.push(hl(sy(y + s * 1.2), 0, W));
    }
    seg(main, [], 1, a.concat(e));
    seg(soft, [4, 4], 1, b);
    seg(accent, [], 1.4, d);
    c.restore();
    return;
  }
  if (step < 8) { c.restore(); return; }
  const gx0 = Math.floor(wx0 / s) * s, gy0 = Math.floor(wy0 / s) * s;
  const solid = [];
  for (let x = gx0; x <= wx1 + s; x += s) solid.push([sx(x), 0, sx(x), H]);
  for (let y = gy0; y <= wy1 + s; y += s) solid.push(hl(sy(y), 0, W));
  seg(main, [], 1, solid);
  if (style === 'Grid') { c.restore(); return; }
  const dashed = [];
  for (let x = gx0; x <= wx1 + s; x += s) dashed.push([sx(x + s / 2), 0, sx(x + s / 2), H]);
  for (let y = gy0; y <= wy1 + s; y += s) dashed.push(hl(sy(y + s / 2), 0, W));
  seg(soft, [4, 4], 1, dashed);
  if (((wx1 - gx0) / s + 2) * ((wy1 - gy0) / s + 2) > 3000) { c.restore(); return; }
  if (style === 'MiZiGe') {
    const diag = [];
    for (let x = gx0; x <= wx1; x += s)
      for (let y = gy0; y <= wy1; y += s) {
        const ax = x * zoom + px, ay = y * zoom + py, bx = (x + s) * zoom + px, by = (y + s) * zoom + py;
        diag.push([ax, ay, bx, by]);
        diag.push([bx, ay, ax, by]);
      }
    seg(soft, [4, 4], 1, diag);
  } else if (style === 'HuiGongGe') {
    const inner = [];
    for (let x = gx0; x <= wx1; x += s)
      for (let y = gy0; y <= wy1; y += s) {
        const ax = (x + s * 0.25) * zoom + px, ay = (y + s * 0.25) * zoom + py, bx = (x + s * 0.75) * zoom + px, by = (y + s * 0.75) * zoom + py;
        inner.push([ax, ay, bx, ay, bx, by, ax, by, ax, ay]);
      }
    seg(main, [], 1, inner);
  }
  c.restore();
}

function chrome(c, lay, k, total, x, y, w, h, zoom) {
  const m = lay.Margin * zoom, fs = 11 * zoom;
  c.save();
  c.font = fs + 'px ' + FONT;
  c.fillStyle = 'rgba(100,116,139,0.59)';
  c.textBaseline = 'middle';
  c.textAlign = 'left';
  const maxW = Math.max(20, w - 2 * m);
  const fit = t => {
    let s = String(t);
    while (s.length > 1 && c.measureText(s).width > maxW) s = s.slice(0, -2) + '…';
    return s;
  };
  if (lay.Header) c.fillText(fit(lay.Header), x + m, y + m / 2);
  if (lay.Footer) c.fillText(fit(lay.Footer), x + m, y + h - m / 2);
  if (lay.Numbers) {
    c.textAlign = 'right';
    c.fillText((k + 1) + ' / ' + total, x + w - m, y + h - m / 2);
  }
  c.restore();
}

export function render(c, doc, view, w, h, live, redraw) {
  const items = doc.Items || [];
  FIND = makeFind(items);
  SKETCH = !!doc.Sketch;
  BG = doc.Background && /^#/.test(doc.Background) ? doc.Background : '#FFFFFF';
  c.save();
  c.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  const style = doc.Paper || 'Lined';
  const lay = pagesOf(doc);
  const bgCss = css(BG) || '#FFFFFF';
  if (lay) {
    c.fillStyle = '#CBD5E1';
    c.fillRect(0, 0, w, h);
    const n = pageCount(doc, lay);
    for (let k = 0; k < n; k++) {
      const x = view.px, y = view.py + k * (lay.H + 40) * view.zoom, pw = lay.W * view.zoom, ph = lay.H * view.zoom;
      if (y > h || y + ph < 0 || x > w || x + pw < 0) continue;
      c.fillStyle = 'rgba(0,0,0,0.18)';
      c.fillRect(x + 3, y + 4, pw, ph);
      c.save();
      c.beginPath();
      c.rect(x, y, pw, ph);
      c.clip();
      c.fillStyle = bgCss;
      c.fillRect(x, y, pw, ph);
      paper(c, style, doc.PaperSize, view.zoom, view.px, view.py, w, h, lay);
      c.restore();
      c.strokeStyle = '#94A3B8';
      c.lineWidth = 1;
      c.setLineDash([]);
      c.strokeRect(x + 0.5, y + 0.5, pw, ph);
      const m = lay.Margin * view.zoom;
      if (m > 4) {
        c.strokeStyle = 'rgba(100,116,139,0.35)';
        c.setLineDash([3, 3]);
        c.strokeRect(x + m, y + m, Math.max(1, pw - 2 * m), Math.max(1, ph - 2 * m));
        c.setLineDash([]);
      }
      if (view.zoom >= 0.2) chrome(c, lay, k, n, x, y, pw, ph, view.zoom);
    }
  } else {
    c.fillStyle = bgCss;
    c.fillRect(0, 0, w, h);
    paper(c, style, doc.PaperSize, view.zoom, view.px, view.py, w, h, null);
  }
  c.translate(view.px, view.py);
  c.scale(view.zoom, view.zoom);
  const hid = hiddenIds(items);
  for (const it of items) if (!hid || !hid.has(it.Id)) drawItem(c, it, redraw);
  if (live) drawItem(c, live, redraw);
  c.restore();
}

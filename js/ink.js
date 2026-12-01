export const FONT = '"Noto Sans Myanmar","Myanmar Sangam MN","Myanmar Text","Padauk","Thonburi","Sukhumvit Set","Leelawadee UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,-apple-system,sans-serif';

let mctx = null;

export function measure(text, size, bold, italic) {
  if (!mctx) mctx = document.createElement('canvas').getContext('2d');
  mctx.font = (italic ? 'italic ' : '') + (bold ? 'bold ' : '') + size + 'px ' + FONT;
  const lines = String(text || '').split('\n');
  let w = 0;
  for (const l of lines) w = Math.max(w, mctx.measureText(l || ' ').width);
  return { w, h: lines.length * size * 1.25 };
}

export function fitText(it) {
  const m = measure(it.Text, it.FontSize || 16, it.Bold, it.Italic);
  it.W = Math.max(40, m.w + 16);
  it.H = m.h + 12;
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
    const a = it.A || { X: 0, Y: 0 }, b = it.B || { X: 0, Y: 0 };
    return { x: Math.min(a.X, b.X), y: Math.min(a.Y, b.Y), w: Math.abs(a.X - b.X), h: Math.abs(a.Y - b.Y) };
  }
  return { x: it.X || 0, y: it.Y || 0, w: it.W || 0, h: it.H || 0 };
}

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l = dx * dx + dy * dy;
  let t = l === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / l;
  t = Math.max(0, Math.min(1, t));
  const x = ax + t * dx, y = ay + t * dy;
  return Math.hypot(px - x, py - y);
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
    const a = it.A, b = it.B;
    return !!a && !!b && segDist(x, y, a.X, a.Y, b.X, b.Y) <= r + 3;
  }
  const b = bbox(it);
  return x >= b.x - r && x <= b.x + b.w + r && y >= b.y - r && y <= b.y + b.h + r;
}

function penPath(c, it) {
  const p = it.Pts || [];
  if (!p.length) return;
  const sw = it.StrokeWidth || 3;
  c.strokeStyle = it.Stroke || '#1F2937';
  c.lineCap = 'round';
  c.lineJoin = 'round';
  if (p.length === 1) {
    c.fillStyle = c.strokeStyle;
    c.beginPath();
    c.arc(p[0].X, p[0].Y, sw / 2, 0, Math.PI * 2);
    c.fill();
    return;
  }
  if ((it.Opacity !== undefined && it.Opacity < 1) || p.length > 500) {
    c.lineWidth = sw;
    c.beginPath();
    c.moveTo(p[0].X, p[0].Y);
    for (let i = 1; i < p.length; i++) c.lineTo(p[i].X, p[i].Y);
    c.stroke();
    return;
  }
  for (let i = 1; i < p.length; i++) {
    const pr = p[i].P === undefined ? 0.5 : p[i].P;
    c.lineWidth = sw * (0.45 + 1.1 * pr);
    c.beginPath();
    c.moveTo(p[i - 1].X, p[i - 1].Y);
    c.lineTo(p[i].X, p[i].Y);
    c.stroke();
  }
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
      c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
      c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
      c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
      break;
    }
    default: c.rect(x, y, w, h);
  }
}

function drawText(c, it) {
  const fs = it.FontSize || 16;
  c.font = (it.Italic ? 'italic ' : '') + (it.Bold ? 'bold ' : '') + fs + 'px ' + FONT;
  c.fillStyle = it.Stroke && it.Stroke !== 'none' ? it.Stroke : '#1F2937';
  c.textBaseline = 'top';
  c.textAlign = 'left';
  const listed = it.List === 'Bullet' || it.List === 'Number' || it.List === 'Check';
  const indent = listed ? fs * 1.5 : 0;
  const lines = String(it.Text || '').split('\n');
  const gap = fs * 1.25 * (it.LineGap > 0 ? it.LineGap : 1);
  let n = 0;
  lines.forEach((l, k) => {
    const y = it.Y + 6 + k * gap;
    if (listed && l.trim()) {
      n++;
      const done = it.List === 'Check' && it.Done && it.Done.indexOf(k) >= 0;
      const m = it.List === 'Bullet' ? '•' : it.List === 'Number' ? n + '.' : done ? '☑' : '☐';
      c.fillText(m, it.X + 8, y);
    }
    c.fillText(l, it.X + 8 + indent, y);
    if (it.Underline) { const w = c.measureText(l).width; c.fillRect(it.X + 8 + indent, y + fs * 1.1, w, 1); }
    if (it.Strike) { const w = c.measureText(l).width; c.fillRect(it.X + 8 + indent, y + fs * 0.6, w, 1); }
  });
}

const images = new Map();

function drawImageItem(c, it, redraw) {
  if (!it.Data) return false;
  let img = images.get(it.Id);
  if (!img) {
    img = new Image();
    img.onload = redraw;
    img.src = it.Data.startsWith('data:') ? it.Data : 'data:image/png;base64,' + it.Data;
    images.set(it.Id, img);
  }
  if (img.complete && img.naturalWidth) c.drawImage(img, it.X, it.Y, it.W, it.H);
  return true;
}

function drawItem(c, it, redraw) {
  c.save();
  c.globalAlpha = it.Opacity === undefined ? 1 : it.Opacity;
  const dash = it.Dash === 'Dashed' ? [8, 6] : it.Dash === 'Dotted' ? [2, 5] : [];
  switch (it.Kind) {
    case 'Pen': penPath(c, it); break;
    case 'Text': drawText(c, it); break;
    case 'Line':
    case 'Arrow': {
      if (!it.A || !it.B) break;
      c.strokeStyle = it.Stroke || '#1F2937';
      c.lineWidth = it.StrokeWidth || 2;
      c.setLineDash(dash);
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(it.A.X, it.A.Y);
      c.lineTo(it.B.X, it.B.Y);
      c.stroke();
      if (it.Kind === 'Arrow') {
        const a = Math.atan2(it.B.Y - it.A.Y, it.B.X - it.A.X);
        const s = 10 + (it.StrokeWidth || 2) * 2;
        c.setLineDash([]);
        c.fillStyle = c.strokeStyle;
        c.beginPath();
        c.moveTo(it.B.X, it.B.Y);
        c.lineTo(it.B.X - s * Math.cos(a - 0.4), it.B.Y - s * Math.sin(a - 0.4));
        c.lineTo(it.B.X - s * Math.cos(a + 0.4), it.B.Y - s * Math.sin(a + 0.4));
        c.closePath();
        c.fill();
      }
      break;
    }
    case 'Rule':
      c.strokeStyle = it.Stroke || '#1F2937';
      c.lineWidth = it.StrokeWidth || 1.5;
      c.beginPath();
      c.moveTo(it.X, it.Y + (it.H || 12) / 2);
      c.lineTo(it.X + it.W, it.Y + (it.H || 12) / 2);
      c.stroke();
      break;
    case 'Image':
      if (!drawImageItem(c, it, redraw)) { c.strokeStyle = '#94a3b8'; c.strokeRect(it.X, it.Y, it.W, it.H); }
      break;
    case 'Table':
      c.strokeStyle = '#64748b';
      c.lineWidth = 1;
      c.strokeRect(it.X, it.Y, it.W, it.H);
      c.fillStyle = '#64748b';
      c.font = '14px ' + FONT;
      c.textBaseline = 'middle';
      c.fillText('Table (edit on desktop)', it.X + 10, it.Y + it.H / 2);
      break;
    default: {
      shapePath(c, it);
      if (it.Fill && it.Fill !== 'none') { c.fillStyle = it.Fill; c.fill(); }
      if ((it.StrokeWidth || 0) > 0 && it.Stroke && it.Stroke !== 'none') {
        c.strokeStyle = it.Stroke;
        c.lineWidth = it.StrokeWidth;
        c.setLineDash(dash);
        c.stroke();
      }
      if (it.Text) {
        const fs = it.FontSize || 16;
        c.setLineDash([]);
        c.font = fs + 'px ' + FONT;
        c.fillStyle = '#1F2937';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        const lines = String(it.Text).split('\n');
        lines.forEach((l, k) => c.fillText(l, it.X + it.W / 2, it.Y + it.H / 2 + (k - (lines.length - 1) / 2) * fs * 1.25));
      }
    }
  }
  c.restore();
}

function paper(c, doc, view, w, h) {
  const kind = doc.Paper || 'Lined';
  const step = Math.max(12, doc.PaperSize || 36);
  const x0 = -view.px / view.zoom, y0 = -view.py / view.zoom;
  const x1 = x0 + w / view.zoom, y1 = y0 + h / view.zoom;
  c.save();
  c.lineWidth = 1 / view.zoom;
  c.strokeStyle = '#cbd5e1';
  c.fillStyle = '#cbd5e1';
  if (step * view.zoom < 6) { c.restore(); return; }
  const lined = ['Lined', 'CollegeRuled', 'WideRuled', 'LegalPad', 'FourLine', 'Cornell'].indexOf(kind) >= 0;
  if (lined) {
    c.beginPath();
    for (let y = Math.floor(y0 / step) * step; y <= y1; y += step) { c.moveTo(x0, y); c.lineTo(x1, y); }
    c.stroke();
    if (kind === 'LegalPad' || kind === 'Cornell') {
      c.strokeStyle = '#fca5a5';
      c.beginPath();
      c.moveTo(step * 2, y0);
      c.lineTo(step * 2, y1);
      c.stroke();
    }
  } else if (kind === 'Grid' || kind === 'TianZiGe' || kind === 'MiZiGe' || kind === 'HuiGongGe') {
    c.beginPath();
    for (let x = Math.floor(x0 / step) * step; x <= x1; x += step) { c.moveTo(x, y0); c.lineTo(x, y1); }
    for (let y = Math.floor(y0 / step) * step; y <= y1; y += step) { c.moveTo(x0, y); c.lineTo(x1, y); }
    c.stroke();
  } else if (kind === 'Dots') {
    const r = 1.4 / Math.min(1, view.zoom);
    for (let x = Math.floor(x0 / step) * step; x <= x1; x += step)
      for (let y = Math.floor(y0 / step) * step; y <= y1; y += step) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }
  }
  c.restore();
}

export function render(c, doc, view, w, h, live, redraw) {
  c.save();
  c.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  c.fillStyle = doc.Background && /^#/.test(doc.Background) ? doc.Background : '#ffffff';
  c.fillRect(0, 0, w, h);
  c.translate(view.px, view.py);
  c.scale(view.zoom, view.zoom);
  paper(c, doc, view, w, h);
  for (const it of doc.Items || []) drawItem(c, it, redraw);
  if (live) drawItem(c, live, redraw);
  c.restore();
}

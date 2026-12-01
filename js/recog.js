const URLS = [
  'https://www.google.com/inputtools/request?ime=handwriting',
  'https://inputtools.google.com/request?ime=handwriting&app=mobilesearch&cs=1&oe=UTF-8'
];

function hasLatin(s) {
  for (const c of s) if (/\p{L}/u.test(c) && c.codePointAt(0) < 0x250) return true;
  return false;
}

export async function recognize(strokes, lang) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of strokes) for (const p of s) {
    if (p.X < minX) minX = p.X;
    if (p.Y < minY) minY = p.Y;
    if (p.X > maxX) maxX = p.X;
    if (p.Y > maxY) maxY = p.Y;
  }
  const w = Math.max(100, maxX - minX + 20);
  const h = Math.max(100, maxY - minY + 20);
  const ink = strokes.map(s => {
    const xs = [], ys = [], ts = [];
    s.forEach((p, k) => {
      xs.push(Math.round(p.X - minX + 10));
      ys.push(Math.round(p.Y - minY + 10));
      ts.push(k * 10);
    });
    return [xs, ys, ts];
  });
  const body = JSON.stringify({
    app_version: 0.4,
    api_level: '537.36',
    device: 'Inkloom-PWA/1.0',
    input_type: 0,
    options: 'enable_pre_space',
    requests: [{
      writing_guide: { writing_area_width: Math.round(w), writing_area_height: Math.round(h) },
      pre_context: '',
      max_num_results: 10,
      max_completions: 0,
      language: lang,
      ink
    }]
  });
  let lastError = null;
  for (const url of URLS) {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      if (j[0] !== 'SUCCESS') throw new Error('service replied ' + j[0]);
      let c = (j[1][0][1] || []).filter(x => x && x.trim());
      if (lang !== 'en') c = c.filter(x => !hasLatin(x));
      return c;
    } catch (e) {
      lastError = e;
    }
  }
  const err = new Error('Recognition unavailable: ' + (lastError ? lastError.message : 'unknown'));
  err.code = 'net';
  throw err;
}

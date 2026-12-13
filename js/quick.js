export function captureFromQuery(search) {
  const q = new URLSearchParams(search || '');
  if (!q.has('capture')) return null;
  const clean = s => String(s || '').trim().slice(0, 4000);
  const title = clean(q.get('title'));
  const text = clean(q.get('text'));
  let url = clean(q.get('url'));
  let body = [title, text].filter(Boolean).join('\n');
  if (!url && /^https?:\/\/\S+$/.test(body)) { url = body; body = ''; }
  if (url && !/^https?:\/\//i.test(url)) url = '';
  return { text: body, url };
}

export function captureLink(base) {
  return String(base || '').replace(/[?#].*$/, '') + '?capture=1';
}

export function shortcutLink(base) {
  return captureLink(base) + '&text=';
}

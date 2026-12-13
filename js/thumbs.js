export function thumbView(b, w, h, pad) {
  if (!b || !(b.w > 0) || !(b.h > 0)) return { zoom: 1, px: 0, py: 0 };
  const zoom = Math.min((w - 2 * pad) / b.w, (h - 2 * pad) / b.h, 1);
  return { zoom, px: (w - b.w * zoom) / 2 - b.x * zoom, py: pad - b.y * zoom };
}

export function makeThumb(doc, render, docBounds, w, h) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const c = cv.getContext('2d');
  const v = thumbView(docBounds(doc), w, h, 6);
  render(c, doc, { zoom: v.zoom, px: v.px, py: v.py, dpr: 1 }, w, h, false, () => { });
  return cv.toDataURL('image/jpeg', 0.6);
}

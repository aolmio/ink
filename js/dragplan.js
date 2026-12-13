export function blockEnd(depths, i) {
  let j = i + 1;
  while (j < depths.length && depths[j] > depths[i]) j++;
  return j;
}

export function dropLimits(depths, i, end, at, maxd) {
  const rest = depths.slice(0, i).concat(depths.slice(end));
  const pos = at <= i ? at : at - (end - i);
  const prev = pos > 0 ? rest[pos - 1] : -1;
  let top = depths[i];
  for (let k = i; k < end; k++) if (depths[k] > top) top = depths[k];
  const h = top - depths[i];
  const max = Math.max(0, Math.min(prev + 1, maxd - h));
  return { min: 0, max, pos };
}

export function applyDrop(depths, i, end, at, depth) {
  const n = depths.length;
  const len = end - i;
  const idx = [];
  for (let k = 0; k < n; k++) idx.push(k);
  const block = idx.slice(i, end);
  const rest = idx.slice(0, i).concat(idx.slice(end));
  const pos = at <= i ? at : at - len;
  const order = rest.slice(0, pos).concat(block, rest.slice(pos));
  const shift = depth - depths[i];
  const out = order.map(k => (k >= i && k < end) ? depths[k] + shift : depths[k]);
  let prev = -1;
  for (let k = 0; k < out.length; k++) {
    out[k] = Math.max(0, Math.min(out[k], prev + 1));
    prev = out[k];
  }
  return { order, depths: out, pos };
}

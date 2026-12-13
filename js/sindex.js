export async function buildIndex({ pages, pathOf, getRev, getDoc, plain, cache }) {
  const old = (cache && cache.items) || {};
  const items = {};
  const idx = [];
  let changed = false;
  for (const e of pages) {
    const rev = (await getRev(e.id)) || '';
    const hit = old[e.id];
    let text;
    if (hit && hit.r === rev) text = hit.x;
    else {
      const doc = await getDoc(e.id);
      text = doc ? plain(doc) : '';
      changed = true;
    }
    items[e.id] = { r: rev, x: text };
    idx.push({ id: e.id, title: e.name || '', path: pathOf(e), text });
  }
  for (const id of Object.keys(old)) if (!items[id]) changed = true;
  return { index: idx, cache: { v: 1, items }, changed };
}

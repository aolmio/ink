import { all, get, put, remove, ymd, dayLabel } from './life.js';
import { kit, $, esc, svg, showSheet, closeSheet, val } from './lifekit.js';
import { registerPane, registerActs, rerender, showDiary, showSub } from './lifeui.js';
import { buildNotes, backlinksOf, mentionsOf, allTags, graphOf, layout } from './brain.js';
import { memoryForm } from './journalui.js';

let tagSel = '';
let collOpen = '';
let graphOpts = { tags: true, diary: false, memories: true, mentions: false, captures: true };
let graphSel = '';
let graphCache = { sig: '', nodes: [], edges: [] };
let gz = { x: 0, y: 0, k: 1 };
let gMoved = false;
let noteSearch = '';

async function loadNotes() {
  const pages = await kit.hooks.pages();
  const notes = buildNotes({ pages, diary: all('diary'), memories: all('memory'), captures: all('cap') });
  return { notes, pages };
}

const KIND = { page: 'Page', diary: 'Diary', memory: 'Memory', cap: 'Capture', tag: 'Tag' };

function chips(tags, manual) {
  return tags.slice(0, 4).map(t => '<span class="tg' + (manual && !manual.includes(t) ? ' auto' : '') + '">#' + esc(t) + '</span>').join('');
}

async function notesPane() {
  const { notes } = await loadNotes();
  const inCount = new Map();
  for (const n of notes) for (const t of n.out) inCount.set(t, (inCount.get(t) || 0) + 1);
  const list = notes.filter(n => n.kind === 'page' || n.kind === 'memory').sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  let h = '<input id="nfilter" class="search" type="search" placeholder="Filter notes" value="' + esc(noteSearch) + '" autocomplete="off">';
  h += '<p class="hint tight">Link notes by typing [[Page title]] in a text box or diary entry. Add #tags the same way. Backlinks and the graph update by themselves.</p>';
  if (!list.length) return h + '<p class="empty big">No notes yet.</p>';
  h += '<div class="card list" id="nlist">' + list.map(n => '<div class="nrow" data-act="note" data-id="' + esc(n.id) + '" data-q="' + esc((n.title + ' ' + n.tags.join(' ')).toLowerCase()) + '"><div class="tx"><b>' + esc(n.title) + '</b><small>' + esc(n.path || KIND[n.kind]) + '</small><div class="tgs">' + chips(n.tags, n.manual) + '</div></div><div class="lc"><span title="Links out">↗ ' + n.out.length + '</span><span title="Backlinks">↙ ' + (inCount.get(n.id) || 0) + '</span></div></div>').join('') + '</div>';
  return h;
}

function notesAfter(body) {
  const f = body.querySelector('#nfilter');
  if (!f) return;
  const apply = () => {
    noteSearch = f.value;
    const q = f.value.trim().toLowerCase();
    body.querySelectorAll('.nrow').forEach(r => { r.hidden = !!q && !r.dataset.q.includes(q); });
  };
  f.addEventListener('input', apply);
  apply();
}

function collsContaining(ref) {
  return all('coll').filter(c => (c.items || []).some(x => x.t === ref.t && x.id === ref.id));
}

async function noteSheet(id) {
  const { notes, pages } = await loadNotes();
  const n = notes.find(x => x.id === id);
  if (!n) return;
  const back = backlinksOf(notes, id);
  const ment = mentionsOf(notes, id);
  const byId = new Map(notes.map(x => [x.id, x]));
  const isPage = n.kind === 'page';
  const ref = { t: n.kind, id: n.ref };
  const colls = all('coll');
  let h = '<small class="lab">' + esc(KIND[n.kind]) + (n.path ? '  ·  ' + esc(n.path) : '') + '</small>';
  h += '<small class="lab">Tags</small><div class="tgs big">' + (n.tags.length ? n.tags.map(t => '<span class="tg' + (n.manual.includes(t) ? ' own' : ' auto') + '" data-nact="untag" data-tag="' + esc(t) + '">#' + esc(t) + (n.manual.includes(t) ? ' ×' : '') + '</span>').join('') : '<span class="muted">No tags</span>') + '</div>';
  if (isPage) h += '<div class="addtag"><input type="text" id="ntag" placeholder="Add a tag" autocomplete="off" autocapitalize="off"><button class="mini" data-nact="addtag">Add</button></div>';
  h += '<small class="lab">Links out  ·  ' + (n.out.length + n.missing.length) + '</small>';
  h += n.out.length || n.missing.length ? '<div class="lk">' + n.out.map(t => '<div class="lrow" data-nact="goto" data-id="' + esc(t) + '"><b>' + esc(byId.get(t).title) + '</b><small>' + KIND[byId.get(t).kind] + '</small></div>').join('') + n.missing.map(t => '<div class="lrow miss"><b>' + esc(t) + '</b><small>No note with this title yet</small></div>').join('') + '</div>' : '<p class="muted">None. Type [[Another title]] in this note to link.</p>';
  h += '<small class="lab">Backlinks  ·  ' + back.length + '</small>';
  h += back.length ? '<div class="lk">' + back.map(b => '<div class="lrow" data-nact="goto" data-id="' + esc(b.id) + '"><b>' + esc(b.title) + '</b><small>' + esc(b.snippet) + '</small></div>').join('') + '</div>' : '<p class="muted">Nothing links here yet.</p>';
  if (ment.length) h += '<small class="lab">Mentioned, not linked  ·  ' + ment.length + '</small><div class="lk">' + ment.map(b => '<div class="lrow" data-nact="goto" data-id="' + esc(b.id) + '"><b>' + esc(b.title) + '</b><small>' + esc(b.snippet) + '</small></div>').join('') + '</div>';
  if (n.kind === 'page' || n.kind === 'memory') {
    h += '<small class="lab">Collections</small><div class="chips">' + (colls.length ? colls.map(c => '<button type="button" data-nact="coll" data-cid="' + c.id + '" class="' + ((c.items || []).some(x => x.t === ref.t && x.id === ref.id) ? 'on' : '') + '">' + esc(c.title) + '</button>').join('') : '<span class="muted">Create a collection in Brain, Collections.</span>') + '</div>';
  }
  h += '<div class="btnrow">' + (isPage ? '<button class="wide soft" data-nact="open">Open page</button>' : n.kind === 'memory' ? '<button class="wide soft" data-nact="open">Open memory</button>' : n.kind === 'cap' ? '<button class="wide soft" data-nact="open">Open in Flow</button>' : '<button class="wide soft" data-nact="open">Open diary entry</button>') + '</div>';
  const s = showSheet(n.title, h, null, null);
  s.onclick = async e => {
    const el = e.target.closest('[data-nact]');
    if (!el) return;
    const a = el.dataset.nact;
    if (a === 'goto') { noteSheet(el.dataset.id); return; }
    if (a === 'open') {
      closeSheet();
      if (n.kind === 'page') await kit.hooks.openPage(n.ref);
      else if (n.kind === 'memory') { const m = get(n.ref); if (m) memoryForm(m); }
      else if (n.kind === 'cap') showSub('brain', 'flow');
      else showDiary(n.ref);
      return;
    }
    if (a === 'addtag' || a === 'untag') {
      const e0 = kit.hooks.ents().find(x => x.id === n.ref);
      const cur = ((e0 && e0.tags) || []).slice();
      if (a === 'addtag') {
        const t = ($('ntag').value || '').trim().replace(/^#/, '').toLowerCase();
        if (!t) return;
        if (!cur.map(x => x.toLowerCase()).includes(t)) cur.push(t);
      } else {
        const t = el.dataset.tag;
        if (!n.manual.includes(t)) { kit.hooks.toast('This tag comes from #' + t + ' in the text'); return; }
        const i = cur.findIndex(x => x.toLowerCase() === t);
        if (i >= 0) cur.splice(i, 1);
      }
      await kit.hooks.setTags(n.ref, cur);
      await noteSheet(id);
      rerender();
      return;
    }
    if (a === 'coll') {
      const c = get(el.dataset.cid);
      if (!c) return;
      const items = (c.items || []).slice();
      const i = items.findIndex(x => x.t === ref.t && x.id === ref.id);
      if (i >= 0) items.splice(i, 1); else items.push({ t: ref.t, id: ref.id });
      await put(Object.assign({}, c, { items }));
      await noteSheet(id);
    }
  };
}

async function graphPane() {
  const { notes } = await loadNotes();
  const g = graphOf(notes, graphOpts);
  const connected = new Set();
  for (const e of g.edges) { connected.add(e.a); connected.add(e.b); }
  const nodes = g.nodes.filter(n => connected.has(n.id));
  const sig = nodes.map(n => n.id).join(',') + '|' + g.edges.length;
  if (sig !== graphCache.sig) {
    layout(nodes, g.edges, 360, 440, 160);
    graphCache = { sig, nodes, edges: g.edges };
  } else {
    graphCache.edges = g.edges;
  }
  const tg = (k, l) => '<button data-act="gopt" data-k="' + k + '" class="' + (graphOpts[k] ? 'on' : '') + '">' + l + '</button>';
  let h = '<div class="chips tl">' + tg('tags', 'Tags') + tg('memories', 'Memories') + tg('diary', 'Diary') + tg('captures', 'Captures') + tg('mentions', 'Mentions') + '</div>';
  if (nodes.length < 2) return h + '<p class="empty big">The graph appears when notes link to each other with [[Title]] or share #tags. Link two notes to see it grow.</p>';
  const pos = new Map(graphCache.nodes.map(n => [n.id, n]));
  const nb = new Set();
  if (graphSel) { nb.add(graphSel); for (const e of g.edges) { if (e.a === graphSel) nb.add(e.b); if (e.b === graphSel) nb.add(e.a); } }
  let svgx = '<svg id="gsvg" viewBox="0 0 360 440"><g id="gz" transform="translate(' + gz.x + ' ' + gz.y + ') scale(' + gz.k + ')">';
  for (const e of g.edges) {
    const a = pos.get(e.a), b = pos.get(e.b);
    if (!a || !b) continue;
    const dim = graphSel && !(e.a === graphSel || e.b === graphSel);
    svgx += '<line x1="' + a.x.toFixed(1) + '" y1="' + a.y.toFixed(1) + '" x2="' + b.x.toFixed(1) + '" y2="' + b.y.toFixed(1) + '" class="ge ' + e.kind + (dim ? ' dim' : '') + '"/>';
  }
  for (const n of graphCache.nodes) {
    const r = Math.min(13, 4 + n.deg * 1.4);
    const dim = graphSel && !nb.has(n.id);
    const showLabel = n.id === graphSel || (graphSel ? nb.has(n.id) : n.deg >= 2);
    svgx += '<g class="gn ' + n.kind + (dim ? ' dim' : '') + (n.id === graphSel ? ' sel' : '') + '" data-act="gnode" data-id="' + esc(n.id) + '"><circle cx="' + n.x.toFixed(1) + '" cy="' + n.y.toFixed(1) + '" r="' + r.toFixed(1) + '"/><circle class="hit" cx="' + n.x.toFixed(1) + '" cy="' + n.y.toFixed(1) + '" r="' + Math.max(16, r + 6) + '"/>' + (showLabel ? '<text x="' + n.x.toFixed(1) + '" y="' + (n.y + r + 10).toFixed(1) + '" text-anchor="middle">' + esc(n.label.length > 22 ? n.label.slice(0, 21) + '…' : n.label) + '</text>' : '') + '</g>';
  }
  svgx += '</g></svg>';
  h += '<div class="gwrap">' + svgx + '<div class="gctl"><button data-act="gzoom" data-d="1.25" aria-label="Zoom in">+</button><button data-act="gzoom" data-d="0.8" aria-label="Zoom out">−</button><button data-act="gzoom" data-d="0" aria-label="Reset">◎</button></div></div>';
  const sel = graphSel ? pos.get(graphSel) : null;
  if (sel) h += '<div class="card ginfo"><div class="ghead"><b>' + esc(sel.label) + '</b><span class="pct">' + KIND[sel.kind] + '</span></div><small class="meta">' + sel.deg + ' connection' + (sel.deg === 1 ? '' : 's') + '</small><div class="btnrow"><button class="wide soft" data-act="gopen" data-id="' + esc(sel.id) + '">' + (sel.kind === 'tag' ? 'Show tagged notes' : 'Details and backlinks') + '</button></div></div>';
  else h += '<p class="hint tight">Tap a dot to see its connections. Drag to move, pinch or use the buttons to zoom. ' + nodes.length + ' notes and tags, ' + g.edges.length + ' links.</p>';
  return h;
}

function graphAfter(body) {
  const sv = body.querySelector('#gsvg');
  if (!sv) return;
  const ptrs = new Map();
  let startD = 0;
  let startK = 1;
  const apply = () => { const g = sv.querySelector('#gz'); if (g) g.setAttribute('transform', 'translate(' + gz.x + ' ' + gz.y + ') scale(' + gz.k + ')'); };
  const scale = () => { const r = sv.getBoundingClientRect(); return 360 / (r.width || 360); };
  sv.addEventListener('pointerdown', e => {
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    gMoved = false;
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; startD = Math.hypot(a.x - b.x, a.y - b.y); startK = gz.k; }
  });
  sv.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    if (ptrs.size === 1) {
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      if (Math.abs(dx) + Math.abs(dy) > 0) {
        if (Math.abs(e.clientX - p.x) + Math.abs(e.clientY - p.y) > 0) gMoved = gMoved || Math.hypot(dx, dy) > 2;
        const k = scale();
        gz.x += dx * k;
        gz.y += dy * k;
        p.x = e.clientX; p.y = e.clientY;
        apply();
      }
    } else if (ptrs.size === 2) {
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (startD > 0) { gz.k = Math.max(0.4, Math.min(4, startK * d / startD)); gMoved = true; apply(); }
    }
  });
  const end = e => { ptrs.delete(e.pointerId); setTimeout(() => { if (!ptrs.size) gMoved = false; }, 60); };
  sv.addEventListener('pointerup', end);
  sv.addEventListener('pointercancel', end);
}

async function tagsPane() {
  const { notes } = await loadNotes();
  const tags = allTags(notes);
  if (tagSel) {
    const list = notes.filter(n => n.tags.includes(tagSel));
    return '<button class="mini back" data-act="tagback">‹ All tags</button><h4>#' + esc(tagSel) + '  ·  ' + list.length + '</h4><div class="card list">' + list.map(n => '<div class="nrow" data-act="note" data-id="' + esc(n.id) + '"><div class="tx"><b>' + esc(n.title) + '</b><small>' + esc(n.path || KIND[n.kind]) + '</small></div></div>').join('') + '</div>';
  }
  if (!tags.length) return '<p class="empty big">Add #tags in your notes, diary entries and memories, or add tags to a note from Notes. They collect here.</p>';
  const mx = tags[0].count;
  return '<div class="tagcloud">' + tags.map(t => '<button data-act="tag" data-t="' + esc(t.tag) + '" style="font-size:' + (13 + Math.round(t.count * 6 / mx)) + 'px">#' + esc(t.tag) + '<em>' + t.count + '</em></button>').join('') + '</div>';
}

function collectionForm(c) {
  const isNew = !c;
  c = c || { kind: 'coll', title: '', items: [] };
  showSheet(isNew ? 'New collection' : 'Edit collection', '<label>Name<input type="text" name="title" value="' + esc(c.title) + '" placeholder="Thai study, Trip to Chiang Mai" autocomplete="off"></label>', async () => {
    const title = val('title');
    if (!title) { kit.hooks.toast('Give the collection a name'); return false; }
    const r = await put(Object.assign({}, c, { kind: 'coll', title }));
    if (isNew) collOpen = r.id;
    return true;
  }, isNew ? null : async () => { await remove(c.id); collOpen = ''; });
}

async function pickerSheet(c) {
  const { pages } = await loadNotes();
  const mems = all('memory');
  const has = (t, id) => (c.items || []).some(x => x.t === t && x.id === id);
  let h = '<div class="pick">' + pages.map(p => '<label class="pk"><input type="checkbox" data-t="page" data-id="' + p.id + '"' + (has('page', p.id) ? ' checked' : '') + '><span>' + esc(p.title || 'Untitled') + '<small>' + esc(p.path || '') + '</small></span></label>').join('') + mems.map(m => '<label class="pk"><input type="checkbox" data-t="memory" data-id="' + m.id + '"' + (has('memory', m.id) ? ' checked' : '') + '><span>' + esc(m.title || 'Memory') + '<small>Memory</small></span></label>').join('') + '</div>';
  showSheet('Add to ' + c.title, h, async () => {
    const items = [...$('lsheet').querySelectorAll('input[type=checkbox]:checked')].map(i => ({ t: i.dataset.t, id: i.dataset.id }));
    await put(Object.assign({}, c, { items }));
    return true;
  }, null, 'Done');
}

async function collectionsPane() {
  if (collOpen) {
    const c = get(collOpen);
    if (!c) { collOpen = ''; return collectionsPane(); }
    const { pages } = await loadNotes();
    const pm = new Map(pages.map(p => [p.id, p]));
    const rows = (c.items || []).map(x => {
      if (x.t === 'page') { const p = pm.get(x.id); return p ? { x, title: p.title || 'Untitled', sub: p.path || 'Page' } : null; }
      const m = get(x.id);
      return m ? { x, title: m.title || 'Memory', sub: 'Memory  ·  ' + dayLabel(m.date) } : null;
    }).filter(Boolean);
    return '<div class="collhead"><button class="mini back" data-act="collback">‹ Collections</button><button class="mini" data-act="collEdit">Rename or delete</button></div><h4>' + esc(c.title) + '  ·  ' + rows.length + '</h4>' + (rows.length ? '<div class="card list">' + rows.map(r => '<div class="nrow" data-act="collitem" data-t="' + r.x.t + '" data-id="' + esc(r.x.id) + '"><div class="tx"><b>' + esc(r.title) + '</b><small>' + esc(r.sub) + '</small></div></div>').join('') + '</div>' : '<p class="empty">Nothing here yet.</p>') + '<button class="wide soft" data-act="collAdd">Add notes and memories</button>';
  }
  const cs = all('coll');
  if (!cs.length) return '<p class="empty big">Collections gather related pages and memories, like a study topic or a trip. Tap the plus button to make one.</p>';
  return cs.map(c => '<div class="card coll" data-act="collopen" data-id="' + c.id + '"><div class="ghead"><b>' + esc(c.title) + '</b><span class="pct">' + (c.items || []).length + '</span></div></div>').join('');
}

export function initBrain() {
  registerPane('brain:notes', { render: notesPane, after: notesAfter });
  registerPane('brain:graph', { render: graphPane, after: graphAfter });
  registerPane('brain:tags', { render: tagsPane });
  registerPane('brain:collections', { render: collectionsPane, add: () => collectionForm(null) });
  kit.hooks.openNote = id => noteSheet(id);
  registerActs({
    note: el => noteSheet(el.dataset.id),
    gopt: el => { graphOpts[el.dataset.k] = !graphOpts[el.dataset.k]; graphSel = ''; rerender(); },
    gnode: el => { if (gMoved) return; graphSel = graphSel === el.dataset.id ? '' : el.dataset.id; rerender(); },
    gopen: el => {
      const id = el.dataset.id;
      if (id.startsWith('t:')) { tagSel = id.slice(2); showSub('brain', 'tags'); } else noteSheet(id);
    },
    gzoom: el => {
      const d = Number(el.dataset.d);
      if (d === 0) gz = { x: 0, y: 0, k: 1 }; else gz.k = Math.max(0.4, Math.min(4, gz.k * d));
      const g = document.getElementById('gz');
      if (g) g.setAttribute('transform', 'translate(' + gz.x + ' ' + gz.y + ') scale(' + gz.k + ')');
    },
    tag: el => { tagSel = el.dataset.t; rerender(); },
    tagback: () => { tagSel = ''; rerender(); },
    collopen: el => { collOpen = el.dataset.id; rerender(); },
    collback: () => { collOpen = ''; rerender(); },
    collEdit: () => collectionForm(get(collOpen)),
    collAdd: () => pickerSheet(get(collOpen)),
    collitem: async el => {
      if (el.dataset.t === 'page') await kit.hooks.openPage(el.dataset.id);
      else { const m = get(el.dataset.id); if (m) memoryForm(m); }
    }
  });
}

import { all, get, put, remove, ymd, addDays, dayLabel, diaryOf, saveDiary } from './life.js';
import { kit, $, esc, svg, showSheet, closeSheet, val } from './lifekit.js';
import { registerPane, registerActs, rerender } from './lifeui.js';

const STAGES = [['capture', 'Captured'], ['organized', 'Organized'], ['distilled', 'Distilled'], ['expressed', 'Expressed']];
const ORDER = { capture: 0, organized: 1, distilled: 2, expressed: 3 };
const STEPS = [['capture', 'Capture'], ['organize', 'Organize'], ['distill', 'Distill'], ['express', 'Express']];
const NEXT = { capture: 'Organize', organized: 'Distill', distilled: 'Express', expressed: 'View' };
const STEP_OF = { capture: 'organize', organized: 'distill', distilled: 'express', expressed: 'express' };
let stage = 'capture';

function domainOf(u) {
  try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; }
}

function parseTags(s) {
  return [...new Set(String(s || '').split(/[\s,]+/).map(x => x.replace(/^#+/, '').trim().toLowerCase()).filter(Boolean))];
}

function titleOf(c) {
  const t = (c.text || '').replace(/\s+/g, ' ').trim();
  if (t) return t.length > 90 ? t.slice(0, 90) + '…' : t;
  if (c.url) return domainOf(c.url) || c.url;
  return 'Untitled capture';
}

function ageDays(c, today) {
  const d = (c.created || '').slice(0, 10);
  if (!d) return 0;
  return Math.round((new Date(today + 'T12:00:00') - new Date(d + 'T12:00:00')) / 86400000);
}

function capRow(c, today) {
  const bits = [];
  if (c.url) bits.push(domainOf(c.url) || 'link');
  else if (c.source) bits.push(c.source);
  bits.push(dayLabel((c.created || today).slice(0, 10), today));
  if (c.coll) { const k = get(c.coll); if (k) bits.push(k.title); }
  return '<div class="crow" data-act="cstep" data-id="' + c.id + '"><div class="tx"><b>' + esc(titleOf(c)) + '</b><small>' + esc(bits.join('  ·  ')) + '</small>' + ((c.tags || []).length ? '<div class="tgs">' + c.tags.slice(0, 4).map(t => '<span class="tg">#' + esc(t) + '</span>').join('') + '</div>' : '') + '</div><span class="next">' + NEXT[c.status || 'capture'] + '</span></div>';
}

function flowPane() {
  const today = ymd();
  const list = all('cap').filter(c => !c.archived);
  const count = k => list.filter(c => (c.status || 'capture') === k).length;
  let h = '<div class="card capbox"><textarea id="cin" rows="3" placeholder="Capture something useful or interesting: an idea, a quote, a link"></textarea><div class="caprow"><button class="mini" data-act="cpaste">Paste</button><button class="primary mini" data-act="cadd">Capture</button></div></div>';
  h += '<div class="stages">' + STAGES.map((s, i) => '<button data-act="cstage" data-s="' + s[0] + '" class="' + (stage === s[0] ? 'on' : '') + '"><b>' + count(s[0]) + '</b><small>' + s[1] + '</small></button>').join('') + '</div>';
  const old = list.filter(c => (c.status || 'capture') === 'capture' && ageDays(c, today) >= 7).length;
  if (old && stage === 'capture') h += '<p class="hint tight">' + old + ' capture' + (old > 1 ? 's have' : ' has') + ' been waiting a week or more. Give each a tag so you can find it again.</p>';
  const items = list.filter(c => (c.status || 'capture') === stage).sort((a, b) => (b.created || '').localeCompare(a.created || ''));
  if (!items.length) {
    const msg = { capture: 'Nothing waiting. Capture first, sort it out later.', organized: 'Organized items wait here until you put them in your own words.', distilled: 'Distilled items wait here until you use them in something of your own.', expressed: 'Things you have turned into something of your own appear here.' };
    h += '<p class="empty big">' + msg[stage] + '</p>';
  } else h += '<div class="card list">' + items.map(c => capRow(c, today)).join('') + '</div>';
  const arch = all('cap').filter(c => c.archived).length;
  if (arch) h += '<p class="hint tight">' + arch + ' archived. <button class="mini" data-act="cunarch">Restore all</button></p>';
  h += '<details class="card fold"><summary>How the flow works</summary><div class="how"><p><b>Capture</b> anything useful or interesting in seconds.</p><p><b>Organize</b> it with tags, a collection and a related note so you can find it.</p><p><b>Distill</b> the important ideas and write a summary in your own words.</p><p><b>Express</b> what you learned by turning it into a note, a diary entry or a message.</p></div></details>';
  return h;
}

function collOptions(sel) {
  return '<option value="">No collection</option>' + all('coll').map(c => '<option value="' + c.id + '"' + (c.id === sel ? ' selected' : '') + '>' + esc(c.title) + '</option>').join('');
}

function pageOptions(sel) {
  const pages = kit.hooks.ents().filter(e => e.type === 'page').sort((a, b) => a.name.localeCompare(b.name));
  return '<option value="">No related note</option>' + pages.map(p => '<option value="' + p.id + '"' + (p.id === sel ? ' selected' : '') + '>' + esc(p.name) + '</option>').join('');
}

function field(name) {
  const el = $('lsheet').querySelector('[name="' + name + '"]');
  return el ? el.value : null;
}

function collect(d, step) {
  if (step === 'capture') {
    d.text = (field('text') || '').trim();
    d.url = (field('url') || '').trim();
    d.source = (field('source') || '').trim();
  } else if (step === 'organize') {
    d.tags = parseTags(field('tags'));
    d.coll = field('coll') || '';
    d.link = field('link') || '';
    d.archived = field('arch') === '1';
  } else if (step === 'distill') {
    d.summary = (field('summary') || '').trim();
    d.ideas = (field('ideas') || '').split('\n').map(x => x.trim()).filter(Boolean);
    d.why = (field('why') || '').trim();
  } else if (step === 'express') {
    d.output = (field('output') || '').trim();
    d.outTitle = (field('otitle') || '').trim();
  }
  return d;
}

function draftOutput(d) {
  const parts = [];
  if (d.summary) parts.push(d.summary);
  if (d.ideas && d.ideas.length) parts.push(d.ideas.map(x => '- ' + x).join('\n'));
  if (d.why) parts.push('Why it matters: ' + d.why);
  return parts.join('\n\n');
}

function stepBar(step) {
  return '<div class="chips steps">' + STEPS.map((s, i) => '<button type="button" data-step="' + s[0] + '" class="' + (step === s[0] ? 'on' : '') + '">' + (i + 1) + ' ' + s[1] + '</button>').join('') + '</div>';
}

function stepBody(d, step) {
  if (step === 'capture') return '<label>What did you find<textarea name="text" rows="6" placeholder="An idea, a quote, something you read or heard">' + esc(d.text || '') + '</textarea></label><label>Link<input type="text" name="url" inputmode="url" value="' + esc(d.url || '') + '" placeholder="https://" autocomplete="off"></label><label>Where from<input type="text" name="source" value="' + esc(d.source || '') + '" placeholder="Book, podcast, person" autocomplete="off"></label>';
  if (step === 'organize') return '<div class="orig">' + esc(titleOf(d)) + '</div><label>Tags<input type="text" name="tags" value="' + esc((d.tags || []).map(t => '#' + t).join(' ')) + '" placeholder="#thai #idea #health" autocomplete="off"></label><label>Collection<select name="coll">' + collOptions(d.coll) + '</select></label><label>Related note<select name="link">' + pageOptions(d.link) + '</select></label><label>Status<select name="arch"><option value="">Active</option><option value="1"' + (d.archived ? ' selected' : '') + '>Archived</option></select></label>';
  if (step === 'distill') return '<details class="orig"><summary>Original</summary><p>' + esc(d.text || d.url || '') + '</p></details><label>In your own words<textarea name="summary" rows="5" placeholder="Explain it as if to a friend, without copying">' + esc(d.summary || '') + '</textarea></label><label>Key ideas, one per line<textarea name="ideas" rows="4" placeholder="The two or three ideas worth keeping">' + esc((d.ideas || []).join('\n')) + '</textarea></label><label>Why it matters to you<input type="text" name="why" value="' + esc(d.why || '') + '" placeholder="Optional" autocomplete="off"></label>';
  const out = d.output || draftOutput(d);
  return '<label>Title<input type="text" name="otitle" value="' + esc(d.outTitle || (d.ideas && d.ideas[0]) || (d.summary || '').slice(0, 50) || '') + '" placeholder="What you are creating" autocomplete="off"></label><label>What you will create<textarea name="output" rows="8" placeholder="Write it up, teach it, plan with it">' + esc(out) + '</textarea></label><div class="xrow"><button type="button" class="mini" id="xPage">Create note page</button><button type="button" class="mini" id="xDiary">Add to today diary</button><button type="button" class="mini" id="xCopy">Copy</button></div>' + (d.page ? '<small class="meta">A note page was created from this.</small>' : '');
}

function applyStatus(d, step) {
  const need = { capture: 'capture', organize: 'organized', distill: 'distilled', express: 'expressed' }[step];
  if (ORDER[need] > ORDER[d.status || 'capture']) d.status = need;
}

export function capSheet(rec, step, fresh) {
  const isNew = !rec || !!fresh;
  let d = rec ? Object.assign({}, rec) : { kind: 'cap', text: '', url: '', source: '', status: 'capture', tags: [], coll: '', link: '', summary: '', ideas: [], created: new Date().toISOString() };
  step = step || 'capture';
  const html = stepBar(step) + stepBody(d, step);
  const label = { capture: 'Save', organize: 'Save', distill: 'Save', express: 'Mark expressed' }[step];
  showSheet(isNew ? 'New capture' : STEPS.find(s => s[0] === step)[1], html, async () => {
    collect(d, step);
    if (step === 'capture' && !d.text && !d.url) { kit.hooks.toast('Add something to capture'); return false; }
    if (step === 'distill' && !d.summary) { kit.hooks.toast('Write a short summary in your own words'); return false; }
    if (step === 'express' && !d.output) { kit.hooks.toast('Write what you will create'); return false; }
    if (step === 'capture' && /^https?:\/\/\S+$/.test(d.text) && !d.url) { d.url = d.text; d.text = ''; }
    applyStatus(d, step);
    await put(d);
    if (step === 'express') stage = 'expressed';
    else if (isNew) stage = 'capture';
    return true;
  }, isNew ? null : async () => { await remove(d.id); }, label);
  $('lsheet').querySelectorAll('.steps button').forEach(b => b.onclick = () => {
    collect(d, step);
    if (b.dataset.step === step) return;
    capSheet(d, b.dataset.step, isNew && !d.id);
  });
  if (step === 'express') wireExpress(d);
}

function wireExpress(d) {
  const run = async (fn) => { collect(d, 'express'); if (!d.output) { kit.hooks.toast('Write what you will create'); return; } await fn(); };
  $('xCopy').onclick = () => run(async () => {
    try { await navigator.clipboard.writeText(d.output); kit.hooks.toast('Copied'); } catch (e) { kit.hooks.toast('Could not copy'); }
  });
  $('xDiary').onclick = () => run(async () => {
    const today = ymd();
    const cur = (diaryOf(today) || {}).text || '';
    await saveDiary(today, { text: (cur ? cur.replace(/\s+$/, '') + '\n\n' : '') + d.output });
    kit.hooks.toast('Added to today');
  });
  $('xPage').onclick = () => run(async () => {
    const title = d.outTitle || (d.ideas && d.ideas[0]) || d.summary.slice(0, 50) || 'Idea';
    let body = d.output;
    if (d.link) { const e = kit.hooks.ents().find(x => x.id === d.link); if (e) body += '\n\nRelated: [[' + e.name + ']]'; }
    if (d.url) body += '\n\nSource: ' + d.url;
    else if (d.source) body += '\n\nSource: ' + d.source;
    if ((d.tags || []).length) body += '\n\n' + d.tags.map(t => '#' + t).join(' ');
    const id = await kit.hooks.createPage(title, body);
    if (!id) { kit.hooks.toast('Could not create the page'); return; }
    d.page = id;
    if (d.coll) { const k = get(d.coll); if (k) await put(Object.assign({}, k, { items: (k.items || []).concat([{ t: 'page', id }]) })); }
    applyStatus(d, 'express');
    if (d.id) await put(d);
    kit.hooks.toast('Note page created in Second Brain');
  });
}

export function initFlow() {
  registerPane('brain:flow', { render: flowPane, add: () => capSheet(null, 'capture') });
  registerActs({
    cstage: el => { stage = el.dataset.s; rerender(); },
    cadd: async () => {
      const ta = $('cin');
      const t = ta ? ta.value.trim() : '';
      if (!t) { kit.hooks.toast('Type or paste something first'); return; }
      const isUrl = /^https?:\/\/\S+$/.test(t);
      await put({ kind: 'cap', text: isUrl ? '' : t, url: isUrl ? t : '', source: '', status: 'capture', tags: [], coll: '', link: '', summary: '', ideas: [], created: new Date().toISOString() });
      stage = 'capture';
      kit.hooks.toast('Captured');
    },
    cpaste: async () => {
      try {
        const t = await navigator.clipboard.readText();
        if (t && $('cin')) $('cin').value = t;
        else kit.hooks.toast('Clipboard is empty');
      } catch (e) { kit.hooks.toast('Allow paste, or long-press the box and paste'); }
    },
    cstep: el => {
      const c = get(el.dataset.id);
      if (c) capSheet(c, STEP_OF[c.status || 'capture']);
    },
    cunarch: async () => {
      for (const c of all('cap').filter(x => x.archived)) await put(Object.assign({}, c, { archived: false }));
    }
  });
}

const TABLE_SEP = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const LIST_ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const HR = /^ {0,3}([-*_])( *\1){2,} *$/;
const FENCE = /^\s*(`{3,}|~{3,})\s*([^`\s]*)/;

export function splitFrontmatter(text) {
  const t = String(text || '').replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  if (!t.startsWith('---\n')) return { meta: '', body: t };
  const m = /\n(---|\.\.\.)[ \t]*(\n|$)/.exec(t.slice(3));
  if (!m) return { meta: '', body: t };
  const end = 3 + m.index + m[0].length;
  return { meta: t.slice(4, 3 + m.index), body: t.slice(end) };
}

export function splitRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells = [];
  let cur = '';
  let tick = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\' && s[i + 1] === '|') { cur += '|'; i++; continue; }
    if (c === '`') tick = !tick;
    if (c === '|' && !tick) { cells.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  cells.push(cur.trim());
  return cells;
}

const INLINE_SRC = /`([^`\n]+)`|!\[\[([^\]\n]+)\]\]|\[\[([^\]\n]+)\]\]|!\[([^\]\n]*)\]\((<[^>\n]+>|[^)\s]+)(?:\s+"[^"\n]*")?\)|\[([^\]\n]+)\]\((<[^>\n]+>|[^)\s]+)(?:\s+"[^"\n]*")?\)|\*\*\*(.+?)\*\*\*|\*\*(.+?)\*\*|__(.+?)__|~~(.+?)~~|==(.+?)==|\*(?!\s)([^*\n]+?)\*|_(?!\s)([^_\n]+?)_|(https?:\/\/[^\s<>)\]]+)|#([A-Za-zÀ-￿_][\w\/À-￿-]*)/g;

function clean(u) {
  return u.startsWith('<') && u.endsWith('>') ? u.slice(1, -1) : u;
}

export function inline(src) {
  const out = [];
  const s = String(src);
  let pos = 0;
  const text = v => {
    if (!v) return;
    const last = out[out.length - 1];
    if (last && last.t === 'text') last.v += v;
    else out.push({ t: 'text', v });
  };
  const INLINE = new RegExp(INLINE_SRC.source, 'g');
  let m;
  while ((m = INLINE.exec(s))) {
    const prev = m.index > 0 ? s[m.index - 1] : '';
    if ((m[14] !== undefined && /\w/.test(prev)) || (m[14] !== undefined && /\w/.test(s[m.index + m[0].length] || '')) || (m[16] !== undefined && prev && !/\s|[(\[{]/.test(prev))) {
      text(s.slice(pos, m.index + 1));
      pos = m.index + 1;
      INLINE.lastIndex = pos;
      continue;
    }
    text(s.slice(pos, m.index));
    pos = m.index + m[0].length;
    if (m[1] !== undefined) out.push({ t: 'code', v: m[1] });
    else if (m[2] !== undefined) {
      const [target, size] = m[2].split('|');
      out.push({ t: 'embed', target: target.trim(), size: (size || '').trim() });
    } else if (m[3] !== undefined) {
      const parts = m[3].split('|');
      const target = parts[0].trim();
      const alias = parts.length > 1 ? parts.slice(1).join('|').trim() : '';
      out.push({ t: 'wl', target, label: alias || target.replace(/#\^?/, ' > ').replace(/\^.*$/, '').trim() });
    } else if (m[5] !== undefined) out.push({ t: 'img', alt: m[4], url: clean(m[5]) });
    else if (m[7] !== undefined) out.push({ t: 'a', url: clean(m[7]), kids: inline(m[6]) });
    else if (m[8] !== undefined) out.push({ t: 'b', kids: [{ t: 'i', kids: inline(m[8]) }] });
    else if (m[9] !== undefined) out.push({ t: 'b', kids: inline(m[9]) });
    else if (m[10] !== undefined) out.push({ t: 'b', kids: inline(m[10]) });
    else if (m[11] !== undefined) out.push({ t: 's', kids: inline(m[11]) });
    else if (m[12] !== undefined) out.push({ t: 'mark', kids: inline(m[12]) });
    else if (m[13] !== undefined) out.push({ t: 'i', kids: inline(m[13]) });
    else if (m[14] !== undefined) out.push({ t: 'i', kids: inline(m[14]) });
    else if (m[15] !== undefined) {
      const u = m[15].replace(/[.,;:!?]+$/, '');
      out.push({ t: 'a', url: u, kids: [{ t: 'text', v: u }] });
      pos -= m[15].length - u.length;
      INLINE.lastIndex = pos;
    } else if (m[16] !== undefined) out.push({ t: 'tag', v: m[16] });
  }
  text(s.slice(pos));
  return out;
}

function startsBlock(l) {
  return FENCE.test(l) || /^ {0,3}#{1,6}\s/.test(l) || /^\s*>/.test(l) || LIST_ITEM.test(l) || HR.test(l) || /^\s*\$\$/.test(l);
}

function buildList(items) {
  const root = { items: [] };
  const stack = [{ indent: -1, node: root }];
  for (const it of items) {
    while (stack.length > 1 && it.indent <= stack[stack.length - 1].indent) stack.pop();
    const parent = stack[stack.length - 1].node;
    const holder = parent === root ? root : parent;
    let list;
    if (holder === root) list = root.list || (root.list = { t: 'list', ordered: it.ordered, start: it.num, items: [] });
    else list = holder.sub || (holder.sub = { t: 'list', ordered: it.ordered, start: it.num, items: [] });
    const node = { kids: inline(it.text), task: it.task, checked: it.checked, sub: null };
    list.items.push(node);
    stack.push({ indent: it.indent, node });
  }
  return root.list;
}

export function blocks(text) {
  const lines = String(text).replace(/%%[\s\S]*?%%/g, '').split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    const f = FENCE.exec(l);
    if (f) {
      const mark = f[1];
      const code = [];
      i++;
      while (i < lines.length && !new RegExp('^\\s*' + mark[0] + '{' + mark.length + ',}\\s*$').test(lines[i])) code.push(lines[i++]);
      i++;
      out.push({ t: 'code', lang: f[2] || '', v: code.join('\n') });
      continue;
    }
    if (/^\s*\$\$/.test(l)) {
      const buf = [l.replace(/^\s*\$\$/, '')];
      let one = /\$\$\s*$/.test(buf[0]) && buf[0].trim().length > 0;
      i++;
      while (!one && i < lines.length) {
        if (/\$\$\s*$/.test(lines[i])) { buf.push(lines[i].replace(/\$\$\s*$/, '')); i++; break; }
        buf.push(lines[i++]);
      }
      out.push({ t: 'code', lang: 'math', v: buf.join('\n').replace(/\$\$\s*$/, '').trim() });
      continue;
    }
    const h = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l);
    if (h) { out.push({ t: 'h', level: h[1].length, kids: inline(h[2]), text: h[2] }); i++; continue; }
    if (HR.test(l)) { out.push({ t: 'hr' }); i++; continue; }
    if (l.includes('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1]) && lines[i + 1].includes('-') && (lines[i + 1].includes('|') || splitRow(l).length > 1)) {
      const head = splitRow(l);
      const seps = splitRow(lines[i + 1]);
      const align = head.map((_, k) => {
        const s = seps[k] || '';
        return s.startsWith(':') && s.endsWith(':') ? 'center' : s.endsWith(':') ? 'right' : s.startsWith(':') ? 'left' : '';
      });
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        const r = splitRow(lines[i]);
        while (r.length < head.length) r.push('');
        rows.push(r.slice(0, head.length).map(c => inline(c)));
        i++;
      }
      out.push({ t: 'table', align, head: head.map(c => inline(c)), rows });
      continue;
    }
    if (/^\s*>/.test(l)) {
      const q = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*> ?/, ''));
      const c = /^\[!([\w-]+)\]([+-]?)\s*(.*)$/.exec(q[0]);
      if (c) out.push({ t: 'callout', kind: c[1].toLowerCase(), title: c[3] || '', fold: c[2], kids: blocks(q.slice(1).join('\n')) });
      else out.push({ t: 'quote', kids: blocks(q.join('\n')) });
      continue;
    }
    const li = LIST_ITEM.exec(l);
    if (li) {
      const items = [];
      while (i < lines.length) {
        const m = LIST_ITEM.exec(lines[i]);
        if (m && !HR.test(lines[i]) && !(items.length && m[1].replace(/\t/g, '    ').length <= items[0].indent && /\d/.test(m[2][0]) !== items[0].ordered)) {
          const tk = /^\[( |x|X)\]\s+(.*)$/.exec(m[3]);
          items.push({ indent: m[1].replace(/\t/g, '    ').length, ordered: /\d/.test(m[2][0]), num: parseInt(m[2], 10) || 1, text: tk ? tk[2] : m[3], task: !!tk, checked: !!tk && tk[1] !== ' ' });
          i++;
        } else if (lines[i].trim() && /^\s+\S/.test(lines[i]) && items.length) {
          items[items.length - 1].text += '\n' + lines[i].trim();
          i++;
        } else if (!lines[i].trim() && i + 1 < lines.length && LIST_ITEM.test(lines[i + 1])) i++;
        else break;
      }
      out.push(buildList(items));
      continue;
    }
    const para = [l];
    i++;
    while (i < lines.length && lines[i].trim() && !startsBlock(lines[i]) && !(lines[i].includes('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1]) && lines[i + 1].includes('-'))) para.push(lines[i++]);
    out.push({ t: 'p', kids: inline(para.join('\n').replace(/ {2,}\n/g, '\n')) });
  }
  return out;
}

export function parse(text) {
  const fm = splitFrontmatter(text);
  return { meta: fm.meta, blocks: blocks(fm.body) };
}

export function plain(nodes) {
  let s = '';
  for (const n of nodes || []) {
    if (n.t === 'text' || n.t === 'code') s += n.v;
    else if (n.t === 'wl') s += n.label;
    else if (n.kids) s += plain(n.kids);
  }
  return s;
}

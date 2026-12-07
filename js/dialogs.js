let layer = null;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function open(title, sub, build) {
  return new Promise(resolve => {
    if (layer) layer.remove();
    const root = el('div', 'dlg');
    const card = el('div', 'dcard');
    card.appendChild(el('div', 'dgrab'));
    if (title) card.appendChild(el('div', 'dtitle', title));
    if (sub) card.appendChild(el('div', 'dsub', sub));
    let done = false;
    const finish = v => {
      if (done) return;
      done = true;
      root.remove();
      if (layer === root) layer = null;
      resolve(v);
    };
    build(card, finish);
    root.appendChild(card);
    root.addEventListener('pointerdown', ev => { if (ev.target === root) finish(null); });
    document.body.appendChild(root);
    layer = root;
  });
}

export function pick(title, items, sub) {
  return open(title, sub, (card, finish) => {
    for (const it of items) {
      if (it.sep) { card.appendChild(el('div', 'dsep')); continue; }
      const b = el('button', 'ditem' + (it.danger ? ' bad' : ''));
      if (it.icon) b.appendChild(el('span', 'dico', it.icon));
      const t = el('span', 'dlab', it.label);
      b.appendChild(t);
      if (it.note) b.appendChild(el('small', 'dnote', it.note));
      b.addEventListener('click', () => finish(it.value));
      card.appendChild(b);
    }
  });
}

export function ask(title, value, opts) {
  const o = opts || {};
  return open(title, o.hint, (card, finish) => {
    const inp = o.multiline ? el('textarea', 'dinput') : el('input', 'dinput');
    if (!o.multiline) { inp.type = 'text'; inp.enterKeyHint = 'done'; }
    inp.value = value || '';
    inp.autocapitalize = 'sentences';
    card.appendChild(inp);
    const row = el('div', 'drow');
    const no = el('button', 'dno', 'Cancel');
    const ok = el('button', 'dok', o.ok || 'Save');
    const submit = () => {
      const v = inp.value;
      if (!o.empty && !v.trim()) return;
      finish(o.multiline ? v : v.trim());
    };
    no.addEventListener('click', () => finish(null));
    ok.addEventListener('click', submit);
    inp.addEventListener('keydown', ev => { if (ev.key === 'Enter' && !o.multiline) { ev.preventDefault(); submit(); } });
    row.append(no, ok);
    card.appendChild(row);
    setTimeout(() => { inp.focus(); inp.select(); }, 60);
  });
}

export function sure(title, text, okLabel) {
  return open(title, text, (card, finish) => {
    const row = el('div', 'drow');
    const no = el('button', 'dno', 'Cancel');
    const ok = el('button', 'dok bad', okLabel || 'Delete');
    no.addEventListener('click', () => finish(false));
    ok.addEventListener('click', () => finish(true));
    row.append(no, ok);
    card.appendChild(row);
  }).then(v => v === true);
}

export function palette(title, colors, current) {
  return open(title, '', (card, finish) => {
    const w = el('div', 'dsw');
    for (const c of colors) {
      const b = el('button', c === current ? 'on' : '');
      b.style.background = c;
      b.setAttribute('aria-label', c);
      b.addEventListener('click', () => finish(c));
      w.appendChild(b);
    }
    card.appendChild(w);
  });
}

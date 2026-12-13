import { deriveKey, seal, open, sha256Hex, toB64, randomId } from './crypto.js';
import { initLife, lifeRecs, mergeLife, replaceLife } from './life.js';

const CHECK = 'inkloom-ok';
const ORDER = { nb: 0, sec: 1, page: 2 };

export function nowIso() {
  return new Date().toISOString();
}

export function strip(e) {
  return {
    id: e.id,
    type: e.type,
    parent: e.parent || '',
    name: e.name || '',
    color: e.color || '',
    group: e.group || '',
    order: e.order || 0,
    level: e.level || 0,
    tags: e.tags || [],
    modified: e.modified,
    dev: e.dev || ''
  };
}

function metaOf(e) {
  return [e.type, e.parent || '', e.name || '', e.color || '', e.group || '', e.order || 0, e.level || 0, (e.tags || []).join(',')].join('|');
}

function flatDoc(d) {
  return d ? Object.assign({}, d, { Zoom: 0, PanX: 0, PanY: 0 }) : null;
}

async function printOf(e, s, store) {
  const meta = metaOf(e);
  if (e.type !== 'page') {
    let changed;
    if (!s) changed = true;
    else if (s.meta !== undefined) changed = s.meta !== meta;
    else changed = s.h !== await sha256Hex(meta);
    return { meta, dh: '', rev: '', metaChanged: changed, docChanged: false };
  }
  const rev = (await store.docRev(e.id)) || 'r0';
  if (s && s.meta !== undefined && s.rev && s.rev === rev && s.dh !== undefined) {
    return { meta, dh: s.dh, rev, metaChanged: s.meta !== meta, docChanged: false };
  }
  const body = JSON.stringify(flatDoc(await store.docGet(e.id)));
  const dh = await sha256Hex(body);
  if (!s) return { meta, dh, rev, metaChanged: true, docChanged: true };
  if (s.meta === undefined) {
    const same = s.h === await sha256Hex(meta + '|' + body);
    return { meta, dh, rev, metaChanged: !same, docChanged: !same };
  }
  return { meta, dh, rev, metaChanged: s.meta !== meta, docChanged: s.dh !== dh };
}

function pickMeta(x) {
  return { name: x.name, color: x.color, group: x.group, order: x.order, level: x.level, tags: x.tags };
}

export async function pendingCount(store) {
  const ents = await store.entsAll();
  const state = (await store.kvGet('sync')) || { ents: {} };
  const S = state.ents || {};
  const ids = new Set();
  let n = 0;
  for (const e of ents) {
    ids.add(e.id);
    const s = S[e.id];
    if (!s) { n++; continue; }
    if (s.meta !== undefined && s.meta !== metaOf(e)) { n++; continue; }
    if (e.type === 'page' && s.rev && s.rev !== ((await store.docRev(e.id)) || 'r0')) n++;
  }
  for (const id of Object.keys(S)) if (!ids.has(id)) n++;
  return n;
}

async function getKey(drive, files, pass, store) {
  let salt;
  if (files['salt.bin']) salt = await drive.get(files['salt.bin'].id);
  else {
    salt = crypto.getRandomValues(new Uint8Array(16));
    files['salt.bin'] = { id: await drive.create('salt.bin', salt) };
  }
  const saltB64 = toB64(salt);
  const cached = await store.kvGet('key');
  if (cached && cached.salt === saltB64 && !pass) return cached.key;
  if (!pass) {
    const e = new Error('Enter your sync passphrase');
    e.code = 'pass';
    throw e;
  }
  const key = await deriveKey(pass, salt);
  if (files['check.enc']) {
    let ok = false;
    try { ok = (await open(key, await drive.get(files['check.enc'].id))) === CHECK; } catch (e) { ok = false; }
    if (!ok) {
      const e = new Error('Wrong passphrase');
      e.code = 'pass';
      throw e;
    }
  } else {
    files['check.enc'] = { id: await drive.create('check.enc', await seal(key, CHECK)) };
  }
  await store.kvSet('key', { salt: saltB64, key });
  return key;
}

export async function runSync({ drive, store, pass }) {
  const files = await drive.list();
  const key = await getKey(drive, files, pass, store);
  let remote = [];
  if (files['manifest.enc']) {
    const m = JSON.parse(await open(key, await drive.get(files['manifest.enc'].id)));
    remote = m.ents || [];
  }
  const rmap = new Map(remote.map(e => [e.id, e]));
  const local = await store.entsAll();
  const lmap = new Map(local.map(e => [e.id, e]));
  const state = (await store.kvGet('sync')) || { ents: {} };
  const S = state.ents;
  const stats = { up: 0, down: 0, removed: 0, conflicts: 0, skipped: 0, changedPages: [], removedPages: [] };
  let manifestDirty = false;

  const putFile = async (name, bytes) => {
    drive.lastModified = '';
    if (files[name]) await drive.update(files[name].id, bytes);
    else files[name] = { id: await drive.create(name, bytes) };
    files[name].modifiedTime = drive.lastModified || '';
    return files[name].modifiedTime;
  };

  const remoteDocChanged = (R, s) => {
    const f = files['p-' + R.id + '.enc'];
    return !!f && (!s || !s.fmod || !f.modifiedTime || s.fmod !== f.modifiedTime);
  };

  const pushUp = async (L, fp) => {
    L.modified = nowIso();
    L.dev = 'pwa';
    await store.entPut(L);
    let fmod = (S[L.id] && S[L.id].fmod) || '';
    if (L.type === 'page') {
      const name = 'p-' + L.id + '.enc';
      if (fp.docChanged || !files[name]) {
        const d = await store.docGet(L.id);
        fmod = await putFile(name, await seal(key, JSON.stringify(d || {})));
        stats.up++;
      } else stats.skipped++;
    } else stats.up++;
    rmap.set(L.id, strip(L));
    S[L.id] = { rmod: L.modified, type: L.type, meta: fp.meta, dh: fp.dh, rev: fp.rev, fmod };
    manifestDirty = true;
  };

  const pullDown = async R => {
    const s = S[R.id];
    let fmod = (s && s.fmod) || '';
    if (R.type === 'page') {
      const f = files['p-' + R.id + '.enc'];
      const have = await store.docHas(R.id);
      if (f && (!have || remoteDocChanged(R, s))) {
        const doc = JSON.parse(await open(key, await drive.get(f.id)));
        await store.docPut(R.id, doc);
        stats.changedPages.push(R.id);
        fmod = f.modifiedTime || '';
      } else if (!f && !have) return;
      else stats.skipped++;
    }
    const L = strip(R);
    await store.entPut(L);
    lmap.set(L.id, L);
    const fp = await printOf(L, null, store);
    S[R.id] = { rmod: R.modified, type: R.type, meta: fp.meta, dh: fp.dh, rev: fp.rev, fmod };
    stats.down++;
  };

  const conflictCopy = async (L, doc) => {
    const id = randomId(10);
    const c = strip(L);
    c.id = id;
    c.name = (L.name || 'Page') + ' (conflict copy)';
    c.order = (L.order || 0) + 0.5;
    c.modified = nowIso();
    c.dev = 'pwa';
    await store.docPut(id, doc || {});
    await store.entPut(c);
    lmap.set(id, c);
    stats.conflicts++;
  };

  const deleteLocal = async L => {
    await store.entDel(L.id);
    if (L.type === 'page') {
      await store.docDel(L.id);
      stats.removedPages.push(L.id);
    }
    lmap.delete(L.id);
    delete S[L.id];
    stats.removed++;
  };

  const markRemoteDeleted = async R => {
    const t = Object.assign({}, R, { deleted: true, modified: nowIso() });
    rmap.set(R.id, t);
    const name = 'p-' + R.id + '.enc';
    if (files[name]) {
      try { await drive.remove(files[name].id); } catch (e) { }
      delete files[name];
    }
    delete S[R.id];
    manifestDirty = true;
  };

  const mergePage = async (L, R, s, fp) => {
    const rdc = remoteDocChanged(R, s);
    const localWins = (L.modified || '') >= (R.modified || '');
    const remoteMeta = s && s.meta !== undefined ? metaOf(R) !== s.meta : true;
    const metaWins = fp.metaChanged && !remoteMeta ? true : !fp.metaChanged && remoteMeta ? false : localWins;
    if (fp.docChanged && rdc) {
      const localDoc = await store.docGet(L.id);
      const f = files['p-' + R.id + '.enc'];
      const remoteDoc = f ? JSON.parse(await open(key, await drive.get(f.id))) : null;
      const rh = remoteDoc ? await sha256Hex(JSON.stringify(flatDoc(remoteDoc))) : null;
      if (rh && s && s.dh && rh === s.dh) {
        await pushUp(L, fp);
      } else if (rh && rh === fp.dh) {
        if (localWins) await pushUp(L, fp);
        else await pullDown(R);
      } else if (localWins) {
        if (remoteDoc) await conflictCopy(L, remoteDoc);
        await pushUp(L, fp);
      } else {
        await conflictCopy(L, localDoc);
        await pullDown(R);
      }
      return;
    }
    if (rdc) {
      const mine = pickMeta(L);
      await pullDown(R);
      if (metaWins) {
        const merged = Object.assign({}, lmap.get(L.id), mine);
        await pushUp(merged, await printOf(merged, S[L.id], store));
      }
      return;
    }
    if (fp.docChanged) {
      if (metaWins) await pushUp(L, fp);
      else {
        const merged = Object.assign({}, L, pickMeta(R));
        await pushUp(merged, Object.assign({}, fp, { meta: metaOf(merged) }));
      }
      return;
    }
    if (metaWins) await pushUp(L, fp);
    else await pullDown(R);
  };

  const ids = new Set([...rmap.keys(), ...lmap.keys(), ...Object.keys(S)]);
  const list = [...ids].map(id => {
    const e = lmap.get(id) || rmap.get(id) || S[id];
    return { id, rank: ORDER[e.type] ?? 3 };
  }).sort((a, b) => a.rank - b.rank);

  for (const { id } of list) {
    const L = lmap.get(id);
    const R = rmap.get(id);
    const s = S[id];
    const live = R && !R.deleted;
    const fp = L ? await printOf(L, s, store) : null;
    const localChanged = L ? !s || fp.metaChanged || fp.docChanged : false;
    const remoteChanged = R ? !s || s.rmod !== R.modified : false;

    if (L && live) {
      if (!localChanged && !remoteChanged) {
        if (s) { s.meta = fp.meta; s.dh = fp.dh; s.rev = fp.rev; }
        continue;
      }
      if (localChanged && !remoteChanged) await pushUp(L, fp);
      else if (!localChanged && remoteChanged) await pullDown(R);
      else if (L.type !== 'page') {
        if ((L.modified || '') >= (R.modified || '')) await pushUp(L, fp);
        else await pullDown(R);
      } else await mergePage(L, R, s, fp);
    } else if (L && R && R.deleted) {
      if (localChanged) await pushUp(L, fp);
      else await deleteLocal(L);
    } else if (L && !R) {
      await pushUp(L, fp);
    } else if (!L && live) {
      if (s && !remoteChanged) await markRemoteDeleted(R);
      else await pullDown(R);
    } else {
      delete S[id];
    }
  }

  if (manifestDirty || !files['manifest.enc']) {
    const body = JSON.stringify({ v: 1, ents: [...rmap.values()] });
    await putFile('manifest.enc', await seal(key, body));
  }
  try {
    await initLife();
    const lf = files['life.enc'];
    const lhash = await sha256Hex(JSON.stringify(lifeRecs()));
    const ls = state.life || {};
    const skip = !!(lf && lf.modifiedTime && ls.fmod === lf.modifiedTime && ls.lh === lhash);
    if (skip) stats.lifeSkipped = true;
    else {
      const remoteLife = lf ? JSON.parse(await open(key, await drive.get(lf.id))).recs || {} : {};
      const res = mergeLife(lifeRecs(), remoteLife);
      if (res.toLocal) { await replaceLife(res.merged); stats.life = true; }
      let lfmod = lf ? lf.modifiedTime || '' : '';
      if (res.toRemote || !lf) lfmod = await putFile('life.enc', await seal(key, JSON.stringify({ v: 1, recs: res.merged })));
      let gotPhoto = false;
      const live = new Set();
      for (const r of Object.values(res.merged)) {
        if (r.kind !== 'memory' || r.del || !r.photo) continue;
        const name = 'ph-' + r.photo + '.enc';
        live.add(name);
        const has = await store.docHas('ph-' + r.photo);
        const rem = files[name];
        if (has && !rem) {
          const loc = await store.docGet('ph-' + r.photo);
          if (loc && loc.data) await putFile(name, await seal(key, JSON.stringify({ d: loc.data })));
        } else if (!has && rem) {
          const t = JSON.parse(await open(key, await drive.get(rem.id)));
          await store.docPut('ph-' + r.photo, { data: t.d });
          gotPhoto = true;
          stats.photos = (stats.photos || 0) + 1;
        }
      }
      for (const name of Object.keys(files)) {
        if (/^ph-.+\.enc$/.test(name) && !live.has(name)) {
          try { await drive.remove(files[name].id); } catch (e) { }
          delete files[name];
        }
      }
      if (gotPhoto) await replaceLife(res.merged);
      state.life = { fmod: lfmod, lh: await sha256Hex(JSON.stringify(lifeRecs())) };
    }
  } catch (e) {
    if (e && (e.code === 'auth' || e.code === 'net')) throw e;
    stats.lifeError = String(e && e.message || e);
  }
  state.ents = S;
  state.last = nowIso();
  state.lastStats = { up: stats.up, down: stats.down, removed: stats.removed, conflicts: stats.conflicts, skipped: stats.skipped, at: state.last };
  await store.kvSet('sync', state);
  return stats;
}

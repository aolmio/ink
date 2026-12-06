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

async function hashOf(e, store) {
  const meta = [e.type, e.parent || '', e.name || '', e.color || '', e.group || '', e.order || 0, e.level || 0, (e.tags || []).join(',')].join('|');
  if (e.type === 'page') {
    const d = await store.docGet(e.id);
    const flat = d ? Object.assign({}, d, { Zoom: 0, PanX: 0, PanY: 0 }) : null;
    return sha256Hex(meta + '|' + JSON.stringify(flat));
  }
  return sha256Hex(meta);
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
  const stats = { up: 0, down: 0, removed: 0, conflicts: 0, changedPages: [], removedPages: [] };
  let manifestDirty = false;

  const putFile = async (name, bytes) => {
    if (files[name]) await drive.update(files[name].id, bytes);
    else files[name] = { id: await drive.create(name, bytes) };
  };

  const pushUp = async (L, lh) => {
    L.modified = nowIso();
    L.dev = 'pwa';
    await store.entPut(L);
    if (L.type === 'page') {
      const d = await store.docGet(L.id);
      await putFile('p-' + L.id + '.enc', await seal(key, JSON.stringify(d || {})));
    }
    rmap.set(L.id, strip(L));
    S[L.id] = { h: lh, rmod: L.modified, type: L.type };
    manifestDirty = true;
    stats.up++;
  };

  const pullDown = async R => {
    if (R.type === 'page') {
      const f = files['p-' + R.id + '.enc'];
      if (!f) return;
      const doc = JSON.parse(await open(key, await drive.get(f.id)));
      await store.docPut(R.id, doc);
      stats.changedPages.push(R.id);
    }
    const L = strip(R);
    await store.entPut(L);
    lmap.set(L.id, L);
    S[R.id] = { h: await hashOf(L, store), rmod: R.modified, type: R.type };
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
    const lh = L ? await hashOf(L, store) : null;
    const localChanged = L ? !s || s.h !== lh : false;
    const remoteChanged = R ? !s || s.rmod !== R.modified : false;

    if (L && live) {
      if (!localChanged && !remoteChanged) continue;
      if (localChanged && !remoteChanged) await pushUp(L, lh);
      else if (!localChanged && remoteChanged) await pullDown(R);
      else if (L.type !== 'page') {
        if ((L.modified || '') >= (R.modified || '')) await pushUp(L, lh);
        else await pullDown(R);
      } else {
        const localDoc = await store.docGet(L.id);
        if ((L.modified || '') >= (R.modified || '')) {
          const f = files['p-' + R.id + '.enc'];
          const remoteDoc = f ? JSON.parse(await open(key, await drive.get(f.id))) : null;
          if (remoteDoc) await conflictCopy(L, remoteDoc);
          await pushUp(L, lh);
        } else {
          await conflictCopy(L, localDoc);
          await pullDown(R);
        }
      }
    } else if (L && R && R.deleted) {
      if (localChanged) await pushUp(L, lh);
      else await deleteLocal(L);
    } else if (L && !R) {
      await pushUp(L, lh);
    } else if (!L && live) {
      if (s && !remoteChanged) await markRemoteDeleted(R);
      else await pullDown(R);
    } else if (!L && R && R.deleted) {
      delete S[id];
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
    const remoteLife = lf ? JSON.parse(await open(key, await drive.get(lf.id))).recs || {} : {};
    const res = mergeLife(lifeRecs(), remoteLife);
    if (res.toLocal) { await replaceLife(res.merged); stats.life = true; }
    if (res.toRemote || !lf) await putFile('life.enc', await seal(key, JSON.stringify({ v: 1, recs: res.merged })));
    let gotPhoto = false;
    const live = new Set();
    for (const r of Object.values(res.merged)) {
      if (r.kind !== 'memory' || r.del || !r.photo) continue;
      const name = 'ph-' + r.photo + '.enc';
      live.add(name);
      const local = await store.docGet('ph-' + r.photo);
      const remote = files[name];
      if (local && local.data && !remote) await putFile(name, await seal(key, JSON.stringify({ d: local.data })));
      else if (!local && remote) {
        const t = JSON.parse(await open(key, await drive.get(remote.id)));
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
  } catch (e) {
    if (e && (e.code === 'auth' || e.code === 'net')) throw e;
    stats.lifeError = String(e && e.message || e);
  }
  state.ents = S;
  state.last = nowIso();
  await store.kvSet('sync', state);
  return stats;
}

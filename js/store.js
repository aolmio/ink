const DB_NAME = 'inkloom';
let dbp = null;

function db() {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore('kv');
        d.createObjectStore('ents', { keyPath: 'id' });
        d.createObjectStore('docs');
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }
  return dbp;
}

function run(name, mode, fn) {
  return db().then(d => new Promise((resolve, reject) => {
    const t = d.transaction(name, mode);
    const req = fn(t.objectStore(name));
    t.oncomplete = () => resolve(req ? req.result : undefined);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}

export const store = {
  kvGet: k => run('kv', 'readonly', s => s.get(k)),
  kvSet: (k, v) => run('kv', 'readwrite', s => s.put(v, k)),
  kvDel: k => run('kv', 'readwrite', s => s.delete(k)),
  entsAll: () => run('ents', 'readonly', s => s.getAll()),
  entPut: e => run('ents', 'readwrite', s => s.put(e)),
  entDel: id => run('ents', 'readwrite', s => s.delete(id)),
  docGet: id => run('docs', 'readonly', s => s.get(id)),
  docPut: (id, d) => run('docs', 'readwrite', s => s.put(d, id)),
  docDel: id => run('docs', 'readwrite', s => s.delete(id))
};

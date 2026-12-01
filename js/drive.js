const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';

export class Drive {
  constructor(getToken) {
    this.getToken = getToken;
  }

  async call(url, init = {}) {
    const token = await this.getToken();
    const headers = Object.assign({}, init.headers || {}, { Authorization: 'Bearer ' + token });
    const r = await fetch(url, Object.assign({}, init, { headers }));
    if (r.status === 401) {
      const e = new Error('Sign-in expired');
      e.code = 'auth';
      throw e;
    }
    if (!r.ok) throw new Error('Drive error ' + r.status + ' ' + (await r.text()).slice(0, 200));
    return r;
  }

  async list() {
    const files = {};
    let page = '';
    do {
      const q = '?spaces=appDataFolder&pageSize=1000&fields=nextPageToken,files(id,name,modifiedTime)' + (page ? '&pageToken=' + encodeURIComponent(page) : '');
      const j = await (await this.call(API + '/files' + q)).json();
      for (const f of j.files || []) files[f.name] = { id: f.id, modifiedTime: f.modifiedTime };
      page = j.nextPageToken || '';
    } while (page);
    return files;
  }

  async get(id) {
    const r = await this.call(API + '/files/' + id + '?alt=media');
    return new Uint8Array(await r.arrayBuffer());
  }

  async create(name, bytes) {
    const boundary = 'inkloom' + Math.random().toString(36).slice(2);
    const meta = JSON.stringify({ name, parents: ['appDataFolder'] });
    const body = new Blob([
      '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + meta + '\r\n',
      '--' + boundary + '\r\nContent-Type: application/octet-stream\r\n\r\n',
      bytes,
      '\r\n--' + boundary + '--'
    ]);
    const r = await this.call(UPLOAD + '/files?uploadType=multipart&fields=id', {
      method: 'POST',
      headers: { 'Content-Type': 'multipart/related; boundary=' + boundary },
      body
    });
    return (await r.json()).id;
  }

  async update(id, bytes) {
    await this.call(UPLOAD + '/files/' + id + '?uploadType=media', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: new Blob([bytes])
    });
  }

  async remove(id) {
    await this.call(API + '/files/' + id, { method: 'DELETE' });
  }
}

import { dropToken } from './auth.js';

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';

export class Drive {
  constructor(getToken) {
    this.getToken = getToken;
  }

  async call(url, init = {}) {
    let r;
    for (let round = 0; round < 2; round++) {
      const token = await this.getToken();
      const headers = Object.assign({}, init.headers || {}, { Authorization: 'Bearer ' + token });
      try {
        r = await fetch(url, Object.assign({}, init, { headers }));
      } catch (err) {
        const e = new Error('No connection to Google Drive. Will retry later.');
        e.code = 'net';
        throw e;
      }
      if (r.status === 401 && round === 0) {
        dropToken();
        continue;
      }
      break;
    }
    if (r.status === 401) {
      const e = new Error('Google rejected the sign-in. Tap Sign out in Settings, then sign in again and allow the Google Drive permission.');
      e.code = 'auth';
      throw e;
    }
    if (!r.ok) {
      const txt = (await r.text()).slice(0, 300);
      let msg = 'Google Drive error ' + r.status + '. ' + txt;
      if (r.status === 403 && txt.includes('accessNotConfigured')) msg = 'Google Drive API is not switched on in your Google Cloud project. Enable it under APIs & Services > Library.';
      else if (r.status === 403) msg = 'Google refused access (403). Sign out, then sign in again and allow the Google Drive permission.';
      throw new Error(msg);
    }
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
    const r = await this.call(UPLOAD + '/files?uploadType=multipart&fields=id,modifiedTime', {
      method: 'POST',
      headers: { 'Content-Type': 'multipart/related; boundary=' + boundary },
      body
    });
    const j = await r.json();
    this.lastModified = j.modifiedTime || '';
    return j.id;
  }

  async update(id, bytes) {
    const r = await this.call(UPLOAD + '/files/' + id + '?uploadType=media&fields=modifiedTime', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: new Blob([bytes])
    });
    let t = '';
    try { t = (await r.json()).modifiedTime || ''; } catch (e) { t = ''; }
    this.lastModified = t;
  }

  async remove(id) {
    await this.call(API + '/files/' + id, { method: 'DELETE' });
  }
}

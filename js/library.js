// ============================================================
//  MY REVISION LIBRARY – IndexedDB on the teacher's device
//  (original files, extracted content, question bank, games,
//   session plan, edits, reports). When Firebase is configured,
//   a text-only copy is also kept in the teacher's private cloud
//   area so it appears on her other devices. Original files stay
//   local because Firebase Cloud Storage needs the paid Blaze plan.
// ============================================================
const DB_NAME = 'reviewplay-library', VERSION = 1;
let dbp = null;
function open() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, VERSION);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('revisions')) d.createObjectStore('revisions', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('files')) d.createObjectStore('files', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('sessions')) d.createObjectStore('sessions', { keyPath: 'sid' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(store, mode, fn) {
  const d = await open();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const s = t.objectStore(store);
    let out;
    Promise.resolve(fn(s)).then(v => (out = v));
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
  });
}
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

let cloud = null; // { db, uid }
export function useCloud(db, uid) { cloud = db && db.mode === 'firebase' ? { db, uid } : null; }

function slim(rev) {
  // cloud copy: everything except the binary original files and very long raw text
  const c = JSON.parse(JSON.stringify(rev));
  if (c.extracted && c.extracted.text && c.extracted.text.length > 150000) c.extracted.text = c.extracted.text.slice(0, 150000);
  delete c.analysis;
  return c;
}

export const Library = {
  async list() {
    const local = await tx('revisions', 'readonly', s => req(s.getAll()));
    if (cloud) {
      try {
        const remote = (await cloud.db.get(`teachers/${cloud.uid}/library`)) || {};
        for (const r of Object.values(remote)) {
          const l = local.find(x => x.id === r.id);
          if (!l || (r.updatedAt || 0) > (l.updatedAt || 0)) { await this.put(r, { skipCloud: true }); if (l) Object.assign(l, r); else local.push(r); }
        }
      } catch (e) { console.warn('cloud library unavailable', e); }
    }
    return local.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  },
  async get(id) { return tx('revisions', 'readonly', s => req(s.get(id))); },
  async put(rev, { skipCloud } = {}) {
    rev.updatedAt = Date.now();
    await tx('revisions', 'readwrite', s => req(s.put(rev)));
    if (cloud && !skipCloud) cloud.db.set(`teachers/${cloud.uid}/library/${rev.id}`, slim(rev)).catch(e => console.warn('cloud save failed', e));
    return rev;
  },
  async remove(id) {
    const rev = await this.get(id);
    await tx('revisions', 'readwrite', s => req(s.delete(id)));
    if (rev && rev.files) for (const f of rev.files) await tx('files', 'readwrite', s => req(s.delete(f.id)));
    if (cloud) await cloud.db.remove(`teachers/${cloud.uid}/library/${id}`).catch(() => {});
  },
  async putFile(id, file) { await tx('files', 'readwrite', s => req(s.put({ id, name: file.name, type: file.type, size: file.size, blob: file }))); },
  async getFile(id) { return tx('files', 'readonly', s => req(s.get(id))); },
  async saveSession(rec) { await tx('sessions', 'readwrite', s => req(s.put(rec))); },
  async sessions() { return tx('sessions', 'readonly', s => req(s.getAll())); },
  async removeSession(sid) { await tx('sessions', 'readwrite', s => req(s.delete(sid))); },
  async usage() { try { const e = await navigator.storage.estimate(); return e; } catch { return null; } },
  async exportAll() {
    const revs = await tx('revisions', 'readonly', s => req(s.getAll()));
    return JSON.stringify({ app: 'ReviewPlay', version: 1, exportedAt: Date.now(), revisions: revs }, null, 1);
  },
  async importAll(json) {
    const data = JSON.parse(json);
    if (!data || !Array.isArray(data.revisions)) throw new Error('Not a ReviewPlay library backup file.');
    for (const r of data.revisions) await this.put(r);
    return data.revisions.length;
  },
};

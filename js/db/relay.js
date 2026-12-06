// TEST-RELAY adapter. Talks to tools/relay-server.mjs (a tiny free Node server)
// over HTTP + Server-Sent Events. It exists so the whole platform can be tested
// with several completely separate browsers without a Firebase project, and it
// uses exactly the same interface as the Firebase adapter.
import { TS, getAt, setAt, updateOps, Listeners } from './tree.js';

function uidFor(role) {
  const k = 'rp-uid-' + role;
  let u = sessionStorage.getItem(k);
  if (!u) { u = role[0] + Math.random().toString(36).slice(2, 10); sessionStorage.setItem(k, u); }
  return u;
}

export function createRelayDB(base = '/__relay') {
  let tree = {};
  const listeners = new Listeners(() => tree);
  const cid = Math.random().toString(36).slice(2);
  let es = null, user = null, connected = false;
  const connCbs = new Set(), authCbs = new Set();
  let disconnectOps = [];
  let readyResolve; const ready = new Promise(r => (readyResolve = r));

  async function post(url, body) {
    const r = await fetch(base + url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ cid, uid: user && user.uid, ...body }) });
    if (!r.ok) { const t = await r.text(); const err = new Error(t || ('HTTP ' + r.status)); err.status = r.status; throw err; }
    return r.json();
  }
  function connect() {
    if (es) es.close();
    es = new EventSource(base + '/stream?cid=' + cid + '&uid=' + encodeURIComponent((user && user.uid) || ''));
    es.addEventListener('snapshot', e => {
      tree = JSON.parse(e.data) || {};
      listeners.notify(null);
      connected = true; connCbs.forEach(c => c(true));
      if (disconnectOps.length) post('/ondisconnect', { ops: disconnectOps }).catch(() => {});
      readyResolve();
    });
    es.addEventListener('patch', e => {
      const ops = JSON.parse(e.data);
      for (const [p, v] of ops) setAt(tree, p, v);
      listeners.notify(ops.map(o => o[0]));
    });
    es.onerror = () => { if (connected) { connected = false; connCbs.forEach(c => c(false)); } };
  }
  async function write(ops, extra = {}) {
    await ready;
    return post('/write', { ops, ...extra });
  }

  return {
    mode: 'relay', TS, teacherAuthRequired: false,
    async init() { if (typeof window !== 'undefined') window.__relayTree = () => tree; },
    onAuth(cb) { authCbs.add(cb); cb(user); return () => authCbs.delete(cb); },
    async teacherSignIn() { user = { uid: 'relay-teacher', email: 'teacher@test', anonymous: false }; connect(); await ready; authCbs.forEach(c => c(user)); return user; },
    async teacherSignUp() { return this.teacherSignIn(); },
    async resetPassword() {},
    async signOut() { user = null; authCbs.forEach(c => c(user)); },
    async studentSignIn() { user = { uid: uidFor('student'), anonymous: true }; connect(); await ready; return user.uid; },
    currentUser() { return user; },
    async get(path) { await ready; const v = getAt(tree, path); return v == null ? null : JSON.parse(JSON.stringify(v)); },
    async set(path, v) { await write([[path, v]]); },
    async update(path, obj) { await write(updateOps(path, obj)); },
    async remove(path) { await write([[path, null]]); },
    async create(path, v) {
      try { await write([[path, v]], { ifAbsent: true }); return true; }
      catch (e) { if (e.status === 409 || e.status === 403) return false; throw e; }
    },
    on(path, cb) { return listeners.add(path, cb); },
    onDisconnect(path, obj) { disconnectOps.push(...updateOps(path, obj)); post('/ondisconnect', { ops: disconnectOps }).catch(() => {}); },
    onConnection(cb) { connCbs.add(cb); cb(connected); return () => connCbs.delete(cb); },
  };
}

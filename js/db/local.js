// DEMO MODE adapter – no internet backend needed.
// Data lives in this browser's localStorage and is shared between tabs on the
// same computer through the 'storage' event. Good for trying ReviewPlay out;
// students at home need Firebase mode.
import { TS, getAt, setAt, resolveTS, updateOps, Listeners } from './tree.js';

const KEY = 'reviewplay-demo-db';

function uidFor(role) {
  const k = 'rp-uid-' + role;
  let u = sessionStorage.getItem(k);
  if (!u) { u = role[0] + Math.random().toString(36).slice(2, 10); sessionStorage.setItem(k, u); }
  return u;
}

export function createLocalDB() {
  let tree = {};
  const load = () => { try { tree = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { tree = {}; } };
  load();
  const listeners = new Listeners(() => tree);
  const disconnectOps = [];
  let user = null;
  const authCbs = new Set();

  function persist(paths) {
    try { localStorage.setItem(KEY, JSON.stringify(tree)); } catch (e) { console.warn('Demo storage full', e); }
    listeners.notify(paths);
  }
  function apply(ops) {
    const now = Date.now();
    for (const [p, v] of ops) setAt(tree, p, resolveTS(v, now));
    persist(ops.map(o => o[0]));
  }
  window.addEventListener('storage', e => { if (e.key === KEY) { load(); listeners.notify(null); } });
  window.addEventListener('pagehide', () => { if (disconnectOps.length) { load(); apply(disconnectOps); } });

  return {
    mode: 'local', TS, teacherAuthRequired: false,
    async init() {},
    onAuth(cb) { authCbs.add(cb); cb(user); return () => authCbs.delete(cb); },
    async teacherSignIn() { user = { uid: 'demo-teacher', email: 'demo@reviewplay', anonymous: false }; authCbs.forEach(c => c(user)); return user; },
    async teacherSignUp() { return this.teacherSignIn(); },
    async resetPassword() {},
    async signOut() { user = null; authCbs.forEach(c => c(user)); },
    async studentSignIn() { user = { uid: uidFor('student'), anonymous: true }; return user.uid; },
    currentUser() { return user; },
    async get(path) { load(); const v = getAt(tree, path); return v == null ? null : JSON.parse(JSON.stringify(v)); },
    async set(path, v) { load(); apply([[path, v]]); },
    async update(path, obj) { load(); apply(updateOps(path, obj)); },
    async remove(path) { load(); apply([[path, null]]); },
    async create(path, v) { load(); if (getAt(tree, path) != null) return false; apply([[path, v]]); return true; },
    on(path, cb) { return listeners.add(path, cb); },
    onDisconnect(path, obj) { disconnectOps.push(...updateOps(path, obj)); },
    onConnection(cb) { cb(true); return () => {}; },
  };
}

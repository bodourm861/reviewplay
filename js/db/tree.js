// Small in-memory JSON tree used by the demo and test-relay adapters.
// Mirrors the semantics of Firebase Realtime Database: setting null removes,
// empty objects disappear, paths are slash separated.

export const TS = { '.sv': 'timestamp' };

export function split(path) {
  return String(path || '').split('/').filter(Boolean);
}

export function getAt(tree, path) {
  let node = tree;
  for (const k of split(path)) {
    if (node == null || typeof node !== 'object') return null;
    node = node[k];
  }
  return node === undefined ? null : node;
}

export function resolveTS(v, now = Date.now()) {
  if (v && typeof v === 'object') {
    if (v['.sv'] === 'timestamp') return now;
    const out = Array.isArray(v) ? [] : {};
    for (const k of Object.keys(v)) {
      const r = resolveTS(v[k], now);
      if (r !== null && r !== undefined) out[k] = r;
    }
    return out;
  }
  return v;
}

function isEmpty(o) {
  return o == null || (typeof o === 'object' && Object.keys(o).length === 0);
}

export function setAt(tree, path, value) {
  const keys = split(path);
  if (!keys.length) return value == null ? {} : value;
  const stack = [];
  let node = tree;
  for (let i = 0; i < keys.length - 1; i++) {
    const k = keys[i];
    if (node[k] == null || typeof node[k] !== 'object') node[k] = {};
    stack.push([node, k]);
    node = node[k];
  }
  const last = keys[keys.length - 1];
  if (value == null || isEmpty(value)) delete node[last];
  else node[last] = JSON.parse(JSON.stringify(value));
  // prune empty parents
  for (let i = stack.length - 1; i >= 0; i--) {
    const [parent, k] = stack[i];
    if (isEmpty(parent[k])) delete parent[k];
    else break;
  }
  return tree;
}

export function overlaps(a, b) {
  const A = split(a), B = split(b);
  const n = Math.min(A.length, B.length);
  for (let i = 0; i < n; i++) if (A[i] !== B[i]) return false;
  return true;
}

// Expands a Firebase-style multi-path update into [path, value] ops.
export function updateOps(base, obj) {
  return Object.keys(obj).map(k => [split(base).concat(split(k)).join('/'), obj[k]]);
}

export class Listeners {
  constructor(getTree) { this.getTree = getTree; this.list = new Set(); }
  add(path, cb) {
    const l = { path, cb, last: undefined };
    this.list.add(l);
    this.fire(l);
    return () => this.list.delete(l);
  }
  fire(l) {
    const v = getAt(this.getTree(), l.path);
    const s = JSON.stringify(v);
    if (s === l.last) return;
    l.last = s;
    try { l.cb(v == null ? null : JSON.parse(s)); } catch (e) { console.error(e); }
  }
  notify(paths) {
    for (const l of [...this.list]) {
      if (!paths || paths.some(p => overlaps(p, l.path))) this.fire(l);
    }
  }
}

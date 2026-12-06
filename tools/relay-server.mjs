#!/usr/bin/env node
// ReviewPlay TEST RELAY SERVER (free, no dependencies – plain Node.js)
//
//   node tools/relay-server.mjs [port]
//
// Serves the website AND a tiny real-time database over HTTP + Server-Sent
// Events. Use it to test ReviewPlay with several separate browsers on one
// computer or a school network before (or without) setting up Firebase.
// It mirrors the important Firebase security rules:
//   * students may only write their own player record and their own answer
//   * an answer can be written once, only while the teacher has answering open
//     for exactly that question, and never while the session is paused
// Data is kept in memory only (restarting the server clears it).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getAt, setAt, resolveTS, split } from '../js/db/tree.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.argv[2] || process.env.PORT || 8080);
const tree = {};
const clients = new Map();        // cid -> res
const onDisc = new Map();         // cid -> ops
const log = [];

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.pdf': 'application/pdf', '.docx': 'application/octet-stream', '.pptx': 'application/octet-stream' };

// ---- read rules (mirror database.rules.json): students only receive what they may read
const PUBLIC = new Set(['meta', 'state', 'item', 'reveal', 'hint', 'board']);
function allow(uid, k) {
  if (isTeacher(uid)) return 'yes';
  if (!uid) return 'no';
  if (k.length === 0) return 'partial';
  if (k[0] !== 'sessions') return 'no';
  if (k.length <= 2) return 'partial';
  if (PUBLIC.has(k[2])) return 'yes';
  if (k[2] === 'players' || k[2] === 'scores') return k.length === 3 ? 'partial' : (k[3] === uid ? 'yes' : 'no');
  if (k[2] === 'answers' || k[2] === 'results') return k.length <= 4 ? 'partial' : (k[4] === uid ? 'yes' : 'no');
  return 'no';
}
function filterValue(uid, k, v) {
  const a = allow(uid, k);
  if (a === 'yes') return v;
  if (a === 'no') return undefined;
  if (v == null) return null;
  if (typeof v !== 'object') return undefined;
  const out = {};
  for (const key of Object.keys(v)) { const f = filterValue(uid, k.concat(key), v[key]); if (f !== undefined && f !== null) out[key] = f; }
  return Object.keys(out).length ? out : undefined;
}
function broadcast(ops) {
  for (const c of clients.values()) {
    const mine = [];
    for (const [p, v] of ops) { const f = filterValue(c.uid, split(p), v); if (f !== undefined) mine.push([p, f]); }
    if (mine.length) c.res.write(`event: patch\ndata: ${JSON.stringify(mine)}\n\n`);
  }
}
function apply(ops) {
  const now = Date.now();
  const resolved = ops.map(([p, v]) => [p, resolveTS(v, now)]);
  for (const [p, v] of resolved) setAt(tree, p, v);
  broadcast(resolved.map(([p]) => [p, getAt(tree, p)]));
}

// --- rule emulation -------------------------------------------------------
function isTeacher(uid) { return uid === 'relay-teacher'; }
function checkWrite(uid, ops, ifAbsent) {
  for (const [p] of ops) {
    const k = split(p);
    if (isTeacher(uid)) continue;
    // students
    if (k[0] !== 'sessions' || k.length < 4) return 'students may only write inside a session';
    const sid = k[1];
    if (k[2] === 'players' && k[3] === uid) continue;
    if (k[2] === 'answers' && k.length === 5 && k[4] === uid) {
      const st = getAt(tree, `sessions/${sid}/state`) || {};
      if (st.phase !== 'playing' || st.paused) return 'session not running';
      if (st.accepting !== true) return 'answers are locked';
      if (st.itemKey !== k[3]) return 'not the current question';
      if (getAt(tree, p) != null) return 'already answered';
      continue;
    }
    return `permission denied for ${p}`;
  }
  if (ifAbsent && ops.some(([p]) => getAt(tree, p) != null)) return 'exists';
  return null;
}

function body(req) {
  return new Promise((res, rej) => {
    let s = ''; req.on('data', c => (s += c)); req.on('end', () => { try { res(JSON.parse(s || '{}')); } catch (e) { rej(e); } });
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/__relay/ping') { res.end('reviewplay-relay'); return; }
  if (url.pathname === '/__relay/stream') {
    const cid = url.searchParams.get('cid');
    const uid = url.searchParams.get('uid') || '';
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
    res.write(`event: snapshot\ndata: ${JSON.stringify(filterValue(uid, [], tree) || {})}\n\n`);
    const client = { res, uid };
    clients.set(cid, client);
    const ka = setInterval(() => res.write(': ka\n\n'), 15000);
    req.on('close', () => {
      clearInterval(ka);
      if (clients.get(cid) === client) {
        clients.delete(cid);
        const ops = onDisc.get(cid);
        if (ops && ops.length) apply(ops);
      }
    });
    return;
  }
  if (url.pathname === '/__relay/write' && req.method === 'POST') {
    try {
      const b = await body(req);
      const err = checkWrite(b.uid, b.ops || [], b.ifAbsent);
      log.push({ t: Date.now(), uid: b.uid, ops: (b.ops || []).map(o => o[0]), err });
      if (err) { res.writeHead(err === 'exists' || err === 'already answered' ? 409 : 403); res.end(err); return; }
      apply(b.ops || []);
      res.end('{"ok":true}');
    } catch (e) { res.writeHead(400); res.end(String(e)); }
    return;
  }
  if (url.pathname === '/__relay/ondisconnect' && req.method === 'POST') {
    const b = await body(req);
    const err = checkWrite(b.uid, b.ops || []);
    if (!err) onDisc.set(b.cid, b.ops || []);
    res.end('{"ok":true}');
    return;
  }
  if (url.pathname === '/__relay/dump') { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ tree, log: log.slice(-200) })); return; }

  // static files
  let p = decodeURIComponent(url.pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(root, path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
  if (!file.startsWith(root)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(data);
  });
});

server.listen(port, () => console.log(`ReviewPlay test relay: http://localhost:${port}/  (teacher: /teacher.html)`));

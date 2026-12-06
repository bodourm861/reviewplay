// ============================================================
//  STUDENT REVISION ROOM
//  Join by link -> type a name -> waiting room -> teacher-paced play.
//  Students can ONLY: write their name and submit an answer for the
//  question the teacher has opened. Everything else is read-only.
// ============================================================
import { getDB } from './db/index.js';
import { h, esc, toast, confettiBurst, fmtDate } from './util.js';
import { t, setLang, getLang } from './i18n.js';
import { renderItem, renderScene, gameIntro, MASCOT } from './render.js';
import { BADGES } from './host.js';
import { GAMES } from './games.js';

const app = document.getElementById('app');
const params = new URLSearchParams(location.search);
const sid = (params.get('s') || '').replace(/[^a-z0-9]/gi, '');
let db, uid, meta = null, state = {}, item = null, reveal = null, hint = null, board = {}, myScore = {}, myAnswer = null, myResult = null, connected = true, me = null;
const subs = {};
let lastSig = '', celebratedKey = '', muted = localStorage.getItem('rp-mute') === '1';

// ---------- tiny free sound effects (Web Audio, no files) -----------------
let ac = null;
function beep(notes) {
  if (muted) return;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    let tm = ac.currentTime;
    for (const [f, d] of notes) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; o.type = 'triangle'; g.gain.setValueAtTime(.18, tm); g.gain.exponentialRampToValueAtTime(.001, tm + d); o.connect(g).connect(ac.destination); o.start(tm); o.stop(tm + d); tm += d * .8; }
  } catch {}
}
const SFX = { good: () => beep([[660, .12], [880, .12], [1320, .25]]), soft: () => beep([[440, .15], [392, .2]]), next: () => beep([[523, .1], [784, .15]]), join: () => beep([[523, .1], [659, .1], [784, .2]]) };

function shell(content) {
  app.innerHTML = '';
  const top = h('header.s-top',
    h('div.brand', h('span.logo', '🎮'), h('b', 'ReviewPlay')),
    h('div.grow'),
    me ? h('div.me', h('span.chip', '👤 ', me.name), teamChip(), h('span.chip.sun', '⭐ ', String(myScore.points || 0))) : '',
    h('button.iconbtn', { title: 'Sound', onclick: () => { muted = !muted; localStorage.setItem('rp-mute', muted ? '1' : '0'); render(true); } }, muted ? '🔇' : '🔊'),
    h('button.btn.tiny.ghost', { onclick: () => { setLang(getLang() === 'en' ? 'ar' : 'en'); render(true); } }, t('lang')),
    h('span.conn' + (connected ? '.on' : '.off'), { title: connected ? t('online') : t('offline') }));
  app.append(top);
  if (!connected) app.append(h('div.offline-bar', '📡 ' + t('offline')));
  app.append(h('main.s-main', content));
}
function teamChip() {
  if (!me || !me.team || !meta || !meta.teams || !meta.teams[me.team]) return '';
  const tm = meta.teams[me.team];
  return h('span.chip', { style: { background: tm.color, color: '#fff' } }, tm.icon + ' ' + tm.name);
}

async function boot() {
  if (!sid) { shell(h('div.center-card', h('div', { html: MASCOT }), h('h2', t('badLink')))); return; }
  shell(h('div.center-card', h('div.loader'), h('p', t('joining'))));
  try {
    db = await getDB();
    uid = await db.studentSignIn();
  } catch (e) { shell(h('div.center-card', h('h2', '⚠️'), h('p', e.message))); return; }
  db.on(`sessions/${sid}/meta`, v => { meta = v; if (!v) render(true); else render(); });
  db.onConnection(c => { connected = c; if (c && me) db.update(`sessions/${sid}/players/${uid}`, { online: true, lastSeen: db.TS }).catch(() => {}); render(true); });
  // already joined in this tab? (refresh / reconnection)
  const savedName = sessionStorage.getItem('rp-name-' + sid);
  const existing = await db.get(`sessions/${sid}/players/${uid}`).catch(() => null);
  if (existing && existing.name) { await enter(existing.name, true); return; }
  if (savedName && meta && meta.open) { await enter(savedName, true); return; }
  showJoin();
}

function showJoin(err) {
  if (meta === null) { shell(h('div.center-card', h('div', { html: MASCOT }), h('h2', t('badLink')))); return; }
  if (meta && meta.open === false) { shell(h('div.center-card', h('div', { html: MASCOT }), h('h2', t('sessionClosed')))); return; }
  const inp = h('input.name-in', { type: 'text', maxlength: 20, placeholder: t('yourName'), autocomplete: 'off', autocapitalize: 'words', dir: 'auto', 'aria-label': t('yourName') });
  const go = h('button.btn.big.good', '🚀 ' + t('join'));
  const submit = async () => {
    const name = inp.value.trim().replace(/\s+/g, ' ');
    if (!name || name.length > 20) { inp.focus(); toast(t('nameTaken'), 'bad'); return; }
    go.disabled = true; go.textContent = t('joining');
    try { await enter(name); } catch (e) { go.disabled = false; go.textContent = '🚀 ' + t('join'); toast(e.message, 'bad'); }
  };
  go.onclick = submit;
  inp.onkeydown = e => { if (e.key === 'Enter') submit(); };
  shell(h('div.join-card',
    h('div', { html: MASCOT }),
    h('div.kicker', t('joinTitle')),
    h('h1', meta ? meta.title : 'ReviewPlay'),
    inp, go, err ? h('p.err', err) : ''));
  setTimeout(() => inp.focus(), 50);
}

async function enter(name, rejoin) {
  await db.update(`sessions/${sid}/players/${uid}`, rejoin ? { name, online: true, lastSeen: db.TS } : { name, online: true, joinedAt: db.TS, lastSeen: db.TS });
  sessionStorage.setItem('rp-name-' + sid, name);
  db.onDisconnect(`sessions/${sid}/players/${uid}`, { online: false, lastSeen: db.TS });
  me = { name };
  if (!rejoin) SFX.join();
  const base = `sessions/${sid}`;
  subs.me = db.on(`${base}/players/${uid}`, v => { if (v) me = v; else if (me) { me = null; sessionStorage.removeItem('rp-name-' + sid); showJoin(); return; } render(); });
  subs.state = db.on(`${base}/state`, v => { const prevKey = state.itemKey, prevG = state.g; state = v || {}; if (state.itemKey !== prevKey) watchItemKey(); if (prevG !== state.g || prevKey !== state.itemKey) SFX.next(); render(); });
  subs.item = db.on(`${base}/item`, v => { item = v; render(); });
  subs.reveal = db.on(`${base}/reveal`, v => { reveal = v; render(); });
  subs.hint = db.on(`${base}/hint`, v => { hint = v; render(); });
  subs.board = db.on(`${base}/board`, v => { board = v || {}; render(); });
  subs.score = db.on(`${base}/scores/${uid}`, v => { myScore = v || {}; render(); });
  render(true);
}

function watchItemKey() {
  subs.ans && subs.ans(); subs.res && subs.res();
  myAnswer = null; myResult = null;
  const k = state.itemKey;
  if (!k) return;
  subs.ans = db.on(`sessions/${sid}/answers/${k}/${uid}`, v => { myAnswer = v ? v.v : null; render(); });
  subs.res = db.on(`sessions/${sid}/results/${k}/${uid}`, v => {
    myResult = v; render();
    if (v && celebratedKey !== k) { celebratedKey = k; if (v.correct) { SFX.good(); confettiBurst(50); } else SFX.soft(); }
  });
}

async function submit(v) {
  const k = state.itemKey;
  if (!k || !state.accepting || state.paused) { toast(t('locked'), 'bad'); return; }
  const ok = await db.create(`sessions/${sid}/answers/${k}/${uid}`, { v, t: db.TS });
  if (!ok) toast(t('locked'), 'bad');
}

function render(force) {
  if (!me) return;
  if (!meta) { shell(h('div.center-card', h('h2', t('sessionClosed')))); return; }
  const sig = JSON.stringify([state, item, reveal, hint, board.game, board.poll, state.gameType === 'race' ? board.teams : 0, state.phase === 'lobby' ? board.joined : 0, state.phase === 'ended' ? myScore : 0, myAnswer, myResult, connected, me && me.team, getLang(), muted, meta.title]);
  if (!force && sig === lastSig) {
    // only scores / leaderboard changed: update the side panel without touching the question
    const side = document.querySelector('.side');
    if (side) side.replaceWith(sidePanel());
    const sc = document.querySelector('.s-top .chip.sun');
    if (sc) sc.textContent = '⭐ ' + (myScore.points || 0);
    return;
  }
  lastSig = sig;
  const themeCls = state.gameType ? 'theme-' + state.gameType : '';
  document.body.className = 'student ' + themeCls;

  if (state.phase === 'ended') return shell(endScreen());
  if (!state.phase || state.phase === 'lobby') return shell(waitingRoom());

  const view = h('div.play');
  if (state.paused) view.append(h('div.pause-overlay', h('div.pause-card', h('div.big-emoji', '⏸️'), h('h2', t('paused')), h('p', t('pausedMsg')))));
  const total = state.itemCount || 0;
  const scene = h('div.scene-slot');
  const qn = state.i >= 0 && state.i < total ? h('div.qcount', `${t('question')} ${state.i + 1} ${t('of')} ${total}`) : '';
  if (!GAMES[state.gameType]) view.append(h('div.center-card.getready', h('div', { html: MASCOT }), h('h2', '👀 ' + t('waitQ'))));
  else if (state.i < 0) { const intro = h('div'); gameIntro(intro, state.gameType, state.gameTitle, state.g, state.gameCount); view.append(intro); }
  else if (state.i >= total) view.append(h('div.center-card.done-act', h('div.big-emoji', '🎉'), h('h2', t('wellDone') + ', ' + me.name + '!'), h('p', t('next'))));
  else {
    renderScene(scene, { type: state.gameType, i: state.i, total, board: board.game, game: board.game, revealed: state.revealed, myGameCorrect: ((myScore.games || {})[state.g]) || 0, teams: board.teams && state.gameType === 'race' ? board.teams : null, timerEnd: state.accepting ? state.timerEnd : null, mode: 'student' });
    view.append(scene, qn);
    if (!state.visible || !item) view.append(h('div.center-card.getready', h('div', { html: MASCOT }), h('h2', '👀 ' + t('waitQ'))));
    else {
      const box = h('div.qcard');
      renderItem(box, { ...item, removed: undefined }, {
        mode: 'student', accepting: state.accepting && !state.paused, myAnswer, reveal: state.revealed ? reveal : null, result: myResult,
        hint: state.hint ? hint : null, onSubmit: submit, draftKey: state.itemKey, removed: item.removed, poll: board.poll,
        instant: state.gameType === 'tfarena', surprise: state.surprise, lockedMsg: lastAcceptingKey === state.itemKey,
        passages: meta.passages,
      });
      view.append(box);
    }
  }
  if (state.accepting) lastAcceptingKey = state.itemKey;
  view.append(sidePanel());
  shell(view);
}
let lastAcceptingKey = '', endConfetti = false;

function sidePanel() {
  const p = h('div.side');
  if (meta.mode === 'team' && board.teams && board.teams.length) {
    p.append(h('div.lb', h('div.lb-title', '🏁 ' + t('team')), ...board.teams.map((tm, k) => h('div.lb-row' + (me.team === tm.id ? '.mine' : ''), h('span', tm.icon + ' ' + tm.name), h('b', tm.points)))));
  } else if (meta.mode === 'collab') {
    p.append(h('div.lb', h('div.lb-title', '🌟 Class stars'), h('div.class-stars', '⭐ ' + (board.classStars || 0))));
  } else if (state.showLeaderboard && board.leaders && board.leaders.length) {
    p.append(h('div.lb', h('div.lb-title', '🏆 ' + t('leaderboard')), ...board.leaders.map((l, k) => h('div.lb-row' + (l.name === me.name ? '.mine' : ''), h('span', ['🥇', '🥈', '🥉', '4', '5'][k] + ' ', l.name), h('b', l.points)))));
  }
  p.append(h('div.mystats', h('span', '⭐ ', h('b', myScore.points || 0), ' ' + t('points')), h('span', '🌟 ', h('b', myScore.stars || 0), ' ' + t('stars')), h('span', '🎖️ ' + t('level') + ' ', h('b', myScore.level || 1))));
  return p;
}

function waitingRoom() {
  return h('div.waiting',
    h('div', { html: MASCOT }),
    h('div.kicker', t('hi') + ', ' + me.name + '! 👋'),
    h('h1', meta.title),
    meta.welcome ? h('p.welcome', { dir: 'auto' }, meta.welcome) : '',
    teamChip(),
    h('div.joined', h('b', String(board.joined || 1)), ' ', t('joined')),
    h('div.wait-msg', h('span.pulse'), t('waiting')));
}

function endScreen() {
  const badges = myScore.badges || [];
  const cert = h('div.cert',
    h('div.cert-in',
      h('div.cert-top', '🏅 ' + t('certificate')),
      h('div.cert-name', me.name),
      h('div.cert-line', t('certLine')),
      h('div.cert-title', meta.title),
      h('div.cert-badges', ...badges.map(b => h('span.badge', (BADGES[b] || {}).icon + ' ' + (BADGES[b] || {}).name))),
      h('div.cert-score', `⭐ ${myScore.points || 0} ${t('points')} · 🌟 ${myScore.stars || 0} ${t('stars')}`),
      h('div.cert-date', fmtDate(Date.now()))));
  if (!endConfetti) { endConfetti = true; setTimeout(() => confettiBurst(90), 200); }
  return h('div.end',
    h('div', { html: MASCOT }),
    h('h1', '🎉 ' + t('ended')),
    h('p.big', t('wellDone') + ', ' + me.name + '!'),
    h('div.end-stats', h('div', h('b', myScore.points || 0), h('span', t('points'))), h('div', h('b', myScore.stars || 0), h('span', t('stars'))), h('div', h('b', myScore.correct || 0), h('span', '✔'))),
    badges.length ? h('div.badge-wall', h('h3', t('badges')), ...badges.map(b => h('div.badge.big', h('span.bi', (BADGES[b] || {}).icon), h('span', (BADGES[b] || {}).name)))) : '',
    cert,
    h('button.btn.sun', { onclick: () => { document.body.classList.add('print-cert'); window.print(); setTimeout(() => document.body.classList.remove('print-cert'), 500); } }, '🖨️ ' + t('printCert')),
    h('p.muted', t('thanks')));
}

boot();

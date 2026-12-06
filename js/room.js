// ============================================================
//  TEACHER CONTROL ROOM – live, teacher-paced session control
// ============================================================
import { h, esc, toast, fmtDate } from './util.js';
import { T, modal, confirmBox, go, L, planFromReport } from './teacher.js';
import { Host, buildPlan } from './host.js';
import { GAMES, describeAnswer, evaluate } from './games.js';
import { renderItem, renderScene, gameIntro } from './render.js';
import { Library } from './library.js';
import { computeReport, slimReport, reportHTML, downloadXlsx, printReport } from './report.js';

let host = null, present = false, keyHandler = null;
const app = () => document.getElementById('app');

export async function openRoom(rev) {
  const st = rev.settings || {};
  const plan = buildPlan(rev, rev.plan);
  try {
    host = await Host.create(T.db, T.user.uid, { title: rev.title, welcome: st.welcome, mode: st.mode || 'individual', plan, revisionId: rev.id, teams: st.mode === 'team' ? st.teams : [], settings: { autoShow: true, autoAccept: true, useTimers: false, autoLockAll: false } });
  } catch (e) { toast('Could not create the session: ' + e.message, 'bad', 6000); return; }
  await Library.saveSession({ sid: host.sid, revisionId: rev.id, title: rev.title, createdAt: Date.now(), status: 'live' });
  history.replaceState(null, '', '?room=' + host.sid);
  room();
}
export async function resumeRoom(sid) {
  try { host = await Host.resume(T.db, T.user.uid, sid); }
  catch (e) { toast(e.message, 'bad'); history.replaceState(null, '', location.pathname); go('library'); return; }
  history.replaceState(null, '', '?room=' + sid);
  room();
}
export function joinLink(sid) { return location.origin + location.pathname.replace(/[^/]*$/, '') + 'join.html?s=' + sid; }

function room() {
  T.view = 'room';
  document.body.className = 'teacher v-room';
  const A = app(); A.innerHTML = '';
  const link = joinLink(host.sid);
  const linkIn = h('input.link-in', { type: 'text', readonly: true, value: link, onclick: e => e.target.select() });
  const top = h('header.r-top',
    h('div.r-title', h('span.logo', '🎛️'), h('div', h('b', host.priv.title), h('div.muted.small', { id: 'r-sub' }))),
    h('div.link-box', h('span', '🔗 Student link'), linkIn,
      h('button.btn.small', { onclick: async () => { try { await navigator.clipboard.writeText(link); toast('Link copied – paste it in your Teams chat', 'good'); } catch { linkIn.select(); document.execCommand('copy'); toast('Link copied', 'good'); } } }, '📋 Copy')),
    h('label.check', { title: 'Hides the answer key on your screen – use when you share your screen in Teams' }, h('input', { type: 'checkbox', checked: present, onchange: e => { present = e.target.checked; drawStage(); } }), ' 🖥️ Screen-share mode'),
    h('button.btn.small.ghost', { onclick: () => { cleanup(); history.replaceState(null, '', location.pathname); go('library'); } }, '🏠 Library'));
  const panel = h('aside.ctrl#ctrl');
  const stage = h('section.stage#stage');
  const right = h('aside.monitor#monitor');
  A.append(top, h('div.room', panel, h('div.center', h('div#timeline'), stage, h('div#responses')), right));
  host.on(what => {
    if (what === 'state' || what === 'settings') { drawPanel(); drawTimeline(); drawStage(); drawResponses(); drawStudents(); }
    if (what === 'answers') { drawResponses(); drawStudents(); }
    if (what === 'players' || what === 'scores' || what === 'board') { drawStudents(); drawResponses(); }
    if (what === 'players' && (host.state.phase || 'lobby') === 'lobby') drawStage();
    if (what === 'board') drawStage(true);
  });
  drawPanel(); drawTimeline(); drawStage(); drawResponses(); drawStudents();
  keyHandler = e => {
    if (/input|textarea|select/i.test(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if (k === 'arrowright' || k === 'n') host.next();
    else if (k === 'arrowleft') host.prev();
    else if (k === 'r') host.reveal();
    else if (k === 'l') host.state.accepting ? host.lock() : host.unlock();
    else if (k === 's') host.show();
    else if (k === 'p') host.state.paused ? host.resume() : host.pause();
    else if (k === 'h') host.revealHint();
    else return;
    e.preventDefault();
  };
  document.addEventListener('keydown', keyHandler);
}
function cleanup() { if (keyHandler) document.removeEventListener('keydown', keyHandler); if (host) host.detach(); host = null; }

// ---- control panel ------------------------------------------------------------
function drawPanel() {
  const el = document.getElementById('ctrl'); if (!el || !host) return;
  const s = host.state, phase = s.phase || 'lobby';
  const game = host.game, G = game && GAMES[game.type];
  const hasItem = s.i >= 0 && game && s.i < game.items.length;
  const B = (label, fn, cls = '', dis = false, title = '') => h('button.cbtn' + cls, { onclick: async e => { e.currentTarget.disabled = true; try { await fn(); } catch (er) { toast(er.message, 'bad'); } }, disabled: dis, title }, label);
  const sub = document.getElementById('r-sub');
  if (sub) sub.textContent = phase === 'lobby' ? 'Waiting room open' : phase === 'ended' ? 'Session ended' : `${game ? G.icon + ' ' + game.title : ''} · ${hasItem ? 'Question ' + (s.i + 1) + ' of ' + game.items.length : s.i < 0 ? 'Activity intro' : 'Activity complete'}${s.paused ? ' · ⏸ PAUSED' : ''}`;
  el.innerHTML = '';
  el.append(h('div.panel-title', '🎛️ Teacher Control Panel'));
  if (phase === 'ended') {
    el.append(h('div.ended-note', '🏁 Session ended'), B('📊 Open report', showReport, '.c-good'), B('🗑️ Remove session data', removeData, '.c-bad'));
    return;
  }
  el.append(h('div.cgroup', h('div.cg-title', 'Session'),
    phase === 'lobby' ? B('▶️ ' + L('START SESSION'), () => host.start(), '.c-good.wide') : '',
    phase === 'playing' && !s.paused ? B('⏸️ ' + L('PAUSE') + ' SESSION', () => host.pause(), '.c-warn') : '',
    phase === 'playing' && s.paused ? B('▶️ ' + L('RESUME') + ' SESSION', () => host.resume(), '.c-good') : '',
    B('🏁 ' + L('END SESSION'), async () => { if (await confirmBox('End the session for everyone and create the report?', 'End session', true)) { await host.endSession(); await finishSession(); } }, '.c-bad')));
  if (phase !== 'playing') return el.append(h('p.muted.small', 'Students are in the waiting room. Press START SESSION when everyone has joined.'));
  el.append(h('div.cgroup', h('div.cg-title', 'Question'),
    B('👁️ ' + L('SHOW QUESTION'), () => host.show(), s.visible && hasItem ? '.on' : '', !game),
    B('🙈 ' + L('HIDE QUESTION'), () => host.hide(), '', !s.visible),
    B('✋ ' + L('START ANSWERING'), () => host.startAnswering(), s.accepting ? '.on' : '', !hasItem || s.revealed),
    s.accepting ? B('🔒 ' + L('LOCK ANSWERS'), () => host.lock(), '.c-warn', !hasItem) : B('🔓 ' + L('UNLOCK ANSWERS'), () => host.unlock(), '', !hasItem || s.revealed || !s.visible),
    B('💡 ' + L('REVEAL HINT'), () => host.revealHint(), s.hint ? '.on' : '', !hasItem),
    B('✅ ' + L('REVEAL ANSWER'), () => host.reveal(), '.c-good' + (s.revealed ? '.on' : ''), !hasItem || s.revealed),
    B('📖 ' + L('SHOW EXPLANATION'), () => host.showExplanation(), s.expl ? '.on' : '', !hasItem),
    B('🔁 ' + L('RESET QUESTION'), async () => { if (await confirmBox('Clear all answers and points for this question and ask it again?', 'Reset question')) host.resetQuestion(); }, '', !hasItem)));
  const atEnd = game && s.i >= game.items.length - 1;
  el.append(h('div.cgroup', h('div.cg-title', 'Move'),
    B('⏮️ ' + L('PREVIOUS QUESTION'), () => host.prev(), '', s.i < 0),
    B('⏭️ ' + L('NEXT QUESTION'), () => host.next(), '.c-main', !game || (atEnd && !G.picker)),
    B('⬅️ ' + L('PREVIOUS ACTIVITY'), () => host.prevGame(), '', s.g <= 0),
    B('➡️ ' + L('NEXT ACTIVITY'), () => host.nextGame(), '.c-main', s.g >= host.plan.games.length - 1),
    B('🏳️ ' + L('END ACTIVITY'), () => host.endActivity(), '', !game),
    B('♻️ ' + L('RESET GAME'), async () => { if (await confirmBox('Restart this whole activity? Points from it will be removed.', 'Reset game', true)) host.resetGame(); }, '', !game)));
  const extras = [];
  if (game && game.type === 'wheel') extras.push(B('🎡 SPIN THE WHEEL', () => host.spin(), '.c-main'));
  if (game && (game.type === 'millionaire' || game.type === 'champion')) { const isChoice = hasItem && game.items[s.i].pub.kind === 'choice'; extras.push(B('✂️ 50:50', () => host.fiftyFifty(), '', !isChoice || s.revealed || game.items[s.i].pub.options.length < 3), B('🙋 Ask the class', () => host.askClass(), '', !isChoice)); }
  if (hasItem) extras.push(B('⏱️ 20-second timer', () => host.timerStart(20), '', s.revealed));
  if (extras.length) el.append(h('div.cgroup', h('div.cg-title', G.icon + ' ' + G.name), ...extras));
  const opt = (k, label) => h('label.check', h('input', { type: 'checkbox', checked: !!host.priv.settings[k] || (host.priv.settings[k] === undefined && (k === 'autoShow' || k === 'autoAccept')), onchange: e => host.setSetting(k, e.target.checked) }), ' ' + label);
  el.append(h('details.cgroup', h('summary.cg-title', '⚙️ Options'),
    opt('autoShow', 'Show the question when I move to it'), opt('autoAccept', 'Open answering at the same time'), opt('useTimers', 'Use game timers (True/False Arena, Race)'), opt('autoLockAll', 'Lock automatically when everyone answered'),
    h('label.check', h('input', { type: 'checkbox', checked: s.showLeaderboard, onchange: () => host.toggleLeaderboard() }), ' Show leaderboard to students'),
    h('p.muted.small', 'Keyboard: → next · ← previous · S show · L lock/unlock · R reveal · H hint · P pause')));
}

function drawTimeline() {
  const el = document.getElementById('timeline'); if (!el || !host) return;
  el.innerHTML = '';
  host.plan.games.forEach((g, k) => el.append(h('button.tl' + (k === host.state.g ? '.cur' : '') + (k < host.state.g ? '.done' : ''), { title: 'Go to this activity', disabled: host.state.phase !== 'playing', onclick: () => host.gotoGame(k) }, GAMES[g.type].icon + ' ' + g.title)));
}

let lastStageSig = '';
function drawStage(boardOnly) {
  const el = document.getElementById('stage'); if (!el || !host) return;
  const s = host.state; const game = host.game;
  const sig = JSON.stringify([s, present, host.board.game, host.board.poll, boardOnly ? 0 : Math.random()]);
  if (boardOnly && sig === lastStageSig) return;
  lastStageSig = sig;
  el.innerHTML = '';
  if (s.phase === 'ended') { el.append(h('div.lobby-card', h('div.big-emoji', '🏁'), h('h2', 'The session has ended'), h('p', 'Students now see their completion screen and certificate.'), h('button.btn', { onclick: showReport }, '📊 View the report'))); return; }
  if (!s.phase || s.phase === 'lobby') {
    const n = Object.keys(host.players).length;
    el.append(h('div.lobby-card', h('div.big-emoji', '🚪'), h('h2', 'Waiting room'), h('p', h('b.big-num', n), ` student${n === 1 ? ' has' : 's have'} joined`),
      h('p.muted', 'Copy the student link above and paste it into your Microsoft Teams chat. Students type only their first name.'),
      h('div.lobby-names', ...Object.values(host.players).map(p => h('span.chip' + (p.online === false ? '' : '.good'), p.name)))));
    return;
  }
  if (!game) return;
  const scene = h('div');
  const picker = GAMES[game.type].picker && game.type !== 'wheel';
  if (s.i < 0) {
    gameIntro(el, game.type, game.title, s.g, host.plan.games.length);
    if (picker) {
      const sc = h('div');
      renderScene(sc, { type: game.type, i: -1, total: game.items.length, board: host.board.game, game: host.board.game, mode: 'teacher', onPick: i => host.pick(i) });
      el.append(h('p.center', h('b', game.type === 'jeopardy' ? '👇 Choose a category and points to begin' : '👇 Choose a box to open')), sc);
    } else el.append(h('p.muted.center', game.type === 'wheel' ? 'Press SPIN THE WHEEL to choose the first question.' : 'Students see this introduction. Press SHOW QUESTION or NEXT QUESTION to begin.'));
    return;
  }
  if (s.i >= game.items.length) { el.append(h('div.lobby-card', h('div.big-emoji', '🎉'), h('h2', 'Activity complete'), h('p', 'Press NEXT ACTIVITY when you are ready.'))); return; }
  const it = game.items[s.i];
  const racers = game.type === 'race' ? Object.entries(host.players).map(([u, p]) => ({ name: p.name, correct: (((host.scores[u] || {}).games || {})[s.g]) || 0 })).sort((a, b) => b.correct - a.correct) : null;
  renderScene(scene, { type: game.type, i: s.i, total: game.items.length, board: host.board.game, game: host.board.game, revealed: s.revealed, teams: game.type === 'race' && host.priv.mode === 'team' ? host.teamTotals() : null, racers: host.priv.mode !== 'team' ? racers : null, timerEnd: s.accepting ? s.timerEnd : null, mode: 'teacher', onPick: picker ? i => host.pick(i) : null });
  const state = h('div.stage-status',
    h('span.chip' + (s.visible ? '.good' : ''), s.visible ? '👁️ Visible to students' : '🙈 Hidden'),
    h('span.chip' + (s.accepting ? '.good' : '.warn'), s.accepting ? '✋ Answering open' : '🔒 Answers locked'),
    s.revealed ? h('span.chip.sky', '✅ Answer revealed') : '', s.hint ? h('span.chip', '💡 Hint shown') : '', s.paused ? h('span.chip.bad', '⏸ Paused') : '',
    h('span.chip', `${GAMES[game.type].icon} ${game.title} · Q${s.i + 1}/${game.items.length}`));
  const box = h('div.qcard');
  renderItem(box, { ...it.pub }, { mode: 'teacher', key: it.key, hideKey: present, reveal: s.revealed ? host.revealPayload(it, true) : null, hint: s.hint ? it.key.hint : null, removed: it.pub.removed, poll: host.board.poll, surprise: s.surprise, passages: host.plan.passages });
  el.append(scene, state, box);
}

function drawResponses() {
  const el = document.getElementById('responses'); if (!el || !host) return;
  el.innerHTML = '';
  const s = host.state, it = host.item;
  if (!it || s.phase !== 'playing') return;
  const players = Object.entries(host.players);
  const answers = host.answers;
  const n = players.length, answered = players.filter(([u]) => answers[u]).length;
  let right = 0;
  const rows = players.sort((a, b) => a[1].name.localeCompare(b[1].name)).map(([u, p]) => {
    const a = answers[u];
    const sc = a ? evaluate(it.pub, it.key, a.v) : null;
    if (sc != null && sc >= 0.999) right++;
    const res = ((host.priv.awarded[s.itemKey] || {})[u]);
    return h('div.resp' + (a ? '.done' : ''),
      h('span.dot-st' + (p.online === false ? '.off' : '')),
      h('b', p.name),
      a ? h('span.ans', { dir: 'auto', title: describeAnswer(it.pub, a.v) }, describeAnswer(it.pub, a.v)) : h('span.muted', '💭 still thinking…'),
      a && sc != null ? h('span.mark' + (sc >= 0.999 ? '.ok' : sc > 0 ? '.mid' : '.no'), sc >= 0.999 ? '✔' : sc > 0 ? Math.round(sc * 100) + '%' : '✖') : '',
      a && it.pub.kind === 'open' ? h('span.row', h('button.btn.tiny.good', { onclick: () => host.markOpen(u, true) }, res && res.correct ? '✔ marked' : '✔'), h('button.btn.tiny.ghost', { onclick: () => host.markOpen(u, false) }, res && !res.correct ? '✖ marked' : '✖')) : '');
  });
  el.append(h('div.card.resp-card',
    h('div.row.between', h('div.panel-title', '📡 ' + L('Live responses')), h('div.row', h('span.chip', `${answered}/${n} answered`), h('span.chip.good', `${right} correct`), h('span.chip', `${n - answered} thinking`))),
    h('div.progress', h('i', { style: { width: (n ? answered / n * 100 : 0) + '%' } })),
    h('div.resp-list', ...rows)));
}

function drawStudents() {
  const el = document.getElementById('monitor'); if (!el || !host) return;
  el.innerHTML = '';
  const s = host.state;
  const presented = new Set(host.priv.log.map(l => l.key)).size;
  const players = Object.entries(host.players).map(([u, p]) => ({ u, p, sc: host.scores[u] || {} })).sort((a, b) => (b.sc.points || 0) - (a.sc.points || 0));
  const online = players.filter(x => x.p.online !== false).length;
  el.append(h('div.panel-title', `👩‍🎓 ${L('Students')} (${online} online / ${players.length})`));
  if (host.priv.mode === 'team') {
    el.append(h('div.teams', ...host.teamTotals().map(tm => h('div.team-row', { style: { borderColor: tm.color } }, h('span', tm.icon + ' ' + tm.name), h('span.muted.small', tm.members + ' 👤'), h('b', tm.points), h('button.btn.tiny.sun', { title: 'Bonus +5 for the team', onclick: () => host.bonus(tm.id, 5) }, '+5')))));
  }
  const tbl = h('div.stu-list');
  for (const { u, p, sc } of players) {
    const a = host.answers[u];
    const status = s.phase !== 'playing' ? (s.phase === 'lobby' ? 'In waiting room' : 'Finished') : !host.item ? 'Watching' : a ? 'Submitted' : s.accepting ? 'Answering…' : 'Waiting';
    const tm = host.priv.teams.find(t => t.id === p.team);
    tbl.append(h('div.stu' + (p.online === false ? '.off' : ''),
      h('div.stu-main', h('span.dot-st' + (p.online === false ? '.off' : '')), h('b', { dir: 'auto' }, p.name), tm ? h('span.small', tm.icon) : '', h('div.grow'), h('b.pts', (sc.points || 0) + ' pts')),
      h('div.stu-sub', h('span', status), h('span', `✔ ${sc.correct || 0}/${sc.answered || 0}`), h('span', `${presented ? Math.min(100, Math.round((sc.answered || 0) / presented * 100)) : 0}% done`)),
      h('div.stu-act',
        host.priv.mode === 'team' ? h('select.small', { onchange: e => host.setTeam(u, e.target.value) }, ...host.priv.teams.map(t => h('option', { value: t.id, selected: p.team === t.id }, t.icon + ' ' + t.name))) : '',
        h('button.btn.tiny.ghost', { title: 'Give a bonus +5', onclick: () => host.bonus(u, 5) }, '⭐+5'),
        h('button.btn.tiny.ghost', { title: 'Remove from session', onclick: async () => { if (await confirmBox(`Remove ${p.name} from the session?`, 'Remove', true)) host.kick(u); } }, '✖'))));
  }
  if (!players.length) tbl.append(h('p.muted', 'No students yet. Share the link!'));
  el.append(tbl);
  if (host.priv.mode !== 'collab') {
    const lead = host.leaders(5);
    el.append(h('div.card.lb-card', h('div.row.between', h('div.panel-title', '🏆 ' + L('Leaderboard')), h('button.btn.tiny.ghost', { onclick: () => host.toggleLeaderboard() }, s.showLeaderboard ? '🙈 Hide from students' : '👁️ Show to students')),
      ...lead.map((l, k) => h('div.lb-row', h('span', ['🥇', '🥈', '🥉', '4.', '5.'][k] + ' ' + l.name), h('b', l.points)))));
  }
}

// ---- end of session -----------------------------------------------------------
async function finishSession() {
  try {
    const data = await host.collectResults();
    const report = computeReport(data);
    const rev = await Library.get(host.priv.revisionId);
    if (rev) {
      rev.reports = (rev.reports || []).filter(r => r.sid !== host.sid);
      rev.reports.push({ sid: host.sid, date: Date.now(), report: slimReport(report) });
      await Library.put(rev);
      if (T.rev && T.rev.id === rev.id) T.rev = rev;
    }
    T.db.set(`teachers/${T.user.uid}/reports/${host.sid}`, JSON.parse(JSON.stringify(slimReport(report)))).catch(() => {});
    await Library.saveSession({ sid: host.sid, revisionId: host.priv.revisionId, title: host.priv.title, createdAt: host.priv.createdAt, status: 'ended' });
    showReport(report);
  } catch (e) { toast('Report error: ' + e.message, 'bad'); console.error(e); }
}
async function showReport(rep) {
  const report = rep && rep.totals ? rep : computeReport(await host.collectResults());
  const m = modal(h('div',
    h('div.row', h('button.btn.small', { onclick: () => downloadXlsx(report) }, '⬇️ Download Excel'), h('button.btn.small.ghost', { onclick: () => printReport(report) }, '🖨️ Download PDF / Print'),
      h('button.btn.small.sun', { onclick: async () => { m.close(); const rev = await Library.get(host.priv.revisionId); if (rev) { T.rev = rev; cleanup(); history.replaceState(null, '', location.pathname); planFromReport(rev.reports.slice(-1)[0].report); } } }, '🎯 Plan the next revision'),
      h('button.btn.small.ghost', { onclick: removeData }, '🗑️ Remove session data')),
    h('div', { html: reportHTML(report) })), { wide: true });
}
async function removeData() {
  if (!(await confirmBox('Delete this live session and all student answers from the online database? (The report already saved in your library is kept.)', 'Remove data', true))) return;
  const sid = host.sid;
  await host.removeData();
  await Library.removeSession(sid);
  document.querySelectorAll('.modal-back').forEach(m => m.remove());
  toast('Session data removed', 'good');
  cleanup(); history.replaceState(null, '', location.pathname); go('library');
}

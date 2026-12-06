// ============================================================
//  SESSION HOST – runs in the teacher's browser only.
//  The teacher is the single source of truth: only this code writes
//  the session state, the current question, the reveal, scores and
//  results. Students can only write their own name and their own
//  answer (enforced by the database security rules).
// ============================================================
import { GAMES, POINTS, toPlay, evaluate, boardFor, multiplier } from './games.js';
import { debounce, shortId } from './util.js';

const clean = v => JSON.parse(JSON.stringify(v === undefined ? null : v));

export const TEAM_PRESETS = [
  { id: 't1', name: 'Team Princesses', icon: '👑', color: '#ff6fb5' },
  { id: 't2', name: 'Team Dragons', icon: '🐉', color: '#2ec27e' },
  { id: 't3', name: 'Team Stars', icon: '⭐', color: '#f6b400' },
  { id: 't4', name: 'Team Superheroes', icon: '🦸', color: '#3f7cff' },
];

// Build the live plan (questions -> public payloads + private keys)
export function buildPlan(rev, gamesSel, seed = Date.now() % 100000) {
  const bank = new Map(rev.bank.questions.map(q => [q.id, q]));
  const titles = Object.keys(rev.bank.passages || {});
  const passages = {};
  titles.forEach((tt, k) => { passages['p' + k] = rev.bank.passages[tt]; });
  const games = gamesSel.map((g, gi) => {
    const items = g.qids.map(id => bank.get(id)).filter(Boolean).map((q, i) => toPlay(q, g.type, i, seed + gi * 101));
    items.forEach(it => { if (it.pub.context != null) { const k = titles.indexOf(it.pub.context); if (k >= 0) { it.pub.ctitle = it.pub.context; it.pub.context = 'p' + k; } else delete it.pub.context; } });
    return { id: g.id, type: g.type, title: g.title || GAMES[g.type].name, stage: g.stage, items, board: boardFor(g.type, items, seed + gi) };
  }).filter(g => g.items.length);
  return { games, passages };
}

export class Host {
  constructor(db, tuid, sid) {
    this.db = db; this.tuid = tuid; this.sid = sid;
    this.base = `sessions/${sid}`;
    this.state = {}; this.players = {}; this.answers = {}; this.scores = {}; this.board = {};
    this.priv = null; // plan + bookkeeping (private)
    this.listeners = new Set();
    this.unsubs = [];
    this.save = debounce(() => this.db.set(`teachers/${this.tuid}/live/${this.sid}`, clean(this.priv)).catch(e => console.warn(e)), 500);
  }
  on(cb) { this.listeners.add(cb); return () => this.listeners.delete(cb); }
  emit(what) { this.listeners.forEach(cb => cb(what)); }

  static async create(db, tuid, { title, welcome, mode, plan, revisionId, teams, lang, settings }) {
    const sid = shortId() + shortId().slice(0, 3);
    const host = new Host(db, tuid, sid);
    host.priv = { sid, revisionId, title, plan, nonces: {}, revealed: {}, awarded: {}, log: [], teams: teams || [], mode, createdAt: Date.now(), settings: settings || { autoShow: true, autoAccept: true } };
    const meta = { owner: tuid, title, welcome: welcome || '', mode, open: true, createdAt: db.TS, lang: lang || 'en', gameCount: plan.games.length, teams: (teams || []).reduce((o, t) => (o[t.id] = { name: t.name, icon: t.icon, color: t.color }, o), {}), passages: plan.passages || {} };
    const state = { phase: 'lobby', paused: false, g: 0, i: -1, visible: false, accepting: false, revealed: false, itemKey: '', showLeaderboard: true, mode, gameCount: plan.games.length };
    await db.set(host.base, { meta, state, board: { joined: 0 } });
    await db.set(`teachers/${tuid}/live/${sid}`, clean(host.priv));
    host.attach();
    return host;
  }
  static async resume(db, tuid, sid) {
    const priv = await db.get(`teachers/${tuid}/live/${sid}`);
    if (!priv) throw new Error('This live session could not be found.');
    const host = new Host(db, tuid, sid);
    host.priv = priv;
    priv.nonces = priv.nonces || {}; priv.revealed = priv.revealed || {}; priv.awarded = priv.awarded || {}; priv.log = priv.log || []; priv.teams = priv.teams || []; priv.settings = priv.settings || {};
    for (const g of priv.plan.games) { g.items = Object.values(g.items || {}); g.board = g.board || {}; }
    host.attach();
    return host;
  }

  attach() {
    const b = this.base;
    this.unsubs.push(this.db.on(`${b}/state`, v => { this.state = v || {}; this.watchAnswers(); this.emit('state'); }));
    this.unsubs.push(this.db.on(`${b}/players`, v => { this.players = v || {}; this.onPlayers(); this.emit('players'); }));
    this.unsubs.push(this.db.on(`${b}/scores`, v => { this.scores = v || {}; this.emit('scores'); }));
    this.unsubs.push(this.db.on(`${b}/board`, v => { this.board = v || {}; this.emit('board'); }));
  }
  detach() { this.unsubs.forEach(u => u()); this.unsubs = []; if (this.ansUnsub) this.ansUnsub(); }

  watchAnswers() {
    const key = this.state.itemKey;
    if (key === this.watchingKey) return;
    if (this.ansUnsub) this.ansUnsub();
    this.watchingKey = key; this.answers = {};
    if (!key) return;
    this.ansUnsub = this.db.on(`${this.base}/answers/${key}`, v => { this.answers = v || {}; this.emit('answers'); if (this.priv.settings.autoLockAll && this.state.accepting && this.allAnswered()) this.lock(); });
  }
  allAnswered() { const online = Object.keys(this.players).filter(u => this.players[u].online !== false); return online.length > 0 && online.every(u => this.answers[u]); }

  // ---- helpers ----------------------------------------------------------
  get plan() { return this.priv.plan; }
  get game() { return this.plan.games[this.state.g] || null; }
  get item() { const g = this.game; return g && this.state.i >= 0 ? g.items[this.state.i] : null; }
  itemKeyFor(g, i) { const n = this.priv.nonces[g + '_' + i] || 0; return `g${g}i${i}n${n}`; }
  write(obj) { return this.db.update(this.base, clean(obj)); }

  async onPlayers() {
    const n = Object.keys(this.players).length;
    if (this.board.joined !== n) this.db.set(`${this.base}/board/joined`, n);
    // auto-assign teams to newcomers
    if (this.priv.mode === 'team' && this.priv.teams.length) {
      const counts = {}; this.priv.teams.forEach(t => (counts[t.id] = 0));
      Object.values(this.players).forEach(p => { if (p.team && counts[p.team] != null) counts[p.team]++; });
      const ups = {};
      for (const [uid, p] of Object.entries(this.players)) {
        if (!p.team || counts[p.team] == null) {
          const tid = Object.keys(counts).sort((a, z) => counts[a] - counts[z])[0];
          counts[tid]++; ups[`players/${uid}/team`] = tid;
        }
      }
      if (Object.keys(ups).length) await this.write(ups);
    }
  }

  // ---- navigation -------------------------------------------------------
  async start() {
    if (!this.plan.games.length) return;
    const first = this.state.i < 0 ? this.gameUps(this.state.g || 0) : {};
    await this.write({ ...first, 'state/phase': 'playing', 'state/paused': false, 'state/startedAt': this.db.TS });
    this.publishBoard();
  }
  async gotoGame(g) {
    if (g < 0 || g >= this.plan.games.length) return;
    clearTimeout(this.timer);
    await this.write(this.gameUps(g));
    this.publishBoard();
  }
  gameUps(g) {
    const game = this.plan.games[g];
    const pubBoard = this.publicGameBoard(game);
    return {
      'state/g': g, 'state/i': -1, 'state/visible': false, 'state/accepting': false, 'state/revealed': false, 'state/hint': false, 'state/expl': false,
      'state/itemKey': '', 'state/gameType': game.type, 'state/gameTitle': game.title, 'state/itemCount': game.items.length, 'state/timerEnd': null,
      'item': null, 'reveal': null, 'hint': null, 'board/game': pubBoard, 'board/poll': null,
    };
  }
  publicGameBoard(game) {
    const b = game.board || {};
    if (b.kind === 'jeopardy') return { kind: 'jeopardy', cats: b.cats, cells: b.cells, used: b.used || {} };
    if (b.kind === 'mystery') return { kind: 'mystery', boxes: b.boxes, used: b.used || {} };
    if (b.kind === 'wheel') return { kind: 'wheel', segments: b.segments, used: b.used || {}, spin: b.spin || null };
    if (b.kind === 'boss') return { kind: 'boss', hp: b.hp, max: b.max };
    if (b.kind === 'ladder') return { kind: 'ladder', steps: b.steps };
    return { kind: b.kind || game.type };
  }
  async gotoItem(i, { show } = {}) {
    const game = this.game; if (!game || i < 0 || i >= game.items.length) return;
    const g = this.state.g;
    const it = game.items[i];
    const key = this.itemKeyFor(g, i);
    const wasRevealed = !!this.priv.revealed[key];
    const autoShow = show != null ? show : this.priv.settings.autoShow !== false;
    const accept = autoShow && this.priv.settings.autoAccept !== false && !wasRevealed;
    const b = game.board || {};
    const ups = {
      'state/i': i, 'state/itemKey': key, 'state/visible': autoShow, 'state/accepting': accept, 'state/revealed': wasRevealed,
      'state/hint': false, 'state/expl': false, 'state/timerEnd': null, 'state/removed': null,
      'item': autoShow ? it.pub : null, 'reveal': wasRevealed ? this.revealPayload(it, true) : null, 'hint': null, 'board/poll': null,
    };
    if (b.kind === 'mystery') { b.used = b.used || {}; b.used[i] = (b.surprise && b.surprise[i]) || 'open'; ups['board/game/used'] = b.used; ups['state/surprise'] = (b.surprise && b.surprise[i]) || null; if (b.surprise && b.surprise[i] === 'hint') { ups['state/hint'] = true; ups['hint'] = it.key.hint || null; } }
    else ups['state/surprise'] = null;
    if (b.kind === 'jeopardy') { b.used = b.used || {}; b.used[i] = true; ups['board/game/used'] = b.used; }
    if (b.kind === 'wheel') { b.used = b.used || {}; b.used[i] = true; ups['board/game/used'] = b.used; }
    if (accept && GAMES[game.type].timer && this.priv.settings.useTimers) { ups['state/timerEnd'] = Date.now() + GAMES[game.type].timer * 1000; this.armTimer(GAMES[game.type].timer); }
    this.priv.log.push({ key, g, i, at: Date.now() });
    this.save();
    await this.write(ups);
  }
  async next() {
    const game = this.game; if (!game) return;
    if (this.state.phase !== 'playing') return this.start();
    if (GAMES[game.type].picker) {
      const used = (game.board && game.board.used) || {};
      const nxt = game.items.findIndex((_, k) => !used[k] && k !== this.state.i);
      if (nxt >= 0) return game.type === 'wheel' ? this.spin() : this.gotoItem(nxt);
      return;
    }
    if (this.state.i < game.items.length - 1) return this.gotoItem(this.state.i + 1);
  }
  async prev() {
    if (this.state.i > 0) return this.gotoItem(this.state.i - 1);
    if (this.state.i === 0) return this.gotoGame(this.state.g);
  }
  async nextGame() { if (this.state.g < this.plan.games.length - 1) return this.gotoGame(this.state.g + 1); }
  async prevGame() { if (this.state.g > 0) return this.gotoGame(this.state.g - 1); }
  async endActivity() {
    // close the current activity: lock and show a short "activity complete" screen
    clearTimeout(this.timer);
    await this.write({ 'state/accepting': false, 'state/visible': false, 'item': null, 'reveal': null, 'hint': null, 'state/i': this.game ? this.game.items.length : -1, 'state/itemKey': '', 'state/timerEnd': null });
    this.publishBoard();
  }
  async pick(i) { // board games: teacher chooses a cell/box
    await this.gotoItem(i);
  }
  async spin() {
    const game = this.game; if (!game || game.type !== 'wheel') return this.next();
    const used = game.board.used || {};
    const free = game.items.map((_, k) => k).filter(k => !used[k]);
    if (!free.length) return;
    const target = free[Math.floor(Math.random() * free.length)];
    game.board.spin = { target, at: Date.now(), turns: 4 + Math.floor(Math.random() * 3) };
    await this.write({ 'board/game/spin': game.board.spin, 'item': null, 'state/visible': false, 'state/accepting': false, 'state/revealed': false, 'reveal': null });
    this.save();
    setTimeout(() => this.gotoItem(target), 3400);
  }

  // ---- question controls ------------------------------------------------
  async show() {
    if (this.state.i < 0) return this.state.phase === 'playing' ? this.gotoItem(0) : this.start().then(() => this.gotoItem(0));
    const it = this.item; if (!it) return;
    await this.write({ 'state/visible': true, 'item': it.pub });
  }
  async hide() { await this.write({ 'state/visible': false, 'state/accepting': false, 'item': null }); }
  async startAnswering() {
    if (!this.state.visible) await this.show();
    if (this.priv.revealed[this.state.itemKey]) return;
    const ups = { 'state/accepting': true };
    const game = this.game;
    if (game && GAMES[game.type].timer && this.priv.settings.useTimers) { ups['state/timerEnd'] = Date.now() + GAMES[game.type].timer * 1000; this.armTimer(GAMES[game.type].timer); }
    await this.write(ups);
  }
  async lock() { clearTimeout(this.timer); await this.write({ 'state/accepting': false, 'state/timerEnd': null }); }
  async unlock() { if (!this.priv.revealed[this.state.itemKey] && this.state.visible) await this.write({ 'state/accepting': true }); }
  async pause() { await this.write({ 'state/paused': true }); }
  async resume() { await this.write({ 'state/paused': false }); }
  async timerStart(sec) { this.armTimer(sec); await this.write({ 'state/accepting': true, 'state/timerEnd': Date.now() + sec * 1000 }); }
  armTimer(sec) { clearTimeout(this.timer); this.timer = setTimeout(() => this.lock(), sec * 1000 + 300); }
  async revealHint() { const it = this.item; if (!it) return; await this.write({ 'state/hint': true, 'hint': it.key.hint || 'Think about the lesson rule!' }); }
  revealPayload(it, withExpl) {
    const k = it.key;
    const p = { answer: k.answer, answerText: k.answerText || '' };
    if (k.placements) p.placements = k.placements;
    if (withExpl && k.explanation) p.explanation = k.explanation;
    return p;
  }
  async reveal() {
    const it = this.item; if (!it) return;
    clearTimeout(this.timer);
    const key = this.state.itemKey;
    this.priv.revealed[key] = true;
    await this.write({ 'state/accepting': false, 'state/revealed': true, 'state/visible': true, 'item': it.pub, 'reveal': this.revealPayload(it, this.state.expl), 'state/timerEnd': null });
    await this.award(key);
    this.save();
  }
  async showExplanation() {
    const it = this.item; if (!it) return;
    await this.write({ 'state/expl': true, ...(this.state.revealed ? { 'reveal/explanation': it.key.explanation || '' } : {}) });
  }
  async fiftyFifty() {
    const it = this.item; if (!it || it.pub.kind !== 'choice' || it.pub.options.length < 3) return;
    const wrong = it.pub.options.map((_, k) => k).filter(k => k !== Number(it.key.answer));
    const removed = wrong.sort(() => Math.random() - 0.5).slice(0, it.pub.options.length - 2);
    await this.write({ 'item/removed': removed });
    it.pub.removed = removed;
  }
  async askClass() {
    const it = this.item; if (!it || it.pub.kind !== 'choice') return;
    const counts = it.pub.options.map(() => 0); let n = 0;
    for (const a of Object.values(this.answers)) { if (counts[a.v] != null) { counts[a.v]++; n++; } }
    await this.write({ 'board/poll': counts.map(c => (n ? Math.round(c / n * 100) : 0)) });
  }
  async resetQuestion() {
    const g = this.state.g, i = this.state.i; if (i < 0) return;
    const oldKey = this.itemKeyFor(g, i);
    await this.unaward(oldKey);
    this.priv.nonces[g + '_' + i] = (this.priv.nonces[g + '_' + i] || 0) + 1;
    delete this.priv.revealed[oldKey];
    await this.db.remove(`${this.base}/answers/${oldKey}`).catch(() => {});
    this.save();
    await this.gotoItem(i, { show: true });
  }
  async resetGame() {
    const g = this.state.g; const game = this.game; if (!game) return;
    for (let i = 0; i < game.items.length; i++) {
      const k = this.itemKeyFor(g, i);
      await this.unaward(k);
      delete this.priv.revealed[k];
      this.priv.nonces[g + '_' + i] = (this.priv.nonces[g + '_' + i] || 0) + 1;
    }
    if (game.board) { game.board.used = {}; game.board.spin = null; if (game.board.kind === 'boss') game.board.hp = game.board.max; }
    this.save();
    await this.gotoGame(g);
  }
  async endSession() {
    clearTimeout(this.timer);
    await this.computeBadges();
    await this.write({ 'state/phase': 'ended', 'state/visible': false, 'state/accepting': false, 'item': null, 'meta/open': false, 'state/endedAt': this.db.TS });
    this.priv.endedAt = Date.now(); this.save();
    this.publishBoard(true);
  }
  async removeData() {
    this.detach();
    await this.db.remove(this.base);
    await this.db.remove(`teachers/${this.tuid}/live/${this.sid}`);
  }
  async setSetting(k, v) { this.priv.settings[k] = v; this.save(); this.emit('settings'); }
  async toggleLeaderboard() { await this.write({ 'state/showLeaderboard': !this.state.showLeaderboard }); this.publishBoard(); }
  async kick(uid) { await this.write({ [`players/${uid}`]: null, [`scores/${uid}`]: null }); }
  async setTeam(uid, tid) { await this.write({ [`players/${uid}/team`]: tid }); this.publishBoard(); }

  // ---- scoring ------------------------------------------------------------
  async award(key) {
    if (this.priv.awarded[key]) return;
    const m = key.match(/^g(\d+)i(\d+)n\d+$/); if (!m) return;
    const g = Number(m[1]), i = Number(m[2]);
    const game = this.plan.games[g], it = game.items[i];
    const answers = (await this.db.get(`${this.base}/answers/${key}`)) || {};
    const ups = {}; const given = {};
    let right = 0, total = 0;
    const surprise = game.board && game.board.surprise && game.board.surprise[i];
    for (const [uid, a] of Object.entries(answers)) {
      if (!this.players[uid]) continue;
      const score = evaluate(it.pub, it.key, a.v);
      if (score == null) continue; // teacher-marked
      total++;
      const correct = score >= 0.999;
      if (correct) right++;
      let pts = Math.round((POINTS[it.pub.difficulty] || 10) * multiplier(game.type, game.board, i) * score);
      if (surprise === 'bonus') pts += 5;
      const stars = correct ? 1 + (surprise === 'star' ? 1 : 0) : 0;
      given[uid] = { pts, correct, stars };
      ups[`results/${key}/${uid}`] = { score: Math.round(score * 100) / 100, correct, pts };
      this.applyScore(ups, uid, g, pts, correct ? 1 : 0, 1, stars);
    }
    this.priv.awarded[key] = given;
    if (game.board && game.board.kind === 'boss') {
      const n = Math.max(1, total, Object.values(this.players).filter(p => p.online !== false).length);
      game.board.hp = Math.max(0, game.board.hp - Math.round(100 * right / n + (right ? 10 : 0)));
      ups['board/game/hp'] = game.board.hp;
    }
    await this.write(ups);
    this.save();
    this.publishBoard();
  }
  applyScore(ups, uid, g, pts, correct, answered, stars) {
    const s = this.scores[uid] = this.scores[uid] || { points: 0, correct: 0, answered: 0, stars: 0, games: {} };
    s.name = (this.players[uid] || {}).name || s.name || '';
    s.points = Math.max(0, (s.points || 0) + pts);
    s.correct = Math.max(0, (s.correct || 0) + correct);
    s.answered = Math.max(0, (s.answered || 0) + answered);
    s.stars = Math.max(0, (s.stars || 0) + stars);
    s.games = s.games || {};
    s.games[g] = Math.max(0, (s.games[g] || 0) + correct);
    s.level = 1 + Math.floor(s.points / 60);
    ups[`scores/${uid}`] = s;
  }
  async unaward(key) {
    const given = this.priv.awarded[key];
    if (!given) { await this.db.remove(`${this.base}/results/${key}`).catch(() => {}); return; }
    const g = Number(key.match(/^g(\d+)/)[1]);
    const ups = { [`results/${key}`]: null };
    for (const [uid, r] of Object.entries(given)) this.applyScore(ups, uid, g, -r.pts, r.correct ? -1 : 0, -1, -(r.stars || 0));
    delete this.priv.awarded[key];
    await this.write(ups);
    this.publishBoard();
  }
  async markOpen(uid, correct) { // teacher marks writing / open answers
    const key = this.state.itemKey; const it = this.item; if (!it) return;
    const given = this.priv.awarded[key] = this.priv.awarded[key] || {};
    const ups = {};
    if (given[uid]) this.applyScore(ups, uid, this.state.g, -given[uid].pts, given[uid].correct ? -1 : 0, -1, -(given[uid].stars || 0));
    const pts = correct ? POINTS[it.pub.difficulty] || 20 : 0;
    given[uid] = { pts, correct, stars: correct ? 1 : 0 };
    ups[`results/${key}/${uid}`] = { score: correct ? 1 : 0, correct, pts };
    this.applyScore(ups, uid, this.state.g, pts, correct ? 1 : 0, 1, correct ? 1 : 0);
    await this.write(ups); this.save(); this.publishBoard();
  }
  async bonus(target, pts = 5) { // uid or team id
    const ups = {};
    const uids = this.priv.teams.some(t => t.id === target) ? Object.keys(this.players).filter(u => this.players[u].team === target) : [target];
    for (const u of uids) this.applyScore(ups, u, this.state.g, pts, 0, 0, 0);
    if (this.priv.teams.some(t => t.id === target)) { this.priv.teamBonus = this.priv.teamBonus || {}; this.priv.teamBonus[target] = (this.priv.teamBonus[target] || 0) + pts; }
    await this.write(ups); this.save(); this.publishBoard();
  }

  teamTotals() {
    return this.priv.teams.map(t => {
      const members = Object.keys(this.players).filter(u => this.players[u].team === t.id);
      const pts = members.reduce((s, u) => s + ((this.scores[u] || {}).points || 0), 0);
      const correct = members.reduce((s, u) => s + (((this.scores[u] || {}).games || {})[this.state.g] || 0), 0);
      return { ...t, points: pts, members: members.length, correct: members.length ? correct / members.length : 0 };
    }).sort((a, b) => b.points - a.points);
  }
  leaders(n = 5) {
    return Object.entries(this.scores).filter(([u]) => this.players[u]).map(([u, s]) => ({ uid: u, name: (this.players[u] || {}).name || s.name, points: s.points || 0, correct: s.correct || 0 }))
      .sort((a, b) => b.points - a.points).slice(0, n);
  }
  publishBoard(final) {
    const ups = {};
    const mode = this.priv.mode;
    ups['board/leaders'] = (this.state.showLeaderboard && mode === 'individual') || final ? this.leaders(5).map(l => ({ name: l.name, points: l.points })) : null;
    if (mode === 'team') ups['board/teams'] = this.teamTotals().map(t => ({ id: t.id, name: t.name, icon: t.icon, color: t.color, points: t.points, correct: t.correct }));
    if (mode === 'collab') ups['board/classStars'] = Object.values(this.scores).reduce((s, x) => s + (x.stars || 0), 0);
    this.write(ups).catch(() => {});
  }
  async computeBadges() {
    // Positive, private badges: every participant earns at least one.
    const log = this.priv.log;
    const presented = [...new Set(log.map(l => l.key))].filter(k => this.priv.revealed[k]);
    const objOf = k => { const m = k.match(/^g(\d+)i(\d+)/); const it = this.plan.games[m[1]].items[m[2]]; return it.pub.objective || ''; };
    const ups = {};
    for (const uid of Object.keys(this.players)) {
      const per = {}; let corr = 0, ans = 0, hard = 0, hardOk = 0;
      for (const k of presented) {
        const r = (this.priv.awarded[k] || {})[uid]; if (!r) continue;
        ans++; if (r.correct) corr++;
        const o = objOf(k); per[o] = per[o] || [0, 0]; per[o][1]++; if (r.correct) per[o][0]++;
        const it = this.plan.games[k.match(/^g(\d+)/)[1]].items[k.match(/i(\d+)/)[1]];
        if (it.pub.difficulty === 3) { hard++; if (r.correct) hardOk++; }
      }
      const pct = (o) => { const p = Object.entries(per).filter(([k]) => o.test(k)).reduce((a, [, v]) => [a[0] + v[0], a[1] + v[1]], [0, 0]); return p[1] >= 2 ? p[0] / p[1] : 0; };
      const badges = [];
      if (ans && corr === ans && ans >= 3) badges.push('perfect');
      if (pct(/grammar/i) >= 0.8) badges.push('grammar');
      if (pct(/vocab/i) >= 0.8) badges.push('vocab');
      if (pct(/reading/i) >= 0.8) badges.push('reader');
      if (pct(/spelling/i) >= 0.8) badges.push('speller');
      if (hard >= 2 && hardOk / hard >= 0.7) badges.push('thinker');
      if (ans >= presented.length * 0.8 && presented.length) badges.push('champion');
      if (!badges.length) badges.push('explorer');
      ups[`scores/${uid}/badges`] = badges;
      ups[`scores/${uid}/name`] = this.players[uid].name;
    }
    await this.write(ups);
  }

  // Everything the report needs
  async collectResults() {
    const all = (await this.db.get(this.base)) || {};
    return { meta: all.meta || {}, players: all.players || {}, answers: all.answers || {}, results: all.results || {}, scores: all.scores || {}, plan: this.plan, log: this.priv.log, revealed: this.priv.revealed, teams: this.priv.teams, mode: this.priv.mode, title: this.priv.title };
  }
}

export const BADGES = {
  perfect: { icon: '💯', name: 'Perfect Score' }, grammar: { icon: '📐', name: 'Grammar Master' }, vocab: { icon: '🧭', name: 'Vocabulary Explorer' },
  reader: { icon: '📚', name: 'Super Reader' }, speller: { icon: '🐝', name: 'Spelling Star' }, thinker: { icon: '🧠', name: 'Smart Thinker' },
  champion: { icon: '🏆', name: 'Revision Champion' }, explorer: { icon: '🌟', name: 'Revision Explorer' },
};

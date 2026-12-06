// ============================================================
//  GAME CATALOG + GAME ENGINE (pure logic, shared by teacher & student)
// ============================================================
import { rng, shuffle, norm } from './util.js';

const ANY_Q = ['mcq', 'tf', 'fill', 'vocab', 'reading', 'spelling', 'detective', 'correct', 'mistake', 'build', 'unscramble'];
const CHOICE_Q = ['mcq', 'tf', 'fill', 'vocab', 'reading', 'spelling'];

export const GAMES = {
  treasure:   { name: 'Treasure Hunt', icon: '🗺️', theme: 'treasure', formats: ['mcq', 'fill', 'vocab', 'reading', 'spelling', 'detective', 'tf'], count: 6, blurb: 'Sail from island to island. Every answer opens a treasure chest.', how: 'Answer each question to open the chest on the next island. Correct answers collect gems!' },
  castle:     { name: 'Escape the Castle', icon: '🏰', theme: 'castle', formats: ['unscramble', 'detective', 'fill', 'mistake', 'build', 'correct'], count: 5, blurb: 'Solve a puzzle at each locked door to escape together.', how: 'Each door has a puzzle lock. Solve it, and when your teacher reveals the answer the door opens.' },
  wheel:      { name: 'Spin the Wheel', icon: '🎡', theme: 'wheel', formats: ANY_Q, count: 8, picker: true, blurb: 'The teacher spins; the wheel chooses the next question.', how: 'Watch the wheel spin! Answer the question it lands on.' },
  millionaire:{ name: 'Millionaire Challenge', icon: '💎', theme: 'millionaire', formats: ['mcq', 'vocab', 'reading', 'fill', 'spelling'], count: 8, ladder: true, blurb: 'Climb the money ladder with harder and harder questions.', how: 'Each question is worth more points. Your teacher may use 50:50 or Ask the Class.' },
  detective:  { name: 'Word Detective', icon: '🔍', theme: 'detective', formats: ['detective'], count: 6, blurb: 'Read the clue, find the secret word.', how: 'Read the clue and type the secret word. Your teacher can reveal a hint.' },
  match:      { name: 'Match It', icon: '🔗', theme: 'match', formats: ['match'], count: 2, blurb: 'Connect each word with its meaning.', how: 'Tap a word, then tap its meaning to connect them. Send when all are matched.' },
  builder:    { name: 'Sentence Builder', icon: '🧱', theme: 'builder', formats: ['build'], count: 5, blurb: 'Stack word blocks into a correct sentence.', how: 'Tap the word blocks in the right order to build the sentence.' },
  mistake:    { name: 'Find the Mistake', icon: '🐞', theme: 'mistake', formats: ['mistake'], count: 6, blurb: 'Catch the bug hiding in each sentence.', how: 'One word is wrong. Tap the wrong word!' },
  missing:    { name: 'The Missing Word', icon: '🧩', theme: 'missing', formats: ['fill'], count: 6, blurb: 'Fill the gap in each sentence.', how: 'Choose (or type) the word that completes the sentence.' },
  tfarena:    { name: 'True or False Arena', icon: '⚡', theme: 'arena', formats: ['tf'], count: 8, timer: 15, blurb: 'Lightning-fast true or false decisions.', how: 'Decide quickly: TRUE or FALSE?' },
  memory:     { name: 'Memory Match', icon: '🃏', theme: 'memory', formats: ['memory'], count: 1, blurb: 'Flip the cards and find the pairs.', how: 'Flip two cards at a time. Find each word and its meaning.' },
  unscramble: { name: 'Unscramble Challenge', icon: '🔤', theme: 'unscramble', formats: ['unscramble'], count: 6, blurb: 'Put the jumbled letters back in order.', how: 'Tap the letters in the right order to spell the word.' },
  race:       { name: 'Grammar Race', icon: '🏎️', theme: 'race', formats: ['fill', 'mcq', 'tf', 'mistake'], prefer: /grammar/i, count: 8, timer: 20, blurb: 'Every correct answer moves your car forward.', how: 'Answer correctly to zoom ahead. Your teacher starts and ends every round.' },
  champion:   { name: 'Who Wants to Be a Grammar Champion?', icon: '🏆', theme: 'champion', formats: ['mcq', 'fill', 'tf', 'mistake'], prefer: /grammar/i, count: 7, ladder: true, blurb: 'Win trophies on the grammar champion ladder.', how: 'Each round is worth a bigger trophy. Lifelines: 50:50 and Ask the Class.' },
  mystery:    { name: 'Mystery Box', icon: '🎁', theme: 'mystery', formats: ANY_Q, count: 9, picker: true, blurb: 'Open a box: a question and maybe a surprise!', how: 'Your teacher opens a box. Some boxes hide double points or bonus stars!' },
  jeopardy:   { name: 'Jeopardy Challenge', icon: '📺', theme: 'jeopardy', formats: CHOICE_Q.concat(['detective', 'mistake']), count: 12, picker: true, blurb: 'Pick a category and a point value.', how: 'Your teacher picks a category and points. Harder questions are worth more!' },
  crossword:  { name: 'Crossword Challenge', icon: '✏️', theme: 'crossword', formats: ['crossword'], count: 1, blurb: 'Fill the crossword with lesson words.', how: 'Tap a clue, then type the word into the boxes.' },
  wordsearch: { name: 'Word Search', icon: '🔎', theme: 'wordsearch', formats: ['wordsearch'], count: 1, blurb: 'Find the hidden lesson words.', how: 'Tap the first and last letter of each hidden word.' },
  correct:    { name: 'Correct the Sentence', icon: '✍️', theme: 'correct', formats: ['correct'], count: 5, blurb: 'Rewrite each sentence correctly.', how: 'Each sentence has a mistake. Type the correct sentence.' },
  boss:       { name: 'Final Boss Battle', icon: '🐉', theme: 'boss', formats: ANY_Q.concat(['match']), count: 10, mixed: true, blurb: 'Team up to defeat the Revision Dragon!', how: 'Every correct answer hits the dragon. Defeat it together!' },
  open:       { name: 'Writing Corner', icon: '📝', theme: 'writing', formats: ['open'], count: 1, blurb: 'A writing task your teacher marks.', how: 'Write your answer. Your teacher will read it.' },
};

export const STAGES = [
  { id: 'welcome', name: 'Welcome Challenge', icon: '👋', prefer: ['tfarena', 'wheel'] },
  { id: 'warmup', name: 'Warm-up Game', icon: '🔥', prefer: ['missing', 'treasure', 'wheel'] },
  { id: 'explore', name: 'Explore and Revise', icon: '🧭', prefer: ['match', 'detective', 'memory'] },
  { id: 'gamezone', name: 'Game Zone', icon: '🎮', prefer: ['mistake', 'builder', 'mystery', 'unscramble', 'jeopardy', 'race', 'wordsearch', 'crossword', 'castle', 'millionaire'] },
  { id: 'challenge', name: 'Challenge Zone', icon: '🚀', prefer: ['correct', 'champion', 'castle', 'millionaire'] },
  { id: 'boss', name: 'Final Boss Challenge', icon: '🐉', prefer: ['boss'] },
];

export const DIFF = { 1: 'Easy', 2: 'Medium', 3: 'Challenging' };
export const POINTS = { 1: 10, 2: 15, 3: 20 };

export function usable(q) { return !q.flag && !q.deleted && (q.answer != null || q.teacherMarked); }

export function compatible(type, bank) {
  const g = GAMES[type];
  return bank.filter(q => usable(q) && g.formats.includes(q.format));
}

// Pick questions for a game: spread across objectives, respect difficulty.
export function pickQuestions(type, bank, { count, difficulty = 'mixed', seed = 1, exclude = new Set() } = {}) {
  const g = GAMES[type];
  let pool = compatible(type, bank);
  if (g.prefer && pool.some(q => g.prefer.test(q.objective))) pool = pool.filter(q => g.prefer.test(q.objective)).concat(pool.filter(q => !g.prefer.test(q.objective) && q.objective !== 'Vocabulary'));
  if (difficulty !== 'mixed') {
    const d = Number(difficulty);
    const exact = pool.filter(q => q.difficulty === d);
    if (exact.length >= Math.min(count || g.count, pool.length) / 2) pool = exact.concat(pool.filter(q => q.difficulty !== d));
  }
  if (g.ladder) { const rich = pool.filter(q => q.kind !== 'choice' || q.options.length >= 3); if (rich.length >= Math.min(count || g.count, pool.length) * 0.7) pool = rich; }
  const fresh = pool.filter(q => !exclude.has(q.id)), used = pool.filter(q => exclude.has(q.id));
  const rnd = rng(seed);
  const byObj = new Map();
  for (const q of shuffle(fresh, rnd).concat(shuffle(used, rnd))) { if (!byObj.has(q.objective)) byObj.set(q.objective, []); byObj.get(q.objective).push(q); }
  const out = [];
  const n = Math.min(count || g.count, pool.length);
  const lists = [...byObj.values()];
  const seenPrompt = new Set();
  const dups = [];
  while (out.length < n && lists.some(l => l.length)) {
    for (const l of lists) {
      if (out.length >= n) break;
      const q = l.shift(); if (!q) continue;
      const sig = norm(q.prompt + (q.sentence || '') + (q.words || []).join(' ') + (q.tokens || []).join(''));
      if (seenPrompt.has(sig)) { dups.push(q); continue; }
      seenPrompt.add(sig); out.push(q);
    }
  }
  while (out.length < n && dups.length) out.push(dups.shift());
  if (g.ladder) out.sort((a, b) => a.difficulty - b.difficulty);
  return out.map(q => q.id);
}

export function newGame(type, bank, opts = {}) {
  const g = GAMES[type];
  return { id: 'g' + Math.random().toString(36).slice(2, 8), type, title: g.name, stage: opts.stage || 'gamezone', difficulty: opts.difficulty || 'mixed', count: opts.count || g.count, qids: pickQuestions(type, bank, { count: opts.count || g.count, difficulty: opts.difficulty, seed: opts.seed, exclude: opts.exclude }) };
}

// Automatic collection: every game the material can support.
export function autoCollection(bank, seed = 1) {
  const games = [];
  const used = new Set();
  for (const type of Object.keys(GAMES)) {
    if (type === 'open') continue;
    if (compatible(type, bank).length < (['match', 'memory', 'crossword', 'wordsearch'].includes(type) ? 1 : 3)) continue;
    const g = newGame(type, bank, { seed: seed + games.length, exclude: used });
    g.qids.forEach(id => used.add(id));
    games.push(g);
  }
  return games;
}

// Default teacher-paced lesson: one game per stage (teacher can change everything).
export function autoPlan(collection, maxGames = 7) {
  const avail = new Map(collection.map(g => [g.type, g]));
  const plan = [];
  for (const st of STAGES) {
    const t = st.prefer.find(p => avail.has(p) && !plan.some(x => x.type === p));
    if (t) plan.push({ ...avail.get(t), stage: st.id });
    if (st.id === 'gamezone') {
      const extra = st.prefer.filter(p => avail.has(p) && !plan.some(x => x.type === p)).slice(0, 2);
      extra.forEach(e => plan.push({ ...avail.get(e), stage: 'gamezone' }));
    }
  }
  return plan.slice(0, maxGames);
}

// ---------------------------------------------------------------------------
// Convert a bank question into a public payload (safe to send to students)
// and a private key (kept by the teacher until REVEAL).
export function toPlay(q, gameType, i, seed = 1) {
  const rnd = rng(seed + i * 7);
  const pub = { kind: q.kind, format: q.format, prompt: q.prompt, difficulty: q.difficulty, objective: q.objective, points: POINTS[q.difficulty] || 10 };
  const key = { answer: q.answer, accept: q.accept || [], explanation: q.explanation || '', hint: q.hint || '', teacherMarked: !!q.teacherMarked, qid: q.id };
  if (q.context) pub.context = q.context;
  if (q.kind === 'choice') {
    pub.options = q.options.slice();
    key.answerText = q.options[q.answer];
    if (q.format !== 'tf' && !['millionaire', 'champion'].includes(gameType) && q.options.length > 2) {
      const order = shuffle(q.options.map((_, k) => k), rnd);
      pub.options = order.map(k => q.options[k]); key.answer = order.indexOf(q.answer); key.answerText = pub.options[key.answer];
    }
  } else if (q.kind === 'text') {
    if (q.sentence) pub.sentence = q.sentence;
    if (q.pattern) pub.pattern = q.pattern;
    key.answerText = String(q.answer);
  } else if (q.kind === 'order') {
    pub.tokens = q.tokens.slice(); pub.unit = q.unit; key.answerText = q.answer;
  } else if (q.kind === 'tapword') {
    pub.words = q.words.slice(); key.answerText = `"${q.words[q.answer]}" should be "${q.correction}"`; key.correction = q.correction;
  } else if (q.kind === 'match') {
    pub.left = q.pairs.map(p => p[0]);
    let order = shuffle(q.pairs.map((_, k) => k), rnd);
    for (let t = 0; t < 8 && order.every((v, k) => v === k); t++) order = shuffle(order, rnd);
    pub.right = order.map(k => q.pairs[k][1]);
    key.answer = q.pairs.map((_, k) => order.indexOf(k)); // left k -> right index
    key.answerText = q.pairs.map(p => `${p[0]} = ${p[1]}`).join(' · ');
  } else if (q.kind === 'memory') {
    const cards = [];
    q.pairs.forEach((p, k) => { cards.push({ p: k, t: p[0], w: 1 }); cards.push({ p: k, t: p[1] }); });
    pub.cards = shuffle(cards, rnd); pub.pairs = q.pairs.length;
    key.answerText = q.pairs.map(p => `${p[0]} = ${p[1]}`).join(' · ');
  } else if (q.kind === 'wordsearch') {
    pub.grid = q.wordsearch.grid; pub.size = q.wordsearch.size; pub.words = q.wordsearch.words.slice();
    key.answer = q.wordsearch.words; key.placements = q.wordsearch.placements; key.answerText = q.wordsearch.words.join(', ');
  } else if (q.kind === 'crossword') {
    const cw = q.crossword;
    pub.cw = { rows: cw.rows, cols: cw.cols, entries: cw.entries.map(e => ({ num: e.num, dir: e.dir, r: e.r, c: e.c, len: e.len, clue: e.clue })) };
    key.answer = cw.entries; key.answerText = cw.entries.map(e => `${e.num} ${e.dir}: ${e.word}`).join(' · ');
  } else if (q.kind === 'open') {
    key.answerText = 'Teacher-marked';
  }
  return { pub, key };
}

const NUMS = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10' };
const STOPW = new Set('a an the is are was were he she it they his her their of to in on at and because with'.split(' '));
const content = s => norm(s).split(' ').map(w => NUMS[w] || w).filter(w => w && !STOPW.has(w));

// Returns a score fraction 0..1 (or null = waiting for teacher marking)
export function evaluate(pub, key, v) {
  if (v == null) return 0;
  switch (pub.kind) {
    case 'choice': return Number(v) === Number(key.answer) ? 1 : 0;
    case 'text': {
      const ans = [String(key.answer), ...(key.accept || [])];
      if (ans.some(a => norm(a) === norm(v))) return 1;
      if (pub.format === 'reading' || pub.format === 'open') {
        const want = content(key.answer), got = new Set(content(v));
        if (want.length >= 1 && want.filter(w => got.has(w)).length / want.length >= 0.75) return 1;
      }
      return 0;
    }
    case 'order': return pub.unit === 'letter' ? (norm(String(v).replace(/\s/g, '')) === norm(key.answer) ? 1 : 0) : (norm(v) === norm(key.answer) ? 1 : 0);
    case 'tapword': return Number(v && v.idx != null ? v.idx : v) === Number(key.answer) ? 1 : 0;
    case 'match': {
      const a = key.answer; let ok = 0;
      a.forEach((r, l) => { if (v && Number(v[l]) === r) ok++; });
      return ok / a.length;
    }
    case 'memory': return v && v.done ? 1 : Math.min(1, (v && v.found || 0) / (pub.pairs || 1));
    case 'wordsearch': {
      const found = new Set((v && v.found || []).map(w => w.toUpperCase()));
      return key.answer.filter(w => found.has(w)).length / key.answer.length;
    }
    case 'crossword': {
      const cells = (v && v.cells) || {};
      let ok = 0;
      for (const e of key.answer) {
        let good = true;
        for (let i = 0; i < e.len; i++) { const r = e.r + (e.dir === 'down' ? i : 0), c = e.c + (e.dir === 'across' ? i : 0); if ((cells[r + ',' + c] || '').toUpperCase() !== e.word[i]) { good = false; break; } }
        if (good) ok++;
      }
      return ok / key.answer.length;
    }
    case 'open': return null;
  }
  return 0;
}

// Human-readable version of a submitted answer (teacher monitor)
export function describeAnswer(pub, v) {
  if (v == null) return '';
  switch (pub.kind) {
    case 'choice': return pub.options[v] ?? String(v);
    case 'tapword': return pub.words[v && v.idx != null ? v.idx : v] + (v && v.fix ? ` → ${v.fix}` : '');
    case 'match': return pub.left.map((l, i) => `${l}→${v[i] != null ? pub.right[v[i]] : '?'}`).join(', ');
    case 'memory': return `${v.found || 0}/${pub.pairs} pairs, ${v.moves || 0} flips`;
    case 'wordsearch': return `${(v.found || []).length}/${pub.words.length}: ${(v.found || []).join(', ')}`;
    case 'crossword': return `${Object.keys(v.cells || {}).length} letters filled`;
    default: return String(v);
  }
}

// Game-specific scoring multipliers and board setups
export function boardFor(type, items, seed = 1) {
  const rnd = rng(seed);
  if (type === 'jeopardy') {
    const cats = [...new Set(items.map(it => shortObj(it.pub.objective)))].slice(0, 5);
    return { kind: 'jeopardy', cells: items.map((it, i) => ({ i, cat: cats.includes(shortObj(it.pub.objective)) ? shortObj(it.pub.objective) : cats[i % cats.length], pts: it.pub.difficulty * 100 })), cats, used: {} };
  }
  if (type === 'mystery') {
    const surprises = ['double', 'star', 'bonus', 'double', 'hint', 'star'];
    const s = {}; shuffle(items.map((_, i) => i), rnd).slice(0, Math.ceil(items.length / 3)).forEach((i, k) => { s[i] = surprises[k % surprises.length]; });
    return { kind: 'mystery', boxes: items.length, surprise: s, used: {} };
  }
  if (type === 'wheel') return { kind: 'wheel', segments: items.length, used: {} };
  if (type === 'boss') return { kind: 'boss', max: items.length * 100, hp: items.length * 100 };
  if (type === 'millionaire' || type === 'champion') return { kind: 'ladder', steps: items.map((_, i) => (type === 'champion' ? (i + 1) * 100 : [100, 200, 500, 1000, 2000, 4000, 8000, 16000, 32000, 64000, 125000, 250000, 500000, 1000000][i] || (i + 1) * 1000)) };
  return { kind: type };
}
export const shortObj = o => String(o || 'General').replace(/^Grammar:\s*/, '').replace('Reading comprehension', 'Reading').slice(0, 22);

export function multiplier(type, board, i) {
  if (type === 'mystery' && board && board.surprise && board.surprise[i] === 'double') return 2;
  if (type === 'jeopardy' && board && board.cells) { const c = board.cells.find(x => x.i === i); return c ? c.pts / 100 : 1; }
  if ((type === 'millionaire' || type === 'champion')) return 1 + i * 0.25;
  return 1;
}

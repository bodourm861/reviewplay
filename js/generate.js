// ============================================================
//  QUESTION BANK GENERATOR  (rule-based – no AI service, no cost)
//  Input : the structured analysis from analyze.js
//  Output: a question bank in many formats, each with answer key,
//          explanation, hint, difficulty and learning objective.
//  ACCURACY: every correct answer is taken from the uploaded material
//  (an answer key, a definition, an example sentence or a passage
//  sentence). Wrong options are produced by controlled changes that
//  are guaranteed to differ from the material. Anything the material
//  does not answer is flagged for the teacher instead of guessed.
// ============================================================
import { rng, shuffle, norm, cap } from './util.js';

const STOP = new Set('a an the and or but of to in on at for with from by is are was were be been am i you he she it we they my your his her its our their this that these those there here not no yes do does did has have had can will would could should so as if then than very too also just all some many much more most one two three four five six seven eight nine ten every each into out up down over under after before when where what who why how which while because about across near next only own same such us them him me let s t'.split(' '));
const VOWEL = /^[aeiou]/i;
const IRREG_PAST = { went: 'goed', ate: 'eated', saw: 'seed', ran: 'runned', came: 'comed', took: 'taked', made: 'maked', had: 'haved', got: 'getted', said: 'sayed', gave: 'gived', found: 'finded', bought: 'buyed', wrote: 'writed', drank: 'drinked', swam: 'swimmed', flew: 'flyed', slept: 'sleeped', felt: 'feeled', sat: 'sitted', stayed: 'stayed', began: 'beginned', brought: 'bringed', caught: 'catched', taught: 'teached', thought: 'thinked', told: 'telled', knew: 'knowed', drew: 'drawed', rode: 'rided', woke: 'waked', wore: 'weared', sang: 'singed' };
const SWAPS = [
  ['is', 'are', ['is', 'are', 'am']], ['are', 'is', ['are', 'is', 'am']], ['am', 'is', ['am', 'is', 'are']],
  ['was', 'were', ['was', 'were']], ['were', 'was', ['were', 'was']],
  ['has', 'have', ['has', 'have']], ['have', 'has', ['have', 'has']],
  ['does', 'do', ['does', 'do']], ['do', 'does', ['do', 'does']],
  ["doesn't", "don't", ["doesn't", "don't"]], ["don't", "doesn't", ["don't", "doesn't"]],
  ['this', 'these', ['this', 'these']], ['these', 'this', ['these', 'this']],
  ['that', 'those', ['that', 'those']], ['those', 'that', ['those', 'that']],
];
const NUMWORD = /^(two|three|four|five|six|seven|eight|nine|ten|many|several|\d+)$/i;
const PRON_3 = /^(he|she|it)$/i;
const PRON_BASE = /^(i|you|we|they)$/i;
const NOT_VERB = /^(can|could|will|would|should|must|may|might|are|were|was|am|is|do|did|does|don't|didn't|have|had|always|often|never|usually|sometimes|also|all|both|really|just|still|like|to)$/i;

const tokens = s => s.split(/\s+/).filter(Boolean);
const bare = w => w.replace(/^[^A-Za-z0-9']+|[^A-Za-z0-9']+$/g, '');
const keepCase = (orig, rep) => /^[A-Z]/.test(orig) ? cap(rep) : rep;
function sForm(v) { if (/(s|sh|ch|x|z|o)$/.test(v)) return v + 'es'; if (/[^aeiou]y$/.test(v)) return v.slice(0, -1) + 'ies'; return v + 's'; }
function baseForm(v) {
  if (v === 'has') return 'have'; if (v === 'does') return 'do'; if (v === 'goes') return 'go';
  if (/ies$/.test(v)) return v.slice(0, -3) + 'y';
  if (/(sh|ch|x|ss|z)es$/.test(v)) return v.slice(0, -2);
  if (/[^s]s$/.test(v)) return v.slice(0, -1);
  return null;
}

// --- grammar mutations: return {wrong, idx, right, options} or null ------------
export function mutations(sentence, priorityText = '') {
  const t = tokens(sentence);
  const out = [];
  const pri = new Set(priorityText.toLowerCase().split(/[^a-z']+/).filter(Boolean));
  const priText = priorityText.toLowerCase();
  for (let i = 0; i < t.length; i++) {
    const w = bare(t[i]), lw = w.toLowerCase();
    if (!w) continue;
    const put = (rep, kind, options, score = 1) => {
      const nt = t.slice(); nt[i] = t[i].replace(w, keepCase(w, rep));
      out.push({ wrong: nt.join(' '), idx: i, right: w, wrongWord: keepCase(w, rep), kind, options: options.map(o => keepCase(w, o)), score: score + (pri.has(lw) && lw.length > 1 ? 3 : 0) + (priText.includes(kind) ? 3 : 0) });
    };
    for (const [a, b, opts] of SWAPS) if (lw === a) put(b, 'agreement', opts, 2);
    const next = bare(t[i + 1] || '');
    if (lw === 'a' && next && !VOWEL.test(next) && !/^h(our|onest|onour)/i.test(next)) put('an', 'a/an', ['a', 'an'], 2);
    if (lw === 'an' && next && VOWEL.test(next)) put('a', 'a/an', ['a', 'an'], 2);
    if (IRREG_PAST[lw] && IRREG_PAST[lw] !== lw && IRREG_PAST[lw]) put(IRREG_PAST[lw], 'past simple', [lw, IRREG_PAST[lw]], 2);
    const prev = bare(t[i - 1] || '');
    if (i > 0 && (PRON_3.test(prev) || (i === 1 && /^[A-Z][a-z]+$/.test(prev) && !/^(The|My|Our|There|We|They|I|You|A|An|This|That|These|Those|Every|Some|Many|His|Her|Their|Its|One)$/.test(prev)))) {
      const b = baseForm(lw);
      if (b && !NOT_VERB.test(lw) && lw.length > 2 && /^[a-z]+$/.test(lw)) put(b, 'present simple', [lw, b], 2);
    }
    if (i > 0 && PRON_BASE.test(prev) && /^[a-z]{3,}$/.test(lw) && !NOT_VERB.test(lw) && !/(ed|ing|s)$/.test(lw)) put(sForm(lw), 'present simple', [lw, sForm(lw)], 1);
    if (i > 0 && NUMWORD.test(prev) && /^[a-z]{3,}[^s]s$/.test(lw)) put(lw.slice(0, -1), 'plurals', [lw, lw.slice(0, -1)], 1);
  }
  return out.sort((a, b) => b.score - a.score);
}

// --- spelling distractors ------------------------------------------------------
export function misspell(word, rnd) {
  const w = word.toLowerCase(), out = new Set();
  const vowels = { a: 'e', e: 'i', i: 'e', o: 'u', u: 'o' };
  for (let i = 1; i < w.length - 1; i++) {
    if (w[i] === w[i + 1]) out.add(w.slice(0, i) + w.slice(i + 1));                     // undouble
    if (!'aeiou'.includes(w[i]) && 'aeiou'.includes(w[i + 1] || '') && w[i] !== w[i - 1] && i < w.length - 2) out.add(w.slice(0, i + 1) + w[i] + w.slice(i + 1)); // double
    if (vowels[w[i]] && i > 0 && i < w.length - 2) out.add(w.slice(0, i) + vowels[w[i]] + w.slice(i + 1));  // vowel swap
  }
  if (/ie/.test(w)) out.add(w.replace('ie', 'ei'));
  if (/ei/.test(w)) out.add(w.replace('ei', 'ie'));
  if (/y$/.test(w)) out.add(w.slice(0, -1) + 'ey');
  if (/e$/.test(w) && w.length > 4) out.add(w.slice(0, -1));
  if (/au/.test(w)) out.add(w.replace('au', 'aw'));
  if (/ou/.test(w)) out.add(w.replace('ou', 'u'));
  out.delete(w); out.delete(w + 's'); out.delete(w + 'es'); out.delete(w.replace(/is$/, 'es'));
  return shuffle([...out].filter(x => x.length >= 3), rnd);
}

function contentWords(sentence, vocab = []) {
  const vw = vocab.map(v => v.toLowerCase());
  return tokens(sentence).map((t, i) => ({ t, w: bare(t), i }))
    .filter(x => x.w.length >= 3 && !STOP.has(x.w.toLowerCase()) && !/^\d+$/.test(x.w))
    .map(x => ({ ...x, vocab: vw.includes(x.w.toLowerCase()), proper: x.i > 0 && /^[A-Z]/.test(x.w) }));
}

function negate(sentence) {
  const t = tokens(sentence);
  for (let i = 0; i < t.length; i++) {
    const lw = bare(t[i]).toLowerCase();
    if (/^(is|are|was|were|can|could|will)$/.test(lw)) {
      if (bare(t[i + 1] || '').toLowerCase() === 'not') { const nt = t.slice(); nt.splice(i + 1, 1); return nt.join(' '); }
      const nt = t.slice(); nt.splice(i + 1, 0, 'not'); return nt.join(' ');
    }
  }
  return null;
}

// --- crossword layout ----------------------------------------------------------
export function layoutCrossword(entries, rnd) {
  const words = entries.map(e => ({ ...e, word: e.word.toUpperCase().replace(/[^A-Z]/g, '') })).filter(e => e.word.length >= 3 && e.word.length <= 12)
    .sort((a, b) => b.word.length - a.word.length);
  const grid = new Map(); const placed = [];
  const key = (r, c) => r + ',' + c;
  const canPlace = (w, r, c, dir) => {
    let hits = 0;
    for (let i = 0; i < w.length; i++) {
      const rr = r + (dir === 'down' ? i : 0), cc = c + (dir === 'across' ? i : 0);
      const ch = grid.get(key(rr, cc));
      if (ch && ch !== w[i]) return false;
      if (ch) hits++;
      else {
        const n1 = dir === 'across' ? grid.get(key(rr - 1, cc)) : grid.get(key(rr, cc - 1));
        const n2 = dir === 'across' ? grid.get(key(rr + 1, cc)) : grid.get(key(rr, cc + 1));
        if (n1 || n2) return false;
      }
    }
    const before = dir === 'across' ? key(r, c - 1) : key(r - 1, c);
    const after = dir === 'across' ? key(r, c + w.length) : key(r + w.length, c);
    if (grid.get(before) || grid.get(after)) return false;
    return placed.length === 0 || hits > 0;
  };
  const put = (e, r, c, dir) => { for (let i = 0; i < e.word.length; i++) grid.set(key(r + (dir === 'down' ? i : 0), c + (dir === 'across' ? i : 0)), e.word[i]); placed.push({ ...e, r, c, dir }); };
  for (const e of words) {
    if (!placed.length) { put(e, 0, 0, 'across'); continue; }
    let done = false;
    for (const p of shuffle(placed, rnd)) {
      for (let i = 0; i < e.word.length && !done; i++) for (let j = 0; j < p.word.length && !done; j++) {
        if (e.word[i] !== p.word[j]) continue;
        const dir = p.dir === 'across' ? 'down' : 'across';
        const r = p.dir === 'across' ? p.r - i : p.r + j;
        const c = p.dir === 'across' ? p.c + j : p.c - i;
        if (canPlace(e.word, r, c, dir)) { put(e, r, c, dir); done = true; }
      }
      if (done) break;
    }
  }
  if (!placed.length) return null;
  const minR = Math.min(...placed.map(p => p.r)), minC = Math.min(...placed.map(p => p.c));
  placed.forEach(p => { p.r -= minR; p.c -= minC; });
  const rows = Math.max(...placed.map(p => p.r + (p.dir === 'down' ? p.word.length : 1)));
  const cols = Math.max(...placed.map(p => p.c + (p.dir === 'across' ? p.word.length : 1)));
  // numbering
  const starts = [...placed].sort((a, b) => a.r - b.r || a.c - b.c);
  let n = 0; const numAt = {};
  for (const p of starts) { const k = key(p.r, p.c); if (!numAt[k]) numAt[k] = ++n; p.num = numAt[k]; }
  return { rows, cols, entries: placed.map(p => ({ num: p.num, dir: p.dir, r: p.r, c: p.c, len: p.word.length, clue: p.clue, word: p.word })) };
}

// --- word search ---------------------------------------------------------------
export function layoutWordSearch(words, rnd, size = 10) {
  const W = words.map(w => w.toUpperCase().replace(/[^A-Z]/g, '')).filter(w => w.length >= 3 && w.length <= 12);
  size = Math.max(size, ...W.map(w => w.length));
  const grid = Array.from({ length: size }, () => Array(size).fill(''));
  const dirs = [[0, 1], [1, 0], [1, 1], [-1, 1]];
  const placed = [];
  for (const w of W) {
    let ok = false;
    for (let tries = 0; tries < 200 && !ok; tries++) {
      const [dr, dc] = dirs[Math.floor(rnd() * dirs.length)];
      const r0 = Math.floor(rnd() * size), c0 = Math.floor(rnd() * size);
      const r1 = r0 + dr * (w.length - 1), c1 = c0 + dc * (w.length - 1);
      if (r1 < 0 || r1 >= size || c1 >= size) continue;
      let fits = true;
      for (let i = 0; i < w.length; i++) { const ch = grid[r0 + dr * i][c0 + dc * i]; if (ch && ch !== w[i]) { fits = false; break; } }
      if (!fits) continue;
      for (let i = 0; i < w.length; i++) grid[r0 + dr * i][c0 + dc * i] = w[i];
      placed.push({ word: w, r: r0, c: c0, dr, dc }); ok = true;
    }
  }
  const abc = 'ABCDEFGHIJKLMNOPRSTUWY';
  for (const row of grid) for (let c = 0; c < size; c++) if (!row[c]) row[c] = abc[Math.floor(rnd() * abc.length)];
  return { size, grid: grid.map(r => r.join('')), words: placed.map(p => p.word), placements: placed };
}

// ============================================================================
export function generateBank(A, opts = {}) {
  const rnd = rng(opts.seed || 'reviewplay');
  const bank = [];
  let n = 0;
  const seen = new Set();
  const add = (q) => {
    const sig = q.format + '|' + norm(q.prompt) + '|' + norm(JSON.stringify([q.answer, q.words, q.sentence, q.options && q.options.slice().sort(), q.pairs]));
    if (seen.has(sig)) return null;
    seen.add(sig);
    q.id = 'q' + (++n);
    q.origin = q.origin || 'generated';
    q.difficulty = q.difficulty || 2;
    q.objective = q.objective || 'General';
    bank.push(q);
    return q;
  };
  const vocab = A.vocab.filter(v => v.word && v.def);
  const vocabWords = vocab.map(v => v.word);
  const ruleFor = obj => (A.rules.find(r => r.objective === obj) || {}).text || '';

  // 1) Questions that already exist in the material ----------------------------
  const readingAnswers = A.questions.filter(q => q.objective === 'Reading comprehension' && q.type === 'open' && q.answer != null);
  for (const q of A.questions) {
    const base = { origin: 'extracted', objective: q.objective, source: q.raw, page: q.page, explanation: q.answerFrom === 'key' ? 'From the answer key of your revision sheet.' : (q.answer != null ? 'From your revision sheet.' : '') };
    if (ruleFor(q.objective)) base.explanation = ruleFor(q.objective);
    if (q.type === 'tf') {
      add({ ...base, format: 'tf', kind: 'choice', prompt: q.prompt, options: ['True', 'False'], answer: q.answer == null ? null : (q.answer ? 0 : 1), difficulty: 1, flag: q.flag });
    } else if (q.type === 'mcq') {
      add({ ...base, format: q.circle ? 'fill' : 'mcq', kind: 'choice', prompt: q.prompt, options: q.options.map(o => o.text), answer: q.answer, difficulty: q.options.length <= 2 ? 1 : 2, flag: q.flag });
    } else if (q.type === 'fill') {
      add({ ...base, format: 'fill', kind: 'text', prompt: q.prompt, answer: q.answer, accept: q.answer ? [q.answer] : [], difficulty: 3, flag: q.flag });
    } else if (q.type === 'open') {
      const passage = A.passages[0];
      const fmt = q.objective === 'Reading comprehension' ? 'reading' : 'open';
      const qq = add({ ...base, format: fmt, kind: 'text', prompt: q.prompt, answer: q.answer, accept: q.answer ? [q.answer] : [], difficulty: 3, flag: q.flag, context: fmt === 'reading' && passage ? passage.title : undefined, explanation: q.answer ? 'From your revision sheet.' : '' });
      // multiple-choice version of a comprehension question (answers of the other questions are the distractors)
      if (qq && q.answer != null && fmt === 'reading' && readingAnswers.length >= 3) {
        const others = shuffle(readingAnswers.filter(o => o !== q), rnd).slice(0, 2).map(o => cap(o.answer));
        const options = shuffle([cap(q.answer), ...others], rnd);
        add({ ...base, format: 'reading', kind: 'choice', prompt: q.prompt, options, answer: options.indexOf(cap(q.answer)), difficulty: 2, context: passage ? passage.title : undefined, explanation: 'From your revision sheet.' });
      }
    }
  }

  // 2) Vocabulary --------------------------------------------------------------
  if (vocab.length >= 3) {
    for (const v of vocab) {
      const others = shuffle(vocab.filter(o => o !== v), rnd);
      const expl = `"${v.word}" means ${v.def}.`;
      const o3 = shuffle([v.word, ...others.slice(0, 2).map(o => o.word)], rnd);
      add({ format: 'vocab', kind: 'choice', prompt: `Which word means: "${cap(v.def)}"?`, options: o3, answer: o3.indexOf(v.word), explanation: expl, hint: `It starts with "${v.word[0]}".`, difficulty: 1, objective: 'Vocabulary', source: v.src });
      if (others.length >= 3) {
        const o4 = shuffle([v.def, ...others.slice(0, 3).map(o => o.def)], rnd).map(cap);
        add({ format: 'vocab', kind: 'choice', prompt: `What does "${v.word}" mean?`, options: o4, answer: o4.indexOf(cap(v.def)), explanation: expl, difficulty: 2, objective: 'Vocabulary', source: v.src });
      }
      add({ format: 'tf', kind: 'choice', prompt: `"${cap(v.word)}" means ${v.def}.`, options: ['True', 'False'], answer: 0, explanation: expl, difficulty: 1, objective: 'Vocabulary', source: v.src });
      const wrong = others[0];
      add({ format: 'tf', kind: 'choice', prompt: `"${cap(v.word)}" means ${wrong.def}.`, options: ['True', 'False'], answer: 1, explanation: expl + ` (${wrong.def} = "${wrong.word}")`, difficulty: 1, objective: 'Vocabulary', source: v.src });
      if (/^[A-Za-z]+$/.test(v.word)) {
        add({ format: 'detective', kind: 'text', prompt: cap(v.def) + '.', answer: v.word, accept: [v.word], pattern: v.word[0].toUpperCase() + ' ' + '_ '.repeat(v.word.length - 1).trim(), explanation: expl, hint: `${v.word.length} letters, starts with "${v.word[0].toUpperCase()}".`, difficulty: 2, objective: 'Vocabulary', source: v.src });
        if (v.word.length >= 3 && v.word.length <= 11) add({ format: 'unscramble', kind: 'order', unit: 'letter', prompt: `Unscramble the word: ${cap(v.def)}.`, tokens: scramble(v.word, rnd), answer: v.word, explanation: expl, hint: `It starts with "${v.word[0]}".`, difficulty: v.word.length > 6 ? 3 : 2, objective: 'Vocabulary', source: v.src });
      }
      // vocabulary in context
      const sents = [v.example, ...A.examples.map(e => e.sentence), ...A.passages.flatMap(p => p.sentences)].filter(Boolean)
        .filter(s => new RegExp('\\b' + v.word + '\\b', 'i').test(s));
      for (const s of sents.slice(0, 2)) {
        const prompt = s.replace(new RegExp('\\b' + v.word + '\\b', 'i'), '______');
        const opts = shuffle([v.word, ...others.slice(0, 2).map(o => o.word)], rnd);
        add({ format: 'fill', kind: 'choice', prompt, options: opts, answer: opts.indexOf(v.word), explanation: `"${s}" – ${expl}`, hint: `It starts with "${v.word[0]}".`, difficulty: 2, objective: 'Vocabulary', source: s });
      }
    }
    // matching / memory sets
    const groups = chunk(shuffle(vocab, rnd), 4, 3);
    groups.forEach((g, gi) => {
      add({ format: 'match', kind: 'match', prompt: 'Match each word with its meaning.', pairs: g.map(v => [v.word, cap(v.def)]), answer: g.map(v => v.word), explanation: g.map(v => `${v.word} = ${v.def}`).join('; '), difficulty: g.length > 4 ? 3 : 2, objective: 'Vocabulary', source: 'Vocabulary list' });
    });
    chunk(shuffle(vocab, rnd), 6, 3).forEach(g => {
      add({ format: 'memory', kind: 'memory', prompt: 'Find the matching pairs: word + meaning.', pairs: g.map(v => [v.word, cap(v.def)]), answer: g.map(v => v.word), explanation: g.map(v => `${v.word} = ${v.def}`).join('; '), difficulty: 2, objective: 'Vocabulary', source: 'Vocabulary list' });
    });
    const cw = layoutCrossword(vocab.map(v => ({ word: v.word, clue: cap(v.def) })), rnd);
    if (cw && cw.entries.length >= 3) add({ format: 'crossword', kind: 'crossword', prompt: 'Complete the crossword using the clues.', crossword: cw, answer: cw.entries.map(e => e.word), explanation: cw.entries.map(e => `${e.num} ${e.dir}: ${e.word}`).join('; '), difficulty: 3, objective: 'Vocabulary', source: 'Vocabulary list' });
  }
  const wsWords = [...new Set([...vocabWords, ...A.spelling].filter(w => /^[A-Za-z]{3,10}$/.test(w)).map(w => w.toLowerCase()))];
  if (wsWords.length >= 4) {
    for (const g of chunk(wsWords, 8, 4).slice(0, 2)) {
      const ws = layoutWordSearch(g, rnd, 10);
      add({ format: 'wordsearch', kind: 'wordsearch', prompt: 'Find the hidden words from the lesson.', wordsearch: ws, answer: ws.words, explanation: 'Words: ' + ws.words.join(', '), difficulty: 1, objective: A.spelling.length ? 'Spelling' : 'Vocabulary', source: 'Lesson words' });
    }
  }

  // 3) Spelling ----------------------------------------------------------------
  const spellWords = [...new Set([...A.spelling, ...vocabWords.filter(w => /^[A-Za-z]{4,}$/.test(w))])];
  for (const w of spellWords) {
    const bad = misspell(w, rnd).filter(b => !spellWords.map(s => s.toLowerCase()).includes(b));
    const obj = A.spelling.includes(w) ? 'Spelling' : 'Vocabulary';
    if (bad.length >= 2) {
      const opts = shuffle([w, ...bad.slice(0, 2)], rnd);
      add({ format: 'spelling', kind: 'choice', prompt: 'Which word is spelled correctly?', options: opts, answer: opts.indexOf(w), explanation: `The correct spelling is "${w}".`, difficulty: 2, objective: obj, source: w });
    }
    if (A.spelling.includes(w) && w.length >= 4 && w.length <= 11) add({ format: 'unscramble', kind: 'order', unit: 'letter', prompt: 'Unscramble the letters to spell a word from the lesson.', tokens: scramble(w, rnd), answer: w, explanation: `The word is "${w}".`, hint: `It starts with "${w[0]}".`, difficulty: w.length > 6 ? 3 : 2, objective: 'Spelling', source: w });
  }

  // 4) Grammar from correct sentences -------------------------------------------
  const correctSentences = [];
  for (const e of A.examples) correctSentences.push({ s: e.sentence, objective: e.objective, src: e.src });
  for (const q of A.questions) {
    if (q.type === 'mcq' && q.answer != null && /______/.test(q.prompt) && q.objective !== 'Vocabulary' && q.objective !== 'Reading comprehension') {
      correctSentences.push({ s: q.prompt.replace('______', q.options[q.answer].text), objective: q.objective, src: q.raw, fromQ: true });
    }
  }
  const grammarObjs = new Set(A.rules.map(r => r.objective));
  for (const { s, objective, src, fromQ } of correctSentences) {
    if (!/[A-Za-z]/.test(s) || tokens(s).length < 3) continue;
    const isGrammar = grammarObjs.has(objective) || /^Grammar/.test(objective);
    const rule = ruleFor(objective);
    const sentence = /[.!?]$/.test(s) ? s : s + '.';
    const muts = isGrammar ? mutations(sentence, (rule + ' ' + objective)) : [];
    const m = muts[0];
    if (m) {
      const expl = (rule ? rule + ' ' : '') + `Correct: "${sentence}"`;
      add({ format: 'mistake', kind: 'tapword', prompt: 'Tap the word that is wrong.', words: tokens(m.wrong), answer: m.idx, correction: m.right, explanation: expl, hint: rule, difficulty: 2, objective, source: src });
      add({ format: 'correct', kind: 'text', prompt: 'Correct this sentence:', sentence: m.wrong, answer: sentence, accept: [sentence], explanation: expl, hint: rule, difficulty: 3, objective, source: src });
      add({ format: 'tf', kind: 'choice', prompt: `This sentence is correct: "${m.wrong}"`, options: ['True', 'False'], answer: 1, explanation: expl, difficulty: 2, objective, source: src });
      if (!fromQ) {
        const opts = shuffle([...new Set(m.options.concat([m.right]))].slice(0, 3), rnd);
        const words = tokens(sentence); const bl = words.slice(); bl[m.idx] = bl[m.idx].replace(m.right, '______');
        add({ format: 'fill', kind: 'choice', prompt: bl.join(' '), options: opts, answer: opts.indexOf(m.right), explanation: expl, hint: rule, difficulty: 1, objective, source: src });
        add({ format: 'tf', kind: 'choice', prompt: `This sentence is correct: "${sentence}"`, options: ['True', 'False'], answer: 0, explanation: expl, difficulty: 1, objective, source: src });
      }
    }
    const tk = tokens(sentence);
    if (tk.length >= 4 && tk.length <= 11 && !fromQ) {
      add({ format: 'build', kind: 'order', unit: 'word', prompt: 'Put the words in the correct order.', tokens: scrambleTokens(tk, rnd), answer: sentence, explanation: (rule ? rule + ' ' : '') + `"${sentence}"`, hint: `The sentence starts with "${tk[0]}".`, difficulty: tk.length > 7 ? 3 : 2, objective, source: src });
    }
  }

  // 5) Reading passages ---------------------------------------------------------
  for (const p of A.passages) {
    const all = contentWords(p.text, vocabWords).map(x => x.w).filter(w => !/^[A-Z]/.test(w));
    const pool = [...new Set(all.map(w => w.toLowerCase()))];
    p.sentences.forEach((s, si) => {
      const cws = contentWords(s, vocabWords).filter(x => !x.proper && x.i > 0);
      const target = cws.find(x => x.vocab) || cws.sort((a, b) => b.w.length - a.w.length)[0];
      const ctx = p.title;
      if (target && pool.length >= 4) {
        const dis = shuffle(pool.filter(w => w !== target.w.toLowerCase() && !new RegExp('\\b' + w + '\\b', 'i').test(s)), rnd).slice(0, 2);
        if (dis.length === 2) {
          const tk = tokens(s); tk[target.i] = tk[target.i].replace(target.w, '______');
          const opts = shuffle([target.w.toLowerCase(), ...dis], rnd);
          add({ format: 'reading', kind: 'choice', prompt: 'According to the story: ' + tk.join(' '), options: opts, answer: opts.indexOf(target.w.toLowerCase()), explanation: `The story says: "${s}"`, hint: `Look at sentence ${si + 1} of "${p.title}".`, difficulty: 2, objective: 'Reading comprehension', context: ctx, source: s });
        }
      }
      add({ format: 'tf', kind: 'choice', prompt: s, options: ['True', 'False'], answer: 0, explanation: `The story says: "${s}"`, difficulty: 1, objective: 'Reading comprehension', context: ctx, source: s });
      const neg = negate(s);
      if (neg) add({ format: 'tf', kind: 'choice', prompt: neg, options: ['True', 'False'], answer: 1, explanation: `The story says: "${s}"`, difficulty: 2, objective: 'Reading comprehension', context: ctx, source: s });
    });
  }

  // 6) Writing tasks (teacher-marked) ---------------------------------------------
  for (const w of A.writing) add({ format: 'open', kind: 'open', prompt: w.prompt, answer: null, teacherMarked: true, explanation: 'Your teacher will check this answer.', difficulty: 3, objective: 'Writing', origin: 'extracted', source: w.prompt });

  // passages referenced by reading questions
  const passages = {};
  for (const p of A.passages) passages[p.title] = p.text;
  for (const q of bank) if (q.answer == null && !q.teacherMarked && !q.flag) q.flag = 'No answer found in the material';
  return { questions: bank, passages };
}

function chunk(arr, size, min) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  if (out.length > 1 && out[out.length - 1].length < min) { const last = out.pop(); out[out.length - 1].push(...last); }
  return out.filter(g => g.length >= min);
}
function scramble(word, rnd) {
  const letters = word.toLowerCase().split('');
  for (let t = 0; t < 10; t++) { const s = shuffle(letters, rnd); if (s.join('') !== letters.join('')) return s; }
  return letters.reverse();
}
function scrambleTokens(tk, rnd) {
  for (let t = 0; t < 10; t++) { const s = shuffle(tk, rnd); if (s.join(' ') !== tk.join(' ')) return s; }
  return tk.slice().reverse();
}

export const FORMAT_LABELS = {
  mcq: 'Multiple choice', tf: 'True or False', fill: 'Fill in the blank', match: 'Matching', correct: 'Sentence correction',
  build: 'Sentence construction', unscramble: 'Rearranging letters', mistake: 'Identify the mistake', reading: 'Reading comprehension',
  vocab: 'Vocabulary challenge', spelling: 'Spelling challenge', detective: 'Word clue', memory: 'Memory pairs', wordsearch: 'Word search',
  crossword: 'Crossword', open: 'Open answer (teacher-marked)',
};

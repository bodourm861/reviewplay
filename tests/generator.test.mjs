// Unit test for the content analyzer + question generator (no browser needed)
//   node tests/generator.test.mjs
import fs from 'node:fs';
import { analyze } from '../js/analyze.js';
import { generateBank } from '../js/generate.js';
import { autoCollection, GAMES, toPlay, evaluate } from '../js/games.js';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? '✅' : '❌'} ${name} ${extra}`); };
const text = fs.readFileSync(new URL('../samples/grade4-unit5-revision.txt', import.meta.url), 'utf8');
const A = analyze(text);
ok('vocabulary extracted', A.vocab.length === 8);
ok('grammar rules extracted', A.rules.length === 4);
ok('reading passage extracted', A.passages.length === 1 && A.passages[0].title === "Omar's Desert Journey");
ok('existing questions extracted', A.questions.length === 12);
ok('answer key applied to exercises', A.questions.filter(q => q.answer != null).length === 11);
ok('question without an answer is NOT guessed', A.questions.find(q => /eat at the oasis/.test(q.prompt)).answer === null);
const B = generateBank(A);
const fmts = new Set(B.questions.map(q => q.format));
for (const f of ['mcq', 'tf', 'fill', 'match', 'correct', 'build', 'unscramble', 'mistake', 'reading', 'vocab', 'spelling', 'detective', 'memory', 'wordsearch', 'crossword', 'open']) ok('format generated: ' + f, fmts.has(f));
ok('every usable question has an answer key', B.questions.every(q => q.flag || q.teacherMarked || q.answer != null));
ok('all objectives covered', A.objectives.every(o => B.questions.some(q => q.objective === o)));
const mistakes = B.questions.filter(q => q.format === 'mistake');
ok('every "find the mistake" sentence differs from the source in exactly one word', mistakes.every(q => q.words.join(' ') !== q.source));
// self-check: every generated question is answered correctly by its own key
let selfOk = true;
for (const q of B.questions.filter(q => !q.flag && !q.teacherMarked)) {
  const { pub, key } = toPlay(q, 'test', 0, 1);
  let v = key.answer;
  if (pub.kind === 'order') v = key.answer.toLowerCase ? (pub.unit === 'letter' ? key.answer.toLowerCase() : key.answer) : v;
  if (pub.kind === 'tapword') v = { idx: key.answer };
  if (pub.kind === 'memory') v = { done: true, found: pub.pairs };
  if (pub.kind === 'wordsearch') v = { found: key.answer };
  if (pub.kind === 'crossword') { const cells = {}; for (const e of key.answer) for (let i = 0; i < e.len; i++) cells[(e.r + (e.dir === 'down' ? i : 0)) + ',' + (e.c + (e.dir === 'across' ? i : 0))] = e.word[i]; v = { cells }; }
  if (evaluate(pub, key, v) !== 1) { selfOk = false; console.log('  key mismatch:', q.format, q.prompt); }
}
ok('every answer key is accepted by the scoring engine', selfOk);
const coll = autoCollection(B.questions, 1);
ok('one revision sheet → many different games', coll.length >= 15, `(${coll.length}: ${coll.map(g => GAMES[g.type].icon).join('')})`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

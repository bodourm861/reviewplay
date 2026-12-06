// ============================================================
//  CONTENT ANALYZER  (rule-based, runs entirely in the browser)
//  Turns the plain text extracted from a PDF / PPTX / DOCX / image
//  into structured educational content:
//   sections, objectives, vocabulary, grammar rules, examples,
//   reading passages, existing questions + answer key, spelling,
//   writing tasks.
//  Nothing is invented: every item keeps the source line it came from.
// ============================================================

const KW = {
  vocab: /\b(vocabulary|vocab|key words|new words|word list|words and meanings|glossary|meanings?|definitions?)\b/i,
  grammar: /\b(grammar|tenses?|present simple|past simple|present continuous|future|verbs?|nouns?|adjectives?|adverbs?|pronouns?|prepositions?|plurals?|articles?|a\s*\/\s*an|there is|there are|punctuation|capital letters|conjunctions?|comparatives?|superlatives?|possessives?|question words|has\s*\/\s*have|was\s*\/\s*were|is\s*\/\s*are|can\s*\/\s*can't|subject|sentence structure)\b/i,
  reading: /\b(reading|read the|passage|comprehension|story|text)\b/i,
  spelling: /\b(spelling|spell|dictation|phonics|sight words)\b/i,
  writing: /\b(writing|write about|composition|paragraph writing)\b/i,
  questions: /\b(exercise|activity|practice|quiz|test|questions?|choose|circle|underline|complete|fill|match|true or false|true\/false|tick|revision questions|worksheet|task)\b/i,
  key: /^(answer\s*key|answers|key|model answers|answer sheet)\b/i,
};
const HEAD_START = /^(unit|lesson|chapter|part|section|module|topic|theme|vocabulary|grammar|reading|spelling|writing|exercise|activity|practice|answer\s*key|answers|comprehension|phonics|revision|key words|new words|word list|quiz|task|worksheet)\b/i;
const LABELS = /^(example|examples|e\.g|eg|ex|answer|ans|note|rule|remember|tip|hint|name|date|class|grade|title|instructions?|teacher|score|mark|key|correct answer|word bank|words)$/i;
const INSTRUCTION = /^(read|answer|choose|circle|underline|write|match|complete|fill|look|tick|colour|color|listen|draw|use|put|find|copy|rewrite|correct|unscramble|order|arrange)\b/i;
const OPTION_START = /^\(?([a-dA-D])\s*[).]\s+\S/;

export function cleanText(raw) {
  return String(raw || '')
    .replace(/\r/g, '')
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
    .replace(/ /g, ' ').replace(/[\t ]+/g, ' ')
    .replace(/_{2,}|\.{4,}|…{2,}/g, '______')
    .split('\n').map(l => l.trim()).join('\n');
}

function stripBullet(l) { return l.replace(/^([•▪◦●■□➢►\-*·]|•)\s*/, '').trim(); }
const wordCount = s => (s.match(/[A-Za-z؀-ۿ0-9']+/g) || []).length;
const isSentence = s => /^[A-Z"'(]/.test(s) && /[.!?]["')]?$/.test(s) && wordCount(s) >= 3;

function isHeading(l, next) {
  if (!l || l.length > 80) return false;
  if (/^\d+\s*[.)]/.test(l) || OPTION_START.test(l)) return false;
  const wc = wordCount(l);
  if (HEAD_START.test(l) && wc <= 14 && !/[?]$/.test(l)) return true;
  if (wc > 7 || /[.?!,;]$/.test(l) || vocabPair(l)) return false;
  const words = l.split(/\s+/).filter(w => /[A-Za-z]/.test(w));
  if (!words.length) return false;
  const caps = words.filter(w => /^[A-Z0-9"']/.test(w) || /^(a|an|the|of|in|on|at|to|and|for|with|my|is|are)$/.test(w)).length;
  if (l === l.toUpperCase() && /[A-Z]{3}/.test(l)) return true;
  return caps === words.length && /^[A-Z]/.test(l) && (!next || !/^[a-z]/.test(next));
}

function sectionKind(heading) {
  if (KW.key.test(heading)) return 'key';
  if (KW.vocab.test(heading)) return 'vocab';
  if (KW.spelling.test(heading)) return 'spelling';
  if (/^(exercise|activity|practice|quiz|task)\b/i.test(heading) || /\b(choose|circle|underline|true or false|tick|fill in|complete the)\b/i.test(heading)) return 'questions';
  if (KW.grammar.test(heading)) return 'grammar';
  if (KW.reading.test(heading)) return 'reading';
  if (KW.writing.test(heading)) return 'writing';
  if (KW.questions.test(heading)) return 'questions';
  return 'general';
}

export function vocabPair(l) {
  const m = l.match(/^([A-Za-z][A-Za-z' \-]{0,32}?)\s*(?:\s[-–—=]\s|[-–—=:|]\s*|\s\|\s)\s*(.+)$/);
  if (!m) return null;
  const word = m[1].trim().replace(/[-–—]$/, '').trim(), def = m[2].trim();
  if (!word || LABELS.test(word) || wordCount(word) > 3 || wordCount(def) < 2) return null;
  if (/^\d/.test(word) || HEAD_START.test(word) && wordCount(word) === 1 && /^(unit|lesson|grammar|reading|spelling|writing|exercise)$/i.test(word)) return null;
  if (/^(we|you|they|he|she|it|i|there|this|the|a|an|my|our)$/i.test(word.split(' ')[0]) && wordCount(word) > 1) return null;
  return { word, def: def.replace(/[.;]$/, '') };
}

function parseOptions(l) {
  const out = [];
  const re = /\(?([a-dA-D])\s*[).]\s*(.+?)(?=\s+\(?[a-dA-D]\s*[).]\s|$)/g;
  let m;
  while ((m = re.exec(l))) {
    let txt = m[2].trim(), correct = false;
    if (/(✓|✔|\*|\(correct\))\s*$/.test(txt) || /^\*/.test(txt)) { correct = true; txt = txt.replace(/(✓|✔|\*|\(correct\))\s*$/, '').replace(/^\*/, '').trim(); }
    out.push({ letter: m[1].toLowerCase(), text: txt, correct });
  }
  return out;
}

function parseKeyLine(l) {
  const out = [];
  const re = /(\d+)\s*[.):-]\s*([^\d]+?)(?=\s*[,;]?\s+\d+\s*[.):-]|[,;]?\s*$)/g;
  let m;
  while ((m = re.exec(l))) out.push([Number(m[1]), m[2].trim().replace(/[,;.]$/, '')]);
  return out;
}

export function analyze(rawText, opts = {}) {
  const text = cleanText(rawText);
  let lines = text.split('\n').map(stripBullet);
  const result = {
    title: '', sections: [], vocab: [], rules: [], examples: [], passages: [], questions: [],
    spelling: [], writing: [], wordBank: [], objectives: [], stats: {}, warnings: [],
  };
  let page = 1;
  let sec = null, exercise = null, lastQ = null, passage = null, inKey = false, keyLabel = '_';
  const key = {}; // label -> {num: value}
  let secIndex = 0;

  function newSection(heading) {
    const kind = sectionKind(heading);
    sec = { id: 's' + (++secIndex), heading, kind, page, lines: [] };
    result.sections.push(sec);
    passage = null; lastQ = null;
    if (kind === 'key') { inKey = true; keyLabel = '_'; return; }
    inKey = false;
    exercise = { label: (heading.match(/^((exercise|activity|part|task|section)\s*[A-Z0-9]+)/i) || [])[1]?.toLowerCase() || heading.toLowerCase(), heading, sec, items: [] };
    if (kind === 'reading') exercise.label = 'reading';
  }
  function objectiveOf(s) {
    if (!s) return 'General';
    if (s.kind === 'vocab') return 'Vocabulary';
    if (s.kind === 'spelling') return 'Spelling';
    if (s.kind === 'grammar') return /grammar/i.test(s.heading) ? s.heading.replace(/\s*:\s*/, ': ') : 'Grammar: ' + s.heading;
    if (s.kind === 'reading') return 'Reading comprehension';
    if (s.kind === 'writing') return 'Writing';
    return 'General';
  }

  for (let i = 0; i < lines.length; i++) {
    let l = lines[i];
    const pm = l.match(/^-{2,}\s*(page|slide)\s*(\d+)\s*-{2,}$/i);
    if (pm) { page = Number(pm[2]); continue; }
    if (!l) { passage = passage && passage.text ? null : passage; continue; }
    if (!result.title && wordCount(l) <= 12 && !/[.?]$/.test(l)) {
      result.title = l;
      if (!/^(unit|lesson)/i.test(l)) continue;
    }
    const next = lines[i + 1] || '';

    // ---- answer key -----------------------------------------------------
    if (inKey) {
      const lab = l.match(/^((exercise|activity|part|task|section)\s*[A-Z0-9]+|reading|comprehension)\s*[:.\-]?\s*/i);
      if (lab) { keyLabel = lab[1].toLowerCase().replace('comprehension', 'reading'); l = l.slice(lab[0].length); }
      for (const [n, v] of parseKeyLine(l)) (key[keyLabel] = key[keyLabel] || {})[n] = v;
      continue;
    }
    if (isHeading(l, next)) {
      // A title-case line inside a reading section is the passage title.
      if (sec && sec.kind === 'reading' && !HEAD_START.test(l) && sectionKind(l) !== 'key') {
        passage = { title: l, text: '', sentences: [], sec, page };
        result.passages.push(passage);
        continue;
      }
      newSection(l.replace(/[:\-–]\s*$/, ''));
      if (!result.unit && /^(unit|lesson|chapter|module|topic)\b/i.test(l)) result.unit = l;
      continue;
    }
    if (!sec) newSection('Introduction');
    sec.lines.push(l);

    // ---- inline answer for previous question ---------------------------
    const ans = l.match(/^(answer|ans|correct answer|a)\s*[:\-]\s*(.+)$/i);
    if (ans && lastQ && /^(answer|ans|correct answer)$/i.test(ans[1]) || (ans && lastQ && ans[1].toLowerCase() === 'a' && lastQ.type === 'open')) {
      setAnswer(lastQ, ans[2].trim(), 'inline');
      continue;
    }
    // ---- word bank -----------------------------------------------------
    const wb = l.match(/^(word bank|words)\s*[:\-]\s*(.+)$/i);
    if (wb) { result.wordBank.push(...wb[2].split(/[,;/]|\s{2,}/).map(s => s.trim()).filter(Boolean)); continue; }

    // ---- options for previous question ---------------------------------
    if (OPTION_START.test(l) && lastQ && (lastQ.type === 'open' || lastQ.type === 'fill' || lastQ.type === 'mcq')) {
      const opts2 = parseOptions(l);
      if (opts2.length) {
        lastQ.options = (lastQ.options || []).concat(opts2);
        lastQ.type = 'mcq';
        const c = opts2.find(o => o.correct);
        if (c) setAnswer(lastQ, c.letter, 'marked');
        continue;
      }
    }
    // ---- numbered question ---------------------------------------------
    const qm = l.match(/^(?:q(?:uestion)?\s*)?(\d+)\s*[.)\-:]\s*(.+)$/i);
    if (qm && sec.kind !== 'vocab' && sec.kind !== 'spelling') {
      const q = makeQuestion(Number(qm[1]), qm[2].trim(), exercise, sec);
      if (q) { result.questions.push(q); exercise.items.push(q); lastQ = q; passage = null; continue; }
    }
    // ---- unnumbered question line in a questions section ------------------
    if ((sec.kind === 'questions' || sec.kind === 'reading') && (/\?$/.test(l) || /______/.test(l) || /\(\s*(T\s*\/\s*F|True\s*\/\s*False)\s*\)\s*[.?]?$/i.test(l) || /\([^()]{1,40}\/[^()]{1,40}\)/.test(l)) && !INSTRUCTION.test(l)) {
      const q = makeQuestion(exercise.items.length + 1, l, exercise, sec);
      if (q) { result.questions.push(q); exercise.items.push(q); lastQ = q; continue; }
    }

    // ---- vocabulary -------------------------------------------------------
    const vp = vocabPair(l);
    if (vp && (sec.kind === 'vocab' || /\s[-–—=]\s|\s\|\s/.test(l)) && sec.kind !== 'grammar') {
      const ex = vp.def.match(/\s*(?:\(|\b)(?:e\.g\.|example:|for example)\s*:?\s*(.+?)\)?$/i);
      const item = { word: vp.word, def: ex ? vp.def.slice(0, ex.index).trim().replace(/[,;]$/, '') : vp.def, example: ex ? ex[1].trim() : '', src: l, page, sec: sec.id };
      if (!result.vocab.some(v => v.word.toLowerCase() === item.word.toLowerCase())) result.vocab.push(item);
      continue;
    }
    // ---- examples ---------------------------------------------------------
    const em = l.match(/^(?:e\.g\.?|eg|example|examples|ex|for example)\s*[:.\-)]?\s*(.+)$/i);
    if (em) {
      const s = em[1].trim().replace(/^["']|["']$/g, '');
      const v = result.vocab.length && sec.kind === 'vocab' ? result.vocab[result.vocab.length - 1] : null;
      if (v && !v.example) v.example = s;
      result.examples.push({ sentence: s, sec: sec.id, objective: objectiveOf(sec), src: l, page });
      continue;
    }
    // ---- spelling ---------------------------------------------------------
    if (sec.kind === 'spelling') {
      const ws = l.split(/[,;\t]|\s{2,}|\s-\s/).map(w => w.trim()).filter(w => /^[A-Za-z][A-Za-z'-]{1,20}$/.test(w));
      if (ws.length && ws.length >= wordCount(l) * 0.6) { ws.forEach(w => { if (!result.spelling.includes(w)) result.spelling.push(w); }); continue; }
    }
    // ---- writing ----------------------------------------------------------
    if (/^write\b/i.test(l) && (sec.kind === 'writing' || wordCount(l) >= 4)) { result.writing.push({ prompt: l, sec: sec.id, page }); continue; }
    if (INSTRUCTION.test(l) && wordCount(l) <= 14 && /\b(answer|choose|circle|match|complete|read|fill|tick|underline)\b/i.test(l)) { exercise.instruction = l; continue; }

    // ---- grammar rules / examples -----------------------------------------
    if (sec.kind === 'grammar') {
      if (/\b(we use|use|add|rule|before|after|when|always|never|change|ends? (in|with)|plural|singular|verb|noun|adjective|pronoun|means|is used|are used|remember)\b/i.test(l) && !/^[A-Z][a-z]+ (is|are) (a|an|the) /.test(l)) {
        result.rules.push({ text: l, sec: sec.id, objective: objectiveOf(sec), page });
      } else if (wordCount(l) <= 16) {
        result.examples.push({ sentence: l.replace(/^["']|["']$/g, ''), sec: sec.id, objective: objectiveOf(sec), src: l, page });
      } else result.rules.push({ text: l, sec: sec.id, objective: objectiveOf(sec), page });
      continue;
    }
    // ---- reading passage --------------------------------------------------
    if (sec.kind === 'reading' || (wordCount(l) >= 12 && isSentence(l)) || (passage && wordCount(l) >= 4)) {
      if (!passage) { passage = { title: sec.kind === 'reading' ? '' : sec.heading, text: '', sentences: [], sec, page }; result.passages.push(passage); }
      passage.text += (passage.text ? ' ' : '') + l;
      continue;
    }
  }

  // ---- finalise passages ---------------------------------------------------
  result.passages = result.passages.filter(p => wordCount(p.text) >= 25).map(p => {
    const sentences = (p.text.match(/[^.!?]+[.!?]+["']?/g) || [p.text]).map(s => s.trim()).filter(s => wordCount(s) >= 3);
    return { title: p.title || (p.sec && p.sec.heading) || 'Reading passage', text: p.text, sentences, sec: p.sec.id, page: p.page };
  });

  // ---- apply answer key ----------------------------------------------------
  const exercises = new Map();
  for (const q of result.questions) {
    if (!exercises.has(q.exLabel)) exercises.set(q.exLabel, []);
    exercises.get(q.exLabel).push(q);
  }
  for (const [label, entries] of Object.entries(key)) {
    let target = exercises.get(label);
    if (!target && label === '_') {
      const unanswered = result.questions.filter(q => q.answer == null);
      if (unanswered.length === Object.keys(entries).length) {
        unanswered.forEach((q, i) => { const v = Object.values(entries)[i]; setAnswer(q, v, 'key'); });
        continue;
      }
      if (exercises.size === 1) target = [...exercises.values()][0];
    }
    if (!target) { result.warnings.push(`Answer key "${label}" could not be matched to an exercise.`); continue; }
    const nums = Object.keys(entries).map(Number).sort((a, b) => a - b);
    const byNumber = target.some(q => entries[q.num] != null);
    // numbering in the document may continue across exercises (1..4, 5..8) while the key restarts at 1
    target.forEach((q, k) => {
      const v = byNumber ? entries[q.num] : entries[nums[k]];
      if (v != null && q.answer == null) setAnswer(q, v, 'key');
    });
  }

  // ---- infer objectives for exercise questions ---------------------------
  const grammarSecs = result.sections.filter(s => s.kind === 'grammar');
  const vocabWords = new Set(result.vocab.map(v => v.word.toLowerCase()));
  for (const q of result.questions) {
    if (q.objective !== 'General') continue;
    const toks = (q.options || []).map(o => o.text.toLowerCase()).concat(q.answerText ? [q.answerText.toLowerCase()] : []);
    if (toks.some(t => vocabWords.has(t))) { q.objective = 'Vocabulary'; continue; }
    let best = null, bestScore = 0;
    const opts = (q.options || []).map(o => o.text.toLowerCase());
    const sForm = opts.some(a => opts.some(b => b !== a && (b === a + 's' || b === a + 'es')));
    for (const g of grammarSecs) {
      if (sForm && /present simple|simple present|verbs?|-s\b|habits|routines/i.test(g.heading + ' ' + g.lines.join(' '))) { best = g; bestScore = 99; break; }
      const bag = (g.heading + ' ' + g.lines.join(' ')).toLowerCase();
      let sc = 0;
      for (const t of toks) if (t && new RegExp('\\b' + t.replace(/[^\w ]/g, '') + '\\b').test(bag)) sc++;
      if (/\bthere\b/i.test(q.prompt) && /there/i.test(g.heading)) sc += 2;
      if (sc > bestScore) { bestScore = sc; best = g; }
    }
    if (best) q.objective = objectiveOf(best);
    else if (q.statement && [...vocabWords].some(w => q.prompt.toLowerCase().includes(w))) q.objective = 'Vocabulary';
  }
  for (const q of result.questions) if (q.answer == null && q.type !== 'open') q.flag = 'No answer found in the material';
  for (const q of result.questions) if (q.type === 'open' && q.answer == null) q.flag = 'No answer found in the material';

  // ---- objectives ----------------------------------------------------------
  const objs = new Set();
  result.sections.forEach(s => { if (['vocab', 'grammar', 'reading', 'spelling', 'writing'].includes(s.kind)) objs.add(objectiveOf(s)); });
  if (result.vocab.length) objs.add('Vocabulary');
  if (result.passages.length) objs.add('Reading comprehension');
  if (result.spelling.length) objs.add('Spelling');
  result.questions.forEach(q => objs.add(q.objective));
  objs.delete('General');
  result.objectives = [...objs];
  if (!result.objectives.length) result.objectives = ['General'];
  result.ruleFor = obj => (result.rules.find(r => r.objective === obj) || {}).text || '';
  result.stats = {
    sections: result.sections.length, vocab: result.vocab.length, rules: result.rules.length, examples: result.examples.length,
    passages: result.passages.length, questions: result.questions.length, answered: result.questions.filter(q => q.answer != null).length,
    spelling: result.spelling.length, writing: result.writing.length, pages: page,
  };
  if (!opts.keepLines) result.sections.forEach(s => { s.lineCount = s.lines.length; });
  return result;

  // -------------------------------------------------------------------------
  function makeQuestion(num, body, ex, s) {
    let q = { num, raw: body, prompt: body, type: 'open', options: null, answer: null, answerText: null, exLabel: ex.label, sec: s.id, page, objective: objectiveOf(s), statement: false };
    // inline T/F marker
    const tf = body.match(/\(?\b(T\s*\/\s*F|True\s*\/\s*False|True or False)\b\)?\s*[.?]?\s*$/i);
    if (tf || /true or false|true\/false/i.test(ex.heading + ' ' + (ex.instruction || ''))) {
      q.type = 'tf'; q.statement = true;
      q.prompt = body.replace(/\(?\b(T\s*\/\s*F|True\s*\/\s*False|True or False)\b\)?\s*[.?]?\s*$/i, '').trim();
      const inl = q.prompt.match(/\s[-–]\s*(true|false|t|f)\s*$/i);
      if (inl) { q.prompt = q.prompt.slice(0, inl.index).trim(); setAnswer(q, inl[1], 'inline'); }
      return q;
    }
    // (word / word) choice inside the sentence
    const cm = body.match(/\(([^()]{1,40}\/[^()]{1,40})\)/);
    if (cm) {
      const options = cm[1].split('/').map(s => s.trim()).filter(Boolean);
      if (options.length >= 2 && options.length <= 4 && options.every(o => wordCount(o) <= 3)) {
        q.type = 'mcq'; q.prompt = body.replace(cm[0], '______').trim();
        q.options = options.map((t, i) => ({ letter: 'abcd'[i], text: t.replace(/[✓✔*]/g, '').trim(), correct: /[✓✔*]/.test(t) }));
        const c = q.options.find(o => o.correct); if (c) setAnswer(q, c.letter, 'marked');
        q.circle = true;
        return q;
      }
    }
    // options on the same line
    const om = body.match(/\s\(?a\s*[).]\s+.+\s\(?b\s*[).]\s+/i);
    if (om) {
      q.prompt = body.slice(0, om.index).trim();
      q.options = parseOptions(body.slice(om.index).trim());
      q.type = 'mcq';
      const c = q.options.find(o => o.correct); if (c) setAnswer(q, c.letter, 'marked');
      return q;
    }
    if (/______/.test(body)) { q.type = 'fill'; return q; }
    if (/\?\s*$/.test(body) || INSTRUCTION.test(body)) {
      if (/^write\b/i.test(body)) return null;
      q.type = 'open'; return q;
    }
    if (s.kind === 'questions' || s.kind === 'reading') { q.type = 'open'; return q; }
    return null;
  }

  function setAnswer(q, v, how) {
    v = String(v).trim().replace(/[.]$/, '');
    if (q.type === 'tf') {
      const t = /^(t|true|yes|correct|right)$/i.test(v), f = /^(f|false|no|wrong|incorrect)$/i.test(v);
      if (t || f) { q.answer = t; q.answerText = t ? 'True' : 'False'; q.answerFrom = how; }
      return;
    }
    if (q.options && q.options.length) {
      let idx = -1;
      if (/^[a-d]$/i.test(v)) idx = q.options.findIndex(o => o.letter === v.toLowerCase());
      if (idx < 0) idx = q.options.findIndex(o => o.text.toLowerCase() === v.toLowerCase());
      if (idx < 0) {
        const lm = v.match(/^\(?([a-d])\)?[).\s]/i);
        if (lm) idx = q.options.findIndex(o => o.letter === lm[1].toLowerCase());
      }
      if (idx >= 0) { q.answer = idx; q.answerText = q.options[idx].text; q.answerFrom = how; }
      else { q.flag = `Answer "${v}" does not match any option`; }
      return;
    }
    q.answer = v; q.answerText = v; q.answerFrom = how;
  }
}

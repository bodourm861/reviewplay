// ============================================================
//  RENDERERS – question interactions + game scenes
//  Used by the Student Room (interactive) and the Teacher
//  Control Room (preview). Every interaction only *submits*;
//  progression is always controlled by the teacher.
// ============================================================
import { h, esc, shuffle } from './util.js';
import { t } from './i18n.js';
import { GAMES, shortObj } from './games.js';

const drafts = new Map(); // itemKey -> local in-progress state
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
const SHAPES = ['▲', '◆', '●', '■', '★', '⬟'];

export const MASCOT = `<svg viewBox="0 0 120 120" class="mascot" aria-hidden="true"><ellipse cx="60" cy="68" rx="40" ry="44" fill="#7c5cff"/><ellipse cx="60" cy="80" rx="26" ry="28" fill="#c9b8ff"/><circle cx="44" cy="52" r="15" fill="#fff"/><circle cx="76" cy="52" r="15" fill="#fff"/><circle cx="46" cy="54" r="7" fill="#1d1640"/><circle cx="74" cy="54" r="7" fill="#1d1640"/><circle cx="48" cy="51" r="2.5" fill="#fff"/><circle cx="76" cy="51" r="2.5" fill="#fff"/><path d="M54 66 L60 74 L66 66 Z" fill="#ffb627"/><path d="M24 30 L36 44 L30 24 Z M96 30 L84 44 L90 24 Z" fill="#7c5cff"/><path d="M36 100 q8 6 16 0 M68 100 q8 6 16 0" stroke="#ffb627" stroke-width="5" fill="none" stroke-linecap="round"/><rect x="38" y="16" width="44" height="10" rx="2" fill="#1d1640"/><rect x="56" y="8" width="8" height="10" fill="#1d1640"/><path d="M82 21 l10 12" stroke="#ffb627" stroke-width="3"/></svg>`;

// ---------------------------------------------------------------------------
// renderItem(el, pub, o)
//  o.mode: 'student' | 'teacher'
//  o.key:  answer key (teacher preview only)
//  o.accepting, o.myAnswer, o.reveal {answer, answerText, explanation?}, o.hint
//  o.onSubmit(v) – student submit
//  o.draftKey – keeps partially-built answers between re-renders
//  o.removed – option indexes removed by 50:50
//  o.instant – submit on tap (True/False Arena)
export function renderItem(el, pub, o = {}) {
  el.innerHTML = '';
  if (!pub) return;
  const wrap = h('div.item.k-' + pub.kind + '.f-' + pub.format);
  const head = h('div.q-head');
  if (pub.context && o.passages && o.passages[pub.context]) {
    const d = h('details.passage', h('summary', '📖 ' + (pub.ctitle || 'Read the story')), h('p', { dir: 'auto' }, o.passages[pub.context]));
    if (o.mode === 'teacher') d.open = false;
    wrap.append(d);
  }
  head.append(h('div.q-prompt', { dir: 'auto' }, pub.prompt));
  if (pub.sentence) head.append(h('div.q-sentence', { dir: 'auto' }, '“' + pub.sentence + '”'));
  if (pub.pattern) head.append(h('div.q-pattern', pub.pattern));
  wrap.append(head);
  if (o.hint) wrap.append(h('div.hint', '💡 ' + t('hint') + ': ', o.hint));
  if (o.surprise) wrap.append(h('div.surprise', '🎉 ' + t('surprise.' + o.surprise)));

  const submitted = o.myAnswer != null;
  const canAnswer = o.mode === 'student' && o.accepting && !submitted && !o.reveal;
  const body = h('div.q-body');
  wrap.append(body);
  const ctx = { pub, o, canAnswer, submitted, body, draft: getDraft(o.draftKey) };
  (RENDER[pub.kind] || RENDER.text)(ctx);

  // footer: status / feedback
  const foot = h('div.q-foot');
  if (o.mode === 'student') {
    if (o.reveal) foot.append(feedback(pub, o));
    else if (submitted) foot.append(h('div.status.sent', '✅ ' + t('sent')));
    else if (!o.accepting) foot.append(h('div.status.wait', o.lockedMsg ? '🔒 ' + t('locked') : '⏳ ' + t('waitStart')));
  } else if (o.key && !o.hideKey) {
    foot.append(h('div.key', h('b', '🔑 Answer: '), o.key.answerText || ''), o.key.explanation ? h('div.key-ex', o.key.explanation) : '');
    if (o.key.hint) foot.append(h('div.key-ex', '💡 ' + o.key.hint));
  }
  if (o.reveal && o.mode === 'teacher') foot.append(h('div.status.revealed', '👀 Answer revealed to students'));
  wrap.append(foot);
  el.append(wrap);
}

function getDraft(k) { if (!k) return {}; if (!drafts.has(k)) drafts.set(k, {}); return drafts.get(k); }
export function clearDrafts() { drafts.clear(); }

function feedback(pub, o) {
  const r = o.result; // {score, correct, pts}
  const box = h('div.feedback');
  if (pub.kind === 'open') box.append(h('div.status', '📝 ' + t('teacherMarks')));
  else if (r && r.correct) box.classList.add('good'), box.append(h('div.fb-title', '🎉 ' + t('correct') + (r.pts ? `  +${r.pts} ${t('points')}` : '')));
  else if (r && r.score > 0) box.classList.add('mid'), box.append(h('div.fb-title', '👍 ' + t('partial') + (r.pts ? `  +${r.pts} ${t('points')}` : '')));
  else if (o.myAnswer != null) box.classList.add('bad'), box.append(h('div.fb-title', '💪 ' + t('wrong')));
  if (o.reveal.answerText && pub.kind !== 'open') box.append(h('div.fb-ans', h('b', t('answerWas') + ': '), h('span', { dir: 'auto' }, o.reveal.answerText)));
  if (o.reveal.explanation) box.append(h('div.fb-ex', h('b', t('explanation') + ' '), h('span', { dir: 'auto' }, o.reveal.explanation)));
  return box;
}

function sendBtn(ctx, getValue, ready = () => true) {
  const b = h('button.btn.send', { disabled: !ctx.canAnswer || !ready() }, '🚀 ' + t('send'));
  b.onclick = () => { const v = getValue(); if (v == null) return; b.disabled = true; ctx.o.onSubmit && ctx.o.onSubmit(v); };
  return b;
}

const RENDER = {
  choice(ctx) {
    const { pub, o, body } = ctx;
    const grid = h('div.options' + (pub.options.length === 2 ? '.two' : ''));
    const rev = o.reveal ? Number(o.reveal.answer) : (o.mode === 'teacher' && o.key && !o.hideKey ? Number(o.key.answer) : null);
    let sel = o.myAnswer != null ? Number(o.myAnswer) : ctx.draft.sel;
    const isTF = pub.format === 'tf';
    pub.options.forEach((opt, i) => {
      const removed = (o.removed || []).includes(i);
      const btn = h('button.opt.c' + (i % 6), { disabled: !ctx.canAnswer || removed, dir: 'auto' },
        h('span.shape', isTF ? (i === 0 ? '👍' : '👎') : SHAPES[i % 6]), h('span.opt-l', isTF ? '' : LETTERS[i]), h('span.opt-t', opt));
      if (removed) btn.classList.add('removed');
      if (sel === i) btn.classList.add('selected');
      if (rev === i) btn.classList.add('right');
      if (o.reveal && o.myAnswer != null && Number(o.myAnswer) === i && rev !== i) btn.classList.add('wrongpick');
      if (o.poll && o.poll[i] != null) btn.append(h('span.poll', o.poll[i] + '%'));
      btn.onclick = () => {
        if (!ctx.canAnswer) return;
        if (o.instant) { o.onSubmit(i); return; }
        ctx.draft.sel = sel = i;
        grid.querySelectorAll('.opt').forEach((b, k) => b.classList.toggle('selected', k === i));
        send.disabled = false;
      };
      grid.append(btn);
    });
    body.append(grid);
    const send = sendBtn(ctx, () => sel, () => sel != null);
    if (o.mode === 'student' && !o.instant && !ctx.submitted && !o.reveal) body.append(send);
  },

  text(ctx) {
    const { pub, o, body } = ctx;
    if (o.mode === 'teacher') { body.append(h('div.text-preview', pub.sentence ? '✏️ Students type the corrected sentence' : '⌨️ Students type their answer')); return; }
    const inp = h(pub.sentence ? 'textarea.txt' : 'input.txt', { placeholder: t('typeHere'), disabled: !ctx.canAnswer, maxlength: 300, dir: 'auto', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
    inp.value = o.myAnswer != null ? o.myAnswer : (ctx.draft.text != null ? ctx.draft.text : (pub.sentence || ''));
    inp.oninput = () => { ctx.draft.text = inp.value; send.disabled = !inp.value.trim(); };
    inp.onkeydown = e => { if (e.key === 'Enter' && !pub.sentence && inp.value.trim()) send.click(); };
    const send = sendBtn(ctx, () => inp.value.trim() || null, () => !!inp.value.trim());
    body.append(inp);
    if (!ctx.submitted && !o.reveal) body.append(send);
  },

  open(ctx) {
    const { o, body } = ctx;
    if (o.mode === 'teacher') { body.append(h('div.text-preview', '📝 Students write freely – you mark each answer in the monitor.')); return; }
    const inp = h('textarea.txt.big', { placeholder: t('typeHere'), disabled: !ctx.canAnswer, maxlength: 1500, dir: 'auto' });
    inp.value = o.myAnswer != null ? o.myAnswer : (ctx.draft.text || '');
    inp.oninput = () => { ctx.draft.text = inp.value; send.disabled = !inp.value.trim(); };
    const send = sendBtn(ctx, () => inp.value.trim() || null, () => !!inp.value.trim());
    body.append(inp);
    if (!ctx.submitted && !o.reveal) body.append(send);
  },

  order(ctx) {
    const { pub, o, body } = ctx;
    const d = ctx.draft;
    if (!d.picked) d.picked = [];
    const sep = pub.unit === 'letter' ? '' : ' ';
    if (o.myAnswer != null) d.picked = null;
    const answerRow = h('div.build-row.answer' + (pub.unit === 'letter' ? '.letters' : ''));
    const pool = h('div.build-row.pool' + (pub.unit === 'letter' ? '.letters' : ''));
    const draw = () => {
      answerRow.innerHTML = ''; pool.innerHTML = '';
      if (o.myAnswer != null) {
        (pub.unit === 'letter' ? String(o.myAnswer).split('') : String(o.myAnswer).split(' ')).forEach(tk => answerRow.append(h('span.tile.placed', tk)));
      } else {
        d.picked.forEach((ti, k) => answerRow.append(h('button.tile.placed', { disabled: !ctx.canAnswer, onclick: () => { d.picked.splice(k, 1); draw(); } }, pub.tokens[ti])));
        pub.tokens.forEach((tk, ti) => { if (!d.picked.includes(ti)) pool.append(h('button.tile', { disabled: !ctx.canAnswer, onclick: () => { d.picked.push(ti); draw(); } }, tk)); });
        if (!d.picked.length) answerRow.append(h('span.ph', pub.unit === 'letter' ? '_ _ _' : '…'));
      }
      if (o.mode === 'teacher') { answerRow.innerHTML = ''; pub.tokens.forEach(tk => pool.append(h('span.tile', tk))); pool.querySelectorAll('button').forEach(b => b.remove()); }
      if (send) send.disabled = !(d.picked && d.picked.length === pub.tokens.length) || !ctx.canAnswer;
    };
    let send = null;
    send = sendBtn(ctx, () => d.picked.map(i => pub.tokens[i]).join(sep), () => d.picked && d.picked.length === pub.tokens.length);
    draw();
    body.append(answerRow, pool);
    if (o.mode === 'student' && o.myAnswer == null && !o.reveal) body.append(h('div.row', h('button.btn.ghost', { disabled: !ctx.canAnswer, onclick: () => { d.picked = []; draw(); } }, '↺ ' + t('reset')), send));
  },

  tapword(ctx) {
    const { pub, o, body } = ctx;
    const d = ctx.draft;
    const sel = o.myAnswer != null ? (o.myAnswer.idx ?? o.myAnswer) : d.sel;
    const rev = o.reveal ? Number(o.reveal.answer) : (o.mode === 'teacher' && o.key && !o.hideKey ? Number(o.key.answer) : null);
    const row = h('div.words', { dir: 'auto' });
    let fix;
    pub.words.forEach((w, i) => {
      const b = h('button.word', { disabled: !ctx.canAnswer }, w);
      if (sel === i) b.classList.add('selected');
      if (rev === i) b.classList.add('right');
      if (o.reveal && sel === i && rev !== i) b.classList.add('wrongpick');
      b.onclick = () => { d.sel = i; row.querySelectorAll('.word').forEach((x, k) => x.classList.toggle('selected', k === i)); send.disabled = false; fix.disabled = false; };
      row.append(b);
    });
    body.append(h('div.sub', '🐞 ' + t('tapWrong')), row);
    if (o.mode !== 'student') return;
    fix = h('input.txt.small', { placeholder: t('fixWord'), disabled: !ctx.canAnswer || sel == null, maxlength: 30, value: d.fix || (o.myAnswer && o.myAnswer.fix) || '' });
    fix.oninput = () => (d.fix = fix.value);
    const send = sendBtn(ctx, () => (d.sel == null ? null : { idx: d.sel, fix: (d.fix || '').trim() }), () => d.sel != null);
    if (o.myAnswer == null && !o.reveal) body.append(fix, send);
  },

  match(ctx) {
    const { pub, o, body } = ctx;
    const d = ctx.draft;
    if (!d.links) d.links = {};
    const links = o.myAnswer != null ? o.myAnswer : d.links;
    const keyLinks = o.reveal ? o.reveal.answer : (o.mode === 'teacher' && o.key && !o.hideKey ? o.key.answer : null);
    const colors = ['#ff6b6b', '#4d96ff', '#6bcb77', '#ffb627', '#c77dff', '#ff8fab', '#00b8a9', '#8d6e63'];
    const L = h('div.mcol'), R = h('div.mcol');
    const draw = () => {
      L.innerHTML = ''; R.innerHTML = '';
      pub.left.forEach((w, i) => {
        const b = h('button.mitem', { disabled: !ctx.canAnswer, dir: 'auto' }, w);
        if (links[i] != null) { b.style.borderColor = colors[i % 8]; b.style.background = colors[i % 8] + '2a'; }
        if (links[i] != null) b.classList.add('linked');
        if (d.active === i) b.classList.add('active');
        if (keyLinks) b.append(h('small.mk', ' → ' + pub.right[keyLinks[i]]));
        if (o.reveal && o.myAnswer && keyLinks) b.classList.add(Number(o.myAnswer[i]) === keyLinks[i] ? 'right' : 'wrongpick');
        b.onclick = () => { d.active = i; draw(); };
        L.append(b);
      });
      pub.right.forEach((w, j) => {
        const owner = Object.keys(links).find(k => Number(links[k]) === j);
        const b = h('button.mitem.def', { disabled: !ctx.canAnswer, dir: 'auto' }, w);
        if (owner != null) { b.style.borderColor = colors[owner % 8]; b.classList.add('linked'); b.style.boxShadow = `inset 6px 0 0 ${colors[owner % 8]}`; }
        b.onclick = () => {
          if (d.active == null) return;
          for (const k of Object.keys(d.links)) if (Number(d.links[k]) === j) delete d.links[k];
          d.links[d.active] = j; d.active = null; draw();
        };
        R.append(b);
      });
      if (send) send.disabled = !ctx.canAnswer || Object.keys(d.links).length < pub.left.length;
    };
    let send = null;
    send = sendBtn(ctx, () => pub.left.map((_, i) => d.links[i] ?? null), () => Object.keys(d.links).length === pub.left.length);
    draw();
    body.append(o.mode === 'student' && !o.reveal ? h('div.sub', '🔗 ' + t('tapLeft')) : '', h('div.match', L, R));
    if (o.mode === 'student' && o.myAnswer == null && !o.reveal) body.append(send);
  },

  memory(ctx) {
    const { pub, o, body } = ctx;
    const d = ctx.draft;
    if (!d.found) { d.found = []; d.open = []; d.moves = 0; }
    const grid = h('div.memory');
    const done = o.myAnswer != null;
    const status = h('div.sub');
    const draw = () => {
      grid.innerHTML = '';
      pub.cards.forEach((c, i) => {
        const shown = o.mode === 'teacher' || done || o.reveal || d.found.includes(c.p) || d.open.includes(i);
        const b = h('button.mcard' + (shown ? '.up' : '') + (d.found.includes(c.p) ? '.got' : '') + (c.w ? '.w' : ''), { disabled: !ctx.canAnswer || shown, dir: 'auto' }, shown ? c.t : '?');
        b.onclick = () => {
          if (d.open.length === 2) return;
          d.open.push(i); d.moves++; draw();
          if (d.open.length === 2) {
            const [a, bb] = d.open;
            setTimeout(() => {
              if (pub.cards[a].p === pub.cards[bb].p && a !== bb) d.found.push(pub.cards[a].p);
              d.open = []; draw();
              if (d.found.length === pub.pairs && ctx.canAnswer) o.onSubmit({ done: true, found: d.found.length, moves: d.moves });
            }, 700);
          }
        };
        grid.append(b);
      });
      status.textContent = `${t('found')}: ${done ? o.myAnswer.found : d.found.length}/${pub.pairs} · ${t('flips')}: ${done ? o.myAnswer.moves : d.moves}`;
    };
    draw();
    body.append(status, grid);
    if (o.mode === 'student' && !done && !o.reveal) body.append(sendBtn(ctx, () => ({ done: d.found.length === pub.pairs, found: d.found.length, moves: d.moves })));
  },

  wordsearch(ctx) {
    const { pub, o, body } = ctx;
    const d = ctx.draft;
    if (!d.found) { d.found = []; d.cells = []; d.start = null; }
    const n = pub.size;
    const done = o.myAnswer != null;
    const foundList = done ? (o.myAnswer.found || []) : d.found;
    const grid = h('div.wsgrid', { style: { gridTemplateColumns: `repeat(${n}, 1fr)` } });
    const list = h('div.wslist');
    const placements = o.reveal && o.reveal.placements ? o.reveal.placements : (o.mode === 'teacher' && o.key && !o.hideKey ? o.key.placements : null);
    const revealCells = new Set();
    if (placements) for (const p of placements) for (let i = 0; i < p.word.length; i++) revealCells.add((p.r + p.dr * i) + ',' + (p.c + p.dc * i));
    const draw = () => {
      grid.innerHTML = ''; list.innerHTML = '';
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
        const k = r + ',' + c;
        const b = h('button.wscell', { disabled: !ctx.canAnswer }, pub.grid[r][c]);
        if (d.cells.includes(k)) b.classList.add('got');
        if (d.start === k) b.classList.add('active');
        if (revealCells.has(k)) b.classList.add('rv');
        b.onclick = () => pickCell(r, c);
        grid.append(b);
      }
      pub.words.forEach(w => list.append(h('span.wsword' + (foundList.includes(w) ? '.got' : ''), w)));
    };
    const pickCell = (r, c) => {
      if (!d.start) { d.start = r + ',' + c; draw(); return; }
      const [r0, c0] = d.start.split(',').map(Number);
      d.start = null;
      const dr = Math.sign(r - r0), dc = Math.sign(c - c0);
      const len = Math.max(Math.abs(r - r0), Math.abs(c - c0)) + 1;
      if (!(r === r0 || c === c0 || Math.abs(r - r0) === Math.abs(c - c0))) { draw(); return; }
      let s = ''; const cells = [];
      for (let i = 0; i < len; i++) { s += pub.grid[r0 + dr * i][c0 + dc * i]; cells.push((r0 + dr * i) + ',' + (c0 + dc * i)); }
      const rs = s.split('').reverse().join('');
      const w = pub.words.find(x => (x === s || x === rs) && !d.found.includes(x));
      if (w) { d.found.push(w); d.cells.push(...cells); if (d.found.length === pub.words.length && ctx.canAnswer) o.onSubmit({ found: d.found.slice() }); }
      draw();
    };
    draw();
    body.append(list, grid);
    if (o.mode === 'student' && !done && !o.reveal) body.append(sendBtn(ctx, () => ({ found: d.found.slice() })));
  },

  crossword(ctx) {
    const { pub, o, body } = ctx;
    const d = ctx.draft;
    if (!d.cells) d.cells = {};
    const cw = pub.cw;
    const cells = o.myAnswer ? o.myAnswer.cells || {} : d.cells;
    const sol = {};
    const keyEntries = o.reveal ? o.reveal.answer : (o.mode === 'teacher' && o.key && !o.hideKey ? o.key.answer : null);
    if (keyEntries) for (const e of keyEntries) for (let i = 0; i < e.len; i++) sol[(e.r + (e.dir === 'down' ? i : 0)) + ',' + (e.c + (e.dir === 'across' ? i : 0))] = e.word[i];
    const open = new Set(), nums = {};
    for (const e of cw.entries) { nums[e.r + ',' + e.c] = e.num; for (let i = 0; i < e.len; i++) open.add((e.r + (e.dir === 'down' ? i : 0)) + ',' + (e.c + (e.dir === 'across' ? i : 0))); }
    const grid = h('div.cwgrid', { style: { gridTemplateColumns: `repeat(${cw.cols}, minmax(0, 1fr))` }, dir: 'ltr' });
    for (let r = 0; r < cw.rows; r++) for (let c = 0; c < cw.cols; c++) {
      const k = r + ',' + c;
      if (!open.has(k)) { grid.append(h('div.cwblock')); continue; }
      const inp = h('input.cwcell', { maxlength: 1, disabled: !ctx.canAnswer, value: sol[k] && (o.mode === 'teacher' || o.reveal) ? sol[k] : (cells[k] || ''), autocomplete: 'off', autocapitalize: 'characters' });
      if (o.reveal && sol[k] && cells[k]) inp.classList.add(cells[k].toUpperCase() === sol[k] ? 'right' : 'wrongpick');
      inp.oninput = () => { d.cells[k] = inp.value.toUpperCase(); inp.value = d.cells[k]; const nx = inp.parentElement.nextElementSibling && inp.parentElement.nextElementSibling.querySelector('input'); if (inp.value && nx) nx.focus(); };
      grid.append(h('div.cwbox', nums[k] ? h('span.cwnum', nums[k]) : '', inp));
    }
    const clues = h('div.cwclues');
    for (const dir of ['across', 'down']) {
      const es = cw.entries.filter(e => e.dir === dir);
      if (es.length) clues.append(h('div', h('b', dir === 'across' ? '➡️ Across' : '⬇️ Down'), ...es.map(e => h('div.clue', { dir: 'auto' }, `${e.num}. ${e.clue} (${e.len})`))));
    }
    body.append(h('div.cw', grid, clues));
    if (o.mode === 'student' && o.myAnswer == null && !o.reveal) body.append(sendBtn(ctx, () => ({ cells: { ...d.cells } })));
  },
};

// ---------------------------------------------------------------------------
//  GAME SCENES – a themed strip above the question
//  c: { type, i, total, board, game, revealed, myGameCorrect, teams, timerEnd, mode, phaseIntro }
export function renderScene(el, c) {
  el.innerHTML = '';
  const g = GAMES[c.type]; if (!g) return;
  const sc = h('div.scene.s-' + g.theme);
  const dots = (on, cur, total, icons) => h('div.dots', ...Array.from({ length: total }, (_, k) => h('span.dot' + (k < on ? '.on' : '') + (k === cur ? '.cur' : ''), icons ? icons(k, k < on, k === cur) : '')));
  const done = c.revealed ? c.i + 1 : c.i;
  // ignore a board that still belongs to the previous game (updates can arrive out of order)
  const kindOf = { jeopardy: 'jeopardy', mystery: 'mystery', wheel: 'wheel', boss: 'boss', millionaire: 'ladder', champion: 'ladder' }[c.type];
  if (kindOf && c.board && c.board.kind !== kindOf) c = { ...c, board: null, game: null };
  switch (c.type) {
    case 'treasure':
      sc.append(dots(done, c.i, c.total, (k, on, cur) => on ? '💰' : cur ? '🏝️' : '🌊'), h('div.scene-note', `💎 ${c.myGameCorrect || 0} ${t('gems')}`));
      break;
    case 'castle':
      sc.append(dots(done, c.i, c.total, (k, on, cur) => on ? '🔓' : cur ? '🔐' : '🚪'), c.revealed ? h('div.scene-note.pop', '✨ ' + t('doorOpen')) : '');
      break;
    case 'millionaire': case 'champion': {
      const steps = (c.board && c.board.steps) || [];
      sc.append(h('div.ladder', ...steps.map((v, k) => h('span.step' + (k < done ? '.on' : '') + (k === c.i ? '.cur' : ''), c.type === 'champion' ? (k === steps.length - 1 ? '🏆' : '🥇') + ' ' + v : '$' + v.toLocaleString()))));
      break;
    }
    case 'race': {
      const total = Math.max(1, c.total);
      const track = h('div.track');
      if (c.teams && c.teams.length) c.teams.forEach((tm, k) => track.append(h('div.lane', h('span.car', { style: { insetInlineStart: Math.min(92, (tm.correct || 0) / total * 92) + '%' } }, tm.icon || '🏎️'), h('span.lane-name', tm.name))));
      if (c.mode === 'student') track.append(h('div.lane.me', h('span.car', { style: { insetInlineStart: Math.min(92, (c.myGameCorrect || 0) / total * 92) + '%' } }, '🏎️'), h('span.lane-name', t('yourCar'))));
      if (c.mode === 'teacher' && c.racers) c.racers.slice(0, 12).forEach(r => track.append(h('div.lane', h('span.car', { style: { insetInlineStart: Math.min(92, r.correct / total * 92) + '%' } }, '🚗'), h('span.lane-name', r.name))));
      track.append(h('div.finish', '🏁'));
      sc.append(track);
      break;
    }
    case 'boss': {
      const b = c.board || { hp: 1, max: 1 };
      const pct = Math.max(0, Math.round(b.hp / b.max * 100));
      sc.append(h('div.boss', h('span.dragon' + (c.revealed ? '.hit' : ''), b.hp <= 0 ? '💥' : '🐉'), h('div.hp', h('div.hp-in', { style: { width: pct + '%' } }), h('span', `${t('bossHp')}: ${pct}%`))));
      break;
    }
    case 'mystery': {
      const b = c.board || {}; const used = b.used || {};
      sc.append(h('div.boxes', ...Array.from({ length: b.boxes || c.total }, (_, k) => h('span.box' + (used[k] ? '.open' : '') + (k === c.i ? '.cur' : ''), { 'data-i': k, onclick: c.onPick ? () => c.onPick(k) : null }, used[k] || k === c.i ? (b.surprise && b.surprise[k] && (used[k] || c.mode === 'teacher' || c.revealed) ? '⭐' : '📭') : '🎁'))));
      break;
    }
    case 'jeopardy': {
      const b = c.board || { cats: [], cells: [] }; const used = b.used || {};
      const table = h('div.jboard', { style: { gridTemplateColumns: `repeat(${b.cats.length}, 1fr)` } });
      b.cats.forEach(cat => table.append(h('div.jcat', cat)));
      const rows = Math.max(...b.cats.map(cat => b.cells.filter(x => x.cat === cat).length), 0);
      for (let r = 0; r < rows; r++) b.cats.forEach(cat => {
        const cell = b.cells.filter(x => x.cat === cat).sort((a, z) => a.pts - z.pts)[r];
        table.append(cell ? h('button.jcell' + (used[cell.i] ? '.used' : '') + (cell.i === c.i ? '.cur' : ''), { disabled: !c.onPick || used[cell.i], onclick: c.onPick ? () => c.onPick(cell.i) : null }, used[cell.i] && cell.i !== c.i ? '' : cell.pts) : h('div'));
      });
      sc.append(table);
      break;
    }
    case 'wheel': {
      const n = Math.max(2, c.total); const b = c.board || {}; const used = b.used || {};
      const seg = 360 / n;
      const colors = ['#ff6b6b', '#ffd93d', '#6bcb77', '#4d96ff', '#c77dff', '#ff9f43', '#00b8a9', '#f78fb3'];
      let paths = '';
      for (let k = 0; k < n; k++) {
        const a0 = (k * seg - 90) * Math.PI / 180, a1 = ((k + 1) * seg - 90) * Math.PI / 180;
        const x0 = 50 + 48 * Math.cos(a0), y0 = 50 + 48 * Math.sin(a0), x1 = 50 + 48 * Math.cos(a1), y1 = 50 + 48 * Math.sin(a1);
        const am = ((k + 0.5) * seg - 90) * Math.PI / 180;
        paths += `<path d="M50 50 L${x0} ${y0} A48 48 0 ${seg > 180 ? 1 : 0} 1 ${x1} ${y1} Z" fill="${used[k] && k !== c.i ? '#ddd' : colors[k % 8]}" stroke="#fff" stroke-width="0.6"/><text x="${50 + 32 * Math.cos(am)}" y="${50 + 32 * Math.sin(am) + 2}" text-anchor="middle" font-size="7" font-weight="800" fill="#1d1640">${k + 1}</text>`;
      }
      const spin = c.game && c.game.spin;
      const rot = spin ? (spin.turns * 360 + (360 - (spin.target + 0.5) * seg)) : 0;
      const svg = h('div.wheel-wrap', { html: `<svg viewBox="0 0 100 100" class="wheel"><g class="wheel-g" style="transform-origin:50px 50px">${paths}</g><circle cx="50" cy="50" r="7" fill="#1d1640"/></svg><div class="pointer">▼</div>` });
      sc.append(svg);
      requestAnimationFrame(() => {
        const gEl = svg.querySelector('.wheel-g');
        const key = spin ? spin.at : 0;
        if (spin && el.dataset.spun !== String(key)) {
          el.dataset.spun = String(key);
          gEl.style.transition = 'none'; gEl.style.transform = 'rotate(0deg)';
          requestAnimationFrame(() => { gEl.style.transition = 'transform 3.2s cubic-bezier(.17,.67,.21,1)'; gEl.style.transform = `rotate(${rot}deg)`; });
        } else gEl.style.transform = `rotate(${rot}deg)`;
      });
      break;
    }
    case 'tfarena':
      sc.append(h('div.arena', '⚡ TRUE ⚡ or ⚡ FALSE ⚡'), dots(done, c.i, c.total));
      break;
    default:
      sc.append(h('div.scene-title', g.icon + ' ' + g.name), dots(done, c.i, c.total));
  }
  if (c.timerEnd) sc.append(timerEl(c.timerEnd));
  el.append(sc);
}

let timerInt = null;
function timerEl(end) {
  const s = h('div.timer', '⏱ ');
  const span = h('b');
  s.append(span);
  clearInterval(timerInt);
  const tick = () => { const left = Math.max(0, Math.ceil((end - Date.now()) / 1000)); span.textContent = left + 's'; s.classList.toggle('low', left <= 5); if (!left) clearInterval(timerInt); };
  tick(); timerInt = setInterval(tick, 250);
  return s;
}

export function gameIntro(el, type, title, i, total) {
  const g = GAMES[type];
  el.innerHTML = '';
  el.append(h('div.intro.s-' + g.theme, h('div.intro-icon', g.icon), h('div.intro-kicker', `${t('game')} ${i + 1} ${t('of')} ${total}`), h('h2', title || g.name), h('p.intro-how', g.how), h('div.intro-wait', '⏳ ' + t('waitQ'))));
}

export { esc, shortObj };

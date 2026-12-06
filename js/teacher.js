// ============================================================
//  TEACHER APP – sign-in, My Revision Library, upload wizard,
//  question bank editor, game collection + session plan.
//  The live Control Room lives in room.js.
// ============================================================
import { getDB } from './db/index.js';
import { h, esc, toast, uid as makeId, download, fmtDate, debounce, rng, shuffle } from './util.js';
import { extractFile, fileKind } from './extract.js';
import { analyze } from './analyze.js';
import { generateBank, FORMAT_LABELS, layoutCrossword, layoutWordSearch } from './generate.js';
import { GAMES, STAGES, DIFF, compatible, newGame, autoCollection, autoPlan, pickQuestions, usable } from './games.js';
import { Library, useCloud } from './library.js';
import { renderItem } from './render.js';
import { toPlay } from './games.js';
import { TEAM_PRESETS } from './host.js';
import { openRoom, resumeRoom } from './room.js';
import { downloadXlsx, printReport, reportHTML } from './report.js';
import { setLang, getLang } from './i18n.js';

const app = document.getElementById('app');
export const T = { db: null, user: null, rev: null, view: 'library', dirty: false };

// ---- Teacher interface translations (navigation + controls) ----------------
const TA = {
  'My Revision Library': 'مكتبة المراجعة', 'New revision': 'مراجعة جديدة', 'Sign out': 'تسجيل الخروج', 'Save': 'حفظ', 'Launch live session': 'بدء الجلسة المباشرة',
  'Overview': 'نظرة عامة', 'Question Bank': 'بنك الأسئلة', 'Games & Session': 'الألعاب والجلسة', 'Results': 'النتائج', 'Back to library': 'العودة إلى المكتبة',
  'START SESSION': 'ابدأ الجلسة', 'PAUSE': 'إيقاف مؤقت', 'RESUME': 'استئناف', 'END SESSION': 'إنهاء الجلسة', 'SHOW QUESTION': 'اعرض السؤال', 'HIDE QUESTION': 'أخفِ السؤال',
  'START ANSWERING': 'ابدأ الإجابة', 'LOCK ANSWERS': 'أغلق الإجابات', 'UNLOCK ANSWERS': 'افتح الإجابات', 'REVEAL HINT': 'اعرض التلميح', 'REVEAL ANSWER': 'اكشف الإجابة',
  'SHOW EXPLANATION': 'اعرض الشرح', 'RESET QUESTION': 'أعد السؤال', 'NEXT QUESTION': 'السؤال التالي', 'PREVIOUS QUESTION': 'السؤال السابق', 'NEXT ACTIVITY': 'النشاط التالي',
  'PREVIOUS ACTIVITY': 'النشاط السابق', 'END ACTIVITY': 'إنهاء النشاط', 'RESET GAME': 'أعد اللعبة', 'Students': 'الطلاب', 'Live responses': 'الإجابات المباشرة', 'Leaderboard': 'المتصدرون',
};
export const L = s => (getLang() === 'ar' && TA[s]) || s;

// ---------------------------------------------------------------------------
export function modal(content, { wide, onClose } = {}) {
  const back = h('div.modal-back');
  const box = h('div.modal' + (wide ? '.wide' : ''), content);
  back.append(box);
  const close = () => { back.remove(); document.removeEventListener('keydown', esc_); onClose && onClose(); };
  const esc_ = e => { if (e.key === 'Escape') close(); };
  back.addEventListener('mousedown', e => { if (e.target === back) close(); });
  document.addEventListener('keydown', esc_);
  document.body.append(back);
  return { close, box };
}
export function confirmBox(msg, okText = 'Yes', danger) {
  return new Promise(res => {
    let answered = false;
    const done = v => { if (answered) return; answered = true; res(v); };
    const m = modal(h('div', h('h3', msg), h('div.row.end', h('button.btn.ghost', { onclick: () => { done(false); m.close(); } }, 'Cancel'), h('button.btn' + (danger ? '.bad' : ''), { onclick: () => { done(true); m.close(); } }, okText))), { onClose: () => done(false) });
  });
}

function topbar(extra) {
  return h('header.t-top',
    h('a.brand', { href: '#', onclick: e => { e.preventDefault(); go('library'); } }, h('span.logo', '🎮'), h('b', 'ReviewPlay'), h('span.tag', 'Teacher')),
    h('div.grow'),
    extra || '',
    T.db && T.db.mode !== 'firebase' ? h('span.chip.warn', { title: T.db.mode === 'local' ? 'Demo mode: students must be on this computer. Add your Firebase settings to invite students from home.' : 'Test relay server' }, T.db.mode === 'local' ? '🧪 Demo mode' : '🧪 Test server') : h('span.chip.good', '☁️ Online'),
    h('button.btn.tiny.ghost', { onclick: () => { setLang(getLang() === 'en' ? 'ar' : 'en'); rerender(); } }, getLang() === 'en' ? 'العربية' : 'English'),
    T.user && T.db.teacherAuthRequired ? h('button.btn.tiny.ghost', { onclick: async () => { await T.db.signOut(); location.reload(); } }, L('Sign out')) : '');
}

let rerender = () => {};
export function go(view, arg) {
  if (T.dirty && T.view === 'editor' && view !== 'editor' && view !== 'room') { saveRev(); }
  T.view = view;
  document.body.className = 'teacher v-' + view;
  window.scrollTo(0, 0);
  ({ library: viewLibrary, new: viewNew, editor: viewEditor, auth: viewAuth })[view]?.(arg);
}

// ---------------------------------------------------------------------------
async function boot() {
  app.append(h('div.boot', h('div.loader'), 'Loading ReviewPlay…'));
  try { T.db = await getDB(); }
  catch (e) { app.innerHTML = ''; app.append(h('div.card.center', h('h2', '⚠️ Could not connect'), h('p', e.message), h('p.muted', 'Check js/config.js (see SETUP.md).'))); return; }
  if (!T.db.teacherAuthRequired) { T.user = await T.db.teacherSignIn(); useCloud(null); return start(); }
  T.db.onAuth(u => {
    if (u && !u.anonymous) { T.user = u; useCloud(T.db, u.uid); if (T.view === 'auth' || !T.started) start(); }
    else if (!T.started || T.view !== 'auth') { T.user = null; go('auth'); }
  });
}
function start() {
  T.started = true;
  const p = new URLSearchParams(location.search);
  if (p.get('room')) return resumeRoom(p.get('room'));
  go('library');
}

function viewAuth() {
  app.innerHTML = '';
  const email = h('input', { type: 'email', placeholder: 'teacher@school.edu', autocomplete: 'email' });
  const pw = h('input', { type: 'password', placeholder: 'Password (6+ characters)', autocomplete: 'current-password' });
  const msg = h('p.err');
  const act = fn => async () => { msg.textContent = ''; try { await fn(); } catch (e) { msg.textContent = (e.code || '').replace('auth/', '').replace(/-/g, ' ') || e.message; } };
  app.append(topbar(), h('div.auth-card.card',
    h('div.big-emoji', '👩‍🏫'), h('h2', 'Teacher sign in'), h('p.muted', 'Only the teacher signs in. Students join with a link – no accounts.'),
    h('label.f', 'Email', email), h('label.f', 'Password', pw), msg,
    h('div.row', h('button.btn', { onclick: act(() => T.db.teacherSignIn(email.value.trim(), pw.value)) }, 'Sign in'),
      h('button.btn.ghost', { onclick: act(() => T.db.teacherSignUp(email.value.trim(), pw.value)) }, 'Create teacher account'),
      h('button.btn.tiny.ghost', { onclick: act(async () => { await T.db.resetPassword(email.value.trim()); toast('Password reset email sent', 'good'); }) }, 'Forgot password?'))));
  rerender = viewAuth;
}

// ============================================================================
//  MY REVISION LIBRARY
// ============================================================================
const LF = { q: '', grade: '', subject: '', unit: '', sort: 'date' };
async function viewLibrary() {
  rerender = viewLibrary;
  app.innerHTML = '';
  const list = await Library.list();
  const sessions = (await Library.sessions()).sort((a, b) => b.createdAt - a.createdAt);
  const usage = await Library.usage();
  const uniq = k => [...new Set(list.map(r => r[k]).filter(Boolean))].sort();
  const sel = (k, label) => h('select', { onchange: e => { LF[k] = e.target.value; draw(); } }, h('option', { value: '' }, label), ...uniq(k).map(v => h('option', { value: v, selected: LF[k] === v }, v)));
  const search = h('input', { type: 'search', placeholder: '🔍 Search revisions…', value: LF.q, oninput: debounce(e => { LF.q = e.target.value.toLowerCase(); draw(); }, 200) });
  const grid = h('div.lib-grid');
  const fileIn = h('input', { type: 'file', accept: '.json', class: 'hidden', onchange: async e => { try { const n = await Library.importAll(await e.target.files[0].text()); toast(`Imported ${n} revisions`, 'good'); viewLibrary(); } catch (er) { toast(er.message, 'bad'); } } });
  app.append(topbar(), h('main.t-main',
    h('div.lib-head',
      h('div', h('h1', '📚 ' + L('My Revision Library')), h('p.muted', `${list.length} saved revision${list.length === 1 ? '' : 's'}` + (usage && usage.quota ? ` · storage used ${(usage.usage / 1048576).toFixed(1)} MB of ${(usage.quota / 1073741824).toFixed(1)} GB available in this browser` : ''))),
      h('div.row', h('button.btn.big', { onclick: () => go('new') }, '➕ ' + L('New revision')))),
    liveSessionsBox(sessions),
    h('div.filters', search, sel('grade', 'All grades'), sel('subject', 'All subjects'), sel('unit', 'All units'),
      h('select', { onchange: e => { LF.sort = e.target.value; draw(); } }, ...[['date', 'Newest first'], ['name', 'Name A–Z'], ['grade', 'Grade']].map(([v, l]) => h('option', { value: v, selected: LF.sort === v }, l))),
      h('div.grow'),
      h('button.btn.small.ghost', { onclick: async () => download(`ReviewPlay library backup ${new Date().toISOString().slice(0, 10)}.json`, await Library.exportAll(), 'application/json') }, '💾 Export backup'),
      h('button.btn.small.ghost', { onclick: () => fileIn.click() }, '📥 Import backup'), fileIn),
    grid));
  function draw() {
    grid.innerHTML = '';
    let items = list.filter(r => (!LF.grade || r.grade === LF.grade) && (!LF.subject || r.subject === LF.subject) && (!LF.unit || r.unit === LF.unit)
      && (!LF.q || [r.title, r.unit, r.lesson, r.subject, r.grade, ...(r.files || []).map(f => f.name)].join(' ').toLowerCase().includes(LF.q)));
    if (LF.sort === 'name') items.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    if (LF.sort === 'grade') items.sort((a, b) => (a.grade || '').localeCompare(b.grade || '', undefined, { numeric: true }));
    if (!items.length) grid.append(h('div.empty', h('div.big-emoji', '🗂️'), list.length ? 'No revision matches your filters.' : 'Your library is empty. Click “New revision” and upload your first revision sheet!'));
    for (const r of items) grid.append(revCard(r));
  }
  draw();
}

function liveSessionsBox(sessions) {
  const live = sessions.filter(s => s.status !== 'ended').slice(0, 6);
  if (!live.length) return '';
  return h('div.live-box.card', h('div.panel-title', '🟢 Live / unfinished sessions'),
    ...live.map(s => h('div.row.live-row', h('b', s.title), h('span.muted', fmtDate(s.createdAt)), h('div.grow'),
      h('button.btn.small', { onclick: () => resumeRoom(s.sid) }, '▶ Return to Control Room'),
      h('button.btn.small.ghost', { onclick: async () => { if (await confirmBox('Remove this session and all its student data from the database?', 'Remove data', true)) { await T.db.remove(`sessions/${s.sid}`).catch(() => {}); await T.db.remove(`teachers/${T.user.uid}/live/${s.sid}`).catch(() => {}); await Library.removeSession(s.sid); viewLibrary(); } } }, '🗑️ Remove data'))));
}

function revCard(r) {
  const nq = r.bank ? r.bank.questions.filter(q => !q.deleted).length : 0;
  const flagged = r.bank ? r.bank.questions.filter(q => q.flag && !q.deleted).length : 0;
  const act = (label, fn, cls = '.ghost') => h('button.btn.tiny' + cls, { onclick: fn }, label);
  return h('div.rev-card.card',
    h('div.rev-top', h('div.rev-icon', (r.files && r.files[0] ? { pdf: '📕', docx: '📘', pptx: '📙', image: '🖼️', text: '📄' }[r.files[0].kind] : '📄') || '📄'),
      h('div.grow', h('h3', r.title || 'Untitled revision'), h('div.muted.small', [r.grade, r.subject, r.unit, r.lesson].filter(Boolean).join(' · ') || '—'))),
    h('div.rev-stats', h('span.chip', `❓ ${nq} questions`), h('span.chip', `🎲 ${(r.collection || []).length} games`), h('span.chip', `🗓️ ${(r.plan || []).length} in session`), flagged ? h('span.chip.warn', `⚠️ ${flagged} to review`) : '', (r.reports || []).length ? h('span.chip.good', `📊 ${(r.reports || []).length} reports`) : ''),
    h('div.muted.small', 'Created ' + fmtDate(r.createdAt) + (r.files && r.files.length ? ' · ' + r.files.map(f => f.name).join(', ') : '')),
    h('div.rev-actions',
      act('▶ START SESSION', () => openEditor(r.id, 'games', true), '.good'),
      act('📂 Open', () => openEditor(r.id, 'overview')),
      act('✏️ Edit', () => openEditor(r.id, 'bank')),
      act('➕ Add questions', () => openEditor(r.id, 'bank', false, 'add')),
      act('🎲 Regenerate games', async () => { const rv = await Library.get(r.id); rv.collection = autoCollection(rv.bank.questions, Date.now() % 9999); rv.plan = autoPlan(rv.collection, rv.settings?.numGames || 7); await Library.put(rv); toast('New games generated', 'good'); openEditor(r.id, 'games'); }),
      act('📊 Previous results', () => openEditor(r.id, 'results')),
      act('⬇️ Download report', async () => { const rv = await Library.get(r.id); const last = (rv.reports || []).slice(-1)[0]; if (!last) return toast('No reports yet for this revision.', 'bad'); downloadXlsx(last.report); }),
      act('📑 Duplicate', async () => { const rv = await Library.get(r.id); const c = JSON.parse(JSON.stringify(rv)); c.id = makeId('r'); c.title = rv.title + ' (copy)'; c.createdAt = Date.now(); c.reports = []; await Library.put(c); toast('Duplicated', 'good'); viewLibrary(); }),
      act('🗑️ Delete', async () => { if (await confirmBox(`Delete “${r.title}” permanently? This removes its files, questions, games and saved reports from your library.`, 'Delete', true)) { await Library.remove(r.id); toast('Deleted'); viewLibrary(); } }, '.ghost.danger')));
}

async function openEditor(id, tab, launch, action) {
  T.rev = await Library.get(id);
  T.tab = tab || 'overview';
  go('editor', { launch, action });
}

// ============================================================================
//  NEW REVISION – upload & extraction
// ============================================================================
function viewNew() {
  rerender = viewNew;
  app.innerHTML = '';
  const files = [];
  const status = h('div.extract-status');
  const listEl = h('div.file-list');
  const paste = h('textarea', { placeholder: 'Optional: paste text from a revision sheet here…', rows: 5 });
  const ocrLang = h('select', h('option', { value: 'eng' }, 'Photos in English'), h('option', { value: 'eng+ara' }, 'Photos in English + Arabic'), h('option', { value: 'ara' }, 'Photos in Arabic'));
  const input = h('input', { type: 'file', multiple: true, accept: '.pdf,.docx,.pptx,.txt,.md,image/*', class: 'hidden', onchange: e => addFiles(e.target.files) });
  const drop = h('div.drop', { onclick: () => input.click() },
    h('div.big-emoji', '📤'), h('h3', 'Drop your revision materials here'), h('p.muted', 'PDF booklets · PowerPoint (.pptx) · Word (.docx) · photos of worksheets · text files'), h('button.btn', 'Choose files'));
  ['dragover', 'dragenter'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => addFiles(e.dataTransfer.files));
  function addFiles(fl) { for (const f of fl) { if (fileKind(f) === 'unknown') { toast('Not supported: ' + f.name, 'bad'); continue; } files.push(f); } drawFiles(); }
  function drawFiles() {
    listEl.innerHTML = '';
    files.forEach((f, i) => listEl.append(h('div.file-row', h('span', { pdf: '📕', docx: '📘', pptx: '📙', image: '🖼️', text: '📄', 'old-office': '⚠️' }[fileKind(f)] || '📄'), h('b', f.name), h('span.muted', (f.size / 1024).toFixed(0) + ' KB'), h('div.grow'), h('button.iconbtn', { onclick: () => { files.splice(i, 1); drawFiles(); } }, '✖'))));
  }
  const goBtn = h('button.btn.big', { onclick: run }, '✨ Read my material');
  app.append(topbar(), h('main.t-main.narrow',
    h('button.btn.tiny.ghost', { onclick: () => go('library') }, '← ' + L('Back to library')),
    h('h1', '📤 Upload revision material'),
    h('p.muted', 'Everything is read inside your browser – your files are not sent to any paid service.'),
    drop, input, listEl, h('details', h('summary', 'Paste text instead (optional)'), paste), h('div.row', ocrLang, h('div.grow'), goBtn), status));

  async function run() {
    if (!files.length && !paste.value.trim()) return toast('Add a file or paste some text first.', 'bad');
    goBtn.disabled = true;
    const texts = [], notes = [], fileRecs = [];
    try {
      for (const f of files) {
        status.textContent = `📖 ${f.name}…`;
        const r = await extractFile(f, m => (status.textContent = `📖 ${f.name}: ${m}`), { ocrLang: ocrLang.value });
        texts.push(r.text); notes.push(...(r.notes || []));
        const id = makeId('f');
        await Library.putFile(id, f);
        fileRecs.push({ id, name: f.name, size: f.size, kind: r.kind });
      }
      if (paste.value.trim()) texts.push(paste.value);
      const text = texts.join('\n\n');
      if (text.replace(/\s/g, '').length < 40) throw new Error('Very little text was found. If this is a scanned document, try uploading photos of the pages instead.');
      status.textContent = '🧠 Analysing the content…';
      const A = analyze(text);
      readyScreen(text, A, fileRecs, notes);
    } catch (e) { status.innerHTML = ''; status.append(h('div.err', '⚠️ ' + e.message)); goBtn.disabled = false; }
  }
}

function readyScreen(text, A, fileRecs, notes) {
  app.innerHTML = '';
  const g = A.title.match(/grade\s*(\d+)/i);
  const f = {
    title: h('input', { type: 'text', value: (A.unit || A.title || 'Revision').replace(/^grade\s*\d+\s*/i, '') }),
    grade: h('input', { type: 'text', value: g ? 'Grade ' + g[1] : 'Grade 4' }),
    subject: h('input', { type: 'text', value: /english/i.test(text.slice(0, 500)) || true ? 'English' : '' }),
    unit: h('input', { type: 'text', value: A.unit || '' }),
    lesson: h('input', { type: 'text', value: '' }),
    duration: h('input', { type: 'number', value: 40, min: 10, max: 120 }),
    numQ: h('input', { type: 'number', value: 40, min: 5, max: 200 }),
    diff: h('select', h('option', { value: 'mixed' }, 'Mixed (easy → challenging)'), h('option', { value: '1' }, 'Easy'), h('option', { value: '2' }, 'Medium'), h('option', { value: '3' }, 'Challenging')),
    numGames: h('input', { type: 'number', value: 7, min: 1, max: 20 }),
    mode: h('select', h('option', { value: 'individual' }, '🏅 Individual competition'), h('option', { value: 'team' }, '🛡️ Team competition'), h('option', { value: 'collab' }, '🤝 Collaborative (no competition)')),
  };
  f.duration.oninput = () => { f.numQ.value = Math.max(5, Math.round(Number(f.duration.value) * 1.1)); };
  const s = A.stats;
  app.append(topbar(), h('main.t-main.narrow',
    h('div.ready-banner', h('div.big-emoji', '🎉'), h('h1', 'YOUR REVISION SESSION IS READY TO BE CREATED!'),
      h('p', 'Here is what ReviewPlay found in your material:')),
    h('div.found-grid',
      ...[['🎯', A.objectives.length, 'learning objectives'], ['🔤', s.vocab, 'vocabulary words'], ['📐', s.rules, 'grammar rules'], ['💬', s.examples, 'example sentences'], ['📖', s.passages, 'reading passages'], ['❓', s.questions, `existing questions (${s.answered} with answers)`], ['🐝', s.spelling, 'spelling words'], ['✍️', s.writing, 'writing tasks']]
        .map(([i, n, l]) => h('div.found', h('span.fi', i), h('b', n), h('span', l)))),
    A.objectives.length ? h('div.card', h('div.panel-title', 'Learning objectives detected'), h('div.row', ...A.objectives.map(o => h('span.chip.sky', o)))) : '',
    [...notes, ...A.warnings].length ? h('div.card.warnbox', ...[...notes, ...A.warnings].map(n => h('div', '⚠️ ' + n))) : '',
    h('div.card', h('div.panel-title', 'Session settings'), h('div.grid2',
      h('label.f', 'Revision session name', f.title), h('label.f', 'Grade level', f.grade), h('label.f', 'Subject', f.subject), h('label.f', 'Unit', f.unit), h('label.f', 'Lesson', f.lesson),
      h('label.f', 'Session duration (minutes)', f.duration), h('label.f', 'Number of questions', f.numQ), h('label.f', 'Difficulty level', f.diff), h('label.f', 'Number of games', f.numGames), h('label.f', 'Competition', f.mode))),
    h('div.row.end', h('button.btn.ghost', { onclick: () => go('new') }, '← Back'), h('button.btn.big.good', { onclick: create }, '✨ Generate questions & games'))));
  async function create() {
    const settings = { duration: Number(f.duration.value), numQuestions: Number(f.numQ.value), difficulty: f.diff.value, numGames: Number(f.numGames.value), mode: f.mode.value, teams: TEAM_PRESETS.slice(0, 2).map(x => ({ ...x })), welcome: 'Welcome to our revision adventure! Get ready to play and learn. 🌟' };
    const bank = generateBank(A, { seed: Date.now() % 100000 });
    const rev = {
      id: makeId('r'), title: f.title.value.trim() || 'Revision', grade: f.grade.value.trim(), subject: f.subject.value.trim(), unit: f.unit.value.trim(), lesson: f.lesson.value.trim(),
      createdAt: Date.now(), files: fileRecs, extracted: { text, notes },
      analysis: { objectives: A.objectives, stats: A.stats, warnings: A.warnings, vocab: A.vocab.map(v => ({ word: v.word, def: v.def })), rules: A.rules.map(r => ({ text: r.text, objective: r.objective })), passages: A.passages.map(p => ({ title: p.title, text: p.text })), spelling: A.spelling, writing: A.writing.map(w => w.prompt) },
      bank, settings, edits: [], reports: [],
    };
    buildCollectionAndPlan(rev);
    await Library.put(rev);
    T.rev = rev; T.tab = 'bank';
    toast(`${bank.questions.length} questions generated`, 'good');
    go('editor');
  }
}

export function buildCollectionAndPlan(rev, seed = Date.now() % 9999) {
  const st = rev.settings || {};
  rev.collection = autoCollection(rev.bank.questions, seed);
  const n = Math.max(1, Math.min(st.numGames || 7, rev.collection.length));
  rev.plan = autoPlan(rev.collection, n);
  // fill remaining slots with other games from the collection
  for (const g of rev.collection) { if (rev.plan.length >= n) break; if (!rev.plan.some(p => p.id === g.id)) rev.plan.push({ ...g }); }
  // distribute the requested number of questions over the planned games
  const setGames = ['match', 'memory', 'crossword', 'wordsearch', 'open'];
  const flex = rev.plan.filter(g => !setGames.includes(g.type));
  const per = flex.length ? Math.max(3, Math.round(((st.numQuestions || 40) - (rev.plan.length - flex.length)) / flex.length)) : 0;
  const used = new Set();
  rev.plan = rev.plan.map((g, k) => setGames.includes(g.type) ? g : { ...g, count: per, difficulty: st.difficulty || 'mixed', qids: pickQuestions(g.type, rev.bank.questions, { count: per, difficulty: st.difficulty || 'mixed', seed: seed + k, exclude: used }) });
  rev.plan.forEach(g => g.qids.forEach(id => used.add(id)));
  rev.plan = rev.plan.filter(g => g.qids.length);
}

// ============================================================================
//  REVISION EDITOR
// ============================================================================
async function saveRev(silent) {
  if (!T.rev) return;
  await Library.put(T.rev);
  T.dirty = false;
  if (!silent) toast('Saved to My Revision Library', 'good');
}
const autosave = debounce(() => saveRev(true), 1200);
function changed(what) { T.dirty = true; if (what) T.rev.edits.push({ at: Date.now(), what }); if (T.rev.edits.length > 300) T.rev.edits.splice(0, 100); autosave(); }

function viewEditor(arg = {}) {
  rerender = () => viewEditor();
  const r = T.rev;
  app.innerHTML = '';
  const tabs = [['overview', '🔎 ' + L('Overview')], ['bank', '❓ ' + L('Question Bank')], ['games', '🎲 ' + L('Games & Session')], ['results', '📊 ' + L('Results')]];
  const body = h('div.tab-body');
  const title = h('input.title-in', { type: 'text', value: r.title, oninput: e => { r.title = e.target.value; changed(); } });
  app.append(topbar(h('div.row', h('button.btn.small.ghost', { onclick: () => saveRev() }, '💾 ' + L('Save')), h('button.btn.small.good', { onclick: () => launch() }, '🚀 ' + L('Launch live session')))),
    h('main.t-main',
      h('button.btn.tiny.ghost', { onclick: async () => { await saveRev(true); go('library'); } }, '← ' + L('Back to library')),
      h('div.ed-head', title, h('div.row', ...['grade', 'subject', 'unit', 'lesson'].map(k => h('input.meta-in', { type: 'text', placeholder: k[0].toUpperCase() + k.slice(1), value: r[k] || '', oninput: e => { r[k] = e.target.value; changed(); } })))),
      h('nav.tabs', ...tabs.map(([id, label]) => h('button.tab' + (T.tab === id ? '.on' : ''), { onclick: () => { T.tab = id; viewEditor(); } }, label))),
      body));
  ({ overview: tabOverview, bank: tabBank, games: tabGames, results: tabResults })[T.tab](body, arg);
  if (arg.launch) launch();
}

// ---- overview ---------------------------------------------------------------
function tabOverview(el) {
  const r = T.rev, a = r.analysis || {};
  const bank = r.bank.questions.filter(q => !q.deleted);
  const byObj = {}; bank.forEach(q => { byObj[q.objective] = (byObj[q.objective] || 0) + 1; });
  const byFmt = {}; bank.forEach(q => { byFmt[q.format] = (byFmt[q.format] || 0) + 1; });
  el.append(
    h('div.ov-grid',
      h('div.card', h('div.panel-title', '🎯 Learning objectives & coverage'), ...Object.entries(byObj).map(([o, n]) => h('div.cov', h('span', o), h('div.bar', h('i', { style: { width: Math.min(100, n / Math.max(...Object.values(byObj)) * 100) + '%' } })), h('b', n)))),
      h('div.card', h('div.panel-title', '🧩 Question formats'), h('div.row', ...Object.entries(byFmt).map(([f, n]) => h('span.chip', `${FORMAT_LABELS[f] || f}: ${n}`)))),
      h('div.card', h('div.panel-title', '🔤 Vocabulary'), (a.vocab || []).length ? h('table.mini', ...(a.vocab || []).map(v => h('tr', h('td', h('b', v.word)), h('td', v.def)))) : h('p.muted', 'No word–meaning list found.')),
      h('div.card', h('div.panel-title', '📐 Grammar rules'), (a.rules || []).length ? h('ul', ...(a.rules || []).map(x => h('li', h('span.chip.sky', x.objective.replace('Grammar: ', '')), ' ', x.text))) : h('p.muted', 'No grammar rules found.')),
      h('div.card', h('div.panel-title', '📖 Reading passages'), (a.passages || []).length ? h('div', ...(a.passages || []).map(p => h('details', h('summary', p.title), h('p', p.text)))) : h('p.muted', 'No reading passage found.')),
      h('div.card', h('div.panel-title', '🐝 Spelling & ✍️ writing'), h('p', (a.spelling || []).join(', ') || '—'), ...(a.writing || []).map(w => h('p', '✍️ ' + w)))),
    h('div.card', h('div.panel-title', '📄 Original material'),
      h('div.row', ...(r.files || []).map(f => h('button.btn.small.ghost', { onclick: async () => { const rec = await Library.getFile(f.id); if (!rec) return toast('The original file is stored on the computer where it was uploaded.', 'bad'); download(rec.name, rec.blob); } }, '⬇️ ' + f.name))),
      h('details', h('summary', 'Show extracted text'), h('pre.extracted', r.extracted.text))));
}

// ---- question bank -------------------------------------------------------------
const BF = { fmt: '', obj: '', diff: '', flagged: false, q: '' };
function tabBank(el, arg = {}) {
  const r = T.rev;
  const all = r.bank.questions;
  const objs = [...new Set(all.map(q => q.objective))];
  const list = h('div.qlist');
  const count = h('span.muted');
  const flaggedN = all.filter(q => q.flag && !q.deleted).length;
  el.append(
    flaggedN ? h('div.card.warnbox', `⚠️ ${flaggedN} question${flaggedN > 1 ? 's need' : ' needs'} your review: the material did not contain enough information to be sure of the answer. They are NOT used in games until you approve them.`, h('button.btn.tiny.sun', { onclick: () => { BF.flagged = true; tabRedraw(); } }, 'Show them')) : '',
    h('div.filters',
      h('input', { type: 'search', placeholder: '🔍 Search questions…', value: BF.q, oninput: debounce(e => { BF.q = e.target.value.toLowerCase(); draw(); }, 200) }),
      h('select', { onchange: e => { BF.fmt = e.target.value; draw(); } }, h('option', { value: '' }, 'All formats'), ...Object.entries(FORMAT_LABELS).map(([k, v]) => h('option', { value: k, selected: BF.fmt === k }, v))),
      h('select', { onchange: e => { BF.obj = e.target.value; draw(); } }, h('option', { value: '' }, 'All objectives'), ...objs.map(o => h('option', { value: o, selected: BF.obj === o }, o))),
      h('select', { onchange: e => { BF.diff = e.target.value; draw(); } }, h('option', { value: '' }, 'All levels'), ...[1, 2, 3].map(d => h('option', { value: d, selected: String(BF.diff) === String(d) }, DIFF[d]))),
      h('label.check', h('input', { type: 'checkbox', checked: BF.flagged, onchange: e => { BF.flagged = e.target.checked; draw(); } }), ' Needs review only'),
      h('div.grow'), count,
      h('button.btn.small', { onclick: () => editQuestion(null) }, '➕ Add my own question'),
      h('button.btn.small.ghost', { onclick: regenerate }, '🔄 Regenerate questions')),
    list);
  function tabRedraw() { el.innerHTML = ''; tabBank(el); }
  function draw() {
    list.innerHTML = '';
    const qs = all.filter(q => !q.deleted && (!BF.fmt || q.format === BF.fmt) && (!BF.obj || q.objective === BF.obj) && (!BF.diff || String(q.difficulty) === String(BF.diff)) && (!BF.flagged || q.flag)
      && (!BF.q || JSON.stringify([q.prompt, q.sentence, q.options, q.answer, q.pairs]).toLowerCase().includes(BF.q)));
    count.textContent = `${qs.length} of ${all.filter(q => !q.deleted).length} questions`;
    const shown = qs.slice(0, 400);
    for (const q of shown) list.append(qRow(q, draw));
    if (qs.length > shown.length) list.append(h('p.muted', `Showing first 400 – use the filters to narrow down.`));
  }
  draw();
  if (arg.action === 'add') editQuestion(null);
}
export function answerText(q) {
  if (q.answer == null) return q.teacherMarked ? 'Teacher-marked' : '— missing —';
  if (q.kind === 'choice') return q.options[q.answer];
  if (q.kind === 'tapword') return `"${q.words[q.answer]}" → "${q.correction}"`;
  if (q.kind === 'match' || q.kind === 'memory') return q.pairs.map(p => p[0] + ' = ' + p[1]).join(' · ');
  if (Array.isArray(q.answer)) return q.answer.join(', ');
  return String(q.answer);
}
function qRow(q, redraw) {
  const used = (T.rev.plan || []).filter(g => g.qids.includes(q.id)).map(g => GAMES[g.type].icon);
  return h('div.qrow' + (q.flag ? '.flag' : ''),
    h('div.qmeta', h('span.chip', FORMAT_LABELS[q.format] || q.format), h('span.chip.' + ({ 1: 'good', 2: 'sky', 3: 'bad' }[q.difficulty]), DIFF[q.difficulty]), h('span.chip', q.objective), q.origin === 'teacher' ? h('span.chip.sun', '👩‍🏫 yours') : q.origin === 'extracted' ? h('span.chip', '📄 from sheet') : '', used.length ? h('span.chip', 'in: ' + used.join(' ')) : ''),
    h('div.qtext', { dir: 'auto' }, h('b', q.prompt), q.sentence ? h('div', '“' + q.sentence + '”') : '', q.words ? h('div', q.words.join(' ')) : '', q.options ? h('div.muted.small', q.options.join(' · ')) : ''),
    h('div.qans', { dir: 'auto' }, '🔑 ', answerText(q)),
    q.flag ? h('div.qflag', '⚠️ ' + q.flag) : '',
    h('div.qact',
      h('button.btn.tiny.ghost', { onclick: () => preview(q) }, '👁️ Preview'),
      h('button.btn.tiny', { onclick: () => editQuestion(q, redraw) }, '✏️ Edit'),
      q.flag && q.answer != null ? h('button.btn.tiny.good', { onclick: () => { delete q.flag; changed('approve ' + q.id); redraw(); } }, '✔ Approve') : '',
      h('button.btn.tiny.ghost.danger', { onclick: () => { q.deleted = true; T.rev.plan.forEach(g => (g.qids = g.qids.filter(id => id !== q.id))); changed('delete ' + q.id); redraw(); } }, '🗑️')));
}
function preview(q) {
  const box = h('div');
  const { pub, key } = toPlay(q, 'preview', 0, 1);
  renderItem(box, pub, { mode: 'teacher', key, passages: T.rev.bank.passages ? Object.fromEntries(Object.entries(T.rev.bank.passages)) : {} });
  const sbox = h('div');
  renderItem(sbox, pub, { mode: 'student', accepting: true, onSubmit: v => toast('Student would submit: ' + JSON.stringify(v)), draftKey: 'pv' + q.id });
  modal(h('div', h('h3', 'Preview'), h('div.pv-grid', h('div', h('div.panel-title', 'Teacher view (with answer)'), box), h('div', h('div.panel-title', 'Student view (try it)'), sbox))), { wide: true });
}

async function regenerate() {
  if (!(await confirmBox('Regenerate all automatically generated questions? Your own questions and the questions you edited are kept.', 'Regenerate'))) return;
  const r = T.rev;
  const A = analyze(r.extracted.text);
  const fresh = generateBank(A, { seed: Date.now() % 100000 });
  const keep = r.bank.questions.filter(q => q.origin === 'teacher' || q.edited);
  let n = Math.max(0, ...r.bank.questions.map(q => Number(String(q.id).replace(/\D/g, '')) || 0));
  fresh.questions.forEach(q => (q.id = 'q' + (++n)));
  r.bank = { questions: [...keep, ...fresh.questions], passages: fresh.passages };
  buildCollectionAndPlan(r);
  changed('regenerate');
  toast(`${fresh.questions.length} new questions generated`, 'good');
  viewEditor();
}

// ---- question editor -------------------------------------------------------
const NEW_TYPES = {
  mcq: 'Multiple choice', tf: 'True or False', fill: 'Fill in the blank (typed)', short: 'Short answer (typed)', build: 'Sentence builder (put words in order)',
  mistake: 'Find the mistake', correct: 'Correct the sentence', unscramble: 'Unscramble a word', match: 'Matching (word = meaning)', memory: 'Memory pairs', wordsearch: 'Word search', crossword: 'Crossword', open: 'Writing task (teacher-marked)',
};
function editQuestion(q, redraw) {
  const isNew = !q;
  let type = q ? (q.kind === 'text' && !['fill', 'correct'].includes(q.format) ? 'short' : q.format) : 'mcq';
  if (q && ['vocab', 'reading', 'spelling'].includes(q.format) && q.kind === 'choice') type = 'mcq';
  if (q && q.format === 'detective') type = 'short';
  if (q && q.format === 'fill' && q.kind === 'choice') type = 'mcq';
  const objs = [...new Set(T.rev.bank.questions.map(x => x.objective).concat(T.rev.analysis?.objectives || []))];
  const form = h('div.qform');
  const box = h('div', h('h2', isNew ? '➕ Add a question' : '✏️ Edit question'), isNew ? h('label.f', 'Question type', h('select', { onchange: e => { type = e.target.value; draw(); } }, ...Object.entries(NEW_TYPES).map(([k, v]) => h('option', { value: k }, v)))) : '', form);
  const m = modal(box, { wide: true });
  let F = {};
  function draw() {
    form.innerHTML = ''; F = {};
    const field = (k, label, el) => { F[k] = el; form.append(h('label.f', label, el)); return el; };
    const txt = (v = '') => h('input', { type: 'text', value: v });
    const area = (v = '', rows = 3) => { const t = h('textarea', { rows }); t.value = v; return t; };
    const pairsText = p => (p || []).map(x => x[0] + ' = ' + x[1]).join('\n');
    if (['mcq', 'tf', 'fill', 'short', 'open', 'match', 'memory', 'wordsearch', 'crossword', 'unscramble', 'build', 'mistake', 'correct'].includes(type)) {
      const defaults = { match: 'Match each word with its meaning.', memory: 'Find the matching pairs: word + meaning.', wordsearch: 'Find the hidden words from the lesson.', crossword: 'Complete the crossword using the clues.', unscramble: 'Unscramble the letters to spell a word from the lesson.', build: 'Put the words in the correct order.', mistake: 'Tap the word that is wrong.', correct: 'Correct this sentence:' };
      field('prompt', type === 'fill' ? 'Sentence with ______ for the gap' : 'Question / instruction', area(q ? q.prompt : (defaults[type] || ''), 2));
    }
    if (type === 'mcq') {
      const opts = q && q.options ? q.options.slice() : ['', '', '', ''];
      while (opts.length < 4) opts.push('');
      const wrap = h('div.opts-edit');
      F.options = []; F.correct = [];
      opts.forEach((o, i) => { const rb = h('input', { type: 'radio', name: 'correct', checked: q ? q.answer === i : i === 0 }); const t = txt(o); F.options.push(t); F.correct.push(rb); wrap.append(h('div.row', rb, h('b', 'ABCDEF'[i]), t)); });
      form.append(h('label.f', 'Options (tick the correct one; leave empty to drop)', wrap));
    }
    if (type === 'tf') { field('tf', 'Correct answer', h('select', h('option', { value: '0', selected: !q || q.answer === 0 }, 'True'), h('option', { value: '1', selected: q && q.answer === 1 }, 'False'))); }
    if (type === 'fill' || type === 'short') { field('answer', 'Correct answer', txt(q && q.answer != null ? q.answer : '')); field('accept', 'Other accepted answers (comma separated)', txt(q && q.accept ? q.accept.filter(a => a !== q.answer).join(', ') : '')); }
    if (type === 'build') field('answer', 'The correct sentence (the words will be shuffled for students)', txt(q ? q.answer : ''));
    if (type === 'unscramble') field('answer', 'The word (letters will be shuffled)', txt(q ? q.answer : ''));
    if (type === 'correct') { field('sentence', 'Sentence WITH the mistake', txt(q ? q.sentence : '')); field('answer', 'Correct sentence', txt(q ? q.answer : '')); }
    if (type === 'mistake') { field('sentence', 'Sentence WITH the mistake', txt(q ? q.words.join(' ') : '')); field('wrong', 'The wrong word (exactly as in the sentence)', txt(q ? q.words[q.answer] : '')); field('correction', 'The correct word', txt(q ? q.correction : '')); }
    if (['match', 'memory'].includes(type)) field('pairs', 'Pairs – one per line:  word = meaning', area(q ? pairsText(q.pairs) : '', 6));
    if (type === 'wordsearch') field('words', 'Words to hide (one per line or comma separated, 3–10 letters)', area(q ? (q.answer || []).join(', ') : '', 3));
    if (type === 'crossword') field('pairs', 'Words and clues – one per line:  word = clue', area(q ? (q.crossword.entries.map(e => e.word.toLowerCase() + ' = ' + e.clue)).join('\n') : '', 6));
    field('explanation', 'Explanation shown after the reveal', area(q ? q.explanation || '' : '', 2));
    field('hint', 'Hint (optional)', txt(q ? q.hint || '' : ''));
    const row = h('div.grid2');
    F.difficulty = h('select', ...[1, 2, 3].map(d => h('option', { value: d, selected: (q ? q.difficulty : 2) === d }, DIFF[d])));
    F.objective = h('input', { type: 'text', value: q ? q.objective : (objs[0] || 'General'), list: 'objlist' });
    row.append(h('label.f', 'Difficulty', F.difficulty), h('label.f', 'Learning objective', F.objective), h('datalist#objlist', ...objs.map(o => h('option', { value: o }))));
    form.append(row);
    form.append(h('div.row.end', q && q.source ? h('span.muted.small.grow', '📄 Source: ' + q.source) : h('div.grow'), h('button.btn.ghost', { onclick: m.close }, 'Cancel'), h('button.btn.good', { onclick: save }, isNew ? 'Add question' : 'Save changes')));
  }
  draw();
  function save() {
    const v = k => (F[k] ? F[k].value.trim() : '');
    const base = { prompt: v('prompt'), explanation: v('explanation'), hint: v('hint'), difficulty: Number(F.difficulty.value), objective: v('objective') || 'General' };
    let nq;
    const rnd = rng(Date.now() % 9999);
    const pairs = () => v('pairs').split('\n').map(l => l.split(/\s*=\s*/)).filter(p => p[0] && p[1]).map(p => [p[0].trim(), p.slice(1).join(' = ').trim()]);
    try {
      if (type === 'mcq') {
        const opts = [], ci = F.correct.findIndex(r => r.checked);
        let ans = null;
        F.options.forEach((t, i) => { if (t.value.trim()) { if (i === ci) ans = opts.length; opts.push(t.value.trim()); } });
        if (opts.length < 2) throw new Error('Add at least two options.');
        if (ans == null) throw new Error('Tick the correct option.');
        nq = { ...base, format: q && ['vocab', 'reading', 'spelling', 'fill'].includes(q.format) ? q.format : 'mcq', kind: 'choice', options: opts, answer: ans };
      } else if (type === 'tf') nq = { ...base, format: 'tf', kind: 'choice', options: ['True', 'False'], answer: Number(v('tf')) };
      else if (type === 'fill' || type === 'short') {
        if (!v('answer')) throw new Error('Type the correct answer.');
        if (type === 'fill' && !/______/.test(base.prompt)) base.prompt = base.prompt + ' ______';
        nq = { ...base, format: type === 'fill' ? 'fill' : (q && q.format === 'detective' ? 'detective' : q && q.format === 'reading' ? 'reading' : 'open'), kind: 'text', answer: v('answer'), accept: [v('answer'), ...v('accept').split(',').map(s => s.trim()).filter(Boolean)], pattern: q && q.pattern };
        if (nq.format === 'detective') nq.pattern = v('answer')[0].toUpperCase() + ' ' + '_ '.repeat(v('answer').length - 1).trim();
      } else if (type === 'build') {
        const tk = v('answer').split(/\s+/).filter(Boolean); if (tk.length < 3) throw new Error('Type a sentence of at least 3 words.');
        nq = { ...base, format: 'build', kind: 'order', unit: 'word', tokens: shuffle(tk, rnd), answer: v('answer') };
      } else if (type === 'unscramble') {
        const w = v('answer').replace(/\s/g, ''); if (w.length < 3) throw new Error('Type a word of 3+ letters.');
        let tk = shuffle(w.toLowerCase().split(''), rnd); if (tk.join('') === w.toLowerCase()) tk = tk.reverse();
        nq = { ...base, format: 'unscramble', kind: 'order', unit: 'letter', tokens: tk, answer: w };
      } else if (type === 'correct') {
        if (!v('sentence') || !v('answer')) throw new Error('Fill both sentences.');
        nq = { ...base, format: 'correct', kind: 'text', sentence: v('sentence'), answer: v('answer'), accept: [v('answer')] };
      } else if (type === 'mistake') {
        const words = v('sentence').split(/\s+/).filter(Boolean);
        const idx = words.findIndex(w => w.replace(/[^\w']/g, '').toLowerCase() === v('wrong').replace(/[^\w']/g, '').toLowerCase());
        if (idx < 0) throw new Error('The wrong word must appear in the sentence.');
        nq = { ...base, format: 'mistake', kind: 'tapword', words, answer: idx, correction: v('correction') };
      } else if (type === 'match' || type === 'memory') {
        const p = pairs(); if (p.length < 2) throw new Error('Add at least 2 pairs (word = meaning).');
        nq = { ...base, format: type, kind: type, pairs: p, answer: p.map(x => x[0]) };
      } else if (type === 'wordsearch') {
        const words = v('words').split(/[\n,]+/).map(s => s.trim()).filter(w => /^[A-Za-z]{3,10}$/.test(w));
        if (words.length < 2) throw new Error('Add at least 2 words (letters only, 3–10 letters).');
        const ws = layoutWordSearch(words, rnd, 10);
        nq = { ...base, format: 'wordsearch', kind: 'wordsearch', wordsearch: ws, answer: ws.words };
      } else if (type === 'crossword') {
        const p = pairs(); const cw = layoutCrossword(p.map(x => ({ word: x[0], clue: x[1] })), rnd);
        if (!cw || cw.entries.length < 2) throw new Error('These words could not be crossed. Add more words that share letters.');
        nq = { ...base, format: 'crossword', kind: 'crossword', crossword: cw, answer: cw.entries.map(e => e.word) };
      } else if (type === 'open') nq = { ...base, format: 'open', kind: 'open', answer: null, teacherMarked: true };
    } catch (e) { return toast(e.message, 'bad'); }
    if (!base.prompt) return toast('Please write the question.', 'bad');
    if (isNew) {
      const n = Math.max(0, ...T.rev.bank.questions.map(x => Number(String(x.id).replace(/\D/g, '')) || 0)) + 1;
      nq.id = 'q' + n; nq.origin = 'teacher';
      T.rev.bank.questions.unshift(nq);
      changed('add ' + nq.id);
    } else {
      const keep = { id: q.id, origin: q.origin, source: q.source, context: q.context };
      for (const k of Object.keys(q)) delete q[k];
      Object.assign(q, nq, keep, { edited: true });
      changed('edit ' + q.id);
    }
    m.close();
    toast(isNew ? 'Question added' : 'Changes saved', 'good');
    if (T.tab === 'bank') viewEditor(); else redraw && redraw();
  }
}

// ---- games & session plan -------------------------------------------------
function tabGames(el) {
  const r = T.rev; const st = r.settings = r.settings || {};
  r.collection = r.collection || []; r.plan = r.plan || [];
  const bank = r.bank.questions;
  const est = r.plan.reduce((s, g) => s + Math.max(1, g.qids.length) * (['match', 'memory', 'crossword', 'wordsearch'].includes(g.type) ? 4 : 1.1) + 1, 0);
  const planList = h('div.plan');
  const coll = h('div.coll');

  // mode + teams
  const teamBox = h('div.teams-edit');
  const drawTeams = () => {
    teamBox.innerHTML = '';
    if (st.mode !== 'team') return;
    st.teams = st.teams && st.teams.length ? st.teams : TEAM_PRESETS.slice(0, 2).map(x => ({ ...x }));
    teamBox.append(h('div.row', h('b', 'Teams:'), h('select', { onchange: e => { const n = Number(e.target.value); st.teams = TEAM_PRESETS.slice(0, n).map((p, k) => st.teams[k] || { ...p }); changed(); drawTeams(); } }, ...[2, 3, 4].map(n => h('option', { value: n, selected: st.teams.length === n }, n + ' teams')))),
      h('div.row', ...st.teams.map(tm => h('div.team-edit', { style: { borderColor: tm.color } }, h('span', tm.icon), h('input', { type: 'text', value: tm.name, oninput: e => { tm.name = e.target.value; changed(); } })))),
      h('p.muted.small', 'Students are shared out automatically and evenly when they join; you can move anyone in the Control Room.'));
  };
  el.append(
    h('div.card',
      h('div.row.between', h('div', h('div.panel-title', '⚙️ Session settings'), h('div.muted.small', `Estimated length: about ${Math.round(est)} minutes · ${r.plan.reduce((s, g) => s + g.qids.length, 0)} questions in ${r.plan.length} activities`))),
      h('div.grid2',
        h('label.f', 'Competition mode', h('select', { onchange: e => { st.mode = e.target.value; changed(); drawTeams(); } }, ...[['individual', '🏅 Individual competition'], ['team', '🛡️ Team competition'], ['collab', '🤝 Collaborative classroom (no competition)']].map(([v, l]) => h('option', { value: v, selected: (st.mode || 'individual') === v }, l)))),
        h('label.f', 'Welcome message (waiting room)', h('input', { type: 'text', value: st.welcome || '', oninput: e => { st.welcome = e.target.value; changed(); } }))),
      teamBox),
    h('div.two-pane',
      h('div', h('h2', '🗓️ Session plan (teacher-paced order)'), h('p.muted.small', 'Students see one activity at a time – only when you move on. Use ↑ ↓ to reorder.'), planList,
        h('div.card.stage7', '📊 Stage 7: Results and reflection – shown automatically when you end the session.')),
      h('div', h('h2', '🎲 Game collection for this lesson'), h('p.muted.small', 'All games are generated from the same uploaded material. Add any of them to the session – questions can be reused in different formats.'), coll,
        addGameRow())));
  drawTeams();

  function drawPlan() {
    planList.innerHTML = '';
    if (!r.plan.length) planList.append(h('div.empty', 'No activities yet – add games from the collection.'));
    r.plan.forEach((g, k) => planList.append(gameCard(g, true, k)));
  }
  function drawColl() {
    coll.innerHTML = '';
    r.collection.forEach(g => coll.append(gameCard(g, false)));
  }
  function gameCard(g, inPlan, k) {
    const G = GAMES[g.type];
    const nComp = compatible(g.type, bank).length;
    const card = h('div.gcard.s-' + G.theme + 'x' + (inPlan ? '.inplan' : ''),
      h('div.gc-icon.s-' + G.theme, G.icon),
      h('div.gc-body',
        h('div.row', inPlan ? h('input.gc-title', { type: 'text', value: g.title, oninput: e => { g.title = e.target.value; changed(); } }) : h('b', G.name), inPlan ? h('select.small', { onchange: e => { g.stage = e.target.value; changed(); } }, ...STAGES.map(s => h('option', { value: s.id, selected: g.stage === s.id }, s.icon + ' ' + s.name))) : ''),
        h('div.muted.small', G.blurb),
        h('div.row.small',
          h('span.chip', `${g.qids.length} question${g.qids.length === 1 ? '' : 's'}`),
          !['match', 'memory', 'crossword', 'wordsearch'].includes(g.type) ? h('label.inline', '# ', h('input.num', { type: 'number', min: 1, max: nComp, value: g.qids.length, onchange: e => { g.count = Number(e.target.value); g.qids = pickQuestions(g.type, bank, { count: g.count, difficulty: g.difficulty, seed: Date.now() % 999 }); changed(); redraw(); } })) : '',
          h('select.small', { onchange: e => { g.difficulty = e.target.value; g.qids = pickQuestions(g.type, bank, { count: g.qids.length || G.count, difficulty: g.difficulty, seed: Date.now() % 999 }); changed(); redraw(); } }, ...[['mixed', 'Mixed'], ['1', 'Easy'], ['2', 'Medium'], ['3', 'Challenging']].map(([v, l]) => h('option', { value: v, selected: String(g.difficulty || 'mixed') === v }, l))),
          h('span.muted', `${nComp} available`))),
      h('div.gc-act',
        inPlan ? h('button.iconbtn', { title: 'Move up', disabled: k === 0, onclick: () => { [r.plan[k - 1], r.plan[k]] = [r.plan[k], r.plan[k - 1]]; changed(); redraw(); } }, '↑') : '',
        inPlan ? h('button.iconbtn', { title: 'Move down', disabled: k === r.plan.length - 1, onclick: () => { [r.plan[k + 1], r.plan[k]] = [r.plan[k], r.plan[k + 1]]; changed(); redraw(); } }, '↓') : '',
        h('button.btn.tiny.ghost', { onclick: () => chooseQuestions(g) }, '☑️ Questions'),
        h('button.btn.tiny.ghost', { onclick: () => { g.qids = pickQuestions(g.type, bank, { count: g.qids.length || G.count, difficulty: g.difficulty, seed: Date.now() % 9999 }); changed(); redraw(); toast('New questions picked'); } }, '🔄'),
        h('button.btn.tiny.ghost', { onclick: () => previewGame(g) }, '👁️'),
        inPlan ? h('button.btn.tiny.ghost.danger', { onclick: () => { r.plan.splice(k, 1); changed(); redraw(); } }, '✖') : h('button.btn.tiny', { onclick: () => { r.plan.push({ ...JSON.parse(JSON.stringify(g)), id: 'g' + Math.random().toString(36).slice(2, 8), stage: 'gamezone' }); changed(); redraw(); toast(G.name + ' added to the session', 'good'); } }, '➕ Add to session')));
    return card;
  }
  function addGameRow() {
    const sel = h('select', ...Object.entries(GAMES).map(([k, G]) => { const n = compatible(k, bank).length; return h('option', { value: k, disabled: !n }, `${G.icon} ${G.name}${n ? '' : ' (needs suitable content)'}`); }));
    return h('div.row.card', h('b', 'Generate another game:'), sel, h('button.btn.small', { onclick: () => { const g = newGame(sel.value, bank, { seed: Date.now() % 9999 }); if (!g.qids.length) return toast('Not enough suitable questions for this game.', 'bad'); r.collection.push(g); changed(); redraw(); toast('Game generated', 'good'); } }, '✨ Generate'));
  }
  function redraw() { drawPlan(); drawColl(); }
  redraw();
}
function chooseQuestions(g) {
  const pool = compatible(g.type, T.rev.bank.questions);
  const chosen = new Set(g.qids);
  const list = h('div.pick-list');
  const cnt = h('b');
  const upd = () => (cnt.textContent = chosen.size + ' selected');
  pool.forEach(q => {
    const cb = h('input', { type: 'checkbox', checked: chosen.has(q.id), onchange: e => { e.target.checked ? chosen.add(q.id) : chosen.delete(q.id); upd(); } });
    list.append(h('label.pick', cb, h('span.chip', FORMAT_LABELS[q.format]), h('span.chip', DIFF[q.difficulty]), h('span', { dir: 'auto' }, q.prompt + (q.sentence ? ' “' + q.sentence + '”' : '') + (q.words ? ' ' + q.words.join(' ') : '')), h('span.muted.small', ' 🔑 ' + answerText(q))));
  });
  upd();
  const m = modal(h('div', h('h2', `☑️ Questions for ${GAMES[g.type].icon} ${g.title}`), h('p.muted', 'Tick the questions to use in this game. The same question can be used in several games.'), list,
    h('div.row.end', cnt, h('div.grow'), h('button.btn.ghost', { onclick: () => m.close() }, 'Cancel'), h('button.btn.good', { onclick: () => { g.qids = pool.filter(q => chosen.has(q.id)).map(q => q.id); g.count = g.qids.length; changed(); m.close(); viewEditor(); } }, 'Use these questions'))), { wide: true });
}
function previewGame(g) {
  const bank = new Map(T.rev.bank.questions.map(q => [q.id, q]));
  const qs = g.qids.map(id => bank.get(id)).filter(Boolean);
  let i = 0;
  const box = h('div'); const nav = h('div.row');
  const draw = () => {
    const { pub, key } = toPlay(qs[i], g.type, i, 3);
    renderItem(box, pub, { mode: 'teacher', key });
    nav.innerHTML = '';
    nav.append(h('button.btn.small.ghost', { disabled: i === 0, onclick: () => { i--; draw(); } }, '← Prev'), h('b', `${i + 1} / ${qs.length}`), h('button.btn.small.ghost', { disabled: i >= qs.length - 1, onclick: () => { i++; draw(); } }, 'Next →'));
  };
  if (!qs.length) return toast('No questions in this game yet.', 'bad');
  modal(h('div', h('h2', GAMES[g.type].icon + ' ' + g.title), h('p.muted', GAMES[g.type].how), nav, box), { wide: true });
  draw();
}

// ---- results tab ------------------------------------------------------------
function tabResults(el) {
  const reps = (T.rev.reports || []).slice().reverse();
  if (!reps.length) { el.append(h('div.empty', h('div.big-emoji', '📊'), 'No sessions played with this revision yet.')); return; }
  for (const rp of reps) {
    const box = h('div.report-wrap', { html: reportHTML(rp.report) });
    el.append(h('details.card', { open: rp === reps[0] }, h('summary', h('b', fmtDate(rp.date)), ` · ${rp.report.totals.participated} students · class average ${rp.report.totals.classAverage}%`),
      h('div.row', h('button.btn.small', { onclick: () => downloadXlsx(rp.report) }, '⬇️ Excel'), h('button.btn.small.ghost', { onclick: () => printReport(rp.report) }, '🖨️ PDF / Print'),
        h('button.btn.small.sun', { onclick: () => planFromReport(rp.report) }, '🎯 Plan next revision from these results')), box));
  }
}
export async function planFromReport(report) {
  const weak = report.objectives.filter(o => o.status === 'Needs more revision').map(o => o.objective);
  const r = T.rev;
  const bank = weak.length ? r.bank.questions.filter(q => weak.includes(q.objective)) : r.bank.questions;
  const coll = autoCollection(bank, Date.now() % 9999);
  r.plan = autoPlan(coll, r.settings?.numGames || 6);
  r.collection = [...coll, ...(r.collection || []).filter(g => !coll.some(c => c.type === g.type))];
  changed('plan from results');
  T.tab = 'games';
  toast(weak.length ? 'New plan focuses on: ' + weak.join(', ') : 'All objectives mastered – a fresh mixed plan was created.', 'good', 5000);
  go('editor');
}

// ---- launch -----------------------------------------------------------------
async function launch() {
  const r = T.rev;
  if (!r.plan || !r.plan.length) { T.tab = 'games'; viewEditor(); return toast('Add at least one game to the session plan first.', 'bad'); }
  const flaggedInPlan = r.plan.flatMap(g => g.qids).map(id => r.bank.questions.find(q => q.id === id)).filter(q => q && !usable(q));
  r.plan.forEach(g => (g.qids = g.qids.filter(id => { const q = r.bank.questions.find(x => x.id === id); return q && usable(q); })));
  if (flaggedInPlan.length) toast(`${flaggedInPlan.length} unapproved/deleted questions were skipped.`, 'info', 4000);
  await saveRev(true);
  openRoom(r);
}

boot();

// End-to-end test: 1 teacher browser + 3 completely separate student browsers.
//   node tools/relay-server.mjs 8080 &   then   node tests/e2e.mjs
// Uses Playwright (free, open-source). Each student is an isolated browser
// context (separate storage, separate identity) – like separate devices.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.BASE || 'http://localhost:8080';
const SHOTS = process.env.SHOTS || 'tests/screenshots';
const exe = process.env.CHROME || undefined;
fs.mkdirSync(SHOTS, { recursive: true });
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? '✅' : '❌'} ${name}${detail ? '  — ' + detail : ''}`); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
const errors = [];
async function newPage(label, viewport) {
  const ctx = await browser.newContext({ viewport: viewport || { width: 1440, height: 950 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(`${label}: ${e.message}`));
  p.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL|fonts\.g|net::ERR|status of 403/.test(m.text())) errors.push(`${label} console: ${m.text()}`); });
  return p;
}
process.on('uncaughtException', e => { console.log('FAILED:', e.message.split('\n')[0], (e.stack || '').split('\n').find(l => l.includes('e2e.mjs'))); console.log('Page errors so far:\n' + errors.join('\n')); process.exit(1); });
const shot = (p, n) => p.screenshot({ path: path.join(SHOTS, n + '.png') });

// ---------------------------------------------------------------- teacher
const T = await newPage('teacher');
await T.goto(BASE + '/teacher.html');
await T.waitForSelector('text=My Revision Library');
await T.click('text=New revision');
await T.setInputFiles('input[type=file][multiple]', 'samples/grade4-unit5-revision.pdf');
await T.click('text=Read my material');
await T.waitForSelector('text=YOUR REVISION SESSION IS READY TO BE CREATED!', { timeout: 30000 });
await shot(T, '01-ready');
const found = await T.$$eval('.found b', els => els.map(e => e.textContent));
check('PDF extracted: objectives, vocabulary, rules, passage, questions found', Number(found[0]) >= 5 && Number(found[1]) === 8 && Number(found[4]) === 1, 'counts ' + found.join('/'));
// choose 8 games so the plan covers many game types, team mode off
await T.fill('label:has-text("Number of games") input', '8');
await T.fill('label:has-text("Number of questions") input', '30');
await T.click('text=Generate questions & games');
await T.waitForSelector('.qrow');
const nQ = await T.$$eval('.qrow', e => e.length);
check('Question bank generated automatically', nQ > 100, nQ + ' questions');
const flagged = await T.$$eval('.qrow.flag', e => e.length);
check('Unanswerable question flagged for teacher review (not guessed)', flagged >= 1, flagged + ' flagged');
await shot(T, '02-bank');

// edit a question (teacher can change wording)
await T.locator('.qrow').first().locator('text=Edit').click();
await T.waitForSelector('.qform');
const promptBox = T.locator('.qform textarea').first();
const old = await promptBox.inputValue();
await promptBox.fill(old + ' (edited)');
await T.click('text=Save changes');
await T.waitForSelector('text=(edited)');
check('Teacher can edit a generated question', true);

// add own question
await T.click('text=Add my own question');
await T.locator('.qform textarea').first().fill('Which animal has a hump?');
const optInputs = T.locator('.opts-edit input[type=text]');
await optInputs.nth(0).fill('camel'); await optInputs.nth(1).fill('tent'); await optInputs.nth(2).fill('oasis');
await T.click('text=Add question');
await T.waitForSelector('text=Which animal has a hump?');
check('Teacher can add her own question', true);

await T.click('text=Games & Session');
await T.waitForSelector('.gcard');
const planTypes = await T.$$eval('.plan .gcard .gc-icon', e => e.map(x => x.textContent));
const collN = await T.$$eval('.coll .gcard', e => e.length);
check('Game collection generated from ONE upload', collN >= 15, collN + ' different games available');
check('Session plan has several games', planTypes.length >= 5, planTypes.join(' '));
await shot(T, '03-games');

// library persisted
await T.click('text=Back to library');
await T.waitForSelector('.rev-card');
check('Revision saved in My Revision Library', (await T.$$eval('.rev-card', e => e.length)) >= 1);
await shot(T, '04-library');
await T.locator('.rev-card').first().locator('text=START SESSION').click();
await T.waitForSelector('.link-in', { timeout: 15000 });
const link = await T.inputValue('.link-in');
check('Unique student joining link created', /join\.html\?s=[a-z0-9]+$/.test(link), link);

// ---------------------------------------------------------------- students
const names = ['Sara', 'Omar', 'Lina'];
const S = [];
for (const [k, n] of names.entries()) {
  const p = await newPage('student-' + n, k === 2 ? { width: 390, height: 844 } : { width: 1100, height: 900 });
  await p.goto(link.replace(/^https?:\/\/[^/]+/, BASE));
  await p.waitForSelector('.name-in');
  await p.fill('.name-in', n);
  await p.click('text=Let\'s go!');
  await p.waitForSelector('text=Waiting for your teacher to start the revision adventure!');
  S.push(p);
}
await sleep(600);
await shot(S[0], '05-student-waiting');
const teacherSees = await T.$$eval('.lobby-names .chip', e => e.map(x => x.textContent));
check('Teacher sees students joining in real time', names.every(n => teacherSees.includes(n)), teacherSees.join(', '));
const joinedCount = await S[0].textContent('.joined b');
check('Waiting room shows number of students joined', joinedCount === '3', joinedCount);
await shot(T, '06-teacher-lobby');

// students cannot control the session (server rejects)
const hack = await S[0].evaluate(async () => {
  const sid = new URLSearchParams(location.search).get('s');
  const r = await fetch('/__relay/write', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ uid: sessionStorage.getItem('rp-uid-student'), ops: [[`sessions/${sid}/state/phase`, 'playing']] }) });
  return r.status;
});
check('A student cannot start/advance the session (write rejected)', hack === 403, 'HTTP ' + hack);
check('Students still waiting (cannot start themselves)', await S[1].isVisible('text=Waiting for your teacher'));

// ---------------------------------------------------------------- START
await T.click('text=START SESSION');
await S[0].waitForSelector('.intro');
check('START: first activity appears on all student screens', (await Promise.all(S.map(p => p.isVisible('.intro')))).every(Boolean));

const btn = label => T.locator('.cbtn', { hasText: label });
async function answerAs(p, mode, teacherRight) {
  // mode: 'right' | 'wrong'
  const kind = await p.$eval('.item', el => [...el.classList].find(c => c.startsWith('k-')).slice(2));
  const instant = await p.$('.f-tf') && (await p.$eval('body', b => b.className)).includes('tfarena');
  if (kind === 'choice') {
    const n = await p.$$eval('.opt', e => e.length);
    const idx = mode === 'right' && teacherRight != null ? teacherRight : ((teacherRight ?? 0) + 1) % n;
    await p.locator('.opt').nth(idx).click();
    if (!instant) await p.click('.btn.send');
  } else if (kind === 'text' || kind === 'open') {
    await p.fill('.txt', mode === 'right' && teacherRight ? teacherRight : 'my answer');
    await p.click('.btn.send');
  } else if (kind === 'order') {
    while (await p.$('.pool .tile')) await p.locator('.pool .tile').first().click();
    await p.click('.btn.send');
  } else if (kind === 'tapword') {
    await p.locator('.word').nth(mode === 'right' && teacherRight != null ? teacherRight : 0).click();
    await p.click('.btn.send');
  } else if (kind === 'match') {
    const n = await p.$$eval('.mcol:first-child .mitem', e => e.length);
    for (let i = 0; i < n; i++) { await p.locator('.mcol').first().locator('.mitem').nth(i).click(); await p.locator('.mcol').nth(1).locator('.mitem').nth(i).click(); }
    await p.click('.btn.send');
  } else { await p.click('.btn.send'); }
  return kind;
}

const tested = new Set();
let gameNo = 0;
const totalGames = await T.$$eval('#timeline .tl', e => e.length);
while (gameNo < totalGames) {
  const gameName = (await T.textContent('#timeline .tl.cur')).trim();
  // first question of the game
  await btn('NEXT QUESTION').click();
  await S[0].waitForSelector('.qcard .item', { timeout: 10000 });
  await sleep(300);
  const kindT = await T.$eval('.stage .item', el => [...el.classList].find(c => c.startsWith('k-')).slice(2));
  const promptT = (await T.textContent('.stage .q-prompt')).trim();
  const prompts = await Promise.all(S.map(p => p.textContent('.qcard .q-prompt')));
  check(`[${gameName}] all students see exactly the same question`, prompts.every(x => x.trim() === promptT), promptT.slice(0, 60));
  // secrecy before reveal
  const leaks = await Promise.all(S.map(p => p.evaluate(() => { const t = window.__relayTree ? window.__relayTree() : {}; const s = Object.values(t.sessions || {})[0] || {}; return { teachers: !!t.teachers, reveal: !!s.reveal, others: Object.keys(s.answers || {}).length ? Object.values(s.answers).some(a => Object.keys(a).length > 1) : false, rightShown: !!document.querySelector('.opt.right, .word.right') }; })));
  check(`[${gameName}] correct answer hidden from students before REVEAL`, leaks.every(l => !l.teachers && !l.reveal && !l.rightShown), JSON.stringify(leaks[0]));

  // teacher's key for choice/tapword so one student can answer correctly
  let right = null;
  if (kindT === 'choice') right = await T.$$eval('.stage .opt', e => e.findIndex(x => x.classList.contains('right')));
  if (kindT === 'tapword') right = await T.$$eval('.stage .word', e => e.findIndex(x => x.classList.contains('right')));
  await answerAs(S[0], 'right', right);
  if (kindT !== 'memory' && kindT !== 'wordsearch') await answerAs(S[1], 'wrong', right);
  await sleep(700);
  const otherSeen = await S[0].evaluate(() => { const t = window.__relayTree(); const s = Object.values(t.sessions || {})[0] || {}; return Object.values(s.answers || {}).some(a => Object.keys(a).length > 1); });
  check(`[${gameName}] students cannot see each other's answers`, !otherSeen);
  const resp = await T.$$eval('.resp', e => e.map(x => ({ done: x.classList.contains('done'), text: x.textContent })));
  const answeredN = resp.filter(r => r.done).length;
  const expected = kindT === 'memory' || kindT === 'wordsearch' ? 1 : 2;
  check(`[${gameName}] teacher sees individual answers live (${kindT})`, answeredN === expected && resp.some(r => !r.done && r.text.includes('thinking')), resp.map(r => r.text.replace(/\s+/g, ' ')).join(' | ').slice(0, 160));
  if (!tested.has('monitor')) { tested.add('monitor'); await shot(T, '07-teacher-live-responses'); await shot(S[0], '08-student-question'); await shot(S[2], '09-student-mobile'); }

  // LOCK: third student cannot submit
  await btn('LOCK ANSWERS').click();
  await sleep(400);
  const lateStatus = await S[2].evaluate(async () => {
    const sid = new URLSearchParams(location.search).get('s');
    const t = window.__relayTree(); const st = t.sessions[sid].state;
    const r = await fetch('/__relay/write', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ uid: sessionStorage.getItem('rp-uid-student'), ops: [[`sessions/${sid}/answers/${st.itemKey}/${sessionStorage.getItem('rp-uid-student')}`, { v: 0, t: 1 }]], ifAbsent: true }) });
    return r.status;
  });
  check(`[${gameName}] LOCK ANSWERS: late submission rejected by server`, lateStatus === 403, 'HTTP ' + lateStatus);
  const dup = await S[0].evaluate(async () => {
    const sid = new URLSearchParams(location.search).get('s');
    const st = window.__relayTree().sessions[sid].state;
    const u = sessionStorage.getItem('rp-uid-student');
    const r = await fetch('/__relay/write', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ uid: u, ops: [[`sessions/${sid}/answers/${st.itemKey}/${u}`, { v: 1, t: 1 }]], ifAbsent: true }) });
    return r.status;
  });
  check(`[${gameName}] duplicate answer submission prevented`, dup === 403 || dup === 409, 'HTTP ' + dup);

  // REVEAL
  await btn('REVEAL ANSWER').click();
  await S[0].waitForSelector('.feedback', { timeout: 8000 });
  await sleep(500);
  const fb = await Promise.all(S.slice(0, 2).map(p => p.textContent('.feedback')));
  if (kindT === 'choice' || kindT === 'tapword') check(`[${gameName}] REVEAL: right/wrong feedback for each student`, /Correct/.test(fb[0]) && /Not quite/.test(fb[1]), fb.map(f => f.slice(0, 40)).join(' | '));
  else check(`[${gameName}] REVEAL: answer appears on student screens`, fb.every(f => /Correct answer|Good try|Correct|teacher/i.test(f)), fb.map(f => f.slice(0, 50)).join(' | '));
  if (!tested.has('reveal')) { tested.add('reveal'); await shot(S[0], '10-student-correct'); await shot(S[1], '11-student-wrong'); await shot(T, '12-teacher-after-reveal'); }

  // NEXT QUESTION moves everyone (if the game has more than one item)
  const more = await btn('NEXT QUESTION').isEnabled();
  if (more && kindT !== 'memory') {
    await btn('NEXT QUESTION').click();
    await sleep(900);
    const p2 = (await T.textContent('.stage .q-prompt')).trim();
    const sp = await Promise.all(S.map(p => p.textContent('.qcard .q-prompt').catch(() => '')));
    const counts = await Promise.all(S.map(p => p.textContent('.qcount').catch(() => '')));
    check(`[${gameName}] NEXT QUESTION: all students move together`, sp.every(x => x.trim() === p2) && new Set(counts).size === 1, counts[0]);
  }
  if (gameNo === 1) {
    // PAUSE / RESUME
    await btn('PAUSE').click();
    await S[1].waitForSelector('.pause-overlay', { timeout: 5000 });
    check('PAUSE: students see the pause screen and cannot interact', await S[2].isVisible('.pause-overlay'));
    await shot(S[1], '13-student-paused');
    await btn('RESUME').click();
    await S[1].waitForSelector('.pause-overlay', { state: 'detached', timeout: 5000 });
    check('RESUME: students can continue', true);
    // HIDE / SHOW
    await btn('HIDE QUESTION').click();
    await S[0].waitForSelector('.getready', { timeout: 5000 });
    check('HIDE QUESTION: question disappears from student screens', !(await S[0].$('.qcard .item')));
    await btn('SHOW QUESTION').click();
    await S[0].waitForSelector('.qcard .item', { timeout: 5000 });
    check('SHOW QUESTION: question reappears', true);
    // HINT
    await btn('REVEAL HINT').click();
    await S[0].waitForSelector('.hint', { timeout: 5000 });
    check('REVEAL HINT appears on student screens', true);
    // RESET QUESTION
    if (await btn('START ANSWERING').isEnabled()) await btn('START ANSWERING').click();
    await sleep(300);
    if (await S[0].$('.btn.send:not([disabled])') || await S[0].$('.opt:not([disabled])')) { try { await answerAs(S[0], 'wrong', 0); } catch {} }
    await sleep(400);
    await btn('RESET QUESTION').click();
    await T.click('.modal .btn:has-text("Reset question")');
    await sleep(1500);
    const sent = await S[0].$('.status.sent');
    if (sent) console.log('debug reset:', await S[0].textContent('.qcard'), await T.textContent('#r-sub'));
    check('RESET QUESTION: answers cleared, students can answer again', !sent);
  }
  if (gameNo === 2) {
    await btn('PREVIOUS QUESTION').click();
    await sleep(700);
    const pq = await Promise.all(S.map(p => p.textContent('.qcount').catch(() => '')));
    check('PREVIOUS QUESTION synchronises all students', new Set(pq).size === 1 && pq[0].length > 0, pq[0]);
  }
  gameNo++;
  if (gameNo < totalGames) {
    await btn('NEXT ACTIVITY').click();
    await S[0].waitForSelector('.intro', { timeout: 8000 });
    const intros = await Promise.all(S.map(p => p.textContent('.intro h2')));
    const tName = (await T.textContent('#timeline .tl.cur')).trim();
    check(`NEXT ACTIVITY → "${tName}" on all screens, same link, names kept`, new Set(intros).size === 1 && (await S[2].textContent('.s-top')).includes('Lina'), intros[0]);
    if (gameNo === 3) await shot(S[0], '14-student-game-intro');
  }
}

// scores consistent
await sleep(600);
const tPts = await T.$$eval('.stu', e => e.map(x => [x.querySelector('.stu-main b').textContent, x.querySelector('.pts').textContent]));
const sPts = await Promise.all(S.map(p => p.textContent('.s-top .chip.sun')));
const ok = names.every((n, k) => { const row = tPts.find(r => r[0] === n); return row && row[1].replace(/\D/g, '') === sPts[k].replace(/\D/g, ''); });
check('Scores identical on teacher monitor and student screens', ok, JSON.stringify(tPts) + ' vs ' + sPts.join(','));
await shot(T, '15-teacher-monitor');

// reconnection: reload a student tab, they come back as the same student
await S[1].reload();
await S[1].waitForSelector('.s-top .me', { timeout: 8000 });
const back = await S[1].textContent('.s-top');
const stillThree = await T.$$eval('.stu', e => e.length);
check('Student refresh/reconnect keeps name & score (no duplicate)', back.includes('Omar') && stillThree === 3, back.slice(0, 60));

// teacher refreshes her browser in the middle of the session -> Control Room comes back
await T.reload();
await T.waitForSelector('.ctrl .cbtn', { timeout: 10000 });
await sleep(800);
const back2 = await T.$$eval('.stu', e => e.length);
check('Teacher refresh: Control Room, students and scores recovered', back2 === 3 && /pts/.test(await T.textContent('.stu')), back2 + ' students');

// END SESSION
await btn('END SESSION').click();
await T.click('.modal .btn:has-text("End session")');
await S[0].waitForSelector('.end', { timeout: 10000 });
check('END SESSION: every student gets the completion screen', (await Promise.all(S.map(p => p.isVisible('.end')))).every(Boolean));
await shot(S[0], '16-student-end-certificate');
await T.waitForSelector('.report', { timeout: 10000 });
const rep = await T.textContent('.report');
check('Combined report covering ALL games generated', /Total students/.test(rep) && /Learning objectives/.test(rep) && /Sara/.test(rep), '');
await shot(T, '17-report');
const [dl] = await Promise.all([T.waitForEvent('download'), T.click('text=Download Excel')]);
const xlsxPath = path.join(SHOTS, 'report.xlsx');
await dl.saveAs(xlsxPath);
check('Report downloads as Excel (.xlsx)', fs.statSync(xlsxPath).size > 2000, fs.statSync(xlsxPath).size + ' bytes');
await T.keyboard.press('Escape');
await T.click('text=Library');
await T.waitForSelector('.rev-card');
await T.locator('.rev-card').first().locator('text=Previous results').click();
await T.waitForSelector('.report-wrap');
check('Report saved in the library (Previous results)', true);

console.log('\nPage errors:', errors.length ? '\n' + errors.join('\n') : 'none');
check('No JavaScript errors in any browser', errors.length === 0);
fs.writeFileSync(path.join(SHOTS, 'results.json'), JSON.stringify(results, null, 1));
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
await browser.close();
process.exit(failed.length ? 1 : 0);

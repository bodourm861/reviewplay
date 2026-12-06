// Second end-to-end test: EVERY game type in one teacher-paced session,
// team competition mode, Word (.docx) upload, Arabic interface, writing task
// marked by the teacher. 1 teacher + 2 isolated student browsers.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.BASE || 'http://localhost:8080';
const SHOTS = process.env.SHOTS || 'tests/screenshots/games';
fs.mkdirSync(SHOTS, { recursive: true });
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? '✅' : '❌'} ${name}${detail ? '  — ' + detail : ''}`); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
const errors = [];
process.on('uncaughtException', e => { console.log('FAILED:', e.message.split('\n')[0], (e.stack || '').split('\n').find(l => l.includes('e2e-games'))); console.log(errors.join('\n')); process.exit(1); });
async function newPage(label, viewport) {
  const ctx = await browser.newContext({ viewport: viewport || { width: 1440, height: 950 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(`${label}: ${e.message}`));
  p.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL|fonts\.g|net::ERR|status of 403/.test(m.text())) errors.push(`${label} console: ${m.text()}`); });
  return p;
}
const shot = (p, n) => p.screenshot({ path: path.join(SHOTS, n + '.png') });

const T = await newPage('teacher');
await T.goto(BASE + '/teacher.html');
await T.click('text=New revision');
await T.setInputFiles('input[type=file][multiple]', 'samples/grade4-unit5-revision.docx');
await T.click('text=Read my material');
await T.waitForSelector('text=YOUR REVISION SESSION IS READY TO BE CREATED!', { timeout: 30000 });
await T.selectOption('label:has-text("Competition") select', 'team');
await T.click('text=Generate questions & games');
await T.waitForSelector('.qrow');
check('Word (.docx) upload → question bank', (await T.$$eval('.qrow', e => e.length)) > 100);
await T.click('text=Games & Session');
await T.waitForSelector('.plan .gcard');
// clear the plan, then add every game in the collection
while (await T.$('.plan .gcard')) { await T.locator('.plan .gcard').first().locator('.gc-act button:has-text("✖")').click(); }
// add a writing task game
await T.selectOption('.card.row select', 'open');
await T.click('text=✨ Generate');
const addBtns = T.locator('.coll .gcard button:has-text("Add to session")');
const nAdd = await addBtns.count();
for (let i = 0; i < nAdd; i++) await T.locator('.coll .gcard button:has-text("Add to session")').nth(i).click();
const planN = await T.$$eval('.plan .gcard', e => e.length);
check('All game types added to ONE session from ONE upload', planN >= 21, planN + ' activities');
// keep questions short for the test: 2 per game where possible
const nums = T.locator('.plan .gcard input.num');
for (let i = 0; i < await nums.count(); i++) { await nums.nth(i).fill('2'); await nums.nth(i).dispatchEvent('change'); }
await T.click('text=Launch live session');
await T.waitForSelector('.link-in', { timeout: 15000 });
const link = (await T.inputValue('.link-in')).replace(/^https?:\/\/[^/]+/, BASE);

const S = [];
for (const n of ['Huda', 'Yousef']) {
  const p = await newPage('student-' + n, { width: 1000, height: 900 });
  await p.goto(link); await p.fill('.name-in', n); await p.click('.btn.good'); await p.waitForSelector('.waiting');
  S.push(p);
}
await sleep(800);
const teamsT = await T.$$eval('.team-row', e => e.length);
const chipA = await S[0].textContent('.waiting'), chipB = await S[1].textContent('.waiting');
check('Team mode: students auto-assigned to different teams', teamsT === 2 && /Team/.test(chipA) && /Team/.test(chipB) && chipA.match(/Team \w+/)[0] !== chipB.match(/Team \w+/)[0], (chipA.match(/Team \w+/) || [''])[0] + ' / ' + (chipB.match(/Team \w+/) || [''])[0]);
// Arabic interface for one student
await S[1].click('.s-top button:has-text("العربية")');
await sleep(300);
check('Arabic interface with right-to-left layout', await S[1].evaluate(() => document.documentElement.dir === 'rtl') && /بانتظار معلمتك/.test(await S[1].textContent('body')));
await shot(S[1], 'arabic-waiting');

const btn = label => T.locator('.cbtn', { hasText: label });
await btn('START SESSION').click();
await S[0].waitForSelector('.intro');

async function studentAnswer(p, right) {
  const kind = await p.$eval('.qcard .item', el => [...el.classList].find(c => c.startsWith('k-')).slice(2));
  const instant = (await p.$eval('body', b => b.className)).includes('tfarena');
  if (kind === 'choice') {
    const opts = p.locator('.opt:not(.removed)');
    const n = await opts.count();
    let idx = 0;
    if (right != null) { const all = await p.$$eval('.opt', e => e.map(x => x.classList.contains('removed'))); idx = right; if (all[idx]) idx = 0; await p.locator('.opt').nth(idx).click(); }
    else await opts.nth(n - 1).click();
    if (!instant) await p.click('.btn.send');
  } else if (kind === 'text' || kind === 'open') { await p.fill('.txt', right != null ? String(right) : 'something'); await p.click('.btn.send'); }
  else if (kind === 'order') { while (await p.$('.pool .tile')) await p.locator('.pool .tile').first().click(); await p.click('.btn.send'); }
  else if (kind === 'tapword') { await p.locator('.word').nth(right ?? 0).click(); await p.click('.btn.send'); }
  else if (kind === 'match') { const n = await p.locator('.mcol').first().locator('.mitem').count(); for (let i = 0; i < n; i++) { await p.locator('.mcol').first().locator('.mitem').nth(i).click(); await p.locator('.mcol').nth(1).locator('.mitem').nth(i).click(); } await p.click('.btn.send'); }
  else if (kind === 'memory') { await p.locator('.mcard').nth(0).click(); await p.locator('.mcard').nth(1).click(); await sleep(900); await p.click('.btn.send'); }
  else if (kind === 'wordsearch') { await p.locator('.wscell').nth(0).click(); await p.locator('.wscell').nth(3).click(); await p.click('.btn.send'); }
  else if (kind === 'crossword') { await p.locator('.cwcell').first().fill('A'); await p.click('.btn.send'); }
  return kind;
}

const total = await T.$$eval('#timeline .tl', e => e.length);
const seen = {};
for (let g = 0; g < total; g++) {
  const name = (await T.textContent('#timeline .tl.cur')).trim();
  const type = await T.evaluate(() => document.querySelector('#stage .intro') ? [...document.querySelector('#stage .intro').classList].find(c => c.startsWith('s-')) : '');
  if (/Spin the Wheel/.test(name)) {
    await btn('SPIN THE WHEEL').click();
    await S[0].waitForSelector('.wheel', { timeout: 5000 });
    await sleep(1200); await shot(S[0], 'wheel-spinning');
    await S[0].waitForSelector('.qcard .item', { timeout: 8000 });
    check('[Spin the Wheel] wheel spins on all screens and lands on the same question', (await S[1].textContent('.qcard .q-prompt')) === (await S[0].textContent('.qcard .q-prompt')));
  } else if (/Jeopardy/.test(name)) {
    await T.locator('#stage .jcell').last().click();
    await S[0].waitForSelector('.qcard .item', { timeout: 8000 });
    check('[Jeopardy] teacher picks a category/points tile; students get that question', (await S[1].textContent('.qcard .q-prompt')) === (await S[0].textContent('.qcard .q-prompt')));
  } else if (/Mystery/.test(name)) {
    await T.locator('#stage .box[data-i]').last().click();
    await S[0].waitForSelector('.qcard .item', { timeout: 8000 });
    check('[Mystery Box] teacher opens a chosen box', true);
  } else {
    await btn('NEXT QUESTION').click();
    await S[0].waitForSelector('.qcard .item', { timeout: 8000 });
  }
  await sleep(400);
  const kind = await T.$eval('#stage .item', el => [...el.classList].find(c => c.startsWith('k-')).slice(2));
  if (/Millionaire|Champion/.test(name) && kind === 'choice') {
    await btn('50:50').click(); await sleep(600);
    const removed = await S[0].$$eval('.opt.removed', e => e.length);
    const n = await S[0].$$eval('.opt', e => e.length);
    check(`[${name}] 50:50 lifeline removes options for everyone`, n < 3 || removed === n - 2, `${removed} of ${n} removed`);
  }
  let right = null;
  if (kind === 'choice') right = await T.$$eval('#stage .opt', e => e.findIndex(x => x.classList.contains('right')));
  if (kind === 'tapword') right = await T.$$eval('#stage .word', e => e.findIndex(x => x.classList.contains('right')));
  if (kind === 'text') { const k = await T.textContent('#stage .key'); right = k.replace(/^.*Answer:\s*/, '').trim(); }
  await studentAnswer(S[0], right);
  await studentAnswer(S[1], null);
  await sleep(600);
  if (/Millionaire|Champion/.test(name) && kind === 'choice') { await btn('Ask the class').click(); await S[0].waitForSelector('.poll', { timeout: 4000 }); check(`[${name}] Ask the Class shows the class poll`, true); }
  const answered = await T.$$eval('.resp.done', e => e.length);
  check(`[${name}] (${kind}) both answers received by teacher`, answered === 2);
  if (kind === 'open') {
    await T.locator('.resp').filter({ hasText: 'Huda' }).locator('button:has-text("✔")').click();
    await sleep(600);
    check('[Writing] teacher marks a written answer', /\d+ pts/.test(await T.textContent('.stu')));
  }
  if (!seen[name]) { seen[name] = 1; await shot(S[0], 'game-' + name.replace(/[^\w]+/g, '-').replace(/^-|-$/g, '')); }
  await btn('REVEAL ANSWER').click();
  await S[0].waitForSelector('.feedback', { timeout: 8000 });
  await sleep(300);
  const fb0 = await S[0].textContent('.feedback');
  if (kind === 'choice' || kind === 'tapword' || kind === 'text') check(`[${name}] correct answer revealed → student scored`, /Correct|صحيحة/.test(fb0), fb0.slice(0, 50));
  else check(`[${name}] answer revealed to students`, fb0.length > 5, fb0.slice(0, 50));
  if (g === 3) { await shot(S[1], 'arabic-feedback'); }
  if (g < total - 1) { await btn('NEXT ACTIVITY').click(); await S[0].waitForSelector('.intro', { timeout: 8000 }); await T.waitForSelector(`#timeline .tl.cur >> nth=0`); await sleep(500); }
}
// team leaderboard
const lb = await S[0].textContent('.side');
check('Team leaderboard shown to students', /Team/.test(lb), lb.replace(/\s+/g, ' ').slice(0, 80));
await shot(T, 'teacher-team-room');
await btn('END SESSION').click();
await T.click('.modal .btn:has-text("End session")');
await T.waitForSelector('.report', { timeout: 15000 });
const rep = await T.textContent('.report');
const gamesInReport = (await T.$$eval('.report h2', h => h.map(x => x.textContent))).length;
check('One combined report for all games', /Total students/.test(rep) && rep.includes('Treasure Hunt') && rep.includes('Final Boss Battle'), gamesInReport + ' sections');
await shot(T, 'report-all-games');
check('No JavaScript errors', errors.length === 0, errors.slice(0, 3).join(' | '));
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
fs.writeFileSync(path.join(SHOTS, 'results.json'), JSON.stringify(results, null, 1));
await browser.close();
process.exit(failed.length ? 1 : 0);

// ============================================================
//  REPORTS – computed from real answers saved in the session.
//  Export: Excel (.xlsx, written with the free JSZip library)
//          PDF (browser's built-in "Save as PDF" print view – free,
//          and it renders Arabic names correctly).
// ============================================================
import { describeAnswer } from './games.js';
import { esc, download, fmtDate } from './util.js';

export function computeReport(d) {
  const players = d.players || {};
  const uids = Object.keys(players);
  const keys = [...new Set((d.log || []).map(l => l.key))].filter(k => (d.revealed || {})[k] || (d.answers || {})[k]);
  const items = keys.map(k => {
    const m = k.match(/^g(\d+)i(\d+)/); const g = Number(m[1]), i = Number(m[2]);
    const game = d.plan.games[g]; const it = game && game.items[i];
    if (!it) return null;
    const ans = (d.answers || {})[k] || {}, res = (d.results || {})[k] || {};
    const answered = Object.keys(ans).filter(u => players[u]).length;
    const correct = Object.keys(res).filter(u => players[u] && res[u].correct).length;
    const scoreSum = Object.keys(res).filter(u => players[u]).reduce((s, u) => s + (res[u].score || 0), 0);
    return { key: k, g, i, game: game.title, prompt: it.pub.prompt + (it.pub.sentence ? ' “' + it.pub.sentence + '”' : ''), objective: it.pub.objective, format: it.pub.format, difficulty: it.pub.difficulty, answer: it.key.answerText, answered, correct, pct: answered ? Math.round(scoreSum / answered * 100) : null, ans, res, pub: it.pub };
  }).filter(Boolean);
  const students = uids.map(u => {
    const p = players[u]; const s = (d.scores || {})[u] || {};
    let answered = 0, correct = 0, scoreSum = 0;
    const perObj = {};
    for (const it of items) {
      if (it.ans[u]) { answered++; const r = it.res[u]; if (r) { scoreSum += r.score || 0; if (r.correct) correct++; } const o = perObj[it.objective] = perObj[it.objective] || [0, 0]; o[1]++; if (r) o[0] += r.score || 0; }
    }
    return { uid: u, name: p.name, team: p.team ? ((d.teams || []).find(t => t.id === p.team) || {}).name || p.team : '', answered, correct, accuracy: answered ? Math.round(scoreSum / answered * 100) : 0, completion: items.length ? Math.round(answered / items.length * 100) : 0, points: s.points || 0, stars: s.stars || 0, badges: s.badges || [], perObj };
  }).sort((a, b) => b.points - a.points);
  const objectives = {};
  for (const it of items) {
    const o = objectives[it.objective] = objectives[it.objective] || { objective: it.objective, answered: 0, score: 0, questions: 0 };
    o.questions++; o.answered += it.answered; o.score += (it.pct || 0) / 100 * it.answered;
  }
  const objList = Object.values(objectives).map(o => ({ ...o, pct: o.answered ? Math.round(o.score / o.answered * 100) : null })).map(o => ({ ...o, status: o.pct == null ? 'No answers' : o.pct >= 70 ? 'Mastered' : 'Needs more revision' }));
  const participated = students.filter(s => s.answered > 0);
  const answeredItems = items.filter(i => i.answered > 0 && i.pct != null);
  return {
    title: d.title || (d.meta && d.meta.title) || 'Revision session', date: (d.meta && d.meta.createdAt) || Date.now(), mode: d.mode,
    totals: {
      students: students.length, participated: participated.length, completed: students.filter(s => s.completion >= 80).length,
      questions: items.length, classAverage: participated.length ? Math.round(participated.reduce((a, s) => a + s.accuracy, 0) / participated.length) : 0,
      avgPoints: participated.length ? Math.round(participated.reduce((a, s) => a + s.points, 0) / participated.length) : 0,
    },
    best: [...answeredItems].sort((a, b) => b.pct - a.pct).slice(0, 5),
    hardest: [...answeredItems].sort((a, b) => a.pct - b.pct).filter(i => i.pct < 100).slice(0, 5),
    items, students, objectives: objList,
    games: (d.plan.games || []).map((g, gi) => { const its = items.filter(i => i.g === gi); const a = its.filter(i => i.pct != null); return { title: g.title, questions: its.length, pct: a.length ? Math.round(a.reduce((s, i) => s + i.pct, 0) / a.length) : null }; }),
  };
}

// strip heavy per-answer data for saving inside the library
export function slimReport(r) {
  const c = JSON.parse(JSON.stringify(r));
  c.items.forEach(i => { i.answers = Object.fromEntries(Object.entries(i.ans || {}).map(([u, a]) => [u, describeAnswer(i.pub, a.v)])); delete i.ans; delete i.res; delete i.pub; });
  return c;
}

export function reportHTML(r) {
  const row = cells => '<tr>' + cells.map(c => `<td>${esc(c)}</td>`).join('') + '</tr>';
  const pct = v => v == null ? '–' : v + '%';
  return `<div class="report">
  <h1>📊 ${esc(r.title)}</h1><p class="muted">${esc(fmtDate(r.date))} · ${esc(r.mode || '')} mode</p>
  <div class="kpis">
   <div><b>${r.totals.students}</b><span>Total students</span></div><div><b>${r.totals.participated}</b><span>Participated</span></div>
   <div><b>${r.totals.completed}</b><span>Completed (≥80%)</span></div><div><b>${r.totals.classAverage}%</b><span>Class average</span></div>
   <div><b>${r.totals.questions}</b><span>Questions played</span></div></div>
  <h2>🎯 Learning objectives</h2><table><thead><tr><th>Objective</th><th>Questions</th><th>Class score</th><th>Status</th></tr></thead><tbody>
  ${r.objectives.map(o => `<tr class="${o.status === 'Mastered' ? 'ok' : o.status === 'No answers' ? '' : 'warn'}"><td>${esc(o.objective)}</td><td>${o.questions}</td><td>${pct(o.pct)}</td><td>${esc(o.status)}</td></tr>`).join('')}</tbody></table>
  <div class="two-col"><div><h2>🌟 Most successful questions</h2><ol>${r.best.map(i => `<li>${esc(i.prompt)} <b>${pct(i.pct)}</b></li>`).join('') || '<li>–</li>'}</ol></div>
  <div><h2>🔁 Questions to revise again</h2><ol>${r.hardest.map(i => `<li>${esc(i.prompt)} <b>${pct(i.pct)}</b><br><small>Answer: ${esc(i.answer)}</small></li>`).join('') || '<li>None – great work!</li>'}</ol></div></div>
  <h2>👩‍🎓 Individual performance</h2><table><thead><tr><th>Student</th>${r.mode === 'team' ? '<th>Team</th>' : ''}<th>Points</th><th>Correct</th><th>Answered</th><th>Accuracy</th><th>Completion</th><th>Badges</th></tr></thead><tbody>
  ${r.students.map(s => `<tr><td>${esc(s.name)}</td>${r.mode === 'team' ? `<td>${esc(s.team)}</td>` : ''}<td>${s.points}</td><td>${s.correct}</td><td>${s.answered}/${r.totals.questions}</td><td>${s.accuracy}%</td><td>${s.completion}%</td><td>${esc(s.badges.join(', '))}</td></tr>`).join('')}</tbody></table>
  <h2>🎮 Games</h2><table><thead><tr><th>Game</th><th>Questions</th><th>Class score</th></tr></thead><tbody>${r.games.map(g => row([g.title, g.questions, pct(g.pct)])).join('')}</tbody></table>
  <h2>❓ Question by question</h2><table class="small"><thead><tr><th>#</th><th>Game</th><th>Question</th><th>Objective</th><th>Answer</th><th>Answered</th><th>Score</th></tr></thead><tbody>
  ${r.items.map((i, k) => row([k + 1, i.game, i.prompt, i.objective, i.answer, i.answered, pct(i.pct)])).join('')}</tbody></table>
  </div>`;
}

export function printReport(r) {
  const area = document.createElement('div');
  area.id = 'print-area';
  area.innerHTML = reportHTML(r) + '<p class="muted">Generated by ReviewPlay</p>';
  document.body.append(area);
  document.body.classList.add('printing');
  const done = () => { document.body.classList.remove('printing'); area.remove(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  setTimeout(() => window.print(), 50);
  setTimeout(done, 60000);
}

// ---------- minimal XLSX writer --------------------------------------------
const xmlEsc = s => String(s == null ? '' : s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
function colName(n) { let s = ''; n++; while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
function sheetXML(rows) {
  const body = rows.map((r, ri) => `<row r="${ri + 1}">` + r.map((v, ci) => {
    const ref = colName(ci) + (ri + 1);
    const style = ri === 0 ? ' s="1"' : '';
    if (typeof v === 'number' && isFinite(v)) return `<c r="${ref}"${style}><v>${v}</v></c>`;
    return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`;
  }).join('') + '</row>').join('');
  const widths = (rows[0] || []).map((_, ci) => Math.min(60, Math.max(10, ...rows.map(r => String(r[ci] == null ? '' : r[ci]).length + 2))));
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${body}</sheetData></worksheet>`;
}
export async function buildXlsx(sheets) {
  if (!window.JSZip) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = new URL('../vendor/jszip.min.js', import.meta.url).href; s.onload = res; s.onerror = rej; document.head.append(s); });
  const zip = new window.JSZip();
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`);
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  zip.file('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${xmlEsc(s.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`);
  zip.file('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  zip.file('xl/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF5B3FD6"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/></cellXfs></styleSheet>`);
  sheets.forEach((s, i) => zip.file(`xl/worksheets/sheet${i + 1}.xml`, sheetXML(s.rows)));
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export async function downloadXlsx(r) {
  const sheets = [
    { name: 'Summary', rows: [['Item', 'Value'], ['Session', r.title], ['Date', fmtDate(r.date)], ['Total students', r.totals.students], ['Participated', r.totals.participated], ['Completed (>=80%)', r.totals.completed], ['Class average %', r.totals.classAverage], ['Questions played', r.totals.questions]] },
    { name: 'Students', rows: [['Student', 'Team', 'Points', 'Stars', 'Correct', 'Answered', 'Accuracy %', 'Completion %', 'Badges'], ...r.students.map(s => [s.name, s.team, s.points, s.stars, s.correct, s.answered, s.accuracy, s.completion, s.badges.join(', ')])] },
    { name: 'Objectives', rows: [['Learning objective', 'Questions', 'Class score %', 'Status'], ...r.objectives.map(o => [o.objective, o.questions, o.pct == null ? '' : o.pct, o.status])] },
    { name: 'Questions', rows: [['#', 'Game', 'Question', 'Objective', 'Format', 'Correct answer', 'Answered', 'Fully correct', 'Score %'], ...r.items.map((i, k) => [k + 1, i.game, i.prompt, i.objective, i.format, i.answer, i.answered, i.correct, i.pct == null ? '' : i.pct])] },
  ];
  const names = r.students.map(s => s.name);
  sheets.push({ name: 'Answers', rows: [['Question', ...names], ...r.items.map(i => [i.prompt, ...r.students.map(s => (i.answers ? i.answers[s.uid] : (i.ans && i.ans[s.uid] ? describeAnswer(i.pub, i.ans[s.uid].v) : '')) || '')])] });
  const blob = await buildXlsx(sheets);
  download(`${(r.title || 'report').replace(/[^\w\- ]+/g, '').trim() || 'report'} - ReviewPlay report.xlsx`, blob);
}

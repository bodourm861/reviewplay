// ============================================================
//  MATERIAL EXTRACTION – 100% in the browser, free libraries only
//   PDF  -> PDF.js (bundled in /vendor)
//   DOCX -> JSZip (bundled) + Word XML reader (keeps list numbering & tables)
//   PPTX -> JSZip (bundled) + slide XML reader
//   Images / scanned PDF pages -> Tesseract.js OCR (free, loaded from jsDelivr)
//   TXT / MD -> read directly
// ============================================================
import { TESSERACT_URL } from './config.js';

let jszipP = null;
function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src)); document.head.append(s); });
}
async function JSZip() {
  if (!window.JSZip) { jszipP = jszipP || loadScript(new URL('../vendor/jszip.min.js', import.meta.url).href); await jszipP; }
  return window.JSZip;
}
let pdfjsP = null;
async function pdfjs() {
  if (!pdfjsP) pdfjsP = import(new URL('../vendor/pdf.min.mjs', import.meta.url).href).then(m => { m.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href; return m; });
  return pdfjsP;
}
let tessP = null;
async function tesseract() {
  if (!window.Tesseract) { tessP = tessP || loadScript(TESSERACT_URL); await tessP; }
  return window.Tesseract;
}

export function fileKind(file) {
  const n = file.name.toLowerCase();
  if (n.endsWith('.pdf')) return 'pdf';
  if (n.endsWith('.docx')) return 'docx';
  if (n.endsWith('.pptx')) return 'pptx';
  if (/\.(png|jpe?g|webp|bmp|gif)$/.test(n) || (file.type || '').startsWith('image/')) return 'image';
  if (/\.(txt|md|csv)$/.test(n) || (file.type || '').startsWith('text/')) return 'text';
  if (n.endsWith('.doc') || n.endsWith('.ppt')) return 'old-office';
  return 'unknown';
}

export async function extractFile(file, onProgress = () => {}, opts = {}) {
  const kind = fileKind(file);
  if (kind === 'text') return { kind, text: await file.text(), notes: [] };
  if (kind === 'pdf') return extractPdf(file, onProgress, opts);
  if (kind === 'docx') return extractDocx(file, onProgress);
  if (kind === 'pptx') return extractPptx(file, onProgress);
  if (kind === 'image') { onProgress('Reading the picture (OCR)… this can take 10–30 seconds'); return { kind, text: await ocr(file, opts.ocrLang, onProgress), notes: ['Text read by OCR – please check the extracted text.'] }; }
  if (kind === 'old-office') throw new Error('Old .doc/.ppt files are not supported. Please "Save As" .docx / .pptx or PDF and upload again.');
  throw new Error('Unsupported file type: ' + file.name);
}

async function ocr(imageLike, lang = 'eng', onProgress) {
  const T = await tesseract();
  const res = await T.recognize(imageLike, lang, { logger: m => { if (m.status === 'recognizing text') onProgress(`Reading text… ${Math.round(m.progress * 100)}%`); } });
  return res.data.text;
}

// ---------- PDF -------------------------------------------------------------
async function extractPdf(file, onProgress, opts) {
  const lib = await pdfjs();
  const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const out = [], notes = [];
  for (let p = 1; p <= doc.numPages; p++) {
    onProgress(`Reading page ${p} of ${doc.numPages}…`);
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const rows = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim() && !it.hasEOL) continue;
      const y = Math.round(it.transform[5]), x = it.transform[4];
      let row = rows.find(r => Math.abs(r.y - y) <= 3);
      if (!row) rows.push(row = { y, items: [] });
      row.items.push({ x, w: it.width || 0, s: it.str, h: it.height || 10 });
    }
    rows.sort((a, b) => b.y - a.y);
    const lines = rows.map(r => {
      r.items.sort((a, b) => a.x - b.x);
      let s = '', end = null;
      for (const it of r.items) {
        if (end != null) { const gap = it.x - end; s += gap > it.h * 1.2 ? '   ' : gap > it.h * 0.15 && !s.endsWith(' ') && !it.s.startsWith(' ') ? ' ' : ''; }
        s += it.s; end = it.x + it.w;
      }
      return { s: s.replace(/\s+$/, ''), y: r.y, h: Math.max(...r.items.map(i => i.h)) };
    });
    // paragraph breaks: bigger vertical gaps
    let pageText = '';
    lines.forEach((l, k) => { if (k && lines[k - 1].y - l.y > l.h * 1.9) pageText += '\n'; pageText += l.s + '\n'; });
    if (pageText.replace(/\s/g, '').length < 25 && opts.ocrScanned !== false) {
      try {
        onProgress(`Page ${p} looks scanned – reading it with OCR…`);
        const vp = page.getViewport({ scale: 2 });
        const canvas = document.createElement('canvas'); canvas.width = vp.width; canvas.height = vp.height;
        await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
        pageText = await ocr(canvas, opts.ocrLang, onProgress);
        notes.push(`Page ${p} was read with OCR.`);
      } catch (e) { notes.push(`Page ${p} has no selectable text and OCR failed (${e.message}).`); }
    }
    out.push(`--- Page ${p} ---\n` + pageText);
  }
  return { kind: 'pdf', text: out.join('\n'), notes, pages: doc.numPages };
}

// ---------- DOCX ------------------------------------------------------------
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
async function extractDocx(file, onProgress) {
  onProgress('Opening Word document…');
  const Z = await JSZip();
  const zip = await Z.loadAsync(await file.arrayBuffer());
  const xml = await zip.file('word/document.xml').async('string');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  // numbering formats
  const fmts = {};
  const numF = zip.file('word/numbering.xml');
  if (numF) {
    const nd = new DOMParser().parseFromString(await numF.async('string'), 'application/xml');
    const abs = {};
    for (const a of nd.getElementsByTagNameNS(W, 'abstractNum')) {
      const id = a.getAttributeNS(W, 'abstractNumId'); abs[id] = {};
      for (const lvl of a.getElementsByTagNameNS(W, 'lvl')) { const f = lvl.getElementsByTagNameNS(W, 'numFmt')[0]; abs[id][lvl.getAttributeNS(W, 'ilvl')] = f ? f.getAttributeNS(W, 'val') : 'bullet'; }
    }
    for (const n of nd.getElementsByTagNameNS(W, 'num')) { const a = n.getElementsByTagNameNS(W, 'abstractNumId')[0]; fmts[n.getAttributeNS(W, 'numId')] = abs[a && a.getAttributeNS(W, 'val')] || {}; }
  }
  // numbering that comes from paragraph styles (e.g. Word's "List Number")
  const styleNum = {};
  const stF = zip.file('word/styles.xml');
  if (stF) {
    const sd = new DOMParser().parseFromString(await stF.async('string'), 'application/xml');
    for (const st of sd.getElementsByTagNameNS(W, 'style')) {
      const np = st.getElementsByTagNameNS(W, 'numPr')[0];
      if (!np) continue;
      const nid = np.getElementsByTagNameNS(W, 'numId')[0], il = np.getElementsByTagNameNS(W, 'ilvl')[0];
      styleNum[st.getAttributeNS(W, 'styleId')] = { id: nid && nid.getAttributeNS(W, 'val'), lvl: il ? il.getAttributeNS(W, 'val') : '0' };
    }
  }
  const counters = {};
  const lines = [];
  const paraText = p => {
    let s = '';
    const walk = n => {
      for (const c of n.childNodes) {
        if (c.namespaceURI === W && c.localName === 't') s += c.textContent;
        else if (c.namespaceURI === W && c.localName === 'tab') s += '\t';
        else if (c.namespaceURI === W && (c.localName === 'br' || c.localName === 'cr')) s += '\n';
        else if (c.namespaceURI === W && c.localName === 'sym') s += '✓';
        else if (c.childNodes && c.childNodes.length) walk(c);
      }
    };
    walk(p);
    return s;
  };
  const prefix = p => {
    const numPr = p.getElementsByTagNameNS(W, 'numPr')[0];
    let id, lvl = '0';
    if (numPr) {
      id = (numPr.getElementsByTagNameNS(W, 'numId')[0] || {}).getAttributeNS?.(W, 'val');
      lvl = (numPr.getElementsByTagNameNS(W, 'ilvl')[0] || { getAttributeNS: () => '0' }).getAttributeNS(W, 'val') || '0';
    } else {
      const ps = p.getElementsByTagNameNS(W, 'pStyle')[0];
      const sn = ps && styleNum[ps.getAttributeNS(W, 'val')];
      if (!sn) return '';
      id = sn.id; lvl = sn.lvl || '0';
    }
    if (!id || id === '0') return '';
    const f = (fmts[id] || {})[lvl] || 'decimal';
    const k = id + ':' + lvl;
    counters[k] = (counters[k] || 0) + 1;
    for (const key of Object.keys(counters)) if (key.startsWith(id + ':') && Number(key.split(':')[1]) > Number(lvl)) counters[key] = 0;
    const n = counters[k];
    if (f === 'decimal') return n + '. ';
    if (f === 'lowerLetter') return String.fromCharCode(96 + n) + ') ';
    if (f === 'upperLetter') return String.fromCharCode(64 + n) + '. ';
    if (f === 'lowerRoman' || f === 'upperRoman') return n + '. ';
    return '• ';
  };
  const body = doc.getElementsByTagNameNS(W, 'body')[0];
  for (const el of body.childNodes) {
    if (el.localName === 'p') lines.push(prefix(el) + paraText(el));
    else if (el.localName === 'tbl') {
      for (const tr of el.getElementsByTagNameNS(W, 'tr')) {
        const cells = [...tr.getElementsByTagNameNS(W, 'tc')].map(tc => [...tc.getElementsByTagNameNS(W, 'p')].map(paraText).join(' ').trim());
        if (cells.some(Boolean)) lines.push(cells.filter(Boolean).join(cells.length === 2 ? ' | ' : '   '));
      }
      lines.push('');
    }
  }
  return { kind: 'docx', text: lines.join('\n'), notes: [] };
}

// ---------- PPTX ------------------------------------------------------------
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
async function extractPptx(file, onProgress) {
  onProgress('Opening PowerPoint…');
  const Z = await JSZip();
  const zip = await Z.loadAsync(await file.arrayBuffer());
  const slides = Object.keys(zip.files).filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
  const out = [];
  for (let i = 0; i < slides.length; i++) {
    onProgress(`Reading slide ${i + 1} of ${slides.length}…`);
    const doc = new DOMParser().parseFromString(await zip.file(slides[i]).async('string'), 'application/xml');
    const lines = [];
    for (const p of doc.getElementsByTagNameNS(A, 'p')) {
      let s = '';
      for (const c of p.childNodes) {
        if (c.localName === 'r' || c.localName === 'fld') s += [...c.getElementsByTagNameNS(A, 't')].map(t => t.textContent).join('');
        else if (c.localName === 'br') s += '\n';
      }
      const auto = p.getElementsByTagNameNS(A, 'buAutoNum')[0];
      if (auto && s.trim()) { const k = '_n'; lines[k] = (lines[k] || 0) + 1; s = (auto.getAttribute('type') || '').startsWith('alphaLc') ? String.fromCharCode(96 + lines[k]) + ') ' + s : lines[k] + '. ' + s; }
      lines.push(s);
    }
    // tables: a:tr / a:tc
    out.push(`--- Slide ${i + 1} ---\n` + lines.join('\n'));
  }
  return { kind: 'pptx', text: out.join('\n\n'), notes: [], pages: slides.length };
}

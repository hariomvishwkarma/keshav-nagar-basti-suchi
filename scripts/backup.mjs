// Google Sheet का डेटा padhkar backup/rows.json me JODTA hai (kuchh hatata nahi).
// Chalane ka tareeka:  node scripts/backup.mjs
// GitHub Actions isse har ghante chalata hai (.github/workflows/backup.yml).
import fs from 'node:fs';
import path from 'node:path';

const SHEET_ID = '1qajWuycAZywGNo9H3h0sARakBwbH7i5oE3BpW0knY0A';
const TABS = ['Website', 'Form Responses 1'];            // app.js jaisa hi; Website tab na ho to pehla tab milta hai
const DIR = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', 'backup');
const JSON_FILE = path.join(DIR, 'rows.json');
const CSV_FILE = path.join(DIR, 'suchi-backup.csv');
const HEAD = ['Timestamp', 'पुरा नाम', 'पता', 'मोहल्ला', 'मोबाइल नंबर', 'जन्म दिनांक', 'शिक्षा/व्यवसाय', 'व्यवसाय समय', 'गणवेश', 'संघ प्रवेश वर्ष', 'संघ शिक्षण'];

function cellText(c) {            // app.js ke cellText jaisa
  if (!c || c.v == null) return '';
  const v = c.v;
  if (Array.isArray(v)) return `${v[0]}:${String(v[1]).padStart(2, '0')}`;
  const d = typeof v === 'string' && v.match(/^Date\((\d+),(\d+),(\d+)/);
  if (d) return `${d[3]}/${+d[2] + 1}/${d[1]}`;
  return String(v);
}
const rowKey = c => (c[0] && (c[0].f || c[0].v)) ? String(c[0].f || c[0].v) : `${cellText(c[1]).trim()}|${cellText(c[4])}`;

async function fetchLive() {
  for (const tab of TABS) {
    const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:json&sheet=${encodeURIComponent(tab)}`;
    try {
      const res = await fetch(url, { headers: { 'cache-control': 'no-cache' } });
      if (!res.ok) continue;
      const txt = await res.text();
      const rows = JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1)).table.rows;
      if (rows.length) return { rows, cols: JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1)).table.cols };
    } catch (e) { console.log('fetch fail', tab, e.message); }
  }
  return null;
}

const old = fs.existsSync(JSON_FILE) ? JSON.parse(fs.readFileSync(JSON_FILE, 'utf8')) : { rows: {} };
const live = await fetchLive();
if (!live) { console.log('Sheet nahi mili / khali - backup me kuchh nahi badla.'); process.exit(0); }

const today = new Date().toISOString().slice(0, 10);
const liveKeys = new Set();
let added = 0, updated = 0;
for (const r of live.rows) {
  const c = r.c || [];
  if (!cellText(c[1]).trim()) continue;                       // naam nahi to chhodo
  const key = rowKey(c);
  liveKeys.add(key);
  let width = 11;                                              // naye sawal (jaise Blood Group) 12vi+ column me aate hain
  for (let i = 11; i < 26; i++) if (cellText(c[i]).trim()) width = i + 1;
  const v = Array.from({ length: width }, (_, i) => (i === 0 ? (c[0] && (c[0].f || cellText(c[0]))) || '' : cellText(c[i])));
  const prev = old.rows[key];
  if (!prev) { old.rows[key] = { v, first: today }; added++; }
  else {
    if (JSON.stringify(prev.v) !== JSON.stringify(v)) { prev.v = v; updated++; }
    delete prev.gone;                                          // wapas sheet me aa gayi
  }
}
let gone = 0;
for (const [k, e] of Object.entries(old.rows)) if (!liveKeys.has(k) && !e.gone) { e.gone = today; gone++; }

const sorted = Object.fromEntries(Object.entries(old.rows).sort(([a], [b]) => a.localeCompare(b)));
fs.mkdirSync(DIR, { recursive: true });
const head = live.cols.map(c => c.label || '');
while (head.length && !head[head.length - 1]) head.pop();
fs.writeFileSync(JSON_FILE, JSON.stringify({ head, rows: sorted }, null, 1) + '\n');

// Excel me seedha khulne wali backup file (hindi ke liye BOM)
const q = s => `"${String(s).replace(/"/g, '""')}"`;
const width = Math.max(11, ...Object.values(sorted).map(e => e.v.length));
const names = Array.from({ length: width }, (_, i) => HEAD[i] || head[i] || `column ${i + 1}`);
const csv = [[...names, 'sheet me abhi hai?', 'sheet se hata (tarikh)'].map(q).join(',')]
  .concat(Object.values(sorted).map(e => [...Array.from({ length: width }, (_, i) => e.v[i] ?? ''), e.gone ? 'NAHI' : 'haan', e.gone || ''].map(q).join(',')));
fs.writeFileSync(CSV_FILE, '﻿' + csv.join('\r\n') + '\r\n');

console.log(`live ${liveKeys.size} | naye ${added} | badle ${updated} | sheet se gayab ${gone} | backup me kul ${Object.keys(sorted).length}`);

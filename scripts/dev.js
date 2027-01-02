// Shows the dashboard on this laptop: npm run dev, then open http://localhost:3000
// Uses made up numbers unless TOTALS_URL (live) or TOTALS_FILE (a saved totals file) is set.
const http = require('http');
const fs = require('fs');
const path = require('path');
const Core = require('../apps-script/Core.js');
const Task = require('../apps-script/Task.js');
const SETTINGS = require('../apps-script/Settings.js');
const api = require('../api/totals.js');

const root = path.join(__dirname, '../public');
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.jpg': 'image/jpeg' };
const { headers } = require('../vercel.json').headers[0];

function madeUp() {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = (list) => list[Math.floor(random() ** 1.6 * list.length)];
  const rows = [];
  const add = (start, days, count) => {
    for (let i = 0; i < count; i++) {
      const at = new Date(Date.parse(start) + Math.floor(random() * days) * 86400000 + Math.floor(random() * 86400) * 1000);
      rows.push({
        sheetRow: rows.length + 2, TIMESTAMP: at.toISOString().slice(0, 19).replace('T', ' '), NAME: 'Sample',
        EMAIL: `sample${rows.length}@example.com`, PHONE: '', ENTITY: 'CS',
        FACULTY: pick(['Engineering', 'IT', 'Business', 'Architecture', 'Medicine', 'Law']),
        BATCH: pick(['1st Year', '2nd Year', '3rd Year', 'Other']),
        MOTIVATION: pick(['Personal Development', 'Global Networking', 'Leadership Experience', 'Connect with the Impact of AIESEC']),
        REFERRAL: pick(['From a friend', 'Event', 'Uni Session or Presentation', 'Instagram', 'Other']),
      });
    }
  };
  add('2025-12-25', 40, 420);
  add('2026-12-20', 9, 160);
  // Some of the made up sign ups also send the newbie task.
  const answers = (from, to, start, days, chance) => rows.filter((r) => r.TIMESTAMP >= from && r.TIMESTAMP < to && random() < chance).map((r) => ({
    ...r,
    TIMESTAMP: new Date(Date.parse(start) + Math.floor(random() ** 0.5 * days) * 86400000 + 43200000).toISOString().slice(0, 19).replace('T', ' '),
    BATCH: pick(['Batch 25', 'Batch 24', 'Batch 23']),
    DISTRICT: pick(['Colombo', 'Gampaha', 'Matara', 'Kalutara', 'Kandy', 'Galle', 'Jaffna']),
  }));
  const now = '2027-01-05 12:00:00';
  const iso = new Date().toISOString();
  const { totals, signUps } = Core.build(rows, SETTINGS, now, iso);
  const last = answers('2025-12', '2026-03', '2026-01-14', 9, 0.4);
  const current = answers('2026-12', '2027-03', '2027-01-02', 3, 0.2);
  totals.task = Task.build({ last, current }, signUps, SETTINGS, now, iso).totals;
  return JSON.stringify(totals);
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost').pathname;
  headers.forEach((h) => res.setHeader(h.key, h.value));
  if (url === '/api/totals') {
    if (process.env.TOTALS_URL) return api(req, res);
    res.setHeader('Content-Type', 'application/json');
    return res.end(process.env.TOTALS_FILE ? fs.readFileSync(process.env.TOTALS_FILE) : madeUp());
  }
  const file = path.join(root, url === '/' ? 'index.html' : path.normalize(url));
  if (!file.startsWith(root) || !fs.existsSync(file)) { res.statusCode = 404; return res.end('Not found'); }
  res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
  return res.end(fs.readFileSync(file));
}).listen(process.env.PORT || 3000, '127.0.0.1', () => console.log(`Open http://localhost:${process.env.PORT || 3000}`));

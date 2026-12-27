const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const Core = require('../apps-script/Core.js');
const SETTINGS = require('../apps-script/Settings.js');
const handler = require('../api/totals.js');

// Plays the part of the Google script, then asks the Vercel function for the totals.
async function ask(googleSays) {
  const google = http.createServer((req, res) => res.end(googleSays));
  await new Promise((r) => google.listen(0, '127.0.0.1', r));
  process.env.TOTALS_URL = `http://127.0.0.1:${google.address().port}/`;
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = b; } };
  await handler({}, res);
  await new Promise((r) => { google.closeAllConnections(); google.close(r); });
  return { status: res.statusCode, body: JSON.parse(res.body) };
}
const totals = Core.build([], SETTINGS, '2026-12-28 09:00:00', '2026-12-28T03:30:00.000Z').totals;

test('passes real totals through', async () => {
  const r = await ask(JSON.stringify(totals));
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, totals);
});
test('blocks anything that is not totals', async () => {
  const r = await ask(JSON.stringify({ ...totals, name: 'someone@example.com' }));
  assert.equal(r.status, 502);
  assert.ok(!JSON.stringify(r.body).includes('someone'));
});
test('explains a Google sign in page and missing totals', async () => {
  assert.equal((await ask('<html>Sign in</html>')).body.error, 'google_blocked');
  assert.equal((await ask('null')).body.error, 'no_totals_yet');
});
test('explains a missing setting', async () => {
  delete process.env.TOTALS_URL;
  const res = { setHeader() {}, end(b) { this.body = b; } };
  await handler({}, res);
  assert.equal(JSON.parse(res.body).error, 'not_connected');
});

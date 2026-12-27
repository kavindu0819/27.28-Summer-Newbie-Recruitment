// Runs on Vercel. Fetches the saved totals from the Google script and passes them on.
// The Google address is kept in a Vercel setting called TOTALS_URL.
const Core = require('../apps-script/Core.js');
const SETTINGS = require('../apps-script/Settings.js');

module.exports = async function handler(req, res) {
  const send = (status, body) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', status === 200 ? 'public, max-age=0, s-maxage=60' : 'no-store');
    res.end(JSON.stringify(body));
  };

  const url = process.env.TOTALS_URL;
  if (!url) return send(503, { error: 'not_connected' });

  let totals;
  try {
    const answer = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(9000) });
    totals = JSON.parse(await answer.text());
  } catch (err) {
    // Google answers with a sign in page instead of JSON when access is blocked.
    return send(502, { error: err instanceof SyntaxError ? 'google_blocked' : 'google_unreachable' });
  }
  if (!totals) return send(503, { error: 'no_totals_yet' });

  try {
    Core.assertOnlyTotals(totals, SETTINGS);
  } catch (err) {
    return send(502, { error: 'not_totals' });
  }
  return send(200, totals);
};

// Run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const Core = require('../apps-script/Core.js');
const SETTINGS = require('../apps-script/Settings.js');

let n = 0;
const row = (o) => ({
  sheetRow: ++n + 1, TIMESTAMP: '2026-12-21 10:00:00', NAME: 'Sample Person', EMAIL: `p${n}@example.com`,
  PHONE: String(700000000 + n), ENTITY: 'CS', FACULTY: 'IT', BATCH: '1st Year',
  MOTIVATION: 'Global Networking', REFERRAL: 'Event', ...o,
});
const run = (rows, now = '2026-12-28 09:00:00') => Core.build(rows, SETTINGS, now, '2026-12-28T03:30:00.000Z');

test('reads real dates and text dates', () => {
  assert.equal(Core.parseStamp('2026-12-28 0:39:40'), '2026-12-28 00:39:40');
  const serial = Date.UTC(2026, 11, 28, 0, 39, 40) / 86400000 + 25569;
  assert.equal(Core.parseStamp(serial), '2026-12-28 00:39:40');
  assert.equal(Core.parseStamp('2026-02-30 10:00:00'), null);
  assert.equal(Core.parseStamp('hello'), null);
});

test('links chains of matching emails and phones, first date and latest answers win', () => {
  const { totals } = run([
    row({ TIMESTAMP: '2026-12-22 10:00:00', EMAIL: 'A@x.com ', PHONE: '0711111111', REFERRAL: 'Instagram' }),
    row({ TIMESTAMP: '2026-12-24 10:00:00', EMAIL: 'c@x.com', PHONE: '+94 72 222 2222', REFERRAL: 'From a friend' }),
    row({ TIMESTAMP: '2026-12-23 10:00:00', EMAIL: 'a@x.com', PHONE: 722222222, REFERRAL: 'Event' }),
  ]);
  const c = totals.intakes.current;
  assert.equal(c.cleaning.people, 1);
  assert.equal(c.cleaning.repeats, 2);
  assert.equal(c.views.everyone.referral.Friend, 1);
  assert.equal(c.daily[2].reduce((a, b) => a + b), 1);
});

test('the same person in two intakes counts once in each', () => {
  const p = { EMAIL: 'same@x.com', PHONE: '711111111' };
  const { totals } = run([row({ ...p, TIMESTAMP: '2026-01-05 09:00:00' }), row(p)]);
  assert.equal(totals.intakes.last.cleaning.people, 1);
  assert.equal(totals.intakes.current.cleaning.people, 1);
});

test('removes tests and other entities, ignores rows between intakes', () => {
  const { totals } = run([
    row({ NAME: 'DevTeamTest' }), row({ FACULTY: 'Test' }), row({ ENTITY: 'Kandy' }), row({}),
    row({ TIMESTAMP: '2026-07-09 10:00:00' }),
  ]);
  assert.deepEqual(totals.intakes.current.cleaning, { rows: 4, repeats: 0, tests: 2, otherEntity: 1, people: 1 });
});

test('early sign ups count as day 1, and same days stops at the last complete day', () => {
  const { totals } = run([
    row({ TIMESTAMP: '2025-12-23 09:00:00' }), row({ TIMESTAMP: '2026-01-03 09:00:00' }),
    row({ TIMESTAMP: '2026-12-28 08:00:00' }),
  ]);
  assert.equal(totals.today, 9);
  assert.equal(totals.completeDays, 8);
  assert.equal(totals.intakes.last.daily[0].reduce((a, b) => a + b), 1);
  assert.equal(totals.intakes.last.views.same.people, 1);
  assert.equal(totals.intakes.current.views.same.people, 0);
});

test('tidies faculty and year, and reports unknown answers without showing them', () => {
  const { totals, details } = run([
    row({ FACULTY: 'Faculty of Engineering ' }), row({ BATCH: 25 }), row({ BATCH: '2025' }), row({ BATCH: '1st year' }),
    row({ FACULTY: 'call me on 0771234567', REFERRAL: '', BATCH: '1999' }),
  ]);
  const v = totals.intakes.current.views.everyone;
  assert.equal(v.faculty.Engineering, 1);
  assert.equal(v.faculty.Other, 1);
  assert.equal(v.year['1st'], 4);
  assert.deepEqual(totals.needsChecking.map((x) => x.column), ['Faculty', 'Year', 'Referral']);
  assert.equal(details.length, 3);
  assert.ok(!JSON.stringify(totals).includes('0771234567'));
});

test('rows with unreadable dates are reported', () => {
  assert.equal(run([row({ TIMESTAMP: 'yesterday' }), row({})]).totals.unreadableDates, 1);
});

test('the safety check passes real totals and blocks stray text', () => {
  const { totals } = run([row({}), row({ TIMESTAMP: '2026-01-05 09:00:00' })]);
  Core.assertOnlyTotals(totals, SETTINGS);
  assert.throws(() => Core.assertOnlyTotals({ ...totals, extra: 1 }, SETTINGS));
  assert.throws(() => Core.assertOnlyTotals({ ...totals, needsChecking: [{ column: 'someone@example.com' }] }, SETTINGS));
});

test('counts sign ups in the 24 hours after a post, and waits until 24 hours have passed', () => {
  const settings = { ...SETTINGS, marketing: { last: [], current: [{ at: '2026-12-21 20:00', title: 'A' }, { at: '2026-12-27 20:00', title: 'B' }] } };
  const { totals } = Core.build([
    row({ TIMESTAMP: '2026-12-21 19:59:59' }), row({ TIMESTAMP: '2026-12-21 20:00:00' }),
    row({ TIMESTAMP: '2026-12-22 19:59:59' }), row({ TIMESTAMP: '2026-12-22 20:00:00' }),
  ], settings, '2026-12-28 09:00:00', '2026-12-28T03:30:00.000Z');
  const [a, b] = totals.intakes.current.marketing;
  assert.equal(a.day, 2);
  assert.equal(a.before, 1);
  assert.equal(a.after, 2);
  assert.equal(b.after, undefined);
  Core.assertOnlyTotals(totals, settings);
});

test('counts people in each open and closed period, with no one counted twice', () => {
  const { totals } = run([
    row({ TIMESTAMP: '2025-12-26 19:31:59' }), row({ TIMESTAMP: '2025-12-26 19:32:00' }), row({ TIMESTAMP: '2026-01-13 00:10:00' }),
    row({ TIMESTAMP: '2026-01-16 13:00:00' }), row({ TIMESTAMP: '2026-02-01 13:00:00' }),
  ]);
  assert.deepEqual(totals.intakes.last.periods.map((p) => p.people), [1, 1, 1, 1, 1]);
  Core.assertOnlyTotals(totals, SETTINGS);
});

const test = require('node:test');
const assert = require('node:assert');
const Core = require('../apps-script/Core.js');
const Task = require('../apps-script/Task.js');
const SETTINGS = require('../apps-script/Settings.js');

const NOW = '2027-01-03 09:00:00';
const ISO = '2027-01-03T03:30:00.000Z';
let n = 0;
const signUp = (o) => ({
  sheetRow: ++n + 1, TIMESTAMP: '2026-12-21 10:00:00', NAME: 'Alice', EMAIL: `s${n}@example.com`, PHONE: String(700000000 + n),
  ENTITY: 'CS', FACULTY: 'IT', BATCH: '1st Year', MOTIVATION: 'Global Networking', REFERRAL: 'Event', ...o,
});
const answer = (o) => ({
  sheetRow: ++n + 1, TIMESTAMP: '2027-01-02 10:00:00', NAME: 'Alice', EMAIL: `t${n}@example.com`, PHONE: String(710000000 + n),
  FACULTY: 'IT', BATCH: 'Batch 25', DISTRICT: 'Colombo', ...o,
});
function run(signUps, current, last = []) {
  const built = Core.build(signUps, SETTINGS, NOW, ISO);
  const task = Task.build({ last, current }, built.signUps, SETTINGS, NOW, ISO);
  return { totals: { ...built.totals, task: task.totals }, task: task.totals, details: task.details };
}

test('matches sign ups to task answers by email or phone', () => {
  const { task } = run(
    [signUp({ EMAIL: 'a@x.com' }), signUp({ PHONE: '0712345678', FACULTY: 'Business' }), signUp({})],
    [answer({ EMAIL: ' A@x.com' }), answer({ PHONE: '+94 71 234 5678' }), answer({})],
  );
  assert.equal(task.current.signUps.people, 3);
  assert.equal(task.current.done.people, 2);
  assert.equal(task.current.done.faculty.Business, 1);
  assert.equal(task.current.cleaning.notSignedUp, 1);
});

test('removes repeats and our own tests, and uses the first date', () => {
  const { task } = run([], [
    answer({ TIMESTAMP: '2027-01-01 20:02:20' }), answer({ NAME: 'Test' }),
    answer({ EMAIL: 'b@x.com', TIMESTAMP: '2027-01-03 08:00:00', DISTRICT: 'Galle' }), answer({ EMAIL: 'b@x.com' }),
  ]);
  assert.deepEqual(task.current.cleaning, { rows: 4, tests: 2, repeats: 1, people: 1, notSignedUp: 1 });
  assert.deepEqual(task.current.daily, [0, 1]);
  assert.equal(task.current.district.Galle, 1);
  assert.equal(task.current.today, 3);
});

test('counts people who first sent it after the deadline', () => {
  const { task } = run([], [], [answer({ TIMESTAMP: '2026-01-20 23:59:00' }), answer({ TIMESTAMP: '2026-01-21 00:01:00' })]);
  assert.equal(task.last.late, 1);
  assert.equal(task.last.deadlineDay, 7);
});

test('joins spellings of a district and groups old batches', () => {
  const name = (v) => Task.district(v).label;
  assert.deepEqual(['Colombo 05', 'gampaha ', 'Puttalam district', 'Kaluthara', 'Nuwareliya', 'Hambanthota'].map(name),
    ['Colombo', 'Gampaha', 'Puttalam', 'Kalutara', 'Nuwara Eliya', 'Hambantota']);
  assert.deepEqual(Task.district('12 Main Street'), { label: 'Other', known: false });
  assert.deepEqual(['Batch 25', '2024', 'Batch 21', 'hello'].map((v) => Task.batch(v).label), ['Batch 25', 'Batch 24', 'Batch 22 or older', 'Other']);
});

test('only totals leave, even when an answer holds personal details', () => {
  const { totals, details } = run([signUp({})], [answer({ DISTRICT: 'call 0771234567', EMAIL: 'secret@x.com' })]);
  Core.assertOnlyTotals(totals, SETTINGS);
  assert.ok(!/0771234567|secret|Alice/.test(JSON.stringify(totals)));
  assert.deepEqual(totals.task.needsChecking, [{ intake: 'This summer', column: 'District', people: 1 }]);
  assert.equal(details.length, 1);
});

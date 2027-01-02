// Google side: reads the sheet, saves the totals, hands them to the dashboard as JSON.
// The dashboard page itself lives on Vercel (see public/ and api/).

const TOTALS_FILE = 'AIESEC CS recruitment totals.json';
const DETAILS_FILE = 'AIESEC CS answers to check (private).txt';
const CACHE_KEY = 'totals';

// The web address of this script. Returns the saved totals, never reads the sheet.
function doGet() {
  let json;
  try {
    json = readTotals_();
  } catch (err) {
    console.error(err);
    json = 'null';
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

// Run once from the editor. Starts the hourly updates and does the first one.
function setup() {
  requireOwner_();
  removeTriggers_();
  ScriptApp.newTrigger('hourlyUpdate').timeBased().everyHours(1).create();
  update_();
  checkNumbers();
  status();
}

// Called by Google every hour.
function hourlyUpdate(e) {
  const uid = e && e.triggerUid;
  const ours = ScriptApp.getProjectTriggers().some((t) => t.getUniqueId() === String(uid));
  if (!ours) throw new Error('Only the hourly timer can run this.');
  update_();
  PropertiesService.getScriptProperties().setProperty('lastHourlyRun', new Date().toISOString());
}

// Small first test: can this account read the sheet?
function testAccess() {
  requireOwner_();
  console.log(`The sign up sheet opened. It has ${readRecords_().length} rows below the headings.`);
  const task = readTask_();
  console.log(`The task sheets opened. Last summer has ${task.last.length} rows, this summer has ${task.current.length}.`);
}

// Checks the cleaning against the known totals in Settings.
function checkNumbers() {
  requireOwner_();
  const differences = Core.compareExpected(readRecords_(), SETTINGS);
  if (!differences.length) console.log('Check passed: every number matches the expected totals.');
  else differences.forEach((d) => console.warn(`Different: ${d.what}. Expected ${d.expected}, got ${d.got}.`));
}

// Shows whether the hourly timer is on and when it last ran.
function status() {
  requireOwner_();
  const props = PropertiesService.getScriptProperties();
  const timers = ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'hourlyUpdate').length;
  console.log(`Hourly timers on: ${timers}`);
  console.log(`Last update of any kind: ${props.getProperty('lastUpdate') || 'never'}`);
  console.log(`Last update by the timer: ${props.getProperty('lastHourlyRun') || 'not yet'}`);
}

// Stops the hourly updates. The page keeps showing the last totals.
function stopUpdates() {
  requireOwner_();
  removeTriggers_();
  console.log('Hourly updates are off. Run setup to turn them on again.');
}

function requireOwner_() {
  const visitor = Session.getActiveUser().getEmail();
  if (!visitor || visitor !== Session.getEffectiveUser().getEmail()) throw new Error('Only the owner can run this.');
}

function removeTriggers_() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'hourlyUpdate')
    .forEach((t) => ScriptApp.deleteTrigger(t));
}

function update_() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const now = new Date();
    const local = Utilities.formatDate(now, SETTINGS.timeZone, 'yyyy-MM-dd HH:mm:ss');
    const { totals, details, signUps } = Core.build(readRecords_(), SETTINGS, local, now.toISOString());
    try {
      const task = Task.build(readTask_(), signUps, SETTINGS, local, now.toISOString());
      totals.task = task.totals;
      details.push(...task.details);
    } catch (err) {
      // A problem with the task sheets must not stop the sign ups, so keep the last task totals.
      console.error(err);
      const saved = JSON.parse(readTotals_());
      if (saved && saved.task) totals.task = saved.task;
    }
    Core.assertOnlyTotals(totals, SETTINGS);
    const json = JSON.stringify(totals);
    saveFile_('totalsFileId', TOTALS_FILE, 'application/json', json);
    saveFile_('detailsFileId', DETAILS_FILE, 'text/plain', details.length
      ? details.map((d) => `${d.intake}, sheet row ${d.sheetRow}, ${d.column}: ${d.answer}`).join('\n')
      : 'Nothing to check.');
    CacheService.getScriptCache().put(CACHE_KEY, json, 3600);
    PropertiesService.getScriptProperties().setProperty('lastUpdate', now.toISOString());
  } finally {
    lock.releaseLock();
  }
}

// Reads only the columns it needs. Birthdays and "why" answers are never requested.
function readRecords_() {
  return readRows_(SHEET_ID, SETTINGS.tabName, Core.COLUMNS, (name, column) => name === column);
}

// The newbie task answers for both summers. Written answers and PDF links are never requested.
function readTask_() {
  const { headings } = SETTINGS.task;
  const matches = (name, column) => headings[column].some((start) => name.startsWith(start.toUpperCase()));
  const read = (id) => readRows_(TASK_SHEET_IDS[id], SETTINGS.task[id].tabName, Object.keys(headings), matches);
  return { last: read('last'), current: read('current') };
}

// Finds each wanted column by its heading, then reads only those columns.
function readRows_(sheetId, tabName, wanted, matches) {
  const tab = `'${tabName.replace(/'/g, "''")}'`;
  const head = Sheets.Spreadsheets.Values.get(sheetId, `${tab}!1:1`).values || [[]];
  const names = head[0].map((h) => String(h).replace(/\u2019/g, "'").trim().toUpperCase());
  const places = wanted.map((c) => names.findIndex((name) => matches(name, c)));
  const missing = wanted.filter((c, i) => places[i] < 0);
  if (missing.length) throw new Error(`These headings are missing from row 1 of ${tabName}: ${missing.join(', ')}`);
  const ranges = places.map((place) => `${tab}!${columnLetter_(place)}2:${columnLetter_(place)}`);
  const columns = Sheets.Spreadsheets.Values.batchGet(sheetId, {
    ranges,
    majorDimension: 'COLUMNS',
    valueRenderOption: 'UNFORMATTED_VALUE',
    dateTimeRenderOption: 'SERIAL_NUMBER',
  }).valueRanges.map((r) => (r.values && r.values[0]) || []);
  const length = Math.max(...columns.map((c) => c.length));
  const records = [];
  for (let i = 0; i < length; i++) {
    const record = { sheetRow: i + 2 };
    wanted.forEach((c, j) => { record[c] = columns[j][i] === undefined ? '' : columns[j][i]; });
    records.push(record);
  }
  return records;
}

function columnLetter_(index) {
  let s = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

// The script can only touch files it made itself (drive.file permission).
function saveFile_(property, name, type, content) {
  const props = PropertiesService.getScriptProperties();
  const blob = Utilities.newBlob(content, type, name);
  const id = props.getProperty(property);
  if (id) {
    try {
      Drive.Files.update({}, id, blob);
      return;
    } catch (err) {
      if (!/not found/i.test(String(err))) throw err;
    }
  }
  props.setProperty(property, Drive.Files.create({ name, mimeType: type }, blob).id);
}

function readTotals_() {
  const cache = CacheService.getScriptCache();
  const saved = cache.get(CACHE_KEY);
  if (saved) return saved;
  const id = PropertiesService.getScriptProperties().getProperty('totalsFileId');
  if (!id) return 'null';
  const res = UrlFetchApp.fetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`, {
    headers: { Authorization: `Bearer ${ScriptApp.getOAuthToken()}` },
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw new Error('The saved totals could not be opened.');
  const json = res.getContentText();
  cache.put(CACHE_KEY, json, 3600);
  return json;
}

// Cleaning and counting. No Google services in here, so it can be tested on a laptop.
// Kept inside one object so visitors to the web page cannot call these functions.
const Core = (function () {
  const COLUMNS = ['TIMESTAMP', 'NAME', 'EMAIL', 'PHONE', 'ENTITY', 'FACULTY', 'BATCH', 'MOTIVATION', 'REFERRAL'];

  const LABELS = {
    faculty: ['Engineering', 'IT', 'Business', 'Architecture', 'Medicine', 'Other'],
    year: ['1st', '2nd', '3rd', '4th', '5th', 'Other'],
    referral: ['Friend', 'Uni session', 'Event', 'Social media', 'Other'],
    motivation: ['Personal development', 'Global networking', 'Leadership experience', 'Impact of AIESEC', 'Other'],
    // Only the newbie task form asks for these two.
    batch: ['Batch 26', 'Batch 25', 'Batch 24', 'Batch 23', 'Batch 22 or older', 'Other'],
    district: ['Ampara', 'Anuradhapura', 'Badulla', 'Batticaloa', 'Colombo', 'Galle', 'Gampaha', 'Hambantota', 'Jaffna', 'Kalutara', 'Kandy', 'Kegalle',
      'Kilinochchi', 'Kurunegala', 'Mannar', 'Matale', 'Matara', 'Moneragala', 'Mullaitivu', 'Nuwara Eliya', 'Polonnaruwa', 'Puttalam', 'Ratnapura',
      'Trincomalee', 'Vavuniya', 'Other'],
  };

  const FACULTY = {
    engineering: 'Engineering', it: 'IT', business: 'Business',
    architecture: 'Architecture', medicine: 'Medicine', other: 'Other',
  };
  const REFERRAL = {
    'from a friend': 'Friend',
    'uni session or presentation': 'Uni session',
    event: 'Event',
    facebook: 'Social media', instagram: 'Social media', linkedin: 'Social media', 'other social media': 'Social media',
    'information booth on campus': 'Other', 'media (magazine, tv, newspaper or radio)': 'Other',
    'search engine': 'Other', email: 'Other', other: 'Other',
  };
  const MOTIVATION = {
    'personal development': 'Personal development',
    'global networking': 'Global networking',
    'leadership experience': 'Leadership experience',
    'connect with the impact of aiesec': 'Impact of AIESEC',
    other: 'Other',
  };

  const text = (v) => String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim();
  const key = (v) => text(v).toLowerCase();
  const pad = (n) => String(n).padStart(2, '0');
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  // Returns 'YYYY-MM-DD HH:MM:SS' as shown in the sheet, or null if it cannot be read.
  function parseStamp(v) {
    if (typeof v === 'number' && isFinite(v) && v > 0) {
      // Sheets stores real dates as days since 1899-12-30.
      return new Date(Math.round((v - 25569) * 86400) * 1000).toISOString().slice(0, 19).replace('T', ' ');
    }
    const m = text(v).match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (!m) return null;
    const [y, mo, d, h, mi, s] = m.slice(1).map((x) => Number(x || 0));
    const check = new Date(Date.UTC(y, mo - 1, d, h, mi, s));
    if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d || h > 23 || mi > 59 || s > 59) return null;
    return `${y}-${pad(mo)}-${pad(d)} ${pad(h)}:${pad(mi)}:${pad(s)}`;
  }

  const clock = (stamp) => Date.parse(stamp.replace(' ', 'T') + 'Z');

  function dayNumber(date, day1) {
    return Math.max(1, Math.round((Date.parse(date) - Date.parse(day1)) / 86400000) + 1);
  }

  // Each returns { label, known }. Anything unknown is counted as Other and reported.
  function lookup(map, v) {
    const k = key(v);
    return has(map, k) ? { label: map[k], known: true } : { label: 'Other', known: false };
  }
  const faculty = (v) => lookup(FACULTY, key(v).replace(/^faculty of /, ''));
  const referral = (v) => lookup(REFERRAL, v);
  const motivation = (v) => lookup(MOTIVATION, v);
  function year(v, settings) {
    const k = key(v);
    if (settings.firstYearBatches.indexOf(k) >= 0) return { label: '1st', known: true };
    const m = k.match(/^(1st|2nd|3rd|4th|5th)( year)?$/);
    if (m) return { label: m[1], known: true };
    return { label: 'Other', known: k === 'other' };
  }

  // What identifies a person: their email, and the last 9 digits of their phone.
  function ids(r) {
    const email = key(r.EMAIL);
    const digits = text(r.PHONE).replace(/\D/g, '');
    const out = [];
    if (email) out.push('e:' + email);
    if (digits.length >= 9) out.push('p:' + digits.slice(-9));
    return out;
  }

  // Groups rows that share an email or the last 9 phone digits, following chains.
  function groupPeople(rows) {
    const parent = rows.map((_, i) => i);
    const find = (i) => {
      while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; }
      return i;
    };
    const seen = new Map();
    rows.forEach((r, i) => {
      ids(r).forEach((id) => {
        if (seen.has(id)) parent[find(i)] = find(seen.get(id));
        else seen.set(id, i);
      });
    });
    const groups = new Map();
    rows.forEach((r, i) => {
      const g = find(i);
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(r);
    });
    return Array.from(groups.values());
  }

  function cleanIntake(stamped, intake, settings) {
    const inside = stamped.filter((r) => {
      const d = r.stamp.slice(0, 10);
      return d >= intake.start && (!intake.end || d <= intake.end);
    });
    const ours = inside.filter((r) => key(r.ENTITY) === key(settings.entity));
    const real = ours.filter((r) => !(key(r.NAME).includes('test') || key(r.FACULTY) === 'test'));
    const people = groupPeople(real).map((group) => {
      // Array sort is stable, so rows with the same time stay in sheet order.
      group.sort((a, b) => (a.stamp < b.stamp ? -1 : a.stamp > b.stamp ? 1 : 0));
      const first = group[0];
      const latest = group[group.length - 1];
      return {
        day: dayNumber(first.stamp.slice(0, 10), intake.day1),
        hour: Number(first.stamp.slice(11, 13)),
        time: clock(first.stamp),
        faculty: faculty(latest.FACULTY),
        year: year(latest.BATCH, settings),
        referral: referral(latest.REFERRAL),
        motivation: motivation(latest.MOTIVATION),
        ids: group.flatMap(ids),
        latest,
      };
    });
    return {
      people,
      cleaning: {
        rows: inside.length,
        repeats: real.length - people.length,
        tests: ours.length - real.length,
        otherEntity: inside.length - ours.length,
        people: people.length,
      },
    };
  }

  function countBy(people, field) {
    const out = {};
    LABELS[field].forEach((l) => { out[l] = 0; });
    people.forEach((p) => { out[p[field].label] += 1; });
    return out;
  }

  function summarise(people) {
    const facultyYear = {};
    LABELS.faculty.forEach((f) => {
      facultyYear[f] = countBy(people.filter((p) => p.faculty.label === f), 'year');
    });
    const hours = new Array(24).fill(0);
    people.forEach((p) => { hours[p.hour] += 1; });
    return {
      people: people.length,
      faculty: countBy(people, 'faculty'),
      year: countBy(people, 'year'),
      referral: countBy(people, 'referral'),
      motivation: countBy(people, 'motivation'),
      facultyYear,
      hours,
    };
  }

  // One entry per day, each a list of counts in LABELS.referral order.
  function daily(people, days) {
    const out = [];
    for (let i = 0; i < days; i++) out.push(LABELS.referral.map(() => 0));
    people.forEach((p) => {
      if (p.day <= days) out[p.day - 1][LABELS.referral.indexOf(p.referral.label)] += 1;
    });
    return out;
  }

  // For each post: its day number (0 or less means before opening), and how many people signed up in the 24 hours before and after it.
  function marketing(posts, people, intake, now) {
    return posts.map((post) => {
      const from = clock(post.at);
      const to = from + 86400000;
      const out = { at: post.at, title: post.title, day: Math.round((Date.parse(post.at.slice(0, 10)) - Date.parse(intake.day1)) / 86400000) + 1 };
      if (post.image) out.image = post.image;
      if (clock(now) >= to) {
        out.before = people.filter((p) => p.time >= from - 86400000 && p.time < from).length;
        out.after = people.filter((p) => p.time >= from && p.time < to).length;
      }
      return out;
    });
  }

  // How many people first signed up in each open or closed period.
  function periods(list, people) {
    return list.map((p) => {
      const out = { name: p.name, from: p.from, people: people.filter((x) => x.time >= clock(p.from) && (!p.to || x.time < clock(p.to))).length };
      if (p.to) out.to = p.to;
      return out;
    });
  }

  function stampRows(records) {
    const stamped = [];
    let unreadable = 0;
    records.forEach((r) => {
      if (Object.keys(r).every((c) => c === 'sheetRow' || text(r[c]) === '')) return;
      const stamp = parseStamp(r.TIMESTAMP);
      if (stamp) stamped.push(Object.assign({}, r, { stamp }));
      else unreadable += 1;
    });
    return { stamped, unreadable };
  }

  // now: 'YYYY-MM-DD HH:MM:SS' in Colombo. updatedAt: ISO time.
  function build(records, settings, now, updatedAt) {
    const { stamped, unreadable } = stampRows(records);
    const cur = settings.intakes.current;
    const today = now.slice(0, 10) < cur.day1 ? 0 : dayNumber(now.slice(0, 10), cur.day1);
    const completeDays = Math.max(0, today - 1);
    const needsChecking = [];
    const details = [];
    const intakes = {};
    const signUps = {}; // never published, only used to see who did the newbie task

    ['last', 'current'].forEach((id) => {
      const intake = settings.intakes[id];
      const { people, cleaning } = cleanIntake(stamped, intake, settings);
      signUps[id] = people;
      const lastDate = intake.end && intake.end < now.slice(0, 10) ? intake.end : now.slice(0, 10);
      const days = people.reduce((m, p) => Math.max(m, p.day), lastDate < intake.day1 ? 0 : dayNumber(lastDate, intake.day1));
      const same = people.filter((p) => p.day <= completeDays);
      intakes[id] = {
        name: intake.name,
        day1: intake.day1,
        meetup: intake.meetup,
        meetupDay: dayNumber(intake.meetup, intake.day1),
        cleaning,
        daily: daily(people, days),
        periods: periods(settings.periods[id], people),
        marketing: marketing(settings.marketing[id], people, intake, now),
        views: { everyone: summarise(people), same: summarise(same) },
      };
      [['faculty', 'Faculty', 'FACULTY'], ['year', 'Year', 'BATCH'], ['referral', 'Referral', 'REFERRAL'], ['motivation', 'Motivation', 'MOTIVATION']]
        .forEach(([field, name, column]) => {
          const unknown = people.filter((p) => !p[field].known);
          if (!unknown.length) return;
          needsChecking.push({ intake: intake.name, column: name, people: unknown.length });
          unknown.forEach((p) => details.push({
            intake: intake.name, column: name, sheetRow: p.latest.sheetRow, answer: text(p.latest[column]) || '(blank)',
          }));
        });
    });

    return {
      totals: { version: 1, updatedAt, today, completeDays, unreadableDates: unreadable, labels: LABELS, intakes, needsChecking },
      details,
      signUps,
    };
  }

  // Last line of defence: refuses to publish any text that is not on this fixed list.
  function assertOnlyTotals(totals, settings) {
    const allowed = new Set(['Faculty', 'Year', 'Referral', 'Motivation', 'Batch', 'District', settings.intakes.last.name, settings.intakes.current.name]);
    Object.values(settings.periods).forEach((list) => list.forEach((p) => allowed.add(p.name)));
    Object.values(settings.marketing).forEach((list) => list.forEach((post) => allowed.add(post.title)));
    Object.values(LABELS).forEach((list) => list.forEach((l) => allowed.add(l)));
    const keys = new Set(['version', 'updatedAt', 'today', 'completeDays', 'unreadableDates', 'labels', 'intakes', 'needsChecking',
      'last', 'current', 'name', 'day1', 'meetup', 'meetupDay', 'cleaning', 'daily', 'views', 'everyone', 'same', 'rows', 'repeats', 'tests', 'otherEntity', 'people',
      'faculty', 'year', 'referral', 'motivation', 'facultyYear', 'hours', 'intake', 'column', 'marketing', 'at', 'title', 'day', 'before', 'after', 'image', 'periods', 'from', 'to',
      'task', 'opened', 'deadline', 'deadlineDay', 'notSignedUp', 'late', 'signUps', 'done', 'batch', 'district']);
    (function walk(v, at) {
      if (typeof v === 'number') return;
      if (typeof v === 'string') {
        if (at === 'updatedAt' && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(v)) return;
        if (['day1', 'meetup', 'opened', 'deadline'].includes(at) && /^\d{4}-\d\d-\d\d$/.test(v)) return;
        if ((at === 'at' || at === 'from' || at === 'to') && /^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(v)) return;
        if (at === 'image' && /^(last|current)-\d\d\.jpg$/.test(v)) return;
        if (!allowed.has(v)) throw new Error('Stopped: unexpected text in the totals.');
        return;
      }
      if (Array.isArray(v)) { v.forEach((x) => walk(x, at)); return; }
      if (!v || typeof v !== 'object') throw new Error('Stopped: unexpected value in the totals.');
      Object.keys(v).forEach((k) => {
        if (!keys.has(k) && !allowed.has(k)) throw new Error('Stopped: unexpected field in the totals.');
        walk(v[k], k);
      });
    })(totals, '');
  }

  // Compares the cleaning with the known totals. Returns a list of { what, expected, got }.
  function compareExpected(records, settings) {
    const exp = settings.expected;
    const { stamped } = stampRows(records);
    const rows = stamped.filter((r) => r.stamp <= exp.upTo);
    const differences = [];
    const check = (what, expected, got) => { if (expected !== got) differences.push({ what, expected, got }); };
    ['last', 'current'].forEach((id) => {
      const name = settings.intakes[id].name;
      const { people, cleaning } = cleanIntake(rows, settings.intakes[id], settings);
      Object.keys(cleaning).forEach((k) => check(`${name} ${k}`, exp[id][k], cleaning[k]));
      check(`${name} first ${exp.firstDays} days`, exp[id].firstDays, people.filter((p) => p.day <= exp.firstDays).length);
      ['faculty', 'year', 'referral'].forEach((field) => {
        const got = countBy(people, field);
        LABELS[field].forEach((l) => check(`${name} ${field} ${l}`, exp[id][field][l] || 0, got[l]));
      });
    });
    return differences;
  }

  return { COLUMNS, LABELS, text, key, ids, parseStamp, dayNumber, stampRows, groupPeople, faculty, countBy, build, assertOnlyTotals, compareExpected };
})();

if (typeof module !== 'undefined') module.exports = Core;

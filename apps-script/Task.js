// Counts the newbie task answers. Like Core.js, this has no Google services in it, so it can be tested on a laptop.
const Task = (function () {
  // On Google every file is shared. On a laptop, Core has to be loaded first.
  const core = () => (typeof require === 'function' ? require('./Core.js') : Core);

  // Spellings of a district that differ from the usual one. Spaces and capitals are already removed.
  const SPELLINGS = {
    kaluthara: 'Kalutara', rathnapura: 'Ratnapura', hambanthota: 'Hambantota', monaragala: 'Moneragala',
    nuwareliya: 'Nuwara Eliya', batticlaoa: 'Batticaloa', ponnruwa: 'Polonnaruwa', polonnaruva: 'Polonnaruwa',
    mathale: 'Matale', mathara: 'Matara', kurunagala: 'Kurunegala', puttlam: 'Puttalam',
  };

  // 'Colombo 05', 'colombo' and 'Colombo district' all become Colombo.
  function district(v) {
    const k = core().key(v).replace(/district/g, '').replace(/[^a-z]/g, '');
    const label = SPELLINGS[k] || core().LABELS.district.find((l) => l.toLowerCase().replace(/ /g, '') === k);
    return label ? { label, known: true } : { label: 'Other', known: false };
  }

  // 'Batch 25' or '25' becomes Batch 25. 22 and below share one group.
  function batch(v) {
    const m = core().key(v).match(/^(?:batch )?(?:20)?(\d\d)$/);
    const n = m ? Number(m[1]) : 0;
    if (n >= 23 && n <= 26) return { label: `Batch ${n}`, known: true };
    if (n >= 15 && n <= 22) return { label: 'Batch 22 or older', known: true };
    return { label: 'Other', known: core().key(v) === 'other' };
  }

  // records: task form rows for one summer. signUps: the cleaned sign ups of the same summer, from Core.build.
  function count(records, signUps, name, task, now) {
    const { stampRows, groupPeople, dayNumber, countBy, faculty, ids, key } = core();
    const { stamped, unreadable } = stampRows(records);
    const real = stamped.filter((r) => !key(r.NAME).includes('test') && (!task.countFrom || r.stamp >= task.countFrom));

    const people = groupPeople(real).map((group) => {
      group.sort((a, b) => (a.stamp < b.stamp ? -1 : a.stamp > b.stamp ? 1 : 0));
      const latest = group[group.length - 1];
      return {
        date: group[0].stamp.slice(0, 10),
        ids: group.flatMap(ids),
        faculty: faculty(latest.FACULTY),
        batch: batch(latest.BATCH),
        district: district(latest.DISTRICT),
        latest,
      };
    });

    // A sign up did the task if the same email or phone is on a task answer.
    const taskIds = new Set(people.flatMap((p) => p.ids));
    const signUpIds = new Set(signUps.flatMap((p) => p.ids));
    const done = signUps.filter((p) => p.ids.some((id) => taskIds.has(id)));

    const today = now.slice(0, 10);
    const lastDate = people.reduce((d, p) => (p.date > d ? p.date : d), task.opened);
    const daily = new Array(dayNumber(lastDate, task.opened)).fill(0);
    people.forEach((p) => { daily[dayNumber(p.date, task.opened) - 1] += 1; });

    const needsChecking = [];
    const details = [];
    [['faculty', 'Faculty', 'FACULTY'], ['batch', 'Batch', 'BATCH'], ['district', 'District', 'DISTRICT']].forEach(([field, column, heading]) => {
      const unknown = people.filter((p) => !p[field].known);
      if (unknown.length) needsChecking.push({ intake: name, column, people: unknown.length });
      unknown.forEach((p) => details.push({
        intake: `${name}'s task`, column, sheetRow: p.latest.sheetRow, answer: core().text(p.latest[heading]) || '(blank)',
      }));
    });

    return {
      totals: {
        name,
        opened: task.opened,
        deadline: task.deadline,
        deadlineDay: dayNumber(task.deadline, task.opened),
        today: today < task.opened ? 0 : dayNumber(today, task.opened),
        cleaning: {
          rows: stamped.length,
          tests: stamped.length - real.length,
          repeats: real.length - people.length,
          people: people.length,
          notSignedUp: people.filter((p) => !p.ids.some((id) => signUpIds.has(id))).length,
        },
        unreadableDates: unreadable,
        late: people.filter((p) => p.date > task.deadline).length,
        daily,
        signUps: { people: signUps.length, faculty: countBy(signUps, 'faculty') },
        done: { people: done.length, faculty: countBy(done, 'faculty') },
        faculty: countBy(people, 'faculty'),
        batch: countBy(people, 'batch'),
        district: countBy(people, 'district'),
      },
      needsChecking,
      details,
    };
  }

  // records and signUps are both { last, current }.
  function build(records, signUps, settings, now, updatedAt) {
    const parts = ['last', 'current'].map((id) => count(records[id], signUps[id], settings.intakes[id].name, settings.task[id], now));
    return {
      totals: { updatedAt, last: parts[0].totals, current: parts[1].totals, needsChecking: parts.flatMap((p) => p.needsChecking) },
      details: parts.flatMap((p) => p.details),
    };
  }

  return { build, district, batch };
})();

if (typeof module !== 'undefined') module.exports = Task;

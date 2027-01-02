// The Newbie task side of the dashboard. app.js loads first and hands over its drawing tools as "kit".
window.taskView = function (kit) {
  'use strict';
  const { $, h, s, sum, share, whole, people, dateName, summerColour, draw, frame, niceTicks, dayTicks, columns, flag, drawShare } = kit;
  const SUMMERS = ['last', 'current'];
  let task = null;

  const dateOf = (id, day) => dateName(Date.parse(task[id].opened) + (day - 1) * 86400000);
  const firstDays = (id, days) => sum(task[id].daily.slice(0, days));

  function summary(block) {
    const { current: cur, last } = task;
    const full = Math.max(0, cur.today - 1); // days that are over
    const today = cur.today ? cur.daily[cur.today - 1] || 0 : 0;
    const wait = cur.deadlineDay - cur.today;
    const countdown = wait > 1 ? `${wait} days to go` : wait === 1 ? 'Tomorrow' : wait === 0 ? 'Today' : 'Finished';
    return [
      block('main', 'People who sent the task', String(cur.cleaning.people), cur.today ? `${today} new today, day ${cur.today}` : 'Not open yet'),
      block('sky', 'Last summer, same day', String(firstDays('last', full)), `by the end of day ${full}`),
      block('teal', 'Sign ups who did it', whole(cur.done.people, cur.signUps.people), `${cur.done.people} of ${cur.signUps.people} so far`),
      block('coral', "Last summer's final", String(last.cleaning.people), `${whole(last.done.people, last.signUps.people)} of sign ups did it`),
      block('sun', 'Task deadline', dateName(Date.parse(cur.deadline)), countdown),
    ];
  }

  // One bar for each day. Both charts use the same scale, so their heights can be compared.
  function progress() {
    const days = Math.max(...SUMMERS.map((id) => Math.max(task[id].daily.length, task[id].deadlineDay)));
    const top = Math.max(1, ...SUMMERS.flatMap((id) => task[id].daily));
    $('taskLate').textContent = `Last summer, ${people(task.last.late)} first sent it after the deadline.`;
    [['current', 'taskDailyCurrent'], ['last', 'taskDailyLast']].forEach(([id, box]) => {
      const t = task[id];
      $(`${box}Title`).textContent = `${t.name}, ${people(t.cleaning.people)}`;
      draw(box, (width) => {
        const height = innerWidth > 1000 ? 300 : 240;
        const { svg, box: b, y } = frame(width, height, niceTicks(top, 3), 40, `${t.name}: people who sent the task each day. Use the arrow keys to read each day.`, '', 40);
        const band = (b.right - b.left) / days;
        const w = Math.min(36, band * 0.7);
        const x = (d) => b.left + band * (d - 0.5);
        dayTicks(svg, days, x, height - 6, b.right - b.left);
        const glow = s('rect', { y: b.top, height: b.bottom - b.top, width: band, fill: 'var(--raised)', visibility: 'hidden' });
        svg.append(glow);
        // The deadline line sits at the end of its day, because the form closes at midnight.
        const end = b.left + band * t.deadlineDay;
        const label = flag(svg, `Deadline ${dateName(Date.parse(t.deadline))}`, 'var(--coral)', end, 6, b.bottom, 0, b.right - end);
        t.daily.forEach((n, i) => {
          if (!n) return;
          const l = x(i + 1) - w / 2;
          const r = Math.min(4, b.bottom - y(n));
          svg.append(s('path', { d: `M${l},${b.bottom}V${y(n) + r}Q${l},${y(n)} ${l + r},${y(n)}H${l + w - r}Q${l + w},${y(n)} ${l + w},${y(n) + r}V${b.bottom}Z`, fill: summerColour(id) }));
        });
        svg.append(...label);
        columns(svg, t.daily.length, (px) => Math.floor((px - b.left) / band), (i) => x(i + 1), (i, px, py) => {
          glow.setAttribute('x', b.left + band * i);
          glow.setAttribute('visibility', 'visible');
          kit.showTip(px, py, `Day ${i + 1} (${dateOf(id, i + 1)}${id === 'current' && i + 1 === t.today ? ', so far' : ''})`, [
            { colour: summerColour(id), value: people(t.daily[i]), label: 'sent it' },
            { value: String(firstDays(id, i + 1)), label: 'in total by then' },
          ]);
        }, () => glow.setAttribute('visibility', 'hidden'));
        return svg;
      });
    });
  }

  // A table with a bar beside each number. rows: [label, { last: [n, percent, words], current: ... }]
  function barTable(title, rows, most) {
    const cell = ([n, percent, words], id) => {
      const fill = h('span', { class: 'fill', colour: summerColour(id) });
      fill.style.width = `${Math.min(100, (percent / most) * 100)}%`;
      return h('td', { class: n ? '' : 'zero' }, h('div', {}, words, h('span', { class: 'track' }, n ? fill : '')));
    };
    return h('table', { class: 'bars' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, title), ...SUMMERS.map((id) => h('th', { scope: 'col' }, task[id].name)))),
      h('tbody', {}, ...rows.map(([label, values]) => h('tr', {}, h('th', { scope: 'row' }, label), ...SUMMERS.map((id) => cell(values[id], id))))));
  }

  // Of the people who signed up, how many did the task.
  function signUps() {
    const value = (id, n, total) => [n, total ? (n / total) * 100 : 0, h('span', {}, `${n} of ${total}`, h('small', {}, whole(n, total)))];
    const faculties = kit.labels('faculty').filter((f) => SUMMERS.some((id) => task[id].signUps.faculty[f]));
    const row = (label, get) => [label, Object.fromEntries(SUMMERS.map((id) => [id, value(id, get(task[id].done), get(task[id].signUps))]))];
    $('taskSignUps').replaceChildren(barTable('Faculty', [
      row('Everyone', (x) => x.people),
      ...faculties.map((f) => row(f, (x) => x.faculty[f])),
    ], 100));
  }

  const views = (field) => Object.fromEntries(SUMMERS.map((id) => [id, { people: task[id].cleaning.people, [field]: task[id][field] }]));

  // Biggest first, by last summer's numbers and then this summer's. Split in two columns so it fits on a laptop.
  function district() {
    const part = (id, d) => (task[id].cleaning.people ? (task[id].district[d] / task[id].cleaning.people) * 100 : 0);
    const used = kit.labels('district').filter((d) => SUMMERS.some((id) => task[id].district[d]))
      .sort((a, b) => task.last.district[b] - task.last.district[a] || task.current.district[b] - task.current.district[a]);
    // A summer with only a few answers has huge percentages, so it does not set the scale.
    const steady = SUMMERS.filter((id) => task[id].cleaning.people >= 20);
    const most = Math.max(1, ...used.flatMap((d) => steady.map((id) => part(id, d))));
    const rows = used.map((d) => [d, Object.fromEntries(SUMMERS.map((id) => {
      const n = task[id].district[d];
      return [id, [n, part(id, d), h('span', {}, String(n), h('small', {}, whole(n, task[id].cleaning.people)))]];
    }))]);
    const half = Math.ceil(rows.length / 2);
    $('taskDistrict').replaceChildren(...[rows.slice(0, half), rows.slice(half)].filter((r) => r.length).map((r) => barTable('District', r, most)));
  }

  function cleaning() {
    const row = (name, key, cls) => h('tr', { class: cls }, h('th', { scope: 'row' }, name), ...SUMMERS.map((id) => h('td', {}, String(task[id].cleaning[key]))));
    $('taskCleaning').replaceChildren(h('table', {},
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Step'), ...SUMMERS.map((id) => h('th', { scope: 'col' }, task[id].name)))),
      h('tbody', {}, row('Form rows', 'rows'), row('Tests removed', 'tests'), row('Repeats removed', 'repeats'), row('Real people', 'people', 'sum'), row('Of those, not in the sign ups', 'notSignedUp'))));
    const notes = task.needsChecking.map((n) => `${n.intake}, ${n.column.toLowerCase()}: ${people(n.people)} gave an answer we do not recognise. Counted as Other.`);
    SUMMERS.forEach((id) => {
      const n = task[id].unreadableDates;
      if (n) notes.push(`${task[id].name}: ${n} ${n === 1 ? 'row has' : 'rows have'} no date we can read. Not counted.`);
    });
    $('taskChecks').replaceChildren(h('h3', {}, 'Needs checking'), ...(notes.length ? notes : ['Nothing right now. Every answer was recognised.']).map((n) => h('p', {}, n)));
  }

  return {
    titles: {
      'task-progress': 'Tasks sent each day', 'task-signups': 'How many sign ups did the task', 'task-faculty': 'Faculty of people who sent it',
      'task-batch': 'Batch of people who sent it', 'task-district': 'Where they are from', 'task-cleaning': 'How the task rows were cleaned',
    },
    draw: {
      'task-progress': progress,
      'task-signups': signUps,
      'task-faculty': () => drawShare('faculty', views('faculty'), 'taskFaculty'),
      'task-batch': () => drawShare('batch', views('batch'), 'taskBatch'),
      'task-district': district,
      'task-cleaning': cleaning,
    },
    summary,
    use: (t) => { task = t; },
  };
};

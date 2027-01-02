(function () {
  'use strict';
  const HOUR = 60 * 60 * 1000;
  const DAYS_SHOWN = 25; // sign ups nearly stop after this, so the day graphs end here
  const TITLES = {
    growth: 'Total people by day', daily: 'New people per day', marketing: 'Marketing posts', faculty: 'Faculty', year: 'Year of study', facultyYear: 'Faculty by year',
    referral: 'How they heard about us', motivation: 'Why they want to join', hours: 'Time of day people sign up', cleaning: 'How the form rows were cleaned',
  };
  const TABS = Object.keys(TITLES);
  const isTask = (id) => id.startsWith('task-');
  const COLOURS = ['--c1', '--c2', '--c3', '--c4', '--c5'];
  const SUMMERS = ['last', 'current'];
  const MESSAGES = {
    not_connected: 'The page is online but not connected to Google yet. Add TOTALS_URL in the Vercel settings, then redeploy.',
    no_totals_yet: 'Google has not saved any totals yet. Run setup in the Apps Script project.',
    google_blocked: 'Google asked for a sign in instead of sending totals. The script needs to be open to anyone.',
    not_totals: 'Google sent something other than totals, so it was blocked.',
  };

  let data = null;
  let view = 'everyone';
  let tab = 'growth';
  const lastTab = { signups: 'growth', task: 'task-progress' }; // the tab each side was left on
  let loadedAt = 0;
  let picked = null; // the campaign opened on the growth graph: { id, i }
  const redraw = new Map();

  const $ = (id) => document.getElementById(id);
  const colour = (field, label) => (label === 'Other' ? 'var(--other)' : `var(${COLOURS[data.labels[field].indexOf(label)]})`);
  const summerColour = (id) => `var(--${id})`;
  const sum = (list) => list.reduce((a, b) => a + b, 0);
  const whole = (n, total) => { const p = total ? (n / total) * 100 : 0; return p > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`; };
  const people = (n) => `${n} ${n === 1 ? 'person' : 'people'}`;
  const share = (n, total) => (total ? `${Math.round((n / total) * 1000) / 10}%` : '0%');
  const hourName = (h) => `${h % 12 || 12} ${h % 24 < 12 ? 'am' : 'pm'}`;

  function node(ns, tag, attrs, kids) {
    const n = ns ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (k === 'colour') n.style.background = v;
      else if (k === 'fill' || k === 'stroke') n.style[k] = v;
      else if (v !== undefined && v !== false) n.setAttribute(k, v);
    });
    (kids || []).forEach((c) => n.append(c));
    return n;
  }
  const h = (tag, attrs, ...kids) => node(false, tag, attrs, kids);
  const s = (tag, attrs, ...kids) => node(true, tag, attrs, kids);

  // Tooltip
  const tip = $('tip');
  function showTip(x, y, title, rows) {
    tip.replaceChildren(h('p', {}, title), ...rows.map((r) => h('div', {},
      r.colour ? h('span', { class: 'key line', colour: r.colour }) : '', h('b', {}, r.value), h('i', {}, r.label))));
    tip.hidden = false;
    const box = tip.getBoundingClientRect();
    const left = x + 16 + box.width > innerWidth ? x - box.width - 16 : x + 16;
    const top = y + 16 + box.height > innerHeight ? y - box.height - 16 : y + 16;
    tip.style.transform = `translate(${Math.max(8, left)}px, ${Math.max(8, top)}px)`;
  }
  const hideTip = () => { tip.hidden = true; };

  // Draws now, and again whenever the space changes width.
  function draw(id, fn) {
    const box = $(id);
    const paint = () => { if (box.clientWidth) { hideTip(); box.replaceChildren(fn(box.clientWidth)); } };
    if (!redraw.has(id)) {
      let width = 0;
      new ResizeObserver(() => { if (box.clientWidth !== width) { width = box.clientWidth; redraw.get(id)(); } }).observe(box);
    }
    redraw.set(id, paint);
    paint();
  }

  // Mouse, touch and arrow keys for charts that run along columns.
  function columns(svg, count, at, centre, show, hide) {
    let i = -1;
    const go = (next, x, y) => {
      i = Math.max(0, Math.min(count - 1, next));
      const box = svg.getBoundingClientRect();
      show(i, x === undefined ? box.left + centre(i) : x, y === undefined ? box.top + 40 : y);
    };
    const leave = () => { hide(); hideTip(); };
    const move = (e) => go(at(e.clientX - svg.getBoundingClientRect().left), e.clientX, e.clientY);
    svg.addEventListener('pointermove', move);
    svg.addEventListener('pointerdown', move);
    svg.addEventListener('pointerleave', leave);
    svg.addEventListener('blur', leave);
    svg.addEventListener('focus', () => { if (svg.matches(':focus-visible')) go(count - 1); });
    svg.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!step) return;
      e.preventDefault();
      go(i + step);
    });
  }

  // A dashed line with a filled label, in that summer's colour.
  const ruler = document.createElement('canvas').getContext('2d');
  function flag(svg, words, colour, x, top, bottom, y, room, solid) {
    ruler.font = '900 14px Lato, "Segoe UI", sans-serif';
    const w = ruler.measureText(words).width + 20;
    const left = room > w ? x : x - w;
    svg.append(s('line', { x1: x, x2: x, y1: top, y2: bottom, stroke: colour, 'stroke-width': solid ? 2 : 3, 'stroke-dasharray': solid ? undefined : '7 5' }));
    // The caller adds the label after every line is drawn, so no line crosses it.
    return [
      s('rect', { x: left, y, width: w, height: 28, rx: 8, fill: colour }),
      s('text', { class: 'flag', x: left + 10, y: y + 19 }, words)];
  }
  // Phones only have room for the date. The legend says what each line is.
  const narrow = () => innerWidth <= 640;
  const meetupWords = (id) => (narrow() ? '' : `${data.intakes[id].name}'s meetup, `) + dateName(Date.parse(data.intakes[id].meetup));
  const posted = (id, day) => data.intakes[id].marketing.filter((p) => p.day === day);

  function niceTicks(max, wanted) {
    const rough = Math.max(1, max) / wanted;
    const p = 10 ** Math.floor(Math.log10(rough));
    const step = Math.max(1, [1, 2, 5, 10].map((m) => m * p).find((v) => v >= rough));
    const out = [];
    for (let v = 0; v < max + step; v += step) out.push(v);
    return out;
  }

  function frame(width, height, ticks, left, label, unit, top) {
    const box = { left, right: width - 8, top: top || 28, bottom: height - 24 };
    const max = ticks[ticks.length - 1];
    const y = (v) => box.bottom - (v / max) * (box.bottom - box.top);
    const svg = s('svg', { height, viewBox: `0 0 ${width} ${height}`, role: 'img', tabindex: 0, 'aria-label': label });
    ticks.forEach((t) => {
      svg.append(
        s('line', { x1: box.left, x2: box.right, y1: y(t), y2: y(t), stroke: t ? 'var(--grid)' : 'var(--axis)' }),
        s('text', { x: box.left - 8, y: y(t) + 4, 'text-anchor': 'end' }, t + (unit || '')));
    });
    return { svg, box, y };
  }

  function dayTicks(svg, days, x, y, room) {
    const step = [1, 2, 5, 10, 20].find((v) => (days / v) * 64 <= room) || 20;
    for (let d = 1; d <= days; d++) {
      if (d === 1 || (step === 1 ? true : d % step === 0 && d > step / 2 + 1)) {
        svg.append(s('text', { x: x(d), y, 'text-anchor': 'middle' }, d === 1 ? 'Day 1' : String(d)));
      }
    }
  }

  const dateName = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const dayTitle = (id, day) => dateName(Date.parse(data.intakes[id].day1) + (day - 1) * 86400000);
  const isToday = (id, day) => id === 'current' && day === data.today;
  const dailyOf = (id) => (view === 'same' ? data.intakes[id].daily.slice(0, data.completeDays) : data.intakes[id].daily);

  // Sections
  function drawSummary() {
    const cur = data.intakes.current;
    const last = data.intakes.last;
    const now = cur.views.same.people;
    const then = last.views.same.people;
    const gap = now - then;
    const today = data.today ? sum(cur.daily[data.today - 1] || []) : 0;
    const wait = cur.meetupDay - (data.today || 0);
    const countdown = wait > 1 ? `${wait} days to go` : wait === 1 ? 'Tomorrow' : wait === 0 ? 'Today' : 'Finished';
    const block = (cls, title, value, note) => h('dl', { class: cls }, h('dt', {}, title), h('dd', {}, value), h('dd', { class: 'note' }, note));
    if (isTask(tab)) { $('summary').replaceChildren(...task.summary(block)); return; }
    $('summary').replaceChildren(
      block('main', 'People so far this summer', String(cur.cleaning.people), data.today ? `${today} new today, day ${data.today}` : 'Not started yet'),
      block('sky', 'Last summer, same day', String(then), `by the end of day ${data.completeDays}`),
      block('teal', 'Difference', gap === 0 ? 'Level' : `${Math.abs(gap)} ${gap > 0 ? 'ahead' : 'behind'}`, `${now} against ${then}`),
      block('coral', "Last summer's final", String(last.cleaning.people), `over ${last.daily.length} days`),
      block('sun', 'Newbie meetup', dateName(Date.parse(cur.meetup)), data.today ? countdown : `Day ${cur.meetupDay}`));
  }

  function lineLegend(id, cls) {
    $(id).replaceChildren(...['current', 'last'].map((k) => h('span', {}, h('span', { class: `key ${cls}`, colour: summerColour(k) }), data.intakes[k].name)));
  }

  const postDay = (p) => (p.day < 1 ? 'before opening' : `day ${p.day}`);
  const postTime = (p) => new Date(`${p.at.replace(' ', 'T')}:00Z`).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'UTC' });

  const periodColour = (id, name) => (name === 'Open' ? summerColour(id) : name === 'Flash round' ? 'var(--coral)' : 'var(--axis)');
  // Where a time falls, counted in days: 1 is the middle of day 1.
  const dayAt = (id, at) => (Date.parse(`${at.replace(' ', 'T')}:00Z`) - Date.parse(data.intakes[id].day1)) / 86400000 + 0.5;

  // One bar for each summer, showing when registrations were open. Key dates sit beside or under the bars.
  function timeline(svg, days, x, box, top) {
    const wide = (words) => { ruler.font = '700 14px Lato, "Segoe UI", sans-serif'; return ruler.measureText(words).width; };
    const fit = (list, room) => list.find((w) => wide(w) <= room);
    const note = (words, at, y, side) => { if (words) svg.append(s('text', { class: 'date', x: at, y, 'text-anchor': side || 'start' }, words)); };
    const small = box.right - box.left < 400;
    ['current', 'last'].forEach((id, row) => {
      const y = top + row * 32;
      const { periods, meetup, meetupDay } = data.intakes[id];
      periods.forEach((p) => {
        const until = p.to ? dayAt(id, p.to) : id === 'current' ? data.today + 0.5 : Infinity;
        const a = Math.max(box.left, x(Math.max(0.5, dayAt(id, p.from))));
        const b = Math.min(box.right, x(Math.min(days + 0.5, until)));
        if (b - a < 2) return;
        svg.append(s('rect', { x: a + 1, y, width: b - a - 2, height: 24, rx: 6, fill: periodColour(id, p.name) }));
        const words = fit([`${p.name}, ${people(p.people)}`, p.name], b - a - 20);
        if (words) svg.append(s('text', { class: p.name.startsWith('Closed') ? 'flag light' : 'flag', x: a + 9, y: y + 17 }, words));
        if (p.name.startsWith('Closed')) {
          const date = dateName(Date.parse(p.from.slice(0, 10)));
          // A phone has room for the main closing date only, on its own line.
          if (small) {
            if (p.to) note(`Closed ${date}`, box.right, y + 60, 'end');
            return;
          }
          note(fit([`Closed ${date}`, date], b - a + (p.to ? 12 : 0)), a + 2, y + 42);
        }
      });
      if (meetupDay > days) return;
      const words = `Meetup ${dateName(Date.parse(meetup))}`;
      svg.append(s('circle', { cx: x(meetupDay), cy: y + 12, r: 6, fill: id === 'last' ? 'var(--dark-ink)' : summerColour(id) }));
      if (id === 'current') {
        const free = x(meetupDay) - 12 - x(data.today + 0.5) - 8;
        if (data.today >= meetupDay) return;
        if (wide(words) <= free) note(words, x(meetupDay) - 12, y + 17, 'end');
        else note(fit([words, dateName(Date.parse(meetup))], box.right - x(meetupDay) - 12), x(meetupDay) + 12, y + 17);
      } else note(words, x(meetupDay) + 4, y + 42, 'end');
    });
  }

  // How sign ups changed: the 24 hours after a post against the 24 hours before it.
  function effect(p) {
    if (p.after === undefined) return null;
    const change = p.after - p.before;
    return { change, words: change > 0 ? `Up ${change}` : change < 0 ? `Down ${-change}` : 'No change', cls: change > 0 ? 'up' : change < 0 ? 'down' : '' };
  }

  function beforeAfter(p, id) {
    const most = Math.max(1, p.before, p.after);
    const bar = (name, n, colour) => {
      const fill = h('span', { class: 'fill', colour });
      fill.style.width = `${(n / most) * 100}%`;
      return h('div', {}, h('span', {}, name), h('span', { class: 'track' }, fill), h('b', {}, String(n)));
    };
    return h('div', { class: 'compare' }, bar('24h before', p.before, 'var(--other)'), bar('24h after', p.after, summerColour(id)));
  }

  function pick(id, i) {
    picked = id ? { id, i } : null;
    if (tab !== 'growth') openTab('growth');
    else drawGrowth();
    if (picked && innerWidth <= 1000) $('post').scrollIntoView({ block: 'nearest' });
  }

  function drawPost() {
    const box = $('post');
    box.hidden = !picked;
    $('explore').classList.toggle('open', !!picked);
    if (!picked) return;
    const { id, i } = picked;
    const posts = data.intakes[id].marketing;
    const p = posts[i];
    const button = (name, to) => {
      const b = h('button', { type: 'button', disabled: !posts[to] }, name);
      b.addEventListener('click', () => { pick(id, to); box.querySelector(`button:nth-of-type(${to > i ? 2 : 1})`).focus(); });
      return b;
    };
    const close = h('button', { type: 'button' }, 'Close');
    close.addEventListener('click', () => { pick(null); $('tab-growth').focus(); });
    const picture = p.image ? h('img', { src: `posts/${p.image}`, alt: `Poster: ${p.title}` }) : '';
    if (picture) picture.addEventListener('error', () => picture.remove());
    box.style.borderColor = summerColour(id);
    box.replaceChildren(picture,
      h('h3', {}, p.title),
      h('p', { class: 'muted' }, `${postTime(p)}, ${postDay(p)}`),
      p.after === undefined
        ? h('p', { class: 'muted' }, 'Sign ups will show 24 hours after the post.')
        : h('div', {}, h('p', { class: `effect ${effect(p).cls}` }, effect(p).words), beforeAfter(p, id)),
      id === 'last' ? h('p', { class: 'muted' }, `Same day this summer: ${dayTitle('current', p.day)}`) : '',
      h('div', { class: 'steps' }, button('Previous', i - 1), button('Next', i + 1), close));
  }

  function drawGrowth() {
    const totals = {};
    SUMMERS.forEach((id) => { let t = 0; totals[id] = dailyOf(id).map((d) => (t += sum(d))); });
    const end = (id) => totals[id][totals[id].length - 1] || 0;
    const full = Math.max(1, totals.last.length, totals.current.length);
    const days = Math.min(full, DAYS_SHOWN);
    const lines = {};
    SUMMERS.forEach((id) => { lines[id] = totals[id].slice(0, days); });
    // Today is not over, so the line stops at the last full day. Hovering still shows today's count.
    const started = isToday('current', lines.current.length) && lines.current.length > 1;
    const drawn = { last: lines.last, current: started ? lines.current.slice(0, -1) : lines.current };
    $('meetupNote').textContent = view === 'same'
      ? 'Pick a circle to see that marketing post.'
      : `Pick a circle to see that marketing post. ${days < full ? `First ${days} days shown, last summer gained ${end('last') - lines.last[days - 1]} more after that.` : ''}`;
    lineLegend('growthLegend', 'line');
    $('growthLegend').append(h('span', {}, h('span', { class: 'key post' }), 'Marketing post'), h('span', {}, h('span', { class: 'key meet' }), 'Newbie meetup'), h('span', {}, h('span', { class: 'key', colour: 'var(--coral)' }), 'Flash round'));
    drawPost();
    draw('growth', (width) => {
      const small = width < 560;
      const FOOT = small ? 104 : 86;
      const height = small ? 330 : Math.max(320, Math.min(440, innerHeight - 600));
      const LANES = { current: 16, last: small ? 40 : 48 };
      const { svg, box, y } = frame(width, height, niceTicks(Math.max(end('last'), end('current')), 3), 40,
        `Total people by day. This summer ${end('current')}, last summer ${end('last')}. Use the arrow keys to read each day.`, '', small ? 72 : 92);
      svg.setAttribute('role', 'group');
      svg.setAttribute('height', height + FOOT);
      svg.setAttribute('viewBox', `0 0 ${width} ${height + FOOT}`);
      const gap = days === 1 ? 0 : (box.right - box.left - 24) / (days - 1);
      const x = (d) => (days === 1 ? (box.left + box.right) / 2 : box.left + 12 + (d - 1) * gap);
      dayTicks(svg, days, x, height - 6, box.right - box.left);

      [...new Set(SUMMERS.map((id) => data.intakes[id].meetupDay))].filter((d) => d <= days).forEach((d) => {
        svg.append(s('line', { x1: x(d), x2: x(d), y1: box.top, y2: height + 46, stroke: 'var(--muted)', 'stroke-width': 1.5, 'stroke-dasharray': '4 5' }));
      });
      timeline(svg, days, x, box, height + 8);
      const cross = s('line', { y1: box.top, y2: box.bottom, stroke: 'var(--ink)', 'stroke-width': 1.5, visibility: 'hidden' });
      svg.append(cross);

      const dots = {};
      SUMMERS.forEach((id) => {
        const pts = drawn[id];
        if (!pts.length) return;
        const path = pts.map((v, i) => `${i ? 'L' : 'M'}${x(i + 1)},${y(v)}`).join('');
        if (id === 'current') svg.append(s('path', { d: `${path}V${box.bottom}H${x(1)}Z`, fill: 'var(--current)', opacity: 0.16 }));
        svg.append(s('path', { d: path, fill: 'none', stroke: summerColour(id), 'stroke-width': id === 'current' ? 5 : 3, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
        const ex = x(pts.length);
        const tip = pts[pts.length - 1];
        const other = drawn[id === 'last' ? 'current' : 'last'];
        const above = tip >= (other[Math.min(pts.length, other.length) - 1] || 0);
        const cut = totals[id].length > lines[id].length;
        const words = id === 'last' && cut ? `, ${end(id)} in the end` : id === 'current' && (cut || started) ? `, ${end(id)} so far` : ` ${end(id)}`;
        const label = narrow() && words.endsWith('so far') ? `${end(id)} so far` : data.intakes[id].name + words;
        ruler.font = '900 16px Lato, "Segoe UI", sans-serif';
        const half = ruler.measureText(label).width / 2;
        const anchor = ex + half > width ? 'end' : ex - half < box.left ? 'start' : 'middle';
        if (!cut) svg.append(s('circle', { cx: ex, cy: y(tip), r: 8, fill: summerColour(id), stroke: 'var(--surface)', 'stroke-width': 3 }));
        svg.append(s('text', { class: 'strong', x: ex, y: y(tip) + (cut ? -16 : above ? -18 : 32), 'text-anchor': anchor }, label));
        dots[id] = s('circle', { r: 6, fill: summerColour(id), stroke: 'var(--surface)', 'stroke-width': 2, visibility: 'hidden' });
        svg.append(dots[id]);
      });

      // Campaign circles, one row for each summer.
      const r = Math.max(5, Math.min(13, gap * 0.46));
      const pins = [];
      ['current', 'last'].forEach((id) => {
        svg.append(s('line', { x1: box.left, x2: box.right, y1: LANES[id], y2: LANES[id], stroke: 'var(--grid)' }));
        data.intakes[id].marketing.forEach((p, i) => {
          if (p.day > days) return;
          const on = picked && picked.id === id && picked.i === i;
          const px = Math.max(r + 2, x(p.day));
          const g = s('g', { class: `pin${on ? ' on' : picked ? ' dim' : ''}`, tabindex: 0, role: 'button', 'aria-pressed': on ? 'true' : 'false', 'aria-label': `${data.intakes[id].name}, ${dateName(Date.parse(p.at.slice(0, 10)))}: ${p.title}` });
          if (on) {
            const v = p.day < 1 ? 0 : lines[id][Math.min(p.day, lines[id].length) - 1] || 0;
            g.append(s('line', { x1: px, x2: px, y1: LANES[id], y2: y(v), stroke: 'var(--ink)', 'stroke-width': 2 }),
              s('circle', { cx: px, cy: y(v), r: 7, fill: 'var(--ink)', stroke: 'var(--surface)', 'stroke-width': 3 }));
          }
          g.append(s('circle', { cx: px, cy: LANES[id], r: on ? r + 3 : r, fill: on ? 'var(--ink)' : summerColour(id) }));
          if (r > 9) g.append(s('text', { class: 'flag', x: px, y: LANES[id] + 5, 'text-anchor': 'middle' }, String(i + 1)));
          g.addEventListener('keydown', (e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            pick(id, i);
          });
          pins.push({ id, i, px, py: LANES[id] });
          svg.append(g);
        });
      });
      // Taps pick the nearest circle, so small ones on a phone are still easy to hit.
      const nearest = (e) => {
        const b = svg.getBoundingClientRect();
        const mx = e.clientX - b.left;
        const my = e.clientY - b.top;
        if (my > LANES.last + 20) return null;
        const near = pins.map((p) => ({ p, d: Math.hypot(p.px - mx, (p.py - my) * 1.5) })).sort((a, c) => a.d - c.d)[0];
        return near && near.d < 24 ? near.p : null;
      };
      svg.addEventListener('click', (e) => { const p = nearest(e); if (p) pick(p.id, p.i); });
      svg.addEventListener('pointermove', (e) => { svg.style.cursor = nearest(e) ? 'pointer' : ''; });

      const hide = () => { cross.setAttribute('visibility', 'hidden'); Object.values(dots).forEach((d) => d.setAttribute('visibility', 'hidden')); };
      columns(svg, days, (px) => (days === 1 ? 0 : Math.round((px - box.left - 12) / gap)), (i) => x(i + 1), (i, px, py) => {
        hide();
        cross.setAttribute('x1', x(i + 1)); cross.setAttribute('x2', x(i + 1)); cross.setAttribute('visibility', 'visible');
        const rows = ['current', 'last'].filter((id) => i < lines[id].length).map((id) => {
          dots[id].setAttribute('cx', x(i + 1)); dots[id].setAttribute('cy', y(lines[id][i])); dots[id].setAttribute('visibility', 'visible');
          return { colour: summerColour(id), value: String(lines[id][i]), label: `${data.intakes[id].name}, ${dayTitle(id, i + 1)}${isToday(id, i + 1) ? ' so far' : ''}` };
        });
        if (rows.length === 2 && !isToday('current', i + 1)) {
          const gap = lines.current[i] - lines.last[i];
          rows.push({ value: gap ? `${Math.abs(gap)} ${gap > 0 ? 'ahead' : 'behind'}` : 'Level', label: gap > 0 ? 'of last summer' : gap < 0 ? 'last summer' : 'with last summer' });
        }
        ['current', 'last'].forEach((id) => posted(id, i + 1).forEach((p) => rows.push({ colour: summerColour(id), value: p.title, label: effect(p) ? effect(p).words.toLowerCase() : '' })));
        showTip(px, py, `Day ${i + 1}${SUMMERS.some((id) => data.intakes[id].meetupDay === i + 1) ? ', newbie meetup' : ''}`, rows);
      }, hide);
      return svg;
    });
  }

  function drawDaily() {
    const groups = data.labels.referral;
    $('dailyLegend').replaceChildren(...groups.map((g) => h('span', {}, h('span', { class: 'key', colour: colour('referral', g) }), g)));
    const top = Math.max(1, ...SUMMERS.flatMap((id) => dailyOf(id).map(sum)));
    [['current', 'dailyCurrent'], ['last', 'dailyLast']].forEach(([id, box]) => {
      const every = dailyOf(id);
      const days = every.slice(0, DAYS_SHOWN);
      const shown = view === 'same' ? Math.max(1, days.length) : Math.max(data.intakes[id].meetupDay, days.length);
      $(`${box}Title`).textContent = `${data.intakes[id].name}, ${people(sum(every.map(sum)))}${every.length > days.length ? `, first ${DAYS_SHOWN} days shown` : ''}`;
      draw(box, (width) => {
        const height = innerWidth > 1000 ? 280 : 220;
        const { svg, box: b, y } = frame(width, height, niceTicks(top, 3), 32, `${data.intakes[id].name}: new people per day by referral. Use the arrow keys to read each day.`);
        const band = (b.right - b.left) / shown;
        const w = Math.max(2, Math.min(28, band * 0.7));
        const x = (d) => b.left + band * (d - 0.5);
        dayTicks(svg, shown, x, height - 6, b.right - b.left);
        const glow = s('rect', { y: b.top, height: b.bottom - b.top, width: band, fill: 'var(--raised)', visibility: 'hidden' });
        svg.append(glow);
        const meet = data.intakes[id].meetupDay;
        if (meet <= shown) {
          svg.append(...flag(svg, meetupWords(id), summerColour(id), x(meet), 6, b.bottom, 0, b.right - x(meet)));
        }
        days.forEach((counts, i) => {
          let base = 0;
          const lastUsed = counts.reduce((m, n, j) => (n ? j : m), -1);
          counts.forEach((n, j) => {
            if (!n) return;
            const y1 = y(base);
            const y0 = y(base + n);
            base += n;
            const gap = j === lastUsed ? 0 : Math.min(w > 8 ? 2 : 1, (y1 - y0) / 3);
            const t = y0 + gap;
            const r = j === lastUsed ? Math.min(4, w / 2, y1 - t) : 0;
            const l = x(i + 1) - w / 2;
            svg.append(s('path', { d: `M${l},${y1}V${t + r}Q${l},${t} ${l + r},${t}H${l + w - r}Q${l + w},${t} ${l + w},${t + r}V${y1}Z`, fill: colour('referral', groups[j]) }));
          });
        });
        const hide = () => glow.setAttribute('visibility', 'hidden');
        if (days.length) {
          columns(svg, days.length, (px) => Math.floor((px - b.left) / band), (i) => x(i + 1), (i, px, py) => {
            glow.setAttribute('x', b.left + band * i); glow.setAttribute('visibility', 'visible');
            const total = sum(days[i]);
            const early = id === 'last' && i === 0 ? ' and earlier' : '';
            showTip(px, py, `Day ${i + 1} (${dayTitle(id, i + 1)}${early}${isToday(id, i + 1) ? ', so far' : ''}): ${people(total)}`,
              groups.map((g, j) => ({ colour: colour('referral', g), value: `${days[i][j]} (${share(days[i][j], total)})`, label: g })).filter((r, j) => days[i][j]).concat(posted(id, i + 1).map((p) => ({ value: p.title, label: 'posted' }))));
          }, hide);
        }
        return svg;
      });
    });
  }

  function drawMarketing() {
    $('posts').replaceChildren(...['current', 'last'].map((id) => {
      const posts = data.intakes[id].marketing;
      const rows = posts.map((p, i) => {
        const open = h('button', { type: 'button', class: 'open' }, p.title);
        const r = h('tr', {},
          h('td', { class: 'num' }, h('span', { colour: summerColour(id) }, String(i + 1))),
          h('th', { scope: 'row' }, open, h('small', {}, `${postTime(p)}, ${postDay(p)}`)),
          h('td', {}, effect(p) ? h('span', { class: `effect ${effect(p).cls}` }, effect(p).words) : 'Not yet', effect(p) ? h('small', {}, `${p.before} to ${p.after}`) : ''));
        r.addEventListener('click', () => pick(id, i));
        return r;
      });
      const table = h('table', { class: 'posts' }, h('caption', {}, data.intakes[id].name),
        h('thead', { class: 'hidden' }, h('tr', {}, h('th', { scope: 'col' }, 'Number'), h('th', { scope: 'col' }, 'Post'), h('th', { scope: 'col' }, 'Change in sign ups'))),
        h('tbody', {}, ...rows));
      return h('div', {}, table, id === 'current' ? drawPeriods() : '');
    }));
  }

  // When last summer was open or closed, and how many people joined in each part.
  function drawPeriods() {
    return h('table', { class: 'periods' }, h('caption', {}, 'How last summer opened and closed'),
      h('thead', { class: 'hidden' }, h('tr', {}, h('th', { scope: 'col' }, 'Period'), h('th', { scope: 'col' }, 'People'))),
      h('tbody', {}, ...data.intakes.last.periods.map((p) => h('tr', {},
        h('th', { scope: 'row' }, h('span', { class: 'name' }, h('span', { class: 'key', colour: periodColour('last', p.name) }), p.name),
          h('small', {}, p.name === 'Before opening' ? `Until ${postTime({ at: p.to })}` : p.to ? `${postTime({ at: p.from })} to ${postTime({ at: p.to })}` : `From ${postTime({ at: p.from })}`)),
        h('td', {}, String(p.people))))));
  }

  function arc(from, to) {
    const R = 96;
    const r = 60;
    const p = (a, q) => `${100 + q * Math.sin(a * 2 * Math.PI)},${100 - q * Math.cos(a * 2 * Math.PI)}`;
    if (to - from > 0.9999) {
      const ring = (q, dir) => `M100,${100 - q}A${q},${q} 0 1 ${dir} 100,${100 + q}A${q},${q} 0 1 ${dir} 100,${100 - q}Z`;
      return ring(R, 1) + ring(r, 0);
    }
    const big = to - from > 0.5 ? 1 : 0;
    return `M${p(from, R)}A${R},${R} 0 ${big} 1 ${p(to, R)}L${p(to, r)}A${r},${r} 0 ${big} 0 ${p(from, r)}Z`;
  }

  // views: the numbers for each summer. box: where the donuts go. The newbie task passes its own.
  function drawShare(field, views, box) {
      const title = TITLES[tab];
      const labels = data.labels[field].filter((l) => SUMMERS.some((id) => views[id][field][l]));
      const slices = [];
      const rows = {};
      const light = (label) => {
        slices.forEach((x) => x.el.classList.toggle('dim', label !== null && x.label !== label));
        Object.entries(rows).forEach(([l, r]) => r.classList.toggle('on', l === label));
      };
      const off = () => { light(null); hideTip(); };

      const donuts = SUMMERS.map((id) => {
        const v = views[id];
        const svg = s('svg', { viewBox: '0 0 200 200', role: 'img', 'aria-label': `${title}, ${data.intakes[id].name}, ${people(v.people)}. The table below has every number.` });
        if (!v.people) svg.append(s('circle', { cx: 100, cy: 100, r: 78, fill: 'none', stroke: 'var(--grid)', 'stroke-width': 36 }));
        let at = 0;
        labels.forEach((label) => {
          const n = v[field][label];
          if (!n) return;
          const el = s('path', { class: 'slice', d: arc(at, at + n / v.people), fill: colour(field, label) });
          at += n / v.people;
          const on = (e) => {
            light(label);
            showTip(e.clientX, e.clientY, label, ['last', 'current'].map((k) => ({
              value: `${views[k][field][label]} (${share(views[k][field][label], views[k].people)})`, label: data.intakes[k].name,
            })));
          };
          el.addEventListener('pointermove', on);
          el.addEventListener('pointerdown', on);
          el.addEventListener('pointerleave', off);
          slices.push({ el, label });
          svg.append(el);
        });
        svg.append(s('text', { class: 'total', x: 100, y: 110, 'text-anchor': 'middle' }, String(v.people)),
          s('text', { class: 'unit', x: 100, y: 132, 'text-anchor': 'middle' }, v.people === 1 ? 'person' : 'people'));
        return h('figure', {}, svg, h('figcaption', {}, data.intakes[id].name));
      });

      const body = labels.map((label) => {
        const r = h('tr', { tabindex: 0 },
          h('th', { scope: 'row' }, h('span', { class: 'name' }, h('span', { class: 'key', colour: colour(field, label) }), field === 'year' && label !== 'Other' ? `${label} year` : label)),
          ...SUMMERS.map((id) => h('td', {}, String(views[id][field][label]), h('small', {}, whole(views[id][field][label], views[id].people)))));
        r.addEventListener('pointerenter', () => light(label));
        r.addEventListener('pointerleave', off);
        r.addEventListener('focus', () => light(label));
        r.addEventListener('blur', off);
        rows[label] = r;
        return r;
      });
      $(box || `share-${field}`).replaceChildren(h('div', { class: 'donuts' }, ...donuts),
        h('table', { class: 'shares' },
          h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, h('span', { class: 'hidden' }, title)), ...SUMMERS.map((id) => h('th', { scope: 'col' }, data.intakes[id].name)))),
          h('tbody', {}, ...body)));
  }

  function drawFacultyYear() {
    const used = (list, get) => list.filter((l) => SUMMERS.some((id) => get(data.intakes[id].views[view])[l]));
    const years = used(data.labels.year, (v) => v.year);
    const faculties = used(data.labels.faculty, (v) => v.faculty);
    const cell = (n) => h('td', { class: n ? '' : 'zero' }, String(n));
    $('facultyYear').replaceChildren(...SUMMERS.map((id) => {
      const v = data.intakes[id].views[view];
      return h('div', { class: 'scroll' }, h('table', {},
        h('caption', {}, data.intakes[id].name),
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Faculty'), ...years.map((y) => h('th', { scope: 'col' }, y)), h('th', { scope: 'col' }, 'Total'))),
        h('tbody', {}, ...faculties.map((f) => h('tr', {}, h('th', { scope: 'row' }, f), ...years.map((y) => cell(v.facultyYear[f][y])), cell(v.faculty[f])))),
        h('tfoot', {}, h('tr', {}, h('th', { scope: 'row' }, 'Total'), ...years.map((y) => cell(v.year[y])), cell(v.people)))));
    }));
  }

  function drawHours() {
    lineLegend('hoursLegend', '');
    const part = (id, i) => { const v = data.intakes[id].views[view]; return v.people ? (v.hours[i] / v.people) * 100 : 0; };
    const top = Math.max(1, ...SUMMERS.flatMap((id) => data.intakes[id].views[view].hours.map((_, i) => part(id, i))));
    draw('hours', (width) => {
      const height = 240;
      const { svg, box: b, y } = frame(width, height, niceTicks(top, 3), 44, 'Share of people by hour of the day. Use the arrow keys to read each hour.', '%');
      const band = (b.right - b.left) / 24;
      const w = Math.min(14, (band - 4) / 2);
      const x = (i) => b.left + band * (i + 0.5);
      const step = band * 3 > 80 ? 3 : 6;
      for (let i = 0; i < 24; i += step) svg.append(s('text', { x: x(i), y: height - 6, 'text-anchor': 'middle' }, hourName(i)));
      const glow = s('rect', { y: b.top, height: b.bottom - b.top, width: band, fill: 'var(--raised)', visibility: 'hidden' });
      svg.append(glow);
      for (let i = 0; i < 24; i++) {
        SUMMERS.forEach((id, k) => {
          const t = y(part(id, i));
          const size = b.bottom - t;
          if (!size) return;
          const l = x(i) + (k ? 1 : -1 - w);
          const r = Math.min(4, w / 2, size);
          svg.append(s('path', { d: `M${l},${b.bottom}V${t + r}Q${l},${t} ${l + r},${t}H${l + w - r}Q${l + w},${t} ${l + w},${t + r}V${b.bottom}Z`, fill: summerColour(id) }));
        });
      }
      columns(svg, 24, (px) => Math.floor((px - b.left) / band), x, (i, px, py) => {
        glow.setAttribute('x', b.left + band * i); glow.setAttribute('visibility', 'visible');
        showTip(px, py, `${hourName(i)} to ${hourName(i + 1)}`, ['current', 'last'].map((id) => {
          const v = data.intakes[id].views[view];
          return { colour: summerColour(id), value: `${v.hours[i]} (${share(v.hours[i], v.people)})`, label: data.intakes[id].name };
        }));
      }, () => glow.setAttribute('visibility', 'hidden'));
      return svg;
    });
  }

  function drawCleaning() {
    const c = (id) => data.intakes[id].cleaning;
    const row = (name, key, cls) => h('tr', { class: cls }, h('th', { scope: 'row' }, name), ...SUMMERS.map((id) => h('td', {}, String(c(id)[key]))));
    $('cleaning').replaceChildren(h('table', {},
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Step'), ...SUMMERS.map((id) => h('th', { scope: 'col' }, data.intakes[id].name)))),
      h('tbody', {}, row('Form rows', 'rows'), row('Repeats removed', 'repeats'), row('Tests removed', 'tests'), row('Other entity removed', 'otherEntity'), row('Real people', 'people', 'sum'))));
    const notes = data.needsChecking.map((n) => `${n.intake}, ${n.column.toLowerCase()}: ${people(n.people)} gave an answer we do not recognise. Counted as Other.`);
    if (data.unreadableDates) notes.push(`${data.unreadableDates} form ${data.unreadableDates === 1 ? 'row has a date' : 'rows have dates'} we cannot read. Not counted.`);
    $('checks').replaceChildren(h('h3', {}, 'Needs checking'), ...(notes.length ? notes : ['Nothing right now. Every answer was recognised.']).map((n) => h('p', {}, n)));
  }

  const signUpViews = () => Object.fromEntries(SUMMERS.map((id) => [id, data.intakes[id].views[view]]));
  const DRAW = {
    growth: drawGrowth,
    daily: drawDaily,
    marketing: drawMarketing,
    faculty: () => drawShare('faculty', signUpViews()),
    year: () => drawShare('year', signUpViews()),
    facultyYear: drawFacultyYear,
    referral: () => drawShare('referral', signUpViews()),
    motivation: () => drawShare('motivation', signUpViews()),
    hours: drawHours,
    cleaning: drawCleaning,
  };

  // Adds the newbie task tabs from task.js.
  const task = window.taskView({
    $, h, s, sum, share, whole, people, dateName, summerColour, draw, frame, niceTicks, dayTicks, columns, flag, drawShare, showTip,
    labels: (field) => data.labels[field],
  });
  Object.assign(TITLES, task.titles);
  Object.assign(DRAW, task.draw);
  const TASK_TABS = Object.keys(task.titles);
  if (Object.hasOwn(TITLES, location.hash.slice(1))) tab = location.hash.slice(1);

  function drawTab() {
    hideTip();
    const side = isTask(tab) ? 'task' : 'signups';
    lastTab[side] = tab;
    ['signups', 'task'].forEach((m) => {
      $(`tabs-${m}`).hidden = m !== side;
      $(`mode-${m}`).setAttribute('aria-pressed', m === side);
    });
    [...TABS, ...TASK_TABS].forEach((id) => {
      const on = id === tab;
      $(`tab-${id}`).setAttribute('aria-selected', on);
      $(`tab-${id}`).tabIndex = on ? 0 : -1;
      $(`panel-${id}`).hidden = !on;
    });
    $('title').textContent = TITLES[tab];
    const fixed = tab === 'cleaning' || tab === 'marketing' || isTask(tab);
    $('switch').hidden = fixed;
    $('viewNote').hidden = fixed || view === 'everyone';
    $('viewNote').textContent = `Both summers up to the end of day ${data.completeDays}`;
    DRAW[tab]();
    const strip = $(`tabs-${side}`);
    const b = $(`tab-${tab}`);
    strip.scrollLeft = b.offsetLeft - strip.offsetLeft - (strip.clientWidth - b.offsetWidth) / 2;
  }

  function openTab(id) {
    tab = id;
    history.replaceState(null, '', `#${id}`);
    if (data) drawTab();
  }

  function drawAll() {
    $('skeleton').hidden = true;
    $('content').hidden = false;
    // No task numbers yet: show only the sign ups, with no switch.
    $('modes').hidden = !data.task;
    if (data.task) task.use(data.task);
    else if (isTask(tab)) tab = 'growth';
    drawSummary(); drawTab();
  }

  function say(text) {
    $('message').textContent = text || '';
    $('message').hidden = !text;
  }

  function showUpdated() {
    const at = new Date(data.updatedAt);
    $('updated').textContent = `Last updated ${at.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Colombo' })}`;
    const old = (time) => Date.now() - new Date(time) > 2.5 * HOUR;
    say(old(at) ? 'These totals are more than two hours old. The hourly update may have stopped.'
      : data.task && old(data.task.updatedAt) ? 'The newbie task numbers are more than two hours old. The script may not be able to open the task sheets.' : '');
  }

  async function load() {
    const button = $('refresh');
    button.disabled = true;
    button.textContent = 'Refreshing';
    $('page').classList.add('loading');
    $('page').setAttribute('aria-busy', 'true');
    try {
      const res = await fetch('/api/totals', { cache: 'no-store' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      data = body;
      loadedAt = Date.now();
      drawAll();
      showUpdated();
    } catch (err) {
      $('skeleton').hidden = true;
      if (!data) $('updated').textContent = 'No totals yet';
      say(`${MESSAGES[err.message] || 'Could not reach the totals. Check your connection and press Refresh.'}${data ? ' Showing the last totals loaded.' : ''}`);
    } finally {
      button.disabled = false;
      button.textContent = 'Refresh';
      $('page').classList.remove('loading');
      $('page').setAttribute('aria-busy', 'false');
    }
  }

  $('refresh').addEventListener('click', load);
  document.querySelectorAll('input[name=view]').forEach((i) => i.addEventListener('change', () => { view = i.value; if (data) drawTab(); }));
  Object.entries(lastTab).forEach(([side]) => $(`mode-${side}`).addEventListener('click', () => { openTab(lastTab[side]); drawSummary(); }));
  [TABS, TASK_TABS].forEach((list) => list.forEach((id, i) => {
    $(`tab-${id}`).addEventListener('click', () => openTab(id));
    $(`tab-${id}`).addEventListener('keydown', (e) => {
      const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: list.length - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      const next = list[(to + list.length) % list.length];
      openTab(next);
      $(`tab-${next}`).focus();
    });
  }));
  view = document.querySelector('input[name=view]:checked').value;
  addEventListener('scroll', hideTip, { passive: true });
  setInterval(load, HOUR);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - loadedAt > HOUR) load(); });
  load();
})();

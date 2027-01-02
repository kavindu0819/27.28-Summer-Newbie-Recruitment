// Everything you may need to change lives here.
const SETTINGS = {
  tabName: 'MemberLeads-2026',
  timeZone: 'Asia/Colombo',
  entity: 'CS',

  // Dates are inclusive. end: null means the intake is still open.
  // Sign ups between start and day1 count as day 1.
  // day1 is the day recruitment opened. meetup is the newbie meetup.
  intakes: {
    last: { name: 'Last summer', start: '2025-12-01', end: '2026-02-28', day1: '2025-12-26', meetup: '2026-01-12' },
    current: { name: 'This summer', start: '2026-12-20', end: null, day1: '2026-12-20', meetup: '2027-01-06' },
  },

  // Marketing posts, with the time each one went out. Titles are public, so no names.
  // image is a file in public/posts. Leave it out if there is no picture.
  marketing: {
    last: [
      { at: '2025-12-26 19:32', title: 'Recruitment opens', image: 'last-01.jpg' },
      { at: '2025-12-31 21:10', title: 'I started from scratch', image: 'last-02.jpg' },
      { at: '2026-01-03 21:00', title: 'Connections that turn into opportunities', image: 'last-03.jpg' },
      { at: '2026-01-04 10:30', title: 'Build skills that matter', image: 'last-04.jpg' },
      { at: '2026-01-06 10:03', title: 'CS Open Days', image: 'last-05.jpg' },
      { at: '2026-01-08 18:32', title: 'Make memories while you grow', image: 'last-06.jpg' },
      { at: '2026-01-09 19:02', title: 'Dreams that cross borders', image: 'last-07.jpg' },
      { at: '2026-01-10 21:31', title: '2 days more', image: 'last-08.jpg' },
      { at: '2026-01-11 19:10', title: '1 day more', image: 'last-09.jpg' },
      { at: '2026-01-12 21:01', title: '3 hours more', image: 'last-10.jpg' },
      { at: '2026-01-13 00:10', title: 'Registrations closed', image: 'last-11.jpg' },
      { at: '2026-01-16 12:56', title: 'Flash round opens', image: 'last-12.jpg' },
      { at: '2026-01-17 00:10', title: 'Flash round closed', image: 'last-13.jpg' },
    ],
    current: [
      { at: '2026-12-20 21:25', title: 'Recruitment opens', image: 'current-02.jpg' },
      { at: '2026-12-22 21:31', title: 'The best memories', image: 'current-03.jpg' },
      { at: '2026-12-26 21:28', title: 'A community where I belonged', image: 'current-04.jpg' },
      { at: '2026-12-27 20:30', title: 'My first year self', image: 'current-05.jpg' },
    ],
  },

  // When registrations opened and closed, from the times on the posts. to: null means still going.
  periods: {
    last: [
      { name: 'Before opening', from: '2025-12-01 00:00', to: '2025-12-26 19:32' },
      { name: 'Open', from: '2025-12-26 19:32', to: '2026-01-13 00:10' },
      { name: 'Closed', from: '2026-01-13 00:10', to: '2026-01-16 12:56' },
      { name: 'Flash round', from: '2026-01-16 12:56', to: '2026-01-17 00:10' },
      { name: 'Closed again', from: '2026-01-17 00:10', to: null },
    ],
    current: [
      { name: 'Open', from: '2026-12-20 21:25', to: null },
    ],
  },

  // The newbie task forms. Their sheet IDs are private, so they live in SheetId.js.
  // opened is day 1 on the chart. Rows before countFrom are our own tests.
  task: {
    last: { tabName: 'Form Responses 1', opened: '2026-01-14', deadline: '2026-01-20' },
    current: { tabName: 'Sheet1', opened: '2027-01-01', deadline: '2027-01-08', countFrom: '2027-01-01 22:00:00' },
    // How each question starts in row 1 of the task sheets.
    headings: {
      TIMESTAMP: ['Timestamp', 'Submitted at'],
      EMAIL: ['Email'],
      NAME: ["What's your name"],
      PHONE: ['Your contact number'],
      FACULTY: ['Faculty of study'],
      BATCH: ['Batch'],
      DISTRICT: ['What district'],
    },
  },

  // Batch answers that mean 1st year.
  firstYearBatches: ['25', '2025'],

  // Known totals, used by checkNumbers() to prove the cleaning still works.
  expected: {
    upTo: '2026-12-28 00:39:40',
    firstDays: 8,
    last: {
      rows: 913, repeats: 335, tests: 32, otherEntity: 1, people: 545, firstDays: 110,
      faculty: { Engineering: 317, IT: 93, Business: 72, Architecture: 63 },
      year: { '1st': 494, '2nd': 38, '3rd': 13 },
      referral: { Friend: 311, 'Uni session': 145, 'Social media': 51, Event: 4, Other: 34 },
    },
    current: {
      rows: 208, repeats: 19, tests: 0, otherEntity: 0, people: 189, firstDays: 188,
      faculty: { Engineering: 87, IT: 45, Architecture: 31, Business: 25, Medicine: 1 },
      year: { '1st': 135, '2nd': 45, '3rd': 4, Other: 5 },
      referral: { Friend: 99, Event: 69, 'Social media': 12, Other: 9 },
    },
  },
};

if (typeof module !== 'undefined') module.exports = SETTINGS;

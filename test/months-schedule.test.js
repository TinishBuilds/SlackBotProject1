const test = require('node:test');
const assert = require('node:assert/strict');
const { addMonths, monthsBetween, monthLabel, monthOfDate } = require('../src/selection/months');
const { isFirstWorkday, isReminderDay, isWorkday, daysBetween, tokyoToday } = require('../src/selection/schedule');

test('month maths across year ends', () => {
  assert.equal(addMonths('2027-01', -1), '2026-12');
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(addMonths('2027-03', -12), '2026-03');
  assert.equal(monthsBetween('2026-05', '2027-01'), 8);
  assert.equal(monthLabel('2027-01'), 'January 2027');
  assert.equal(monthOfDate('2026-12-03'), '2026-12');
  assert.equal(monthOfDate(null), null);
  assert.throws(() => addMonths('2027-13', 1));
});

const d = (s) => new Date(`${s}T00:00:00Z`);

test('first workday skips weekends, Japanese holidays and year-end days off', () => {
  // 1 Feb 2027 is a Monday.
  assert.equal(isFirstWorkday(d('2027-02-01')), true);
  assert.equal(isFirstWorkday(d('2027-02-02')), false);
  // 1 May 2027 is a Saturday, 3-5 May are Golden Week holidays, so it is Thursday 6 May.
  assert.equal(isFirstWorkday(d('2027-05-03')), false);
  assert.equal(isFirstWorkday(d('2027-05-06')), true);
  // 1-3 Jan are days off, so January 2027 starts on Monday 4 Jan.
  assert.equal(isFirstWorkday(d('2027-01-04')), true);
  // Extra days off can be changed.
  assert.equal(isFirstWorkday(d('2027-01-01'), []), false); // still New Year's Day (public holiday)
});

test('reminder day is the 10th, or the next workday', () => {
  // 10 Jan 2027 is a Sunday and 11 Jan is Coming of Age Day.
  assert.equal(isReminderDay(d('2027-01-11')), false);
  assert.equal(isReminderDay(d('2027-01-12')), true);
  // 10 Feb 2027 is a Wednesday.
  assert.equal(isReminderDay(d('2027-02-10')), true);
  assert.equal(isReminderDay(d('2027-02-15'), 15), true);
});

test('workdays and day counts', () => {
  assert.equal(isWorkday(d('2027-02-11')), false); // National Foundation Day
  assert.equal(isWorkday(d('2027-02-12')), true);
  assert.equal(isWorkday(d('2026-12-29')), false); // year-end day off
  assert.equal(daysBetween('2027-01-04', '2027-01-11'), 7);
});

test("Tokyo date is used, not the server's", () => {
  // 31 Dec 2026 20:00 UTC is already 1 Jan 2027 in Tokyo.
  assert.equal(tokyoToday(new Date('2026-12-31T20:00:00Z')).month, '2027-01');
});

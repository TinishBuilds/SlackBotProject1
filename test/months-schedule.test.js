const test = require('node:test');
const assert = require('node:assert/strict');
const { addMonths, monthsBetween, monthLabel, monthOfDate } = require('../src/selection/months');
const { isFirstWorkday, tokyoToday } = require('../src/selection/schedule');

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

test('first workday of the month skips weekends', () => {
  const d = (s) => new Date(`${s}T00:00:00Z`);
  // 1 May 2027 is a Saturday, so the first workday is Monday 3 May.
  assert.equal(isFirstWorkday(d('2027-05-01')), false);
  assert.equal(isFirstWorkday(d('2027-05-03')), true);
  assert.equal(isFirstWorkday(d('2027-05-04')), false);
  // 1 February 2027 is a Monday.
  assert.equal(isFirstWorkday(d('2027-02-01')), true);
});

test("Tokyo date is used, not the server's", () => {
  // 31 Dec 2026 20:00 UTC is already 1 Jan 2027 in Tokyo.
  assert.equal(tokyoToday(new Date('2026-12-31T20:00:00Z')).month, '2027-01');
});

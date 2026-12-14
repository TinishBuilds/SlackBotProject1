// When should things happen? Pure functions, tested in test/months-schedule.test.js.
// Dates are calendar dates stored as UTC midnight, so the server's time zone never matters.

const { holidays } = require('@holiday-jp/holiday_jp');

// Common company days off at year end. Can be changed in settings (extraDaysOff).
const DEFAULT_EXTRA_DAYS_OFF = ['12-29', '12-30', '12-31', '01-02', '01-03'];

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function dateOf(year, monthIndex, day) {
  return new Date(Date.UTC(year, monthIndex, day));
}

function addDays(date, n) {
  return new Date(date.getTime() + n * 86400000);
}

// Monday to Friday, not a Japanese public holiday, not an extra day off.
function isWorkday(date, extraDaysOff = DEFAULT_EXTRA_DAYS_OFF) {
  const day = date.getUTCDay();
  if (day === 0 || day === 6) return false;
  const iso = isoDate(date);
  if (holidays[iso]) return false;
  if (extraDaysOff.includes(iso.slice(5))) return false;
  return true;
}

// First workday on or after a given day of the same month.
function firstWorkdayFrom(year, monthIndex, fromDay, extraDaysOff) {
  for (let d = fromDay; d <= 31; d += 1) {
    const date = dateOf(year, monthIndex, d);
    if (date.getUTCMonth() !== monthIndex) break;
    if (isWorkday(date, extraDaysOff)) return date;
  }
  return null;
}

// True on the first workday of the month: the day the monthly suggestion goes out.
function isFirstWorkday(date, extraDaysOff) {
  const first = firstWorkdayFrom(date.getUTCFullYear(), date.getUTCMonth(), 1, extraDaysOff);
  return !!first && isoDate(first) === isoDate(date);
}

// True on the reminder day: the 10th, or the next workday if the 10th is a day off.
function isReminderDay(date, reminderDay = 10, extraDaysOff) {
  const day = firstWorkdayFrom(date.getUTCFullYear(), date.getUTCMonth(), reminderDay, extraDaysOff);
  return !!day && isoDate(day) === isoDate(date);
}

// Today's date in Tokyo as a UTC-midnight Date, plus "YYYY-MM" and "YYYY-MM-DD".
function tokyoToday(now = new Date()) {
  const text = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  return { date: new Date(`${text}T00:00:00Z`), month: text.slice(0, 7), iso: text };
}

// Whole days from one "YYYY-MM-DD" to another.
function daysBetween(fromIso, toIso) {
  return Math.round((new Date(`${toIso}T00:00:00Z`) - new Date(`${fromIso}T00:00:00Z`)) / 86400000);
}

module.exports = {
  DEFAULT_EXTRA_DAYS_OFF, isoDate, addDays, isWorkday, isFirstWorkday, isReminderDay, tokyoToday, daysBetween,
};

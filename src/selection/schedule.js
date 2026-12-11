// When should the monthly run happen? Pure functions, tested in test/schedule.test.js.
// Note: Japanese public holidays are not counted yet (could be added later).

function isWeekday(date) {
  const day = date.getUTCDay();
  return day !== 0 && day !== 6;
}

// True if `date` (a calendar date, read in UTC) is the first Monday-to-Friday of its month.
function isFirstWorkday(date) {
  if (!isWeekday(date)) return false;
  for (let d = 1; d < date.getUTCDate(); d += 1) {
    if (isWeekday(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), d)))) return false;
  }
  return true;
}

// Today's date in Tokyo as a UTC-midnight Date, plus "YYYY-MM".
function tokyoToday(now = new Date()) {
  const text = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  return { date: new Date(`${text}T00:00:00Z`), month: text.slice(0, 7) };
}

module.exports = { isWeekday, isFirstWorkday, tokyoToday };

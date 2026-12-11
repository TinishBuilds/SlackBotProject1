// Small helpers for working with months written as "YYYY-MM".
// Plain functions, no clock: the caller always says which month it is.

function parseMonth(month) {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) throw new Error(`Month must look like YYYY-MM, got "${month}"`);
  const year = Number(match[1]);
  const mon = Number(match[2]);
  if (mon < 1 || mon > 12) throw new Error(`Month number out of range: "${month}"`);
  return { year, mon };
}

function formatMonth(year, mon) {
  return `${year}-${String(mon).padStart(2, '0')}`;
}

// addMonths("2027-01", -1) -> "2026-12"
function addMonths(month, n) {
  const { year, mon } = parseMonth(month);
  const index = year * 12 + (mon - 1) + n;
  return formatMonth(Math.floor(index / 12), (index % 12) + 1);
}

// Whole months from a to b. monthsBetween("2026-05", "2027-01") -> 8
function monthsBetween(a, b) {
  const pa = parseMonth(a);
  const pb = parseMonth(b);
  return (pb.year - pa.year) * 12 + (pb.mon - pa.mon);
}

// "2026-12-03" -> "2026-12". Returns null for empty values.
function monthOfDate(date) {
  if (!date) return null;
  const text = String(date).trim();
  if (!/^\d{4}-\d{2}/.test(text)) throw new Error(`Date must start with YYYY-MM, got "${date}"`);
  return text.slice(0, 7);
}

function monthNumber(month) {
  return parseMonth(month).mon;
}

// "2027-01" -> "January 2027"
function monthLabel(month) {
  const { year, mon } = parseMonth(month);
  const names = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];
  return `${names[mon - 1]} ${year}`;
}

module.exports = { parseMonth, formatMonth, addMonths, monthsBetween, monthOfDate, monthNumber, monthLabel };

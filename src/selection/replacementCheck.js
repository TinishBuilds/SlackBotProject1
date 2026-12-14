// Is the replacement someone the usual rules would allow? Pure function.
// This only warns. The presenter found the replacement themselves, and the talk
// happens either way, so the record should match what really happened.

const DEFAULTS = require('./defaults');
const { addMonths, monthOfDate, monthLabel } = require('./months');

function replacementWarnings({ members, history = [], settings, month, replacementId }) {
  const s = { ...DEFAULTS, ...(settings || {}) };
  const person = members.find((m) => m.id === replacementId);
  if (!person) return ['not on the member list'];

  const warnings = [];
  const category = String(person.category || '');
  if (s.excludedCategories.some((c) => c.toLowerCase() === category.toLowerCase())) {
    warnings.push(`member type "${category}" is normally not picked`);
  }
  const left = monthOfDate(person.leavingOn);
  if (left && left < month) warnings.push(`left in ${monthLabel(left)}`);
  const joined = monthOfDate(person.joinedOn);
  if (joined && joined > month) warnings.push(`joins in ${monthLabel(joined)}`);

  const limit = addMonths(month, -s.skipIfPresentedWithinMonths);
  const recent = history
    .filter((r) => r.memberId === replacementId && r.outcome === 'presented' && r.month < month && r.month > limit)
    .map((r) => r.month)
    .sort()
    .pop();
  if (recent) warnings.push(`already presented in ${monthLabel(recent)}`);
  return warnings;
}

module.exports = { replacementWarnings };

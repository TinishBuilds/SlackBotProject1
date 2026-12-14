// Who should get the role and mentor question today? Pure function.
//
// Rules (from the proposal):
//   - Ask once: people with no role saved and never asked.
//   - No answer after a while: remind once.
//   - Still no answer: stop asking and treat them as a regular member.
//   - A role typed straight into the Sheet counts too: those people are never asked.

const DEFAULTS = require('./defaults');
const { daysBetween } = require('./schedule');

const clean = (v) => (v === undefined || v === null ? '' : String(v).trim());

function planRoleQuestions({ members, roleRows, todayIso, settings }) {
  const s = { ...DEFAULTS, ...(settings || {}) };
  const byId = new Map(roleRows.map((r) => [clean(r.slackId), r]));
  const excluded = s.excludedCategories.map((c) => c.toLowerCase());
  const plan = { ask: [], remind: [], giveUp: [] };

  const current = members.filter((m) => {
    if (excluded.includes(String(m.category || '').toLowerCase())) return false;
    if (m.joinedOn && String(m.joinedOn).slice(0, 10) > todayIso) return false;
    if (m.leavingOn && String(m.leavingOn).slice(0, 10) < todayIso) return false;
    return true;
  });

  // Newest joiners first: they are the ones about to present.
  const ordered = [...current].sort((a, b) => String(b.joinedOn || '').localeCompare(String(a.joinedOn || '')));

  for (const m of ordered) {
    const row = byId.get(m.id);
    if (row && clean(row.role)) continue;
    const status = clean(row && row.status);
    if (!status) {
      if (plan.ask.length < s.roleQuestionsPerDay) plan.ask.push(m.id);
    } else if (status === 'asked') {
      const askedOn = clean(row.askedOn);
      const remindedOn = clean(row.remindedOn);
      if (remindedOn) {
        if (daysBetween(remindedOn, todayIso) >= s.roleGiveUpDays) plan.giveUp.push(m.id);
      } else if (askedOn && daysBetween(askedOn, todayIso) >= s.roleReminderDays) {
        plan.remind.push(m.id);
      }
    }
  }
  return plan;
}

// Answers the organizer has not checked yet.
function answersToReview(roleRows) {
  return roleRows.filter((r) => clean(r.answeredOn) && !clean(r.approved) && clean(r.slackId));
}

module.exports = { planRoleQuestions, answersToReview };

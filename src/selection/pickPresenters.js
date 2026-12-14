// The heart of the bot: who presents this month, and why.
//
// Everything here is a pure function. It never reads files, Slack or the clock,
// so it is easy to test with made-up data (see test/pickPresenters.test.js).
//
// Inputs (already cleaned up by the data layer):
//   members: [{ id, name, category, joinedOn, leavingOn }]   dates are "YYYY-MM-DD" or null
//   roles:   { [memberId]: { role, mentorId } }              role = executive | employee | part-time | intern
//   history: [{ month, memberId, outcome }]                  outcome = presented | could-not
//   settings: see defaults.js
//
// Priority levels (the top level wins):
//   1. Couldn't present before and hasn't presented since (they were promised a later slot)
//   2. Executives, in executive months only (December and January by default)
//   3. Joined recently and hasn't presented yet (normally: the month after joining)
//   4. Leaving soon and never presented
//   5. Everyone else, longest wait first

const DEFAULTS = require('./defaults');
const { addMonths, monthsBetween, monthOfDate, monthNumber, monthLabel } = require('./months');

const LEVEL = {
  OWED: 1,
  EXECUTIVE_MONTH: 2,
  NEW_JOINER: 3,
  LEAVING_SOON: 4,
  EVERYONE: 5,
};

function withDefaults(settings) {
  return { ...DEFAULTS, ...(settings || {}) };
}

// The role the bot uses for a member. The Roles tab wins; otherwise fall back
// to the member-list category; otherwise treat them as a regular employee.
function effectiveRole(member, roles) {
  const saved = roles && roles[member.id] && roles[member.id].role;
  if (saved) return saved;
  if (member.category && /intern/i.test(member.category)) return 'intern';
  return 'employee';
}

function mentorOf(member, roles) {
  return (roles && roles[member.id] && roles[member.id].mentorId) || null;
}

function historyFor(history, memberId, beforeMonth) {
  return history.filter((row) => row.memberId === memberId && row.month < beforeMonth);
}

// Latest month this member actually presented, before the target month.
function lastPresentedMonth(history, memberId, beforeMonth) {
  const months = historyFor(history, memberId, beforeMonth)
    .filter((row) => row.outcome === 'presented')
    .map((row) => row.month)
    .sort();
  return months.length ? months[months.length - 1] : null;
}

// If the member said "can't present" and has not presented since, return that month.
function owedSince(history, memberId, beforeMonth) {
  const rows = historyFor(history, memberId, beforeMonth);
  const lastCouldNot = rows.filter((r) => r.outcome === 'could-not').map((r) => r.month).sort().pop();
  if (!lastCouldNot) return null;
  const presentedAfter = rows.some((r) => r.outcome === 'presented' && r.month >= lastCouldNot);
  return presentedAfter ? null : lastCouldNot;
}

// How many "can't present" in a row, counting back from the most recent month.
function cantInARow(history, memberId, beforeMonth) {
  const rows = historyFor(history, memberId, beforeMonth).sort((a, b) => (a.month < b.month ? 1 : -1));
  let count = 0;
  for (const row of rows) {
    if (row.outcome !== 'could-not') break;
    count += 1;
  }
  return count;
}

// Is this person a member during the target month, and allowed to be picked?
function isAvailable(member, targetMonth, settings) {
  if (settings.excludedCategories.some((c) => c.toLowerCase() === String(member.category || '').toLowerCase())) {
    return false;
  }
  const joined = monthOfDate(member.joinedOn);
  // People present the month AFTER they join, never in the month they join.
  if (joined && joined >= targetMonth) return false;
  const leaving = monthOfDate(member.leavingOn);
  if (leaving && leaving < targetMonth) return false;
  return true;
}

function isNewer(member, targetMonth, settings) {
  const joined = monthOfDate(member.joinedOn);
  // Unknown start date: assume a long-time member.
  if (!joined) return false;
  return monthsBetween(joined, targetMonth) < settings.newerMemberMonths;
}

// Work out one member's level and a one-line reason.
function rankMember(member, ctx) {
  const { history, roles, targetMonth, settings } = ctx;
  const owed = owedSince(history, member.id, targetMonth);
  const last = lastPresentedMonth(history, member.id, targetMonth);
  const role = effectiveRole(member, roles);
  const joined = monthOfDate(member.joinedOn);
  const leaving = monthOfDate(member.leavingOn);

  let level;
  let reason;
  if (owed) {
    level = LEVEL.OWED;
    reason = `Couldn't present in ${monthLabel(owed)}, so they go first now`;
  } else if (role === 'executive' && settings.executiveMonths.includes(monthNumber(targetMonth))) {
    level = LEVEL.EXECUTIVE_MONTH;
    reason = `Executive, and ${monthLabel(targetMonth).split(' ')[0]} is an executive month`;
  } else if (!last && joined && monthsBetween(joined, targetMonth) <= settings.newJoinerPriorityMonths) {
    level = LEVEL.NEW_JOINER;
    reason = `Joined in ${monthLabel(joined)}, new joiners present soon after joining`;
  } else if (!last && leaving && monthsBetween(targetMonth, leaving) < settings.leavingSoonMonths) {
    level = LEVEL.LEAVING_SOON;
    reason = `Leaving in ${monthLabel(leaving)} and hasn't presented yet`;
  } else {
    level = LEVEL.EVERYONE;
    reason = last ? `Last presented in ${monthLabel(last)}` : "Hasn't presented yet";
  }

  return { member, role, level, reason, lastPresented: last, owedSince: owed };
}

// Order inside a level: whoever has waited longest goes first.
function compareCandidates(a, b) {
  if (a.level !== b.level) return a.level - b.level;
  // Level 1: whoever has been waiting since earliest.
  if (a.owedSince !== b.owedSince) {
    if (a.owedSince && b.owedSince) return a.owedSince < b.owedSince ? -1 : 1;
  }
  // Never presented goes before presented; then oldest talk first.
  if (a.lastPresented !== b.lastPresented) {
    if (!a.lastPresented) return -1;
    if (!b.lastPresented) return 1;
    return a.lastPresented < b.lastPresented ? -1 : 1;
  }
  // Then whoever joined earliest (unknown start date counts as earliest).
  const ja = a.member.joinedOn || '';
  const jb = b.member.joinedOn || '';
  if (ja !== jb) return ja < jb ? -1 : 1;
  // Finally by name, so the result is always the same for the same data.
  return String(a.member.name).localeCompare(String(b.member.name));
}

// Does this pair mix mentor + mentee, or experienced + newer?
function pairKind(a, b, ctx) {
  const { roles, targetMonth, settings } = ctx;
  if (mentorOf(a.member, roles) === b.member.id || mentorOf(b.member, roles) === a.member.id) {
    return 'mentor and intern';
  }
  if (isNewer(a.member, targetMonth, settings) !== isNewer(b.member, targetMonth, settings)) {
    return 'experienced and newer';
  }
  return null;
}

// Pick the next person. After the first pick, prefer a good pair,
// but only among people on the best level still waiting (never skip a level).
function pickNext(ordered, picked, ctx) {
  if (!ordered.length) return null;
  if (!picked.length) return { candidate: ordered[0], pairedWith: null, kind: null };
  const topLevel = ordered[0].level;
  const sameLevel = ordered.filter((c) => c.level === topLevel);
  const first = picked[0];
  const kinds = ['mentor and intern', 'experienced and newer'];
  for (const kind of kinds) {
    const match = sameLevel.find((c) => pairKind(first, c, ctx) === kind);
    if (match) return { candidate: match, pairedWith: first, kind };
  }
  return { candidate: ordered[0], pairedWith: null, kind: null };
}

/**
 * Pick this month's presenters.
 * @returns {{ month, picks: Array, nextInLine: Array, notes: string[] }}
 */
function pickPresenters({ members, roles = {}, history = [], settings, targetMonth }) {
  const s = withDefaults(settings);
  const ctx = { history, roles, targetMonth, settings: s };
  const notes = [];

  const available = members.filter((m) => isAvailable(m, targetMonth, s));
  const ranked = available.map((m) => rankMember(m, ctx));

  const recentLimit = addMonths(targetMonth, -s.skipIfPresentedWithinMonths);
  const presentedRecently = (c) => c.lastPresented && c.lastPresented > recentLimit;

  let pool = ranked.filter((c) => !presentedRecently(c)).sort(compareCandidates);

  // Not enough people left: let in those who presented longest ago.
  if (pool.length < s.picksPerMonth) {
    const recent = ranked.filter(presentedRecently).sort(compareCandidates);
    const needed = s.picksPerMonth - pool.length;
    const extra = recent.slice(0, needed).map((c) => ({
      ...c,
      level: LEVEL.EVERYONE,
      reason: `${c.reason}. Picked even though it was within ${s.skipIfPresentedWithinMonths} months, because too few people were left`,
    }));
    if (extra.length) {
      notes.push(`Only ${pool.length} people had not presented in the last ${s.skipIfPresentedWithinMonths} months, so the rule was relaxed.`);
    }
    pool = [...pool, ...extra];
  }

  const picks = [];
  let remaining = pool.slice();
  while (picks.length < s.picksPerMonth && remaining.length) {
    const next = pickNext(remaining, picks, ctx);
    const pick = { ...next.candidate };
    if (next.pairedWith) {
      pick.reason = `${pick.reason}. Pairs well with ${next.pairedWith.member.name} (${next.kind})`;
    }
    picks.push(pick);
    remaining = remaining.filter((c) => c.member.id !== pick.member.id);
  }

  for (const pick of picks) {
    const times = cantInARow(history, pick.member.id, targetMonth);
    if (times >= s.cantAlertCount) {
      notes.push(`${pick.member.name} couldn't present ${times} times in a row. You may want to check in with them.`);
    }
  }

  if (picks.length < s.picksPerMonth) {
    notes.push(`Only ${picks.length} of ${s.picksPerMonth} presenters could be picked. Please check the member list.`);
  }

  return {
    month: targetMonth,
    picks: picks.map(toResult),
    nextInLine: remaining.slice(0, 3).map(toResult),
    notes,
  };
}

function toResult(c) {
  return { id: c.member.id, name: c.member.name, role: c.role, level: c.level, reason: c.reason };
}

module.exports = {
  pickPresenters,
  LEVEL,
  // Exported for tests.
  effectiveRole,
  lastPresentedMonth,
  owedSince,
  cantInARow,
  isAvailable,
  isNewer,
  rankMember,
  compareCandidates,
  pairKind,
};

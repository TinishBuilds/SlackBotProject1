// Turns rows from the Sheet (or test files) into the shapes the selection logic expects.
// Pure functions, so they are tested without Google.

const DEFAULTS = require('../selection/defaults');

const ROLES = ['executive', 'employee', 'part-time', 'intern'];
const OUTCOMES = ['presented', 'could-not'];

function clean(value) {
  return value === undefined || value === null ? '' : String(value).trim();
}

// Roles tab columns: slackId | role | mentorSlackId | status | ...
// A role counts as soon as it is filled in (answers are used right away).
function parseRoles(rows) {
  const roles = {};
  for (const row of rows) {
    const id = clean(row.slackId);
    if (!id) continue;
    const role = clean(row.role).toLowerCase();
    roles[id] = {
      role: ROLES.includes(role) ? role : null,
      mentorId: clean(row.mentorSlackId) || null,
    };
  }
  return roles;
}

// Accepts "2026-05", "2026/05", "2026-05-01" or "2026/5/1" and returns "2026-05".
function normalizeMonth(value) {
  const match = /^(\d{4})[-/](\d{1,2})/.exec(clean(value));
  return match ? `${match[1]}-${match[2].padStart(2, '0')}` : '';
}

// History tab columns: month | slackId | outcome | note | updatedOn
// Only "presented" and "could-not" count for picking. "suggested" (waiting for the
// organizer's tap) is ignored here.
function parseHistory(rows) {
  return rows
    .map((row) => ({
      month: normalizeMonth(row.month),
      memberId: clean(row.slackId),
      outcome: clean(row.outcome).toLowerCase(),
    }))
    .filter((row) => /^\d{4}-\d{2}$/.test(row.month) && row.memberId && OUTCOMES.includes(row.outcome));
}

// Settings tab columns: key | value. Unknown keys are ignored, missing keys use defaults.
function parseSettings(rows) {
  const settings = { ...DEFAULTS };
  for (const row of rows) {
    const key = clean(row.key);
    const value = clean(row.value);
    if (!(key in DEFAULTS) || value === '') continue;
    const def = DEFAULTS[key];
    if (Array.isArray(def)) {
      const parts = value.split(',').map((v) => v.trim()).filter(Boolean);
      settings[key] = typeof def[0] === 'number' ? parts.map(Number) : parts;
    } else if (typeof def === 'number') {
      const n = Number(value);
      if (!Number.isNaN(n)) settings[key] = n;
    } else {
      settings[key] = value;
    }
  }
  return settings;
}

// Sheet rows come back as arrays. The first row holds the column names.
function rowsToObjects(values) {
  if (!values || values.length < 1) return [];
  const [header, ...rest] = values;
  return rest.map((row) => Object.fromEntries(header.map((h, i) => [clean(h), row[i]])));
}

module.exports = { parseRoles, parseHistory, parseSettings, rowsToObjects, normalizeMonth, ROLES, OUTCOMES };

// Turns rows from the Sheet (or test files) into the shapes the selection logic expects.
// Pure functions, so they are tested without Google.

const DEFAULTS = require('../selection/defaults');

const ROLES = ['executive', 'employee', 'part-time', 'intern'];
const OUTCOMES = ['presented', 'could-not'];

function clean(value) {
  return value === undefined || value === null ? '' : String(value).trim();
}

// Roles tab columns: slackId | role | mentorSlackId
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

// History tab columns: month | slackId | outcome
function parseHistory(rows) {
  return rows
    .map((row) => ({
      month: clean(row.month).slice(0, 7),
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

module.exports = { parseRoles, parseHistory, parseSettings, rowsToObjects, ROLES, OUTCOMES };

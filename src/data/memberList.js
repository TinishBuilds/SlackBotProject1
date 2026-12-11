// Reads the shared member list kept by the Entry Exit Bot.
// READ ONLY: this bot must never write to that file.
//
// We have not seen the real file yet, so normalizeMembers() accepts a few likely
// field names. When we see the real file, only this one function needs to change.

const fs = require('fs/promises');

function pick(obj, keys) {
  for (const key of keys) {
    if (obj[key] !== undefined && obj[key] !== null && obj[key] !== '') return obj[key];
  }
  return null;
}

function normalizeMember(raw) {
  return {
    id: pick(raw, ['slackId', 'slack_id', 'id', 'userId', 'user_id']),
    name: pick(raw, ['name', 'realName', 'real_name', 'displayName', 'display_name']),
    category: pick(raw, ['category', 'type', 'employmentType', 'employment_type']),
    joinedOn: pick(raw, ['joinedOn', 'joined_on', 'startDate', 'start_date', 'entryDate', 'entry_date']),
    leavingOn: pick(raw, ['leavingOn', 'leaving_on', 'endDate', 'end_date', 'exitDate', 'exit_date']),
  };
}

function normalizeMembers(raw) {
  const list = Array.isArray(raw) ? raw : raw && (raw.members || Object.values(raw));
  if (!Array.isArray(list)) throw new Error('Member list must be a list of members');
  return list.map(normalizeMember).filter((m) => m.id);
}

async function readMemberList(filePath) {
  const text = await fs.readFile(filePath, 'utf8');
  return normalizeMembers(JSON.parse(text));
}

module.exports = { normalizeMember, normalizeMembers, readMemberList };

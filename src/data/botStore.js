// Everything the bot reads from and saves to its own data (the Sheet, or test files).
// Built on a "tables" object with readRows / appendRow / updateRow, so the same
// code works with the Google Sheet, JSON files and the in-memory tables in tests.

const { parseRoles, parseHistory, parseSettings, normalizeMonth } = require('./parseRows');

function createBotStore(tables, { today = () => new Date().toISOString().slice(0, 10) } = {}) {
  async function findRow(tab, match) {
    const rows = await tables.readRows(tab);
    const index = rows.findIndex(match);
    return { rows, index, row: index >= 0 ? rows[index] : null };
  }

  // Serialize read-modify-write operations across the whole Roles table.
  // Local storage rewrites the entire file even for different members.
  let roleWrites = Promise.resolve();
  const store = {
    async getRoles() {
      return parseRoles(await tables.readRows('Roles'));
    },
    async getHistory() {
      return parseHistory(await tables.readRows('History'));
    },
    async getSettings() {
      return parseSettings(await tables.readRows('Settings'));
    },
    async getRoleRows() {
      return tables.readRows('Roles');
    },
    // All History rows for one month, whatever their outcome (including "suggested").
    async getMonthRows(month) {
      const rows = await tables.readRows('History');
      return rows.filter((r) => normalizeMonth(r.month) === month);
    },

    async addHistory({ month, slackId, outcome, note = '' }) {
      await tables.appendRow('History', { month, slackId, outcome, note, updatedOn: today() });
    },
    // Change the row for this person and month, or add one if there is none.
    async setHistory({ month, slackId, outcome, note }) {
      const { row, index } = await findRow('History', (r) => normalizeMonth(r.month) === month && String(r.slackId).trim() === slackId);
      if (!row) return store.addHistory({ month, slackId, outcome, note });
      const updated = { ...row, month, outcome, updatedOn: today() };
      if (note !== undefined) updated.note = note;
      return tables.updateRow('History', index, updated);
    },

    // Change some fields of a person's Roles row, or add the row.
    async updateRole(slackId, fields) {
      const write = roleWrites.then(async () => {
        const { row, index } = await findRow('Roles', (r) => String(r.slackId).trim() === slackId);
        if (!row) return tables.appendRow('Roles', { slackId, ...fields });
        return tables.updateRow('Roles', index, { ...row, ...fields });
      });
      roleWrites = write.catch(() => {}); // A failed save must not block later writes.
      return write;
    },
  };
  return store;
}

module.exports = { createBotStore };

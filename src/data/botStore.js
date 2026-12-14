// Everything the bot reads from and saves to its own data (the Sheet, or test files).
// Built on a "tables" object with readRows / appendRow / updateRow, so the same
// code works with the Google Sheet, JSON files and the in-memory tables in tests.
//
// Saves happen one at a time (a queue), so two taps arriving together can't
// overwrite each other. This covers one running bot. Run only one copy of the bot.

const { parseRoles, parseHistory, parseSettings, normalizeMonth } = require('./parseRows');

function createBotStore(tables, { today = () => new Date().toISOString().slice(0, 10) } = {}) {
  let queue = Promise.resolve();
  // Run fn after every earlier save has finished. A failed save doesn't block later ones.
  function exclusive(fn) {
    const run = queue.then(fn);
    queue = run.catch(() => {});
    return run;
  }

  async function findRow(tab, match) {
    const rows = await tables.readRows(tab);
    const index = rows.findIndex(match);
    return { rows, index, row: index >= 0 ? rows[index] : null };
  }

  const sameId = (id) => (r) => String(r.slackId).trim() === id;

  async function getMonthRows(month) {
    const rows = await tables.readRows('History');
    return rows.filter((r) => normalizeMonth(r.month) === month);
  }

  // Save steps without the queue. Only used inside exclusive().
  const unqueued = {
    getMonthRows,
    async addHistory({ month, slackId, outcome, note = '' }) {
      await tables.appendRow('History', { month, slackId, outcome, note, updatedOn: today() });
    },
    // Change the row for this person and month, or add one if there is none.
    async setHistory({ month, slackId, outcome, note }) {
      const { row, index } = await findRow('History', (r) => normalizeMonth(r.month) === month && sameId(slackId)(r));
      if (!row) return unqueued.addHistory({ month, slackId, outcome, note });
      const updated = { ...row, month, outcome, updatedOn: today() };
      if (note !== undefined) updated.note = note;
      return tables.updateRow('History', index, updated);
    },
    // Change some fields of a person's Roles row, or add the row.
    async updateRole(slackId, fields) {
      const { row, index } = await findRow('Roles', sameId(slackId));
      if (!row) return tables.appendRow('Roles', { slackId, ...fields });
      return tables.updateRow('Roles', index, { ...row, ...fields });
    },
  };

  return {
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
    getMonthRows,

    addHistory: (row) => exclusive(() => unqueued.addHistory(row)),
    setHistory: (row) => exclusive(() => unqueued.setHistory(row)),
    updateRole: (id, fields) => exclusive(() => unqueued.updateRole(id, fields)),
    // Check-then-save steps that must not mix with other saves.
    exclusive: (fn) => exclusive(() => fn(unqueued)),
  };
}

module.exports = { createBotStore };

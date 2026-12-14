// Connects the pieces: which data store to use, and a dry-run version of it.

const path = require('path');
const { createBotStore } = require('./data/botStore');
const { createFileTables } = require('./data/fileTables');
const { createSheetTables } = require('./data/sheetTables');
const { tokyoToday } = require('./selection/schedule');

function createTables(config) {
  if (config.dataSource === 'local') return createFileTables(path.resolve(config.localDataFolder));
  return createSheetTables({ spreadsheetId: config.googleSheetId, keyFile: config.googleServiceAccountFile });
}

// Reads as normal, but only prints what it would have saved.
function readOnly(tables, log = console.log) {
  return {
    readRows: tables.readRows,
    async appendRow(tab, row) {
      log(`  [dry run] would add to ${tab}: ${JSON.stringify(row)}`);
    },
    async updateRow(tab, index, row) {
      log(`  [dry run] would change ${tab} row ${index + 2}: ${JSON.stringify(row)}`);
    },
  };
}

function createStore(config, { dryRun = config.dryRun, log, today = () => tokyoToday().iso } = {}) {
  const tables = createTables(config);
  return createBotStore(dryRun ? readOnly(tables, log) : tables, { today });
}

module.exports = { createStore, createTables, readOnly };

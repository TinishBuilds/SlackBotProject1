// Reads the bot's data from JSON files in a folder. Used with the test data
// in test-data/, so the bot can run before the Google Sheet is set up.

const fs = require('fs/promises');
const path = require('path');
const { parseRoles, parseHistory, parseSettings } = require('./parseRows');

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return fallback;
    throw err;
  }
}

function createLocalStore(folder) {
  return {
    async getRoles() {
      return parseRoles(await readJson(path.join(folder, 'roles.json'), []));
    },
    async getHistory() {
      return parseHistory(await readJson(path.join(folder, 'history.json'), []));
    },
    async getSettings() {
      return parseSettings(await readJson(path.join(folder, 'settings.json'), []));
    },
  };
}

module.exports = { createLocalStore };

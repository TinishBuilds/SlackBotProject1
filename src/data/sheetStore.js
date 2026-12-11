// Reads the bot's data from its own Google Sheet (tabs: Roles, History, Settings).
// Uses a Google "service account" (a robot Google account) that the Sheet is shared with.
// Not tested against a real Sheet yet: no Google credentials are set up.

const fs = require('fs');
const { sheets, auth } = require('@googleapis/sheets');
const { parseRoles, parseHistory, parseSettings, rowsToObjects } = require('./parseRows');

function createSheetStore({ spreadsheetId, keyFile }) {
  if (!spreadsheetId) throw new Error('GOOGLE_SHEET_ID is missing');
  if (!keyFile) throw new Error('GOOGLE_SERVICE_ACCOUNT_FILE is missing');

  let client = null;
  function getClient() {
    if (!client) {
      const key = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
      const jwt = new auth.JWT({
        email: key.client_email,
        key: key.private_key,
        scopes: ['https://www.googleapis.com/auth/spreadsheets'],
      });
      client = sheets({ version: 'v4', auth: jwt });
    }
    return client;
  }

  async function readTab(tab) {
    const res = await getClient().spreadsheets.values.get({ spreadsheetId, range: `${tab}!A:Z` });
    return rowsToObjects(res.data.values);
  }

  return {
    async getRoles() {
      return parseRoles(await readTab('Roles'));
    },
    async getHistory() {
      return parseHistory(await readTab('History'));
    },
    async getSettings() {
      return parseSettings(await readTab('Settings'));
    },
  };
}

module.exports = { createSheetStore };

// Table storage in the bot's Google Sheet. Uses a Google "service account"
// (a robot Google account) that the Sheet is shared with as Editor.
// Writes only the one row that changed, so edits made by hand elsewhere are kept.

const fs = require('fs');
const { sheets, auth } = require('@googleapis/sheets');
const { rowsToObjects } = require('./parseRows');
const TABLES = require('./tables');

function createSheetTables({ spreadsheetId, keyFile }) {
  if (!spreadsheetId) throw new Error('GOOGLE_SHEET_ID is missing');
  if (!keyFile) throw new Error('GOOGLE_SERVICE_ACCOUNT_FILE is missing');

  let client = null;
  function api() {
    if (!client) {
      const key = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
      const jwt = new auth.JWT({
        email: key.client_email,
        key: key.private_key,
        scopes: ['https://www.googleapis.com/auth/spreadsheets'],
      });
      client = sheets({ version: 'v4', auth: jwt }).spreadsheets.values;
    }
    return client;
  }

  async function readValues(tab) {
    const res = await api().get({ spreadsheetId, range: `${tab}!A:Z` });
    return res.data.values || [];
  }

  async function header(tab) {
    const values = await readValues(tab);
    const head = (values[0] || []).map((h) => String(h).trim());
    const missing = (TABLES[tab] || []).filter((c) => !head.includes(c));
    if (missing.length) throw new Error(`Sheet tab "${tab}" is missing columns: ${missing.join(', ')}`);
    return head;
  }

  const toArray = (head, row) => head.map((h) => (row[h] === undefined || row[h] === null ? '' : String(row[h])));

  return {
    async readRows(tab) {
      return rowsToObjects(await readValues(tab));
    },
    async appendRow(tab, row) {
      const head = await header(tab);
      await api().append({
        spreadsheetId,
        range: `${tab}!A1`,
        valueInputOption: 'RAW',
        insertDataOption: 'INSERT_ROWS',
        requestBody: { values: [toArray(head, row)] },
      });
    },
    async updateRow(tab, index, row) {
      const head = await header(tab);
      // Row 1 is the header, so data row 0 is sheet row 2.
      await api().update({
        spreadsheetId,
        range: `${tab}!A${index + 2}`,
        valueInputOption: 'RAW',
        requestBody: { values: [toArray(head, row)] },
      });
    },
  };
}

module.exports = { createSheetTables };

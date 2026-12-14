// Table storage in JSON files (one file per tab), used with test data.
// Also has an in-memory version for tests.

const fs = require('fs/promises');
const path = require('path');

function createMemoryTables(initial = {}) {
  const data = {};
  for (const [tab, rows] of Object.entries(initial)) data[tab] = rows.map((r) => ({ ...r }));
  return {
    data,
    async readRows(tab) {
      return (data[tab] || []).map((r) => ({ ...r }));
    },
    async appendRow(tab, row) {
      data[tab] = data[tab] || [];
      data[tab].push({ ...row });
    },
    async updateRow(tab, index, row) {
      data[tab][index] = { ...row };
    },
  };
}

function createFileTables(folder) {
  const file = (tab) => path.join(folder, `${tab.toLowerCase()}.json`);
  async function load(tab) {
    try {
      return JSON.parse(await fs.readFile(file(tab), 'utf8'));
    } catch (err) {
      if (err.code === 'ENOENT') return [];
      throw err;
    }
  }
  async function save(tab, rows) {
    await fs.writeFile(file(tab), `${JSON.stringify(rows, null, 2)}\n`);
  }
  return {
    readRows: load,
    async appendRow(tab, row) {
      const rows = await load(tab);
      rows.push(row);
      await save(tab, rows);
    },
    async updateRow(tab, index, row) {
      const rows = await load(tab);
      rows[index] = row;
      await save(tab, rows);
    },
  };
}

module.exports = { createMemoryTables, createFileTables };

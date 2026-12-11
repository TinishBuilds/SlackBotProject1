// One monthly run: read data, pick presenters, build the organizer's message.

const path = require('path');
const { readMemberList } = require('./data/memberList');
const { createLocalStore } = require('./data/localStore');
const { createSheetStore } = require('./data/sheetStore');
const { pickPresenters } = require('./selection/pickPresenters');
const { organizerText, organizerBlocks, DEFAULT_TEMPLATE } = require('./slack/organizerMessage');

function createStore(config) {
  if (config.dataSource === 'local') return createLocalStore(path.resolve(config.localDataFolder));
  return createSheetStore({ spreadsheetId: config.googleSheetId, keyFile: config.googleServiceAccountFile });
}

async function buildMonthlySuggestion(config, targetMonth) {
  if (!config.memberListFile) throw new Error('MEMBER_LIST_FILE is missing');
  const store = createStore(config);
  const [members, roles, history, settings] = await Promise.all([
    readMemberList(config.memberListFile),
    store.getRoles(),
    store.getHistory(),
    store.getSettings(),
  ]);
  const result = pickPresenters({ members, roles, history, settings, targetMonth });
  const template = settings.messageTemplate || DEFAULT_TEMPLATE;
  return { result, text: organizerText(result, template), blocks: organizerBlocks(result, template) };
}

module.exports = { buildMonthlySuggestion, createStore };

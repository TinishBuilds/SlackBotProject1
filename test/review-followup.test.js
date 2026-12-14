// Follow-up review: partial failures, taps at the same time, and replacements.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createMemoryTables, createFileTables } = require('../src/data/fileTables');
const { createBotStore } = require('../src/data/botStore');
const jobs = require('../src/jobs');
const actions = require('../src/actions');
const { replacementWarnings } = require('../src/selection/replacementCheck');
const { member } = require('./helpers');

const day = (iso) => ({ iso, month: iso.slice(0, 7), date: new Date(`${iso}T00:00:00Z`) });
const members = [member('A', { joinedOn: '2019-01-01' }), member('B', { joinedOn: '2020-01-01' }), member('C', { joinedOn: '2021-01-01' })];
const quiet = async (fn) => {
  const original = console.error;
  console.error = () => {};
  try { return await fn(); } finally { console.error = original; }
};

function setup(initial = {}) {
  const tables = createMemoryTables({ Roles: [], History: [], Settings: [], ...initial });
  return { tables, store: createBotStore(tables, { today: () => '2027-02-01' }) };
}

// ---- Slack delivery vs History writes ----

test('if Slack fails on the 1st workday, the suggestion is sent on the next workday', async () => {
  const { store } = setup();
  const failing = async () => { throw new Error('slack down'); };
  await quiet(() => jobs.dailyCheck({ store, members, post: failing, organizerId: 'ORG', today: day('2027-02-01') }));
  const sent = [];
  await jobs.dailyCheck({ store, members, post: async (m) => sent.push(m), organizerId: 'ORG', today: day('2027-02-02') });
  assert.equal(sent.filter((m) => m.channel === 'ORG').length, 1);
  const outcomes = (await store.getMonthRows('2027-02')).map((r) => r.outcome);
  assert.deepEqual(outcomes, ['suggested', 'suggested']);
});

test('a suggestion that was sent is never sent again later in the month', async () => {
  const { store } = setup();
  const sent = [];
  const post = async (m) => sent.push(m);
  await jobs.dailyCheck({ store, members, post, organizerId: 'ORG', today: day('2027-02-01') });
  await jobs.dailyCheck({ store, members, post, organizerId: 'ORG', today: day('2027-02-02') });
  assert.equal(sent.filter((m) => m.channel === 'ORG').length, 1);
});

test('if the Sheet save fails before sending, nothing is sent (so no message without a record)', async () => {
  const { tables, store } = setup();
  tables.appendRow = async () => { throw new Error('sheet down'); };
  const sent = [];
  await assert.rejects(jobs.monthlySuggestion({ store, members, post: async (m) => sent.push(m), organizerId: 'ORG', today: day('2027-02-01') }));
  assert.equal(sent.length, 0);
});

test('a failed review message does not stop the reminder or role questions', async () => {
  const { store } = setup({ Roles: [{ slackId: 'C', role: 'intern', answeredOn: '2027-01-20' }] });
  let calls = 0;
  const post = async (m) => {
    calls += 1;
    if (/role answers/.test(m.text)) throw new Error('slack hiccup');
  };
  const done = await quiet(() => jobs.dailyCheck({ store, members, post, organizerId: 'ORG', today: day('2027-02-01') }));
  assert.ok(done.suggestion && done.suggestion.result);
  assert.ok(done.roleQuestions.ask.length > 0);
  assert.ok(calls > 2);
});

// ---- Taps at the same time ----

test('two Replaced taps naming the same person at once: only one is saved', async () => {
  const { store } = setup({ History: ['A', 'B'].map((slackId) => ({ month: '2027-02', slackId, outcome: 'suggested' })) });
  const results = await Promise.allSettled([
    actions.recordReplaced(store, { month: '2027-02', id: 'A', replacementId: 'C' }),
    actions.recordReplaced(store, { month: '2027-02', id: 'B', replacementId: 'C' }),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), ['fulfilled', 'rejected']);
  const rows = await store.getMonthRows('2027-02');
  assert.equal(rows.filter((r) => r.slackId === 'C').length, 1);
});

test('taps at the same time on the JSON-file data do not lose each other', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-'));
  fs.writeFileSync(path.join(folder, 'history.json'), JSON.stringify(
    ['A', 'B'].map((slackId) => ({ month: '2027-02', slackId, outcome: 'suggested' })),
  ));
  const store = createBotStore(createFileTables(folder), { today: () => '2027-02-02' });
  await Promise.all([
    actions.recordConfirmed(store, { month: '2027-02', id: 'A' }),
    actions.recordReplaced(store, { month: '2027-02', id: 'B', replacementId: 'C' }),
    actions.recordRole(store, { id: 'C', role: 'intern', todayIso: '2027-02-02' }),
  ]);
  const rows = await store.getMonthRows('2027-02');
  assert.deepEqual(rows.map((r) => [r.slackId, r.outcome]), [['A', 'presented'], ['B', 'could-not'], ['C', 'presented']]);
  fs.rmSync(folder, { recursive: true });
});

// ---- Is the replacement on the roster? ----

test('replacement checks: warns (does not block) for people outside the usual rules', () => {
  const roster = [
    member('OK'),
    member('Guest', { category: 'Guest' }),
    member('Gone', { leavingOn: '2027-01-15' }),
    member('Recent'),
  ];
  const history = [{ month: '2026-09', memberId: 'Recent', outcome: 'presented' }];
  const check = (id) => replacementWarnings({ members: roster, history, month: '2027-02', replacementId: id });
  assert.deepEqual(check('OK'), []);
  assert.match(check('Nobody').join(), /not on the member list/);
  assert.match(check('Guest').join(), /Guest/);
  assert.match(check('Gone').join(), /left/);
  assert.match(check('Recent').join(), /September 2026/);
});

test('Replaced tap: the warning shows in the message and the note, and the tap is still saved', async () => {
  const handlers = {};
  const app = { action: (id, fn) => { handlers[String(id)] = fn; } };
  const { store } = setup({ History: [{ month: '2027-02', slackId: 'A', outcome: 'suggested' }] });
  actions.registerActions(app, { store, today: () => day('2027-02-02'), getMembers: async () => members });
  const updates = [];
  await handlers.pick_replaced({
    ack: async () => {},
    action: { block_id: 'pick_actions|2027-02|A', selected_user: 'Stranger' },
    body: { channel: { id: 'D1' }, user: { id: 'ORG' }, message: { ts: '1', text: 't', blocks: [{ type: 'actions', block_id: 'pick_actions|2027-02|A', elements: [] }] } },
    client: { chat: { update: async (m) => updates.push(m), postEphemeral: async () => {} } },
  });
  const rows = await store.getMonthRows('2027-02');
  assert.equal(rows.find((r) => r.slackId === 'Stranger').outcome, 'presented');
  assert.match(rows.find((r) => r.slackId === 'Stranger').note, /not on the member list/);
  assert.match(JSON.stringify(updates[0].blocks), /not on the member list/);
});

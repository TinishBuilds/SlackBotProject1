const test = require('node:test');
const assert = require('node:assert/strict');
const { createMemoryTables } = require('../src/data/fileTables');
const { createBotStore } = require('../src/data/botStore');
const jobs = require('../src/jobs');
const actions = require('../src/actions');
const { member } = require('./helpers');

function setup(initial = {}) {
  const tables = createMemoryTables({ Roles: [], History: [], Settings: [], ...initial });
  const store = createBotStore(tables, { today: () => '2027-02-01' });
  const sent = [];
  const post = async (message) => sent.push(message);
  return { tables, store, sent, post };
}

const day = (iso) => ({ iso, month: iso.slice(0, 7), date: new Date(`${iso}T00:00:00Z`) });
const members = [member('A', { joinedOn: '2019-01-01' }), member('B', { joinedOn: '2020-01-01' }), member('C', { joinedOn: '2021-01-01' })];

test('monthly suggestion: messages the organizer and saves the picks as "suggested"', async () => {
  const { tables, store, sent, post } = setup({ Roles: members.map((m) => ({ slackId: m.id, role: 'employee' })) });
  await jobs.monthlySuggestion({ store, members, post, organizerId: 'ORG', today: day('2027-02-01') });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].channel, 'ORG');
  assert.deepEqual(tables.data.History.map((r) => [r.slackId, r.outcome]), [['A', 'suggested'], ['B', 'suggested']]);
});

test('monthly suggestion is never sent twice in a month', async () => {
  const { store, sent, post } = setup({ History: [{ month: '2027-02', slackId: 'A', outcome: 'suggested' }] });
  const result = await jobs.monthlySuggestion({ store, members, post, organizerId: 'ORG', today: day('2027-02-01') });
  assert.ok(result.skipped);
  assert.equal(sent.length, 0);
});

test('monthly suggestion also sends new role answers to check', async () => {
  const { store, sent, post } = setup({ Roles: [{ slackId: 'C', role: 'intern', answeredOn: '2027-01-20', approved: '' }] });
  await jobs.monthlySuggestion({ store, members, post, organizerId: 'ORG', today: day('2027-02-01') });
  assert.equal(sent.length, 2);
  assert.match(JSON.stringify(sent[1].blocks), /role_review\|C/);
});

test('reminder: only for picks with no tap yet', async () => {
  const { store, sent, post } = setup({
    History: [
      { month: '2027-02', slackId: 'A', outcome: 'presented' },
      { month: '2027-02', slackId: 'B', outcome: 'suggested' },
    ],
  });
  const { waiting } = await jobs.organizerReminder({ store, post, organizerId: 'ORG', today: day('2027-02-10') });
  assert.deepEqual(waiting, ['B']);
  assert.match(JSON.stringify(sent[0].blocks), /<@B>/);
});

test('reminder: nothing sent when everyone has answered', async () => {
  const { store, sent, post } = setup({ History: [{ month: '2027-02', slackId: 'A', outcome: 'presented' }] });
  await jobs.organizerReminder({ store, post, organizerId: 'ORG', today: day('2027-02-10') });
  assert.equal(sent.length, 0);
});

test('role questions: asks, saves "asked", and later reminds and gives up', async () => {
  const { tables, store, sent, post } = setup();
  await jobs.roleQuestions({ store, members: [member('A')], post, today: day('2027-02-01') });
  assert.equal(sent[0].channel, 'A');
  assert.equal(tables.data.Roles[0].status, 'asked');
  await jobs.roleQuestions({ store, members: [member('A')], post, today: day('2027-02-08') });
  assert.equal(tables.data.Roles[0].remindedOn, '2027-02-08');
  await jobs.roleQuestions({ store, members: [member('A')], post, today: day('2027-02-15') });
  assert.equal(tables.data.Roles[0].status, 'no-reply');
  assert.equal(sent.length, 2); // giving up sends nothing
});

test('daily check: suggestion on the 1st workday, nothing on a holiday', async () => {
  const a = setup();
  const done = await jobs.dailyCheck({ ...a, members, organizerId: 'ORG', today: day('2027-02-01') });
  assert.ok(done.suggestion);
  const b = setup();
  const holiday = await jobs.dailyCheck({ ...b, members, organizerId: 'ORG', today: day('2027-02-11') });
  assert.deepEqual(holiday, { dayOff: true });
  assert.equal(b.sent.length, 0);
});

test('organizer taps: Confirmed, Can\'t and Replaced are saved to History', async () => {
  const { tables, store } = setup({
    History: [
      { month: '2027-02', slackId: 'A', outcome: 'suggested' },
      { month: '2027-02', slackId: 'B', outcome: 'suggested' },
    ],
  });
  await actions.recordConfirmed(store, { month: '2027-02', id: 'A' });
  await actions.recordReplaced(store, { month: '2027-02', id: 'B', replacementId: 'C' });
  const rows = tables.data.History.map((r) => [r.slackId, r.outcome]);
  assert.deepEqual(rows, [['A', 'presented'], ['B', 'could-not'], ['C', 'presented']]);
  await actions.recordCant(store, { month: '2027-02', id: 'A' });
  assert.equal(tables.data.History[0].outcome, 'could-not');
});

test('member answers are saved right away and wait for the organizer\'s check', async () => {
  const { tables, store } = setup({ Roles: [{ slackId: 'A', status: 'asked', askedOn: '2027-01-30' }] });
  await actions.recordRole(store, { id: 'A', role: 'intern', todayIso: '2027-02-01' });
  await actions.recordMentor(store, { id: 'A', mentorId: 'M', todayIso: '2027-02-01' });
  assert.deepEqual(
    { role: tables.data.Roles[0].role, mentor: tables.data.Roles[0].mentorSlackId, status: tables.data.Roles[0].status, approved: tables.data.Roles[0].approved },
    { role: 'intern', mentor: 'M', status: 'answered', approved: '' },
  );
  assert.equal((await store.getRoles()).A.role, 'intern');
  await assert.rejects(actions.recordRole(store, { id: 'A', role: 'boss', todayIso: '2027-02-01' }));
});

test('organizer review: approve or change a role', async () => {
  const { tables, store } = setup({ Roles: [{ slackId: 'A', role: 'employee', answeredOn: '2027-01-30' }] });
  await actions.recordReview(store, { value: 'ok|A' });
  assert.equal(tables.data.Roles[0].approved, 'yes');
  const { text } = await actions.recordReview(store, { value: 'executive|A' });
  assert.equal(tables.data.Roles[0].role, 'executive');
  assert.equal(text, 'Changed to Executive');
});

test('Slack wiring: a Confirmed tap saves and updates the message', async () => {
  const handlers = {};
  const app = { action: (id, fn) => { handlers[String(id)] = fn; } };
  const { tables, store } = setup({ History: [{ month: '2027-02', slackId: 'A', outcome: 'suggested' }] });
  actions.registerActions(app, { store, today: () => day('2027-02-02') });
  const updates = [];
  let acked = false;
  await handlers.pick_confirmed({
    ack: async () => { acked = true; },
    action: { value: '2027-02|A' },
    body: { channel: { id: 'D1' }, user: { id: 'ORG' }, message: { ts: '1', text: 't', blocks: [{ type: 'actions', block_id: 'pick_actions|2027-02|A', elements: [] }] } },
    client: { chat: { update: async (m) => updates.push(m) } },
  });
  assert.ok(acked);
  assert.equal(tables.data.History[0].outcome, 'presented');
  assert.match(JSON.stringify(updates[0].blocks), /confirmed/);
});

test('role questions: one failed message does not stop the others', async () => {
  const { tables, store } = setup();
  const post = async ({ channel }) => { if (channel === 'A') throw new Error('account_inactive'); };
  const original = console.error;
  console.error = () => {};
  await jobs.roleQuestions({ store, members: [member('A'), member('B')], post, today: day('2027-02-01') });
  console.error = original;
  assert.deepEqual(tables.data.Roles.map((r) => r.slackId), ['B']);
});

test('only explicit false enables live delivery', () => {
  const { loadConfig } = require('../src/config');
  for (const DRY_RUN of [undefined, '', 'ture', 'true', '0']) {
    assert.equal(loadConfig({ DRY_RUN }).dryRun, true);
  }
  assert.equal(loadConfig({ DRY_RUN: 'false' }).dryRun, false);
});

test('mentor alone leaves the role reminder pending', async () => {
  const { store, post, sent } = setup({ Roles: [{ slackId: 'A', status: 'asked', askedOn: '2027-01-01' }] });
  await actions.recordMentor(store, { id: 'A', mentorId: 'M', todayIso: '2027-01-02' });
  await jobs.roleQuestions({ store, members: members.slice(0, 1), post, today: day('2027-02-01') });
  assert.equal(sent.length, 1);
  assert.equal((await store.getRoles()).A.mentorId, 'M');
});

test('simultaneous answers keep both fields in one row', async () => {
  const { store } = setup();
  await Promise.all([
    actions.recordRole(store, { id: 'A', role: 'intern', todayIso: '2027-01-02' }),
    actions.recordMentor(store, { id: 'A', mentorId: 'M', todayIso: '2027-01-02' }),
  ]);
  assert.equal((await store.getRoleRows()).length, 1);
  assert.deepEqual((await store.getRoles()).A, { role: 'intern', mentorId: 'M' });
});

test('invalid replacements leave both picks unchanged', async () => {
  const History = ['A', 'B'].map(slackId => ({ month: '2027-02', slackId, outcome: 'suggested' }));
  const { store } = setup({ History });
  for (const replacementId of ['A', 'B', '']) {
    await assert.rejects(actions.recordReplaced(store, { month: '2027-02', id: 'A', replacementId }));
  }
  assert.deepEqual((await store.getMonthRows('2027-02')).map(r => r.outcome), ['suggested', 'suggested']);
});

test('large review lists fit into Slack messages with a header', async () => {
  const Roles = Array.from({ length: 50 }, (_, i) => ({ slackId: 'U' + i, role: 'intern', answeredOn: '2027-01-20' }));
  const { store, post, sent } = setup({ Roles });
  await jobs.monthlySuggestion({ store, members, post, organizerId: 'ORG', today: day('2027-02-01') });
  assert.deepEqual(sent.slice(1).map(m => m.blocks.length), [50, 2]);
});

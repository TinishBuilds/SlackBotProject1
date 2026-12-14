// Second review: the monthly message must go out once, even when Slack or the Sheet fails halfway.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createMemoryTables } = require('../src/data/fileTables');
const { createBotStore } = require('../src/data/botStore');
const jobs = require('../src/jobs');
const { createFindSent } = require('../src/slack/findSent');
const { member } = require('./helpers');

const day = (iso) => ({ iso, month: iso.slice(0, 7), date: new Date(`${iso}T00:00:00Z`) });
const members = [member('A', { joinedOn: '2019-01-01' }), member('B', { joinedOn: '2020-01-01' }), member('C', { joinedOn: '2021-01-01' })];

// A pretend Slack: keeps every message it accepted, and can find them like the real lookup.
function fakeSlack() {
  const inbox = [];
  return {
    inbox,
    suggestions: () => inbox.filter((m) => m.metadata),
    post: async (m) => { inbox.push(m); return { ok: true }; },
    findSent: async ({ month }) => {
      const m = inbox.find((x) => x.metadata && x.metadata.event_payload.month === month);
      return m ? { picks: m.metadata.event_payload.picks.split(',') } : null;
    },
  };
}

function setup() {
  const tables = createMemoryTables({ Roles: [], History: [], Settings: [] });
  const store = createBotStore(tables, { today: () => '2027-02-01' });
  return { tables, store };
}

const outcomes = async (store) => (await store.getMonthRows('2027-02')).map((r) => [r.slackId, r.outcome]);
const quiet = async (fn) => {
  const original = console.error;
  console.error = () => {};
  try { return await fn(); } finally { console.error = original; }
};

// Make the Sheet fail when a pick is marked "suggested" (after Slack accepted the post).
function failWhenMarkingSuggested(tables, { after = 0 } = {}) {
  const realUpdate = tables.updateRow;
  let allowed = after;
  tables.updateRow = async (tab, index, row) => {
    if (tab === 'History' && row.outcome === 'suggested') {
      if (allowed === 0) throw new Error('sheets 503');
      allowed -= 1;
    }
    return realUpdate(tab, index, row);
  };
  return () => { tables.updateRow = realUpdate; };
}

test('Slack accepts the post, then the Sheet fails: the next run does not post again', async () => {
  const { tables, store } = setup();
  const slack = fakeSlack();
  const deps = { store, members, post: slack.post, findSent: slack.findSent, organizerId: 'ORG' };
  const restore = failWhenMarkingSuggested(tables);
  await assert.rejects(jobs.monthlySuggestion({ ...deps, today: day('2027-02-01') }), /sheets 503/);
  restore();
  assert.equal(slack.suggestions().length, 1);
  assert.deepEqual(await outcomes(store), [['A', 'unsent'], ['B', 'unsent']]);

  const next = await jobs.monthlySuggestion({ ...deps, today: day('2027-02-02') });
  assert.equal(slack.suggestions().length, 1, 'no second message');
  assert.deepEqual(next.recovered, ['A', 'B']);
  assert.deepEqual(await outcomes(store), [['A', 'suggested'], ['B', 'suggested']]);
});

test('only one of the two picks was marked: the other is fixed and both get the reminder', async () => {
  const { tables, store } = setup();
  const slack = fakeSlack();
  const deps = { store, members, post: slack.post, findSent: slack.findSent, organizerId: 'ORG' };
  const restore = failWhenMarkingSuggested(tables, { after: 1 });
  await assert.rejects(jobs.monthlySuggestion({ ...deps, today: day('2027-02-01') }));
  restore();
  assert.deepEqual(await outcomes(store), [['A', 'suggested'], ['B', 'unsent']]);

  await jobs.monthlySuggestion({ ...deps, today: day('2027-02-02') });
  assert.equal(slack.suggestions().length, 1);
  assert.deepEqual(await outcomes(store), [['A', 'suggested'], ['B', 'suggested']]);

  const { waiting } = await jobs.organizerReminder({ ...deps, today: day('2027-02-10') });
  assert.deepEqual(waiting, ['A', 'B']);
});

test('half-marked picks are fixed even without asking Slack', async () => {
  const { tables, store } = setup();
  const slack = fakeSlack();
  const restore = failWhenMarkingSuggested(tables, { after: 1 });
  await assert.rejects(jobs.monthlySuggestion({ store, members, post: slack.post, organizerId: 'ORG', today: day('2027-02-01') }));
  restore();
  await jobs.monthlySuggestion({ store, members, post: slack.post, organizerId: 'ORG', today: day('2027-02-02') });
  assert.equal(slack.inbox.length, 1);
  assert.deepEqual(await outcomes(store), [['A', 'suggested'], ['B', 'suggested']]);
});

test('a real Slack failure is still retried, and old picks are not left behind', async () => {
  const { store } = setup();
  const slack = fakeSlack();
  const failing = async () => { throw new Error('slack 500'); };
  await assert.rejects(jobs.monthlySuggestion({ store, members, post: failing, findSent: slack.findSent, organizerId: 'ORG', today: day('2027-02-01') }));
  assert.deepEqual(await outcomes(store), [['A', 'unsent'], ['B', 'unsent']]);

  // A, the first pick, left the company before the retry.
  const now = [member('B', { joinedOn: '2020-01-01' }), member('C', { joinedOn: '2021-01-01' })];
  await jobs.monthlySuggestion({ store, members: now, post: slack.post, findSent: slack.findSent, organizerId: 'ORG', today: day('2027-02-02') });
  assert.equal(slack.suggestions().length, 1);
  assert.deepEqual(await outcomes(store), [['A', 'not-sent'], ['B', 'suggested'], ['C', 'suggested']]);
  const { waiting } = await jobs.organizerReminder({ store, post: slack.post, organizerId: 'ORG', today: day('2027-02-10') });
  assert.deepEqual(waiting, ['B', 'C']);
});

test('Slack timed out and may or may not have the message: nothing is sent until it can be checked', async () => {
  const { store } = setup();
  const slack = fakeSlack();
  // The post reaches Slack but the answer never comes back.
  const timesOut = async (m) => { await slack.post(m); throw new Error('timeout'); };
  await assert.rejects(jobs.monthlySuggestion({ store, members, post: timesOut, findSent: slack.findSent, organizerId: 'ORG', today: day('2027-02-01') }));

  // Next workday Slack can't be asked either: send nothing.
  const cantAsk = async () => { throw new Error('slack down'); };
  await assert.rejects(
    jobs.monthlySuggestion({ store, members, post: slack.post, findSent: cantAsk, organizerId: 'ORG', today: day('2027-02-02') }),
    /Nothing sent; will check again next workday/,
  );
  assert.equal(slack.suggestions().length, 1);

  // The day after, Slack answers: the message was there all along.
  const r = await jobs.monthlySuggestion({ store, members, post: slack.post, findSent: slack.findSent, organizerId: 'ORG', today: day('2027-02-03') });
  assert.deepEqual(r.recovered, ['A', 'B']);
  assert.equal(slack.suggestions().length, 1);
});

test('daily check keeps going when the delivery check fails', async () => {
  const { store } = setup();
  await store.setHistory({ month: '2027-02', slackId: 'A', outcome: 'unsent' });
  const sent = [];
  const done = await quiet(() => jobs.dailyCheck({
    store, members, post: async (m) => sent.push(m), findSent: async () => { throw new Error('down'); }, organizerId: 'ORG', today: day('2027-02-02'),
  }));
  assert.match(done.errors.suggestion, /will check again/);
  assert.ok(done.roleQuestions.ask.length > 0);
  assert.equal(sent.filter((m) => m.channel === 'ORG').length, 0);
});

test('Slack lookup finds only the bot\'s own tagged message for that month', async () => {
  const pages = [
    { messages: [
      { user: 'BOT', metadata: { event_type: jobs.SUGGESTION_EVENT, event_payload: { month: '2027-01', picks: 'X,Y' } } },
      { user: 'SOMEONE', metadata: { event_type: jobs.SUGGESTION_EVENT, event_payload: { month: '2027-02', picks: 'FAKE' } } },
    ], response_metadata: { next_cursor: 'p2' } },
    { messages: [{ user: 'BOT', metadata: { event_type: jobs.SUGGESTION_EVENT, event_payload: { month: '2027-02', picks: 'A,B' } } }] },
  ];
  const calls = [];
  const client = {
    auth: { test: async () => ({ user_id: 'BOT' }) },
    conversations: {
      open: async ({ users }) => ({ channel: { id: `D_${users}` } }),
      history: async (args) => { calls.push(args); return pages[calls.length - 1]; },
    },
  };
  const findSent = createFindSent(client);
  assert.deepEqual(await findSent({ channel: 'ORG', month: '2027-02' }), { picks: ['A', 'B'] });
  assert.equal(calls[0].channel, 'D_ORG');
  assert.equal(calls[0].include_all_metadata, true);

  const empty = createFindSent({ ...client, conversations: { ...client.conversations, history: async () => ({ messages: [] }) } });
  assert.equal(await empty({ channel: 'ORG', month: '2027-02' }), null);
});

test('Slack lookup: more pages than the limit counts as "unknown", not "not found"', async () => {
  let calls = 0;
  const client = {
    auth: { test: async () => ({ user_id: 'BOT' }) },
    conversations: {
      open: async () => ({ channel: { id: 'D1' } }),
      // Every page is full of other messages and says there is another page.
      history: async () => {
        calls += 1;
        return { messages: [{ user: 'ORG', text: 'hi' }], response_metadata: { next_cursor: `p${calls + 1}` } };
      },
    },
  };
  const findSent = createFindSent(client, { maxPages: 2 });
  await assert.rejects(findSent({ channel: 'ORG', month: '2027-02' }), /there are more/);
  assert.equal(calls, 2);

  // And the monthly job then sends nothing.
  const { store } = setup();
  await store.setHistory({ month: '2027-02', slackId: 'A', outcome: 'unsent' });
  const sent = [];
  await assert.rejects(
    jobs.monthlySuggestion({ store, members, post: async (m) => sent.push(m), findSent, organizerId: 'ORG', today: day('2027-02-02') }),
    /Nothing sent/,
  );
  assert.equal(sent.length, 0);
});

test('Slack lookup only reads messages from the start of that month (Tokyo time)', async () => {
  const calls = [];
  const client = {
    auth: { test: async () => ({ user_id: 'BOT' }) },
    conversations: {
      open: async () => ({ channel: { id: 'D1' } }),
      history: async (args) => { calls.push(args); return { messages: [] }; },
    },
  };
  assert.equal(await createFindSent(client)({ channel: 'ORG', month: '2027-02' }), null);
  // 1 Feb 2027 00:00 Tokyo = 31 Jan 15:00 UTC; minus one day for safety.
  assert.equal(calls[0].oldest, String(Date.UTC(2027, 0, 30, 15) / 1000));
});

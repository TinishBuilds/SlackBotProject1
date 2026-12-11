const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeMembers } = require('../src/data/memberList');
const { parseRoles, parseHistory, parseSettings, rowsToObjects } = require('../src/data/parseRows');
const { organizerText, presenterMessage } = require('../src/slack/organizerMessage');

test('member list: accepts common field names and drops rows without an ID', () => {
  const members = normalizeMembers([
    { slack_id: 'U1', real_name: 'One', type: 'Intern', start_date: '2026-01-01' },
    { name: 'No ID' },
  ]);
  assert.deepEqual(members, [{ id: 'U1', name: 'One', category: 'Intern', joinedOn: '2026-01-01', leavingOn: null }]);
});

test('sheet rows: header row becomes field names', () => {
  assert.deepEqual(rowsToObjects([['month', 'slackId'], ['2026-05', 'U1']]), [{ month: '2026-05', slackId: 'U1' }]);
  assert.deepEqual(rowsToObjects(undefined), []);
});

test('roles, history and settings: bad rows are ignored, missing settings use defaults', () => {
  assert.deepEqual(parseRoles([{ slackId: 'U1', role: 'Executive' }, { slackId: 'U2', role: 'boss' }]), {
    U1: { role: 'executive', mentorId: null },
    U2: { role: null, mentorId: null },
  });
  assert.deepEqual(parseHistory([{ month: '2026-05', slackId: 'U1', outcome: 'Presented' }, { month: 'May', slackId: 'U2', outcome: 'presented' }]), [
    { month: '2026-05', memberId: 'U1', outcome: 'presented' },
  ]);
  const settings = parseSettings([{ key: 'executiveMonths', value: '12, 1, 2' }, { key: 'picksPerMonth', value: 'two' }]);
  assert.deepEqual(settings.executiveMonths, [12, 1, 2]);
  assert.equal(settings.picksPerMonth, 2);
});

test('organizer message: names, reasons and a ready message that says "selected"', () => {
  const result = {
    month: '2027-01',
    picks: [{ id: 'U1', reason: 'Reason one' }, { id: 'U2', reason: 'Reason two' }],
    nextInLine: [{ id: 'U3' }],
    notes: [],
  };
  const text = organizerText(result);
  assert.match(text, /January 2027/);
  assert.match(text, /<@U1>: Reason one/);
  assert.match(text, /Next in line: <@U3>/);
  assert.match(presenterMessage(result.picks[0], '2027-01'), /You have been selected/);
  assert.match(presenterMessage(result.picks[0], '2027-01', 'Hey {name}, {month}'), /^Hey <@U1>, January 2027$/);
});

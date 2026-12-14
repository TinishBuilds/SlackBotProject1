const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeMembers } = require('../src/data/memberList');
const { parseRoles, parseHistory, parseSettings, rowsToObjects, normalizeMonth } = require('../src/data/parseRows');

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

test('months typed into the Sheet in other formats still work', () => {
  assert.equal(normalizeMonth('2026/5/1'), '2026-05');
  assert.equal(normalizeMonth('2026-05-01'), '2026-05');
  assert.equal(normalizeMonth('May'), '');
});

test('settings: extra days off stay as text', () => {
  assert.deepEqual(parseSettings([{ key: 'extraDaysOff', value: '12-30, 12-31' }]).extraDaysOff, ['12-30', '12-31']);
});

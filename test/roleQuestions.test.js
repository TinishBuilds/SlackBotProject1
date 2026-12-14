const test = require('node:test');
const assert = require('node:assert/strict');
const { planRoleQuestions, answersToReview } = require('../src/selection/roleQuestions');
const { member } = require('./helpers');

const today = '2027-01-20';

test('asks people with no role who were never asked, newest joiners first', () => {
  const plan = planRoleQuestions({
    members: [member('Old', { joinedOn: '2020-01-01' }), member('New', { joinedOn: '2027-01-05' })],
    roleRows: [],
    todayIso: today,
  });
  assert.deepEqual(plan.ask, ['New', 'Old']);
});

test('never asks people whose role is already saved or typed into the Sheet', () => {
  const plan = planRoleQuestions({
    members: [member('Known')],
    roleRows: [{ slackId: 'Known', role: 'executive' }],
    todayIso: today,
  });
  assert.deepEqual(plan, { ask: [], remind: [], giveUp: [] });
});

test('reminds once after 7 days, then gives up 7 days later', () => {
  const members = [member('A'), member('B'), member('C'), member('D')];
  const roleRows = [
    { slackId: 'A', status: 'asked', askedOn: '2027-01-15' }, // 5 days: wait
    { slackId: 'B', status: 'asked', askedOn: '2027-01-13' }, // 7 days: remind
    { slackId: 'C', status: 'asked', askedOn: '2027-01-01', remindedOn: '2027-01-13' }, // give up
    { slackId: 'D', status: 'no-reply' }, // already given up: leave alone
  ];
  const plan = planRoleQuestions({ members, roleRows, todayIso: today });
  assert.deepEqual(plan, { ask: [], remind: ['B'], giveUp: ['C'] });
});

test('skips guests, future joiners and people who already left', () => {
  const plan = planRoleQuestions({
    members: [
      member('Guest', { category: 'Guest' }),
      member('Future', { joinedOn: '2027-02-01' }),
      member('Gone', { leavingOn: '2027-01-10' }),
    ],
    roleRows: [],
    todayIso: today,
  });
  assert.deepEqual(plan.ask, []);
});

test('sends at most roleQuestionsPerDay questions a day', () => {
  const members = ['A', 'B', 'C'].map((id) => member(id));
  const plan = planRoleQuestions({ members, roleRows: [], todayIso: today, settings: { roleQuestionsPerDay: 2 } });
  assert.equal(plan.ask.length, 2);
});

test('answers to review: answered and not yet approved', () => {
  const rows = [
    { slackId: 'A', answeredOn: '2027-01-02', approved: '' },
    { slackId: 'B', answeredOn: '2027-01-02', approved: 'yes' },
    { slackId: 'C', answeredOn: '' },
  ];
  assert.deepEqual(answersToReview(rows).map((r) => r.slackId), ['A']);
});

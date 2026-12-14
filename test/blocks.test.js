const test = require('node:test');
const assert = require('node:assert/strict');
const b = require('../src/slack/blocks');

const result = {
  month: '2027-01',
  picks: [{ id: 'U1', reason: 'Reason one' }, { id: 'U2', reason: 'Reason two' }],
  nextInLine: [{ id: 'U3' }],
  notes: ['A note'],
};

test('suggestion: names, reasons, buttons, next in line and the ready message', () => {
  const json = JSON.stringify(b.suggestionBlocks(result));
  assert.match(json, /January 2027/);
  assert.match(json, /<@U1>\*\\nReason one/);
  assert.match(json, /pick_confirmed/);
  assert.match(json, /Next in line: <@U3>/);
  assert.match(json, /You have been selected/);
  assert.match(json, /A note/);
});

test('ready message uses the template from settings', () => {
  assert.equal(b.presenterMessage('U1', '2027-01', '{name} さん、{month}'), '<@U1> さん、January 2027');
  assert.match(b.presenterMessage('U1', '2027-01', ''), /You have been selected/);
});

test("after a tap, that pick's buttons become a status line", () => {
  const blocks = b.suggestionBlocks(result);
  const afterCant = b.blocksAfterTap(blocks, '2027-01', 'U1', 'cant');
  const json = JSON.stringify(afterCant);
  assert.match(json, /can't present/);
  // "Replaced by…" stays so the replacement can be added later.
  const kept = afterCant.find((x) => x.block_id === 'pick_actions|2027-01|U1');
  assert.deepEqual(kept.elements.map((e) => e.action_id), ['pick_replaced']);
  // U2 is untouched.
  assert.ok(afterCant.find((x) => x.block_id === 'pick_actions|2027-01|U2').elements.length === 3);
  const afterReplace = b.blocksAfterTap(afterCant, '2027-01', 'U1', 'replaced', 'U9');
  assert.match(JSON.stringify(afterReplace), /replaced by <@U9>/);
  assert.ok(!afterReplace.some((x) => x.block_id === 'pick_actions|2027-01|U1'));
  assert.equal(afterReplace.filter((x) => x.block_id === 'pick_status|2027-01|U1').length, 1);
});

test('role question and review messages', () => {
  const q = b.roleQuestionBlocks();
  assert.equal(q.find((x) => x.block_id === 'role_question').elements.length, 4);
  const after = b.blocksAfterAnswer(q, 'role_question', 'Intern');
  assert.match(JSON.stringify(after), /Saved: Intern/);
  const review = b.roleSummaryBlocks([{ slackId: 'U1', role: 'intern', mentorSlackId: 'U2' }]);
  assert.match(JSON.stringify(review), /<@U1>: Intern, mentor <@U2>/);
  assert.match(JSON.stringify(b.blocksAfterReview(review, 'U1', 'Approved')), /Approved/);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const { pickPresenters, LEVEL } = require('../src/selection/pickPresenters');
const { normalizeMembers } = require('../src/data/memberList');
const { parseRoles, parseHistory, parseSettings } = require('../src/data/parseRows');
const { member, presented, couldNot } = require('./helpers');

const ids = (result) => result.picks.map((p) => p.id);

test('worked example from the proposal: January 2027 picks Aya then Ken', () => {
  const load = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'test-data', f), 'utf8'));
  const result = pickPresenters({
    members: normalizeMembers(load('members.json')),
    roles: parseRoles(load('roles.json')),
    history: parseHistory(load('history.json')),
    settings: parseSettings(load('settings.json')),
    targetMonth: '2027-01',
  });
  assert.deepEqual(ids(result), ['U_TEST_AYA', 'U_TEST_KEN']);
  assert.equal(result.picks[0].level, LEVEL.OWED);
  assert.equal(result.picks[1].level, LEVEL.EXECUTIVE_MONTH);
  // Sora presented in May 2026 and the guest is excluded.
  const everyone = [...ids(result), ...result.nextInLine.map((p) => p.id)];
  assert.ok(!everyone.includes('U_TEST_SORA'));
  assert.ok(!everyone.includes('U_TEST_GUEST'));
});

test('always picks 2 people, each with a reason', () => {
  const result = pickPresenters({ members: [member('A'), member('B'), member('C')], targetMonth: '2027-03' });
  assert.equal(result.picks.length, 2);
  result.picks.forEach((p) => assert.ok(p.reason.length > 0));
});

test('skips anyone who presented in the last 12 months', () => {
  const result = pickPresenters({
    members: [member('Recent'), member('A'), member('B')],
    history: [presented('Recent', '2026-06')],
    targetMonth: '2027-03',
  });
  assert.ok(!ids(result).includes('Recent'));
});

test('someone who presented exactly 12 months ago can be picked again', () => {
  const result = pickPresenters({
    members: [member('Old'), member('Recent')],
    history: [presented('Old', '2026-03'), presented('Recent', '2026-09')],
    settings: { picksPerMonth: 1 },
    targetMonth: '2027-03',
  });
  assert.deepEqual(ids(result), ['Old']);
});

test('relaxes the 12-month rule only when fewer than 2 people are left', () => {
  const result = pickPresenters({
    members: [member('A'), member('R1'), member('R2')],
    history: [presented('R1', '2026-10'), presented('R2', '2026-08')],
    targetMonth: '2027-03',
  });
  assert.deepEqual(ids(result), ['A', 'R2']);
  assert.match(result.notes[0], /relaxed/);
});

test("level 1: couldn't present last time goes first, even before executives", () => {
  const result = pickPresenters({
    members: [member('Exec1'), member('Exec2'), member('Owed')],
    roles: { Exec1: { role: 'executive' }, Exec2: { role: 'executive' } },
    history: [couldNot('Owed', '2026-11')],
    targetMonth: '2026-12',
  });
  assert.equal(ids(result)[0], 'Owed');
});

test("level 1 ends once they've presented", () => {
  const result = pickPresenters({
    members: [member('Done'), member('A'), member('B')],
    history: [couldNot('Done', '2026-01'), presented('Done', '2026-02')],
    settings: { skipIfPresentedWithinMonths: 0 },
    targetMonth: '2027-03',
  });
  assert.ok(result.picks.every((p) => p.level !== LEVEL.OWED));
});

test('level 2: executives move up in December and January only', () => {
  const people = [member('Exec', { joinedOn: '2010-01-01' }), member('A', { joinedOn: '2000-01-01' }), member('B', { joinedOn: '2000-01-01' })];
  const roles = { Exec: { role: 'executive' } };
  const jan = pickPresenters({ members: people, roles, targetMonth: '2027-01' });
  assert.equal(ids(jan)[0], 'Exec');
  const mar = pickPresenters({ members: people, roles, targetMonth: '2027-03' });
  assert.ok(!ids(mar).includes('Exec'));
});

test('level 3: new joiners present the month after joining, not the month they join', () => {
  const people = [member('Old1'), member('Old2'), member('NewLastMonth', { joinedOn: '2027-02-10' }), member('NewThisMonth', { joinedOn: '2027-03-01' })];
  const result = pickPresenters({ members: people, targetMonth: '2027-03' });
  assert.equal(ids(result)[0], 'NewLastMonth');
  assert.ok(![...ids(result), ...result.nextInLine.map((p) => p.id)].includes('NewThisMonth'));
});

test('level 3: a December joiner still goes first in February (after the executive month)', () => {
  const people = [member('Old1'), member('Old2'), member('DecJoiner', { joinedOn: '2026-12-05' })];
  const result = pickPresenters({ members: people, targetMonth: '2027-02' });
  assert.equal(ids(result)[0], 'DecJoiner');
  assert.equal(result.picks[0].level, LEVEL.NEW_JOINER);
});

test('level 4: leaving soon and never presented comes before everyone else', () => {
  const people = [member('A'), member('B'), member('Leaving', { joinedOn: '2025-01-01', leavingOn: '2027-04-30' })];
  const result = pickPresenters({ members: people, targetMonth: '2027-03' });
  assert.equal(ids(result)[0], 'Leaving');
  assert.equal(result.picks[0].level, LEVEL.LEAVING_SOON);
});

test('people who already left are never picked', () => {
  const people = [member('Gone', { leavingOn: '2027-02-28' }), member('A'), member('B')];
  const result = pickPresenters({ members: people, targetMonth: '2027-03' });
  assert.ok(!ids(result).includes('Gone'));
});

test('level 5: longest wait first, never-presented before presented', () => {
  const people = [member('Long'), member('Short'), member('Never', { joinedOn: '2024-01-01' })];
  const history = [presented('Long', '2024-01'), presented('Short', '2025-06')];
  const result = pickPresenters({ members: people, history, settings: { newerMemberMonths: 0 }, targetMonth: '2027-03' });
  assert.deepEqual(ids(result), ['Never', 'Long']);
});

test('pairing: second pick prefers the first pick\'s mentor or intern on the same level', () => {
  const people = [member('Mentor', { joinedOn: '2015-01-01' }), member('Other', { joinedOn: '2016-01-01' }), member('Intern', { joinedOn: '2018-01-01', category: 'Intern' })];
  const roles = { Intern: { role: 'intern', mentorId: 'Mentor' } };
  const result = pickPresenters({ members: people, roles, targetMonth: '2027-03' });
  assert.deepEqual(ids(result), ['Mentor', 'Intern']);
  assert.match(result.picks[1].reason, /mentor and intern/);
});

test('pairing: mixes experienced and newer when there is no mentor pair', () => {
  const people = [member('Old1', { joinedOn: '2015-01-01' }), member('Old2', { joinedOn: '2016-01-01' }), member('Newer', { joinedOn: '2026-11-01' })];
  // Without pairing the order would be Old1, Old2 (earliest joiners first).
  const result = pickPresenters({ members: people, settings: { newJoinerPriorityMonths: 0 }, targetMonth: '2027-03' });
  assert.deepEqual(ids(result), ['Old1', 'Newer']);
  assert.match(result.picks[1].reason, /experienced and newer/);
});

test('pairing never jumps a level', () => {
  const people = [member('Owed1'), member('Owed2'), member('Intern', { category: 'Intern' })];
  const roles = { Intern: { role: 'intern', mentorId: 'Owed1' } };
  const history = [couldNot('Owed1', '2027-01'), couldNot('Owed2', '2027-02')];
  const result = pickPresenters({ members: people, roles, history, targetMonth: '2027-03' });
  assert.deepEqual(ids(result), ['Owed1', 'Owed2']);
});

test('guests are excluded by default, and the list can be changed in settings', () => {
  const people = [member('Guest', { category: 'Guest' }), member('A')];
  const byDefault = pickPresenters({ members: people, targetMonth: '2027-03' });
  assert.deepEqual(ids(byDefault), ['A']);
  const allowed = pickPresenters({ members: people, settings: { excludedCategories: [] }, targetMonth: '2027-03' });
  assert.equal(allowed.picks.length, 2);
});

test('says so when fewer than 2 people can be picked', () => {
  const result = pickPresenters({ members: [member('Only')], targetMonth: '2027-03' });
  assert.equal(result.picks.length, 1);
  assert.match(result.notes.join(' '), /Only 1 of 2/);
});

test('same data always gives the same answer', () => {
  const people = ['C', 'A', 'B', 'D'].map((id) => member(id));
  const a = pickPresenters({ members: people, targetMonth: '2027-03' });
  const b = pickPresenters({ members: [...people].reverse(), targetMonth: '2027-03' });
  assert.deepEqual(ids(a), ids(b));
});

test("note for the organizer when someone couldn't present twice in a row", () => {
  const result = pickPresenters({
    members: [member('Twice'), member('A')],
    history: [couldNot('Twice', '2026-12'), couldNot('Twice', '2027-01')],
    targetMonth: '2027-02',
  });
  assert.equal(ids(result)[0], 'Twice');
  assert.match(result.notes.join(' '), /Twice couldn't present 2 times in a row/);
});

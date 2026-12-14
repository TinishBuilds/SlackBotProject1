// Tiny builders for made-up test people.
function member(id, extra = {}) {
  return { id, name: id, category: 'Full-time (mid-career)', joinedOn: '2020-01-01', leavingOn: null, ...extra };
}
function presented(memberId, month) {
  return { memberId, month, outcome: 'presented' };
}
function couldNot(memberId, month) {
  return { memberId, month, outcome: 'could-not' };
}
module.exports = { member, presented, couldNot };

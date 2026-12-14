// Rows shaped like the project's Google Sheet (as the Sheets API returns them:
// row 1 = headings, empty cells at the end of a row left out).
const test = require('node:test');
const assert = require('node:assert/strict');
const { rowsToObjects, parseRoles, parseHistory, parseSettings } = require('../src/data/parseRows');

test('the project Sheet layout reads correctly', () => {
  const roles = parseRoles(rowsToObjects([
    ['slackId', 'role', 'mentorSlackId', 'status', 'askedOn', 'remindedOn', 'answeredOn', 'approved'],
    ['U0EXAMPLE02', 'executive'],
    ['U0EXAMPLE03', 'intern', 'U0EXAMPLE04', 'answered', '2026-12-01', '', '2026-12-02'],
    ['U0EXAMPLE05', '', '', 'no-reply', '2026-06-01', '2026-06-08'],
  ]));
  assert.deepEqual(roles, {
    U0EXAMPLE02: { role: 'executive', mentorId: null },
    U0EXAMPLE03: { role: 'intern', mentorId: 'U0EXAMPLE04' },
    U0EXAMPLE05: { role: null, mentorId: null },
  });

  const history = parseHistory(rowsToObjects([
    ['month', 'slackId', 'outcome', 'note', 'updatedOn'],
    ['2025-03', 'U0EXAMPLE02', 'presented', 'Past record, added at setup', '2026-12-15'],
    ['2026-10', 'U0EXAMPLE07', 'could-not', 'Replaced by U0EXAMPLE08', '2026-10-07'],
    ['2027-01', 'U0EXAMPLE01', 'suggested', 'reason', '2027-01-05'],
  ]));
  assert.deepEqual(history.map((h) => [h.month, h.memberId, h.outcome]), [
    ['2025-03', 'U0EXAMPLE02', 'presented'],
    ['2026-10', 'U0EXAMPLE07', 'could-not'],
  ]);

  // Settings has a third "note" column, and messageTemplate's value is blank.
  const settings = parseSettings(rowsToObjects([
    ['key', 'value', 'note (ignored by the bot) / メモ（botは読みません）'],
    ['executiveMonths', '12,1', 'Months where executives go first'],
    ['extraDaysOff', '12-29,12-30,12-31,01-02,01-03', 'Company days off'],
    ['messageTemplate', '', 'Blank = built-in message'],
  ]));
  assert.deepEqual(settings.executiveMonths, [12, 1]);
  assert.deepEqual(settings.extraDaysOff, ['12-29', '12-30', '12-31', '01-02', '01-03']);
  assert.equal(settings.messageTemplate, '');
});

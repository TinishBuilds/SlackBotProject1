// Default settings. Every value can be changed in the Settings tab of the Sheet
// (or settings.json in test data) without touching code.
module.exports = {
  picksPerMonth: 2,
  // Skip anyone who presented within this many months.
  skipIfPresentedWithinMonths: 12,
  // Months where executives move up (12 = December, 1 = January).
  executiveMonths: [12, 1],
  // New joiners who haven't presented keep top priority for this many months after joining
  // (so a December joiner still goes first in February, after the executive month).
  newJoinerPriorityMonths: 3,
  // Someone who joined less than this many months ago counts as "newer" for pairing.
  newerMemberMonths: 6,
  // "Leaving soon" = leaving within this many months after the start of the target month.
  leavingSoonMonths: 2,
  // Member-list categories that are never picked. Open question for Asna.
  excludedCategories: ['Guest'],
  // After this many "can't present" in a row, the organizer gets a note.
  cantAlertCount: 2,
  // Day of the month for the reminder to the organizer (moves to the next workday if needed).
  reminderDay: 10,
  // Company days off besides weekends and Japanese public holidays, as MM-DD.
  extraDaysOff: ['12-29', '12-30', '12-31', '01-02', '01-03'],
  // Role and mentor question: remind after this many days, then give up after this many more.
  roleReminderDays: 7,
  roleGiveUpDays: 7,
  // Most role questions sent per day (spreads out the first round).
  roleQuestionsPerDay: 20,
  // Message the organizer sends to each presenter. Blank = built-in message.
  // {name} and {month} are filled in automatically.
  messageTemplate: '',
};

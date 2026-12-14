// The columns of each tab in the bot's Google Sheet (and of each test-data file).
// Row 1 of each tab must hold these names. Extra columns are kept but ignored.
module.exports = {
  Roles: ['slackId', 'role', 'mentorSlackId', 'status', 'askedOn', 'remindedOn', 'answeredOn', 'approved'],
  History: ['month', 'slackId', 'outcome', 'note', 'updatedOn'],
  Settings: ['key', 'value'],
};

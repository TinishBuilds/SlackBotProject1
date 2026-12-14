// All settings that differ between computers come from environment variables
// (a .env file). Nothing secret or personal is written in the code.

require('dotenv').config({ quiet: true });

function flag(value) {
  return ['1', 'true', 'yes', 'on'].includes(String(value || '').toLowerCase());
}

function loadConfig(env = process.env) {
  return {
    dryRun: flag(env.DRY_RUN),
    slackBotToken: env.SLACK_BOT_TOKEN,
    slackAppToken: env.SLACK_APP_TOKEN,
    organizerSlackId: env.ORGANIZER_SLACK_ID,
    memberListFile: env.MEMBER_LIST_FILE,
    dataSource: (env.DATA_SOURCE || 'sheet').toLowerCase(),
    localDataFolder: env.LOCAL_DATA_FOLDER || 'test-data',
    googleSheetId: env.GOOGLE_SHEET_ID,
    googleServiceAccountFile: env.GOOGLE_SERVICE_ACCOUNT_FILE,
    // When the daily check runs: 10:00 Tokyo time, Monday to Friday.
    // The code then decides what is due (1st workday, reminder day, role questions).
    cronSchedule: env.CRON_SCHEDULE || '0 10 * * 1-5',
  };
}

module.exports = { loadConfig };

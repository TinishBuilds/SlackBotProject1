// Starts the bot: connects to Slack and runs once a month (1st workday, 10:00 Tokyo).
// With DRY_RUN=true it prints the message instead of sending it.

const cron = require('node-cron');
const { App } = require('@slack/bolt');
const { loadConfig } = require('./config');
const { buildMonthlySuggestion } = require('./run');
const { isFirstWorkday, tokyoToday } = require('./selection/schedule');

async function runMonthly(app, config) {
  const today = tokyoToday();
  if (!isFirstWorkday(today.date)) return;
  const { text, blocks } = await buildMonthlySuggestion(config, today.month);
  if (config.dryRun || !app) {
    console.log(`[dry run] Message for the organizer:\n${text}`);
    return;
  }
  await app.client.chat.postMessage({ channel: config.organizerSlackId, text, blocks });
  console.log(`Sent ${today.month} suggestion to the organizer.`);
}

async function main() {
  const config = loadConfig();
  let app = null;
  if (!config.dryRun) {
    for (const key of ['slackBotToken', 'slackAppToken', 'organizerSlackId']) {
      if (!config[key]) throw new Error(`Missing setting: ${key}. See docs/SETUP.md`);
    }
    app = new App({ token: config.slackBotToken, appToken: config.slackAppToken, socketMode: true });
    await app.start();
    console.log('Connected to Slack.');
  }
  cron.schedule(config.cronSchedule, () => {
    runMonthly(app, config).catch((err) => console.error(`Monthly run failed: ${err.message}`));
  }, { timezone: 'Asia/Tokyo' });
  console.log(`Waiting for the monthly run (${config.cronSchedule}, Tokyo time).`);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}

module.exports = { runMonthly };

// Starts the bot: connects to Slack, listens for button taps, and checks each
// workday at 10:00 Tokyo time what is due (suggestion, reminder, role questions).
// With DRY_RUN=true it connects nothing and only prints what it would do.

const cron = require('node-cron');
const { App } = require('@slack/bolt');
const { loadConfig } = require('./config');
const { createStore } = require('./run');
const { readMemberList } = require('./data/memberList');
const { tokyoToday } = require('./selection/schedule');
const { blocksToText } = require('./slack/preview');
const { registerActions } = require('./actions');
const { createFindSent } = require('./slack/findSent');
const jobs = require('./jobs');

async function main() {
  const config = loadConfig();
  for (const key of ['memberListFile', 'organizerSlackId']) {
    if (!config[key]) throw new Error(`Missing setting: ${key}. See docs/SETUP.md`);
  }
  const store = createStore(config);
  let post;
  let findSent;

  if (config.dryRun) {
    post = async ({ channel, blocks }) => console.log(`[dry run] To ${channel}:\n${blocksToText(blocks)}\n`);
  } else {
    if (!config.slackBotToken || !config.slackAppToken) throw new Error('Missing Slack tokens. See docs/SETUP.md');
    const app = new App({
      token: config.slackBotToken,
      appToken: config.slackAppToken,
      socketMode: true,
      // No automatic resend: a retried post that had actually arrived would show up twice.
      // The daily check retries safely instead (see monthlySuggestion in jobs.js).
      clientOptions: { retryConfig: { retries: 0 } },
    });
    registerActions(app, { store, today: () => tokyoToday(), getMembers: () => readMemberList(config.memberListFile) });
    await app.start();
    post = (message) => app.client.chat.postMessage(message);
    findSent = createFindSent(app.client);
    console.log('Connected to Slack.');
  }

  const runDaily = async () => {
    try {
      // Read the member list fresh every time, so joins and leaves are picked up.
      const members = await readMemberList(config.memberListFile);
      const done = await jobs.dailyCheck({ store, members, post, findSent, organizerId: config.organizerSlackId, today: tokyoToday() });
      if (done.dayOff) return;
      for (const [job, message] of Object.entries(done.errors || {})) console.error(`${job} failed: ${message}`);
      console.log(`Daily check done: ${JSON.stringify({
        suggestionSent: !!(done.suggestion && done.suggestion.result),
        reminder: !!done.reminder,
        asked: done.roleQuestions ? done.roleQuestions.ask.length : 0,
      })}`);
    } catch (err) {
      console.error(`Daily check failed: ${err.message}`);
    }
  };

  cron.schedule(config.cronSchedule, runDaily, { timezone: 'Asia/Tokyo' });
  console.log(`Daily check scheduled (${config.cronSchedule}, Tokyo time).`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});

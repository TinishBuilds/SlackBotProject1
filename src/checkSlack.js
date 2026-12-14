// One-time check before going live: can the installed bot read back the hidden tag
// (message metadata) it puts on the monthly message? Without that, the bot can't
// tell whether a message was already sent, and would pause instead of retrying.
//
//   npm run check-slack -- U0123456789
//
// Sends ONE short test message to the Slack member ID you give (use your own ID
// or a test account, not Ochiai-san), then looks for it the same way the bot does.
// Touches neither the Sheet nor the monthly message.

const { webApi } = require('@slack/bolt');
const { loadConfig } = require('./config');
const { createFindSent } = require('./slack/findSent');
const { tokyoToday } = require('./selection/schedule');

const CHECK_EVENT = 'challenge_boundaries_check';

async function main() {
  const target = process.argv[2];
  if (!target) throw new Error('Give a Slack member ID to send the test message to, e.g. npm run check-slack -- U0123456789');
  const config = loadConfig();
  if (!config.slackBotToken) throw new Error('SLACK_BOT_TOKEN is missing in .env');

  const client = new webApi.WebClient(config.slackBotToken, { retryConfig: { retries: 0 } });
  const month = tokyoToday().month;
  await client.chat.postMessage({
    channel: target,
    text: 'Challenge Boundaries bot: setup check. You can ignore or delete this message.',
    metadata: { event_type: CHECK_EVENT, event_payload: { month, picks: 'CHECK' } },
  });
  const findSent = createFindSent(client, { eventType: CHECK_EVENT });
  const found = await findSent({ channel: target, month });
  if (found && found.picks[0] === 'CHECK') {
    console.log('✅ OK: the bot can find its tagged message. Safe retries will work.');
  } else {
    console.log('❌ The test message was sent, but the bot could not read its tag back.');
    console.log('   Check the app has the im:history scope and was reinstalled after adding it.');
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(`❌ Check failed: ${err.message}`);
  process.exitCode = 1;
});

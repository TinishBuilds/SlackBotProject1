// Dry run: shows who would be picked, without sending anything.
//   npm run dry-run                 -> this month
//   npm run dry-run -- 2027-01      -> a chosen month
// Uses .env if present. Without it, uses the made-up test data in test-data/.

const { loadConfig } = require('./config');
const { buildMonthlySuggestion } = require('./run');
const { tokyoToday } = require('./selection/schedule');

async function main() {
  const config = loadConfig();
  if (!config.memberListFile) {
    config.dataSource = 'local';
    config.memberListFile = 'test-data/members.json';
  }
  const month = process.argv[2] || tokyoToday().month;
  const { text, result } = await buildMonthlySuggestion(config, month);
  // Show names instead of Slack IDs, since Slack isn't there to turn IDs into names.
  const names = Object.fromEntries([...result.picks, ...result.nextInLine].map((p) => [p.id, p.name]));
  const readable = text.replace(/<@([^>]+)>/g, (whole, id) => (names[id] ? `@${names[id]}` : whole));
  console.log('DRY RUN: nothing was sent. This is what the organizer would get:\n');
  console.log(readable);
}

main().catch((err) => {
  console.error(`Dry run failed: ${err.message}`);
  process.exit(1);
});

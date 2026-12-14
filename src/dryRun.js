// Dry run: shows what the bot would send and save, without sending or saving anything.
//   npm run dry-run                    -> as if today
//   npm run dry-run -- 2027-01-04      -> as if it were that day
//   npm run dry-run -- 2027-01         -> just the monthly suggestion for that month
// Uses .env if present. Without it, uses the made-up test data in test-data/.

const { loadConfig } = require('./config');
const { createStore } = require('./run');
const { readMemberList } = require('./data/memberList');
const { tokyoToday } = require('./selection/schedule');
const { blocksToText } = require('./slack/preview');
const jobs = require('./jobs');

function dayFromArg(arg) {
  if (!arg) return tokyoToday();
  if (/^\d{4}-\d{2}$/.test(arg)) return { month: arg, iso: `${arg}-01`, date: new Date(`${arg}-01T00:00:00Z`) };
  if (/^\d{4}-\d{2}-\d{2}$/.test(arg)) return { month: arg.slice(0, 7), iso: arg, date: new Date(`${arg}T00:00:00Z`) };
  throw new Error('Use a month (2027-01) or a day (2027-01-04)');
}

async function main() {
  const config = loadConfig();
  if (!config.memberListFile) {
    config.dataSource = 'local';
    config.memberListFile = 'test-data/members.json';
  }
  const arg = process.argv[2];
  const today = dayFromArg(arg);
  const members = await readMemberList(config.memberListFile);
  const names = Object.fromEntries(members.map((m) => [m.id, m.name]));
  const organizerId = config.organizerSlackId || 'organizer';
  names[organizerId] = names[organizerId] || 'Ochiai-san';
  const store = createStore(config, { dryRun: true, today: () => today.iso });
  const post = async ({ channel, blocks }) => {
    console.log(`\n📨 To @${names[channel] || channel}:\n${blocksToText(blocks, names)}\n`);
  };

  console.log(`DRY RUN for ${today.iso}: nothing is sent or saved.`);
  const deps = { store, members, post, organizerId, today };
  const done = /^\d{4}-\d{2}$/.test(arg || '') ? { suggestion: await jobs.monthlySuggestion(deps) } : await jobs.dailyCheck(deps);
  if (done.suggestion && done.suggestion.skipped) console.log(done.suggestion.skipped);
  if (done.dayOff) console.log('Day off (weekend or holiday): nothing would happen.');
  else if (!done.suggestion && !done.reminder) console.log('(Not the 1st workday or reminder day, so only role questions were checked.)');
}

main().catch((err) => {
  console.error(`Dry run failed: ${err.message}`);
  process.exit(1);
});

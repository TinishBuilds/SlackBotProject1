// The bot's scheduled jobs. Each one takes everything it needs as arguments
// (data store, member list, a "post" function, today's date), so they can be
// tested and dry-run without Slack or Google.

const { pickPresenters } = require('./selection/pickPresenters');
const { planRoleQuestions, answersToReview } = require('./selection/roleQuestions');
const { isWorkday, isReminderDay } = require('./selection/schedule');
const blocks = require('./slack/blocks');

// From the 1st workday: pick presenters and send the suggestion, plus role answers to check.
// Runs every workday but only sends once a month. If sending fails, it tries again
// the next workday. Order matters:
//   1. save the picks as "unsent"   (Sheet down? stop here, nothing was sent)
//   2. send the Slack message        (Slack down? stays "unsent", retried next workday)
//   3. mark the picks "suggested"    (only now does the month count as sent)
async function monthlySuggestion({ store, members, post, organizerId, today }) {
  const month = today.month;
  const existing = await store.getMonthRows(month);
  if (existing.some((r) => String(r.outcome).trim() !== 'unsent')) {
    return { skipped: `A suggestion for ${month} was already made.` };
  }

  const [roles, history, settings] = await Promise.all([store.getRoles(), store.getHistory(), store.getSettings()]);
  const result = pickPresenters({ members, roles, history, settings, targetMonth: month });

  for (const p of result.picks) {
    await store.setHistory({ month, slackId: p.id, outcome: 'unsent', note: p.reason });
  }
  await post({
    channel: organizerId,
    text: blocks.suggestionText(result),
    blocks: blocks.suggestionBlocks(result, settings.messageTemplate),
  });
  for (const p of result.picks) {
    await store.setHistory({ month, slackId: p.id, outcome: 'suggested' });
  }

  // Role answers are extra: a failure here is logged and doesn't undo the suggestion.
  const toReview = answersToReview(await store.getRoleRows());
  let reviewFailed = 0;
  // One header plus up to 49 reviews per message (Slack allows 50 blocks).
  for (let i = 0; i < toReview.length; i += 49) {
    try {
      await post({ channel: organizerId, text: 'New role answers to check', blocks: blocks.roleSummaryBlocks(toReview.slice(i, i + 49)) });
    } catch (err) {
      reviewFailed += 1;
      console.error(`Could not send role answers to check: ${err.message}`);
    }
  }
  return { result, reviewed: toReview.length, reviewFailed };
}

// Around the 10th: remind the organizer about picks with no tap yet.
async function organizerReminder({ store, post, organizerId, today }) {
  const rows = await store.getMonthRows(today.month);
  const waiting = rows.filter((r) => String(r.outcome).trim() === 'suggested').map((r) => String(r.slackId).trim());
  if (!waiting.length) return { waiting };
  await post({
    channel: organizerId,
    text: 'Challenge Boundaries reminder',
    blocks: blocks.reminderBlocks(today.month, waiting),
  });
  return { waiting };
}

// Every workday: ask new people their role and mentor, remind once, then stop.
async function roleQuestions({ store, members, post, today }) {
  const [roleRows, settings] = await Promise.all([store.getRoleRows(), store.getSettings()]);
  const plan = planRoleQuestions({ members, roleRows, todayIso: today.iso, settings });
  // One person's message failing (for example a deactivated account) must not stop the rest.
  const trySend = async (id, message) => {
    try {
      await post({ channel: id, ...message });
      return true;
    } catch (err) {
      console.error(`Could not message ${id}: ${err.message}`);
      return false;
    }
  };
  for (const id of plan.ask) {
    if (await trySend(id, { text: 'Quick question about Challenge Boundaries', blocks: blocks.roleQuestionBlocks() })) {
      await store.updateRole(id, { status: 'asked', askedOn: today.iso });
    }
  }
  for (const id of plan.remind) {
    if (await trySend(id, { text: 'Reminder: quick question about Challenge Boundaries', blocks: blocks.roleQuestionBlocks({ reminder: true }) })) {
      await store.updateRole(id, { remindedOn: today.iso });
    }
  }
  for (const id of plan.giveUp) {
    // Treated as a regular member from now on. A role can still be typed into the Sheet.
    await store.updateRole(id, { status: 'no-reply' });
  }
  return plan;
}

// Runs once each workday morning and decides what is due today.
// Each job runs on its own: one failing doesn't stop the others.
async function dailyCheck(deps) {
  const settings = await deps.store.getSettings();
  // Nothing is sent on weekends, Japanese public holidays or extra days off.
  if (!isWorkday(deps.today.date, settings.extraDaysOff)) return { dayOff: true };
  const done = { errors: {} };
  const attempt = async (name, fn) => {
    try {
      done[name] = await fn();
    } catch (err) {
      done.errors[name] = err.message;
      console.error(`${name} failed: ${err.message}`);
    }
  };
  await attempt('suggestion', () => monthlySuggestion(deps));
  if (isReminderDay(deps.today.date, settings.reminderDay, settings.extraDaysOff)) {
    await attempt('reminder', () => organizerReminder(deps));
  }
  await attempt('roleQuestions', () => roleQuestions(deps));
  return done;
}

module.exports = { monthlySuggestion, organizerReminder, roleQuestions, dailyCheck };

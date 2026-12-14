// The bot's scheduled jobs. Each one takes everything it needs as arguments
// (data store, member list, a "post" function, today's date), so they can be
// tested and dry-run without Slack or Google.

const { pickPresenters } = require('./selection/pickPresenters');
const { planRoleQuestions, answersToReview } = require('./selection/roleQuestions');
const { isWorkday, isReminderDay } = require('./selection/schedule');
const blocks = require('./slack/blocks');

// Marks the month's Slack message so the bot can find it again later.
const SUGGESTION_EVENT = 'challenge_boundaries_suggestion';

const outcomeOf = (r) => String(r.outcome).trim();
const idOf = (r) => String(r.slackId).trim();

// From the 1st workday: pick presenters and send the suggestion, plus role answers to check.
// Runs every workday but sends only once a month.
//
// Order of steps:
//   1. save the picks as "unsent"   (Sheet down? stop here, nothing was sent)
//   2. send the Slack message, tagged with the month and the picks
//   3. mark the picks "suggested"
//
// If a step fails, the next workday works out what really happened:
//   - "unsent" rows but Slack has the tagged message -> it was sent: mark those picks
//     "suggested" (no second message)
//   - "unsent" rows and Slack has no such message   -> it wasn't sent: send again
//   - some picks "suggested", others still "unsent"  -> it was sent: fix the rest
//   - can't ask Slack (Slack down, timeout)          -> send nothing today, check again
//     next workday. A late message is better than a double one.
//
// findSent({ channel, month }) asks Slack for the tagged message. It returns
// { picks: [ids] } or null, and throws if it can't tell.
async function monthlySuggestion({ store, members, post, findSent, organizerId, today }) {
  const month = today.month;
  const rows = (await store.getMonthRows(month)).filter((r) => outcomeOf(r) !== 'not-sent');
  const unsent = rows.filter((r) => outcomeOf(r) === 'unsent');
  const settled = rows.filter((r) => outcomeOf(r) !== 'unsent');

  if (rows.length) {
    let sent = null;
    if (findSent) {
      try {
        sent = await findSent({ channel: organizerId, month });
      } catch (err) {
        throw new Error(`Couldn't check whether the ${month} suggestion was already sent (${err.message}). Nothing sent; will check again next workday.`);
      }
    }
    // A "suggested" row is only written after Slack accepted the message, so it proves delivery too.
    if (sent || settled.length) {
      const deliveredIds = sent ? sent.picks : [...settled, ...unsent].map(idOf);
      const fixed = await finishDelivery(store, month, deliveredIds, unsent);
      if (!fixed.length) return { skipped: `A suggestion for ${month} was already made.` };
      return { recovered: fixed, skipped: `A suggestion for ${month} was already sent. Fixed the saved status of ${fixed.length} pick(s).` };
    }
    // Rows say "unsent" and Slack has no message: the earlier send really failed. Send again below.
  }

  const [roles, history, settings] = await Promise.all([store.getRoles(), store.getHistory(), store.getSettings()]);
  const result = pickPresenters({ members, roles, history, settings, targetMonth: month });
  const pickIds = result.picks.map((p) => p.id);

  for (const p of result.picks) {
    await store.setHistory({ month, slackId: p.id, outcome: 'unsent', note: p.reason });
  }
  // Picks from an earlier failed attempt that weren't picked this time.
  for (const r of unsent) {
    if (!pickIds.includes(idOf(r))) await store.setHistory({ month, slackId: idOf(r), outcome: 'not-sent' });
  }
  await post({
    channel: organizerId,
    text: blocks.suggestionText(result),
    blocks: blocks.suggestionBlocks(result, settings.messageTemplate),
    metadata: { event_type: SUGGESTION_EVENT, event_payload: { month, picks: pickIds.join(',') } },
  });
  for (const id of pickIds) {
    await store.setHistory({ month, slackId: id, outcome: 'suggested' });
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

// Slack accepted the message: make sure every pick in it is "suggested",
// and any other "unsent" row from an earlier attempt is "not-sent".
async function finishDelivery(store, month, deliveredIds, unsent) {
  const fixed = [];
  for (const r of unsent) {
    const id = idOf(r);
    const outcome = deliveredIds.includes(id) ? 'suggested' : 'not-sent';
    await store.setHistory({ month, slackId: id, outcome });
    if (outcome === 'suggested') fixed.push(id);
  }
  return fixed;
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

module.exports = { SUGGESTION_EVENT, monthlySuggestion, organizerReminder, roleQuestions, dailyCheck };

// What happens when someone taps a button. The saving part is plain functions
// (tested in test/actions.test.js); registerActions() connects them to Slack.

const blocks = require('./slack/blocks');
const { ROLES } = require('./data/parseRows');

// ---- Organizer taps on the monthly suggestion ----

async function recordConfirmed(store, { month, id }) {
  await store.setHistory({ month, slackId: id, outcome: 'presented' });
}

async function recordCant(store, { month, id }) {
  await store.setHistory({ month, slackId: id, outcome: 'could-not', note: 'Could not present' });
}

async function recordReplaced(store, { month, id, replacementId }) {
  const rows = await store.getMonthRows(month);
  if (!replacementId || replacementId === id || rows.some(r =>
    String(r.slackId).trim() === replacementId && ['suggested', 'presented'].includes(String(r.outcome).trim())
  )) throw new Error('Choose a different person who is not already presenting this month.');
  await store.setHistory({ month, slackId: id, outcome: 'could-not', note: `Replaced by ${replacementId}` });
  await store.setHistory({ month, slackId: replacementId, outcome: 'presented', note: `Replaced ${id}` });
}

// ---- Member answers to the role and mentor question ----

async function recordRole(store, { id, role, todayIso }) {
  if (!ROLES.includes(role)) throw new Error(`Unknown role: ${role}`);
  await store.updateRole(id, { role, status: 'answered', answeredOn: todayIso, approved: '' });
}

async function recordMentor(store, { id, mentorId, todayIso }) {
  await store.updateRole(id, { mentorSlackId: mentorId || '', answeredOn: todayIso, approved: '' });
}

// ---- Organizer review of role answers ----

async function recordReview(store, { value }) {
  const [choice, id] = String(value).split('|');
  if (choice === 'ok') {
    await store.updateRole(id, { approved: 'yes' });
    return { id, text: 'Approved' };
  }
  if (!ROLES.includes(choice)) throw new Error(`Unknown review choice: ${choice}`);
  await store.updateRole(id, { role: choice, approved: 'fixed' });
  return { id, text: `Changed to ${blocks.ROLE_LABELS[choice]}` };
}

// ---- Slack wiring ----

function registerActions(app, { store, today }) {
  const updateMessage = (client, body, newBlocks) => client.chat.update({
    channel: body.channel.id,
    ts: body.message.ts,
    text: body.message.text,
    blocks: newBlocks,
  });

  const safely = (handler) => async (args) => {
    await args.ack();
    try {
      await handler(args);
    } catch (err) {
      console.error(`Could not save a tap: ${err.message}`);
      await args.client.chat.postEphemeral({
        channel: args.body.channel.id,
        user: args.body.user.id,
        text: `Sorry, that didn't save (${err.message}). Please try again or fix it in the Sheet.`,
      }).catch(() => {});
    }
  };

  app.action('pick_confirmed', safely(async ({ action, body, client }) => {
    const pick = blocks.parsePickValue(action.value);
    await recordConfirmed(store, pick);
    await updateMessage(client, body, blocks.blocksAfterTap(body.message.blocks, pick.month, pick.id, 'confirmed'));
  }));

  app.action('pick_cant', safely(async ({ action, body, client }) => {
    const pick = blocks.parsePickValue(action.value);
    await recordCant(store, pick);
    await updateMessage(client, body, blocks.blocksAfterTap(body.message.blocks, pick.month, pick.id, 'cant'));
  }));

  app.action('pick_replaced', safely(async ({ action, body, client }) => {
    const [, month, id] = action.block_id.split('|');
    const replacementId = action.selected_user;
    await recordReplaced(store, { month, id, replacementId });
    await updateMessage(client, body, blocks.blocksAfterTap(body.message.blocks, month, id, 'replaced', replacementId));
  }));

  app.action(/^role_answer_/, safely(async ({ action, body, client }) => {
    await recordRole(store, { id: body.user.id, role: action.value, todayIso: today().iso });
    await updateMessage(client, body, blocks.blocksAfterAnswer(body.message.blocks, 'role_question', blocks.ROLE_LABELS[action.value]));
  }));

  app.action('mentor_answer', safely(async ({ action, body, client }) => {
    await recordMentor(store, { id: body.user.id, mentorId: action.selected_user, todayIso: today().iso });
    await updateMessage(client, body, blocks.blocksAfterAnswer(body.message.blocks, 'mentor_question', `<@${action.selected_user}>`));
  }));

  app.action('mentor_unsure', safely(async ({ body, client }) => {
    await recordMentor(store, { id: body.user.id, mentorId: '', todayIso: today().iso });
    await updateMessage(client, body, blocks.blocksAfterAnswer(body.message.blocks, 'mentor_question', 'Not sure / no mentor'));
  }));

  app.action('role_review', safely(async ({ action, body, client }) => {
    const { id, text } = await recordReview(store, { value: action.selected_option.value });
    await updateMessage(client, body, blocks.blocksAfterReview(body.message.blocks, id, `<@${id}>: ${text}`));
  }));
}

module.exports = { recordConfirmed, recordCant, recordReplaced, recordRole, recordMentor, recordReview, registerActions };

// Every Slack message the bot sends, built as Slack "blocks".
// Pure functions: data in, message out. Tested in test/blocks.test.js.

const { monthLabel } = require('../selection/months');
const { ROLES } = require('../data/parseRows');

const DEFAULT_TEMPLATE = [
  'Hi {name}! You have been selected to present at Challenge Boundaries in {month}.',
  "If you can't make it, please find someone to take your place and let the organizer know. You'll then present the month after.",
  'Thank you!',
].join('\n');

const ROLE_LABELS = {
  executive: 'Executive',
  employee: 'Employee',
  'part-time': 'Part-time',
  intern: 'Intern',
};

const mention = (id) => `<@${id}>`;
const text = (t) => ({ type: 'mrkdwn', text: t });
const plain = (t) => ({ type: 'plain_text', text: t, emoji: true });
const section = (t, extra = {}) => ({ type: 'section', text: text(t), ...extra });
const context = (t, extra = {}) => ({ type: 'context', elements: [text(t)], ...extra });
const button = (label, actionId, value, style) => ({
  type: 'button', text: plain(label), action_id: actionId, value, ...(style ? { style } : {}),
});

function fillTemplate(template, values) {
  return template.replace(/\{(\w+)\}/g, (whole, key) => (key in values ? values[key] : whole));
}

function presenterMessage(id, month, template = DEFAULT_TEMPLATE) {
  return fillTemplate(template || DEFAULT_TEMPLATE, { name: mention(id), month: monthLabel(month) });
}

// Value carried by each pick's buttons: "2027-01|U123".
const pickValue = (month, id) => `${month}|${id}`;
function parsePickValue(value) {
  const [month, id] = String(value).split('|');
  return { month, id };
}

// ---- Monthly suggestion to the organizer -----------------------------------

function pickActions(month, id) {
  return {
    type: 'actions',
    block_id: `pick_actions|${month}|${id}`,
    elements: [
      button('Confirmed', 'pick_confirmed', pickValue(month, id), 'primary'),
      button("Can't present", 'pick_cant', pickValue(month, id)),
      {
        type: 'users_select',
        action_id: 'pick_replaced',
        placeholder: plain('Replaced by…'),
      },
    ],
  };
}

function suggestionBlocks(result, template) {
  const { month } = result;
  const blocks = [{ type: 'header', text: plain(`Challenge Boundaries: ${monthLabel(month)}`) }];
  if (!result.picks.length) {
    blocks.push(section('No one could be picked this month. Please check the member list.'));
  }
  result.picks.forEach((p, i) => {
    blocks.push(section(`*${i + 1}. ${mention(p.id)}*\n${p.reason}`));
    blocks.push(pickActions(month, p.id));
  });
  if (result.notes.length) blocks.push(context(result.notes.map((n) => `⚠️ ${n}`).join('\n')));
  if (result.nextInLine.length) {
    blocks.push(context(`Next in line: ${result.nextInLine.map((p) => mention(p.id)).join(', ')}`));
  }
  if (result.picks.length) {
    blocks.push({ type: 'divider' });
    blocks.push(section('*Ready message to send them* (copy and paste):'));
    result.picks.forEach((p) => blocks.push(section('```' + presenterMessage(p.id, month, template) + '```')));
    blocks.push(context('Tap a button when you hear back. Every tap is saved for next month.'));
  }
  return blocks;
}

function suggestionText(result) {
  const names = result.picks.map((p) => mention(p.id)).join(' and ');
  return `Challenge Boundaries ${monthLabel(result.month)}: suggested presenters ${names || '(none)'}`;
}

// After a tap: swap that pick's buttons for a short status line.
const STATUS_TEXT = {
  confirmed: (id) => `✅ ${mention(id)} confirmed`,
  cant: (id) => `⏭️ ${mention(id)} can't present. They go first next month. Pick "Replaced by…" when you know who takes their place.`,
  replaced: (id, by) => `🔁 ${mention(id)} replaced by ${mention(by)}. ${mention(id)} goes first next month.`,
};

function blocksAfterTap(blocks, month, id, status, replacementId, warnings = []) {
  const actionsId = `pick_actions|${month}|${id}`;
  const statusId = `pick_status|${month}|${id}`;
  return blocks.flatMap((block) => {
    if (block.block_id === statusId) return []; // an older status line is replaced
    if (block.block_id !== actionsId) return [block];
    const warning = warnings.length ? `\n⚠️ Please check ${mention(replacementId)}: ${warnings.join('; ')}` : '';
    const statusBlock = context(STATUS_TEXT[status](id, replacementId) + warning, { block_id: statusId });
    if (status === 'cant') {
      // Keep "Replaced by…" so the organizer can add the replacement later.
      return [statusBlock, { ...block, elements: block.elements.filter((e) => e.action_id === 'pick_replaced') }];
    }
    return [statusBlock];
  });
}

// ---- Reminder on the 10th ---------------------------------------------------

function reminderBlocks(month, waitingIds) {
  return [
    section(`👋 Reminder for Challenge Boundaries ${monthLabel(month)}: still waiting to hear from ${waitingIds.map(mention).join(' and ')}.`),
    context('Tap a button on the first message of the month when you know.'),
  ];
}

// ---- Role and mentor question to members --------------------------------------

function roleQuestionBlocks({ reminder = false } = {}) {
  const intro = reminder
    ? 'Just a reminder 🙂 Two quick taps help us plan Challenge Boundaries fairly.'
    : 'Hi! Two quick taps help us plan Challenge Boundaries (the talks at Tokyo Shime-kai) fairly. We only ask once.';
  return [
    section(intro),
    section('*1. What is your role?*'),
    {
      type: 'actions',
      block_id: 'role_question',
      elements: ROLES.map((r) => button(ROLE_LABELS[r], `role_answer_${r}`, r)),
    },
    section('*2. Who is your mentor?*'),
    {
      type: 'actions',
      block_id: 'mentor_question',
      elements: [
        { type: 'users_select', action_id: 'mentor_answer', placeholder: plain('Pick your mentor') },
        button("I'm not sure / no mentor", 'mentor_unsure', 'unsure'),
      ],
    },
  ];
}

// Swap one question's buttons for "Saved: …".
function blocksAfterAnswer(blocks, blockId, savedText) {
  return blocks.map((block) => (block.block_id === blockId ? context(`✅ Saved: ${savedText}`, { block_id: blockId }) : block));
}

// ---- Monthly summary of role answers, for the organizer to approve or fix ----------

function describeRole(row) {
  const role = ROLE_LABELS[row.role] || 'No role';
  const mentor = row.mentorSlackId ? `, mentor ${mention(row.mentorSlackId)}` : '';
  return `${mention(row.slackId)}: ${role}${mentor}`;
}

function roleSummaryBlocks(rows) {
  const blocks = [
    section(`*New role answers to check (${rows.length})*\nThe bot already uses them. Tap ✓ if right, or pick the correct role.`),
  ];
  for (const row of rows) {
    blocks.push({
      type: 'section',
      block_id: `role_review|${row.slackId}`,
      text: text(describeRole(row)),
      accessory: {
        type: 'overflow',
        action_id: 'role_review',
        options: [
          { text: plain('✓ Looks right'), value: `ok|${row.slackId}` },
          ...ROLES.map((r) => ({ text: plain(`Change to ${ROLE_LABELS[r]}`), value: `${r}|${row.slackId}` })),
        ],
      },
    });
  }
  return blocks;
}

function blocksAfterReview(blocks, slackId, savedText) {
  return blocks.map((block) => (block.block_id === `role_review|${slackId}`
    ? context(`✅ ${savedText}`, { block_id: block.block_id })
    : block));
}

module.exports = {
  DEFAULT_TEMPLATE,
  ROLE_LABELS,
  fillTemplate,
  presenterMessage,
  parsePickValue,
  suggestionBlocks,
  suggestionText,
  blocksAfterTap,
  reminderBlocks,
  roleQuestionBlocks,
  blocksAfterAnswer,
  describeRole,
  roleSummaryBlocks,
  blocksAfterReview,
};

// Builds the Slack message sent to the organizer. Pure functions: text in, text out.

const { monthLabel } = require('../selection/months');

const DEFAULT_TEMPLATE = [
  'Hi {name}! You have been selected to present at Challenge Boundaries in {month}.',
  "If you can't make it, please find someone to take your place and let the organizer know. You'll then present the month after.",
  'Thank you!',
].join('\n');

function mention(id) {
  return `<@${id}>`;
}

function fillTemplate(template, values) {
  return template.replace(/\{(\w+)\}/g, (whole, key) => (key in values ? values[key] : whole));
}

// The message the organizer can copy and send to each presenter.
function presenterMessage(pick, month, template = DEFAULT_TEMPLATE) {
  return fillTemplate(template, { name: mention(pick.id), month: monthLabel(month) });
}

// Plain text version (used for dry runs and as the Slack notification text).
function organizerText(result, template = DEFAULT_TEMPLATE) {
  const lines = [`*Challenge Boundaries: ${monthLabel(result.month)}*`, ''];
  if (!result.picks.length) {
    lines.push('No one could be picked this month. Please check the member list.');
  } else {
    lines.push('Suggested presenters:');
    result.picks.forEach((p, i) => lines.push(`${i + 1}. ${mention(p.id)}: ${p.reason}`));
  }
  if (result.notes.length) {
    lines.push('', ...result.notes.map((n) => `Note: ${n}`));
  }
  if (result.nextInLine.length) {
    lines.push('', `Next in line: ${result.nextInLine.map((p) => mention(p.id)).join(', ')}`);
  }
  if (result.picks.length) {
    lines.push('', 'Ready message to send them:');
    result.picks.forEach((p) => lines.push('```' + presenterMessage(p, result.month, template) + '```'));
  }
  return lines.join('\n');
}

// Same content as Slack "blocks" so it looks tidy in Slack.
function organizerBlocks(result, template = DEFAULT_TEMPLATE) {
  return [
    { type: 'header', text: { type: 'plain_text', text: `Challenge Boundaries: ${monthLabel(result.month)}` } },
    { type: 'section', text: { type: 'mrkdwn', text: organizerText(result, template).split('\n').slice(2).join('\n') } },
  ];
}

module.exports = { DEFAULT_TEMPLATE, fillTemplate, presenterMessage, organizerText, organizerBlocks };

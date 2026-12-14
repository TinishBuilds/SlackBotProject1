// Turns Slack blocks into plain text, for dry runs in the terminal.

function elementText(el) {
  if (el.type === 'button') return `[${el.text.text}]`;
  if (el.type === 'users_select') return `[${el.placeholder.text} ▾]`;
  if (el.type === 'overflow') return `[⋯ ${el.options.map((o) => o.text.text).join(' / ')}]`;
  return el.text || '';
}

function blocksToText(blocks, names = {}) {
  const lines = [];
  for (const b of blocks) {
    if (b.type === 'header') lines.push(`=== ${b.text.text} ===`);
    else if (b.type === 'section') lines.push(b.text.text + (b.accessory ? `  ${elementText(b.accessory)}` : ''));
    else if (b.type === 'context') lines.push(...b.elements.map((e) => `  (${e.text})`));
    else if (b.type === 'actions') lines.push(`  ${b.elements.map(elementText).join(' ')}`);
    else if (b.type === 'divider') lines.push('---');
  }
  return lines.join('\n').replace(/<@([^>]+)>/g, (whole, id) => `@${names[id] || id}`);
}

module.exports = { blocksToText };

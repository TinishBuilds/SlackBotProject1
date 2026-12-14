// Asks Slack whether this month's suggestion is already in the organizer's DM.
// The bot tags that message with the month and the picks (Slack "message metadata"),
// so it can find it again after a crash, a timeout or a failed Sheet save.
//
// Returns { picks: [ids] } if found, null only if the whole month was checked.
// Throws if it can't tell (Slack can't be asked, or too many messages to check),
// so the caller sends nothing rather than risk a second message.

const { SUGGESTION_EVENT } = require('../jobs');

// Start of the month in Tokyo, minus one day for safety, as a Slack timestamp.
function monthStartTs(month) {
  const start = Date.parse(`${month}-01T00:00:00+09:00`) - 86400000;
  return String(Math.floor(start / 1000));
}

function createFindSent(client, { maxPages = 20, eventType = SUGGESTION_EVENT } = {}) {
  let botUserId = null;
  return async function findSent({ channel, month }) {
    if (!botUserId) botUserId = (await client.auth.test()).user_id;
    // Posting to a person's ID goes to the bot's DM with them. Find that DM.
    const dm = await client.conversations.open({ users: channel });
    let cursor;
    let pages = 0;
    do {
      if (pages >= maxPages) {
        // Not everything was checked, so "not found" would be a guess. Treat it as unknown.
        throw new Error(`checked ${pages} pages of messages and there are more`);
      }
      const page = await client.conversations.history({
        channel: dm.channel.id,
        limit: 100,
        cursor,
        oldest: monthStartTs(month), // the message can't be older than the month itself
        include_all_metadata: true,
      });
      pages += 1;
      for (const message of page.messages || []) {
        const meta = message.metadata;
        if (message.user === botUserId && meta && meta.event_type === eventType
          && meta.event_payload && meta.event_payload.month === month) {
          return { picks: String(meta.event_payload.picks || '').split(',').filter(Boolean) };
        }
      }
      cursor = page.response_metadata && page.response_metadata.next_cursor;
    } while (cursor);
    return null;
  };
}

module.exports = { createFindSent, monthStartTs };

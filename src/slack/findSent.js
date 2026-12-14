// Asks Slack whether this month's suggestion is already in the organizer's DM.
// The bot tags that message with the month and the picks (Slack "message metadata"),
// so it can find it again after a crash, a timeout or a failed Sheet save.
//
// Returns { picks: [ids] } if found, null if not. Throws if Slack can't be asked,
// so the caller sends nothing rather than risk a second message.

const { SUGGESTION_EVENT } = require('../jobs');

function createFindSent(client, { lookBack = 200 } = {}) {
  let botUserId = null;
  return async function findSent({ channel, month }) {
    if (!botUserId) botUserId = (await client.auth.test()).user_id;
    // Posting to a person's ID goes to the bot's DM with them. Find that DM.
    const dm = await client.conversations.open({ users: channel });
    let cursor;
    let seen = 0;
    do {
      const page = await client.conversations.history({
        channel: dm.channel.id, limit: 100, cursor, include_all_metadata: true,
      });
      for (const message of page.messages || []) {
        const meta = message.metadata;
        if (message.user === botUserId && meta && meta.event_type === SUGGESTION_EVENT
          && meta.event_payload && meta.event_payload.month === month) {
          return { picks: String(meta.event_payload.picks || '').split(',').filter(Boolean) };
        }
      }
      seen += (page.messages || []).length;
      cursor = page.response_metadata && page.response_metadata.next_cursor;
    } while (cursor && seen < lookBack);
    return null;
  };
}

module.exports = { createFindSent };

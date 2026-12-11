# Challenge Boundaries bot

A Slack bot that picks 2 presenters each month for Challenge Boundaries and
sends Ochiai-san a message: who to contact, why, and a ready message to send them.

**Status:** first version, for review. It picks presenters and writes the message.
It has not been connected to Slack or Google yet. Everything runs on made-up test data.

## Try it

```
npm install
npm test
npm run dry-run -- 2027-01
```

Full steps: [docs/SETUP.md](docs/SETUP.md)

## How it picks (top level wins)

1. Couldn't present last time (they were promised the next slot)
2. Executives, in December and January only
3. New joiners, the month after joining
4. Leaving soon and never presented
5. Everyone else, longest wait first

- Anyone who presented in the last 12 months is skipped, unless fewer than 2 people are left.
- The second pick is matched with the first when possible: mentor and intern, or experienced and newer.
- Every pick comes with a one-line reason.

## What's where

| Folder | What it does |
|---|---|
| `src/selection/` | The picking rules. No Slack or Google here, so it is easy to test |
| `src/data/` | Reads the shared member list (read only) and the bot's Sheet |
| `src/slack/` | Writes the message to Ochiai-san |
| `test/` | Tests for the rules |
| `test-data/` | Made-up people for trying it out |

## Ground rules

- The shared member list is only ever read, never changed.
- No names, IDs or passwords in the code. They go in `.env` or the Sheet.
- `DRY_RUN=true` prints the message instead of sending it.

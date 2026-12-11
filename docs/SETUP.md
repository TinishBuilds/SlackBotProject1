# Setup guide

How to get the bot running. Steps 1 and 2 need nothing but a computer.

## 1. Try it with test data (5 minutes)

You need Node.js 18 or newer.

```
npm install
npm test             # checks the picking rules (all should pass)
npm run dry-run -- 2027-01
```

The dry run prints the message Ochiai-san would get for January 2027.
It uses made-up people from `test-data/` and sends nothing.

## 2. Change the rules without code

Rules live in settings, not in the code:

| Setting | Default | Meaning |
|---|---|---|
| `picksPerMonth` | 2 | People picked each month |
| `skipIfPresentedWithinMonths` | 12 | Skip anyone who presented this recently |
| `executiveMonths` | 12,1 | Months where executives go first |
| `newJoinerPriorityMonths` | 3 | How long new joiners keep top priority |
| `newerMemberMonths` | 6 | "Newer" member, for pairing |
| `leavingSoonMonths` | 2 | "Leaving soon", for interns about to leave |
| `excludedCategories` | Guest | Member types never picked |
| `messageTemplate` | (built in) | The "you've been selected" message. Use `{name}` and `{month}` |

For testing, edit `test-data/settings.json`. Later, edit the Settings tab of the Sheet.

## 3. Make the Slack app (needs a Slack admin)

1. Go to api.slack.com/apps and create a new app for the workspace.
2. Turn on **Socket Mode**. Copy the app token (starts with `xapp-`).
3. Under **OAuth & Permissions**, add the `chat:write` permission.
4. Install the app. Copy the bot token (starts with `xoxb-`).
5. Find Ochiai-san's Slack member ID: open their profile, click ⋯, then "Copy member ID".

## 4. Make the Google Sheet

1. Create a Google Sheet with three tabs: **Roles**, **History**, **Settings**.
2. Put these column names in row 1 of each tab:
   - Roles: `slackId` | `role` | `mentorSlackId`
   - History: `month` | `slackId` | `outcome`
   - Settings: `key` | `value`
3. `role` is one of: executive, employee, part-time, intern.
   `month` looks like `2026-05`. `outcome` is `presented` or `could-not`.
4. Fill History with past presenters, once we know where those records are.
5. In Google Cloud, make a **service account** (a robot Google account) and download its key file.
6. Share the Sheet with the service account's email, as Editor.

## 5. Fill in `.env`

Copy `.env.example` to `.env` and fill it in. Keep `DRY_RUN=true` at first.
The `.env` file and the key file hold secrets: never put them on GitHub.

## 6. Start it

```
npm start
```

The bot runs on the 1st workday of each month at 10:00 Tokyo time.
With `DRY_RUN=true` it only prints the message. Switch to `false` when ready.

## Not built yet

- Buttons for Ochiai-san (Confirmed / Replaced / Can't) that save to History
- Asking members their role and mentor
- A reminder around the 10th
- Japanese public holidays (weekends are already skipped)

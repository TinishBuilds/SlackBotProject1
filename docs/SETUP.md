# Setup guide

How to get the bot running. Steps 1 and 2 need nothing but a computer.

## 1. Try it with test data (5 minutes)

You need Node.js 18 or newer.

```
npm install
npm test                        # checks everything (all should pass)
npm run dry-run -- 2027-01      # the January 2027 suggestion
npm run dry-run -- 2027-01-04   # everything the bot would do on 4 Jan 2027
```

Dry runs use made-up people from `test-data/`. Nothing is sent or saved.

## 2. What the bot does, day by day

The bot checks every weekday at 10:00 Tokyo time. Weekends, Japanese public
holidays and year-end days off are skipped.

| When | What happens |
|---|---|
| 1st workday of the month (or the next workday, if sending failed) | Ochiai-san gets 2 names, a reason for each, and a ready message to send them. Plus any new role answers to check. |
| Ochiai-san taps | **Confirmed**, **Can't present**, or **Replaced by…** (pick a person). Every tap is saved. If the replacement is unusual (not on the member list, a guest, already presented this year), the bot says so but still saves it. |
| The 10th (or next workday) | If a pick has no tap yet, a short reminder to Ochiai-san. |
| Any workday | New members get one question: their role and mentor. No answer after 7 days: one reminder. Still no answer: they count as a regular member. |

Someone who can't present goes first next month. If they can't twice in a row,
Ochiai-san gets a note.

## 3. Change the rules without code

| Setting | Default | Meaning |
|---|---|---|
| `picksPerMonth` | 2 | People picked each month |
| `skipIfPresentedWithinMonths` | 12 | Skip anyone who presented this recently |
| `executiveMonths` | 12,1 | Months where executives go first |
| `newJoinerPriorityMonths` | 3 | How long new joiners keep top priority |
| `newerMemberMonths` | 6 | "Newer" member, for pairing |
| `leavingSoonMonths` | 2 | "Leaving soon", for interns about to leave |
| `excludedCategories` | Guest | Member types never picked or asked |
| `cantAlertCount` | 2 | "Can't present" in a row before Ochiai-san gets a note |
| `reminderDay` | 10 | Day of the reminder |
| `extraDaysOff` | 12-29,12-30,12-31,01-02,01-03 | Company days off (month-day) |
| `roleReminderDays` | 7 | Days before reminding about the role question |
| `roleGiveUpDays` | 7 | Days after the reminder before giving up |
| `roleQuestionsPerDay` | 20 | Most role questions sent in one day |
| `messageTemplate` | (built in) | The "you've been selected" message. Use `{name}` and `{month}` |

For testing, edit `test-data/settings.json`. In real use, edit the Settings tab of the Sheet.

## 4. Make the Slack app (needs a Slack admin)

1. Go to api.slack.com/apps, then **Create New App**, then **From an app manifest**.
2. Paste in `slack-app-manifest.yml` from this project.
3. Under **Basic Information**, make an **app-level token** with the `connections:write` scope. Copy it (starts with `xapp-`).
4. Install the app. Copy the bot token (starts with `xoxb-`).
5. Find Ochiai-san's Slack member ID: open their profile, click ⋯, then "Copy member ID".

## 5. The Google Sheet

The bot uses [this Sheet](https://docs.google.com/spreadsheets/d/1pkqngOJB-Rgeh2oYK1BPYyog56F91q_eFRInfMjPFmQ/edit).
Its ID is already in `.env.example`. It has these tabs:

| Tab | What it holds |
|---|---|
| README / 説明 | How the Sheet works, in English and Japanese. The bot ignores it. |
| Roles | `slackId` `role` `mentorSlackId` `status` `askedOn` `remindedOn` `answeredOn` `approved` |
| History | `month` `slackId` `outcome` `note` `updatedOn` |
| Settings | `key` `value`, plus a note column the bot ignores |

Keep the tab names and the row-1 headings as they are. Keep months and dates as
plain text (`2026-05`, `2026-12-01`), so Sheets doesn't turn them into dates.

Before going live:
1. **Clear the sample rows** in Roles and History. They are made-up people (U0EXAMPLE01 and so on).
   Keep row 1 and the Settings tab.
2. **Add past presenters** to History: one row each, with `month`, their Slack ID and outcome `presented`.
3. **Type in roles you already know** (for example executives) in Roles. Those people won't be asked.
4. In Google Cloud, make a **service account** (a robot Google account) and download its key file (JSON).
5. **Share the Sheet** with the service account's email, as Editor.

What the bot writes:
- History `outcome`: `unsent` (being sent, or sending failed), `suggested` (sent, waiting for a tap), `presented`, `could-not`, or `not-sent` (picked in a failed attempt, then not picked on the retry; ignored).
- Roles `status`: `asked`, `answered`, or `no-reply`. `approved`: `yes` or `fixed` once Ochiai-san checks it.

Fixing anything by hand in the Sheet is fine. The bot reads it fresh every day.

## If something fails

The monthly message is sent once, even if Slack or the Sheet fails halfway.

| What happened | What the bot does next workday |
|---|---|
| Sheet save failed before sending | Nothing was sent. Tries again. |
| Slack failed | Tries again. |
| Slack got the message, then the Sheet save failed | Finds the message in Slack, fixes the Sheet. No second message. |
| Only one of the two picks was saved as sent | Fixes the other one, so both get the reminder. |
| Not sure if Slack got it (timeout, restart) | Looks for the message in Slack. If Slack can't be asked, it sends nothing that day and checks again the next workday. A late message is better than a double one. |

How it finds the message: each monthly message carries a hidden tag with the month
and the two picks (Slack "message metadata"). The bot looks for it in its DM with
Ochiai-san, from the start of that month. If there are too many messages to check
them all (more than 2,000 that month), it counts as "not sure": nothing is sent. Slack's own automatic resend is turned off, because
a resend can also cause a double message.

Every failure is written to the bot's log.

### Check this works before going live

Do this once after installing the Slack app, and again if its permissions change.
Keep `DRY_RUN=true` while you do it.

1. Fill in `SLACK_BOT_TOKEN` in `.env`.
2. Find **your own** Slack member ID (profile, ⋯, Copy member ID). Don't use Ochiai-san's.
3. Run `npm run check-slack -- <your member ID>`.
4. You get one short test message from the bot. The terminal should say **✅ OK**.

If it says ❌, the bot can't read its own tag back. Usually the `im:history`
permission is missing: add it, reinstall the app, and run the check again.
Don't go live until it says ✅. A test workspace works too.

## 6. Fill in `.env`

Copy `.env.example` to `.env` and fill it in. Keep `DRY_RUN=true` at first.
The `.env` file and the key file hold secrets: never put them on GitHub.

## 7. Start it

```
npm start
```

With `DRY_RUN=true` it only prints what it would do. Switch to `false` when ready.
Run only one copy at a time. It can run on the same machine as the Entry Exit Bot. It needs to stay running,
for example with `pm2` (a tool that keeps Node programs running).

## Maybe later

- Checking calendars before picking (needs admin approval)
- A Japanese version of the messages (set `messageTemplate` in Settings for the presenter message today)

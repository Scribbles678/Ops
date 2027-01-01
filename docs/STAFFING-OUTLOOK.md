# Staffing Outlook

The next five weeks: the days when the people in can't meet the Staffing Targets, and who is
off. For Team Leads and above, and a page a View only account can be given.

**Its home card is hidden since Jan 1, 2027** (Michael: not needed now, but keep it). Nothing else
changed: the page still opens at `/staffing-outlook`, and a View only account given just this page
still lands on it. To bring the card back, set `SHOW_STAFFING_OUTLOOK` to `true` in
`pages/index.vue`.

Built in October 2026 for Michael's team lead. Rebuilt on Dec 26, 2026, when Michael found it
too complicated; the audit, the three ideas and the page it replaced:
<https://claude.ai/artifact/K3dHYSKEyXDj4dFKSxgHuq>.

| Piece | Where |
|---|---|
| Page | `pages/staffing-outlook.vue`: `?from=YYYY-MM-DD` (a week) and `?day=` keep the view in the address |
| Parts | `components/staffing-outlook/Calendar.vue`, `DayPanel.vue` |
| API | `GET /api/staffing-outlook?from=`: five weeks from that week's Monday, this week without it |
| The counting | `utils/staffingGaps.ts`: pure, tested by hand in `tests/staffing-gaps.test.mjs` |
| Rows and words | `server/utils/staffingOutlook.ts`; the ⓘ is in `utils/staffingOutlookDisplay.ts` |
| Holidays | `server/utils/closedDays.ts` and `UiHolidayBadge`, shared with the PTO Calendar |

**Who:** `requireTeamLead`, for the team they're working in, or a View only account with the
page ticked. The day names who's off, as the PTO Calendar does, never which kind of time off:
protected sick time reads "All day". A View only account isn't told that someone is on leave or
called in (`outlookForViewer`, `server/utils/boardView.ts`), and gets no links to pages it
can't open.

## What "short" means

Michael, Dec 26, 2026: *"this should be based off of the staffing targets, and anytime we are
not able to meet the staffing targets, it should be called out. Sometimes there are shift
changes of multiple people, and it leaves important gaps that need to be addressed."*

So a day is short when, at any time, the people in can't fill every place the targets ask for,
whatever the reason: time off, a leave of absence, several people changing shift that day, or a
gap between two shifts that is there every day.

For every 15 minutes `daySlots` works out the places **nobody** can fill: the best anyone could
do with the people in, by what they're trained on. It isn't one schedule, so a day is never
blamed on how a schedule happened to be built.

- **Who is in** comes from the builder's own `prepare()`: shifts, shift changes, time off,
  training, Meter jobs. Someone required on one job fills only that job then.
- **Breaks and lunch don't count**: somebody on a break is in. The builder leaves out every
  shift's breaks for the whole floor; doing that here hid 11:30 AM to noon on the dev data,
  when one shift was at lunch and the floor was 6 short.
- **People count** from their start date to their last day.
- A job's most-at-once limit isn't looked at: that's a setting, not a shortage of people.
- Numbered jobs ("Meter 1" to "Meter 9") are said as the one job they are.

Checked on the dev data against the builder, breaks taken out: over 2,400 quarter-hours the
builder never filled a place this calls impossible, and left the same number empty on 2,272.

## The page

- **The line under the title**: how many of the working days shown are short.
- **Short every day, even with everyone in**: gaps the targets leave with nobody off and
  everyone on their own shift, once, with the shift that leaves or starts there. They're in
  every day's number too. The way to close one is a shift or a target; the link goes to Create
  Schedule's Targets tab.
- **The calendar**: five weeks, Monday to Friday plus the team's open weekend days, the same at
  every width. A day says how many are off and how many short at its worst moment. **Orange**
  is a day that is short in a way it wouldn't be with everyone in. Days gone by are left empty.
- **The day picked**: each stretch it's short, with the people needed and in at its worst
  moment and how many would be in with everyone in; jobs without enough trained people; who is
  on another shift; who is off.
- **Jobs with nobody to spare**: with everyone in, no more trained people than places at the
  job's tightest hour, so one person off leaves it short. The Training Matrix asks something
  else: trained people against a job's training target.
- **Holidays**: the site's closed days (Supplies → Settings → Closed days, kept by
  the Supplies Coordinator). A dark badge with the name; the day isn't counted. The PTO Calendar shows the
  same badge. Only a label: it refuses no request and changes no hours. A team in no site has
  none.

## What went, and why (Dec 26, 2026)

Measured on a mock team of 45 with 149 days off, and on Default Team:

- **"A normal day", the tiles, two tabs, the jobs table, the hours table, the jobs × days grid
  and the CSV.** 933 words and 163 numbers on the first tab, and one day gave four different
  answers.
- **Training gaps by day.** They named four jobs and labeled 17 of 21 days, but training
  everyone on every job improved no day: the floor was short of people. The two jobs that did
  run out of trained people were never named.
- **The builder's engine, run twice a day.** Counting people gave the same answer on 80 of 84
  days, and can be explained in a sentence.
- **This week / Next month / This quarter.** It opened on next month, hiding the coming week;
  on Dec 26 "This quarter" was four days.

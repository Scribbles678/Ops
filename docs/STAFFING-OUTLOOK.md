# Staffing Outlook

How well staffed the coming days look, and where training is thin. A home card for Team
Leads and above (Oct 2026, asked for by Michael's team lead; mockups approved Oct 25:
https://claude.ai/artifact/TVdBanau26E6QDFauSNZUW).

| Piece | Where |
|---|---|
| Page | `pages/staffing-outlook.vue` — `?period=`, `?tab=training`, `?day=YYYY-MM-DD` keep the view in the address |
| Parts | `components/staffing-outlook/Calendar.vue`, `DayView.vue`, `TrainingGaps.vue` |
| API | `GET /api/staffing-outlook?period=this-week \| next-month \| this-quarter` (default next month) |
| Numbers | `server/utils/staffingOutlook.ts` — the only place they're worked out |
| Shape, wording | `utils/staffingOutlookTypes.ts`, `utils/staffingOutlookDisplay.ts` (colours, labels, CSV, ⓘ text) |
| Training depth | `utils/trainingMatrix.ts` — shared with Team Setup → Training Matrix |

**Who:** `requireTeamLead` (Team Lead, Supervisor, Site Manager, Super Admin), for the team
they're working in. The day view names who's off, as the PTO Calendar does — never which
kind of time off: protected sick time reads "full day". A **View only** account given the page
([ROLES.md](./ROLES.md)) isn't told who is on leave, or that anyone is: `outlookForViewer`
(`server/utils/boardView.ts`) lists them with everyone else off all day.

## How a day is worked out

For every working day in the period (Mon–Fri plus the team's open weekend days), the server
runs the **Automated Builder's own engine** — `prepare()` + `runEngine()` from
`utils/scheduleEngineV2`, called exactly as `composables/useScheduleBuilderV2.ts` calls them —
as a dry run; nothing is saved. Inputs: the team's active job functions, shifts, training,
Staffing Targets, required assignments, and that day's time off (`pto_days`), leaves of
absence (`leaveDayRows`) and shift swaps. So the outlook can't disagree with what Create
Schedule would build from today's data. Verified: on a dev clone, a day's gaps here equalled
the builder harness's (`scripts/sim-builder.mjs`) for the same date (14 = 14).

- **Each day is run twice**: as it is, and as a **normal day** — the same people and swaps,
  nobody off. The day's colour is what time off and leaves **add**:
  - green **As usual** (no one more short than a normal day; **Covered** when nothing is
    short at all), amber **Tight** (1–2 more people short), red **Short** (3 or more).
  - Why (Michael's pick, Oct 25): on the dev data every day was 8 people short around
    4:30 PM with nobody off — the Staffing Targets ask for ~30 then, and 23 are on the floor
    once the 8AM shift leaves. Colouring by that painted every day red and hid the time off.
    That standing gap is shown **once**, at the top ("A normal day, with everyone in"), with
    the jobs and a link to Staffing Targets.
- **In people, at the worst 15 minutes** — the lessons of the removed dated coverage preview
  (SCHEDULE-BUILDER.md): an hours total hid "3 people short at 11 AM". Each hour in the day
  view shows its worst 15 minutes. **Breaks and lunch don't count**, as in the builder (the
  engine's `mustCover` mask).
- **On the floor** is read from `prepare()`'s people before the engine runs (it spends their
  free time as it assigns).
- **Who counts**: from their start date (`employees.start_date`) to their last day (an open
  leaving record) — someone who has given notice is still on the floor until then (they're
  passed to the engine as active for those days), and a new hire isn't before they start.
  The builder leaves out a new hire the same way (since Dec 2026), but somebody deactivated
  is out of it at once, whatever their last day.
- **Pending requests aren't counted**: requests are approved or turned down as they're made.

## Why a job goes short

The engine's gap causes, in plain words (`whyText`):

| Engine cause | Shown as | Meaning |
|---|---|---|
| `floor-short` | Not enough people | more people needed than are on the floor then |
| `no-one-trained` | Training gap | nobody trained is in — everyone trained is off, or nobody on the team is trained (told apart by who's trained on the books) |
| `no-one-trained-on-shift` | Training gap | nobody trained is working then (off, or on another shift) |
| `all-trained-busy` | Training gap | the trained people who are in are needed on other jobs at the same time |
| `capped` | A setting | the job's most-at-once limit |
| `no-availability` | Under half an hour | shorter than the builder's 30-minute blocks |

A job with several is labelled training first — it's the one to act on.

## The page

- **Showing**: This week (today to Sunday; on a weekend, the coming week), Next month (the
  next calendar month — the default), This quarter (today to the quarter's end). Periods are
  worked out on the site's clock. A **spinner** ("Working out next month…") shows while it
  runs; a month takes about 1.5 seconds on the dev data, up from 0.3 since the builder's smoothing
  pass (Dec 2026). The normal day is built once and reused, the builder's untangling step is
  skipped (it never changes coverage), past schedules aren't read (the total short is the same,
  though which job carries it can differ from the build), and the server answers other requests between days.
- Banner: the normal-day gap. Tiles (each with an ⓘ): Days as usual, Tight days, Short days,
  Training gaps (jobs short for training every day, or with time off), People off.
- **Calendar** tab: every working day (a list on a phone), then "Days that need a look" —
  the days time off makes worse, worst first, with one line on why.
- **One day**: hour by hour (needed, on the floor, short this day, normal day); job by job
  (needs at most, short, normal day, when, why); who's off (on leave, all day, part of the
  day); one sentence: training would help / not a training problem / a setting.
- **Training gaps** tab: "Where more training would help" — *every day, even with everyone
  in* (from the period's first normal day) and *on days with time off* (each day, what time
  off took away) — with who's trained per shift and what would help; jobs below their Training
  Matrix target (from `utils/trainingMatrix.ts`, the same numbers as Team Setup); and every
  job × every day (people short beyond a normal day, coloured by cause).
- **CSV**: one row per working day — status, more short than a normal day, short in all,
  people off, on leave, training gaps, jobs affected.

## Verified (Oct 25 2026, dev clone)

`outlook.mjs` (scratch): periods and access (kiosk 403, bad period 400), the engine
cross-check, and seeded scenarios — six off all day with one on protected sick time (shown as
"full day"; "sick" appears nowhere in the answer), a leave-early ("leaves 2:00 PM"), everyone
trained on a job off (a training gap, "Everyone trained on … is off"), a leave of absence, a
new hire counted from their start date, a leaver counted through their last day — then the
page: spinner, calendar, day view, Back/Forward, period switch, training tab, ⓘ, CSV, phone,
and the Training Matrix still drawing from the shared calculation.

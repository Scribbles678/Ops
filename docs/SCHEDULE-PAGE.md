# The Schedule page

`pages/schedule/[date].vue`: one day's schedule, who is here, attendance, and the printout.
The grid is `components/schedule/ShiftGroupedSchedule.vue`. Building a schedule is
[SCHEDULE-BUILDER.md](./SCHEDULE-BUILDER.md); time off is [PTO-AND-REQUESTS.md](./PTO-AND-REQUESTS.md);
what View only accounts see here is [ROLES.md](./ROLES.md).

## The new look, and the old one

Michael tried the new look on its own Home card on Jan 1, 2027, liked it more, and made it the
Schedule page the same day: `/schedule/<date>`, for everyone, View only accounts included. **The old
look is hidden "for now", not deleted**: `/schedule-old/<date>`, Team Leads and up, with nothing
linking to it. `/schedule-new/<date>`, where it was on trial, still opens the page. Ask him before
deleting the old drawing. He tried bright job colors beside soft ones and kept bright, with no switch. The old
look's buttons and cards carry their own classes: the app's styles no longer have them.

- **It is one page file** (aliases; `newLook` in the script). Loading, saving, the two-leads
  question, attendance, printing and the time-off windows are shared. Only the drawing differs:
  `NewHeader`, `DayTimeline`, `JobCoverage`, and `ShiftGroupedSchedule` with `newLook`. When the old
  look goes, delete its drawing and the `newLook` switches.
- **People**: a line per person, jobs as blocks. Press a name for Time off, Called in, Swap shift or
  Clear the day; press a job or an empty stretch to set it. Changing a job's times moves or shortens
  that block. **Remove this job** takes only the block that was pressed.
- **By job** (`?view=jobs`, `utils/jobCoverage.ts`) is the old page's job dashboard, which Michael
  wants kept. **All jobs**: people on each job, hour by hour. Where a Staffing Target asks for people
  the hour counts at its thinnest moment, and orange means fewer than asked. The targets are read by
  the builder's own `prepare()`, so breaks and lunch are not short here either. Hours with no target
  show the most people at once. **Hours** are the day's, "32 of 40" where the job has a daily hours goal.
- **One job** (`&job=<id>`, kept when the day changes): a line for each person on it that day, with
  when, and their breaks and lunch in gray. "Meter 1", "Meter 2" are one Meter job with a line for each
  meter and who is on it; two people on one meter is red. It is drawn in % of the day, so it
  never scrolls sideways; below 1024 px the times are words beside the name.
- **How many at 4:30?** (Michael, Jan 2027) In one job, the mouse over the chart lights up that 15 minutes
  all the way down and says the time and the number on it in the **People on it** row ("4:30 PM 2 of 3");
  the names not on it then turn gray. Otherwise that row shows only where the job is short. A tap does the
  same, so do the arrow keys, and the row stays in view as you scroll. The number is who is working in
  that quarter hour: someone on break or lunch isn't. In a quarter hour when some shift is on a
  break, fewer than asked is said as "break time" and isn't orange.
- **Short is to the quarter hour** in one job and in "Short 4:30 to 6 PM". The All jobs table is by the
  hour, at the thinnest moment in it, so its 4 PM box can be orange for 4:30.
- **Where people start**: signing in opens today's Schedule (Team Lead and above, and View only
  with a tick for it). The side menu's Schedule always goes to today.
- **Every clock on this page offers quarter hours**, the Time off window's too; any time can still be typed.
- **Time off, call-in, shift swap and Download** open in the shared window (`UiModal`): a click
  beside one never closes it, and a second press while it's saving does nothing.
- **Beside Save**: what isn't saved yet, when it saved, or why it didn't. No window to close.
- **View only** accounts see both views with nothing to press that saves, and nothing about Staffing Targets.

## The tiles

Team, On leave, Hours off, Headcount, Labor hours, Unassigned, Shifts. `utils/dayHeadcount.ts` puts
every person in exactly one of on leave, off all day or here, and the tiles, the numbers beside each
shift, the attendance lists and the printout all read it. Press a tile for the names.
They are one slim white bar with only the headcount in blue: Michael tried big cards and soft
colors first and didn't want either.

**Counted in halves** (Michael, Dec 2026). A person counts for their paid hours over 8, to the
nearest half, never more than 1: the 4:00-8:30 PM shift is 0.5, so is leaving at half day, and
leaving an hour early is still 1. Shifts, attendance and the printout count whole people; the
Headcount tile says both.

- **Team**: everyone on the team that day (`GET /api/employees?on=<date>`), on leave and off
  included: started, and not left yet. Anyone with a schedule that day is in it whatever their
  dates say, so an old day keeps the people who worked it and a saved row never disappears.
- **Hours off**: paid hours off, call-ins and part days included, leave not (it has its own tile).
  `utils/paidHours.ts`, the arithmetic the time-off limits use.
- **Headcount**: who is left after all time off. **Labor hours**: the same in hours, exact, with paid
  breaks and without lunch. The builder leaves breaks out of its blocks, so the Scheduled Hours by job
  add up to less. They also leave out hours someone is off, even if the grid still holds them.
- **No shift**: counted as a full day here and named above the schedule, which has no row for them.
- **A day the site doesn't work**: only people with something on the schedule are here.
- **Time off or swaps didn't load**: the tiles show "—" and the page says so. It used to count everyone.
- **Shifts**: the ones with somebody on them. Inactive people are not counted anywhere: most have left.
- A **View only** account has no On leave tile; those hours are simply off.

An open page re-reads the day every minute and when you come back to it. The schedule itself
only while nothing on it is unsaved.

## Shifts open and close

Remembered per device and team. A shift nobody is on always starts closed, so one kept for
shift swaps opens by itself the day someone is swapped into it.

## Saving when someone else saved first

The page sends the row ids it loaded (`seen_ids`). If the day has other rows by then,
`POST /api/schedule/replace` answers 409 with who saved last (`schedule_saves`) and changes
nothing. The lead chooses **Add my changes** (theirs, with the people this lead changed put back
on top, unsaved, to check) or **Use theirs**. Create Schedule sends the
ids its preview was made from and asks the same way, **Replace theirs** or **Open theirs**.

Past days are corrected here, and saving one is allowed. Create Schedule neither builds nor
copies onto a day that has passed ([SCHEDULE-BUILDER.md](./SCHEDULE-BUILDER.md)).

## Attendance

Michael's rules (Dec 2026): the stand-up is one minute after the shift starts; whoever isn't
there is marked **Not here**. Small lateness is tracked; past five minutes supervisors give a
point, by hand. Late history is for **Supervisors and up**. It
only ever covers the supervisor's own team.

- One **Take attendance** button at the top of the page (Michael, Jan 2027; it was a button on every
  shift and a Roll call button). It asks which shift, or **All**: everyone on the team whose shift
  is running now, for a fire drill or anything else. Then each person is pressed one at a time: **there is no
  button that marks everyone**, he took it out. All is a roll call in the code; it is never late history.
- **Who it asks about is who should be here at that minute** (`presenceAt` in `utils/dayHeadcount.ts`),
  from the shift, swaps, time off, call-ins, leave and the clock at the site. On one shift, somebody
  who left early, or everyone once it's over, is listed as gone with nothing to press and isn't in "1 of 3";
  somebody in later or out for a few hours is under **Due later**. All lists only who is in, as of the minute it
  started. Pressing All again joins it for 15 minutes after the last press, then starts a new one with who is
  in by then. Lunch and breaks count as here, and All says so beside the name. Nobody the app wasn't told
  about can be known to have left.
- Today only, Team Lead and up. Team Leads can read today's marks; other days are history.
- **Late** = marked Not here, then Here after the shift started (`utils/attendance.ts`, the
  only place that decides). Someone marked Here straight away is on time whatever the clock says, so
  a lead who starts late makes nobody late. 5 minutes 59 is still 5; "over 5" starts at 6.
- An approved late arrival is due when it says. A day off or a call-in recorded that day takes
  the mark out of the history.
- It shows on the Employee Overview's **Attendance** tab, day by day and beside the team
  ([PTO-AND-REQUESTS.md](./PTO-AND-REQUESTS.md#employee-overview)). A supervisor can remove a wrong
  mark (change log). No attendance point is ever given by the app.
- **Without Wi-Fi** (`composables/useAttendance.ts`) marks stay on the device and are sent again
  until saved. They carry how long ago they were pressed, not a time: a tablet's clock can be
  wrong. Every mark may be sent twice without harm; that's why undo says what it undoes.
- Two leads can mark at once. The first Here stands. A roll call younger than an hour is joined.

Tables: `attendance_checks`, `attendance_marks` (migration 049). The shift's name and start are
copied into the check, so changing a shift later changes no history.

## Printing

`components/print/Sheet.vue` prints whatever is in it, alone, letter landscape, through the
browser's print window (which saves PDFs too). The **schedule** (`components/schedule/PrintDay.vue`)
prints what's saved and says who is off, not why. The **PTO calendar**, week or month
(`components/print/PtoCalendar.vue`), puts the request beside each name: Off, Leaves early,
Arrives late, Shift swap, with times. Swaps made with the SS button are on the calendar too, once, and so are the site's holidays. Call-ins, protected sick time and leaves read plain "Off":
these pages hang on walls.

## Tests

`tests/headcount.test.mjs` (counting, lateness, fire drill, by hand),
`tests/job-coverage.test.mjs` (By job, by hand), the page in a browser
(`newSchedulePage` in `scripts/check-flows.mjs`), taking attendance there (`takeAttendance`) and
`tests/attendance.test.mjs` (the API: marks, history, two leads saving one day).

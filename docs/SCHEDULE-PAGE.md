# The Schedule page

`pages/schedule/[date].vue`: one day's schedule, who is here, attendance, and the printout.
The grid is `components/schedule/ShiftGroupedSchedule.vue`. Building a schedule is
[SCHEDULE-BUILDER.md](./SCHEDULE-BUILDER.md); time off is [PTO-AND-REQUESTS.md](./PTO-AND-REQUESTS.md);
what View only accounts see here is [ROLES.md](./ROLES.md).

## The cards

**Team − On leave − Off today = Today's headcount.** Always: `utils/dayHeadcount.ts` puts every
person in exactly one of the last three, and the cards, the numbers beside each shift, the
attendance lists and the printout all read it. Press a card for the names.

- **Team**: on the team that day (`GET /api/employees?on=<date>`): started, and not left yet.
  Anyone with a schedule that day is included whatever their dates say, so an old day keeps
  the people who worked it and a saved row never disappears.
- **Off today**: off for the whole shift (time off, call-in). Off for part of it = here.
  The PTO hours are the daily limit's (`/api/pto/availability`), never priced on the page.
- **No shift**: counted as here and named above the schedule, which has no row for them.
- **A day the site doesn't work**: only people with something on the schedule are here.
- **Time off or swaps didn't load**: the cards show "—" and the page says so. It used to count everyone.
- **Labor hours**: `utils/workableSlots.ts`. **Shifts**: the ones with somebody on them.
- Scheduled Hours by job leave out hours someone is off, even if the grid still holds them.

An open page re-reads the day every minute and when you come back to it. The schedule itself
only while nothing on it is unsaved.

## Shifts open and close

Remembered per device and team. A shift nobody is on always starts closed, so one kept for
shift swaps opens by itself the day someone is swapped into it.

## Saving when someone else saved first

The page sends the row ids it loaded (`seen_ids`). If the day has other rows by then,
`POST /api/schedule/replace` answers 409 with who saved last (`schedule_saves`) and changes
nothing. The lead chooses **Add my changes** (theirs, with the people this lead changed put back
on top, unsaved, to check) or **Use theirs**. The builder sends no ids: it asks before replacing.

Past days are corrected here, and saving one is allowed. Create Schedule neither builds nor
copies onto a day that has passed ([SCHEDULE-BUILDER.md](./SCHEDULE-BUILDER.md)).

## Attendance

Michael's rules (Dec 2026): the stand-up is one minute after the shift starts; whoever isn't
there is marked **Not here**. Small lateness is tracked; past five minutes supervisors give a
point, by hand. Late history is for **Supervisors and up**. A fire drill covers the
supervisor's own team.

- **Take attendance** on a shift, or **Roll call** for everyone whose shift is running now.
  Today only, Team Lead and up. Team Leads can read today's marks; other days are history.
- **Late** = marked Not here, then Here after the shift started (`utils/attendance.ts`, the
  only place that decides). Someone marked Here straight away is on time whatever the clock says, so
  a lead who starts late makes nobody late. 5 minutes 59 is still 5; "over 5" starts at 6.
- An approved late arrival is due when it says. A day off or a call-in recorded that day takes
  the mark out of the history.
- It shows on the Employee Overview under **Start of shift**. A supervisor can remove a wrong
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

`tests/headcount.test.mjs` (counting, lateness, fire drill, by hand) and
`tests/attendance.test.mjs` (the API: marks, history, two leads saving one day).

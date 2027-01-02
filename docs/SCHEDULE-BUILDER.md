# Schedule Builder

The most-used feature. **One engine**, deterministic — no LLM, no constraint
solver. Started with **Build schedule** on Create Schedule (`pages/schedule/tomorrow.vue`, in the side menu).

| | |
|---|---|
| Code | `utils/scheduleEngineV2/` (pure, DB-free: `prepare.ts`, then `engine.ts`, which calls `smooth.ts`) + `composables/useScheduleBuilderV2.ts` |
| Time model | 96 x 15-minute slots |
| Placement | cost function scored over every candidate, then a smoothing pass over the finished day |
| When there aren't enough people | built-in rules, no settings: [The smoothing pass](#the-smoothing-pass) |
| Explains gaps | a reason per gap; the preview says the ones that aren't just too few people |

**A build saves nothing.** It shows the day as it would be ([the preview](#the-preview)), and only
**Save schedule**, or **Replace schedule** when the day already has one, writes it, through
`POST /api/schedule/replace` (transactional delete + insert for the date). Save sends the ids of
the rows the day had when the preview was made (`seen_ids`), so if somebody else saves that day
first, the page says who and when and asks before replacing theirs. Until Jan 2027 a build was
saved at once and explained afterwards.

**Copying works the same way.** `GET /api/schedule/copy?from=&to=` answers with the rows a copy
would have, trimmed around time off, and saves nothing; the page shows them in the same preview,
where the day copied from can be changed. Any day can be copied. It starts at today, or yesterday
when today is the day being made. A date typed by keyboard is read once the typing stops.

**Only today or later is built or copied** (Dec 2026). The date box's `min` greys out past
days in the calendar only, so the page also says why under the date and stops, for a cleared box
too, and the copy route refuses a past target by the team's own today. `replace` doesn't:
the schedule page uses it to correct past days.

> **Two other engines have come and gone.** "V1" (`composables/useAIScheduleBuilder.ts`,
> hourly buckets) was deleted in Aug 2026 after the team lead confirmed this one
> schedules better; the pre-flight "Build Schedule" checklist went with it (its
> successor, a dated coverage preview, was removed in Sep 2026). A "period engine" (`periodEngine.ts`, the
> "Automated Schedule Builder V2" card) was added in Sep 2026 and removed later
> that month — see [Why the period engine was removed](#why-the-period-engine-was-removed).
> The `V2` still in the directory and composable names is that history.

---

## Why the 15-minute model

The engine it replaced modelled coverage in hourly buckets. Measured on real data:
at 19:00, 26 of 28 people take their break in the same quarter-hour. Coverage
collapses for one 15-minute slot and recovers — averaged over the hour it looks
fine, so an hourly engine cannot see the hole, and a 30-minute floor could not have
filled it.

This engine works at 15-minute **resolution** while still optimising for
**contiguity**. Resolution is not the same as output granularity — see the two
floors below.

---

## The two minimums (do not "tidy" these to match)

In `utils/scheduleEngineV2/types.ts`:

```ts
ENGINE_MIN_BLOCK_MINUTES = 30   // shortest block the BUILDER emits
DB_MIN_BLOCK_MINUTES     = 15   // shortest block a HUMAN can save (migration 017)
```

The gap between them is the feature. The team lead found auto-generated 15-minute
assignments created more hand-correction than they saved, so the builder only ever
emits half-hour blocks or longer — but a supervisor can still make 15-minute tweaks
by hand after a build. `PREFERRED_MIN_MINUTES` (30) is currently equal to the engine
floor, so its short-block penalty is inert; it stays wired up so shorter blocks can
be re-enabled by lowering `ENGINE_MIN_BLOCK_MINUTES` alone.

---

## The pipeline

**Phase A — `prepare.ts`** turns DB rows into the slot model.

- Meter parent/child training resolution and target fan-out (carried over from the
  retired engine — those rules were correct, only the time model changed).
- Availability grid per employee: shift span, minus lunch, minus both breaks, minus
  every absence that day. Modelling breaks explicitly on the grid is what makes the
  break cliff visible. Absences are read through `describePto()`
  (`utils/ptoDisplay.ts`), the same reading the display board and Copy use. Until
  Sep 2026 `prepare()` kept one `pto_days` row per person and read it itself, so an
  arrive-late plus a leave-early on the same day honoured only one of them, and an
  untyped row the board shows as "off all day" was scheduled all day. Callers pass
  every row: `ptoByEmployee` is `employeeId -> row[]`.
- `scarcity` = trained supply / total demand, per function. Computed once per build.
- **Canonical order.** `prepare()` sorts employees (last name, first name), job
  functions (sort order, name) and required assignments itself. The engine breaks
  ties in favour of whoever comes first, so until Sep 2026 the order rows happened
  to be fetched in changed the schedule — the harness and the app disagreed on 10+
  people's days for the same data. Code-unit comparison, not `localeCompare`, so
  the browser and Node agree; it matches the byte-order `ORDER BY` the API returns,
  so live schedules did not change when it was added.
- **Shift-envelope clip.** Demand outside the union of all active shifts' hours is
  dropped, because nobody can be on the clock then. Two ways the grid asks for the
  impossible: a stale row surviving a shift change (a 06:00 target after the 6am
  shift retired), and an hourly row over-extending a real target (20:00 covers
  20:00-21:00, but the last shift ends 20:30). Only a target whose **whole hour**
  falls outside the envelope is warned about — that is a stale row someone can go
  delete. The **Targets** grid builds its hour columns from the same active
  shifts, so it no longer offers hours nobody works; an hour that still carries a
  target keeps its column (shaded amber) so a stale row stays visible and clearable
  rather than being hidden by the very fix that flags it. A row that merely runs past the last shift is a storage-granularity
  artifact, not fixable from the grid, and warning about it on every build would
  just train people to skip warnings.

**Shift swaps.** `prepare()` resolves each employee's **effective shift** for the
date — `swappedShiftByEmployee[id] ?? employee.shift_id` — and the resulting
`EngineEmployee.shiftId` is what the write path stamps on the assignment.

Until Aug 2026 the builder read `employee.shift_id` only. A swapped person was
scheduled against the hours they were **not** working, and their rows carried the
original `shift_id`; the display board groups swapped people by the *swapped*
shift, so it then dropped their work and showed them present with an empty day.
Reproduced: an 8AM→12pm swap put the employee in the 12pm group with 0 of 4
assignments visible.

Callers must pass it — `useScheduleBuilderV2` and `scripts/sim-builder.mjs` both
query `shift_swaps` for the date. PTO hour
accounting has always honoured swaps (`getEffectiveShift` in `ptoUsage.ts`); the
scheduling side now agrees with it.

**Phase B — required pins.** `preferred_assignments` with `is_required`, honouring
`preferred_assignment_blocks`. **Each block uses its own `job_function_id`.** Until
Sep 2026 every block was pinned to the row's base function — which the
form sets to the first block's — so "X4 08:00–12:30, EM9 13:00–16:30" ran
X4 all day. That was the team lead's "the builder doesn't factor in required
assignments": the form saves every pin as blocks, so every pin with more than one
function was affected.

A pin whose employee lacks the training is **skipped with a warning**, not
committed — the DB trigger would reject it and fail the entire save. (This actually
happened: one bad pin failed a 204-row save at row 113.)

**A block that cannot be placed is reported, never dropped silently.** It becomes a
thing to fix, naming the person, the function and the time, when it:

- is outside their shift that day (typically a shift swap),
- falls entirely in a break or lunch,
- is on an inactive job function,
- is under 30 minutes once breaks and time off are taken out, or
- overlaps another of their required assignments (the earlier-starting one wins).

A block during approved time off is skipped quietly; there is nothing to fix.
`prepare()` reports the first three (it knows shifts and breaks), the engine the
last two (it owns the 30-minute rule).

A row with **no blocks** uses the legacy AM/PM columns, by the same rule the form
applies when it opens one (`requiredBlocksOf`): AM = shift start to lunch, PM =
lunch end to shift end, both NULL = base function all day, one NULL = that half
unpinned. Until Sep 2026 `prepare()` pinned the base function all day and never
read the PM column — "X4 mornings, EM9 afternoons" ran X4 all day, and 4 of the 7
live pins on the dev data were of that shape. Pins are resolved in `prepare()`; only
`prepare()` may read those columns.

**What the form refuses** (Dec 2026). `utils/requiredAssignments.ts` is the one rule, asked by
the form and again by the server (`server/utils/requiredAssignments.ts`, a 400 with the
reason): a time block missing its start, end or job; one that ends before it starts; two that
overlap; a job the person isn't trained for (Meter-parent aware); a block wholly outside their
regular shift. Partly outside is fine, the builder clips it. A person has one row: a second is
a 409. Until then the server dropped an unfinished block and saved the rest without a word, and
the others were stored for a build to skip. The form asks for a job before lunch and a job after;
"Use other times" opens any blocks; its clocks offer quarter hours, and any time can be typed. The builder's own reports above stay: training,
shifts and swaps change after a required assignment is saved. Deleting one asks first.

**Phase C — feasibility, before anything is assigned.** For every slot with demand,
compare against trained people actually free. Produces "19:00 needs 19, only 2
trained people are available" up front. It is returned as `EngineResult.feasibility`
and counted by the harness, but the preview does not list it: what's short is
counted from the finished day.

**Phase D — coverage fill.** Functions ordered by `scarcity`, hardest to staff first; within a
function, the **hardest run first** (fewest candidates), not the longest. Measured
failure this fixes: V2 used to fill the easy multi-hour runs first, committing
everyone to long blocks, then had nobody free for the 15 minutes when a whole shift
was on break. Every cell lost to the old hourly engine sat on a break or lunch
boundary. After every single placement the scan restarts from the top. Scarcity is fixed
for the build. Which job runs short on a short day is not decided here but by the
smoothing pass.

**Phase E — removed (Sep 2026).** It "patched cliffs" with the same candidates and
the same 30-minute floor as phase D, so once D had stopped it could never place
anything (0 blocks on every measured day). The letters are kept so older notes
still line up.

**Phase F — surplus deployment.** Targets are a MINIMUM, not a cap. Remaining labour
goes to under-target functions, then continuation of something they already do. **Zero-target functions are eligible** — in V1, anyone
trained only on such a function (TL, coordinator) got a silently empty day.

**The smoothing pass** (`smooth.ts`, Dec 2026) — reworks *who* does what, before the
merge. See [The smoothing pass](#the-smoothing-pass).

**Phase G — merge** touching same-employee/same-function blocks.

**Phase H — gaps, over-target, explanations.** Every gap gets a *cause*, not just a
flag: `floor-short` (more work than people on the floor — no schedule can fix it) /
`no-one-trained` (nobody on the team is trained for the job; also raised as a thing
to fix) / `no-one-trained-on-shift` / `all-trained-busy` /
`no-availability`. Until Sep 2026 the first two shared the third's name, so "nobody
is trained for this at all" was hidden inside the unavoidable total.
This relies on an `originallyFree` snapshot taken before any assignment — without it
the engine cannot tell "everyone was on break" from "everyone was busy", because
both look identical once `free` has been consumed. Each gap and over-target run
carries both its peak (`shortfall` / `surplus`: most people short or over at once)
and `hours` (every 15 minutes of it added up), which the harness prints. The preview counts
people short itself ([below](#the-preview)).

### The cost function

`scoreCandidate()` in `engine.ts` is the single place every trade-off lives. Higher
is better; `-Infinity` is inadmissible. Default weights:

| weight | value | effect |
|---|---|---|
| `unmet` | 100 | reward per unmet slot closed |
| `adjacent` | 80 | extend a block of the same function |
| `newFunction` | 60 | cost of adding a function they aren't on |
| `functionCount` | 40 | squared cost per function beyond `comfortableFunctions` (2) |
| `scarce` | 30 | favour hard-to-staff functions while their people are free |
| `preferred` | 25 | preferred-assignment bonus |
| `waste` | 25 | cost per slot consumed that was ALREADY covered |
| `shortBlock` | 4 | per minute below `PREFERRED_MIN_MINUTES` (inert today) |
| `flexibility` | 3 | per function the employee is trained on |

`flexibility` is the biggest lever on a tight day: it spends specialists first and
keeps multi-skilled people free for whichever hole appears next.

## The smoothing pass

The fill places one person at a time and cuts each block where a target changes. It never
looks back. `smoothAssignments()` (`smooth.ts`, Dec 2026) starts from the finished day and
repeatedly makes the one change that improves it most: a **move** (one person takes another
job for a while, and one other person may step into the hole) or a **trade** (two people swap
everything between two times, such as after lunch). Then it **untangles**: where a change
between breaks is left, it keeps that person put, lets everyone else settle around it, and
keeps the result only if the day came out better.

What "better" means, in this order. It is a price list, `SMOOTHING` in `smooth.ts`, and there
are **no settings** behind it. What the floor needs is said in the targets grid.

1. **The targets.** As few people short as can be, added over all jobs.
2. **When some job must go short:** never leave one with nobody on it if that can be helped,
   and staff a job fully in the hour its target goes **up**. That is when its work arrives: the
   floor gets a wave at 11:00, an hour before the 12pm shift, and without this rule the wave's
   own new spots were the ones left empty, because filling them means moving people between breaks.
3. **The day people like** (Michael, Dec 2026: "at least 2 different job functions per day",
   changing at their breaks): a full day is two jobs, half and half. "Half" is up to 60% of the
   day on one job, as lunch is rarely in the exact middle. Changes come at lunch or a break.
   Between breaks people move only when 1 or 2 needs it. Days under six working hours aren't split.

A job whose target is **zero** at that hour (Locus after 19:00) costs a little per 15
minutes: somebody with half an hour left finishes where they are, somebody with longer goes
to a job that is running. Before, about 8 hours a day went to closed jobs.

Rules it keeps: required assignments never move; blocks stay 30 minutes or more; the
result depends on the data alone, past schedules included (whole-number prices, no
randomness, no clock).

Before and after, the same made-up days of a 45-person team on the Default Team's targets,
average per day:

| | ordinary days | thin days (7-11 off) | jumpy targets |
|---|---|---|---|
| full-day people with two jobs, half and half | 9.5 -> **31** of 34 | 9 -> **26** of 30 | 13 -> **32** of 35 |
| ...on one job all day | 18.5 -> **0** | 10 -> **0.5** | 10 -> **0.2** |
| job changes between breaks | 14.9 -> **8.9** | 17.9 -> **8.3** | 22.2 -> **16.2** |
| sent back to a job they left | 11.5 -> **1.0** | 11.9 -> **2.0** | 25.1 -> **4.5** |
| hours short | 22.0 -> **18.3** | 34.8 -> **31.3** | 20.1 -> **16.8** |
| hours a job had nobody on it | 10.6 -> **0** | 15.4 -> **0** | 6.6 -> **0** |

The hours short are, within 0.1h, the fewest *any* schedule could leave with those people.
About four of the changes between breaks are the startup crew at 08:00; most of the rest is
the 11:00 wave.

**A job with a big target carries more of a shortage.** On the thinnest saved day (9 of 45
off) RT-pick was 11 hours short. Spreading a shortage in proportion was tried and changed
nothing: RT-pick simply asks for the most people. If a job can wait at an hour, say so in the
grid by lowering its target there.

**A move may start whenever somebody comes in or goes home**, not only when a target or a break
changes. A version that skipped those moments left a job empty when its only person went home
early; `tests/builder.test.mjs` caught it.

### Mixing jobs up from day to day

Two similar days used to give everybody the same jobs. Since Dec 2026 the builder reads who
did what on the last five **scheduled** days before the date (within two weeks, so Monday looks
back at last week), from the saved schedules, hand edits included
(`server/utils/recentJobs.ts`, `GET /api/schedule/recent-jobs?before=`). The latest day counts
most, each earlier one 0.6 times the next (`recentShares()` in `prepare.ts`). A job somebody has
just been doing then costs a little per 15 minutes (`recentJob` in `SMOOTHING`).

- **It is not random** ([Shuffle](#the-preview) is, when somebody asks for it). The same people, targets, time off and past days always build the same
  schedule. Rebuild a day without changing anything and nothing moves; change the day before
  and it may.
- **It comes last.** The price is too small to leave a job short or to pay for a change between
  breaks; it only chooses among days that are otherwise as good.
- **It can't invent options.** Somebody trained on two jobs keeps those two, and required
  assignments repeat as asked.
- **It never stops a build.** No past schedules, or a failed read, builds the day without the
  mix-up; after a failed read the preview says so.
- Days built out of order look back only at the days saved before them.

Ten working days in a row, 45 people, with nobody off (the hardest case) and with the usual
few off:

| | old builder | new, no mix-up | new |
|---|---|---|---|
| people repeating the whole day before, nobody off | 100% | 100% | **5%** |
| ...usual time off | 69% | 21% | **8%** |
| different jobs per person in a week, nobody off | 1.6 | 2.4 | **5.4** |

Hours short, split days and changes between breaks were the same with and without it.

**Untangling never changes what is covered**, only who covers it. So a caller that only
reads coverage can skip it (`untangle: false`), as it takes most of a build's time (45 people:
under half a second with it). Nothing in the app does since the Staffing Outlook stopped
running the engine. `tests/builder.test.mjs` holds that promise and the others above.

## Break and lunch holes are not gaps

**The builder does not treat a hole during a 15-minute break or the lunch window as
a gap.** The team lead's rule: when a whole shift goes on break, the floor does not
expect Pick to be staffed for those fifteen minutes, and listing 34 such holes on
every build buried the two or three a supervisor could act on.

How it works, in `prepare()`: one `mustCover` mask, shared by every function, is 0
inside any active shift's break or lunch window. Shortfalls there are not scored,
not chased by the engine, not reported as gaps, and not counted by the feasibility
check or the harness (which prints them as "break/lunch holes not counted").
Demand itself is untouched, so blocks still span the window rather than
fragmenting around it.

History: for part of Sep 2026 each job had **Keep covered during 15-minute breaks**
and **Keep covered through lunch** checkboxes (`break_coverage_required` /
`lunch_coverage_required`, migration 006) that made its holes count and rewarded
closing them. Measured on the dev data (Help desk, flag on vs off), they never covered one more break or lunch slot, so they were removed
from the form and the engine. The columns are still in the database; nothing
reads them.

## Job function settings the builder uses

Only one: **Active** (inactive jobs are left out of the build and the targets grid).
Adding a job asks for a name and a color; Edit adds Active.

Removed from the form and the builder in Jan 2027, columns left in place and unread:
**Max people at once** (`max_headcount`) and **Send spare people here first**
(`surplus_overflow`). None of the 47 jobs on the four dev teams had either one set.
Measured on the dev data: a limit equal to the top target on every job left 12 of 42
people with 21 hours of nothing to do (0 without limits). "Spare first" on Projects took
it from 11 to 34 hours a day; raising its Staffing Target by 4 from 12:00 to 16:00 took it
to 24.5, so targets cover that need. With neither set, builds are the same as before, block
for block (300 made-up days and five real ones). Before this goes live somewhere, list the jobs it changes:

```sql
SELECT t.name AS team, j.name AS job, j.max_headcount, j.surplus_overflow
FROM job_functions j JOIN teams t ON t.id = j.team_id
WHERE j.max_headcount IS NOT NULL OR j.surplus_overflow;
```

Also removed from the form, columns left in place and unread: **Staffing priority** in Dec 2026
([why](#why-staffing-priorities-were-removed)), and in Sep 2026
**Productivity rate / unit of measure** (nothing used them), **Exclude from
staffing targets grid** (`exclude_from_targets`: it only hid the job's row — any
targets the job already had were still staffed, just no longer visible; every
active job now gets a row), and the two keep-covered boxes above. The update
route only writes a nullable column the form actually sends, so saving the form
leaves these columns as they are.

---

## Why the period engine was removed

A second placement engine (`periodEngine.ts`, the "Automated Schedule Builder V2"
card) ran for most of Sep 2026. It answered the team lead's complaint that this
engine moves people between jobs inside a couple of hours, by giving each person
one function per stretch between breaks.

(Priorities below are the staffing priorities that were
[removed in Dec 2026](#why-staffing-priorities-were-removed).) The team lead judged its schedules worse, and the numbers agreed. Ten dev days, same
inputs, measured before removal:

| | this engine (kept) | period engine |
|---|---|---|
| unmet, all functions | 239h | 240h |
| unmet on priority 1–2 functions | **34h** | **96h** |
| unmet on priority 3 functions | 171h | 115h |
| people changing job mid-stretch | 136 | 40 |

Total coverage was a tie, but the period engine let the functions the floor ranks
highest go short: priority was only a score term there, where this engine fills in
strict priority order. It also ignored `surplus_overflow` (a setting since removed; it checked "keep doing
what they already do" first, and almost everyone already had a function).

**The trade that came back with it:** this engine moved 11–16 people a day to a
different job mid-stretch, nearly always at an hour boundary where a target
changes. It did become the complaint again, and [the smoothing pass](#the-smoothing-pass)
(Dec 2026) is the answer, inside this engine.

## Why staffing priorities were removed

From Aug to Dec 2026 each job had a **staffing priority**, 1 (fill first) to 5 (drop first),
and it was strict. It answered a real complaint: scarcity alone staffed Projects, which can
wait, while EM9 ran short. But it was one more thing to keep right, and strictness was
expensive. Whenever a shift went home, people had to be pulled off priority 3 jobs in the
middle of a stretch to refill priority 2 ones, and one-person jobs such as Runner stood empty
for hours. Measured on the same days, dropping it left total coverage the same and removed
about half of the job changes that remained.

Michael agreed to drop it on Dec 26 2026. What it costs: the big jobs that used to be
protected (Locus, RT-pick) now share the shortage. The column and its API field are still
there, unread by the builder, so nothing entered is lost.

---

## The preview

One page, three tabs (Jan 2027): **Schedule**, **Targets** and **Required assignments**
(`components/create-schedule/`). A build or a copy opens the day in place of the tabs
(`DayPreview.vue`). Michael picked this over a list of who changed and a before-and-after, which he
found too noisy: *"I personally like seeing the schedule."* From the top:

1. **The day**, "Not saved yet", and how many are working, off, or have nothing to do (orange, and
   only when somebody does).
2. **To fix**, only when there is something. One sentence each with **Fix it**, which opens the
   right tab at the right person, or a link to Team Setup. Fed by the engine's own `actions`
   (`EngineResult.actions`, `PreparedInput.actions`), **never** by pattern-matching message text.
3. **One line on what's short**: "Up to 7 people short at 11 AM, and 5 at 4:30 PM", or "Every
   target is covered." **Which jobs?** opens the times, the jobs and any reason worth saying.
4. **The schedule**: everyone by shift, each job a bar in its own color (`DayBars.vue`). Read only;
   people are moved on the View/Edit Schedule page, where Save lands.
5. **Save**, **Shuffle** and **Don't save**, always in view.

**It builds itself again** when a target or a required assignment was changed since
(`composables/useBuildInputs.ts` counts those changes). There is no Build again button: the same
data always builds the same day. The browser's Back button goes from the preview to the day.

**Shuffle** (Jan 2027, Michael: "so the team lead or supervisor could shuffle it a few times if they
wanted") fills the same day another way, as often as it's pressed; **Undo shuffle** goes back one at
a time. Only a built day: a copy stays a copy. It changes one thing, what people are said to have
done lately: 70% stays what they did, 30% is luck (`utils/scheduleEngineV2/shuffle.ts`). That is
the builder's last and smallest say, so a shuffled day is as well staffed and required assignments
stay. Measured on two teams of 42 and 45, sixteen shuffles: the same hours short every time, 26 to
35 people with other hours than the version before, and 43 to 52% of the hours on a job the person
also had the last saved day (41 to 43% for the plain build). A small team may have one way only; it
says so and keeps the day. A day built again after a target changed is shuffled the same way.

**What's short is counted from the schedule shown** (`utils/shortTimes.ts`), so a built day and a
copied one read alike. It counts people at once, never hours added up, and leaves out the break and
lunch holes above. For a built day it adds up to the engine's own gaps
(`tests/short-times.test.mjs`). Spare people aren't mentioned: targets are a minimum.

**A build that can't be made** says "Nothing was built or saved" and why, on the Schedule tab. That
includes **a failed load**: if employees, shifts, targets, training, required assignments, shift
swaps, time off or the saved day cannot be loaded, nothing is built. The shared loaders turn a
failed request into an empty list, so this used to read as "No active shifts found", or quietly
build without anyone's required assignments or time off.

**Keep `actions` and `warnings` distinct when adding a message.** `actions` means a
person must change something in the app - missing training, an unassigned shift, a
stale target cell - and each is `{ message, fix, employeeId? }`, where `fix` (`FixPlace`) is where
it's fixed. `warnings` is context with nothing to do, and shows as a small grey line; almost
nothing uses it. In one list, a clean build read as a page of problems.

Write messages for a supervisor at a site that did not build this app: no
"headcount-hours", "surplus deployed", "pin" or "shortfall", and times as "8 to 11:30 AM"
(`utils/clockText.ts`). Use `EngineEmployee.displayName` ("First Last") in a sentence; `name` is
"Last, First" and is for lists and the grid.

## Staffing targets

The **Targets** tab (`components/create-schedule/TargetsTab.vue`; `/admin/business-rules`, its
address until Jan 2027, still leads there (`pages/admin/business-rules.vue`)). Hour columns come from the team's **active shifts**
(never hardcode the range), plus any hour that still has a target, so a leftover can be cleared. It
ends with three lines per hour:

- **Needed**: the jobs' targets added up, from what's in the boxes.
- **On shift**: people whose shift covers any part of that hour.
- **Spare**: the difference, red when it's below zero.

**Each box saves on its own** when you leave it or press Enter, one value at a time
(`useBoxSave`). One that didn't save says which and why, with Try again and Undo, and leaving the
page with one asks first. Where the grid doesn't fit, each job is a line that opens to its hours,
so nothing scrolls sideways. If the targets, jobs, employees or shifts don't load, the page says
so; it used to draw zeros, as if every target were gone. The mouse wheel changes nothing.

**On shift ignores time off, breaks and lunch, on purpose.** These are targets for any day, so
there is no time off to apply. A given day can be tighter: on 2026-09-01 this grid showed +14
spare at 4PM while the day itself was 3 short, because the 12pm shift takes lunch at 16:00. The
preview shows the day as it really is. The "On shift" hour rule is `utils/shiftHours.ts`, shared
with Team Setup → Training Matrix.

## The dated coverage preview (removed Sep 2026)

Create Schedule used to carry a "Training & Coverage Preview": for one date, spare
trained people per job and hour after time off, breaks and lunch
(`GET /api/schedule/coverage-preview`, which ran the engine's `prepare()`). It moved
to Team Setup and then, at Michael's request, became the **Training Matrix** — a
static view of training depth from regular shifts, with a per-job training target
([CONTEXT.md](./CONTEXT.md#training-matrix-team-setup)). The endpoint went with it;
nothing in the builder used either. A dated view did come back, built on these lessons: the
**Staffing Outlook** ([STAFFING-OUTLOOK.md](./STAFFING-OUTLOOK.md)). It reads each day through
this builder's `prepare()`, then counts the places nobody could fill; since Dec 2026 it no
longer runs the engine. Lessons for any dated view:

- **Keep it in people, not hours.** A day-long hours total read *+59h spare* on
  2026-09-01 while the floor was *3 people short at 11AM*.
- **Show the worst 15 minutes beside the hourly figure.** The same day ran
  `+2 +3 +5 0 -3 +18 ...` hourly but `+2 -2 -12 0 -8 +1 ...` at the worst
  quarter-hour; break and lunch cliffs are invisible otherwise.

## Reading a build result

Most "gaps" are not the builder's fault. Attribution of the 141 missed
slot-headcount on a real 2026-08-03 build, before the shift-envelope clip:

| cause | share |
|---|---|
| target set outside any shift | 21% |
| whole-floor break/lunch cliff | 24% |
| floor genuinely short of bodies | 42% |
| pinned coordinator, unmovable | 13% |
| **builder placing someone wrong** | **0%** |

Assigned headcount equalled on-clock headcount at all 96 slots — zero idle labour.
Before treating a gap as an engine bug, check whether anyone was actually available.

**Operational fixes usually beat engine changes.** Staggering the 09:45 and 19:00
breaks is worth ~31 slot-headcount on a typical day and is the only thing that helps
a function whose shortfall sits entirely inside a break cliff — no priority setting
can reach it.

---

## Gotchas that bite

**A new hire is left out until their start date** (Dec 2026), and the preview says so.
The builder used to look only at Active, so somebody typed in ahead of time was scheduled at
once, while the Staffing Outlook waited for their start date.

**Builds are scoped to one team** (since Aug 2026). The builder fetches inputs through
the normal team-scoped APIs, and `getTeamFilter` now returns the caller's own team for
everyone, super admins included. A super admin builds for a different site by switching
team in the side menu.

Before that fix a super admin read **every team's** employees, targets and training at
once and then wrote the result into their own team. With two sites that either failed
the whole save (job functions are matched by NAME, so a shared name like "Pick" resolved
to the wrong team's record and the training trigger rejected it) or silently put another
site's people on this site's board (when the name existed at only one site). Orphaned
`team_id = NULL` rows are no longer unioned in either.

**Targets are a MINIMUM, not a cap.** Surplus above target is deployed and
*reported* by the engine, never suppressed. The preview doesn't mention it.

**Three DB triggers can reject a save**, and one bad row fails the whole
transaction: training (Meter-parent aware), no overlapping assignments per
employee/day, and duration >= 15 minutes (migration 017; was 30).

**`scripts/sim-builder.mjs` used to contain a *duplicate* of the algorithm** and
drifted from it, so engine changes were judged against code that was never shipped.
It now bundles the real source with esbuild and calls it, and holds no scheduling
logic of its own. Keep it that way: if a metric needs engine logic, the logic
belongs in the engine.

---

## Validating a change

**→ Full guide: [TESTING.md](./TESTING.md).** The short version:

```bash
node scripts/sim-builder.mjs 2026-08-03                   # the first team
node scripts/sim-builder.mjs 2026-08-03 --team "Site B"   # a specific team
```

`npm test` runs the promises on made-up days (`tests/builder.test.mjs`). To see a readable
schedule, `node scripts/seed-builder-mock.mjs` makes a 45-person team, "Builder Mock", on a
copy of the Default Team's shifts, targets and training mix.

The harness replays real DB rows through the **real** engine and prints idle hours,
functions/person, unmet and over-target per function, **fixable unmet** — unmet
demand at a moment when a trained person was idle or spare on a full job — **job
changes** over the whole day, and **bouncing**, the
stretches between breaks that carry more than one function. Fixable is the engine's
own miss; a large unmet with zero fixable is simply a short floor. Because
`prepare()` fixes the input order, it builds exactly the schedule the app would —
checked row for row against a real build in Sep 2026.

Run the same date before and after the change and confirm the **total** short did not go
up, no job has more hours with nobody on it, and days are still split in two. Then read
the per-function breakdown: which job carries a shortage can move between jobs with equal
totals, and a job that suddenly carries most of it is worth a look.

Validate training against the `employee_training` table as the DB trigger reads it,
never against an engine's own notion of training, which cannot catch a training bug
by construction. For anything that renders, also run `node scripts/ui-smoke.mjs`.

---

**Last Updated**: December 2026

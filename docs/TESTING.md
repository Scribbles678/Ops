# Testing & Verification

There is **no unit test suite**. Verification here is four tiers, each catching a
class of problem the one above it cannot. Use the smallest tier that covers your
change, then say in your report which tiers you ran and which you skipped.

**`npm run check` runs every automatic check below in one command** (needs Docker and
`playwright-core`): the stock math, the headcount (in halves), the people on each job (`tests/job-coverage.test.mjs`) and the Staffing Outlook's counting
(`tests/staffing-gaps.test.mjs`), types, the build, every migration twice from an empty
database, Supplies' rules, everyday saves, attendance, who can read what, who may make
someone which role (`tests/access.test.mjs`), who may go over the time-off limits and the Staffing Outlook's gaps,
shift changes and holidays (`tests/staffing-outlook.test.mjs`) through the API, and every
screen at eight widths, then the Supplies jobs a mistake would hurt most in a browser
(`scripts/check-flows.mjs`; since Jan 2, 2027 also that the display board says so when the network is gone, never shows yesterday as today, and closes a form left open, on a made-up day; its grouping is in `tests/board.test.mjs`; also that Home's background is chosen from the side menu, on any page, and kept on the account, so it's there on another computer, and that old Settings links open the right page and an unsaved rule survives a change of tab; since Dec 28, 2026 also that each number on the Overview opens a tab
that agrees with it, and that the stock battery's color is what's on site, orders or not; since Jan 2027 that the days from ordering to delivery changed on a supply's page are its vendor's other supplies' too, that
a min that's too low can be settled from Setup with Use these or Keep mine, that an order marked placed stays on the page and counts for the managers, that Enter saves neither a delivery nor a new order, that History finds an order by a supply on it, and that
the last number of the week's count, found by name, finishes it and shows what to order, and that an order goes with the delivery date typed and warns when it's after the first supply runs out). At the end every how-to guide is done in a browser exactly as its steps say, on a computer and on a phone, on the demo
site (`scripts/guide-pictures.mjs --check`, [HOW-TO-GUIDES.md](./HOW-TO-GUIDES.md)). It uses its own container, port and build folder and removes them, so it can't touch
your database or a running dev server. Run it before every commit; the tiers are for looking
closer. Its browser jobs (`scripts/check-flows.mjs`) also go through Create Schedule from picking
a date to Save: the preview, Shuffle, Fix it, targets, required assignments, copying and two leads saving
at once, on made-up answers, so they save nothing. That what the preview calls short is what the
builder left short is `tests/short-times.test.mjs`. `tests/employee-overview.test.mjs` reads the Employee Overview as a Supervisor and as a Team Lead, attendance day by day and what To look at lists; `noteStaysWithThePerson` checks a half-written note is never saved on somebody else. `uploadTheErrorLog` drops an error log in, pastes the same one,
answers the questions, renames an Operation all through the sheet, saves, and undoes it ([ERROR-LOG.md](./ERROR-LOG.md)). `newSchedulePage`
edits a day on the new Schedule page and `takeAttendance` goes through a stand-up and All at 2:25 PM on a made-up day, to see that only people who should be here then are asked about. `requestFormWeek` presses ← and →,
picks and types dates and changes the person on the request form, with the oldest answer coming last: the week's dates, its days and the day picked must agree.

**One at a time on a PC.** A second `npm run check` says which folder's check it's waiting for and
starts when that one ends, however it ends (`scripts/take-turns.mjs`). Run it in the background and
let it wait. Side by side they fill the processor: on Jan 1, 2027 three at once took over twice as
long each and failed at random.

**Screens are made from the shared pieces.** `scripts/check-ui.mjs` counts the buttons, drop-downs,
boxes, tables, windows, browser pop-ups and hover tooltips that are made by hand, and `npm run check`
fails when one of those numbers goes up, naming the files. Use the piece
([UI-STANDARD.md](./UI-STANDARD.md)); when a hand-made one goes, lower its number. Same for
`TYPE_ERRORS` in `scripts/check.mjs` (66 since Jan 2, 2027, 168 in December): both only go down.

**Documents go in the same commit as the code.** `scripts/check-docs.mjs` knows which document
covers which part of the app. Git runs it before every commit (`.githooks/commit-msg`), for a
person and for any agent, and refuses code whose document isn't in the commit. When nothing a
document says has changed, say so in the message on its own line: `Docs: none needed, <why>`.
`npm run check` runs it too: links that go nowhere, and migrations, pages, gates or roles no
document names, fail. Turned on once per clone: `git config core.hooksPath .githooks`. A new
part of the app gets a line in its `AREAS` list.

| Tier | Command | Catches |
|---|---|---|
| 1. Build + type check | `npm run build`, then `vue-tsc` (below) | broken imports and syntax; type errors |
| 2. Engine harness | `node scripts/sim-builder.mjs <date>` | schedule quality regressions |
| 3. Browser smoke | `node scripts/ui-smoke.mjs` | render failures, JS errors, wrong-looking screens |
| 4. Migration harness | throwaway Postgres (below) | a migration that crashloops the pod |

**A build passing means nothing rendered correctly.** The banner bug of Aug 2026 —
a perfectly generated schedule reporting "Schedule could not be generated" — compiled
cleanly and was only ever visible in tier 3.

---

## Tier 1 — build, then type check

**`npm run build` does not check types.** Nuxt strips them without checking unless
`typeCheck` is set, and it is not, so a build passes with type errors in it. Check
types separately; nothing needs installing, `npx` fetches the tools:

```bash
npx --yes -p typescript@5.9 -p vue-tsc@3 vue-tsc --noEmit -p .nuxt/tsconfig.app.json
npx --yes -p typescript@5.9 -p vue-tsc@3 vue-tsc --noEmit -p .nuxt/tsconfig.server.json
```

The code is **not** type-clean: about 220 errors in the app and 4 on the server
already exist (Sep 2026), almost all "possibly undefined" from strict index access.
So judge a change by its **own** errors: filter the output to the files you touched,
and any flagged line that exists unchanged in `git show HEAD:<file>` was there before.
The counts should not go up.

---

## Tier 2 — the engine harness (`scripts/sim-builder.mjs`)

Replays **real database rows** through the **real engine** and prints quality
metrics. Read-only; it never writes a schedule.

```bash
node scripts/sim-builder.mjs 2026-08-03                    # the first team
node scripts/sim-builder.mjs 2026-08-03 --team "Site B"    # a specific team
```

It bundles `utils/scheduleEngineV2/` with esbuild and calls the engine directly.
**It contains no scheduling logic of its own** — that is the entire point of its
current shape. Because `prepare()` sorts its own inputs, the harness builds exactly
the schedule the app would (checked row for row against a real build). Before Sep
2026 it loaded rows unordered, and the engine breaks ties by order, so it disagreed
with the app on 10+ people's days.

> Until Aug 2026 this file held a hand-written *copy* of the algorithm. It
> drifted, so engine changes were being judged against code that was never
> shipped. If you ever find yourself re-implementing engine logic here to make a
> number come out, stop: fix the engine or fix the metric.

Availability, demand and Meter fan-out come from the engine's own `prepare()`, so
the scoreboard cannot disagree with it about who was actually free.

It reads **one team**, matching how the app scopes a build.

### Reading the output

```
===== Automated Schedule Builder =====
assignments: 185 | on-clock 331.0h | assigned 331.0h | IDLE 0.0h
distinct functions/person: {"1":3,"2":29,"3":13} | employees with no work: 0
UNMET 12.0h  |  OVER-target 51.3h  |  break/lunch holes not counted: 24.5h
  unmet by function: Locus 4.0h, Help desk 2.0h, Pick 1.5h, speedcell 1.5h, Conveyor 1.5h, RT-pick 1.0h, EM9 0.5h
  over by function:  Pick 14.0h, Locus 8.5h, X4 6.8h, EM9 6.8h, Conveyor 5.5h, Runner 4.0h, Projects 3.0h, Help desk 1.5h
FIXABLE unmet (a trained person was idle, or spare on a full job): 0.0h  <-- the engine's own misses
JOB CHANGES: 56 (9 mid-stretch) | sent back to a job they had left: 1
DAY IN TWO JOBS: 35 of 37 full-day people without a required job | one job all day: 0
BOUNCING: 9 of 176 stretches between breaks carry more than one function | people who switch mid-stretch: 8
    e.g. Grant, Lucille 07:00-08:45: startup 07:00-08:00 > Locus 08:00-08:45
  gaps: 10 | feasibility issues: 0 | things to fix: 0 | notes: 0
```

(A day with nobody off, `--team "Builder Mock"`: 45 people on the Default Team's targets,
from `node scripts/seed-builder-mock.mjs`; `--clear` removes the team. Dec 2026.)

- **IDLE** — on-clock hours nobody was given work for. Should be at or near zero.
- **UNMET** — target headcount-hours not covered, counting only shortfalls the
  floor cares about: a hole during a break or lunch window is reported separately
  as **not counted**. What is left is mostly *not* the engine's fault: targets
  outside shift hours, or simply too few bodies.
- **FIXABLE** — the number that matters. Unmet demand at a moment when a trained
  person was unassigned, or spare on a job already over its target. That is the engine
  genuinely missing something. Until Dec 2026 it counted only unassigned people and read
  0.0h on days with 3 hours the engine could have covered.
  **Non-zero fixable is a bug; a large UNMET with zero fixable is a short floor.**
- **OVER-target** — expected, not an error. Targets are a minimum, and surplus
  labour is deployed rather than parked.
- **distinct functions/person** — the readability of someone's day. Drifting
  toward 3-4 for everyone means the schedule got choppier; toward 1 means people lost
  their second job.
- **BOUNCING** — stretches between breaks (the free grid straight out of
  `prepare()`) that carry more than one function: someone moved to a different job
  mid-stretch. It runs around 5% of stretches on the dev data; a
  change that raises it makes the floor's day choppier.
- **JOB CHANGES** — over the whole day. Changes at a break or lunch are wanted; read the
  mid-stretch number, and sent back should be close to zero.
- **DAY IN TWO JOBS** — people whose longest job is no more than two thirds of a full day.
  Most should be; people trained on one job, or on a short day, can't.

### Judging an engine change

Run the same date before and after, and compare. Only one variable at a time.

- **The total short must not go up**, and FIXABLE stays 0.
- Then the per-function breakdown: with equal totals, which job carries a shortage can
  move. One job suddenly carrying most of it, or standing empty, is a regression the
  headline number won't show.

Validate training against the `employee_training` table as the DB trigger reads
it, never against the engine's own notion of training — that cannot catch a
training bug by construction.

**"things to fix"** echoes the `actions` from `prepare()` and the engine — the same
items Create Schedule's preview leads with. Each `FIX:` line ends with `[where]`, the
place its Fix it opens. A non-zero count means a person must change
something in the app (missing training, an unassigned shift, a stale target cell),
not that the engine misbehaved.

To see a state of the preview that real data does not produce (a failed
load, missing targets, a skipped required assignment), intercept the request in
Playwright — `page.route('**/api/pto/**', (r) => r.abort())`, or `route.fulfill` with
edited JSON — instead of breaking the database.

---

## Tier 3 — the browser smoke test (`scripts/ui-smoke.mjs`)

Drives the real app in a real browser, screenshots every main screen, and **fails
on any uncaught or console JavaScript error**.

```bash
npm i --no-save playwright-core          # one-time, see below
node scripts/ui-smoke.mjs                                  # defaults to :3000
node scripts/ui-smoke.mjs --base http://localhost:3001     # if dev fell back a port
node scripts/ui-smoke.mjs --build --date 2026-09-01        # also RUNS a build
```

Screenshots go to `scripts/.smoke/` (gitignored). **Look at them.** Half the value
is seeing what a supervisor sees; the pass/fail line only proves nothing threw.

`--build` actually generates and **saves** a schedule for `--date`. Point it at a
date you don't mind replacing.

`playwright-core` is deliberately **not** in `package.json`. It is a local dev tool
and has no business being installed during the production image build. It drives
an already-installed Edge or Chrome, so no browser download happens either.

If `npm run dev` reports a port other than 3000 (it falls back when something else
holds the port — a stale `docker compose` app, for instance), pass `--base`.

### Test against a preview server, not the user's dev server

**Do not point browser tests at `npm run dev`.** It is the user's own process, it
may be on a fallback port, and it breaks in ways that look like your bug:

- The `docker compose` **app** container is usually stale and holds port 3000, so
  `npm run dev` silently lands on **3001**. A `200` from 3000 may be a months-old
  build answering you.
- **Deleting a composable leaves Vite serving a stale module graph** — the dev
  server starts returning 500s on assets until it is restarted. Seen for real when
  `useAIScheduleBuilder.ts` was removed.

Instead, build and run the production output on a spare port. It is closer to what
ships, it is yours to restart, and it cannot disturb the user:

```bash
npm run build
curl -s http://localhost:3017/api/health    # must FAIL first: the port has to be free
DATABASE_URL="postgresql://postgres:postgres@localhost:5433/scheduling" DATABASE_SSL=false JWT_SECRET="local-smoke-test-secret-at-least-32-chars-long" NODE_ENV=development PORT=3017 node .output/server/index.mjs &
# Wait until setup is done: /api/health answers 503 "starting up" until then.
curl -sf --retry 30 --retry-all-errors --retry-delay 1 http://localhost:3017/api/health

node scripts/ui-smoke.mjs --base http://localhost:3017
```

**Another Claude session may be working in this repo at the same time**, with its
own preview server. If the port was already taken, the new server logs `EADDRINUSE`
and exits, and your tests then quietly run against the other session's server. So
check the port is free first, as above, and stop only **your** server, by its port:

```powershell
Stop-Process -Id (Get-NetTCPConnection -LocalPort 3017 -State Listen).OwningProcess -Force
```

Never stop servers by matching `server/index.mjs` on the command line: that also
kills the other session's (it happened, Sep 2026). And rebuilding `.output` swaps
the files under any server already running from it, so say so before rebuilding
while another session is active.

Rebuild and restart it after every code change — it serves the built output, so it
will not hot-reload.

**Anything about sign-in or cookies: test on the machine's LAN address too**
(`http://10.x.x.x:3017`), not only `localhost`. Browsers exempt localhost from the
rule that a `Secure` cookie needs HTTPS, so localhost tests passed for months while
the second site, on plain http, could not stay signed in (Sep 2026). To test
destructive or cross-team writes, run the preview against a throwaway copy of the
dev database (`pg_dump` into a scratch Postgres), never against dev itself.

### One-off browser scripts for things the smoke test cannot answer

`ui-smoke.mjs` proves screens render. For anything measurable, write a throwaway
Playwright script in the scratchpad and read real values out of the DOM. This is
how several real bugs in this repo were found rather than guessed at:

- **Tap targets** — `boundingBox()` on the week arrows showed 20x20 against the
  44x44 that Apple's guidance and WCAG 2.5.5 both require.
- **Colour contrast** — reading `getComputedStyle` for every schedule chip and
  computing WCAG ratios showed X4 at **3.68:1**, below the 4.5:1 floor.
- **Real interaction** — `page.tap()` with `hasTouch: true` proved the arrows
  actually paged the week, not just that they existed.

Pattern:

```js
import { chromium } from 'playwright-core'
const browser = await chromium.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
})
const page = await browser.newPage({ viewport: { width: 1500, height: 1000 } })
page.on('pageerror', (e) => console.log('PAGEERROR:', e.message))
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE:', m.text()) })
// log in, navigate, then measure whatever the change was supposed to affect
```

Always attach the `pageerror` / `console` listeners — a silent JS error is exactly
what a build will not catch.

To test how a screen handles slow or failing saves, answer the request in the browser
with `page.route()` (a delay, or `route.fulfill({ status: 500 })`). Two gotchas:
**`$fetch` retries a failed GET once by itself**, so a one-off injected load failure
heals unseen; keep failing until the test clicks Retry. And **Chromium fires `change`
when a focused input is removed** (a tab switch while typing), so that value saves as
if the box had been left.

**Screenshot, then actually open the image.** A pass/fail line does not tell you the
banner is red on a successful build, or that the time is clipped off a chip. Both
were found by looking.

### What to check by hand afterwards

The smoke test proves screens render; it does not know what they *should* say.
After a change, open the affected screen and confirm the numbers are right. For
multi-tenancy work specifically, log in as a second team's user and confirm you
see that team's data and nothing else.

---

## Tier 4 — migrations

A bad migration crashloops the pod on deploy, so validate before shipping:

```bash
docker run -d --name throwaway-pg -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=scheduling \
  -p 55432:5432 postgres:16-alpine
# pipe setup.sql, then every migration in filename order, through:
docker exec -i throwaway-pg psql -v ON_ERROR_STOP=1 -U postgres -d scheduling
docker rm -f throwaway-pg
```

(Docker Desktop on Windows rejects a one-letter container name, hence `throwaway-pg`.)

Migrations re-run on **every** boot, so re-run them twice against the same
database and confirm the second pass is clean. See `CONTEXT.md` for the ledger.

---

## Mock data

`scripts/seed-pto-mock.mjs` fills the PTO calendar with two weeks of realistic
absences so the page can be judged with content in it (`--clear` removes exactly
what it wrote — every row is tagged `[mock]`). See `PTO-AND-REQUESTS.md`.

`npm run seed:metrics` makes a five-team site with two years of time off, leaves, hires and
leavers for Site Metrics, and `npm run check` uses it too. See `SITE-METRICS.md`.

**To click through the whole app with data in it: `npm run seed:demo`** (about 45 seconds;
`-- --clear` removes it). It fills one site in the dev database, **Lakeside DC (mock)**:

| What | From | How much |
|---|---|---|
| Five teams, time off, leaves, hires, leavers | `seed-metrics-mock.mjs` | about 170 people now, one and a half to two and a half years |
| Supplies | `seed-supplies-mock.mjs --into` | 104 supplies, 9 vendors, 57 weeks of counts and orders, this week's count half done, late and part deliveries, corrections, 24 purchase requests |
| Jobs, training, schedules, errors, notes, points | `seed-demo.mjs` | a year; stand-ups for half a year |
| Staffing Targets: what the last month's schedules usually had | `seed-demo.mjs` | every working hour |
| Request rules, blocked dates, shift changes, refused requests | `seed-demo.mjs` | last four months to six weeks ahead |

- A re-run **deletes and rebuilds that site**, so anything typed there by hand goes. Its goals
  and attrition settings are kept. Nothing outside the site is touched, and any database that
  isn't on this machine is refused.
- It is filled up to the day it is run. After a few days the count and the deliveries look
  late, which is right: run it again.
- Order Picking and Packing & Shipping upload the error log, so they have an error rate; the
  other three type errors in by hand.
- Accounts, all `@lakeside.mock.example.com` with password `testpass123`: `manager`,
  `supervisor` (Order Picking, Packing & Shipping), `supervisor2` (the other three), `lead` …
  `lead5` (one a team), `supplies`, `viewer`.
- Site Metrics and Supplies → Reports open on the current month and year: early in January
  choose December or last year.

---

## Multi-tenancy checks

Team isolation is invisible with one team, so the dev database keeps a **second
team ("Site B")** and non-super-admin logins as fixtures:

| Login | Role | Team |
|---|---|---|
| `admin@example.com` / `admin123` | Super Admin | Default Team |
| `siteb.admin@example.com` / `testpass123` | Supervisor | Site B |
| `lead@example.com` / `testpass123` | Team Lead / Coordinator | Default Team |
| `kiosk@example.com` / `testpass123` | Kiosk | Default Team |
| `supplies@example.com` / `testpass123` | Supplies Coordinator | Default Team |
| `tenant.test@example.com` / `testpass123` | **no role** (tests the lock-out) | Default Team |

Sites (Oct 2026): on the dev database Default Team is in site **Main DC** and Site B in
**Site B DC**, so a Supplies check can confirm one site never sees the other's.

The kiosk account lands on `/display` and is locked there; use it to test the
request modal as staff see it, including the "Check my requests" UPI lookup.

Site B deliberately has a job function named **`Pick`**, colliding with Default
Team's, because job functions are matched by name on the builder's save path —
a collision is exactly what would break a cross-team build.

Any change touching `team_id`, `getTeamFilter`, `getWriteTeamId` or the builder
should confirm:

1. A super admin sees only their **current** team's data (switch in the side menu).
2. A team's admin sees only that team's data and cannot change team.
3. A build writes only rows whose employee, job function and `team_id` all belong
   to one team:

```sql
SELECT (SELECT name FROM teams WHERE id = sa.team_id)  AS row_team,
       (SELECT name FROM teams WHERE id = e.team_id)   AS employee_team,
       (SELECT name FROM teams WHERE id = j.team_id)   AS function_team,
       count(*)
FROM schedule_assignments sa
JOIN employees e     ON e.id = sa.employee_id
JOIN job_functions j ON j.id = sa.job_function_id
WHERE sa.schedule_date = 'YYYY-MM-DD'
GROUP BY 1,2,3;
```

One row, all three columns the same team. Anything else is a leak.

Any change to a **write** endpoint, the roles, or account management should also confirm:

4. A write that names another team's row is refused. Signed in as `siteb.admin`, a
   request, time-off entry, schedule row, required assignment or target naming a
   Default Team employee, job or shift gets 400 or 404, and nothing is written.
   Migration 024's `…_same_team` foreign keys refuse it in the database too, so a
   **500** mentioning one of them means an API check is missing
   (`server/utils/teamOwnership.ts`).
5. The kiosk gets 403 on everything except the board's reads, submitting a request
   and the UPI lookup, and the employee list it reads has no `upi`.
6. `siteb.admin` (a Supervisor) sees only Site B's accounts on the Users page, and
   is refused when creating a Super Admin, a Site Manager or a Supervisor, making someone
   one, or changing a Supervisor's role, and when adding an account to Default Team, or
   editing or resetting an account on another team or a Super Admin's. Nobody can
   deactivate themselves or change their own role.
7. "Today" follows the team's time zone. Give Site B a zone whose date differs from
   the server's at the time of the test (e.g. `Pacific/Kiritimati`, UTC+14): the
   availability strip, request notice and display board use that zone's date.
8. **A multi-team account** (migration 027). As a Super Admin, give a Default Team
   supervisor Site B under More teams. Signed in as them: working in one team shows and
   saves only that team; a switch (the side menu) moves this browser only — a
   second session stays put; Site B's supervisor sees them but can't edit them;
   taking Site B away signs out a session working in Site B.
9. **Sites and Supplies** (migrations 029–030, [SUPPLIES.md](./SUPPLIES.md)). Any change
   to a Supplies route, `getSiteFilter` or the Supplies Coordinator role: `siteb.admin`
   sees only Site B DC's supplies, and a team with no site gets the "isn't part of a
   site yet" 403; `supplies@example.com` lands on Home, is sent to `/supplies` from
   every other page but My account (`/display` too), and gets 403 from every team read (employees,
   schedule, time off, requests, settings); the team lead and kiosk get 403 from
   `/api/supplies/*`; changing the coordinator's role applies on their next click.
   For vendors and supplies (migration 031): `siteb.admin` gets an empty list of Main
   DC's vendors and supplies, 404 changing or deleting one by id, and 400 adding a supply
   under a Main DC vendor; every change to a supply's min, max, daily usage or active
   appears in `GET /api/supplies/:id/changes` once, with the actor's name.
   For counts and orders (migration 032): Site B gets 404 opening, receiving or closing a
   Main DC count or order; a count refuses changes once a newer one has started, and a
   closed order refuses them (409); a
   counted or ordered supply can't be deleted. The expected amounts are worth checking
   against a hand-worked number (last count + deliveries − usage × working days): on a
   copy of dev, move a finished count back two weeks (`due_date`, `count_date`,
   `finished_on`), date a delivery in between (`supply_receipts.received_on`), enter the
   week's first number and compare the lines' `expected_qty`. That this week's count opens with last
   week's unfinished, which stays as it was, is in `tests/supplies.test.mjs`.
   For the dropdown lists (migration 033): on a copy of dev with `supply_options` dropped,
   the first `GET /api/supply-options` returns the defaults plus values already in use
   (case-variants folded), and a second boot changes nothing; a rename moves every supply
   using it and reports the count; removing an option in use is a 409; a supply with a
   UofM or category not on the list is a 400; Site B gets 404 renaming or removing a Main
   DC option and its own untouched defaults.
   For How to order (migration 041): on a copy of dev, a site whose lists were already
   filled gets only the new list (Ariba, Email, Website) on the next read, and a UofM
   removed before 041 doesn't come back; a re-boot leaves the marker at one row. A vendor
   takes a listed method (saved as the list spells it), refuses an unlisted one (400) and
   takes empty as Not set; renaming a method moves every vendor using it ("1 vendor"),
   and removing one in use is a 409. In the browser, a choice added from the vendor
   window's Settings button is in its dropdown as soon as Settings closes.
   For the weekly count by vendor (Oct 25): on a copy of dev whose open count started
   before supplies were added, opening it adds them once (logged; a second open changes
   nothing). Then on a fixture of five vendors and ~50 supplies with a count due today:
   adding a supply puts it on the count in the same save; reactivating one puts it back
   with expected from its last count; deactivating an uncounted one takes it off, a
   counted one stays; a supply only on the open count, uncounted, can be deleted, one with
   past counts is still a 409 and keeps its line; deactivating the last one left
   completes the count; a supply added after that waits for the next. In the browser:
   the vendors left and their "x of y", a finished one folded away; a vendor left half done; Find
   counts a supply of any vendor in the results; past counts open grouped by vendor; no sideways
   scroll at 390 px on any Supplies tab (a scrolling table needs `relative`, or a hidden `sr-only`
   header widens the whole page).
   For packaging and To order (migrations 042–043, Oct 25): selling by the case / pallet
   needs its sizes (400, and the CHECK refuses it in SQL); cases per pallet is whole. With
   a count due today: case of 4 sold by the case, 20 of min 24 / max 72 → 13 cases (52);
   1,000 already on order covers 450 of min 500 → nothing; MoQ 100 beats max − count;
   4 + 5 on order of min 10 / max 50 → 41; exactly at min counts; a pallet of 6, need 18 →
   3 pallets; a pallet of 40, need 17 → 1 pallet. Corrections re-work an untouched line or
   take it off; a hand-set quantity survives corrections (flagged when back above min) and
   setting it back to the suggestion clears "changed by hand"; taken off stays off and
   can be put back; a newer count resets an older line; placing a vendor makes one order
   dated today at current prices and clears its To order; a New order takes its supplies
   off To order; Site B sees none of it. In the browser: the supply window's packaging
   (MoQ converts with the unit), In packs adds up and saves, the To order cards (box in
   cases, = roll under it, whole cases only), take off / put back, Order placed with a PO #.
   Not coming (054), what runs out before the next count's order, the week's line for
   managers and a request's changed day are in `tests/supplies.test.mjs`.
   Selling units (042, revised Oct 25): any unit on the UofM list, with its size (a unit
   off the list is a 400, no size is a 400 and a CHECK); renaming "carton" renames it on
   the supplies sold by it, removing it is a 409 while one is; picking or changing to the
   supply's own UofM stores `uom`. Who it's for (044): required (400), on both lists, the
   calendar, the log on asking and on receipt, prefilled in the form, shown in Mark
   received. Run it after 7 pm Central too: "Mark ordered" on a request made that evening
   must work (the asked-on date is the site's, not UTC).
   For the calendar, status, chart, Reports and purchase requests (migrations 039–040): on
   a copy of dev seeded with a known history, check each supply's status, on hand,
   run-out and order-by dates against hand-worked numbers (the pure rules are
   `utils/supplyMath.ts`; a scratch `node --experimental-strip-types` script can import it
   directly), a month of the calendar (counts done / late / missed / due, orders,
   deliveries, ETAs, requests), the Reports totals, a working-day change moving on hand
   now, and the request flow end to end — the coordinator can't file one, a Team Lead
   can't read the site's list or act on one, Site B gets 404 on Main DC's.
   For the count day, self-completing counts and the change log (migration 034): the save
   that counts the last line completes the count, a cleared
   number un-completes it, and the count locks when the next starts; the
   coordinator gets 403 changing the day and reading `/api/supply-log`; a day change makes
   its next date the count due (`supply_count_day_from`) and Site B keeps its own day; every
   action writes exactly one log sentence (a no-change save writes none), in the order it
   happened, and Site B sees none of Main DC's.

### Before deploying a team-scoping change to work

Orphaned `team_id = NULL` rows are invisible to every team-scoped read, so on an
install that still has them the data appears to **vanish**. Count them on the
target database first, and repair them by hand — never as a shipped migration:

```sql
SELECT 'employees', count(*) FROM employees WHERE team_id IS NULL
UNION ALL SELECT 'schedule_assignments', count(*) FROM schedule_assignments WHERE team_id IS NULL
UNION ALL SELECT 'staffing_targets', count(*) FROM staffing_targets WHERE team_id IS NULL
UNION ALL SELECT 'employee_training', count(*) FROM employee_training WHERE team_id IS NULL
UNION ALL SELECT 'user_profiles', count(*) FROM user_profiles WHERE team_id IS NULL;
```

A team-less **user** is now refused all data (403) — check that list too, and
assign a team before deploying, especially for a kiosk/display account.

---

## The local dev database

```
postgresql://postgres:postgres@localhost:5433/scheduling   (docker: scheduling-app-v2-db-1)
```

`npm run dev` is the source of truth locally. The `docker compose` **app** service
builds an image from source and can be stale — if it is running it also holds port
3000, which silently pushes the dev server to 3001. `docker compose stop app` if
you aren't deliberately testing the container.

---

**Last Updated**: October 2026

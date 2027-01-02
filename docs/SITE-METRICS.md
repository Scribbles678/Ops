# Site Metrics

Staffing, absence, attrition and leave for **every team at a site**, on one page
(`pages/site-metrics.vue`, "Site Metrics" in the side menu). Built Oct 2026 for the site
managers, who wanted the whole site at a glance: staff levels, the employee /
contractor mix, planned vs unplanned absence, attrition and leaves of absence.

This is the one home for the feature. The roles are in [ROLES.md](./ROLES.md); time off
in general is in [PTO-AND-REQUESTS.md](./PTO-AND-REQUESTS.md); sites themselves came with
Supplies ([SUPPLIES.md](./SUPPLIES.md)).

---

## Decisions (Michael, Oct 25 2026)

| Question | Decision |
|---|---|
| Who sees it | **Supervisors, Site Managers and Super Admins**, for the site of the team they're working in. Team Leads, kiosks and the Supplies Coordinator don't. Since Dec 2026 a **View only** account given the page does, for its own site ([ROLES.md](./ROLES.md)) |
| Site Manager | A **new role** (migration 035) with a Supervisor's rights, plus making Supervisors since Jan 2027 ([ROLES.md](./ROLES.md)); only a Super Admin makes someone one, or changes their role |
| Layout | Mockup "A" (everything on one page) with mockup C's clickable team rows at the bottom; plain home card. Mockups: https://claude.ai/artifact/4ot54E9AnqgCACUVfiCAyp (row 4 = the picks) |
| Contractor or employee | A **Contractor** box on Team Setup → Edit. No agency tracked |
| Who counts toward attrition | **The Super Admin chooses** per site: employees, contractors or both (default employees) |
| Protected sick time | A box on the request form (time off, **employees only** — Oct 25). Planned when requested before the day; a call-in using it is still **unplanned** |
| Protected sick time vs the rules | Two switches in Request rules (skip the daily limit, skip the notice), both **off** by default |
| No-call / no-show | Just a call-in |
| Goals | Yes: unplanned % and attrition %, per site, set by a Super Admin; past a goal shows orange, in words |
| Target headcount | Yes, per team, set by a Super Admin in the Site Metrics settings |
| Extras | Unplanned absences by weekday; a CSV for monthly reporting |

---

## Who sees and changes what

| | Super Admin | Site Manager | Supervisor | Team Lead | Kiosk / Supplies Coordinator |
|---|---|---|---|---|---|
| Site Metrics page + CSV | yes | yes | yes | no | no |
| Site Metrics settings (attrition, goals, targets) | yes | no | no | no | no |
| Contractor / start date / leaving reason (Team Setup) | yes | yes | yes | yes | no |
| Protected-sick switches (Request rules) | yes | yes | yes | read only | no |

The page shows **counts and rates only — never a name** — because every team at the site
sees it. Names stay on each team's own Team Setup and Employee Overview.

**Any site** (Michael, Oct 25 2026): Supervisors and Site Managers can look at every site,
read-only, from the page's **Site** menu (sites only; it opens on their own team's site).
That's the one place the site walls open, and it's safe because the page is counts, rates
and team names. Settings stay Super Admin, and save to the site on screen. A **View only**
account is the exception: only the sites of the teams it was given this page on, checked in
the route, and the Site menu lists only those.

Server: `requireSiteMetrics` (`server/utils/authorize.ts`); `GET /api/site-metrics?site=`
takes any site (default: the session team's site — a team that isn't in a site gets a 403
saying a Super Admin sets it in Users → Teams) and `?team=` one team at it (404 for a
team elsewhere). "Today" is on the shown site's clock. The answer also lists every site
(`sites`), the site's teams (`siteTeams`) and the viewer's own site (`homeSiteId`).
`PUT /api/site-metrics/settings` takes `site_id`.

---

## The data it reads, and where it's entered

| Data | Stored | Entered |
|---|---|---|
| Contractor | `employees.is_contractor` (036) | Team Setup → Add / Edit → **Contractor** |
| Contractor hired on | `employees.became_employee_on` (036) | Unticking Contractor on a contractor asks "Became an employee on" (default today) |
| Start date | `employees.start_date` (036) | Team Setup → Add / Edit → **Start date**. Blank = counted from the day the row was created. Any date back to 1960 (long service), two years ahead at most |
| Who left, when, why | `employee_separations` (036): last day, reason, was a contractor, note, who recorded it | Unticking **Active** (or Delete → Deactivate instead) now asks for the last day and a reason — Save stays off until both are given |
| Came back | `employee_separations.reactivated_on` | Reactivate. If the last day is today or later, or the leaving was recorded today, it was a mistake: the record is removed instead |
| Protected sick time | `schedule_requests.is_protected_sick`, `pto_days.is_protected_sick` (037) | Request form (time-off types only), schedule page time-off popup, call-in window |
| Planned or unplanned | `pto_days.is_unplanned` (037) | Schedule page time-off popup: "Was this arranged ahead?" — starts on Unplanned for today or earlier, Planned for later. Not asked for a day a request created (that follows when the request was made) |
| Holidays, shutdowns | `supply_closed_days` (045), per site | Supplies → Settings → Closed days (Supervisors and up) |
| Leave of absence | `employee_leaves` (028) | Team Setup → Leave (unchanged) |
| Attrition counts, what its rate covers, goals | `sites.attrition_counts`, `goal_unplanned_pct`, `goal_attrition_pct` (038), `attrition_over` (048) | Site Metrics → Settings (Super Admin) |
| Target headcount | `teams.target_headcount` (038) | Site Metrics → Settings (Super Admin) |

Leaving reasons, and which count as attrition, live once in `utils/separations.ts`:
Resigned, Let go, Contract ended, Other count; **Moved to another team at this site** never
does (the person is still at the site, on the other team's list).

The request → `pto_days` row copies the protected-sick flag in one place,
`insertPtoForRequest()` in `server/utils/timeOff.ts`, used by both the submit and a
supervisor's override approval. Editing a request-created row on the schedule page
updates its request's flag too.

The wall board never shows protected sick time — it's plain time off there, and
`GET /api/pto/:date` leaves the flags out for a kiosk. The person sees it on their own
request at the kiosk ("Check my requests").

---

## How the numbers are worked out

All of it is `server/utils/siteMetrics.ts` (`getSiteMetrics`), read by
`GET /api/site-metrics?from&to`. The page, the team rows and the CSV only format what it
returns (`utils/siteMetricsDisplay.ts`) — the one share the page takes itself is each
weekday's part of the unplanned-absence count.

- **On the books** on a day: from the start date (or the day the row was created) until
  the last day on the leaving record, and again from a reactivation. Someone deactivated
  **before migration 036** has no last day on record, so they're left out entirely rather
  than counted forever — the page says how many.
- **Contractor on a day**: `is_contractor`, or before `became_employee_on`.
- **Scheduled hours**: each working day (Mon–Fri plus the team's open weekend days, less the
  site's closed days) a
  person is on the books and **not on a leave of absence**, at their regular shift's
  full-day paid hours — `hoursForPtoDay('full_day')`, the same pricing as the PTO limit
  (8 h when someone has no shift).
- **Holidays** (Michael, Dec 26 2026: "holidays should not count towards an absence"): a day in
  `supply_closed_days` is left out altogether. Nobody is scheduled, so nobody is absent, and
  time off or a call-in recorded on it is ignored. They're entered once per site, in Supplies →
  Settings → Closed days (up to two months back). The page says so while a site has none for
  the year: its holidays then count as working days, which makes every rate read low.
- **Not before the team's first record** (Oct 25): days before a team's first schedule,
  time off or request in the app aren't counted. There's no record of time off before
  then, and a start date entered years back would otherwise count those years as
  absence-free and dilute every rate. A team with no record at all yet has no floor.
  (Headcount, contractors and attrition aren't affected — they're about who was on the
  books, not what was recorded.) A comparison period that falls wholly before the first
  record shows no absence rate rather than 0%.
- **Absent hours**: approved requests plus hand-entered time off and call-ins on exactly
  those person-days, priced by `getPricedAbsences()` in `server/utils/ptoUsage.ts` — the
  same query the Employee Overview uses and the same accounting as the daily limit.
  Time off on a leave day, on a holiday, after someone's last day, or on a closed weekend is
  ignored.
- **Planned vs unplanned** — Michael's definition (Oct 25): **planned** was asked for and
  approved **before the day**; **unplanned** wasn't. Unplanned = every call-in, a request
  made on the day itself or after it (`created_at` on the site's clock), or hand-entered
  time off marked unplanned. Everything else is planned: a request made before the day,
  hand-entered time off marked planned, and time off from before migration 037 that
  recorded nothing (only its call-ins count as unplanned). Employees and contractors
  alike. The one rule is `isUnplannedAbsence()` in `server/utils/ptoUsage.ts`.
- **Protected sick time** is a flag on top, for employees only: planned through a request
  made before the day, unplanned as a call-in (or a request made on the day).
- **Rates** are hours ÷ scheduled hours. Leave of absence is reported on its own and kept
  out of the absence rate.
- **Attrition** = people who left (reason counts, worker type counted at the site) ÷ the
  average of the counted headcount on the first and last day, over **the last 12 months or the
  year to date**, whichever the site uses (`sites.attrition_over`, migration 048; Michael, Dec 26
  2026: "that should be a setting to use either year to date or last 12 months"). It ends with
  the period on screen, so November shows the 12 months to November 30, and never starts before
  the first record: until then the tile says "Since Sep 24, 2026". It is the one attrition
  rate: the goal, each team's row and the CSV use it. Until Dec 2026 the period's own rate was
  scaled up to a year; in the mock data that swung from 0% to 58% in a 23% year.
  Year to date starts from zero each January, so it passes the goal late in the year if at all.
  How many left **in the period** is shown under the rate. "Left within 90 days" = last day
  less than 90 days after the start date.
- **The period stops at today** (the shown site's time zone): days that haven't happened
  have no absences yet.
- **What it's compared with** (`priorPeriod()`, Dec 2026): a month with the month before, the
  year to date with the same dates a year earlier, chosen dates with the same number of days
  just before. The tile names it: "November: 3.4%". Nothing recorded then: the line is left out.
- **Target**: people against `teams.target_headcount`. The site has a target once every team
  with people has one; until then the tile says which team is missing it. Until Dec 2026 the
  site added up only the teams that had one, and showed "170 people, 87% of target (170)".
- **The chart** is by week, or by month when the period is longer than 14 weeks
  (`MAX_WEEK_BARS`). A bar at either end counts, and is labelled from, its first day in the period.

**Verified by hand (Oct 25 2026):** a seeded two weeks at Site B on a dev clone — a call-in,
a protected-sick request, an unplanned partial (lunch taken out), a planned early leave, a
leave of absence, a contract that ended, a resignation within 90 days, and two absences
that must be ignored (on a leave day, after a last day) — matched the page to the hour.

**Checked again (Dec 26 2026):** `tests/site-metrics.test.mjs` works a small month out by hand
and runs in `npm run check`. On the mock site, a separate calculation from the raw tables,
sharing no code with the app, matched all 1,026 numbers compared: six periods, the whole site
and each team.

**Mock data:** `npm run seed:metrics` makes "Lakeside DC (mock)" in the dev database: five
teams, about 170 people, two years of time off, leaves, hires and leavers. Sign in as
`manager@lakeside.mock.example.com` or `supervisor@…`, password `testpass123`. `-- --clear`
removes it. `npm run seed:demo` fills the same site for every other page too ([TESTING.md](./TESTING.md)).

---

## The page

Built from the shared pieces of [UI-STANDARD.md](./UI-STANDARD.md) (Dec 2026). Header: Back,
Download and (Super Admin) Settings, in one Menu on a phone. Then three menus: **Site**
(any site; opens on your own), **Team** (whole site or one team) and **Period**: a month (the
last twelve; opens on this month so far), year to date, or chosen dates (at most 400 days).
The side menu still says where you work: changing it there opens this page on that site. Site and team stay in the address (`?site=&team=`); an old
link to one that's gone opens your own site.

1. **What's shown**, said plainly: "Lakeside DC: all 5 teams" and the dates, or "Returns, at
   Lakeside DC" with a way back to the whole site.
2. Six tiles: People (against the target), Contractors, Planned absence, Unplanned absence
   (against the goal), Attrition (last 12 months or year to date, against the goal; and how many left in the period), On leave. Past a goal is
   orange and says so. Planned and unplanned each say how much of them is protected sick time.
3. Absence rate by week or month (planned under unplanned; picking a bar says its numbers,
   so it works on a phone) · Unplanned absences by weekday.
4. **Teams** (whole site, two or more teams): the same six numbers per team and the whole
   site's (`components/site-metrics/TeamTable.vue`); a team's name shows the page for that team.

While it loads everything is faded; if it fails the old numbers go and the reason shows.

**How is this worked out?** Every tile and card has a small ⓘ: it opens a window with the
rule in plain words and the sums with the period's own numbers ("3,810 h ÷ 102,960 h =
3.7%"). The text is `utils/siteMetricsHelp.ts`; the button is the shared
`components/ui/HelpButton.vue` (`components/site-metrics/HelpButton.vue` picks a topic) —
**change the text whenever a rule here changes**.

**The Employee Overview uses the same rule** (Oct 25): its Planned / Unplanned absence
tiles come from `getPersonAbsenceRates()` in `server/utils/siteMetrics.ts`, which runs
the same `computeRange` over one person and over their team, so a person's rate, their
team's and the site's compare directly. Its ⓘ windows reuse the rule sentences
(`personRateHelp` in `utils/siteMetricsHelp.ts`). See
[PTO-AND-REQUESTS.md](./PTO-AND-REQUESTS.md#employee-overview).

**CSV** (Download): one row per team and a Site total for the period on screen —
people, the mix, target, on leave, scheduled / planned / unplanned / protected-sick hours
and rates, unplanned absences, call-ins, leavers counted / not counted / within 90 days,
the attrition rate, the day it covers from and how many left in it. Pick a month for monthly reporting.

**Settings** (Super Admin): who counts toward attrition, what its rate covers, the two goals, each team's
target headcount — saved together, all or nothing (`PUT /api/site-metrics/settings`).

---

## After deploying

- **Enter the year's holidays** (Supplies → Settings → Closed days) at each site. A day can be
  entered up to two months late.
- Everyone starts as an **Employee with no start date**. Until supervisors tick Contractor
  for their contractors, the contractor share reads low; the page says how many people
  have no start date.
- People deactivated before this release have **no last day**, so attrition starts
  counting from deploy day.
- Teams must be **in a site** (Users → Teams) for their supervisors to open the page.
- Read-only check of how many people would show as "no start date" and "not counted":

```sql
SELECT t.name AS team,
       count(*) FILTER (WHERE e.is_active AND e.start_date IS NULL) AS active_without_start_date,
       count(*) FILTER (WHERE NOT e.is_active
         AND NOT EXISTS (SELECT 1 FROM employee_separations s WHERE s.employee_id = e.id AND s.reactivated_on IS NULL)) AS inactive_not_counted
FROM employees e JOIN teams t ON t.id = e.team_id
GROUP BY 1 ORDER BY 1;
```

---

**Last Updated**: December 2026

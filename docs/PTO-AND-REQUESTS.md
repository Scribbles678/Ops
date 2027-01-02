# PTO, Requests & Availability

The second of the two focus areas (the other is [SCHEDULE-BUILDER.md](./SCHEDULE-BUILDER.md)).

**The one rule for working in this area:** every number about PTO hours comes from
`server/utils/ptoHours.ts`. Nothing else may compute it. This area has already been
broken twice by the same mistake — two places implementing one rule and drifting
apart — so treat a second implementation as a bug, not a shortcut.

---

## The shared modules (use these, do not reimplement)

| Module | Owns |
|---|---|
| `utils/paidHours.ts` | How many paid hours a shift, or time off from it, is worth. Shared by the server and the Schedule page's tiles. |
| `server/utils/ptoHours.ts` | What a request costs, on that arithmetic. Business-day math. Per-weekday caps. |
| `server/utils/ptoUsage.ts` | How many hours a team has already committed on a date, in total (`getUsedHoursByDate`) or itemised by source (`getUsedHoursBreakdownByDate`); and every absence over a range priced row by row (`getPricedAbsences` — one person's for the Employee Overview, a site's teams' for [Site Metrics](./SITE-METRICS.md)). |
| `server/utils/requestRules.ts` | `evaluateRequest()` — the auto-approval rule engine. |
| `server/utils/timeOff.ts` | Whether a person is **already off** at that time (one absence at a time), the request → `pto_days` row mapping and the one INSERT of that row (`insertPtoForRequest`, which copies protected sick time), the team lock on time-off writes, deleting a request with its rows. See [One absence at a time](#one-absence-at-a-time). |
| `server/utils/leave.ts` | Leaves of absence (`employee_leaves`, migration 028): who is on leave on a date, and their days as all-day rows for every time-off read. See [Leave of absence](#leave-of-absence-oct-2026). |
| `utils/ptoDisplay.ts` | How a `pto_days` row should be READ and DISPLAYED (client + server). |
| `utils/requestDisplay.ts` | How a `schedule_requests` row is LABELLED (type name, "leaves 4:00 PM"). The PTO calendar and the request modal both use it. |

### Why they exist

**`ptoHours.ts`** — the auto-approval rule and the "Week Availability" strip used to
compute hours independently. They drifted, so the displayed hours-remaining
disagreed with what approval actually allowed. Both now route through these helpers.

**`requestRules.ts`** — the real submit (`POST /api/schedule-requests`) and the dry
run (`POST /api/schedule-requests/preview`) share one implementation, so a preview
can never promise something the submit then refuses. A preview is still only a
point-in-time answer: another admin can consume the day's budget in between, and the
submit re-runs the rules and remains the authority.

**`ptoDisplay.ts`** — the storage conventions are not self-describing:

| `pto_type` | `start_time` | `end_time` |
|---|---|---|
| `partial` | start of absence | end of absence |
| `leave_early` | when they LEAVE | **NULL** |
| `arrive_late` | `'00:00:00'` | when they ARRIVE |
| `full_day` | NULL | NULL |
| `call_in` | NULL | NULL (unplanned) |

Read literally, `leave_early` renders as "4:02 PM –" and `arrive_late` as
"12:00 AM – 9:38 AM". Two of the four types are wrong. Anything displaying PTO —
the calendar, the kiosk display board, anything new — must go through
`describePto` / `ptoTimeLabel` / `ptoTypeLabel` / `subtractPto`.

`ptoTypeLabel` ("Full Day", "Call-In", …) moved here in Aug 2026 because the PTO
calendar had kept its own copy of the map and it had already drifted — `call_in`
was missing, so a called-in employee rendered as the raw string `call_in` on the
board. Same failure mode as the availability strip, same fix: one implementation.

---

## The hours model

An absence consumes the **paid scheduled hours it removes**: the shift span minus
the unpaid lunch, clipped to the absence window. Paid 15-minute breaks stay in. For
the standard 8.5h-span / 30m-lunch shift a full day is exactly 8.0h.

| request type | hours charged |
|---|---|
| `pto_full_day` | paid minutes of the whole shift |
| `pto_partial` | paid minutes inside `[start, end)` |
| `leave_early` | paid minutes from `start` to shift end |
| `arrive_late` | paid minutes from shift start to arrival |
| `leave_on_time`, `shift_swap` | 0 |

**The 2-hour flat rate is a fallback, not the rule.** `leave_early` and
`arrive_late` fall back to a flat 2h *only* when the employee has no shift on file,
rather than guessing. Older docs described the flat rate as the model — it is not.

`HOUR_CONSUMING_TYPES = ['pto_full_day', 'pto_partial', 'leave_early', 'arrive_late']` — defined once as
`TIME_OFF_REQUEST_TYPES` in `utils/requestDisplay.ts`, so the request form shows the
protected-sick-time box for exactly these types.

**Staff fill the form in themselves** on the display board (Michael, Jan 2027), so it never
talks about "them": **Staff member** ("Select your name"; "Select a name" on the PTO calendar,
where a lead fills it in), **Request type**, Leave at, Arrive at, Current shift, New shift. The
clocks offer quarter hours; any time can still be typed. What's missing is said on Send.

### What counts as "already off" (`ptoUsage.ts`)

Two sources, deduped, and a third only if the team asks for it:

1. approved `schedule_requests` of an hour-consuming type
2. `pto_days` rows **not** materialized by a request — manual entries and call-ins
3. days of a **leave of absence** — only when the team's `count_leave_in_pto_limit`
   is on (off by default): each working day at that person's full-day hours, for
   active people, and never on a day (1) or (2) already charges them for. Itemised
   as `leave` in the breakdown; the setting is read inside `ptoUsage.ts`, so the
   rule, the strip and the calendar can't disagree about it.

(2) is deduped against (1) via `schedule_requests.created_pto_id`, so an approved
request and the `pto_days` row it created are never both charged. Each row is priced
against the employee's **effective shift** for that date, honouring a `shift_swap`
if one exists.

---

## Requests & auto-approval

`schedule_requests` is a unified pipeline for `leave_early`, `pto_full_day`,
`pto_partial`, `shift_swap`, `leave_on_time` and `arrive_late`. The `request_type`
CHECK constraint enumerates these — **a new type needs a migration** (see 011).

On `POST /api/schedule-requests` the engine runs **inside a transaction** and sets
status to `approved` or `rejected` immediately.

**No request is ever left `pending`.** The column defaults to `'pending'`, but the
submit endpoint is the only place the app inserts a request and it always writes a
decided status, and the override `PUT` accepts only `approved` or `rejected`. So
the calendar's "Pending Requests" panel, its yellow `pending` badge and the yellow
calendar styling are unreachable from real data — an admin reverses a decision from
the Requests table instead. Do not seed `pending` rows to "test" that panel; it
shows a state the app cannot produce.

### Rules (all applicable rules must pass)

| Rule | Setting | Default |
|---|---|---|
| Advance notice, business days | `min_business_days_notice` | 1 |
| Max shift changes per employee per week | `max_shift_change_per_employee_per_week` | 1 |
| Max leave-on-time per employee per week | `max_leave_on_time_per_employee_per_week` | 5 |
| Max PTO hours per day, team-wide | `max_pto_hours_by_dow` (JSON `mon`..`fri`), falling back to `max_pto_hours_per_day` | 8 |
| Max shift swaps per day, team-wide | `max_shift_swaps_per_day` | 3 |
| Max leave-on-time per day, team-wide | `max_leave_on_time_per_day` | *unset = no limit* |
| Max leave-early per employee per week | `max_leave_early_per_employee_per_week` | *unset = no limit* |
| Date not blocked | `team_blocked_dates` | — |
| The site works that day | `open_weekend_days` (`''`, `sat`, `sun` or `sat,sun`) — Mon–Fri always count | *unset = weekends closed* |
| Leave of absence uses the daily hours | `count_leave_in_pto_limit` (`'true'` / `'false'`) — not a pass/fail rule: when on, leave days count as used hours in rule 4 | *unset = off* |
| Protected sick time skips the daily limit | `pst_skips_daily_limit` (`'true'` / `'false'`) — a request marked protected sick time passes rule 4 whatever the day's total; its hours still count as used | *unset = off* |
| Protected sick time skips the notice | `pst_skips_notice` (`'true'` / `'false'`) — such a request passes rule 1 | *unset = off* |

**Weekends (Oct 2026).** Saturday and Sunday count only if the site works them —
Team Setup → Request rules → tick **Open** above the day. A closed day has no
time-off limit to set, the request form skips it in a multi-day request (a two-week
stretch becomes its ten working days), and a request for it alone is refused with
"Saturdays aren't working days at this site" (400, nothing saved, like a duplicate).
Until then a range asked for every calendar day: each weekend day was charged a
full shift against the Sat/Sun limits, so it was either rejected or inflated the
team's hours and the Employee Overview. The rule lives in
`utils/requestRuleSettings.ts` (`isWorkingDay`), read by the rule engine, the
availability strip and the form. **Every team starts with weekends closed.** If a
site works weekends, open them before its people next ask; this read-only query on
the work database shows teams with weekend schedules or weekend time off in the
last year:

```sql
SELECT t.name AS team,
       (SELECT count(*) FROM schedule_assignments a WHERE a.team_id = t.id
          AND extract(isodow FROM a.schedule_date) IN (6, 7) AND a.schedule_date > current_date - 365) AS weekend_assignments,
       (SELECT count(*) FROM schedule_requests r WHERE r.team_id = t.id AND r.status = 'approved'
          AND extract(isodow FROM r.request_date) IN (6, 7) AND r.request_date > current_date - 365) AS weekend_requests
FROM teams t ORDER BY 1;
```

**Where they're set, and what's accepted.** Team Setup → Request rules: Supervisors and
up change them; Team Leads see them locked (view only). What each rule counts is behind its ⓘ. `utils/requestRuleSettings.ts` is the one list of these keys, what each
accepts and the defaults above; the form checks each box with it and
`POST /api/team-settings` refuses anything else, saving the whole form in one
transaction. Counts are whole numbers 0–1000, notice 0–260 business days, daily hours
0–10,000 in quarter hours with **every weekday filled in** (0 means no time off that
day), and only the two opt-in limits may be blank. Until Oct 2026 the endpoint stored
whatever it was sent: a cleared weekday box was saved as `""` and read as a **0-hour
limit** that auto-rejected every request that weekday, and `-1` shift changes a day
rejected every shift change. `ptoCapForDate` now reads a blank weekday as unset (the
legacy single value, else 8h), so an install that already has one changes from
"refuse all" to that fallback on deploy. To see which teams that affects, and any other stored value the
form would now refuse, run this read-only query on the work database before deploying:

```sql
SELECT t.name AS team, s.setting_key, s.setting_value
FROM team_settings s JOIN teams t ON t.id = s.team_id
WHERE (s.setting_key = 'max_pto_hours_by_dow' AND s.setting_value ~ '""|-')
   OR (s.setting_key IN ('max_shift_swaps_per_day', 'max_shift_change_per_employee_per_week',
                         'max_leave_on_time_per_employee_per_week', 'min_business_days_notice')
       AND s.setting_value !~ '^\d+$')
   OR (s.setting_key IN ('max_leave_on_time_per_day', 'max_leave_early_per_employee_per_week')
       AND s.setting_value !~ '^\d*$')
ORDER BY 1, 2;
```

Opening a listed team's rules shows a blank weekday as the fallback it now gets
(what you see is what's applied); any other bad value is marked red, and the rules
can't be saved until it's fixed.

**Blocked dates** are added from the same tab. Adding a date that's already blocked
leaves it as it is — its reason too — and the response lists it under `skipped`
(a month-end block over quarter-end days used to relabel them silently).

⚠ Two dead keys, `max_leave_early_per_employee_per_day` and
`max_shift_change_per_employee_per_day`, survived from when those limits were daily
rather than weekly. **Nothing reads them**, and their names sit one word away from
the real weekly rules — set one and it silently does nothing. Deleted from the dev
database Sep 2026; **still present on any install that has not had them removed.**

```sql
DELETE FROM team_settings
WHERE setting_key IN ('max_leave_early_per_employee_per_day',
                      'max_shift_change_per_employee_per_day');
```

Safe by construction: no code path reads them, so removing them cannot change
behaviour. If you add a settings key, and later replace it, delete the old one in
the same change.

**Advance notice counts full working days strictly between today and the requested
date**, weekends excluded. A Friday request for Monday is 0 business days and is
rejected at the default — this surprises people and is working as intended.

Weekends and any unset weekday fall back to the legacy single
`max_pto_hours_per_day`.

### Per-type behaviour

- **`leave_on_time`** (decline overtime) is informational: it charges 0 hours and
  creates **no** downstream record. Four rules apply — advance notice,
  date-not-blocked, the per-employee weekly cap, and the team-wide daily cap.

**Opt-in limits.** `max_leave_on_time_per_day` and
`max_leave_early_per_employee_per_week` are skipped entirely when the setting is
absent or blank, via `getOptionalSetting()` rather than `getSetting(key,
default)`. It was added after teams were already live, so a numeric default would
have started refusing requests that used to be approved on installs where nobody
changed a setting. **Any limit added from here on should follow that pattern** —
blank means no limit, and the Settings field says so.
- **`arrive_late`** runs the full rule set and, on approval, materializes a
  `pto_days` row (`start='00:00:00'`, `end=arrival`, `pto_type='arrive_late'`) so
  the builder clips the employee's morning.

The per-rule pass/fail map is stored in `approval_rule_results` (JSONB); a
human-readable `rejection_reason` is assembled from the failed rules. On approval
the engine materializes the downstream `pto_days` or `shift_swaps` row and stores
its UUID in `created_pto_id` / `created_swap_id`.

### Going over the limits

**Supervisors and above only** (Michael, Dec 2026). The form refuses everyone first and says
why; a Supervisor, Site Manager or Super Admin then gets **Approve anyway** (one day) or
**Approve all N days anyway** (a range), and can click blocked and short-notice days in the
week strip. Never on `/display`, whoever is signed in there. Until then the form refused a
Super Admin like the kiosk, and Team Leads could go over the limits in the list and on the
schedule page.

| Way in | Supervisor and above | Team Lead |
|---|---|---|
| The form, one day | refused, then **Approve anyway** (`PUT …/:id` on that request) | refused |
| The form, a range | `override: true` on each submit, in one step | 403 |
| **Approve** in the Requests list | any | only what the rules allow by now (e.g. hours came free). Notice counts from the day it was asked for |
| **PTO** on the schedule page, add or change (`handEntryOverLimit`) | any | 403 on a blocked day or over the day's hours. Fewer hours always pass; notice and weekly counts don't apply |
| A **call-in**, or an **unplanned** absence today or earlier | any | any: it records what already happened |

Each time a limit is gone over, the change log names it. Nobody gets past a duplicate, a leave
of absence or a day the site doesn't work (`overridable: false` in the dry run). All in
`server/utils/requestRules.ts`; a new way to record time off must ask it too.
`tests/over-limits.test.mjs` tries every row above.

An approval by hand goes through `PUT /api/schedule-requests/:id` with `admin_override`, which
materializes or removes the downstream record accordingly. **The POST engine and the
override PUT must materialize identically** — they are two paths to the same state.
They did not: the PUT wrote `request.request_type` straight into
`pto_days.pto_type` for anything that was not a full day, so an admin-approved
partial landed as **`pto_partial`** where the submit path writes **`partial`**.
Nothing failed loudly because `describePto()` and `hoursForPtoDay()` both have a
catch-all branch, so the row simply read as an untyped legacy record everywhere.
The mapping now lives in one place, `ptoShapeForRequest()` / `PTO_TYPE_FOR_REQUEST`
in `server/utils/timeOff.ts`, used by the submit, the override and `ptoUsage.ts`.

### One absence at a time

**Until Oct 2026 nothing checked whether the person was already off.** The rules
above only measure the team's daily budget, so the same day off could be approved
twice — the form's "Submit another", the kiosk and a supervisor at once, a range
over a day already booked — and every copy was charged. On one test day the budget
read 52h used where people were really off for 33.5h, and that phantom time got
other people's requests refused.

`server/utils/timeOff.ts` now answers "is this person already off then?" for every
path that records time off:

| Path | A duplicate |
|---|---|
| Submit (`POST /api/schedule-requests`) | **409** with the reason, and **nothing is saved** — no rejected row. A duplicate is a mistake, not a request to record |
| Range dry run (`POST /api/schedule-requests/preview`) | that day is listed as unavailable with the reason, so "submit the rest" skips it |
| Approving a rejected request (`PUT /api/schedule-requests/:id`) | **409** — the limits can be gone over (Supervisors and above), a duplicate cannot |
| PTO entered on the schedule page (`POST /api/pto`) | **409** |
| A call-in (`POST /api/pto`, `pto_type: 'call_in'`) | **replaces** the time off already there (each removal logged), listed in the response's `replaced` |
| Anything on a day of a **leave of absence** — any request type, PTO, a call-in | **409** "… is on leave of absence on Fri, Nov 20 (Nov 2 – Dec 15)", nothing saved (`findLeaveConflict`) |
| Saving a leave over time off already booked | the leave **cancels** that time off from today on (each removal logged); days before today stay as recorded |

- **"Already off"** is exactly what the budget charges (`ptoUsage.ts`): approved
  requests, plus `pto_days` rows no request created.
- **A conflict is an overlap** of the two time windows (`describePto`). Still
  allowed: an arrive-late plus a leave-early, two separate partials. Refused: a
  full day twice, anything inside a full day or a call-in, a second leave-early,
  overlapping partials.
- `leave_on_time` refuses a second approved one on the same day; `shift_swap`
  refuses when a swap is already on file for that day (a second one used to
  overwrite the first in place).
- `lockTeamTimeOff()` (a per-team advisory lock) serialises these writes, so two
  submits in the same instant cannot both pass — the daily cap had the same race.
- **A new path that writes `pto_days` or approves a request must use these helpers.**

**The schedule page's PTO popup edits in place** (`PUT /api/pto/:id`). It used to
delete the row and add a new one, and there is no foreign key on
`schedule_requests.created_pto_id`, so a day off a request had created lost its
request and both were charged — Save on an unchanged day turned 8h into 16h.
Editing keeps the link and updates the approved request to match, because the
budget prices the request, not the row. **Cancel PTO** on such a day deletes the
request with it (`deleteRequestWithRecords`, the same delete as the Requests
table); deleting only the row left the request approved, charged and on the
calendar.

**Duplicates from before Oct 2026 are still in the data.** Nothing rewrites them —
clean them up by hand: delete the extra request from the PTO calendar's Requests
table, which removes both its rows. Read-only queries to find them:

```sql
-- Person-days charged more than once, counted the way the budget counts. Some can
-- be legitimate (an arrive-late plus a leave-early on one day).
WITH charged AS (
  SELECT team_id, employee_id, request_date AS day, 'request ' || request_type AS what
  FROM schedule_requests
  WHERE status = 'approved'
    AND request_type IN ('pto_full_day', 'pto_partial', 'leave_early', 'arrive_late')
  UNION ALL
  SELECT p.team_id, p.employee_id, p.pto_date, 'entered ' || COALESCE(p.pto_type, 'untyped')
  FROM pto_days p
  WHERE NOT EXISTS (SELECT 1 FROM schedule_requests r WHERE r.created_pto_id = p.id)
)
SELECT t.name AS team, e.first_name || ' ' || e.last_name AS employee, c.day,
       count(*) AS times_charged, string_agg(c.what, ' + ') AS records
FROM charged c
JOIN employees e ON e.id = c.employee_id
JOIN teams t ON t.id = c.team_id
GROUP BY 1, 2, 3 HAVING count(*) > 1
ORDER BY c.day DESC, 1, 2;

-- Approved requests whose day-off row was deleted (the old popup edit/delete):
-- still charged to the budget and still shown on the PTO calendar.
SELECT t.name AS team, e.first_name || ' ' || e.last_name AS employee,
       r.request_date, r.request_type
FROM schedule_requests r
JOIN employees e ON e.id = r.employee_id
JOIN teams t ON t.id = r.team_id
WHERE r.status = 'approved' AND r.created_pto_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM pto_days p WHERE p.id = r.created_pto_id)
ORDER BY r.request_date DESC;
```

**No database constraint, on purpose.** An overlap rule needs the `btree_gist`
extension, and a unique index would fail to build on an install that already has
duplicates — the pod would crashloop on deploy.

⚠ **A `pto_days` row with no `pto_type` and no times is indistinguishable from a
full day**, and `display.vue` treats it as out-all-day — so a malformed row
silently removes a working person from the board. There is no CHECK constraint on
`pto_type`; if you add one, count the offending rows on each install first.

### Staff checking their own requests (the UPI lookup)

Staff have no logins; they use the kiosk. The request modal (`components/
schedule-requests/RequestFormModal.vue`, mounted on `/display` and on the PTO
calendar) closes only by a button or Escape, so a tap beside it loses nothing typed, and
opens on the first day that can still be asked for. It has two sides: **New request** and **Check my requests**. The second asks
for the employee's **UPI** — a numeric identifier kept on `employees.upi`
(migration 020, digits only, unique per team, set in Team Setup → Employees &
Training → Add/Edit) — and shows that person's requests: upcoming plus the last
60 days, with an Approved / Not approved chip and the rejection reason.

It is a **soft gate by design** (a UPI is an identifier, not a secret), so the
protection is placed where it matters: `POST /api/schedule-requests/lookup` does
the matching **server-side, within the caller's team**, and is rate-limited to 20
a minute per device so nobody can sit at the kiosk cycling through numbers. A
wrong number says so ("No employee with that UPI…") rather than pretending the
person has no requests — usability over hiding which numbers exist. The kiosk is
a shared screen, so leaving the tab or closing the modal forgets the lookup.

⚠ **Request-row time convention** (see `utils/requestDisplay.ts`, the one place
that labels a request): `arrive_late` stores the arrival in **`start_time`** on
the request row — the submit endpoint requires it there — while the `pto_days`
row it materialises stores it in `end_time`. Anything seeding requests by hand
must follow the request convention or the time shows as "—".

### The change log (who changed what)

People's records used to change without a trace: a request row remembers
`approved_by`, but a **deleted** request left nothing, and PTO days and call-ins
entered or removed on the schedule page never said who did it. That is the path
for quietly altering someone's time off, so since Sep 2026 every manual change is
written to **`audit_log`** (migration 022) **inside the same transaction as the
change**, by `logChange()` in `server/utils/auditLog.ts`:

| change | logged as |
|---|---|
| request approved / rejected / deleted by hand | `approve` / `reject` / `delete` on `request`, e.g. *"Deleted Max Kangas's Full Day Off for Sep 15 (was approved)"* |
| PTO day or call-in added / removed on the schedule page | `add` / `delete` on `pto_day`; removing a day an approved request created deletes the request: `delete` on `request`, *"… (was approved; removed on the schedule page)"* |
| PTO day changed in the schedule page's popup | `edit` on `pto_day`, *"… (and the approved request)"* when its request was updated to match; an unchanged Save writes nothing |
| time off replaced by a call-in | `delete` on `request` / `pto_day`, *"… (replaced by a call-in)"* |
| a password reset (the Users page), the person's own change, or an emailed reset link | `edit` on `account` (migration 026), *"Reset the password for … They were signed out on every device"* — never the password. Logged under the account's team, with no employee |
| attendance point given / removed | `add` / `delete` on `attendance_point` |
| a wrong attendance mark removed | `delete` on `attendance_mark` |
| performance note added / edited / deleted, error logged / removed | `add` / `edit` / `delete` on `performance_note` / `performance_error` |

Each entry carries the actor's id **and name as it was**, the employee's id and
name, a plain sentence composed at write time, and `before` / `after` snapshots —
so a deleted record can still be read, and a renamed or deleted account cannot
blur who did what.

**Read-only, Supervisor and above.** `GET /api/audit-log` is the only route; there
is no update or delete. The **Change log** button at the top of the PTO
calendar shows request changes for the team; the one on the Employee Overview shows
every kind of change for the selected person; the one on the Users page shows
password resets and changes on the team's accounts. All three are `components/audit/
ChangeLogModal.vue`, paged 15 at a time with an action filter. Team Leads never
see the button and the endpoint refuses them.

Not logged: requests submitted through the form (the request row is its own
record and the rules decide it) and schedule assignments.

### Multi-day ranges

A request spanning several days where only some are available does **not** silently
auto-approve the available subset. `POST /api/schedule-requests/preview` runs the
same rules as a dry run so the UI can name the unavailable days and ask whether to
proceed with the rest or cancel the whole range.

---

### Protected sick time, and planned vs unplanned (Oct 2026)

For [Site Metrics](./SITE-METRICS.md), every absence is **planned** or **unplanned**, and
any of them can be **protected sick time** (migration 037).

**The definition (Michael, Oct 25 2026)** — one rule, `isUnplannedAbsence()` in
`server/utils/ptoUsage.ts`; the ⓘ windows say it in plain words (`utils/siteMetricsHelp.ts`):
- **Planned** = asked for and approved **before the day**: a time-off request made before
  the day it's for and approved (employee or contractor); protected sick time asked for
  that way (employees only); time off a supervisor entered as "Planned".
- **Unplanned** = anything that wasn't: every call-in (protected sick time or not); a
  request made **on the day itself or after it** (the day it was made is `created_at` on
  the site's clock); time off a supervisor entered as "Unplanned".
- Not counted at all: pending and rejected requests; leaves of absence (reported apart).
- **Protected sick time is for employees only**: the request form and the schedule page
  hide the box for a contractor, and `assertSickTimeAllowed()` (`server/utils/timeOff.ts`)
  refuses it (400) on submit, preview, hand entry and call-in, and when an edit turns it
  on. Time off already recorded keeps its flag.

- **The request form** (kiosk and PTO calendar) shows **Use protected sick time** for the
  four time-off types, once the name picked is an employee's: not before, never for a
  contractor, and the tick is cleared when the name changes. It's stored on the request
  (`schedule_requests.is_protected_sick`) and copied to the `pto_days` row an approval
  creates (`insertPtoForRequest`, the submit and the override alike). A request made
  before the day is **planned**; one made on the day or after is **unplanned**.
- **The rules** treat it like any other time off unless the team turns on one of the two
  switches above (Team Setup → Request rules → Protected sick time). Blocked dates, closed
  weekends and one absence at a time always apply.
- **The schedule page's time-off popup** asks **Was this arranged ahead?** (planned /
  unplanned, `pto_days.is_unplanned`) and has a **Protected sick time** box. A day an
  approved request created doesn't ask — it says planned or unplanned by when the request
  was made (`GET /api/pto/:date` marks those rows `from_request` and
  `from_request_unplanned`); editing one updates its request's sick-time flag too
  (`PUT /api/pto/:id`).
- **A call-in** is always unplanned; its window has a **Protected sick time** box. A
  same-day sick call using protected sick time is still an unplanned absence.
- **Rows from before migration 037** recorded none of this: they read as planned, except
  call-ins.
- **The wall board never shows it**: `GET /api/pto/:date` drops both flags, and the note, for a kiosk (`limitedTimeOff` in `server/utils/boardView.ts`). A View only account on the schedule gets
  even less: "Off" and the hours, whatever the kind.
  The person sees "Protected sick time" on their own request under Check my requests.

### Leave of absence (Oct 2026)

Someone away for a stretch (medical, family, any longer absence) is put **on leave**
for a date range: Team Setup → Employees → **Leave** (also "Set a leave instead" in
the Edit window when Active is unticked). Before this, the only tool was unticking
**Active**, which took the person out of the schedule *and* out of sight, and
nothing brought them back when they returned.

- **Stored** in `employee_leaves` (migration 028): first day, last day (`NULL` =
  return date not known yet), an optional note. Not `pto_days` rows: one row per
  leave, so changing the return date is one edit.
- **Who:** Supervisors and up set, change and remove leaves (`/api/leaves`,
  `requireSupervisor`). Team Leads see the badge and can open a leave read-only.
  The note is shown on Team Setup and Employee Overview only — never on the kiosk,
  the display board or the PTO calendar (the day rows those read carry no note).
- **While a leave covers a working day** the person (if active) is off all day:
  `leaveDayRows()` adds a `pto_type: 'leave'` row with no times to
  `GET /api/pto/:date` (the builder, the schedule page, the display board),
  `GET /api/schedule/copy` and `GET /api/pto-calendar` (`leave_days`), and
  `describePto` reads it as all day ("LEAVE"). Those rows' ids are
  `leave:<leave id>:<date>`; `PUT`/`DELETE /api/pto/:id` refuse them (400).
- **Requests and PTO on a leave day are refused** (409, nothing saved), see the
  table above. A range over a leave lists those days as unavailable, so "submit the
  rest" skips them.
- **Saving a leave cancels the person's booked time off inside it, from today on**
  (Michael's call): their record shows the leave, not PTO they didn't take, and no
  day is counted twice. The window lists those days before Save
  (`POST /api/leaves/preview`). Days before today aren't touched — call-ins and
  attendance points aren't rewritten. Changing a leave applies the same to days it
  newly covers; shortening or removing one brings nothing back.
- **Assignments already on the schedule** inside a new leave stay (the window says
  how many); the schedule page shows the person as on leave on those days. Clear or
  rebuild those days.
- **The daily time-off limit** counts leave only when the team turns on
  **Count people on leave of absence toward these limits** (Request rules,
  `count_leave_in_pto_limit`). Off by default, so limits behave as before.
- **Active** stays for people who have left the team. Deactivated people are listed
  under **Inactive employees** at the bottom of Team Setup (the header's
  "Inactive (N)" button jumps there), with Reactivate. The Sep 24 build (68b74b6)
  listed active people only, so a deactivated person vanished from Team Setup.
- Every leave change is in the change log (entity `leave`); the note goes in the
  entry's record, not its sentence.

## Mock data for the calendar

`scripts/seed-pto-mock.mjs` fills two weeks with a realistic spread — every
absence type, a call-in with no originating request, stacked days, rejected
requests carrying real rule reasons, an approved shift swap and a blocked date —
so the page can be judged with something in it.

```bash
node scripts/seed-pto-mock.mjs --week 2026-08-24   # seed
node scripts/seed-pto-mock.mjs --clear             # remove exactly what it wrote
```

Every row it writes is tagged `[mock]` in its notes/reason and `--clear` deletes
only those, so it cannot touch real data. It is local-dev only and is not copied
into the image.

It writes what the **real approval engine** writes: an approved absence gets both
a `schedule_requests` row and the `pto_days` row it created, linked by
`created_pto_id`. Skip that link and the calendar shows the person twice — that
link is exactly what it dedupes on.

---

## PTO Calendar (`pages/pto-calendar.vue`)

Week or month view combining two sources:

- `pto_days` — approved/committed PTO
- `schedule_requests` — deduped against requests already materialized into
  `pto_days` via `created_pto_id`

Loads `/api/pto-calendar?date_from=...&date_to=...`. Green is approved, violet a leave of
absence, red a blocked day; the key under the calendar says so. `?view=month` and `?date=` keep
what's on screen in the address. Dates not loaded yet say Loading, never "Nobody off".

**Waiting requests** would be listed above the calendar, in yellow, with Approve and Reject. No
code path leaves one waiting today (see the note above), so that list and its color don't show
from real data. A decision is reversed from the Requests table.

**Shift swaps** made with the SS button on the schedule page show beside the requested ones
(`shift_swaps` in the answer: only the swaps no approved request made, so none shows twice).

**Holidays.** The site's closed days (Supplies → Settings → Closed days) carry a dark badge with
the holiday's name, in both views (`closed_days` in the answer, `UiHolidayBadge`; the Staffing
Outlook has the same one). It's a label only: requests and hours work as on any other day. To
refuse requests on a holiday, block the date.

**Per-day hours summary.** Each day column in the week view foots with the hours
off that day, itemised: **Approved** (came through the request workflow),
**Call-ins** (`pto_days` with `pto_type = 'call_in'` and no originating request),
**Added** (any other hand-entered `pto_days` row), then **Total**.

The three buckets exist because *approved + call-ins does not add up* — an admin
can enter a `pto_days` row directly, and rows with no `pto_type` at all exist in
real data. A two-bucket split would quietly understate the day.

These numbers come from `getUsedHoursBreakdownByDate` via `/api/pto-calendar`, and
`getUsedHoursByDate` is now a thin wrapper over it — so the total a supervisor
reads on the calendar is, by construction, the same number the approval rule
measures against the daily cap. **The component must never total hours itself.**

**Requests table.** Paged 15 rows at a time, newest first. The search box switches
its scope: with a name typed, the table shows **every request for matching people,
all dates** (`GET /api/schedule-requests?q=`, which matches first name, last name,
"First Last" and "Last, First"); cleared, it goes back to the calendar's period.
The calendar grid above never changes with the search — looking someone up is
only useful if it isn't limited to the week on screen, and the subtitle says which
scope is showing. The Employee Overview button that used to sit in the header was
removed in Sep 2026 (the overview has its own line in the side menu).

**Week Availability strip** reads `/api/pto/availability`, which runs the same
`ptoHours` / `ptoUsage` helpers as approval. If the strip and the approval decision
ever disagree again, that is the signal something bypassed the shared module.
The week it shows follows the date picked: a new date, pressed or typed, always brings its own
week, and ← → only look at other weeks. A day picked in the week on screen loads nothing, and only
the newest load's answer is shown, so a slow older one can't put another week's days under the label
(`requestFormWeek` in `scripts/check-flows.mjs`).

**Builder integration:** the builder reads `/api/pto/[date]` (`pto_days` only, not
pending requests), so only approved PTO affects schedule generation. The engine's
`prepare()` reads every row for a person through `describePto`, as Copy and the
display board do. Until Sep 2026 `prepare()` kept one row per person and read it
itself: an arrive-late plus a
leave-early on the same day honoured only one of them, and an untyped row the board
shows as off all day was scheduled all day.

**Copying a day's schedule** (`GET /api/schedule/copy`, which only answers; the preview saves) trims each copied block
against the target date's absences with `describePto` + `subtractPto`, collecting
every row for an employee (arrive late *and* leave early on one day is two rows).
It kept its own reading of `start_time`/`end_time` until Sep 2026, which ignored
leave-early rows (NULL end), copied a mid-shift absence unchanged, and could emit a
sliver under the 15-minute CHECK — the same drift as the strip and the calendar.

**On a small screen** a week is a list, one day under the other (below 1024 px), and a month
says how many are off each day (below 768 px); pressing a day opens its week.

**Cell layout.** Entries render on two lines — name, then type and time. They were
one truncated line, which clipped mid-label ("Leave Earl…") and dropped the time
entirely, leaving the most important part of a partial absence reachable only by
hovering. Month cells show at most three entries; "N more" expands the day in
place rather than making you switch to week view to find the rest.

---

## Employee Overview

`pages/employee-overview.vue` with the tabs and windows in `components/employee/`, served by one read,
`GET /api/employees/[id]/overview` (Team Lead and up). Rebuilt in January 2027 from the mock-ups Michael
picked ("i like your layout proposal, you can proceed with A"):
<https://claude.ai/artifact/C3XwN8AskVuZtusPU1XJPT>. Who, which period and which tab live in the address
(`?employee=&period=&tab=`); a person's name in Team Setup opens it on them. What the page works out from
the answer is `utils/employeeOverview.ts` (pure, tested in `tests/employee-overview.test.mjs`).

- **The person** (`OverviewHeader.vue`): employee or contractor, start and how long, shift, team, leaves of
  absence, and for somebody who left the day, reason, note and who recorded it. Beside it Previous, Next
  and a box that finds anyone by any part of the name (`EmployeePicker.vue`); people who left come last.
- **Periods** of 7, 30 and 90 days count today, so 7 days is 7 (it was 8). All runs into the future so a
  published schedule shows; time off still to come is "booked ahead", never taken.
- **Four numbers**: on time at the start, unplanned absence, attendance points, errors per 100 hours, each
  with its team beside it where there is one. A Team Lead sees planned absence instead of on time: late
  history is for Supervisors and up (`standUps` is null for a lead). Orange is over the site's goal, or 5
  points under the team on time. On a phone they show on the first tab only.
- **Summary**: To look at, the two latest notes, time off, jobs.
- **Attendance**: every start of shift as a calendar, then one list of late and missed starts, call-ins and
  points, then time off and, on request, every request.
- **Work and errors**: the error rate by job ([ERROR-LOG.md](./ERROR-LOG.md)), the errors, hours per job.
- **Notes**: the notes and the form for a new one.

The absence rates are Site Metrics' own (`getPersonAbsenceRates()` in `server/utils/siteMetrics.ts`), so
they compare directly; the ⓘ has the sums, and says what time off isn't in the rate (on a leave day, a
closed weekend, before the team's first record). Planned or unplanned is `isUnplannedAbsence()`. "Days" under
the jobs counts days on a schedule; the rates count working days on the books, so the two can differ. Notice
given is dated by the site's clock.

**Attendance day by day** (`attendanceHistory()` in `server/utils/attendance.ts`; what a mark means is in
[SCHEDULE-PAGE.md](./SCHEDULE-PAGE.md)):
- One answer per working day, from the team's first stand-up (or the person's start) to today (or their last
  day): on time, minutes late, Not here, call-in, day off, leave, holiday, or no attendance taken. Weekends
  only where the team is open or somebody was marked. Six weeks show on a phone, thirteen on a desk.
- **To look at** always covers the last 14 days, whatever period is picked: over 5 minutes late with no point
  that day, and Not here with nothing recorded for the day. The second matters: until a call-in is recorded
  that absence is in no rate. Nothing is given or recorded by itself; a button opens the window filled in.
- **Give a point** starts at a half for late and a whole one otherwise. It isn't offered for 5 minutes or
  less, for a day that has one, or for a call-in on protected sick time.
- **Record a call-in** does what the Schedule page does: the call-in, then the person is taken off that day's
  schedule.
- A sentence names a weekday only when there are at least 4 events and over half fell on it. "Pattern: 100%"
  used to show after a single absence.

**Notes being written** are kept per person and per account while the app is open (`note-drafts`). Before,
looking somebody else up carried the half-written note over and saved it on them. Every window saves on the
person it was opened for.

**Download** (`utils/employeeOverviewCsv.ts`) has everything the page was sent and no more: start of shift for
Supervisors, and for a lead how many supervisor notes aren't shown.

**Performance tracking** (migrations 015, 016) is for Team Leads and above. Errors are typed in
one at a time or uploaded from the Excel error log; that, and the error rate, is
[ERROR-LOG.md](./ERROR-LOG.md).

| Table | Contents |
|---|---|
| `performance_errors` | one row per logged picking error |
| `performance_notes` | free-text review notes, plus `tag` (migration 016) for the quick-add buttons |
| `attendance_points` | one row per attendance point — **half or full only** (CHECK), on a date, optional note (migration 019) |

**Supervisors' notes are hidden from Team Leads** (Michael, Jan 2027). A lead sees "2 supervisor notes
hidden" and nothing else about them: not the date or the kind, which would say too much. Leads still see
each other's notes, and supervisors see everyone's. Every route keeps to it, the CSV with them: a lead's
list leaves the notes out, and changing or removing one answers 404. The rule is `BY_SUPERVISOR` in
`server/utils/performanceNotes.ts`. What counts is the writer's role **when they wrote it**
(`written_by_supervisor`, migration 051), so promoting a lead hides none of their earlier notes. Notes
from before that go by the writer's role now; if the account is gone, the note is hidden. The notes typed
on an attendance point and on somebody leaving are not covered: leads read those.

**Attendance points** are half or whole, on a date, with an optional note. Points, errors, notes and marks are
removed only through a window that names the exact record.

---

## Kiosk display and partial PTO

### The display board

`pages/display.vue`, an iPad on the operations floor, read from a distance and left open for weeks. Abbott blue on
top (logo, date, the site's clock, the request button), navy below; a line per person under their
shift, scrolled **up and down** with a finger. Michael, Jan 2027: no pages to turn or swipe, people are used
to scrolling. What goes on it is worked out in `utils/board.ts`.

- **Job colors are shown in full**, with black or white text, whichever measures the better contrast
  (`textColorOn`, `utils/textColor.ts`). Never choose the text color by hand.
- **Now**: the box a person is on has a white ring. Finished ones are dimmed, never removed.
- **Type is sized for the room**: names 20 px, jobs 18, times 15 on an iPad lying down. Keep it so, and keep ten people
  on its screen.
- Somebody in today with no job is listed under "Not on a job yet". A day nobody is scheduled says "No schedule
  for today yet" instead of naming the whole team. Someone with work but no shift, or a switched-off one, is under "No shift".

It looks after itself:

- It asks every 2 minutes (30 seconds after a failed try), at midnight, when the network returns and when the iPad wakes.
  Everything is replaced together or not at all. No answer in 20 seconds is a failed try: dead Wi-Fi often says nothing.
- What it shows is over 3 minutes old and the last try failed: a yellow line says so, and from when it is. Another
  day's schedule is **never** shown under today's date; it says "Can't reach the schedule" instead.
- A request form nobody has touched for 2 minutes closes, because "Check my requests" shows one person's own. Not for a lead
  on their own computer.
- It reloads itself after a new version is deployed (Nuxt looks every hour).
- It keeps the iPad's screen on where it can: https and iPadOS 16.4. Otherwise set Auto-Lock to Never on the iPad.
- A kiosk account has no link off it; anyone else has Home.

Touch targets on the kiosk (the request modal's week arrows, the close button) are
**44x44**, per Apple's guideline and WCAG 2.5.5. They were 20x20 and people missed
them. A touchscreen has no hover, so those controls need `active:` states.

---

`utils/board.ts` uses `subtractPto` from `ptoDisplay.ts` to **trim** assignments
around an absence. It previously deleted any assignment overlapping PTO outright,
which made a person who left at 4pm vanish from the whole day. The absence itself is a box
with a dashed edge: "Leaves 2:30 PM".

---

**Last Updated**: October 2026

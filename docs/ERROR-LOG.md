# The pick-error log

Errors are kept in an Excel sheet on the floor. A Supervisor drops that file into the app
(**Employee Overview → Upload errors**) and each person's errors, and their error rate beside
the team's, show on their overview. Built January 2027 with Michael, to need nobody's help
once he has another job: no link to SharePoint, no password that expires, no library to update.

## The Excel sheet

The upload screen's ⓘ, **What the Excel sheet needs**, says all of this; both it and the
reader use one list, `LOG_COLUMNS` in `utils/errorLog.ts`.

- One row of headings near the top, one error on each row under it. Any order, any tab, any
  file name. Needed: **Username, Date, Error Type, Operation**. Helpful: **Delivery Number**
  (tells two errors on a day apart), **Comments**, **Name** (recognizes a username the first time).
- Every other column is ignored and never saved. Name isn't saved either.
- A new sheet can be started any time: what was uploaded from the old one stays.
- `.xlsx`, `.csv`, or rows pasted from Excel. A file the company has encrypted can't be read
  by any app; the message says to use **Copy paste entire sheet** instead. Ctrl+A is pressed twice
  because in an Excel table the first press leaves the headings out. Filtered-out rows aren't copied
  and would look deleted, so the steps say to clear filters first. Pasting copies what Excel *shows*, so a
  column too narrow for its date (`#####`) comes through as unreadable and is counted as such.

## What an upload does

1. The browser reads the file (`utils/errorLog.ts`, no library: an .xlsx is zipped XML).
   **Other teams' rows never leave it**; only their usernames and names are sent, to be matched.
2. `POST /api/performance/uploads/match` says who is on this team and which job each
   Operation is. What a supervisor said before wins, then the Name column, then a job of the
   same name. It asks only when a username fits somebody here who has none yet (last name's
   first five letters, first initial, a letter, a number: `johnsjx161`). Everyone else is
   skipped as another team's. Who was matched to whom can be opened and changed.
3. `POST /api/performance/uploads` with `preview: true` counts; without it, saves. The numbers
   on the button are sent along, and if they're no longer true nothing is saved (409).

**The same row is the same error.** A row is known by person, date, type, operation, delivery
and comment together (`log_key`). So the same file again adds nothing. A saved row no longer in
the log, on the days the log covers, was corrected or deleted in Excel: the check lists them
and, ticked, removes them. The tick is off when it's a lot, which usually means part of a log.

- Errors typed in by hand are never touched. One logged by hand that is also in the log counts twice.
- An uploaded error deleted in the app stays deleted (`error_log_ignored`).
- **Undo** takes back the newest upload whole, its answers about people and jobs included.
- Every upload and undo is one line per person in the change log.

## The rate

`utils/errorRate.ts` (pure, tested by hand in `tests/error-log.test.mjs`), fed by
`personErrorRate()` in `server/utils/errorLog.ts`. Never work one out anywhere else. The Employee Overview has the rate as one of its four numbers, and by job on its Work and errors tab.

- **Errors on a job ÷ scheduled hours on that job × 100**, for jobs the team has an error on.
  Scheduled, not worked: a move the schedule never got counts for the wrong job.
- **The team number** is what the team's own rates, job by job, would give somebody with the
  same hours. The person is part of the team.
- **Only days an uploaded log covers** (`error_uploads.covers`), up to today, for hours and
  errors alike; otherwise every week since the last upload would look perfect. A log covers
  first to last date in the whole file, broken where nobody had an error for over 14 days, so
  a year typed wrong claims one day.
- **Under 40 hours: no rate** (`MIN_HOURS`, Michael's number), for a job, a month or the whole.
- *More* or *Fewer errors* takes a gap of at least one error and a fifth. Otherwise *About the same*.
- One row is one error; "x3" in a comment is kept as written, not counted as three.

## Who, and where

Uploading and undoing: Supervisors and above (`requireSupervisor`), for the team they're
working in. Seeing errors and rates: Team Leads and above, like the rest of the review material.

| Table (migration 050) | |
|---|---|
| `performance_errors` | the errors; `log_key`, `log_operation`, `delivery_number`, `upload_id` on uploaded ones |
| `error_uploads` | who, when, the days covered, and what it removed (for Undo) |
| `error_log_people`, `error_log_jobs` | whose username, which job; NULL = not on this team, no job |
| `error_log_ignored` | deleted here, don't bring back |

Checks: `tests/error-log.test.mjs`, `tests/error-upload.test.mjs`, and `uploadTheErrorLog` in
`scripts/check-flows.mjs`. Not yet tried with the real work file, which can't leave the
company network: watch the first upload there.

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
- Capitals, extra spaces and punctuation never matter. A heading is found by its letters, and the
  heading itself wins over one that only starts like it ("Date" over "Date Entered"). A few others
  do as well: Error Date, Job, Notes, Full Name (`like` in `LOG_COLUMNS`).
- **Dates** can be real Excel dates or written out (12/28/2026, 28-Dec-26, Dec 28, 2026). Without a
  year it isn't a date: the year is never guessed.
- **Username** is the one that has to be right. `CORP\name`, `name@work.com` and a space inside are tidied.
- **Error Type** is kept as written. **Operation** can have any wording: each new one is asked about once.
- `public/error-log-template.xlsx`, linked from the ⓘ, is a blank sheet with pick lists and a
  date check, for whoever keeps the log. Its How to use tab has their rules. Edit it in Excel; no code depends on it.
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
   first five letters, first initial, a letter, a number: `johnsjx161`), when it looks like a
   misspelling of a username that's known (same digits, one letter off), or when two usernames
   have the same Name. Everyone else is skipped as another team's. An Operation that differs from a job, an
   earlier answer or another one in the log only in spaces or dashes is that one; otherwise it's asked, with the likely job
   suggested (`whichJob`), never assumed: Pick, DG Pick and RT-pick are too alike. Who was
   matched to whom can be opened and changed.
3. `POST /api/performance/uploads` with `preview: true` counts; without it, saves. The numbers
   on the button are sent along, and if they're no longer true nothing is saved (409).

**The same row is the same error.** A row is known by person, date, type, operation, delivery
and comment together (`log_key`). So the same file again adds nothing.

**A row edited in Excel is still the same error** (`utils/errorLogMatch.ts`). What's left over on both
sides is paired, and the saved error is updated by itself, with nothing to tick. So renaming an
Operation all through the sheet counts nothing twice. Two rows are one error when they have the same:

- person, day and delivery number, whatever else changed;
- person and day, a delivery number that's blank or rounded on one side, and at most one other word changed;
- delivery number and everything else, but another day or another person.

If all that's different is a delivery number lost or rounded (a narrow column, pasted), what's saved stays.

**Deleted in Excel:** a saved row that's neither in the log nor edited, on the days the log covers.
The check lists them and, ticked, removes them. The tick is off when it's a lot, which usually means part of a log.

**Rows that can't be used** (no username, no date, a date still to come) are listed by tab and
Excel row number, so they can be fixed there; those of other teams' people aren't listed.
An Operation seen more often as an Error Type was typed in the wrong column: not asked, not remembered.

- Errors typed in by hand are never touched. One logged by hand that is also in the log counts twice.
- An uploaded error deleted in the app stays deleted (`error_log_ignored`), edited in Excel since or
  not, if it has a delivery number.
- **Undo** takes back the newest upload whole, its answers about people and jobs included.
- Every upload and undo is one line per person in the change log.

## When to upload

Any time, by any Supervisor of the team, always the whole file. Once a month is plenty, and again
before a review. Nothing breaks when it's late or done twice: the rate counts only the days
uploaded. There is no reminder and no deadline, on purpose.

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
| `error_uploads` | who, when, the days covered, and the errors it removed or updated, as they were (for Undo) |
| `error_log_people`, `error_log_jobs` | whose username, which job; NULL = not on this team, no job |
| `error_log_ignored` | deleted here, don't bring back |

Checks: `tests/error-log.test.mjs`, `tests/error-upload.test.mjs`, and `uploadTheErrorLog` in
`scripts/check-flows.mjs`. Not yet tried with the real work file, which can't leave the
company network: watch the first upload there.

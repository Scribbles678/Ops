# Cleaning up the app, page by page

How a page is brought up to [UI-STANDARD.md](./UI-STANDARD.md), what has been done, and what
was learned. Adapted from the method Michael uses in Signal Studio. One page at a time;
never an app-wide restyle.

## How a page is done

1. **Look.** Open it with lifelike data (`npm run seed:supplies`, `npm run seed:test-data`) as
   each role that uses it, at 390 and 1280 px. Open every window. Use it to do its real job.
2. **Measure.** `node scripts/check-screens.mjs --only "<page>" --shots <folder>`: what scrolls
   sideways, page heights, errors. Real numbers, not impressions.
3. **List.** A numbered list, each item with what is wrong and one recommendation.
4. **Show.** Before beside after, real rows, each change carrying its number.
5. **Michael decides**, in the chat. Write his answer down word for word. Nothing is built before.
6. **Build only the list**, from the shared pieces, plus real bugs found on the way.
7. **Check.** `npm run check`, then look at the screens again with your own eyes.
8. **Record.** The page's row below, the page's own doc, and the "Pages that have passed" table.

## Pages

| Page | When | What changed |
|---|---|---|
| Supplies (all of it) | Dec 26, 2026 | Eight tabs to five. The weekly count built for a phone: its box started at 359 of 390 px, off the screen. Orders 17,210 to 1,313 px tall on a phone. No sideways scrolling at any width, from almost every screen before. The Overview keeps the full month (Michael). Canvas: <https://claude.ai/artifact/3UWqcyRbW8rYBDCp9A6BUi> Again on Dec 28: the Overview from 1,822 to about 900 px (2,452 to 850 on a phone) by dropping three lists that copied other tabs, and eight calendar colors to three looks |
| Staffing Outlook | Dec 26, 2026 | Two tabs, five tiles, three tables and a CSV to one calendar and the day you pick. Words on the first screen 933 to 453, height on a phone 4,255 to 1,484 px. Short now means the Staffing Targets can't be met, whatever the reason (Michael). Canvas: <https://claude.ai/artifact/K3dHYSKEyXDj4dFKSxgHuq> |
| Site Metrics | Dec 26, 2026 | Three menus instead of four kinds of control. The Teams table folds on a phone (it was 760 px wide in 356). A year is charted by month: 52 weekly bars with overlapping dates before. Tiles say what they're compared with, and past a goal in words. The mock site found the target total that contradicted itself |
| Create Schedule | Jan 1, 2027 | Four cards, a separate Rules & Targets page and a results window became one page with three tabs. You see the day before it's saved; it used to be saved first. The preview is the schedule itself and one line on what's short: a list of who changed was "too noisy" (Michael). Targets fold on a phone instead of scrolling. Mock-ups: <https://claude.ai/artifact/HRSBhxZdcFAbYPVkaqcfB8> and <https://claude.ai/artifact/1huFLzUpDpYQskeRvcyeE8> |
| View/Edit Schedule | Jan 1, 2027 | A grid of 15-minute boxes that scrolled sideways became a line per person that fits any screen, 320 px up. The job dashboard (nine-pixel text, scrolled too) became By job: every job against its targets, and a line per person for the job you pick. Tried on its own card first; the old look is kept, hidden ([SCHEDULE-PAGE.md](./SCHEDULE-PAGE.md)) |
| PTO Calendar | Jan 1, 2027 | Scrolled sideways on the smallest phones, where a month's names were cut to two letters. A week is now a list on a phone, and a month says how many are off and opens that week. The view and date stay in the address; stepping a month from Jan 31 no longer skips February; Delete says what goes with it, in the app's own window |
| Settings (since split into My account, Users, and Team Setup's Request rules) | Jan 1, 2027 | The Users and Teams tables scrolled sideways below 1024 px, hiding Edit and Delete. One table, one kind of button, tick boxes big enough for a finger. The rules' paragraphs went behind three ⓘ. The ⓘ comparing roles sat in a table heading, which a phone doesn't show; it's beside the title now. A role is a word, not one of seven colors |
| Team Setup | Jan 1, 2027 | Employees & Training was a 17-column grid of ticks that scrolled both ways. Now a line per person, opened to change them; "Trained on" finds who can do a job, which the grid was also used for. The Training Matrix scrolled sideways below 1280 px and doesn't at any width. Three things were called a target: now **trained goal**, **daily hours goal** and **staffing targets**. Delete for good and Deactivate are told apart in words |
| Display board | Jan 1, 2027 | On a phone the top line and the jobs ran off the side: they wrap, two jobs to a line. The faint gray words are readable from across the floor. Jan 2: rebuilt in Abbott blue and navy, still scrolled up and down, with a clock and a ring around the job each person is on now (Michael picked the header and the navy) |
| Employee Overview | Jan 1, 2027 | One 3,067 px column on a phone became four tabs. Attendance is a calendar instead of a count, and late starts, call-ins and points share one list instead of three. 37 of its 168 texts were under 12 px and 9 boxes had no label. Michael picked layout A. Mock-ups: <https://claude.ai/artifact/C3XwN8AskVuZtusPU1XJPT> |

**Next**: nothing waiting. Only the hidden old Schedule look still scrolls sideways (`NOT_YET` in
`scripts/check-screens.mjs`).

Each page gets its ⓘ (`UiHelpButton`) as it's cleaned up, in place of its hover tooltips and
paragraphs. Done: Supplies, Site Metrics, Employee Overview, Staffing Outlook, Users
and My account (roles), the Schedule's number tiles (Dec 2026), Create Schedule's targets, and Team Setup's Training Matrix and Daily hours goal. Still without one:
Purchase requests.

## What Michael wants

- Clean, simple, very easy to use. No horizontal scroll bars at any size.
- To see it before it's built, and to decide himself. "Approve all, except…" is written down
  exactly.
- Lifelike data to look at, as if someone had been entering it for weeks.
- No risk added for the sake of tidiness: anything that could affect production is its own
  release.

## Lessons

- **Fill it before judging it.** With three supplies Orders looked fine. With a hundred it was
  17,000 px tall on a phone.
- **Two screens can each be right and still disagree.** The Supplies tab and To order used two
  meanings of "min", and nobody saw it until both were full of data. Compare the numbers
  between screens, not only within one.
- **A check that didn't load looks like a pass.** The app allows 200 calls a minute per address;
  parallel browser checks hit that and "passed" empty pages. Give each its own `x-real-ip`,
  and fail on any browser error.
- **Compare like with like.** Date answers differ between a laptop on Central time and a
  container on UTC. Run both sides in containers before blaming the change.
- **Test the advice, not only the numbers.** The Staffing Outlook said which training would
  help. Training everyone on everything changed no day: it was the wrong advice, neatly laid out.
- **`crypto.randomUUID()` only exists over HTTPS.** On a plain http address it is undefined.

# Supplies Management

A section of the app for a site's operating supplies: boxes, labels, tape, gel packs,
gloves and the rest. Each site has a **Supplies Coordinator** who counts every supply
once a week, orders weekly from about eight vendors (around 100 supplies in all) and
records deliveries. Supervisors watch the work and can cover for the coordinator;
supervisors and team leads send the coordinator **purchase requests** for one-off items.

**Why it exists.** The sites ship medical devices, and running out of a packing supply
stops shipping. So the section is built for **accountability** as much as record-keeping:
supervisors see every count, order and delivery on a calendar, late or missed work is
marked as such, and each supply shows the date it will drop below its minimum and the
date it will run out.

**Status:** live in production at several sites since the fall of 2026. Built in October (six
phases); reviewed with real volume and reworked on Dec 26, 2026: [what changed and
why](#the-december-2026-review). The screens follow [UI-STANDARD.md](./UI-STANDARD.md).

**The screens** (`/supplies`, five tabs; a tab's views are in the address):

| Tab | Views | What it's for |
|---|---|---|
| Overview | | Four numbers that open the tab with that work, and the whole month |
| Count | | This week's count, in any order, built for a phone in an aisle; then what to order; past counts |
| Orders | To order, On the way, Requests, History | What the count says to buy, open orders (late first), purchase requests, what's finished |
| Supplies | Stock, Setup, Vendors | Where every supply stands; min, max, usage and prices; who they come from |
| Reports | Reports, Change log (Supervisors) | The four metrics; everything anyone did |

`/supplies/<id>` is one supply: its chart, the facts, and changing its min, max or usage.
Settings (count day, working days, closed days, dropdown lists) is in the page header. Links
from before the eight tabs became five still work (`MOVED` in `pages/supplies/index.vue`).

---

## Decisions (Michael, Oct 25 2026)

| Question | Decision |
|---|---|
| Who runs it | A new **Supplies Coordinator** role (the fifth; see [ROLES.md](./ROLES.md)) |
| Who opens the page | The coordinator, **Supervisors** and Super Admins. **Team Leads don't** — they get the purchase-request form and their own requests' status only (phase 6) |
| Can supervisors enter data | **Yes, they can cover** (asked again Jan 1, 2027, and kept: everything, for the site they're working in, Site Managers too, as the coordinators will report to the manager) — counts, orders and deliveries — when the coordinator is out. Every entry records who made it |
| What the coordinator account reaches | **Supplies only** (and My account), locked there the way the kiosk is locked to its board |
| Whose supplies | The **site's**, shared by every team at it — so sites came first (below) |
| Daily usage | A planning number the coordinator enters (today's figures come from past counts or SAP reports). Each weekly count shows the usage actually seen, so drift shows up |
| Lead time | Differs per vendor and moves around. Each order stores the **ETA the vendor confirms** ("Confirmed ETA"); the coordinator updates it when the vendor changes it |
| Prices and cost | Vendors raise prices: **price changes are kept** in the supply's history; **each order line will store the price paid**; an **estimated annual cost** column comes first, real spend once orders exist |
| Download | A **master supplies CSV** (all supplies, all fields, vendor details) |
| Metrics | Start with **four essentials** (approved Oct 25), on a Reports tab month by month: **ran out / days below min**, **weekly counts on time**, **deliveries on time by vendor**, **spend year to date by vendor and category** (with the year's price increases). Nothing more until he asks |
| Look | Mockups were made on Oct 25 and picked: **calendar A with B's panels below it** (summary tiles, month grid of counts / orders / deliveries / request need-by dates, then "Needs attention", "Coming in" and "Purchase requests" panels), and **chart A** for one supply (on-hand line inside the min–max band, projection, an "if the delivery doesn't arrive" line, counted usage and vendor lead times). Mockup canvas: <https://claude.ai/artifact/ESXH4uRBpquXRmXjq6B5zp> (private to Michael's account), row 5 |

---

## The December 2026 review

Found by filling a mock site with 104 supplies and 26 weeks of work (`npm run seed:supplies`;
a site with every other page full too: `npm run seed:demo`, [TESTING.md](./TESTING.md)) and
using it. Michael approved every item below on Dec 26. Where an older section of this
file disagrees with this one, this one is right.

**The numbers**

- **Min is the point where you order**, everywhere. The status list used to treat it as a
  floor never to cross and said "Order now" a whole lead time before the count suggested
  anything. Now `assessSupply` and `suggestOrder` share the rule: at or below min, counting
  what's on order. A test walks every level to keep them agreeing. A min too low to last until
  the vendor delivers says so and suggests a better one (since Jan 2027 with its max:
  [how it's worked out](#the-min-and-max-jan-2-2027)).
- **On hand is worked out one way** (`afterDay` in `utils/supplyMath.ts`): the count sheet, the
  tile, the chart and Reports walk the same days. Two versions could show 0 in the tile over a
  chart at 400.
- **A delivery already on the shelf isn't added on top of the count.** One recorded before the
  supply was counted that day is in the count (`inCount`); one recorded after is added. Limit:
  a truck counted first and only typed in later is still added twice; the next count, or
  Correct, fixes it.
- **A number changed on a later day** asks "typo, or counted again today?". A recount moves
  the day the stock is true for (`stock_on` / `stock_at`), never the On time badge
  (`first_counted_on`).
- **Expected is as of the day a supply is counted**, not the day the count was started.
- **Nobody is asked to explain a count** (Michael, Dec 26). Any number is taken, and the count is
  complete when every supply has one. A supervisor sees which
  were far off in Past counts (`isFarOff`: more than 10% and more than one unit), and who
  counted them. Notes written before stay on the old counts.
- **On time is the day the supplies were counted.** A corrected number later doesn't
  make a count late, and whoever finished it first stays on record. It is shown instead: see
  "Corrected after the due day" under The weekly count.
- **Closed days** (`supply_closed_days`, Supervisors, in Settings): nothing is used, lead times
  skip them, and a count due on one is on time until the next working day (`countOnTimeUntil`).
  They are the site's holidays everywhere: the Staffing Outlook and the PTO Calendar show each
  with its name (`server/utils/closedDays.ts`), so name them as people know them.
- **Between counts** nothing goes on To order by itself. Only a supply that runs out before the next
  count's order could come is offered there ([Orders](#orders-jan-2-2027)).
- **Reports use the usage in force that day** and stop when a supply is switched off,
  so changing it can't rewrite last month. Months before the first count show a dash.
  Orders canceled short and those late now are counted with the vendor's deliveries.

**The records**

- **A delivery typed wrong is corrected** (`correctDelivery`): the wrong entry is voided with a
  reason and kept, a right one takes its place, and the order opens again if it isn't all
  here. **Every read of `supply_receipts` must say `voided_at IS NULL`.**
- **One press, one record.** New orders and deliveries carry the page's `request_id`; the same
  one again changes nothing.
- **Order placed saves what was on screen.** It waits for the quantity boxes, shows exactly what
  goes, and the server refuses if anything changed since.
- **Someone else's delivery isn't recorded twice:** Receive says what it saw as already here.
- **A counted or ordered supply keeps its unit.** Add a new supply for a new unit.
- **An order is late by one rule** (`listOrders` in `server/utils/supplyOrders.ts`, Dec 28): the
  date the vendor confirmed has passed or, with none given, the order date + the vendor's planning
  lead time. The Overview, the calendars and Orders → On the way all read its `eta` and `overdue`;
  On the way used to look at confirmed dates only, so an order could be "3 days late" on the
  Overview and "No date yet" at the bottom of Orders. Reports still score a vendor only against
  dates it gave.
- **An order's date** can be corrected, and can't be more than 90 days back (a typo in the year
  read as a year-long lead time). A canceled order's supplies go back on To order.
- **The count survives lost Wi-Fi.** Numbers stay on the device (`keep` in `useBoxSave`), are sent
  again on their own, and are dated when they were typed (up to 72 hours back).

Migration **045** adds all of this: new columns and one table, nothing existing changed. It fills
`stock_on` / `stock_at` once for lines already counted. The checks are `tests/supply-math.test.mjs`
and `tests/supplies.test.mjs`, run by `npm run check`.

**Simpler still, Dec 28** (Michael picked from mock-ups:
<https://claude.ai/artifact/BM64jmTV9FpQeB1ACKDxQK>, private to his account): the Overview is the four
numbers and the month, nothing below; the month has three looks instead of eight colors; On the way
shows the expected date once, with **Change** or **Add date** opening its box; To order says "Order on
their website" instead of "Order by Website · website"; "On time" is gone from count lines, and Past
counts step aside while a vendor is being counted; a supply's page has five facts instead of nine;
on hand reads in whole units.

**Order dates, Jan 2, 2027** (Michael approved the mock-ups). He buys two ways: by card, where the
website gives the delivery date at once, and through SAP Ariba, where he sets the date himself and two
or three days of approvals pass before the vendor gets the PO. Placing stays **one step** for both, with
no "submitted" or "approved" to keep up, so as not to make work for the coordinator. Three things came
of it: the **Order placed** window asks for the **Expected delivery (if known)**; under it stands what **runs
out first** and about when, or "Too late: …" once the date picked is after that day (it never stops the
order; a delivery on the day itself is in time, `firstOutText`); and On the way says "**moved from**
Fri, Jan 8" under a date that changed: the **first** date given, however often it moved (`movedFrom`).
The day it runs out is the outlook's own `runs_out_on`, which counts what is already on the way. For an
Ariba vendor the days from ordering to delivery to type are the whole wait, approvals included.

## The min and max, Jan 2, 2027

A review of the whole method, with the sums and the mock-ups Michael approved:
<https://claude.ai/artifact/Gh1a9CszVcDsbZwrZVVBtz> (private to his account). Ordering back up to max
when a supply reaches min was right; the numbers in it were too low, because nothing said what a min has to
cover. In the review's test, 102 mock supplies over 60 made-up years, they ran out 195 times in a normal
year, and about 3 times with everything below.

**His words that decide it.** A month of stock was an arbitrary rule: a minimum order of many months is fine
when it fits in a bin or on a pallet. **Every supply is critical**: the packaging is validated, so without it
nothing ships, and there is no tick for the important ones. The coordinator can buy by credit card but "I
don't want to have to plan on using that contingency", so nothing here tells them to. 43 order lines a week
is fine. One supply (large corrugate bales) is kept between one and two weeks on the shelf and ordered
weekly, so a site must be able to keep **its own min and max**, perhaps for others too.

**Suggested min and max** (`suggestedMinMax` in `utils/supplyMath.ts`; a week is the days the site works):

- **Min** = daily usage × (a week until the next count + 1 day to place the order + the vendor's days from
  ordering to delivery + a week to spare).
- **Max** = min + two weeks of use, or + the vendor's minimum order when that's bigger.
- Used **less than once a day**: 2 more in both, because one bad day can take the last one.
- Example: 380 a day, 8 days to come: 19 days × 380 = **7,220**, and ten days more = **11,020**.

**Nothing changes by itself.** A min more than 10% under the suggested one is "too low" (`isMinTooLow`; the
10% keeps a small change in usage from asking again):

- **Supplies → Setup** says how many there are; **Show them** lists them, the furthest under first, each with
  "Min is too low. Try 294 and 434." and **Use these** or **Keep mine**.
- **Keep mine** is `supplies.own_min_max` (migration 052): no suggestion for that supply until the tick
  **Keep our own min and max** is taken off in Edit. For a supply kept lower on purpose, remember the max
  counts what's on order too.
- **Edit**, in Setup and on a supply's page, shows the suggestion under the max, following the usage and the
  wait being typed; the ⓘ has the sums (`SuggestedMinMax.vue`). A supply's page says when its min is too low.

**"Lead time" is "From ordering to delivery" on the screens**, because for Ariba it has to include the
approvals. The suggestion is only as good as that number, so set it for every vendor first.

**Orders**, one thing:

- **Runs out before its delivery**, in red on top, only when there is one (`too_late_order` in
  `supplyOutlook.ts`, `TooLate.vue`): an order already placed is due after the day the supply runs out, or is
  late while the supply runs out before a new order could come. It names the day, the vendor's contact and
  phone, and opens the order. A delivery on the run-out day itself is in time.

(Adding what reaches its min within days to an order going out anyway was built the same day and taken out
again with the Orders page below: what waits for the count waits.)

**Reports count "less than a week left", not "below min".** Min counts what's on order, so a supply ordered
on time is under it on most days, and the old number said nothing. The chart follows: the last week of use is
red, the min is a dashed line, and the max isn't drawn, because the shelf never gets there.

## Orders, Jan 2, 2027

Findings and mock-ups: <https://claude.ai/artifact/R6YN37dfNbpLk1EaCd4w9n> (private to Michael's account;
the drawings are older than what he then decided, below). **His flow:** the coordinator counts weekly, the
count fills the order page with what to order, the coordinator orders on the vendors' websites or in Ariba,
then comes back and presses **Order placed**. Only the person who bought something in Ariba can see it there,
so this page is "largely for tracking and for visibility for supervisors and managers". Nothing is sent from
here, and no button may sound as if it were.

- **The week in one line** on top of To order and of the Overview: "Count finished Mon, Dec 28 by Dana. 5 of 7
  orders placed." (`orderWeek` in `server/utils/supplyWeek.ts`, worded by `weekText`). It counts vendors: those
  with something on To order, and those ordered from since the latest count began, by hand too; a canceled order
  isn't placed. The list fills in while the count is under way, so the line can say "33 left".
- **A vendor stays in sight once ordered**, under "Ordered this week": who, when, PO and the day it's due. Until
  then it vanished when its order was placed, so nobody could tell done from never needed.
- **"Not ordered yet"** on a vendor two working days after the count (`ORDER_WITHIN_DAYS`; the count's finish
  or, unfinished, the last day it was on time).
- **"Can't wait for the next count"** (`runsOutSoon`): a supply whose run-out day, with what's on the way, comes
  before an order from the next count could arrive (next count day + 1 day to place it + the vendor's days). **Add**
  puts it on To order from the estimate, marked "Added early" when it is above its min. Nothing else is offered
  between counts. One whose order comes too late is in the red list instead.
- **Said, never stopped** (`orderWarnings`): an amount under the vendor's minimum order, one that brings the supply
  over its max (not when the vendor sells no less), and a delivery of more than was ordered.
- **Enter never saves** in Receive and New order; it goes to the next box (`utils/nextBox.ts`). It used to record a
  whole delivery after the first amount.
- **Not coming** takes one supply off an order on the way (`not_coming` on a line in `updateOrder`, migration 054):
  what hasn't arrived moves from `qty_ordered` to `not_coming_qty`, so it stops counting as on the way, the order
  still says what was asked for, and it goes back on To order if that leaves it at min. The last one left with
  nothing received is refused: that is canceling the order.
- **On the way**: a late order, or one with no date, says what runs out first and who to call; **Add PO** where
  there is none. **History** has one box that finds a vendor, a PO or any supply that was on the order.
- No price reads "No price", never "$0.00" (`totalText`), and "each" is left out of amounts (`uomQtyText`).

---

**The Count tab, Jan 1, 2027** (Michael picked from mock-ups:
<https://claude.ai/artifact/FD4bHD69TfWca7e9A5vZ5H>, private to his account). It has to be plain that
this is the count for the current week, and the page very simple. His words decided three things:
supplies are stored in grouped areas, so **the page never says what to count next** ("the coordinator
will make there own path"); the **expected number isn't shown** while counting; and **this week's count
opens even if last week's wasn't finished**. How it works is under
[the weekly count](#weekly-count-orders-and-receiving-phase-4-migration-032).

---

## Sites (phase 1, migration 029)

Supplies belong to a **site**; a site holds one or more **teams**. Until Oct 2026 a team
was the only boundary. The site layer is deliberately minimal: only Supplies reads it.
Schedules, time off, accounts and settings stay walled by team. The wider site change
(Michael's plan to put every team under a site across the whole app) builds on the same
tables later. The architecture is in [CONTEXT.md](./CONTEXT.md) → Multi-Tenancy.

- `sites` (id, name — unique ignoring case) and `teams.site_id` (NULL = not in a site).
  Migration 029 adds both and **backfills nothing**: which teams share a building is a
  Super Admin's call.
- **Users → Teams** (Super Admin): a Sites section (add, rename, delete) above the
  teams table, and a **Site** column on each team. A site with teams can't be deleted —
  the API names them (409) and the foreign key is `ON DELETE RESTRICT`.
- **Scope:** Supplies routes read `getSiteFilter(user)` (`server/utils/authorize.ts`) —
  the site of the team the session works in (`server/middleware/auth.ts` loads
  `teams.site_id` with the active team). A team with no site gets a 403 that says to
  ask a Super Admin. Switching team can switch site; a supervisor of two teams at
  different sites sees whichever site the team they're working in belongs to.
- Moving a team to another site moves nothing: its people simply see the other site's
  supplies.

## Access (phase 2, migration 030)

| | Supplies Coordinator | Supervisor / Super Admin | Team Lead | Kiosk / no role |
|---|---|---|---|---|
| Open `/supplies` | ✓ (the only page they have, beside Home and My account) | ✓ (side menu) | — | — |
| Calendar, stock status, supply pages, Reports | ✓ | ✓ | — | — |
| Ask for a purchase (phase 6) | — | ✓ (Supplies page header) | ✓ (Purchase requests in the side menu → `/purchase-requests`, their own requests only) | — |
| See what's coming in (deliveries + requests, no prices) | (the full calendar) | ✓ | ✓ (on `/purchase-requests`) | — |
| Mark requests ordered / received / declined | ✓ | ✓ | — | — |
| Change the days the site works (Settings) | sees them, can't change them | ✓ | — | — |
| Set up vendors and supplies | ✓ | ✓ | — | — |
| Enter counts, orders, deliveries (phase 4) | ✓ | ✓ (cover) | — | — |
| Edit the UofM / Category lists (Settings) | ✓ | ✓ | — | — |
| Change the weekly count day (Settings) | sees it, can't change it | ✓ | — | — |
| Read the Supplies change log | — (tab hidden, API 403) | ✓ | — | — |
| Any team page or team data | **refused** | ✓ | ✓ | as before |

**View only accounts** (Dec 2026, [ROLES.md](./ROLES.md)) given Supplies see all five tabs, a
supply's page, prices and the Setup download, for their team's site, with nothing to press or
type in. Not Settings, the change log or Request a purchase. Every component here asks
`viewOnly` from `useAuth()` before it draws a button or a box that saves; a new one must too.
Opening this week's count doesn't catch it up for them (`syncOpenCount` saves), so they see it as it stands.

How it is enforced:

- `requireSupplies` gates every Supplies route (`canUseSupplies` in `utils/roles.ts`); the
  reads the tabs make use `requireSuppliesView`, which also lets in View only accounts given
  the page. A read for people who work here only (the Settings window's, a supply's edit
  history) stays on `requireSupplies`.
- **The coordinator is refused all team data in one place:** `getTeamFilter` and
  `getWriteTeamId` reject the role ("A Supplies Coordinator account can use Supplies
  Management only"). About twenty team reads only need a signed-in account (they serve
  the kiosk), so a per-route check would have missed some; every team route goes
  through those two helpers. Supplies routes use `getSiteFilter`, which lets the
  coordinator in.
- `middleware/auth.global.ts` sends the coordinator to `/supplies` from every page
  except My account (`homePath` in `utils/roles.ts`; `/display` included).
- A coordinator has one team (their home team — any team at the site), never extra
  teams. Supervisors create coordinator accounts for their own team on the Users page,
  as they do Team Leads.

A Team Lead who types `/supplies` is sent to `/purchase-requests`, a kiosk to its board
(`middleware/auth.global.ts`); the API answers both with a 403.

## Vendors and supplies (phase 3, migration 031)

**Entered by hand, no import** (Michael, Oct 25): the coordinator or a supervisor types
the site's ~8 vendors and ~100 supplies
in on the Supplies page, as teams, shifts and job functions are set up on Team Setup.

**The fields.** Michael listed the supply fields; the ones marked *(approved)* were
proposed and approved by him on Oct 25. Ask him before adding another.

| Supply | | Vendor | |
|---|---|---|---|
| Name | required, unique at the site ignoring case | Name | required, unique at the site |
| Description | optional | From ordering to delivery *(approved as lead time)* | working days, approvals included, whole number 0–365; empty = worked out from the last three deliveries |
| Vendor | required, one of the site's vendors | Contact *(approved)* | name, phone, email |
| Vendor part # / SAP part # | optional | Website / ordering link *(approved)* | linked; `https://` added if missing |
| UofM | required — what min, max, MoQ, usage and price count in; a **dropdown of the site's units** (starts as each, box, case, roll, pack, bundle, pallet, carton — edit it in **Settings**, below) | Account number *(approved)* | optional |
| | | Notes *(asked for by Michael)* | optional, up to 1,000 characters — anything else (cut-off times, delivery days…); shown under the vendor's name |
| Min / Max | required, ≥ 0, min ≤ max, 2 decimals | How to order *(asked for by Michael)* | optional; a **dropdown of the site's ways to order** (starts as Ariba, Email, Website — edited in **Settings**, below); shown in the Ordering column above the website (migration 041) |
| Daily usage *(approved)* | per working day; empty = not known yet (shown amber) | | |
| MoQ / Case pack *(approved)* | optional, > 0; the case pack is how many of the UofM are in a case, the MoQ is in what the vendor sells it by — see **Packaging**, below | | |
| Cases per pallet, Vendor sells it by *(asked for by Michael, Oct 25)* | optional; sells by the UofM (default) or any unit on the site's UofM list, with its size — migration 042, below | | |
| Price | optional, per UofM, up to 4 decimals | | |
| Category *(approved)* | optional; a **dropdown of the site's categories** — starts as 13 for a med-device DC's operating supplies (boxes, void fill, bags, tape, stretch wrap, pallets, labels, printer supplies, office, safety & PPE, cleaning, tools, other; cold chain, temperature monitoring, desiccants, ESD and seals were dropped by Michael) and is edited in **Settings**, below | | |

The rules live once, in `server/utils/supplies.ts` (`readSupplyFields`,
`readVendorFields`), so the window and the inline boxes are checked alike; the database
backs them with CHECKs, case-insensitive unique indexes and a same-site foreign key from
a supply to its vendor.

**Settings — the dropdown lists** (migrations 033 and 041; Michael asked, Oct 25). Each
site keeps its own **Unit of measure** and **Category** lists for supplies and a **How to
order** list for vendors (`supply_options`), edited in the **Settings** window — a button
on the Supplies tab and another in the footer of the supply window and of the vendor
window, where it opens on top so a half-filled form isn't lost
(`components/supplies/SettingsWindow.vue`, which also holds the weekly count day — see
phase 4). Add, rename and remove save at once, and each goes into the change log:

- **Add** goes to the end of the list; a name already on it (ignoring case) is refused.
  UofM up to 30 characters, category and how to order up to 60. A choice added from the
  vendor window is in its dropdown as soon as Settings closes.
- **Rename** renames it on every supply (or, for How to order, every vendor) of the site
  that uses it, in the same transaction, and says how many; an open form follows the new
  name. A rename is not a tracked-field change, so it doesn't appear in a supply's history.
- **Remove** only works for an option nothing uses ("2 supplies" / "1 vendor" shows beside
  it; change those or rename it instead). No confirm — it holds no data and adding it back
  is one step.

A supply or vendor stores the chosen text, and the server refuses a value that isn't on
the site's list (`checkSupplyOptions`, `checkVendorOptions`; matched ignoring case and
saved as the list spells it). How to order may also be left **Not set**. **Seeding:** each
of a site's lists is filled the first time anything reads it — the defaults
(`utils/supplyOptions.ts`) plus every value its supplies or vendors already use
(case-variants folded in) — and `sites.supply_option_kinds_seeded` records which lists are
done, so a removed default never comes back, a new site gets the defaults with no extra
step, and a list added later (How to order, 041) is filled on its own without touching the
others. The rules are in `server/utils/supplyOptions.ts`. There is no reordering yet: new
options go last.

**How saving works** — the Team Setup standard ([CONTEXT.md](./CONTEXT.md) → How saving
works). **Min, max and daily usage are inline boxes that save on their own**
(`useBoxSave`, with Saving… / Saved / the reason and Undo); a min above the max is refused
in the row before anything is sent. Everything else is in the add / edit window. Delete
goes through a confirm: a supply's delete says it erases the supply and its history and
offers **Deactivate instead**; a vendor with supplies can't be deleted (move its supplies
first) but can be deactivated. Inactive supplies and vendors stay listed, greyed, with
Reactivate; an inactive vendor isn't offered for new supplies.

**Master list download.** **Download** on the Supplies tab saves every supply —
inactive ones too, whatever the filters show — with all its fields and its vendor's
details (order to delivery, how to order, contact, phone, email, website, account #, notes, active) on the same
row, plus the date it last changed: `supplies-<site>-<date>.csv`. Numbers are plain
(1800, 0.4125) so Excel can calculate with them. Built in the browser from the lists the
page already has, through `utils/csv.ts` — the same quoting and UTF-8 handling as the
schedule export, which now uses it too.

**History.** Every change to a supply's **min, max, daily usage, price or active** is kept
in `supply_changes` — the old and new value, who (name as it was) and when — written in
the same transaction as the change, so neither can exist without the other. The edit
window lists it ("Min 400 → 450", "Price $0.4125 → $0.45" · name · date). Price joined on
Oct 25 because vendors raise prices (Michael). Other fields aren't tracked.

**When a vendor changes a price:** Supplies tab → **Edit** the supply → **Price** → Save.
The change goes into its history with who and when, the estimated annual cost uses it
straight away, and every order created after it copies it as the line's price paid.
Orders already placed keep the price they were placed at; if the invoice differs, fix
that order's lines in Orders → **Edit** (price paid stays editable after receiving). A
vendor-wide increase means editing each of that vendor's supplies — there is no bulk
price change yet.

**Estimated annual cost** (Oct 25) — the one cost figure possible before counts and orders
exist: **planning daily usage × 250 working days × price**, per supply, shown as a column
on the Supplies tab and in the CSV (to the cent), with the total for the active supplies
the filters show under the table (and how many lack a usage or price, so aren't counted —
never treated as 0). The formula is `estimatedAnnualCost` in `utils/supplyMath.ts`, the pure
module the phase 5 arithmetic joins; 250 (`WORKING_DAYS_PER_YEAR`: 52 five-day weeks less
about ten holidays) stands in until the site's working days are a setting. Real spend
comes from orders (phase 4, below).

## Weekly count, orders and receiving (phase 4, migration 032)

These rows are the record the section's accountability and metrics rest on, so **nothing
is ever silently removed**: a count is locked once the next one starts (and every change
before that is in the change log), an order that won't arrive is
closed with a reason (never deleted), and a supply or vendor that has been counted or
ordered can only be deactivated.

**The weekly count** (Count tab). Due on the **site's count day** — Monday unless a
Supervisor changes it (below). There is **no Start button**: the tab
opens on "This week's count" with its due day and every active supply, and the first number entered
starts the count (`startCount`, called by `saveCountLine`). Opening it saves nothing. A week has one
count. Numbers save on their own (Team Setup standard).

**The page** is one box per supply: the name, the box, the unit, and "Low, 13 cases (52 roll) to order"
once it's at or below min. Nothing else is shown to compare with, and a number far from expected is
taken like any other. What was **expected** is still worked out and kept on the line — last count +
deliveries since − planning usage × working days between, never below 0, blank with no earlier count or
no usage — for Past counts, where a supervisor sees what was far off. The cost: a mistyped number isn't
pointed out while counting. The day a supply was *first* counted against the due day
(`supply_count_lines.first_counted_on`, migration 034; a later correction doesn't move it) decides late.

**In any order.** "Left to count" lists the vendors with something left, by name, each with "3 of 15";
finished ones fold into "✓ 4 vendors counted". A vendor opens on its own screen with all its supplies,
can be left half done, and **All vendors** goes back. For an area that mixes vendors, **Find a supply**
searches every supply and vendor name and its boxes are right there in the results. All of it is worked
out in the page from the count's lines (`CountTab.vue`).

**The count in progress follows the supplies** (Michael, Oct 25 — a count started with one
supply kept showing one after two more were added). `syncOpenCount`
(`server/utils/supplyCounts.ts`), in the same transaction as the change:

- A supply **added or reactivated** while a count is in progress gets a line (nothing expected
  of a new supply — no earlier count).
- One **deactivated** before it's counted comes off, so it can't hold the count open; a
  counted line always stays.
- **Deleting** a supply whose only use is an uncounted line on the count in progress is
  allowed — that line holds nothing and goes with it (`releaseFromOpenCount`); any other
  count or order still refuses the delete.
- A **complete** count is never changed: a supply added after it waits for the next count.
- Each change is in the change log ("Added "X" to the count due …", "Took "X" off …"), and
  the count then completes itself if that left nothing to do. Opening this week's count also
  runs it.

**No Finish step** (Michael removed the "Finish the count" card, Oct 25). A count is
**complete** the moment every supply is counted; the save that does it records when and by whom, and the
tab becomes "This week's count is done" with the vendors to order from, how each is ordered, the
amount, and a button to To order. It **stays correctable until the next count
starts** (Correct a number), which locks it; clearing a number makes it not complete again. Every save,
completion and un-completion is in the change log. No late reason is asked for any more (older counts
keep theirs). **Past counts** opens the list (completed when, by whom, on time or late, how many were far
off); each opens read-only, with each line's counted-on date.

**Corrected after the due day** (Michael, Jan 2, 2027: nobody should be able to enter made-up numbers to
be on time and put the real ones in the next day without it showing). Every change to a number once
given, clearing it included, is kept in `supply_count_changes` (migration 053) with the old number, the
new one, who, when, and whether it was "counted again". Past counts says "12 corrected after the due
day" on the count, and opening it lists them first; this week's count says it under the count. Only
changes made after the last day the count was on time (`countOnTimeUntil`) are shown, and not those
made the day the supply was itself first counted, so a typo fixed on the spot isn't one (`lateChanges`
in `server/utils/supplyCounts.ts`). On time stays on time. Everyone who can open the Count tab sees it.
Changes from before migration 053, and those made by the due day, are only in the change log.

**A count left unfinished** (Jan 2027; until then it kept the next one from starting). On the next count
day this week's count takes its place (`isCountOver` in `utils/supplyMath.ts`, `countWeek` in
`server/utils/supplyCounts.ts`, the one place that says which count is this week's). The old one stays as
it was, "100 of 104": its numbers stand, it takes no new ones once the new count has its first number,
and it can't be filled in later. The tab says "Last week's count ended with 4 supplies not counted", and the calendar, Reports
and Past counts say **not finished**. In the table, `finished_on` empty means it was never completed;
`finished_at` only says it is no longer under way, and is set when the next count starts, because
`supply_counts_one_open` (migration 032) allows a site one row without it.

**The count day** (Supplies → Settings). **Supervisors and Super Admins** pick it; the coordinator sees it
read-only (`PUT /api/supply-settings` is `requireSupervisor`). Stored on the site
(`sites.supply_count_weekday`, migration 034). A new day starts with **its next date on
the calendar** (`sites.supply_count_day_from`): until then, the count due is that date, so
changing the day never makes a count late after the fact — and a count already started
keeps its due date. The date arithmetic is `countDueDate` in `utils/supplyMath.ts`.

**Orders** (Orders tab). One vendor per order: ordered-on date (today or earlier), optional
PO number and notes, and lines for that vendor's active supplies. **New order** (Oct 25):
pick the vendor, then add supplies **one at a time** from that vendor's list (a dropdown of
only its active supplies not yet on the order, with min / max / MoQ and what is already on the
way shown) — so a site with hundreds of supplies never scrolls through them all. There
is **no price box**: each line takes the supply's **current price** as the **price paid**
(`createOrder`; editable later in Edit, even after it arrives, to match the invoice; a
supply with no price makes an unpriced line, flagged on the order). The **confirmed ETA**
(Michael's wording, Oct 25; the column is still `confirmed_arrival`) can be added when the
order is placed or later; **every change to it is kept** and shown on the order ("ETA:
confirmed Wed Oct 28 · moved to Fri Oct 30"). An open order past its ETA (or, with none, the vendor's planning lead time) is **overdue**
(red, listed first); one with no ETA says "ETA not confirmed" (amber).

**Receiving.** "Receive" records what arrived and the day it came, line by line (prefilled
with what's still due; **All of it** and **Clear all** fill and empty the boxes). A **partial delivery leaves the rest open** ("partly received");
more than ordered is accepted. When every line has arrived in full the order is received,
dated by the delivery that completed it. **Close** writes off what hasn't arrived — a
cancelled order, or a vendor that can't supply the rest — with a required reason; it stays
on record and is locked. Received and closed orders from the last year are listed below
the open ones (a received order arriving after its confirmed date is marked late).

The rules live in `server/utils/supplyCounts.ts` and `server/utils/supplyOrders.ts`; the
arithmetic (due date, working days, expected, the 10% rule) in `utils/supplyMath.ts`,
shared with the page.

## Packaging and To order — the count builds the week's orders (migrations 042–043)

Michael, Oct 25: "doing the weekly counts will also be creating this week's orders if we
hit the min for any supply … after the coordinator completes the counts, they just need to
go to the order tab". Some supplies are bought by the case or the pallet, so packaging came
first.

**Packaging** (migration 042; the supply window's "Packaging and ordering" box). The
**UofM stays what a supply is counted in** — min, max, daily usage, price, every count and
order line, the projections and Reports are all in it, unchanged. Above it:

| Field | Meaning |
|---|---|
| 1 case = N UofM | `case_pack` (031's field, relabelled "case size" in the log) — for counting in packs |
| 1 pallet = N cases | `pallet_cases`, a whole number; the window shows the pallet in the UofM — for counting in packs |
| Vendor sells it by | `order_unit`: the supply's own UofM (stored `uom`, the default — every existing supply) or **any unit on the site's UofM list** (Michael, Oct 25: "the same offered in the Unit of measure"), so Settings' UofM list feeds both dropdowns. Checked by `checkSupplyOptions` and spelled as the list spells it; picking the supply's own UofM (or changing the UofM to the selling unit) stores `uom` (`settlePackaging`) |
| 1 \<unit\> = N UofM | `order_unit_size`, asked for whenever it's sold by another unit ("1 carton = 24 roll"); picking case or pallet fills it from the sizes above. Required then (`settlePackaging` + CHECK `supplies_order_unit_size`) |
| MoQ | in the selling unit ("1 case"); switching the unit in the window converts it when both sizes are known (up to a whole unit). Existing supplies sell by their UofM, so their MoQ means what it did |

A UofM choice used only as a selling unit counts as **in use** in Settings (can't be
removed), and **renaming** it renames it on those supplies too (`supplyOptions.ts`, the
`also` column). The Setup list shows "MoQ 1 case" and a Packaging column ("4 roll / case ·
50 cases / pallet · sold by the case (4 roll)"); the CSV has Sold by, UofM per sold-by
unit, MoQ (in sold-by unit), UofM per case and Cases per pallet.

**What the count suggests** (`suggestOrder`, `utils/supplyMath.ts`; Michael's rules; what can be added before its min is [above](#the-min-and-max-jan-2-2027)):

- Only a supply **counted at or below its min**, and only if **count + what's already on
  order** (open orders, not received, not closed — overdue ones too) is still at or below
  min (Michael chose "subtract what's on order", Oct 25, so a late truck isn't ordered twice).
- Order back up to **max − (count + on order)**, in **whole selling units, as many as fit
  under max**; but **at least one** unit and **at least the MoQ** — those two may go over
  max (Michael: "or even over if the MoQ exceeds that amount"). Examples: stretch wrap,
  rolls, 4 per case, sold by the case, min 24 / max 72, counted 20 → 13 cases (52 roll);
  boxes, 1,000 a pallet, need 1,350 → 1 pallet; need 17 of a 40-a-pallet supply → 1 pallet.

**How it happens** (`server/utils/supplySuggestions.ts`, `supply_order_suggestions`,
migration 043; one row per supply). Each count save with a new amount runs
`suggestFromCount` in the same transaction:

- At or below min → it goes on **To order** (logged: "To order: 13 cases (52 roll) of
  Stretch wrap 18 in from Uline (counted 20, min 24, max 72)"); the count line says
  **Low, 13 cases (52 roll) to order**, and the finished count lists the vendors to order from.
- A **correction** re-works a line nobody touched (or takes it off when it's no longer
  needed, logged with why). A quantity **changed by hand is kept** (Michael's choice) —
  only its basis moves; if the corrected count is back above min it stays, flagged "The
  count is now above min — check it's still needed". A line **taken off** by hand stays off
  for that count.
- A **newer count** replaces what an older count left there, whatever was done to it.
- Counts entered before 043 suggest nothing until their number is saved again.

**The Orders tab's To order section** (top of the tab, one card per vendor, with its How
to order and website): supply, counted, min / max, on order, **suggested**, and an
**Order** box in the selling unit ("16 cases", "= 64 roll" under it) that saves on its own
(Team Setup standard; whole cases or pallets only). A change is logged with the suggestion
it replaces ("Changed To order for Stretch wrap 18 in (Uline) from 14 cases (56 roll) to 10
cases (40 roll) — the count suggested 14 cases (56 roll)") and the line is marked
**Changed by …**; setting it back to the suggestion clears that. **Take off** moves
a line under the card ("Taken off: … (put back)"), logged both ways. An estimated total uses
current prices. The vendor's account number, notes and, when they're ordered from by email, address
stand on the card, where they're needed while ordering. **Order placed** (optional expected delivery and PO #) turns the vendor's lines into an
ordinary order dated today (`createOrder`, each line at the supply's current price, logged
"Placed an order with Uline (PO 77) on … from To order: …") and clears the vendor's To
order; the vendor then stands under **Ordered this week**, and ETA, receiving and closing work as above. An order placed by hand with **New
order** takes its supplies off To order too ("… on this Grainger order instead"), so nothing
is ordered twice. Inactive supplies don't show; an inactive vendor can't be placed.

**Count in cases.** A supply with a case size has **Count in cases** under its name: pallets (if it has a pallet size) × the pallet in the UofM, cases × the case, plus
loose — "= 1,450 box" — and **Use** puts the total in the box and saves it (`packsTotal`).

## Change log (migration 034)

Michael asked (Oct 25) for a change log of all Supplies activity, like the rest of the
app's. **Supplies → Change log** tab — **Supervisors and Super Admins only**: the tab is
hidden from the coordinator and `GET /api/supply-log` refuses them (it's the supervisors'
view of the coordinator's work). Newest first, 25 a page, filtered by area (Counts,
Orders, Requests, Supplies, Vendors, Settings); read-only, with no API to edit or delete an entry.

`supply_log` keeps one row per action — the site, who (id and name, so a removed account
can't blur it), when, area, action (Added / Changed / Deleted / Completed / Received /
Closed) and a plain sentence written at the time, e.g. *Edited supply "Bubble wrap 12in":
min 10 → 12, price $0.41 → $0.45* or *Recorded a delivery on Wed, Oct 28 for the Uline
order of Mon, Oct 26 (PO 4411): Bubble wrap 12in 10 roll — the rest stays open*. Logged:
vendors and supplies (added, every field changed old → new, deactivated / reactivated,
deleted), the UofM and Category lists (added, renamed — with how many supplies followed —
removed), the count day, counts (started, each line counted / changed / cleared, notes,
completed on time or late, no longer complete), and orders (placed with lines and total,
edited — PO, notes, ETA, quantities, prices paid — deliveries, closed with the reason). A
save that changes nothing logs nothing.

Every entry is written by `logSupplyActivity` (`server/utils/supplyLog.ts`, which also
holds the sentence builders) **inside the transaction that makes the change**, so an
action and its entry can't come apart; `created_at` is the clock time, so a save and the
completion it causes list in order. The per-supply history in the edit window
(`supply_changes`) stays as it was — it's what the price-increase metric reads.

## What exists now

| Piece | Where |
|---|---|
| Migrations | `054-order-line-not-coming.sql` (`supply_order_lines.not_coming_qty`), `053-supply-count-changes.sql` (`supply_count_changes`), `052-own-min-max.sql` (`supplies.own_min_max`, `supply_order_suggestions.early`), `046-supply-battery.sql` (`sites.supply_weeks_per_bar`), `045-supply-corrections.sql` (above), `039-supply-work-days.sql` (`sites.supply_work_days`), `040-purchase-requests.sql` (`purchase_requests`; the change log learns area `request` and actions `order` / `decline`), `041-vendor-order-method.sql` (`supply_vendors.order_method`, the `order_method` list kind, `sites.supply_option_kinds_seeded`), `042-supply-packaging.sql` (`supplies.pallet_cases`, `supplies.order_unit`, `supplies.order_unit_size`), `043-order-suggestions.sql` (`supply_order_suggestions` — To order), `044-request-for-whom.sql` (`purchase_requests.requested_for`), and before them `029-sites.sql`, `030-supplies-coordinator-role.sql`, `031-supplies.sql` (`supply_vendors`, `supplies`, `supply_changes`), `032-supply-counts-orders.sql` (`supply_counts`, `supply_count_lines`, `supply_orders`, `supply_order_lines`, `supply_receipts`, `supply_order_date_changes`), `033-supply-options.sql` (`supply_options`, `sites.supply_options_seeded`), `034-supply-log-count-day.sql` (`supply_log`, `sites.supply_count_weekday` / `supply_count_day_from`, `supply_count_lines.first_counted_on`) |
| Sites API (Super Admin) | `server/api/sites/` — list, create, rename, delete (only with no teams and no supplies data); names checked by `server/utils/siteName.ts` |
| Team → site | `PUT /api/teams/:id` with `site_id` (a site id, or `null` to take the team out) |
| Supplies API (`requireSupplies`, by site) | `GET /api/supplies/site`; `/api/supply-vendors` (GET, POST, PUT `:id`, DELETE `:id`); `/api/supplies` (GET, POST, PUT `:id`, DELETE `:id`, GET `:id/changes`). Field rules, reads and the history writer: `server/utils/supplies.ts`. `/api/supply-counts` (GET the list, this week's due date and which count is this week's; GET `this-week` — its lines, or the empty sheet before the first number; GET `:id` a past one; PUT `due/:due/:supplyId` — saves one supply, starting the week's count if it's the first, and returns the line and whether the count is now complete) → `server/utils/supplyCounts.ts`; `/api/supply-settings` (GET the count day; PUT it — `requireSupervisor`) → `supplyCounts.ts`; `/api/supply-log` (GET, `requireSupervisor`) → written by `server/utils/supplyLog.ts`; `/api/supply-orders` (GET, POST, PUT `:id`, POST `:id/receive`, POST `:id/close`) → `server/utils/supplyOrders.ts`; `/api/supply-options` (GET both lists with use counts, POST `{kind, name}`, PUT `:id` rename, DELETE `:id`) → `server/utils/supplyOptions.ts`; `GET /api/supply-outlook` (every supply's status, open orders) → `server/utils/supplyOutlook.ts`; `GET /api/supply-calendar?month=` → `supplyCalendar.ts`; `GET /api/supplies/:id/outlook` (a supply's page) → `supplyDetail.ts`; `GET /api/supply-reports?year=` → `supplyReports.ts`; `/api/supply-requests` (GET the site's — `requireSupplies`; POST — `requireTeamLead`; `?all=1` for every closed one; GET `mine`; PUT `:id` — `expected_on`, once ordered; POST `:id/order`, `:id/receive`, `:id/decline`) → `supplyRequests.ts`; `/api/supply-order-suggestions` (GET To order, the week, what can't wait for the next count, orders that come too late and what each open order is needed for first; POST `supply_ids` — put those on To order; PUT `:id` — `qty` or `dismissed`; POST `place` — `vendor_id`, `po_number`) → `supplySuggestions.ts`, which the count save calls (`suggestFromCount`); `GET /api/supply-order-week` (the week in one line) → `supplyWeek.ts` |
| Page | `pages/supplies/index.vue`: the five tabs, Settings and Request a purchase in the header. In `components/supplies/`: `OverviewTab` (`MonthGrid`); `CountTab` (`CountLine`, `PastCounts`); `OrdersTab` (`TooLate`, `ToOrder`, `OrderList`, `OrderWindow`, `NewOrderWindow`, `ReceiveWindow`, `SellingQty`, `RequestsTab`); `StockTab` (Stock, Setup, Vendors); `ReportsTab` (`LogTab`); `SettingsWindow`, `RequestFormWindow`. Shared data and types: `composables/useSupplyData.ts`; wording `utils/supplyFormat.ts` and `utils/supplyStatus.ts`; calendar entries `utils/supplyCalendarEvents.ts`. `pages/supplies/[id].vue`: one supply (`SupplyChart`, `MinMaxWindow`). `pages/purchase-requests.vue`: Team Leads (`IncomingCalendar`) |
| Arithmetic | `utils/supplyMath.ts` — the site's working days, annual cost, the count's due date, expected / on hand, the 10% rule, lead times, the projection, the status rules, usage the counts show, the level history, date labels, packaging (`orderUnitSize`, `orderQtyText`, `packsTotal`) and what To order suggests (`suggestOrder`, `suggestEarly`), the suggested min and max (`suggestedMinMax`, `minTooLowAdvice`) |
| Dropdown defaults | `utils/supplyOptions.ts` — the UofM, Category and How to order lists a site starts with, and each list's label and length limit |
| Sites | `components/users/SitesSection.vue` (mounted by `TeamsTab.vue`), the Site column in `TeamsTab.vue` |
| Role | `utils/roles.ts` (`supplies_coordinator`, `canUseSupplies`, `homePath`), `server/utils/authorize.ts` (`requireSupplies`, `getSiteFilter`, `getWriteSiteId`, the team-helper refusal) |

---

## Calendar, status and chart (phase 5, migration 039)

Every table is keyed by `site_id`, read through `getSiteFilter` and written through
`getWriteSiteId`. Every row records the account that made it, so a count a supervisor
covered shows their name. All of the arithmetic lives in **one pure module**,
`utils/supplyMath.ts`, shared by the server and the page — this repo's recurring failure
is one rule written twice ([CONTEXT.md](./CONTEXT.md)). `server/utils/supplyOutlook.ts`
gathers the rows; every screen below reads the same outlook.

**The rules.**

- **Working days** are the site's own (Supplies → Settings, Supervisors; Monday–Friday
  until changed; `sites.supply_work_days`, migration 039). Usage happens on those days
  only — in what a count should find, on hand now, projections, order-by dates, vendor
  lead times and the annual-cost estimate (52 weeks × the days, less 10 holidays).
- **On hand now** = the latest counted amount, then day by day what arrived less the planning
  usage, never below 0 on any day (`expectedOnHand`).
  A supply never counted, or with no daily usage, can't be projected: it shows as "Not
  counted yet" / "No daily usage" and is left out of the run-out arithmetic.
- **What's coming**: each open order's not-yet-received quantity lands on the vendor's
  **confirmed ETA**, or — no ETA yet — on the order date + the vendor's planning lead time
  (shown dashed, "not confirmed yet"). A delivery whose date has passed is **overdue** and
  is **not counted on**: it isn't here and has no date.
- **Projection** (`projectSupply`), day by day for 120 days: deliveries land in the
  morning, usage comes off on working days, never below 0. A second line assumes nothing
  on order arrives. **Below min** and **runs out** are the first days below the min and
  at 0.
- **Planning lead time** (`planningLeadTime`): the number typed for the vendor, used until
  someone changes it (Michael, Jan 1, 2027, because some vendors' lead times move around; until
  then three received orders overruled it). One number per vendor, for everything it sells: in
  Setup → Vendors, or **Edit** on any of its supplies' pages. Left empty, it's the **slowest** of
  the vendor's last three received orders (placed → received, business days) — the slowest, not
  the average, because running out is the expensive mistake; with neither, 5 days (shown as a
  guess). A typed number faster than the last three deliveries isn't corrected, so the supply's
  page says what those took.
- **Order by**: the day on hand + on order comes down to min; or, when the min is too low to
  warn in time, the last day an order would still land before it runs out.
- **Status** (`assessSupply`), most urgent first:
  - **Out now / Out <day>** (critical) — it's out, or runs out, even with what's on order,
    before an order placed today could land.
  - **Order now** — on hand + on order is at or below min: the same rule as To order.
  - **On the way** — at or below min, or tight without the delivery, but what's on order covers it.
  - **Reaches min <day>** — within the next 7 days.
  - **OK**.
- **Usage the counts show** (`usageSeen`): over up to the last three count-to-count
  periods, (earlier count + received in between − later count) ÷ working days. More than
  10% from the planning number says so on the supply's page ("update the planning
  number?"); the app never changes it by itself.
- **Suggested order quantity** (max − level when it
  would land) is in the old plan but not in the picked designs, so it isn't built.

**Calendar** (the first tab, and where the coordinator lands; the picked "calendar A with
B's panels"; now the Overview, `components/supplies/OverviewTab.vue`, `GET /api/supply-calendar?month=`; the tiles changed in December 2026, see the top of this file):
- On top, the week in one line, opening To order ([Orders](#orders-jan-2-2027)).
- Four tiles, each opening the tab where that work is done: weekly count (Count), needs attention
  (Stock, those supplies on top; filters left on there are cleared, `?all=1`), deliveries (On the
  way, late first), requests (Requests, with how many are past the day they were needed).
- A month grid, Monday–Sunday, days the site doesn't work shaded, in three looks and no color key,
  because every entry says what it is: **plain text is done** (count done, orders placed, received),
  **an outline is to come** (count due, delivery expected — dashed when the vendor hasn't confirmed
  — request needed), **a fill is late**: orange for a count done late, not started or **missed** (a
  past week with no count, from the site's first count on), red for a delivery or a request past its
  day. Every entry opens its details (who, when, what was found, lines, totals), with a link to the
  count, Orders or Requests. The Team Leads' calendar draws through the same grid and looks.
- Nothing below it. Until Dec 28, 2026 Needs attention, Coming in and Purchase requests were listed
  there, each a copy of the top of Stock, On the way and Requests; Michael had them removed.

**A supply's page** (`/supplies/<id>`, the picked "chart A"; `pages/supplies/[id].vue`,
`components/supplies/SupplyChart.vue`, `GET /api/supplies/:id/outlook`): vendor, selling unit and
part numbers under the name; a notice when the min is too low or the counts disagree with the daily
usage; five facts (on hand and when it was counted, on order, runs out and when to order by, used a
day, from ordering to delivery; min and max too when there's no chart to show them; the description if it has one); **Edit**, for the min, max, daily usage and the vendor's days from ordering to delivery;
the chart (1 / 2 / 3 months; solid where it comes from counts and
deliveries, dashed projected, dotted grey without the delivery, the last week of use in red, the min dashed, count dots,
today, order-by and run-out markers; hover or tap any day for its number); and
a history table — counts with what was expected and the usage since the count before,
deliveries against the ETA, orders, ETA moves.

**Supplies tab** — **Stock** (the default), Setup and Vendors. Stock is the list Michael picked on
Dec 26, 2026 from five mock-ups: a battery, on hand, min, coming, how many days it lasts;
lowest stock first, filter by vendor and status, each name opens the supply.
- **The battery is time, not amount.** Four bars, each so many weeks of what's on hand:
  1 week until a Supervisor picks another in Supplies → Settings (half a week to 4;
  `sites.supply_weeks_per_bar`, migration 046), so a full battery is his month of stock. A week
  is the days the site works. A bar stays lit until its last day is used
  (`batteryBars`), so only a supply that's out is empty.
- **Its color is the level too** (`batteryOf` in `utils/supplyStatus.ts`): 3 or 4 bars green, 2 orange, 1
  or none red (`LOW_BARS`). It shows what is on site, so a manager can trust it at a glance; an order
  counts once it's delivered (Michael, Dec 28, 2026). Until then the color was the status, which counts
  orders, so a supply with one bar and an order placed was green.
- **What to do is in words**, under Coming: "Order now" when it's needed and nothing is on the way,
  "Runs out first" when there's nothing left before the order's day. Hovering over the battery says
  how long it lasts, whether an order is in and when it's due, expected or how late. A supply at or
  below its min can be green: it still lasts more than two bars.
- **Lowest stock first.** Needs attention on the Overview opens it sorted "To order first" instead, so
  the supplies it counted are on top (`?all=1`).
- **Lasts** counts what's here only (`lastsDays`). The supply's own page and the Overview say
  when it runs out with what's on order counted.

- **On hand reads in whole units**, rounded down (`onHandText`): between counts it's an estimate.
  It keeps its fraction when that's what was counted, or when rounding would contradict the status
  (0 when it isn't out, the min when it's still above). Only the wording rounds, never the math.

**Reports tab** (`components/supplies/ReportsTab.vue`, `server/utils/supplyReports.ts`,
`GET /api/supply-reports?year=`) — the four approved essentials, month by month:
1. **Ran out or nearly** — working days each supply spent at zero, or with less than a week of use
   on the shelf (the usage in force that day),
   from its estimated level day by day (`levelHistory`: counts, deliveries, planning
   usage), naming the supplies. Supplies without a daily usage count only when a count
   found them at zero.
2. **Weekly counts on time** — "4 of 6 on time this year"; each month's counts due, on
   time, late (with how many lines were counted after the due day), not finished and missed.
3. **Deliveries on time, by vendor** — orders received in full against the confirmed ETA
   (the last one, and the first, before any moves), how many had the ETA moved, and how
   many came with no ETA ever given; by vendor for the year and by month.
4. **Spend** — what arrived × the price paid, by vendor and by category, month by month,
   with the year's price increases (`supply_changes`, field price) and a note of any
   delivery without a price.

**In the side menu** it is its name only. A live status there was tried on the old Home card and
removed at Michael's request (Oct 25): the calendar's tiles carry that.

## Purchase requests (phase 6, migration 040)

Supervisors and Team Leads ask the site's Supplies Coordinator to buy something
(`purchase_requests`; `server/utils/supplyRequests.ts`). The form is the approved one:
what's needed, a link to the product (optional; must be a web address — `https://` is
added if missing), quantity, price each (optional), needed-by date (not in the past),
**who it's for** and what it's for, with "Goes to <the site's coordinator>" and "Requested
by <name> · <role> · <team>".

**Who is it for** (migration 044, `purchase_requests.requested_for`; Michael asked, Oct 25
— "so the coordinator knows who to give it to after"). Required, up to 120 characters,
filled in with the requester's own name to start. Shown as **For** on the Purchase
requests tab (open and closed), the team lead's "Your requests", the calendars' request
entries, and in the **Mark received** window ("It's for Sam Lee — hand it to them") and its
toast; the change log has it on the request and on receipt. Requests made before 044 show
"—".

**The day it was asked** (`asked_on`) is the request's creation time **in its team's time
zone** (`supplyRequests.ts` `ASKED_ON`). It was `created_at::date` — UTC — so a request made
after 7 pm Central read as the next day and couldn't be marked ordered that evening ("It
can't have been ordered before it was asked for"); found while testing on Oct 25, fixed.
The lists and the calendar's "waiting" use it too.

- **Team Leads** get **Purchase requests** in the side menu → `/purchase-requests`: the form
  and their own requests with where each is (Submitted, Ordered with the due date,
  Received, or Declined with the reason). They still can't open Supplies Management.
- **What's coming in** (Michael asked, Oct 25) — below their requests, a read-only month
  calendar of the site's deliveries due on their ETA (dashed when the vendor hasn't
  confirmed), overdue and received, and purchase requests on the day they're due or came
  in; each entry opens what's in it (supplies and quantities). No weekly counts, orders
  placed, prices or stock levels — those stay with the coordinator and supervisors.
  `GET /api/supply-incoming?month=` (`requireTeamLead`; `incomingMonth` in
  `server/utils/supplyCalendar.ts`), `components/supplies/IncomingCalendar.vue`. It and the
  Calendar tab draw through the same `MonthGrid.vue` and entry builders
  (`utils/supplyCalendarEvents.ts`), so a delivery looks the same on both.
- **Supervisors** ask from the **Request a purchase** button in the Supplies page header
  (the coordinator doesn't see it — they don't ask themself); `/purchase-requests` works
  for them too.
- **The coordinator** (or a supervisor covering) works them on the **Purchase requests**
  view in Orders: **To buy**, then **Ordered**, each by needed-by date ("in 5 days", red when past),
  who asked and when, how long each has waited; **Mark ordered** (the day, and the date
  it's due if known, which can be added or changed later), **Mark received**, **Decline** (a
  reason the requester sees), which for one already ordered is **Cancel it** and reads
  "Canceled" (stored as declined with an order date); and those closed in the last 30 days ("11
  days from ask to arrival", or the reason), the older ones behind a button.
- Open requests show on the calendar on their needed-by date, in the Purchase requests
  panel and tile. Every step is in the change log (area "Requests"). Never deleted.
- Access: filing is `requireTeamLead` (Team Leads, Supervisors, Super Admins; the
  coordinator and kiosk can't); the list and the actions are `requireSupplies`; your own
  list is `GET /api/supply-requests/mine`. Site-wide like the rest of Supplies; the
  requester's team is kept for the record.

---

## Verifying a change here

See [TESTING.md](./TESTING.md). The fixtures for this section:
`supplies@example.com` / `testpass123` (Supplies Coordinator, Default Team), and on the
dev database Default Team is in site **Main DC**, Site B in **Site B DC**. Phases 5–6
(Oct 25): 37 pure-math checks (working-day stepping, lead times, the projection with and
without a delivery, every status, usage seen, the level history against expectedOnHand),
87 API probes on a dev copy seeded with nine supplies, five weekly counts (one late, one
week missed), received / open / overdue / unconfirmed orders and a price increase — every
supply's status and dates checked against hand-worked numbers, the calendar's month, a
supply's page, the four reports, working days, the whole request flow, and team lead /
coordinator / Site B refused what they shouldn't reach — and 65 browser checks
(calendar tiles, cells, details and links, panels, month navigation, supply page and
chart hover, status list, requests, reports, settings, home cards, the Team Lead page,
no page-wide scroll at phone width). Migration 040's guarded fix was seen replacing the
first version of its rule on a copy of dev. The Oct 25
second batch (count day, self-completing counts, On time badges, change log, the new-order
picker, ETA): 58 API probes on a dev copy (completion / un-completion / lock, the day change
and its first due date, the log sentence for every action, coordinator and Site B refused
the log and the day) and 31 browser checks. Phase 4: 18
pure-math checks (due dates, working days across a month and DST, expected, the 10% rule),
47 API probes on a dev copy (a count end to end — late reason, lock, one per week — the
expected amounts checked against hand-worked numbers through the API, orders with the
date history, partial then full delivery, close, overdue, the delete guards, Site B and
team-lead isolation) and 18 browser checks of both tabs. Phases 1–2
were checked on a copy of the dev database: 56 API probes (every role against sites,
the coordinator refused team data, Site B seeing only its own site, role changes
applying on the next click), 26 browser checks of the new screens and redirects, the
display board's sign-in unchanged, the smoke test, and both migrations applied twice on
an empty Postgres. Phase 3 the same way: 43 API probes (every field rule, the history
recording exactly the real changes in order with who made them, vendor and site deletes
refused while they hold data, Site B unable to read, change or point at Main DC's
vendors and supplies), 20 browser checks of both tabs (add through the windows, inline
save, a refused max with Undo, the history in the edit window, Deactivate instead, the
home card for supervisors only), the smoke test, and migration 031's constraints
exercised on an empty Postgres.

---

**Last Updated**: December 28, 2026

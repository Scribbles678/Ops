# Project Context: Operations Hub (scheduling-app-v2)

The name people see is in `utils/appName.ts` (until Jan 2027: Operations Scheduling Tool). The server,
database and Kubernetes names keep `scheduling`.

## Overview

A distribution center scheduling application for managing employee work assignments across shifts, job functions, and time slots. Multi-tenant system with team-based data isolation and role-based access control. Deployed self-hosted (Docker / Rancher-Kubernetes) with no third-party service dependencies.

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | Nuxt 4 (SPA mode, SSR disabled) on Node 24, the image's version. Nuxt 4.6 and up ask for Node 22.22.3 or 24.15 and newer: an older Node 22 still ran `npm run dev` in Jan 2027, with a warning that it's unsupported |
| Frontend | Vue 3 with composables for state management |
| Styling | Tailwind CSS |
| Server | Nitro (file-based API routes with method suffixes) |
| Database | PostgreSQL 16 (direct `pg` library, no ORM) |
| Auth | JWT (HttpOnly cookies; sessions slide — 8 h idle, 30 d for display/kiosk accounts; the account is re-read from the DB on every API call), bcryptjs passwords |
| Email | Nodemailer (SMTP) for password resets (optional) |
| Excel | No library. Downloads are CSV (`utils/csv.ts`), and the error log is read by `utils/errorLog.ts` |
| Deployment | Docker Compose / Rancher (Kubernetes) / Netlify |

---

## Directory Structure

```
scheduling-app-v2/
├── app.vue                    # Root component (renders <NuxtPage />)
├── nuxt.config.ts             # Nuxt config (SSR off, Tailwind, runtime config)
├── pages/
│   ├── index.vue              # Home: only a background, which each person picks (Jan 2027) from
│   │                          #   their name in components/SideMenu.vue (components/home/)
│   ├── login.vue              # Email/password login
│   ├── reset-password.vue     # Two-step password reset (request + token)
│   ├── training.vue           # REDIRECT only → /details?tab=employees (the matrix moved
│   │                          #   into Team Setup, Sep 2026; kept so bookmarks work)
│   ├── details.vue            # "Team Setup" (renamed from Details, Sep 2026). Tabs, each
│   │                          #   addressable as ?tab=: employees | training-matrix |
│   │                          #   job-functions | shifts | target-hours | request-rules. Jobs, Shifts and Daily
│   │                          #   hours goal are inline; Employees, Training Matrix and Request rules are in
│   │                          #   components/team/
│   ├── display.vue            # The iPad on the operations floor: today's schedule, read from a
│   │                          #   distance, refreshed every 2 min. Its logic: utils/board.ts
│   │                          #   (PTO-AND-REQUESTS.md, "The display board")
│   ├── account.vue            # My account: your details, role and password. Everyone; opened
│   │                          #   from your name at the bottom of the side menu
│   ├── users.vue              # Users: the accounts (Supervisors and up). A Super Admin also has
│   │                          #   the teams and sites, ?tab=teams. One user list and team list,
│   │                          #   loaded once and shared by both tabs (components/users/)
│   ├── settings.vue           # Only leads on, for old links: Settings was split in Jan 2027
│   │                          #   (?tab=rules → Team Setup, users / teams → /users, else /account)
│   ├── pto-calendar.vue       # PTO calendar (week/month views) + request approval workflow
│   ├── schedule/[date].vue    # View/Edit Schedule: one day's grid, hours by job, time off, swaps.
│   │                          #   View only accounts get the same page with nothing to press
│   ├── staffing-outlook.vue   # Staffing Outlook: the days ahead that can't meet the Staffing
│   │                          #   Targets, and who's off (STAFFING-OUTLOOK.md)
│   ├── employee-overview.vue  # Employee Overview: the read, four numbers, four tabs. Person,
│   │                          #   period and tab live in ?employee=&period=&tab=
│   ├── supplies/
│   │   ├── index.vue          # Supplies Management (Oct 2026, docs/SUPPLIES.md) — one SITE's
│   │   │                      #   supplies: tabs ?tab=calendar (default) | supplies | count |
│   │   │                      #   orders | vendors | requests | reports | log (components/supplies/;
│   │   │                      #   the Change log tab is Supervisors-only). Where a Supplies
│   │   │                      #   Coordinator lands and stays
│   │   └── [id].vue           # One supply: status, usage vs counts, lead times, run-out chart, history
│   ├── purchase-requests.vue  # Team Leads: ask the site's Supplies Coordinator to buy something,
│   │                          #   and follow their own requests (docs/SUPPLIES.md phase 6)
│   ├── schedule/
│   │   ├── [date].vue         # Schedule editor with 15-min grid, dashboards, KPI strip
│   │   └── tomorrow.vue       # Create Schedule: tabs Schedule | Targets | Required assignments
│   │                          #   (?tab=). Build and copy show the day first (?view=preview);
│   │                          #   nothing is saved until Save
│   └── admin/
│       └── business-rules.vue # Only leads to Create Schedule's Targets tab, for old links
│                              # NOTE: users.vue and cleanup.vue were DELETED. User
│                              #   management is the Users page (components/users/
│                              #   UsersTab.vue); the Database Cleanup feature was
│                              #   removed (migration 014).
├── plugins/
│   └── session.client.ts      # Any API 401 → "session ended" modal; reloads other tabs
│                              #   when someone else signs in/out or the team changes
├── error.vue                  # A page that isn't there, or a fault that stopped the whole page
├── components/
│   ├── SessionEndedModal.vue  # "Your session ended — sign in again" over the current page
│   ├── SideMenu.vue           # The menu beside every page (app.vue): the pages this account may
│   │                          #   open, the site and team with one list to change them, and the
│   │                          #   person's own lines; tells other tabs after a switch. Its pages
│   │                          #   and its speed: utils/sideMenu.ts. Names: utils/siteTeams.ts
│   ├── SignInCard.vue         # The frame of the sign-in and password pages
│   ├── create-schedule/       # Create Schedule's pieces: DayPreview + DayBars (the day before it's
│   │                          #   saved), DayFacts, TargetsTab, RequiredTab + RequiredForm
│   ├── account/RoleHelp.vue   # the ⓘ beside your own role on My account (utils/roleHelp.ts)
│   ├── users/                 # The Users page (pages/users.vue)
│   │   ├── UsersTab.vue       #   accounts: search, team filter, last signed in
│   │   ├── ExtraTeamsField.vue #  "More teams" in Add / Edit user (Super Admin only)
│   │   ├── ViewAccessField.vue #  View only: site, team and a tick per page, in the same windows
│   │   ├── RoleCompare.vue    #   the ⓘ beside the list's title: every role side by side
│   │   ├── TeamsTab.vue       #   create, rename, site, time zone, delete (empty teams only)
│   │   └── SitesSection.vue   #   sites (Oct 2026): add, rename, delete (no teams only);
│   │                          #   mounted at the top of TeamsTab
│   ├── team/
│   │   ├── RequestRules.vue          # Request rules tab of Team Setup (one Save, all or nothing;
│   │   │                             #   leaving with unsaved edits asks) + blocked dates
│   │   ├── TrainingMatrix.vue        # Training Matrix tab of Team Setup: per job and hour, how
│   │   │                             #   many trained people are on shift (regular shifts, no
│   │   │                             #   date), against the trained goal
│   │   │                             #   (job_functions.training_target). Its boxes save as you go (PUT /api/job-functions/:id)
│   │   ├── LeaveModal.vue            # Leave of absence for one person (Oct 2026): list, set,
│   │   │                             #   change, remove; shows what saving cancels first
│   │   │                             #   (POST /api/leaves/preview). See PTO-AND-REQUESTS.md
│   │   └── EmployeesTraining.vue     # Employees tab of Team Setup: one line per person (name,
│   │                                 #   shift, jobs trained on); Change opens the training ticks
│   │                                 #   and the shift, which save by themselves, plus Edit,
│   │                                 #   Leave and Delete. "Trained on" finds who can do a job.
│   │                                 #   Flushes pending auto-saves on unmount AND route-leave.
│   │                                 #   (components/details/*Tab.vue — five unused twins of
│   │                                 #    the inline editors — were DELETED at the same time.)
│   ├── supplies/                     # The Supplies page (docs/SUPPLIES.md; docs/UI-STANDARD.md)
│   │   ├── OverviewTab.vue           #   four numbers, the whole month, what needs attention
│   │   ├── CountTab.vue              #   the weekly count, phone first (CountLine, PastCounts);
│   │   │                             #   numbers kept on the device until saved; no Finish step
│   │   ├── OrdersTab.vue             #   ToOrder, OrderList (on the way / history), RequestsTab;
│   │   │                             #   windows: OrderWindow (change, correct a delivery, cancel),
│   │   │                             #   NewOrderWindow, ReceiveWindow; SellingQty (cases = rolls)
│   │   ├── StockTab.vue              #   StatusList (stock), SetupList + SupplyForm, VendorsTab +
│   │   │                             #   VendorForm; ListFilters
│   │   ├── SupplyChart.vue           #   one supply's chart; MinMaxWindow (pages/supplies/[id].vue)
│   │   ├── ReportsTab.vue            #   YearReports (the four metrics), LogTab (Supervisors)
│   │   ├── SettingsWindow.vue        #   count day, working and closed days, the dropdown lists
│   │   ├── RequestFormWindow.vue     #   "Request a purchase" (Supervisors, Team Leads)
│   │   ├── MonthGrid.vue             #   the month both calendars draw with; a list of days on a phone
│   │   ├── IncomingCalendar.vue      #   Team Leads' read-only "What's coming in" (purchase-requests)
│   │   └── LogTab.vue                #   the Supplies change log (Supervisors and Super Admins)
│   ├── employee/
│   │   │                             # Employee Overview (PTO-AND-REQUESTS.md)
│   │   ├── OverviewHeader.vue        #   who they are; EmployeePicker finds the next one
│   │   ├── SummaryTab, AttendanceTab, WorkTab, NotesTab
│   │   ├── AttendanceCalendar, TimeOffTaken, RequestList, JobsWorked, ErrorRate, NoteList
│   │   ├── PointWindow, CallInWindow, ErrorWindow, UploadErrors (the Excel error log)
│   │   └── QuickNotes.vue            #   one-press notes, hidden (SHOW_QUICK_ADD in NotesTab)
│   ├── schedule/
│   │   └── ShiftGroupedSchedule.vue  # Grouped by shift schedule view
│   └── schedule-requests/
│       ├── RequestFormModal.vue      # Submit PTO/leave-early/shift-swap request
│       └── RequestResultBanner.vue   # Shows auto-approval/rejection result
├── composables/
│   ├── useAuth.ts                 # JWT auth: login, logout, fetchCurrentUser, changePassword
│   ├── useHomeLook.ts             # Home's background, as this person chose it (kept on the account)
│   ├── useEmployees.ts            # Employee CRUD + training data management
│   ├── useJobFunctions.ts         # Job function CRUD + meter grouping helpers
│   ├── useSchedule.ts             # Shifts, assignments, daily targets, batch ops
│   ├── useLaborCalculations.ts    # Hours math, staffing status, time formatting
│   ├── useStaffingTargets.ts      # Loads the staffing targets (headcount per function per hour)
│   ├── usePreferredAssignments.ts # Employee-job function preferences/requirements (AM/PM aware)
│   ├── usePTO.ts                  # PTO record management
│   ├── useScheduleRequests.ts     # Unified PTO/leave-early/shift-swap request workflow
│   ├── useShiftSwaps.ts           # Shift swap management
│   ├── useTeam.ts                 # Team CRUD + super admin checks
│   ├── useTeamSettings.ts         # Per-team settings (request-rule limits)
│   ├── useTeamBlockedDates.ts     # Per-team blocked dates for request auto-rejection
│   ├── useSupplyData.ts           # The site's vendors + supplies lists, shared by the Supplies tabs
│   └── useScheduleBuilderV2.ts    # THE schedule builder — drives utils/scheduleEngineV2/
│                                 #   (the "V2" in the name is history: a V1 engine was
│                                 #    deleted Aug 2026, a period engine Sep 2026)
├── server/
│   ├── plugins/
│   │   └── bootstrap.ts          # On-boot self-setup: schema + migrations + first admin
│   ├── api/
│   │   ├── auth/              # login, logout, me (get: user + teams), switch-team, change-password,
│   │   │                      #   forgot/reset-password,
│   │   │                      #   reset-options (public: can this site email a reset link?)
│   │   ├── schedule/          # [date].get/delete, assignments CRUD, batch, copy, replace,
│   │   │                      #   recent-jobs (who did what lately, for the builder),
│   │   │                      #   export (coverage-preview was removed with the dated preview)
│   │   │                      #   calendar (the team's today, next working day, closed days).
│   │   │                      #   copy = GET, the rows a copy would have; saves nothing.
│   │   │                      #   Trims via ptoDisplay.subtractPto; leaves swapped people
│   │   │                      #   off by name; reports source_empty when there's nothing.
│   │   ├── employees/         # CRUD + training endpoints + [id]/overview
│   │   ├── job-functions/     # CRUD
│   │   ├── shifts/            # CRUD
│   │   ├── staffing-targets/  # GET (by team), POST (bulk upsert)
│   │   ├── daily-targets/     # Get by date, upsert
│   │   ├── target-hours/      # Get/save default target hours
│   │   ├── preferred-assignments/ # CRUD
│   │   ├── pto/               # Get by date, create, edit in place, delete, availability.
│   │   │                      #   Writes refuse time off the person already has
│   │   │                      #   (utils/timeOff.ts); a call-in replaces it
│   │   ├── pto-calendar/      # Aggregated calendar view (PTO + approved/pending requests)
│   │   ├── schedule-requests/ # Unified request CRUD, auto-approval engine, preview (dry run),
│   │   │                      #   lookup (kiosk "check my requests" by UPI — team-scoped,
│   │   │                      #   rate-limited 20/min)
│   │   ├── performance/       # errors/ + notes/ CRUD (picking errors, review notes)
│   │   ├── attendance-points/ # POST + [id].delete — half/full points, Team Lead+ (read via
│   │   │                      #   employees/[id]/overview)
│   │   ├── audit-log/         # GET only — the change log, Supervisor+, team-scoped, paged.
│   │   │                      #   Written by the endpoints above via server/utils/auditLog.ts
│   │   ├── shift-swaps/       # Get by date, create, delete
│   │   ├── teams/             # CRUD; PUT also sets the team's site (site_id, or null)
│   │   ├── sites/             # Super Admin: list, create, rename, delete (only with no teams)
│   │   ├── supplies/          # Supplies Management (requireSupplies, scoped by site):
│   │   │                      #   site.get.ts (the session's site and its teams); supplies
│   │   │                      #   CRUD; [id]/changes (min/max/usage/active history)
│   │   ├── supply-vendors/    # The site's vendors: CRUD (delete only with no supplies or orders)
│   │   ├── supply-counts/     # Weekly count: list, start, get, save a line (completes it)
│   │   ├── supply-orders/     # Orders: list, place, edit, receive, close (never delete)
│   │   ├── supply-options/    # The site's UofM / Category lists: list, add, rename, remove
│   │   ├── supply-settings/   # The site's count day + working days: GET (all Supplies users),
│   │   │                      #   PUT (Supervisor)
│   │   ├── supply-log/        # The Supplies change log: GET only (requireSupervisor)
│   │   ├── supply-outlook/    # Every supply's status + open orders (calendar, list, home card)
│   │   ├── supply-calendar/   # One month of the calendar (?month=YYYY-MM)
│   │   ├── supply-reports/    # The four metrics for a year (?year=)
│   │   ├── supply-requests/   # Purchase requests: POST (requireTeamLead), GET mine, GET the
│   │   │                      #   site's + [id]/order|receive|decline (requireSupplies)
│   │   ├── supply-incoming/   # Team Leads' "What's coming in" month (requireTeamLead; no prices)
│   │   ├── team-settings/     # Per-team key/value settings (request-rule limits)
│   │   ├── team-blocked-dates/ # Per-team blocked dates CRUD
│   │   ├── admin/
│   │   │   └── users/         # CRUD, reset password, toggle status
│   │   └── health.get.ts      # Health check endpoint
│   ├── middleware/
│   │   ├── auth.ts            # Reads JWT cookie, populates event.context.user
│   │   ├── cookie-security.ts # Security response headers
│   │   └── 1.rate-limit.ts    # Per-IP rate limiting, one counter per limit (200/min default;
│   │                          #   sign-in 30/min; forgot/reset 10/h; create user 60/h). The "1."
│   │                          #   makes it run before auth.ts, so floods never reach the DB
│   └── utils/
│       ├── db.ts              # PostgreSQL pool (singleton), query(), transaction()
│       ├── jwt.ts             # signToken (8hr; 30d for display users), verifyToken, sessionMaxAge, COOKIE_NAME
│       ├── password.ts        # setPassword(): the ONE way a password changes (admin reset, own
│       │                      #   change, emailed link) — stamps password_changed_at, which signs
│       │                      #   every older session out, and cancels pending reset links
│       ├── authorize.ts       # requireAuth/TeamLead/Supervisor/Supplies/SuperAdmin, getTeamFilter
│       │                      #   (READS), getWriteTeamId (WRITES), getSiteFilter (site-wide
│       │                      #   READS: Supplies) — see Multi-Tenancy
│       ├── teamMembership.ts  # which teams an account may work in (home + extra teams,
│       │                      #   migration 027; Super Admin all; kiosk home only), and what a
│       │                      #   View only account may open on each (047)
│       ├── boardView.ts       # what the kiosk and View only accounts are sent about people
│       ├── closedDays.ts      # the site's holidays, for the Staffing Outlook and the PTO Calendar
│       ├── teamOwnership.ts   # assert*OnTeam: every id a write names is on the writer's
│       │                      #   team; assertAccountManageable for User Management
│       ├── teamTime.ts        # teamToday(): "today" at the team's site (teams.timezone).
│       │                      #   Server code never uses new Date()/CURRENT_DATE for it
│       ├── teamName.ts        # checkTeamName(): create/rename — no case-insensitive
│       │                      #   duplicate (409, not the old 500), at most 80 chars
│       ├── siteName.ts        # checkSiteName(): the same rules for sites
│       ├── supplyCounts.ts    # The weekly count: the site's count day, start (expected
│       │                      #   amounts), line saves, completing / un-completing, the lock
│       ├── supplyOrders.ts    # Orders: place, edit (ETA history), receive, close
│       ├── supplyOptions.ts   # The site's UofM / Category lists: seed on first read, rename
│       │                      #   cascade, in-use guard, checkSupplyOptions for supply saves
│       ├── supplyLog.ts       # logSupplyActivity() + the sentence builders for the Supplies
│       │                      #   change log. Call it INSIDE the transaction that makes the change
│       ├── supplyOutlook.ts   # Every supply's on hand / projection / status (gathers rows;
│       │                      #   the rules are utils/supplyMath.ts) + open orders' ETAs
│       ├── supplyCalendar.ts  # The calendar's month: counts (done, late, missed, due), orders,
│       │                      #   deliveries, requests' needed-by dates
│       ├── supplyDetail.ts    # One supply's page: outlook, history, usage seen, events
│       ├── supplyReports.ts   # The four metrics, month by month
│       ├── supplyRequests.ts  # Purchase requests: fields, create, list, order / receive / decline
│       ├── supplies.ts        # SINGLE SOURCE for vendor / supply field rules, the site's
│       │                      #   vendor and supply reads, and the supply_changes writer
│       ├── ptoHours.ts        # SINGLE SOURCE for PTO-hour accounting + business days
│       ├── ptoUsage.ts        # Team hours already committed per date (dedupes requests/pto_days)
│       ├── requestRules.ts    # evaluateRequest() — the auto-approval rule engine
│       ├── timeOff.ts         # One absence at a time: is this person already off then?
│       │                      #   (every time-off write), request → pto_days mapping,
│       │                      #   the per-team lock, deleting a request with its rows
│       ├── auditLog.ts        # logChange() + the sentence builders for the change log.
│       │                      #   Call it INSIDE the transaction that makes the change
│       └── email.ts           # SMTP email via nodemailer
├── middleware/
│   └── auth.global.ts         # Client-side route guard (redirect to /login if unauthenticated)
├── utils/
│   ├── timeSlots.ts           # 15-min slot generation, break detection
│   ├── validationRules.ts     # Assignment validation (training, overlap, duration)
│   ├── ptoDisplay.ts          # SINGLE SOURCE for reading/displaying a pto_days row
│   ├── board.ts               # the display board: who is under which shift, and their boxes
│   ├── requestDisplay.ts      # SINGLE SOURCE for labelling a schedule_requests row (type,
│   │                          #   time). Used by the PTO calendar and the request modal.
│   ├── supplyOptions.ts       # The UofM + Category lists a site STARTS with (each site edits its
│   │                          #   own in Supplies → Settings; server/utils/supplyOptions.ts)
│   ├── supplyMath.ts          # SINGLE SOURCE for supplies arithmetic: working days, expected /
│   │                          #   on hand, projection, status rules, lead times, usage seen,
│   │                          #   level history, annual cost — server and page alike
│   ├── supplyStatus.ts        # How a supply's status reads on screen (badge, reason, bar)
│   ├── supplyCalendarEvents.ts # The calendars' entries: tones, icons, legend, delivery entries
│   ├── csv.ts                 # SINGLE SOURCE for CSV downloads: csvEscape + downloadCsv (UTF-8
│   │                          #   BOM, CRLF). Schedule export and the master supplies list
│   ├── roles.ts               # SINGLE SOURCE for the seven roles: roleOf (highest flag wins),
│   │                          #   flagsForRole (exactly one true), canLead, canManageTeam,
│   │                          #   canUseSupplies, homePath (where a role lands / is kept), and
│   │                          #   VIEW_PAGES / canView / mayOpen (what View only may open)
│   ├── homeScenes.ts          # Home's backgrounds and colors, in the order offered (first = the
│   │                          #   default), and the moving scenes; drawn by components/home/HomeScene.vue
│   ├── sideMenu.ts            # The side menu's pages by role (menuPages), its icons, and how fast
│   │                          #   it opens and closes, in milliseconds (MENU_MS)
│   ├── roleHelp.ts            # What each role can do, in words, for the ⓘ beside a role
│   ├── requestRuleSettings.ts # SINGLE SOURCE for the Request Rules a team can set: which
│   │                          #   keys, what each accepts, the defaults. The Request rules form
│   │                          #   checks boxes with it and POST /api/team-settings refuses
│   │                          #   with it; requestRules.ts + ptoCapForDate read the defaults
│   ├── localDate.ts           # SINGLE SOURCE for "today" as YYYY-MM-DD (local / named TZ).
│   │                          #   Never toISOString().slice(0,10): that is UTC and names
│   │                          #   tomorrow from 7pm Central — Create Schedule did this
│   ├── shortTimes.ts          # When a day is short and of which jobs, from its rows (the preview)
│   ├── clockText.ts           # Times in a sentence: "4:30 PM", "8 to 11:30 AM"
│   ├── textColor.ts           # Black or white on a job's color, whichever reads better
│   ├── shiftHours.ts          # SINGLE SOURCE for which clock hours a shift covers (any part
│   │                          #   of the hour). Staffing Targets "On shift" + Training Matrix
│   └── scheduleEngineV2/      # THE schedule engine — pure, DB-free, unit-testable
│       ├── types.ts           #   constants + weights (ENGINE_MIN 30 vs DB_MIN 15)
│       ├── slots.ts           #   96-slot time helpers
│       ├── prepare.ts         #   Phase A — DB rows -> slot model, required pins
│       ├── engine.ts          #   Phases B-H: pins, coverage, surplus, merge, gaps
│       └── smooth.ts          #   After surplus: rework who does what, fewer job changes
├── types/
│   └── database.types.ts      # TypeScript DB types (skeleton)
├── sql-schema/                # PostgreSQL table definitions + triggers + migrations
│   ├── setup.sql              # Full schema bootstrap (applied once on empty DB)
│   └── migrations/            # 001–047 incremental migrations (idempotent; no 009 — deleted)
├── scripts/
│   ├── seed-first-user.js     # Creates initial admin user
│   ├── seed-test-data.js      # Seeds a 50-person demo team. LOCAL ONLY — refuses a
│   │                          #   non-local DATABASE_URL; --reset needs a second flag
│   ├── sim-builder.mjs        # Engine harness — bundles the REAL engine with esbuild
│   │                          #   and replays real DB rows. Read-only. See TESTING.md
│   ├── seed-builder-mock.mjs  # "Builder Mock": 45 people on a copy of a team's shifts,
│   │                          #   targets and training. Local only; --clear removes it
│   ├── seed-demo.mjs          # npm run seed:demo: one mock site with every page full (TESTING.md)
│   ├── seed-pto-mock.mjs      # Mock PTO/requests for the calendar. Local dev only;
│   │                          #   every row tagged [mock], --clear removes exactly those
│   └── ui-smoke.mjs           # Browser smoke test — drives Edge/Chrome, fails on any
│                              #   JS error, screenshots every screen to scripts/.smoke/
├── deploy/k8s/                # Database StatefulSet, nightly backup CronJob, restore Job —
│                              #   runbook in RANCHER-DEPLOYMENT.md → "For IT" (not applied yet)
└── docs/                      # Project documentation
```

> Note: schema/admin bootstrap is automatic on container boot (`server/plugins/bootstrap.ts`); the `scripts/seed-*` files are for local/manual setup only.
>
> **`seed-test-data.js` is guarded, and the guard is load-bearing.** `--reset` does not clear "test data" — it DELETES every employee, shift, job function, training record, staffing target and schedule row belonging to the team named *Default Team*, which it looks up by name. The script therefore refuses any `DATABASE_URL` that is not obviously local, and `--reset` additionally requires `--yes-delete-everything`. Overriding the first needs `--i-understand-this-is-not-local`.
>
> All three dev scripts (`seed-test-data.js`, `sim-builder.mjs`, `seed-pto-mock.mjs`) default to `localhost:5433`, which is the port `docker-compose.yml` exposes. `seed-first-user.js` still defaults to 5432.
>
> For years this was "protected" only by the file being named `seed-test-data1.js` while `package.json` called `seed-test-data.js`. That worked, but it looked exactly like a typo and was one helpful cleanup away from disappearing. Do not replace the explicit guard with an implicit one.

---

## Data Model

### Core Relationships

```
sites (Oct 2026: groups teams; Supplies Management and Site Metrics are site-wide)
  ├── teams.site_id (NULL = not in a site yet)
  ├── supply_vendors
  │     └── supplies (same-site FK to its vendor)
  │           ├── supply_changes (min / max / daily usage / price / active history)
  │           ├── supply_count_lines (→ supply_counts: one per site per due date)
  │           └── supply_order_lines (→ supply_orders, per vendor) → supply_receipts
  ├── supply_orders → supply_order_date_changes (confirmed ETA history)
  ├── supply_options (the site's UofM / Category lists)
  ├── supply_log (the Supplies change log)
  └── purchase_requests (→ teams, user_profiles: who asked, from which team)

teams (multi-tenant root)
  ├── user_profiles (auth users, role-based; optional employee_id link)
  ├── team_settings (per-team request-rule configuration)
  ├── team_blocked_dates (dates that auto-reject PTO/leave-early requests)
  ├── employees
  │     ├── employee_separations (who left: last day, reason, reactivated — migration 036)
  │     ├── employee_training ←→ job_functions (many-to-many)
  │     ├── preferred_assignments ←→ job_functions (priority, is_required; legacy AM/PM split)
  │     │     └── preferred_assignment_blocks (explicit start/end time blocks — the current model)
  │     ├── pto_days
  │     ├── schedule_requests (unified: pto_full_day, pto_partial, leave_early, leave_on_time, arrive_late, shift_swap)
  │     └── shift_swaps (original_shift ↔ swapped_shift)
  ├── shifts (with break/lunch times)
  ├── job_functions (color, sort order, builder settings)
  ├── schedule_assignments (employee + job_function + shift + date + time range)
  ├── staffing_targets (headcount per job function per hour — drives Automated Builder)
  ├── daily_targets (per date per job function)
  ├── target_hours (default hours per job function)
  └── business_rules (legacy staffing rules — superseded by staffing_targets; no code reads it)

password_reset_tokens (→ user_profiles)
schedule_assignments_archive / daily_targets_archive (frozen history; nothing writes here since migration 014)
performance_errors / performance_notes / attendance_points (→ employees; Employee Overview)
audit_log (→ user_profiles actor, employees; the change log — history outlives both)
```

### Key Tables

| Table | Purpose |
|-------|---------|
| **teams** | Multi-tenant root. name (unique), **timezone** (IANA name, default `America/Chicago`; migration 025) — the site's clock for "today": request notice and past dates, availability, the display board, the swap-date trigger. **site_id** (migration 029, nullable, `ON DELETE RESTRICT`) — the site it belongs to, set by a Super Admin in Users → Teams. **target_headcount** (038, NULL = none) — for Site Metrics, set by a Super Admin there. |
| **sites** | name (unique ignoring case). Groups the teams in one building; site-wide data (Supplies Management, [SUPPLIES.md](./SUPPLIES.md)) belongs to the site. Migration 029; starts empty. Supplies settings on the row: `supply_options_seeded` (033), `supply_count_weekday` (0 = Sunday; default 1, Monday) and `supply_count_day_from` (the first due date on the current day, NULL = always) (034), `supply_work_days` (smallint[], default `{1,2,3,4,5}` — the days supplies are used; 039). Site Metrics settings (038): `attrition_counts` (`employees` default / `contractors` / `both`), `goal_unplanned_pct`, `goal_attrition_pct` (NULL = no goal), and `attrition_over` (048) — [SITE-METRICS.md](./SITE-METRICS.md) |
| **supply_vendors** | site_id, name (unique per site ignoring case), lead_time_days, contact_name / phone / email, website, account_number, notes (≤ 1,000), order_method (How to order, ≤ 60, NULL = not set; one of the site's `order_method` options — 041), is_active, created_by. Migration 031 |
| **supplies** | site_id, vendor_id (same-site composite FK), name (unique per site), description, vendor / SAP part numbers, category, uom, min_qty ≤ max_qty, daily_usage (NULL = not known), own_min_max (052), moq (in the selling unit), case_pack (UofM per case), pallet_cases (cases per pallet, 042), order_unit (`uom` default = its own UofM, or a unit on the site's UofM list — what the vendor sells it by, 042) and order_unit_size (UofM per selling unit, required unless `uom`, 042), price (per UofM), is_active, created_by. Quantities `numeric(12,2)`, price `numeric(12,4)` — read with `::float8` (`server/utils/supplies.ts`), since pg returns numeric as text. Migration 031 |
| **supply_options** | site_id (`ON DELETE CASCADE`), kind (`uom` / `category` / `order_method` — 041), name (unique per site and kind ignoring case, ≤ 60), sort_order — the site's own dropdown lists, edited in Supplies → Settings. `sites.supply_option_kinds_seeded` (text[], 041) records which lists are filled (defaults + values already in use), each done on first read; `supply_options_seeded` (033) is kept set but no longer read. Supplies and vendors store the text; a rename cascades to them. Migration 033 |
| **purchase_requests** | site_id (`RESTRICT`), team_id + team_name (the requester's, SET NULL), requested_by + name, requested_for (who it's for, 044), item (≤ 200), link (≤ 1,000), quantity > 0, price_each, need_by, reason (≤ 1,000), status `submitted` → `ordered` (ordered_on, expected_on) → `received` (received_on), or `declined` (declined_on + decline_reason); handled_by + name. The dates follow the status (CHECKs). Never deleted. `server/utils/supplyRequests.ts`. Migration 040 |
| **supply_order_suggestions** | To order (043): site_id, supply_id (same-site FK, `CASCADE`; unique per site — the latest count's), count_id (SET NULL), counted_qty, on_order_qty, suggested_qty and qty (what will be ordered; both in the UofM, > 0), adjusted_by / _name / _at (changed by hand — kept when the count is corrected), dismissed_by_name / dismissed_at (taken off by hand), early (052: added between counts because it runs out first). Written by the count save; a vendor's rows go when its order is placed, and a supply's when it's ordered by hand. `server/utils/supplySuggestions.ts` |
| **supply_log** | The Supplies change log: site_id, created_at (clock time), actor_id (SET NULL) + actor_name, area (`supply` / `vendor` / `count` / `order` / `settings` / `request`), action (`add` / `edit` / `delete` / `complete` / `receive` / `close` / `order` / `decline`), entity_id, summary — written by `logSupplyActivity` in the change's own transaction; read by Supervisors and Super Admins only. Migration 034 |
| **supply_changes** | site_id, supply_id, field (`min_qty` / `max_qty` / `daily_usage` / `price` / `is_active`), old_value, new_value, changed_by + name snapshot, changed_at — written in the change's own transaction. Migration 031 |
| **supply_counts** / **supply_count_lines** | A weekly count: site_id, due_date (the site's count day it's for; unique per site), count_date, started / finished by + name and when, finished_on, late_reason (no longer asked, Oct 2026); one open count per site (partial unique index). "Finished" now means **complete** — set by the save that counts the last line / adds the last note, cleared if a correction undoes that. Lines: supply, expected_qty (fixed when the count starts), counted_qty, note, counted_by/at, **first_counted_on** (034; the On time / Late badge). Changeable until a newer count starts. Migration 032 **supply_count_changes** (053): every change to a number once given (from, to, who, when, counted again) |
| **supply_orders** / **supply_order_lines** / **supply_receipts** | An order to one vendor: ordered_on, po_number, confirmed_arrival, notes, received_on (set when every line has arrived), closed_on + closed_reason (both or neither), created / closed by + name. Lines: supply, qty_ordered, **price_paid**, not_coming_qty (054: already taken off qty_ordered). Receipts: line, supply, qty, received_on, received_by — partial deliveries leave the rest open. Never deleted. Migrations 032, 054 |
| **supply_order_date_changes** | order, old_date → new_date (NULL old = first confirmation), changed_by + name, changed_at — every change to an order's confirmed arrival date. Migration 032 |
| **user_profiles** | email, username, password_hash, full_name, team_id (the **home** team — see `user_teams`), is_super_admin, is_admin (Supervisor), **is_team_lead** (migration 021), **is_supplies_coordinator** (migration 030), **is_site_manager** (migration 035), **is_viewer** (View only, migration 047), is_display_user (Kiosk), is_active, last_login, **employee_id** (optional FK to employees), **password_changed_at** (migration 026; a session token issued before it is refused). Exactly one role flag per account — see `utils/roles.ts`; **home_look** (055, the background they picked for Home) |
| **user_teams** | user_id, team_id — the EXTRA teams a Supervisor or Team Lead may also work in (migration 027); the home team is `user_profiles.team_id`. Read only through `server/utils/teamMembership.ts` |
| **user_view_access** | user_id, team_id, page — one row per page a View only account may open on a team (migration 047); the pages are `VIEW_PAGES` in `utils/roles.ts`, not a CHECK. Read by `server/middleware/auth.ts` on every call and written only through `setViewAccess` in `server/utils/teamMembership.ts` |
| **password_reset_tokens** | user_id, token_hash, expires_at, used_at (self-service reset) |
| **employees** | first_name, last_name, is_active, shift_id (FK), **upi** (digits, unique per team, optional — migration 020; the kiosk "Check my requests" gate), team_id. Migration 036: **is_contractor**, **start_date** (NULL = not entered), **became_employee_on** (a contractor hired on). Read the two dates as text (`EMPLOYEE_DATES_AS_TEXT`, `server/utils/separations.ts`) |
| **employee_separations** | team_id, employee_id (same-team composite FK, cascade), **last_day**, **reason** (CHECK; the list is `utils/separations.ts`), was_contractor, notes (≤ 500), **reactivated_on**, recorded_by + name. Written when someone is deactivated (a last day and reason are required), dated or removed on reactivation — `server/utils/separations.ts`. Migration 036; Site Metrics' attrition |
| **job_functions** | name, color_code (#hex), sort_order, is_active, **training_target** (Training Matrix goal, NULL=none; migration 023; not read by the builder), team_id. Off the form since Sep 2026 and read by nothing, columns kept: productivity_rate, unit_of_measure, custom_unit, exclude_from_targets, lunch_coverage_required, break_coverage_required; since Dec 2026 staffing_priority; and since Jan 2027 max_headcount, surplus_overflow |
| **shifts** | name, start/end time, break_1/break_2/lunch start/end times, is_active, team_id |
| **schedule_assignments** | employee_id, job_function_id, shift_id, schedule_date, assignment_order, start_time, end_time, team_id |
| **employee_training** | employee_id, job_function_id (junction; unique pair) |
| **staffing_targets** | job_function_id, hour_start, headcount, is_active, team_id (primary input to Automated Builder) |
| **preferred_assignments** | employee_id, job_function_id (NOT NULL base), is_required, priority. **Current model: explicit time blocks** in `preferred_assignment_blocks` (see below). Legacy `am_job_function_id`/`pm_job_function_id` columns kept as a fallback for rows without blocks. |
| **preferred_assignment_blocks** | preferred_assignment_id (FK, cascade), start_time, end_time, job_function_id, team_id; `CHECK end_time > start_time`. A required assignment pins an employee to a function per explicit clock-time block (added migration 013). The builder uses these when present, else falls back to the legacy AM/PM columns. |
| **pto_days** | employee_id, pto_date, optional start_time/end_time, pto_type (`full_day`/`partial`/`leave_early`/`arrive_late`), notes. `arrive_late` rows store `start_time='00:00:00'`, `end_time=arrival` so the builder clips the morning. No CHECK on pto_type (free text). Migration 037: **is_protected_sick**, **is_unplanned** (hand-entered time off; NULL = not recorded / created by a request) — see PTO-AND-REQUESTS.md. |
| **schedule_requests** | employee_id, request_type, status, request_date, start/end_time, original/requested_shift_id, approval_rule_results (JSONB), admin_override, rejection_reason, approved_by, submitted_by, created_pto_id, created_swap_id, **is_protected_sick** (037) |
| **shift_swaps** | employee_id, swap_date (unique per employee), original_shift_id, swapped_shift_id |
| **daily_targets** | schedule_date, job_function_id, target_units (unique per date+function+team) |
| **target_hours** | job_function_id, target_hours (default per function+team) |
| **team_settings** | team_id, setting_key, setting_value (per-team request-rule limits) |
| **team_blocked_dates** | team_id, blocked_date, reason (auto-rejects requests on that date) |
| **business_rules** | job_function_name, time_slot_start/end, min/max_staff, priority, fan_out (legacy) |
| **performance_errors** | employee_id, error_date, count/detail — picking errors, typed in or uploaded (Team Leads and above; the Employee Overview's errors and rate, [ERROR-LOG.md](./ERROR-LOG.md)) |
| **performance_notes** | employee_id, note text, **tag** (migration 016, powers the quick-add buttons), **written_by_supervisor** (051; hides it from Team Leads), for reviews |
| **audit_log** | the change log (migration 022): actor id + **name snapshot**, action, entity_type, entity_id, employee id + name snapshot, `summary` sentence, `before`/`after` jsonb, created_at. Append-only via the API; read by Supervisors on the PTO calendar and Employee Overview |
| **attendance_points** | employee_id, point_date, **points** (0.5 or 1.0 only), notes, created_by (migration 019) — admin-only; the Attendance points KPI on the Employee Overview is the period sum |
| **schedule_assignments_archive** / **daily_targets_archive** | historical rows from the removed cleanup feature. **Nothing writes to these any more**, but they hold real history on installs where cleanup ran, so migration 014 deliberately did NOT drop them. The schedule CSV export reads them alongside the live tables. |

> All data tables carry a `team_id`. Most tables auto-update `updated_at` via the `update_updated_at_column()` trigger (some use per-table equivalents).

### Database Triggers & Functions

**Triggers** (enforced on write):
- **validate_assignment_time_conflict** — prevents employee double-booking on the same date (overlapping times)
- **validate_assignment_training** — ensures the employee is trained for the assigned function; for `Meter N` it accepts training on the specific child *or* the parent `Meter`, matched within the job function's own `team_id`
- **validate_shift_swap_date** — prevents swaps for past dates, "past" at the team's own time zone (migration 025)
- **update_updated_at_column** (and per-table variants) — auto-update timestamps

**Stored functions** (called explicitly by the app, *not* triggers):
- **update_employee_training(employee_id, job_function_ids[], team_id)** — replaces an employee's training set in one call

> `cleanup_old_schedules_with_logging()`, `get_cleanup_stats()`, `cleanup_log` and `cleanup_status` were **dropped by migration 014** along with the Database Cleanup feature.

---

## Authentication & Authorization

### Auth Flow
1. User logs in via `/login` → POST `/api/auth/login` → bcrypt verify (an unknown email is compared against a real dummy hash, so both take the same time) → `last_login` updated → JWT set as HttpOnly cookie by `setSessionCookie()` (`sameSite=strict`; `secure` exactly when the request arrived over HTTPS, directly or per `X-Forwarded-Proto`). The client then calls `/api/auth/me` to confirm the browser kept the cookie before treating it as a sign-in. Lifetime: **8 h idle** normally, **30 d** for display/kiosk accounts. The `/display` page also POSTs `/api/auth/refresh` on every data refresh; it reloads + re-checks the date on visibility/focus regain (wake from sleep) and rolls over at midnight.
2. Every `/api` request → `server/middleware/auth.ts` reads the cookie → verifies the JWT → **loads the account from `user_profiles`** (team, role flags, `is_active`) → populates `event.context.user`, or leaves it empty for a deleted/inactive account. A token older than 10 minutes is re-issued on use (sliding session). **A token issued before `password_changed_at` is refused** (migration 026), so a password reset — or the person changing it — signs them out on every other device, the wall kiosk included; their own change re-issues this browser's cookie. Until Oct 2026 a reset left every existing session signed in. Until Sep 2026 the claims came from the token: a deactivated or moved account kept its old access for up to 8 hours, and a kiosk forever. The cookie used to be `secure` whenever `NODE_ENV` was production — always, in a build — so a site on plain `http://` "signed in" and then got 401 on everything.
   - **Any 401 in the browser** → `plugins/session.client.ts` raises `components/SessionEndedModal.vue` ("Your session ended — sign in again") over the current page. The same person signing back in keeps the page (unsaved edits too); a different person or team reloads it. On `/display` only the kiosk account (or whoever was signed in) is accepted. Sign-in, sign-out and a team switch are broadcast to the browser's other tabs, which reload if the person or team changed. Signing back in over a page carries on in the team that page showed (if the account still works there).
3. Client middleware (`middleware/auth.global.ts`) redirects unauthenticated users to `/login`. **Display-only (kiosk) users are redirected to `/display` on login and locked there** — the middleware bounces them back to `/display` from any other route. **A Supplies Coordinator is kept on `/supplies`** the same way (My account excepted), `/display` included — the middleware loads the account on `/display` for that, since the board is a public route.
4. Public routes: `/login`, `/display`, `/reset-password`

The login endpoint always runs a bcrypt comparison (against a dummy hash when the email is unknown) so response timing doesn't leak whether an account exists.

### JWT payload
The signed token carries: `id`, `email`, `username`, `full_name`, `team_id`, `is_admin`, `is_super_admin`, `is_team_lead`, `is_supplies_coordinator`, `is_viewer`, `is_display_user`, `is_active`, `employee_id`. `id`, `iat` and `team_id` are used. `team_id` is the team this session works in (the home team at sign-in, then whatever `POST /api/auth/switch-team` set), honoured only while the account may still work there — otherwise the session is signed out. Role flags and `is_active` are read from `user_profiles` on every call (see Auth Flow), so a change applies on the person's next click. The other claims are informational. Before Sep 2026 they were trusted, and a change waited for the next sign-in.

### Role Hierarchy
| Role | Capabilities |
|------|-------------|
| **Super Admin** | Everything on every team: teams (and their time zones), every team's accounts |
| **Supervisor** | Team-scoped data + approvals + review material + Request Rules / blocked dates + **their team's accounts** (never a Super Admin's; Sep 2026) (was "Admin") |
| **Team Lead / Coordinator** | Same as Supervisor minus changing Request Rules / blocked dates and accounts; Team Setup shows them the Request rules **view only** (Oct 2026) |
| **Supplies Coordinator** | Supplies Management only (Oct 2026, [SUPPLIES.md](./SUPPLIES.md)); locked to `/supplies` plus My account; every team read and write refuses them |
| **View only** | The pages ticked for them, per team (Schedule, Staffing Outlook, Supplies, Site Metrics); saves nothing — refused in `server/middleware/auth.ts` before any route runs (Dec 2026) |
| **Kiosk** | Locked to `/display`; submits requests and looks them up by UPI |

Exactly one role per account; **no role = no access** (kept on `/account` until their supervisor or a Super Admin assigns one).

See `ROLES.md` for the full permission matrix.

### Multi-Tenancy
- Every data table has a `team_id` column
- **Reads** use `getTeamFilter(user)` → **`user.team_id` for everyone, super admins included.** API queries append `WHERE team_id = $X`.
- **Install-wide reads** use `readsAllTeams(user)` — an explicit, named opt-out used only where a screen is genuinely cross-team (user management). Getting an unscoped read any other way is a bug.
- **Site-wide reads** (Oct 2026, migration 029) use `getSiteFilter(user)`, and site-wide writes stamp `getWriteSiteId(user)` — both → the `site_id` of the session's team (`server/middleware/auth.ts` loads it with the team). Only Supplies Management is site-wide: one supply room shared by every team in the building. A team a Super Admin hasn't put in a site gets a 403 that says so, never an unfiltered read. Everything else stays team-walled; the site layer is the start of a wider site → team change, not yet applied to schedules, time off or accounts. A **Supplies Coordinator** is refused by `getTeamFilter` / `getWriteTeamId` and allowed by `getSiteFilter` — that pair is how the role is kept out of all team data. See [SUPPLIES.md](./SUPPLIES.md).
- **Writes** use `getWriteTeamId(user)` → always the user's own `team_id`, **including super admins**. A new record is stamped with the creating user's team so the rest of that team can see it.
  - Reads and writes now agree: both use the caller's team. **Until Aug 2026 a super admin's reads spanned every team while their saves landed in one**, and the Automated Builder is where that bit — it read every team's employees, training and targets, then wrote the result into the super admin's own team, putting another site's people on this site's board. A super admin (or any account with more than one team) changes site and team in the **side menu of every page** (`components/SideMenu.vue`), one list of teams under their sites, which re-issues THIS browser's session for that team and reloads the page and the browser's other tabs. Someone with one team sees its name there with nothing to press. The account's home team is unchanged, so another device stays where it was. (Until Oct 2026 Change team rewrote `user_profiles.team_id`, which silently moved every device; before Sep 2026 a Settings page left open kept the old team's Request Rules on screen, which Save then copied into the new team.)
  - **Accounts in more than one team (migration 027).** A Super Admin gives a Supervisor or Team Lead extra teams on the Users page (`user_teams`); `server/utils/teamMembership.ts` is the one rule for who may work where (home + extra teams; Super Admin every team; kiosk its home only). They work in ONE at a time: `server/middleware/auth.ts` sets `user.team_id` to the session's team and `user.home_team_id` to the home team, so every `getTeamFilter` / `getWriteTeamId` route and the 024 foreign keys apply exactly as for a one-team account. Each team's user list includes its extra-team members; such an account is changed only by a Super Admin or a supervisor of all its teams. Taking a team away signs out the sessions working in it. Never read `user_profiles.team_id` as "the caller's team". (`PUT /api/auth/me`, the old self team change, was removed: it was the tenant boundary, now the switch is.)
  - **Never stamp writes with `getTeamFilter`** — use `getWriteTeamId`. Both now return the caller's team, and **both throw 403 when the account has no team**: reads fail closed (a null filter would have meant "every team") and writes fail rather than stamping `team_id = NULL` and creating a fresh orphan. A team-less account can still sign in and read `/api/auth/me` and `/api/teams`, so a super admin can assign it a team — it is not locked out of the app, only out of data.
  - **Every account must have a team.** The create-user form requires one and `POST /api/admin/users/create` rejects a request without one (validating the team exists). Only a **super admin** may change an account's home team or extra teams, in user management.
  - `team-settings` and `team-blocked-dates` writes require a team and reject the request if the user has none.
- **Orphaned `team_id = NULL` rows are a real hazard.** Rows created before team stamping (or by a migration that didn't match the install's team name — see migration 009) are invisible to every team-scoped read. Since Aug 2026 they are invisible to super admins too, so an install that still has them will see that data simply **disappear** rather than pollute aggregates. Count them per install BEFORE deploying a team-scoping change. Fixing them is a **per-install data repair**, not a shipped migration — on a single-team install you can adopt NULL rows into that team and dedup; on a multi-team install you must scope NULL rows to the correct team by hand. Do this directly against the target DB (backup first, single transaction), never as an auto-applied migration that blindly stamps NULL → one team.
- **Ids a write names must be on the writer's team.** A body's `employee_id`, `job_function_id` or `shift_id` was stored as sent until Sep 2026, so one team could file a request for another site's employee (which then auto-approved into that site), put another team's people on its board, or point its rows at another team's shifts. Every such write now checks with the helpers in `server/utils/teamOwnership.ts` (400 / 404 when an id isn't on the team), and upserts keyed on a unique id carry `ON CONFLICT … DO UPDATE … WHERE t.team_id = EXCLUDED.team_id` so they can't overwrite another team's row. Deletes and updates by id include `AND team_id = $n`.
- **The database enforces the same (migration 024):** composite foreign keys `(ref_id, team_id) → parent(id, team_id)` on 27 references refuse a row whose person, job or shift is on another team, and `team_id` is NOT NULL on the team tables. Rows that already broke the rule were left in place (the key stays NOT VALID and the boot log warns), never rewritten.
- **The kiosk only reads the board and files requests.** Every other route is `requireTeamLead` (schedule and time-off writes, swaps, required assignments, targets, request lists, the Employee Overview), and what it reads about people goes through `server/utils/boardView.ts`: names, shifts and times off, never a UPI, a note, a start date or how long a leave runs. A new read the board makes must use it too (`tests/access.test.mjs` checks). Until Dec 2026 the shift swaps feed sent whole employee rows, UPI included, and the time-off feed sent notes.
- **"Today" is per team.** Sites span US time zones and the pod runs on UTC, which names tomorrow from 7 pm Central. Server code takes the site's date from `teamToday(db, teamId)` (`server/utils/teamTime.ts`, `teams.timezone`); the display board uses `team_timezone` from `/api/auth/me`. Never `new Date()`, `toISOString()` or `CURRENT_DATE` for a calendar date.
- **User Management:** a Super Admin reads and manages every team's accounts (`readsAllTeams`); a supervisor, their own team's, except Super Admins, and can't move an account or grant Super Admin (`assertAccountManageable`). Nobody can deactivate themselves or change their own role. See `ROLES.md` → Who manages accounts.
- Enforcement is in the API plus the 024 foreign keys, not database RLS (legacy `rls-policies.sql` is from an earlier Supabase prototype and is not used)

### Rate Limiting (in-memory, per-IP)
Every limit keeps its own counter (`server/middleware/1.rate-limit.ts`, which runs before auth):
- Default: 200 req/min
- Admin routes: 100 req/min
- Sign-in: 30 req/min
- User creation: 60 req/hour; an admin's password reset: 60 req/hour
- UPI lookup (`/api/schedule-requests/lookup`): 20 req/min
- Forgot / reset password: 10 req/hour

---

## Key Domain Concepts

### Meter Job Functions
"Meter" is a special job function category. Individual meters are named "Meter 1", "Meter 2", etc. Training on the parent "Meter" function qualifies an employee for any "Meter N" assignment. The Automated Builder and the `validate_assignment_training` DB trigger both support this parent-child relationship via name pattern matching (`/^Meter [0-9]+$/`), scoped to the function's `team_id`.

### Training Matrix (Team Setup)
For each active job and each hour covered by an active shift: how many people trained on
that job are on shift then, from everyone's **regular** shift (`employees.shift_id`), so
time off, breaks and swaps don't come into it. It answers "is our training deep enough?",
not "can we cover Tuesday?" (Create Schedule's preview answers that). Each job has a
**trained goal** (`job_functions.training_target`, typed into the matrix): the fewest
trained people wanted on shift in any hour the job is worked. Hours below it show
orange, with how many short. No hour scrolls off the side: below 1024 px they wrap under the job.
An hour counts as "worked" when the job has a staffing target then; a job with no
staffing targets at all (TL, coordinator) is checked in every hour. `Meter N` rows are
left out as in the Staffing Targets grid. The hour rule is `utils/shiftHours.ts`, shared
with that grid's "On shift" row. Informational only: the builder never reads it.
It replaced a dated coverage preview (spare trained people after time off and breaks for
one day, on Create Schedule) in Sep 2026.

### How saving works (Team Setup is the standard)
One pattern, set on Team Setup in Sep 2026; new screens should follow it.
- **Inline controls save on their own**: a box saves when you leave it or press Enter, a
  dropdown or checkbox when it changes. `<UiSaveStatus>` beside it shows Saving… → Saved,
  or the reason it failed, with **Retry** (only for network / 5xx errors) and **Undo**.
  One value per key → `composables/useBoxSave.ts` (sends only *finished* values, one at a
  time, newest wins). Training ticks → `composables/useTrainingSaves.ts` (sends each
  change as `{add}` / `{remove}`, never the whole set). Both keep their state outside the
  component, so switching tabs mid-save loses nothing; a failure after the tab closed is a toast.
- **Windows** (add / edit) use `<UiModal>`: the button reads Saving…, success closes it
  with a toast (`useToast`), and a failure keeps the window open with the reason inline.
- **Deleting** uses `<UiConfirmDialog>`, showing what it would erase
  (`GET /api/{employees,job-functions,shifts}/:id/usage`, `server/utils/deleteImpact.ts`)
  and offering **Deactivate instead**. Inactive items stay listed, greyed, with Reactivate.
- **Leaving** the page mid-save waits for it; leaving with a failed save asks first
  (`useLeaveGuard` in `composables/useSaveRegistry.ts`).
- **The one form with a Save button: Team Setup → Request rules.** The rules are read
  together, so they save together — one request, all or nothing, with Undo — and
  each box is checked as it's typed (`utils/requestRuleSettings.ts`, the same rules
  the server applies). Unsaved edits register as unsaved work, so leaving asks.
- The list never swaps for a spinner after its first load.

### Breaks and lunch
**The builder does not treat a hole during a break or lunch window as a gap** — the floor does not expect every function staffed through a 15-minute break. The per-job "Keep covered" flags (`lunch_coverage_required` / `break_coverage_required`) and `exclude_from_targets` were taken off the Edit Job Function form in Sep 2026, because none of them changed what the builder did, and nothing reads those columns now. Detail in [SCHEDULE-BUILDER.md](./SCHEDULE-BUILDER.md).

### Automated Schedule Builder

One engine in `utils/scheduleEngineV2/` (pure, DB-free) driven by
`composables/useScheduleBuilderV2.ts` from **Build schedule** on Create Schedule. Deterministic — no LLM, no solver. Treats per-hour
`staffing_targets` as a **MINIMUM, not a cap**, and shows the
day before anything is saved; Save writes via `POST /api/schedule/replace`.

Two earlier engines are gone: "V1" (`composables/useAIScheduleBuilder.ts`),
**deleted Aug 2026** after the team lead confirmed this one schedules better, and a
"period engine" (the "Builder V2" card), **removed Sep 2026** because it let
high-priority functions go short.

**→ How to validate an engine change: [TESTING.md](./TESTING.md).**

**→ Full detail lives in [SCHEDULE-BUILDER.md](./SCHEDULE-BUILDER.md)** — pipelines,
the V2 cost function and weights, the smoothing pass, the two block minimums, the
shift-envelope clip, gotchas, and how to validate an engine change. That document is
the single source; do not restate the algorithm here or in the root README.

### Schedule Requests, PTO & Availability

`schedule_requests` is a unified pipeline for `leave_early`, `pto_full_day`,
`pto_partial`, `shift_swap`, `leave_on_time` and `arrive_late` (the `request_type`
CHECK constraint enumerates these — a new type needs a migration; see 011). An
auto-approval engine runs inside a transaction on submit and sets `approved` or
`rejected` immediately, storing the per-rule outcome in `approval_rule_results`
(JSONB) and materializing the downstream `pto_days` / `shift_swaps` row.

**Every PTO-hours number comes from `server/utils/ptoHours.ts`. Nothing else may
compute it** — this area has been broken twice by two implementations drifting apart.

Three rules sit across every path (Oct 2026): **one absence at a time** per person
(`server/utils/timeOff.ts`); **weekend days count only where the team works them**
(`open_weekend_days`); and a **leave of absence** (`employee_leaves`, migration 028) makes
someone off all day for its dates — added to every "who's off" read as a `pto_type 'leave'`
row by `leaveDayRows()`, never stored as `pto_days`.

**→ Full detail lives in [PTO-AND-REQUESTS.md](./PTO-AND-REQUESTS.md)** — the shared
modules, the hours model, the rule table and settings keys, `pto_days` storage
conventions, leave of absence, the PTO calendar, Employee Overview and performance tracking.

### Staffing Status Thresholds
- **Critical** — <80% of required hours
- **Understaffed** — 80–95% of required hours
- **Adequate** — 95–105% of required hours
- **Overstaffed** — >105% of required hours

### Validation Rules (enforced client + DB)
- Employee must be trained for the assigned job function (DB trigger, Meter-aware)
- Assignment duration must be ≥ **15** minutes (DB CHECK constraint; lowered from 30 by migration 017 so supervisors can make manual quarter-hour tweaks). Note the V2 **builder** still only emits blocks of 30 min or longer — see [SCHEDULE-BUILDER.md](./SCHEDULE-BUILDER.md).
- No overlapping assignments for the same employee on the same date (DB trigger)

### Data Archival — REMOVED
The Database Cleanup feature (tab, page, API routes, composable and stored procedures) was deleted; migration 014 drops the procedures and `cleanup_log`. **Nothing archives automatically any more.** The `_archive` tables were deliberately kept because they hold real history on installs where cleanup once ran, and the schedule CSV export (from the schedule page) reads them alongside the live tables.

---

## Deployment & Bootstrap

The app is **self-bootstrapping** (`server/plugins/bootstrap.ts`): on every container start it acquires a Postgres advisory lock, then:
1. Applies `sql-schema/setup.sql` if no schema is present
2. Applies every `sql-schema/migrations/*.sql` in filename order (all idempotent — `IF NOT EXISTS` / `ON CONFLICT` guards)
3. **An empty database stops a built app** unless `BOOTSTRAP_ALLOW_INIT=true` (Dec 2026, `assertNewInstall`): in production it usually means the disk was lost. Otherwise seeds the first super admin if `user_profiles` is empty, from `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NAME` (defaults `admin@example.com` / `admin123`)

This means **no manual SQL on deploy or update** — new migrations ship in the image and apply on next boot. See `RANCHER-DEPLOYMENT.md` for the full guide.

**Nitro does not wait for this plugin** — the server takes requests while it runs. So
the plugin first **waits for the database** (retrying until it answers — after a node
drain the app pod usually starts first), and until setup finishes every `/api/*` call
gets a **503 "starting up"** (`server/middleware/0.startup.ts`, state in
`server/utils/startup.ts`). If setup fails in a built app, the process **exits** so the
pod restarts and the failure shows as a crashloop; under `npm run dev` it stays up and
the 503 quotes the error. `/api/health` is 503 until setup is done, and reports
`"tables": "missing"` (still 200 — see `RANCHER-DEPLOYMENT.md`) if the database is
emptied under a running app.

Until Sep 2026 none of this existed: a failed first connection was logged as an
unhandled rejection and the app kept serving a database with no tables —
`relation "pto_days" does not exist` on every kiosk refresh — until someone restarted it.
The kiosk (`display.vue`) says so when it can't refresh, instead of going blank.

### Migrations (`sql-schema/migrations/`)
| File | Adds |
|------|------|
| 001-add-staffing-targets | `staffing_targets` table (Automated Builder demand) |
| 002-add-schedule-requests | `schedule_requests` unified request table |
| 003-add-team-settings | `team_settings` key/value config |
| 004-add-password-reset-tokens | `password_reset_tokens` (self-service reset) |
| 005-fix-meter-parent-lookup | fixes `validate_assignment_training` Meter parent lookup |
| 006-add-coverage-requirements | `lunch_coverage_required` / `break_coverage_required` on job_functions |
| 007-add-team-blocked-dates | `team_blocked_dates` table |
| 008-add-missing-columns | `user_profiles.employee_id`, `job_functions.exclude_from_targets`, `preferred_assignments.am/pm_job_function_id` |
| ~~009-backfill-orphaned-team-data~~ | **DELETED from the repo** (commit c7ed85d, Jun 2026). It was a one-time NULL-team backfill that hardcoded the `domestic` team name. The gap in numbering is intentional — do not create a new `009`. Orphaned `team_id = NULL` rows may still exist on installs whose team is named otherwise; see Multi-Tenancy. |
| 010-add-job-function-surplus-controls | `job_functions.max_headcount` (per-hour ceiling) + `surplus_overflow` (preferred surplus sink) — drove the Automated Builder; unread since Jan 2027. Additive/idempotent; multi-team safe. |
| 011-add-request-types | extends `schedule_requests_request_type_check` to add `leave_on_time` + `arrive_late`. Drop+recreate constraint (idempotent); multi-team safe. |
| 012-explicit-half-assignments | **one-time** backfill (guarded by `_data_backfills` marker): sets NULL `am`/`pm_job_function_id` to `job_function_id` so a NULL half can newly mean "not pinned". Preserves prior behavior; multi-team safe; never re-runs (would clobber intentional NULLs). |
| 013-add-required-assignment-blocks | `preferred_assignment_blocks` table — explicit per-block times for required assignments. Additive only (no backfill); builder reads blocks if present, else legacy AM/PM. Multi-team safe. |
| 014-remove-database-cleanup | Drops `cleanup_old_schedules_with_logging()`, `get_cleanup_stats()`, `cleanup_log`, `cleanup_status`. **Deliberately KEEPS** `schedule_assignments_archive` + `daily_targets_archive` — they hold real history and the CSV export still reads them. |
| 015-add-performance-tracking | `performance_errors` + `performance_notes` tables (admin-only picking-error log and review notes; feed the Employee Overview). |
| 016-add-note-tag | `performance_notes.tag` — powers the quick-add note buttons. |
| 017-lower-assignment-minimum | Lowers the `check_schedule_assignment_min_duration` CHECK from 30 to **15** minutes so supervisors can make manual quarter-hour tweaks. The V2 builder still only *emits* 30-min-or-longer blocks — the gap between the two floors is intentional. |
| 018-add-staffing-priority | `job_functions.staffing_priority` (integer, CHECK 1–5, default 3) — business priority for the **V2** builder. Default 3 means existing behaviour is unchanged until someone sets a value, so this migration cannot alter a schedule on its own. Unread since Dec 2026 (SCHEDULE-BUILDER.md → Why staffing priorities were removed). |
| 019-add-attendance-points | `attendance_points` table (half or full point on a date, optional note; CHECK `points IN (0.5, 1.0)`). Admin-only via the API, summed per period on the Employee Overview. Additive; multi-team safe. |
| 020-add-employee-upi | `employees.upi` (digits only, CHECK; unique per team via a partial index). Typed at the kiosk to look up one's own requests. Additive; multi-team safe. |
| 022-add-audit-log | `audit_log` table — the change log: who approved / rejected / deleted a request, added or removed a PTO day, attendance point, note or error, with a plain-language summary and before/after snapshots. Written in the same transaction as the change; no update/delete route. Additive; multi-team safe. |
| 021-add-team-lead-role | `user_profiles.is_team_lead` — the Team Lead / Coordinator role flag. No data change and no exclusivity CHECK on purpose: existing accounts keep their flags, so nobody is locked out on deploy; the user endpoints enforce one-role-per-account from here on. |
| 023-add-job-function-training-target | `job_functions.training_target` (integer, nullable, CHECK ≥ 0) — the Training Matrix goal: the fewest trained people wanted on shift in any hour the job is worked. Informational; the builder never reads it. NULL for every existing row, so it changes nothing on deploy. Additive; multi-team safe. |
| 024-same-team-references | Walls the teams off in the database: `UNIQUE (id, team_id)` on employees, job_functions, shifts and preferred_assignments; 27 composite foreign keys `<table>_<column>_same_team` (ON DELETE mirrors the existing single-column keys) added NOT VALID, then validated one by one — a key the data already breaks stays NOT VALID and the boot log prints a `WARNING` naming it, nothing is rewritten; `team_id` NOT NULL where the table is clean; 10 indexes for 5–10 sites (e.g. `idx_sa_team_date`). Pre-flight query: `RANCHER-DEPLOYMENT.md` → multi-site readiness. Also: 011 and 017 now leave their CHECK alone when it's already right, instead of dropping and re-adding it on every boot. |
| 025-team-timezone | `teams.timezone` (text, NOT NULL, default `America/Chicago`) and `validate_shift_swap_date()` judging "past" at the team's zone (falls back to the server date if the zone is unknown). Every existing team starts on Central; a Super Admin sets each in Users → Teams. Additive; multi-team safe. |
| 026-password-changed-at | `user_profiles.password_changed_at` (NULL for everyone, so nobody is signed out on deploy) — `server/middleware/auth.ts` refuses a session issued before it; and `audit_log` accepts `entity_type = 'account'` (password resets and changes, never the password). The CHECK is replaced only when it doesn't already allow `account`, like 011. Additive; multi-team safe. |
| 027-user-teams | `user_teams (user_id, team_id)` — an account's EXTRA teams (Supervisors and Team Leads; `user_profiles.team_id` stays the home team). Starts empty, so nobody reaches another team until a Super Admin assigns one; deleting a team or an account removes its rows. Additive; multi-team safe. |
| 028-employee-leaves | `employee_leaves` — a leave of absence per person: `start_date`, `end_date` (NULL = return date not known), optional `notes` (≤ 500), same-team composite FK to employees (ON DELETE CASCADE); `audit_log` accepts `entity_type = 'leave'` (CHECK replaced only when it doesn't already allow it, like 026). Starts empty. Read through `server/utils/leave.ts`; see PTO-AND-REQUESTS.md → Leave of absence. Additive; multi-team safe. |
| 029-sites | `sites` (name unique ignoring case) and `teams.site_id` (nullable FK, `ON DELETE RESTRICT`, indexed). Starts empty and **backfills nothing**: a Super Admin puts teams in sites in Users → Teams. Only Supplies Management reads it ([SUPPLIES.md](./SUPPLIES.md)). Additive; multi-team safe. |
| 030-supplies-coordinator-role | `user_profiles.is_supplies_coordinator` (boolean, NOT NULL DEFAULT false) — the fifth role flag. No account changes on deploy. Additive; multi-team safe. |
| 031-supplies | `supply_vendors`, `supplies`, `supply_changes`, all keyed by `site_id` (`ON DELETE RESTRICT`, so a site with supplies data can't be deleted); case-insensitive unique names per site; CHECKs on min ≤ max and the other quantities; a supply's vendor must be at its site (composite FK, like 024). All empty; entered by hand on the Supplies page ([SUPPLIES.md](./SUPPLIES.md)). Additive; multi-team safe. |
| 032-supply-counts-orders | The weekly count (`supply_counts`, `supply_count_lines`), orders (`supply_orders`, `supply_order_lines` with the price paid), deliveries (`supply_receipts`) and confirmed-date history (`supply_order_date_changes`), all keyed by `site_id` with same-site composite FKs (adds `UNIQUE (id, site_id)` on `supplies`). Counted / ordered supplies and vendors are `ON DELETE RESTRICT`. All empty. Additive; multi-team safe. |
| 034-supply-log-count-day | `supply_log` (the Supplies change log), `sites.supply_count_weekday` (default 1 = Monday, CHECK 0–6) + `sites.supply_count_day_from`, and `supply_count_lines.first_counted_on`. One data change, behind the `_data_backfills` marker `034-first-counted-on`: lines already counted get the date they were saved at the site's zone (dev data only — no work DB has supply tables yet). Additive; multi-team safe. |
| 033-supply-options | `supply_options` (site_id, kind `uom`/`category`, name, sort_order; unique per site + kind ignoring case) and `sites.supply_options_seeded` (default false). **No data change in the migration**: a site's lists are seeded by the app the first time they're read (defaults + values its supplies already use), then flagged, so a removed option never returns on a re-run. Additive; multi-team safe. |
| 035-site-manager-role | `user_profiles.is_site_manager` (boolean, NOT NULL DEFAULT false) — the sixth role flag: a Supervisor's rights plus Site Metrics ([SITE-METRICS.md](./SITE-METRICS.md)). No account changes on deploy. Additive; multi-team safe. |
| 036-employee-worker-info | `employees.is_contractor` (default false), `start_date`, `became_employee_on`, and `employee_separations` (last day, reason CHECK, was_contractor, notes, reactivated_on, who recorded it; same-team composite FK). Everyone starts as an employee with no start date and no separations. Additive; multi-team safe. |
| 037-absence-flags | `schedule_requests.is_protected_sick`, `pto_days.is_protected_sick` (both NOT NULL DEFAULT false) and `pto_days.is_unplanned` (NULL). Constant defaults, so no table rewrite. History reads as planned except call-ins. Additive; multi-team safe. |
| 038-site-metrics-settings | `sites.attrition_counts` (default `employees`, CHECK), `sites.goal_unplanned_pct`, `sites.goal_attrition_pct`, `teams.target_headcount` (all NULL = none, CHECKed ranges). Nothing set on deploy. Additive; multi-team safe. |
| 039-supply-work-days | `sites.supply_work_days` (smallint[] NOT NULL DEFAULT `{1,2,3,4,5}`, CHECK 1–7 days in 0–6) — the days the site uses supplies, set by a Supervisor in Supplies → Settings. Every site starts on Monday–Friday, what the arithmetic assumed. Additive; multi-team safe. |
| 040-purchase-requests | `purchase_requests` (site-wide; status with date CHECKs). Widens `supply_log`'s area CHECK (`request`) and action CHECK (`order`, `decline`) only where they're the old ones; also replaces `purchase_requests_ordered` where a first dev-only version of the file left it (a declined request may keep its order date). All guarded, re-run safe. Starts empty. Additive; multi-team safe. |
| 041-vendor-order-method | `supply_vendors.order_method` (text NULL, CHECK 1–60), `supply_options`' kind CHECK widened to `order_method` (only where it's the old one), `sites.supply_option_kinds_seeded` (text[] NOT NULL DEFAULT `{}`). One-time step behind marker `041-option-kinds-seeded`: sites whose lists were already filled get `{uom,category}`, so only the new How to order list (Ariba, Email, Website) is filled on next read — a removed UofM or category never returns. Every vendor starts Not set. Additive; multi-team safe. |
| 042-supply-packaging | `supplies.pallet_cases` (integer NULL, CHECK 1–100,000), `supplies.order_unit` (text NOT NULL DEFAULT `uom`, CHECK length 1–30; constant default, no rewrite) and `supplies.order_unit_size` (numeric NULL, > 0), plus CHECK `supplies_order_unit_size` (`uom` or a size). Every existing supply sells by its UofM, so its MoQ means what it did. A first dev-only version (units limited to uom/case/pallet) is upgraded in place: its two CHECKs are replaced by name and its case/pallet rows get their size once (marker `042-order-unit-size`). All guarded, re-run safe. Additive; multi-team safe. |
| 043-order-suggestions | `supply_order_suggestions` (To order: what the weekly count suggests ordering, one row per supply). Starts empty; counts entered before it suggest nothing until saved again. Additive; multi-team safe. |
| 044-request-for-whom | `purchase_requests.requested_for` (text NULL, CHECK 1–120) — who a requested item is for; required on new requests by the server, none on older ones. Additive; multi-team safe. |
| 045-supply-corrections | `supply_count_lines.stock_on` / `stock_at` (when the counted amount is true, apart from `first_counted_on`, the On time badge); `supply_receipts.voided_*` + `void_reason` (a corrected delivery is voided, never erased — **every read must say `voided_at IS NULL`**); `request_id` on `supply_orders` and `supply_receipts` (one press, one record); `supply_order_suggestions.estimated`; new `supply_closed_days` (site_id, day, name). Fills `stock_on` / `stock_at` once for lines already counted (marker `045-stock-on`). Additive; multi-team safe. |
| 046-supply-battery | `sites.supply_weeks_per_bar` (numeric(3,1) NOT NULL DEFAULT 1, CHECK 0.5–12): how many weeks of stock one bar of the battery on Supplies → Stock stands for. Constant default, no rewrite; only how a list looks. Additive; multi-team safe. |
| 047-view-only-role | `user_profiles.is_viewer` (NOT NULL DEFAULT false) and `user_view_access (user_id, team_id, page)`, empty — the View only role ([ROLES.md](./ROLES.md)). Nobody's access changes on deploy; deleting a team or an account removes its rows. Additive; multi-team safe. |
| 048-attrition-over | `sites.attrition_over` (text NOT NULL DEFAULT `last_12_months`, CHECK, or `year_to_date`) — what Site Metrics' attrition rate covers ([SITE-METRICS.md](./SITE-METRICS.md)). Every site starts on the last 12 months. Additive; multi-team safe. |
| 049-attendance-checks | `attendance_checks` and `attendance_marks` (who was at each shift's stand-up or a roll call, and when), `schedule_saves` (who saved a day last), and `attendance_mark` in the change log's allowed kinds — [SCHEDULE-PAGE.md](./SCHEDULE-PAGE.md). Three new empty tables; nothing existing changes |
| 050-error-log-uploads | Uploading the Excel pick-error log ([ERROR-LOG.md](./ERROR-LOG.md)): `error_uploads`, `error_log_people`, `error_log_jobs`, `error_log_ignored`, all empty, and `upload_id`, `log_key`, `log_operation`, `delivery_number` on `performance_errors` (NULL on every existing row). Needs Postgres 14 or later (`datemultirange`). Additive; multi-team safe. |
| 051-supervisor-notes | `performance_notes.written_by_supervisor` (NULL on every existing note): a supervisor's note is hidden from Team Leads. Additive; multi-team safe. |
| 052-own-min-max | `supplies.own_min_max` (false on every supply: the app may suggest a min and max; true = the site keeps its own) and `supply_order_suggestions.early` (added to To order before it reached its min). Changes no number. Additive; multi-team safe. |
| 053-supply-count-changes | `supply_count_changes`: each time a counted number is changed or cleared, the old and new number, who and when, for "corrected after the due day" in Past counts. Starts empty. Additive; multi-team safe. |
| 054-order-line-not-coming | `supply_order_lines.not_coming_qty` (0 on every line): what a vendor can't send after all, taken off `qty_ordered`, which may now be 0. The CHECK on the quantity is replaced by one that allows that |
| 055-home-look | `user_profiles.home_look` (NULL on every account until the person picks): the background they chose for Home, so it's there on every computer. Additive; multi-team safe. |

---

## Environment Variables

| Variable | Required | Purpose |
|----------|----------|---------|
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `DATABASE_SSL` | no | `false` for in-cluster DB; otherwise TLS is used |
| `DATABASE_SSL_REJECT_UNAUTHORIZED` | no | `false` to allow self-signed DB certs |
| `JWT_SECRET` | yes | JWT signing secret (must be ≥ 32 chars) |
| `NODE_ENV` | recommended | `production`. It no longer decides the cookie's `Secure` flag: that follows the request's protocol (HTTPS, or `X-Forwarded-Proto: https`) |
| `APP_URL` | no | Base URL for password reset links, read at run time (e.g. `https://scheduling.yourcompany.com`). Before Sep 2026 only the build-time value counted, so reset emails linked to `http://localhost:3000` |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NAME` | no | First-boot admin seed (only when `user_profiles` is empty) |
| `SMTP_HOST/PORT/USER/PASS/FROM` | no | Email for "Forgot your password?" links. Without HOST, USER and PASS the page says to ask a supervisor (the Users page) instead of promising a link. `FROM` must be a proper address, `name@site.com` or `Operations Hub <name@site.com>`: since nodemailer 11 a badly written one is refused and no email goes out |

---

## Development

```bash
npm install          # Install dependencies
npm run dev          # Start dev server (localhost:3000)
npm run build        # Production build
npm run seed:first-user    # Create initial admin user (local/manual)
npm run seed:test-data     # Seed a 50-person demo team (local DBs only — see the guard note above)
```

### Docker
```bash
docker compose up        # Starts app + PostgreSQL (app self-bootstraps schema + admin)
```

---

**Last Updated**: October 2026

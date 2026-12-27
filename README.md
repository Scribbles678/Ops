# Operations Hub

A web-based scheduling application for distribution center operations. Built with Nuxt 4, Vue 3, PostgreSQL, and Tailwind CSS. Runs as a Docker container with no external service dependencies.

## Features

- **Daily Schedule Management** - Visual grid editor for employee assignments with 15-minute granularity
- **Automated Schedule Builder** - Generates the day from staffing targets, training, shifts, required assignments, approved PTO and shift swaps. Deterministic (no LLM, no solver): 96 x 15-minute slots, a cost function over every candidate, pre-flight feasibility, per-gap explanations, then a pass over the finished day that splits each full day between two jobs, changing at a break or lunch. Targets are a minimum, so surplus labour is deployed (with per-function caps and overflow sinks) rather than parked. It asks before replacing a day that already has a schedule, and names any required assignment it could not place
- **Training Matrix** - Team Setup tab: how many people trained on each job are on shift each hour, against a trained goal per job (hours below it show orange)
- **Employee Overview** - Per-employee page: attendance day by day, absence rates and attendance points beside the team's, picking errors, jobs worked, and performance notes for reviews
- **Change Log** - Read-only audit of every manual change to a person's record (request approvals/rejections/deletions, hand-entered time off, attendance points, notes, errors) with who did it — for Supervisors, on the PTO Calendar and the Employee Overview
- **Staffing Targets** - Set target headcount per job function per hour in a grid UI
- **Employees & Training** - Track which employees are trained for which job functions, with auto-save
- **Required Assignments** - Pin specific employees to specific functions for explicit time blocks (legacy AM/PM rows honoured by splitting at lunch)
- **PTO Calendar** - Week/month calendar of approved time off and leaves of absence, with per-day hours itemised by source (approved / call-in / manual / leave) and an admin override workflow
- **Schedule Requests** - Unified pipeline for PTO (full/partial), leave-early, leave-on-time, arrive-late and shift swaps, decided instantly by a rule engine (business-day notice, per-week limits, team PTO-hour caps by weekday, blocked dates). One absence per person at a time: a duplicate or overlapping day off is refused, not double-counted. Saturdays and Sundays count only where the site works them (per-team **Open** toggle); a multi-day request skips closed days
- **Leave of Absence** - Supervisors put someone on leave for a date range (or with no return date yet): they're off all day everywhere the schedule is read and requests for those days are refused, until it ends on its own. Saving one cancels time off already booked inside it. Each team chooses whether leave counts toward its daily time-off limit
- **Active / Inactive employees** - Deactivating someone who has left keeps their history; they're listed under Inactive on Team Setup with Reactivate
- **Shift Swap Tracking** - Record and manage shift swaps between employees
- **Copy Schedule** - Replace a target day with today's schedule, trimmed around that day's time off and leaving swapped people off by name
- **Staff self-service** - From the kiosk, an employee types their UPI to see their own requests and whether they were approved
- **Display Mode** - The iPad on the operations floor: today's schedule with the job each person is on now, refreshed every 2 min, sized for reading at a distance
- **Multi-Tenant Teams** - Data isolation by team enforced on every request and by same-team foreign keys in the database; an account with no team is refused all data. Each team has its own time zone, rules and weekend days. A Supervisor or Team Lead can be given extra teams and changes between them in the bar at the top of every page
- **Sites** - A Super Admin groups teams into sites (Users → Teams). Site-wide data — so far only Supplies Management — is shared by every team at the site
- **Supplies Management** - Each site's operating supplies, run by a Supplies Coordinator and watched by supervisors: the **weekly count** on a phone (expected against counted, safe through lost Wi-Fi), **orders** the count builds by itself, deliveries and vendors' dates, **purchase requests**, a run-out projection and chart for every supply, monthly reports and a full change log ([docs/SUPPLIES.md](docs/SUPPLIES.md))
- **Authentication** - JWT-based auth with HttpOnly cookies; five exclusive roles (Super Admin, Supervisor, Team Lead / Coordinator, Supplies Coordinator, Kiosk) — an account with no role can do nothing. A password change or reset signs the account out everywhere and is recorded in the change log

## Tech Stack

- **Frontend**: Nuxt 4 / Vue 3 / Tailwind CSS
- **Backend**: Nitro server (file-based API routes with method suffixes)
- **Database**: PostgreSQL 16 (direct `pg` library, no ORM)
- **Auth**: Custom JWT with bcrypt password hashing
- **Deployment**: Docker (multi-stage build), Kubernetes/Rancher ready

## Quick Start (Local Development)

### Using Docker Compose (recommended)

```bash
# Start the app + database
docker compose up -d

# First time only: seed the admin user
docker compose run --rm seed

# Open in browser
open http://localhost:3000
```

Default login: `admin@example.com` / `admin123` with `npm run dev`, `local-admin-only` with `docker compose` (a built app never uses `admin123`)

### Manual Setup

```bash
# Prerequisites: Node.js 22 or newer (the server image runs 24), PostgreSQL 16+

# Install dependencies
npm install

# Set up environment
cp .env.example .env
# Edit .env with your DATABASE_URL and JWT_SECRET

# Run the database schema
psql $DATABASE_URL -f sql-schema/setup.sql

# Seed the first admin user
node scripts/seed-first-user.js

# Start dev server
npm run dev
```

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://postgres:postgres@localhost:5432/scheduling` |
| `DATABASE_SSL` | Enable SSL for DB connection | `false` |
| `JWT_SECRET` | Secret for signing auth tokens (32+ chars) | `dev-secret-...` (change in production) |
| `NODE_ENV` | `development` or `production` | `development` |

## Pages & Routes

| Route | Description |
|-------|-------------|
| `/` | Home: a background each person picks for themselves |
| `/login` | Login page |
| `/schedule/tomorrow` | Create Schedule: build or copy a day and see it before saving; staffing targets and required assignments are tabs (`?tab=`) |
| `/schedule/[date]` | View/edit schedule for a specific date: by person, or by job (`?view=jobs`) |
| `/schedule-old/[date]` | The same schedule in its old look, hidden: nothing links to it |
| `/details` | Team Setup: employees & training (auto-saves), Training Matrix (trained people per hour vs a goal), jobs, shifts, daily hours goal, request rules (`?tab=`) |
| `/training` | Redirects to `/details?tab=employees` |
| `/pto-calendar` | PTO calendar (week/month) + request approval workflow |
| `/employee-overview` | One employee's attendance, work, errors and review notes (`?employee=&period=&tab=`) |
| `/display` | The display board (read-only, refreshed every 2 min) |
| `/account` | My account: your details and password |
| `/users` | Users: who can sign in, and as what (Supervisors and up); a Super Admin's teams and sites (`?tab=teams`) |
| `/settings` | Leads old links to the three places it was split into |
| `/admin/business-rules` | Redirects to `/schedule/tomorrow?tab=targets` |

## Project Structure

```
scheduling-app-v2/
├── components/
│   ├── audit/                # ChangeLogModal — the read-only change log
│   ├── employee/             # The Employee Overview's tabs and windows
│   ├── schedule/             # Schedule grid, shift groups, assignment cards
│   ├── schedule-requests/    # Request form modal (new request / check my requests) + result banner
│   └── team/                 # EmployeesTraining and TrainingMatrix — two Team Setup tabs
├── composables/              # Shared reactive logic
│   ├── useScheduleBuilderV2.ts   # The schedule builder (drives utils/scheduleEngineV2/)
│   ├── useAuth.ts                # JWT authentication
│   ├── useEmployees.ts           # Employee CRUD + training
│   ├── useJobFunctions.ts        # Job function CRUD
│   ├── useSchedule.ts            # Schedule assignments CRUD
│   ├── useStaffingTargets.ts     # Loads the staffing targets
│   ├── usePreferredAssignments.ts # Required/preferred assignments
│   ├── usePTO.ts                 # PTO management
│   ├── useScheduleRequests.ts    # Unified PTO/leave-early/shift-swap requests
│   ├── useShiftSwaps.ts          # Shift swap tracking
│   ├── useLaborCalculations.ts   # Hours/staffing calculations
│   ├── useTeam.ts                # Team management
│   ├── useTeamSettings.ts        # Per-team settings (request-rule limits)
│   └── useTeamBlockedDates.ts    # Per-team blocked dates for request auto-rejection
├── pages/                    # File-based routing
│   ├── admin/                # Admin pages
│   ├── schedule/             # Schedule pages
│   └── ...
├── server/
│   ├── api/                  # Nitro API routes (method suffix convention)
│   │   ├── employees/
│   │   ├── job-functions/
│   │   ├── schedule/
│   │   ├── staffing-targets/
│   │   ├── shifts/
│   │   ├── pto/
│   │   ├── pto-calendar/
│   │   ├── schedule-requests/
│   │   ├── team-settings/
│   │   ├── team-blocked-dates/
│   │   ├── attendance-points/
│   │   ├── audit-log/
│   │   └── ...
│   ├── plugins/
│   │   └── bootstrap.ts      # On-boot self-setup: schema + migrations + first admin
│   └── utils/
│       ├── db.ts             # PostgreSQL connection pool
│       ├── authorize.ts      # Auth middleware (JWT verification)
│       ├── jwt.ts            # Token signing/verification
│       ├── ptoHours.ts       # Single source for PTO-hour accounting
│       ├── ptoUsage.ts       # Team PTO hours already committed per date
│       ├── requestRules.ts   # Auto-approval rule engine
│       ├── auditLog.ts       # logChange() — writes the change log inside the caller's transaction
│       ├── upi.ts            # Employee UPI validation
│       └── email.ts          # Email utilities
├── utils/
│   ├── roles.ts              # The seven roles, defined once (server + client)
│   ├── ptoDisplay.ts         # Single source for reading/displaying a pto_days row
│   ├── requestDisplay.ts     # Single source for labelling a schedule_requests row
│   ├── localDate.ts          # "Today" as a local calendar date (never UTC)
│   └── scheduleEngineV2/     # The schedule engine (types, slots, prepare, engine, smooth)
├── sql-schema/
│   ├── setup.sql             # Full database schema (applied once on empty DB)
│   ├── migrations/           # 001–047 incremental migrations (applied on boot; no 009)
│   └── ...                   # Individual table schemas for reference
├── scripts/
│   ├── seed-first-user.js    # Create initial admin account
│   ├── seed-test-data.js     # 50-person demo team (local only; --reset is destructive)
│   ├── sim-builder.mjs       # Engine harness (real engine, real data, quality metrics)
│   ├── seed-builder-mock.mjs # A 45-person team for testing the builder (local only; --clear)
│   ├── seed-pto-mock.mjs     # Mock PTO data for the calendar (local dev; --clear removes it)
│   ├── seed-supplies-mock.mjs # A mock Supplies site with 26 weeks of work (local only)
│   ├── check.mjs             # npm run check: every automatic check, in one command
│   ├── take-turns.mjs        # One full check at a time on a PC; the next one waits
│   ├── check-screens.mjs     # Every screen at eight widths: nothing scrolls sideways
│   └── ui-smoke.mjs          # Browser smoke test (screenshots + JS-error check)
├── docker-compose.yml        # Local development stack
├── Dockerfile                # Multi-stage production build
└── docs/                     # Documentation
    ├── CONTEXT.md            # Architecture, data model, auth, deployment
    ├── SCHEDULE-BUILDER.md   # The schedule builder, in depth
    ├── PTO-AND-REQUESTS.md   # PTO hours, request rules, availability
    ├── ROLES.md              # Roles, permissions matrix, team isolation
    ├── SUPPLIES.md           # Supplies Management: decisions, access, plan, rules
    ├── TESTING.md            # How to verify a change (four tiers, harnesses, fixtures)
    └── RANCHER-DEPLOYMENT.md # Production deployment guide
```

## Database Schema

Core tables:

| Table | Purpose |
|-------|---------|
| `sites` | Groups teams in one building; owns site-wide data (Supplies Management) |
| `supply_vendors` / `supplies` | A site's vendors and supplies (min, max, usage, MoQ, case pack, price, part numbers) |
| `supply_changes` | Who changed a supply's min, max, daily usage, price or active, and when |
| `supply_counts` / `supply_count_lines` | The weekly count: expected vs counted per supply, notes, on time or late (with the reason) |
| `supply_orders` / `supply_order_lines` / `supply_receipts` | Orders per vendor with the price paid, deliveries (partial ones too), closed orders with the reason |
| `supply_order_date_changes` | Every change to an order's vendor-confirmed arrival date |
| `teams` | Multi-tenant team isolation; `site_id` = its site |
| `user_profiles` | User accounts with exactly one role flag, password hashes, optional employee link |
| `password_reset_tokens` | Self-service password reset tokens |
| `team_settings` | Per-team configuration (request-rule limits) |
| `team_blocked_dates` | Dates that auto-reject PTO/leave-early requests |
| `employees` | Employee records (name, shift, active status, UPI) |
| `job_functions` | Job roles with colors, headcount caps, surplus overflow, training target |
| `employee_training` | Which employees are trained for which functions (junction table) |
| `shifts` | Shift definitions with break/lunch times |
| `schedule_assignments` | Daily employee-to-function assignments |
| `schedule_assignments_archive` | Frozen history from the removed cleanup feature (read by CSV export) |
| `staffing_targets` | Target headcount per function per hour (drives Automated Builder) |
| `preferred_assignments` | Required/preferred employee-function pairings (AM/PM-aware) |
| `pto_days` | PTO records by employee and date |
| `schedule_requests` | Unified PTO / leave-early / shift-swap workflow with auto-approval |
| `shift_swaps` | Shift swap records |
| `daily_targets` | Daily production targets |
| `daily_targets_archive` | Frozen history from the removed cleanup feature |
| `target_hours` | Default target hours per job function |
| `performance_errors` | Picking errors, typed in or uploaded from Excel (docs/ERROR-LOG.md) |
| `performance_notes` | Review notes with quick-add tags |
| `attendance_points` | Half or full attendance points per employee per date |
| `audit_log` | The change log: who changed what, when, with a plain summary and before/after snapshots (append-only) |
| `business_rules` | Legacy staffing rules (replaced by staffing_targets) |

## Automated Schedule Builder

One deterministic pipeline (not an LLM, no solver) —
[utils/scheduleEngineV2/](utils/scheduleEngineV2/), driven by
[composables/useScheduleBuilderV2.ts](composables/useScheduleBuilderV2.ts):
96 x 15-minute slots, cost-function placement, per-gap explanations, and a pass that
splits full days between two jobs at a break, started with Build schedule on the
Create Schedule page. You see the day first; nothing is saved until you press Save.

> Two earlier engines are gone: "V1" (deleted Aug 2026) and a "period engine", the
> "Builder V2" card (removed Sep 2026). The `V2` still in the file names is history,
> not a choice — there is nothing to switch between.

**Per-hour `staffing_targets` are a minimum, not a cap** — once targets are met,
surplus labor is deployed so workers aren't idle, and over-target staffing is
reported rather than suppressed.

Inputs: `staffing_targets` + `employee_training` + `preferred_assignments` +
`shifts` (with lunch/break times) + `job_functions` + `pto_days` and `shift_swaps` for the
target date.

Outputs: `{ schedule, actions, warnings, errors, gaps, overTarget }` — reviewed in a
modal that leads with `actions` (things a person must fix), then written via a
transactional delete + insert.

**Full algorithm detail: [docs/SCHEDULE-BUILDER.md](docs/SCHEDULE-BUILDER.md).**

## Deployment

See [docs/RANCHER-DEPLOYMENT.md](docs/RANCHER-DEPLOYMENT.md) for production deployment instructions on Rancher/Kubernetes.

## Validation Rules

- Employees can only be assigned to functions they're trained for (enforced by DB trigger)
- Assignment duration must be at least 15 minutes (enforced by DB constraint). The builder itself only generates blocks of 30 minutes or longer; the shorter floor exists so supervisors can make manual quarter-hour tweaks
- Assignments must fall within shift boundaries
- Multi-tenant data isolation via `team_id` on all tables

## License

Internal use. All rights reserved.

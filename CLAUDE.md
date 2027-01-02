---
description: scheduling-app-v2 project context, architecture, and coding standards
alwaysApply: true
---
# CLAUDE.md — Operations Hub

Guidance for working in this repo. Keep this file tight and high-signal; put depth in `docs/`.
**Every change updates the matching `docs/` file in the same commit** (and this file, when architecture, the data model or the builder changes). Git refuses a commit that doesn't: section 6 below.

## What this is

A self-hosted, multi-tenant **distribution-center workforce scheduling app** (internal tool, Abbott-branded). Nuxt 4 SPA + Nitro API + PostgreSQL 16, single container + Postgres. Deployed on Rancher/Kubernetes. Treat it as a production app at work — real schedules depend on it.

**Read `docs/CONTEXT.md` first** — architecture, data model, auth, deployment. Then, by area:

| Doc | When |
|---|---|
| `docs/CONTEXT.md` | Architecture, directory map, data model, triggers, migrations ledger, env vars |
| `docs/SCHEDULE-BUILDER.md` | **Anything touching the schedule builder.** The pipeline, the cost function, the smoothing pass, required assignments, how to validate a change |
| `docs/PTO-AND-REQUESTS.md` | **Anything touching PTO, requests, availability or the Employee Overview.** The hours model and the shared modules |
| `docs/ERROR-LOG.md` | **Anything touching picking errors, uploading the Excel error log, or the error rate.** What the sheet needs, what an upload does, how the rate is worked out |
| `docs/SCHEDULE-PAGE.md` | **Anything touching the Schedule page (`schedule/[date].vue`), attendance or printing.** Who counts as here, what late means, two leads saving one day |
| `docs/ROLES.md` | **Anything touching roles, access or accounts.** Who may do what, the View only role and its pages, team isolation |
| `docs/SUPPLIES.md` | **Anything touching Supplies Management, sites or the Supplies Coordinator role.** Decisions, access, the plan, the projection rules |
| `docs/STAFFING-OUTLOOK.md` | **The Staffing Outlook** (rebuilt Dec 2026; not in the side menu since Jan 2027, kept for later): the days ahead when the people in can't meet the Staffing Targets, whatever the reason, and who's off. The counting is `utils/staffingGaps.ts` (pure, tested), not the builder's engine |
| `docs/SITE-METRICS.md` | **Anything touching Site Metrics, the Site Manager role, contractors / start dates / leaving reasons, protected sick time or planned vs unplanned.** Decisions, the data and where it's entered, how every number is worked out |
| `docs/HOW-TO-GUIDES.md` | **The how-to guides** (`/how-to`): their words, their pictures, and taking the pictures again when a screen a guide shows has changed |
| `docs/UI-STANDARD.md` | **Any screen.** The rules and shared pieces: no sideways scrolling at any width, one main button, the one table, few and plain words. `docs/UI-CLEANUP.md` is how a page is brought up to it, and which pages have been |
| `docs/TESTING.md` | **How to verify a change.** The four tiers, the engine harness, the browser smoke test, multi-tenancy checks |
| `docs/RANCHER-DEPLOYMENT.md` | Deploying |

Each topic has exactly one home. If you find yourself restating an algorithm in a second file, link instead — the builder used to be documented in three places and all three drifted.

---

## How I should work on this codebase

**Tradeoff:** these bias toward caution over speed. For trivial tasks, use judgment. For anything touching the schedule builder, multi-tenancy/`team_id`, auth, or DB schema/migrations, follow them strictly.

### 1. Think before coding
**Don't assume. Don't hide confusion. Surface tradeoffs.**
- State assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them — don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- Before a change that ships to the deployed app, know what it touches: which endpoints, which tables, whether it needs a migration. This file + `docs/CONTEXT.md` are the map; if the map is wrong, fix it as part of the change.

### 2. Simplicity first
**Minimum code that solves the problem. Nothing speculative.**
- No features beyond what was asked. No abstractions for single-use code. No config layer/flag/env var for a one-shot fix.
- No error handling for impossible scenarios — only at boundaries (user input, the API edge, DB calls).
- If you write 200 lines and it could be 50, rewrite it. Ask: *would a senior engineer call this overcomplicated?* If yes, simplify.

### 3. Surgical changes
**Touch only what you must. Clean up only your own mess.**
- Don't "improve" adjacent code, comments, or formatting. Don't refactor what isn't broken. Match existing style even if you'd do it differently.
- Remove imports/variables YOUR changes made unused; leave pre-existing dead code (mention it, don't delete it).
- The test: every changed line traces directly to the request.

### 4. Goal-driven execution
**Define verifiable success criteria. Loop until met.**
- "Improve the builder" → "for date X with these targets, output has zero gaps for Picking and no employee scheduled through their lunch; confirm in dev."
- For multi-step work, state a brief plan with a verify step per item. Strong criteria let you loop independently; "make it work" forces constant clarification.

### 5. Verify before done
**`npm run check` first** (needs Docker): stock math, types, build, every migration twice, Supplies' rules and access through the API, every screen at eight widths. In its own container and build folder, so it is safe beside a running dev server.

Run the **smallest verification tier that applies**, then report what ran, what passed, and what was skipped.

| Change | Default check |
|--------|---------------|
| Server / TS / composable / type change | `npm run build`, then `vue-tsc` per `docs/TESTING.md` — **the build does not check types**, and ~220 type errors already exist, so check that yours add none. `npm test` for the stock math and the builder's promises |
| **The schedule builder** | `node scripts/sim-builder.mjs <date>` — replays real DB rows through the real engine and builds exactly what the app would. Run it before and after: the total short must not go up, and watch the JOB CHANGES and DAY IN TWO JOBS lines |
| **UI / page / component** | `node scripts/ui-smoke.mjs` — drives the real browser, fails on any JS error, screenshots every screen. **Then look at the screenshots.** A build compiles a page that renders nonsense |
| SQL / new migration | Apply `setup.sql` + every migration against a throwaway Postgres (below). A bad migration crashloops the pod on deploy |
| Anything writing rows | Confirm `team_id` is stamped via `getWriteTeamId` and the right team can read it back |
| Anything touching `team_id` / scoping | Log in as the Site B fixtures and confirm isolation — see `docs/TESTING.md` |

**Point browser tests at a preview server you start (`node .output/server/index.mjs`
on a spare port), never at the user's `npm run dev`** — a stale `docker compose` app
usually holds port 3000 and pushes their dev server to 3001, and removing a
composable leaves Vite serving 500s until it restarts. **Another Claude session may
be running its own preview in this repo:** check your port is free before starting,
and stop your server by its port or PID, never by matching `server/index.mjs` (that
kills theirs too). Exact commands in `docs/TESTING.md`.

**→ `docs/TESTING.md` is the full guide.** Passing `npm run build` proves only that it
compiles; it says nothing about whether the screen renders correctly or the schedule
got worse.

There is **no SSH/PM2 and no unit tests** here. Changes reach prod only via git → GitHub org → ARC runner → Rancher (pipeline still being finalized). Never claim something is "verified in prod" you didn't run.

### 6. The document is part of the change
**A commit with code and no document is refused** (`.githooks/commit-msg` → `scripts/check-docs.mjs`, which knows which document covers which code). It applies to every agent and person.
- Write what is now true, in the topic's one home, not a diary of what you did. Correct what your change made wrong; delete what it made obsolete.
- Nothing a document says has changed? One line in the commit message: `Docs: none needed, <why>`. Not a way around writing it.
- Never use `--no-verify`. If the hook is silent in your clone, turn it on: `git config core.hooksPath .githooks`.
- A new part of the app gets a document, a row in the table above and in `docs/README.md`, and a line in `AREAS` in `scripts/check-docs.mjs`.

### 7. Finished work goes to `main`
**There is one branch: `main`** (Michael, Dec 2026). No feature branches on GitHub, and nothing left waiting on one.
- When Michael has approved the work and `npm run check` passes, commit it and push to `main`. Don't ask again. Not approved or not passing: it isn't pushed anywhere.
- `git fetch` and merge `origin/main` first, then check what you push. Never force-push `main`.
- Several sessions work here at once. If the main folder holds someone else's unsaved work, build in a worktree beside it, but push with `git push origin HEAD:main`; its local branch is scratch and never goes to GitHub.
- After pushing, bring the main folder up to date (`git pull --ff-only` there): his dev app runs from it. If unsaved work stops that, say whose.
- `main` here is his development GitHub. It reaches real users only when he pulls it into the organization's.

*These guidelines are working if: fewer unrequested changes in diffs, fewer rewrites from overcomplication, and clarifying questions arrive before implementation rather than after a bad deploy.*

---

## Commands

```bash
npm run dev      # local dev server (localhost:3000, falls back to 3001 if taken)
npm run check    # every automatic check in one command (Docker; its own database and build)
npm run seed:supplies   # a mock Supplies site with 26 weeks of work, in the dev database
npm run seed:metrics    # a mock five-team site with two years of Site Metrics data, in the dev database
npm run seed:demo       # that same site with every page full: supplies, schedules, errors, notes (about 45 s)
npm run build    # production build — does NOT check types (vue-tsc: docs/TESTING.md)
docker compose up -d   # app + Postgres locally; app self-bootstraps schema + admin

node scripts/sim-builder.mjs 2026-08-03   # engine harness: real data, the real engine, quality metrics
node scripts/ui-smoke.mjs                 # browser smoke test (needs: npm i --no-save playwright-core)
```

⚠ The `docker compose` **app** service builds from source and is often stale; while it
runs it holds port 3000 and silently pushes `npm run dev` to 3001. `docker compose stop app`
unless you are deliberately testing the container.

Throwaway-Postgres harness for validating SQL/migrations before they ship:
```bash
docker run -d --name throwaway-pg -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=scheduling -p 55432:5432 postgres:16-alpine
# pipe setup.sql then each migration in order through:
docker exec -i throwaway-pg psql -v ON_ERROR_STOP=1 -U postgres -d scheduling
```

---

## Architecture essentials

- **Nuxt 4, SSR disabled** (`ssr: false`). Pages in `pages/`, shared logic in `composables/`, server in `server/`.
- **Nitro file-based API**, method-suffixed: `server/api/<resource>/index.get.ts`, `[id].put.ts`, etc.
- **Raw `pg`, no ORM.** All SQL hand-written and **parameterized** (`$1,$2…`) — never string-concatenate input into SQL. Pool + `query()` + `transaction()` in `server/utils/db.ts`.
- **Auth:** custom JWT in an HttpOnly cookie. `server/middleware/auth.ts` populates `event.context.user` **from `user_profiles` on every `/api` call** — the token only says who you are, so deactivation and team/role changes apply at once — and re-issues the cookie while it's in use (8 h idle; kiosk 30 d). A token issued before `password_changed_at` is refused (migration 026): change a password only through `setPassword()` in `server/utils/password.ts`, which signs the person out everywhere else. The cookie's `Secure` flag follows the request's real protocol (`setSessionCookie` in `server/utils/jwt.ts`); never key it off `NODE_ENV`, which the build fixes to production. `plugins/session.client.ts` turns any 401 into a "sign in again" modal, so a 401 must mean "session gone" — return 400 for a wrong password. Routes gate with `requireAuth` / `requireTeamLead` / `requireSupervisor` / `requireSupplies` / `requireSiteMetrics` / `requireSuperAdmin` from `server/utils/authorize.ts`. Seven exclusive roles (Super Admin, Site Manager, Supervisor, Team Lead / Coordinator, Supplies Coordinator, View only, Kiosk) defined once in `utils/roles.ts`; no role = no access. **View only** (migration 047) opens just the pages ticked per team (`user_view_access`, `VIEW_PAGES`) and saves nothing: `server/middleware/auth.ts` refuses every non-GET, and `getTeamFilter` / `getSiteFilter` refuse its reads unless the route opens itself with `requireView(event, page, gate)`. A GET that saves must skip that when `user.viewing` is set; a screen it can open hides every button and box that saves (`viewOnly` from `useAuth()`). A Site Manager (migration 035) passes every Supervisor check (`canManageTeam`) and only a Super Admin gives or changes that role; only a Site Manager or Super Admin makes someone a Supervisor (`canGiveRole` in `utils/roles.ts`). The Supplies Coordinator (migration 030) reaches Supplies Management only: `getTeamFilter` / `getWriteTeamId` refuse it, so no team route needs its own check. The kiosk (`requireAuth` only) reads the board and files requests; gate anything else with `requireTeamLead`. What it and View only accounts are sent about people goes through `server/utils/boardView.ts`. Supervisors manage their own team's accounts, never a Super Admin's (`assertAccountManageable`). See `docs/ROLES.md`.
- **Frontend talks to the API via `$fetch`** inside composables; components stay thin.

## ⚠️ Multi-tenancy: the #1 gotcha

Every data table has `team_id`. Two helpers, **not interchangeable**:

- **Reads** → `getTeamFilter(user)`: **always `user.team_id`, super admins included.** Used in `WHERE team_id = $X`. Super admins no longer read across every team. `user.team_id` is the team THIS SESSION works in: an account may have extra teams (migration 027, `server/utils/teamMembership.ts`) and works in one at a time, switching in the side menu of every page, which re-issues this browser's session. `user.home_team_id` is the account's own; never treat `user_profiles.team_id` as the caller's team.
- **Install-wide reads** → `readsAllTeams(user)`: the *explicit* opt-out for the genuinely cross-team screens (user management). Never get an unscoped read another way.
- **Site-wide reads** → `getSiteFilter(user)`, **site-wide writes** → `getWriteSiteId(user)`: the `site_id` of the session's team (sites group teams, migration 029). Site Metrics reads site-wide too — and is the one read open to ANY site (`?site=`, for Supervisors and up, Oct 25 2026), because it is counts, rates and team names only, never a person's name; one module, `server/utils/siteMetrics.ts` — see `docs/SITE-METRICS.md`. Only Supplies Management stores site-wide data (every `supply_*` table and `supplies` carry `site_id`, not `team_id`, with same-site composite FKs); everything else stays on the team helpers. Its records are never silently removed: a count is locked once the next one starts, an order is closed with a reason, never deleted, a delivery typed wrong is voided and replaced (`correctDelivery`) — so **every read of `supply_receipts` must say `voided_at IS NULL`** — and every Supplies action goes into `supply_log` through `logSupplyActivity` (`server/utils/supplyLog.ts`), called inside the transaction that makes the change; a new Supplies write must log too. A team with no site gets 403, never an unfiltered read. Supply field rules live once in `server/utils/supplies.ts`; the UofM and Category dropdowns are each site's own lists (`supply_options`, `server/utils/supplyOptions.ts`, edited in Supplies → Settings) — never hard-code a list of them. Every supplies number — on hand, expected, projection, run-out, order-by, status, lead time, usage seen, working days — comes from `utils/supplyMath.ts` (pure, shared by server and page); `server/utils/supplyOutlook.ts` only gathers rows for it. Never recompute one in a component or a route. See `docs/SUPPLIES.md`.
- **No team = no data.** Both helpers throw 403 for an account with no team — reads fail closed rather than returning an unfiltered query, writes fail rather than creating a `team_id = NULL` orphan. Every account must have a team; create-user enforces it. Only super admins may change a team.
- **Writes** → `getWriteTeamId(user)`: ALWAYS `user.team_id`, super admins included. Used to STAMP `team_id` on new rows.
- **Ids a write names must be on the writer's team.** Check every `employee_id` / `job_function_id` / `shift_id` from a request body with `server/utils/teamOwnership.ts` before writing; scope deletes and updates by id with `AND team_id`. Migration 024's composite `(id, team_id)` foreign keys refuse a cross-team row too, so a missed check now fails the save instead of leaking another site's data.
- **"Today" is per team** (`teams.timezone`, migration 025). Server code gets the site's date from `teamToday(db, teamId)` in `server/utils/teamTime.ts` — never `new Date()`, `toISOString()` or `CURRENT_DATE`: the pod runs on UTC, already tomorrow by 7 pm Central.

**Keep reads and writes on the same helper.** New write endpoint → `getWriteTeamId`. New read/scope filter → `getTeamFilter`. They now return the same team, but the names carry the intent and the split is what stops a future "reads everything, writes to one team" bug — which is exactly what broke the builder before Aug 2026.

## Database & migrations

- **Self-bootstrapping** (`server/plugins/bootstrap.ts`): on boot, under a Postgres advisory lock, applies `sql-schema/setup.sql` if absent, then every `sql-schema/migrations/*.sql` in filename order, then seeds the first super admin if `user_profiles` is empty. **Nitro does not await it**, so it waits for the database itself, API calls get 503 until it finishes, and a failure in a built app `process.exit(1)`s — a plain `throw` there is only logged and the app keeps serving a database with no tables (the Sep 2026 `relation "pto_days" does not exist`). Details in `docs/CONTEXT.md`.
- **Every migration must be idempotent** (`CREATE/ALTER ... IF NOT EXISTS`, `ON CONFLICT`, guarded `DO` blocks) — they re-run on every deploy.
- **Adding a migration:** create `sql-schema/migrations/NNN-short-name.sql` (next zero-padded number). Ships in the image, auto-applies next deploy — no manual SQL. **Schema-first:** the migration that adds a column must ship in the same image as the code that writes it.
- **Data-mutating migrations are high-stakes** (they run on every boot and a failure crashloops the pod). Guard one-time data changes with a marker so they can't re-run, and validate on the throwaway Postgres first.
- **DB triggers enforce invariants** — know they'll reject bad writes: employee must be trained for the assigned function (Meter-parent aware), no overlapping assignments per employee/day, **assignment ≥ 15 min** (migration 017; the V2 *builder* still only emits ≥ 30 min — the gap is deliberate), no past-dated shift swaps (past at the team's time zone), and since 024 no reference to another team's employee, job or shift.
- **One bad row fails the whole save.** Builder output is written as a single transaction, so one untrained pin aborts all 200+ assignments. Validate before writing, don't rely on the trigger to sort it out.

## Domain notes that bite

- **"Meter" job functions:** parent `Meter` fans out to children `Meter 1`, `Meter 2`, …; training on parent `Meter` qualifies for any `Meter N`. Matched by regex `/^Meter [0-9]+$/`, scoped to the function's `team_id`. Implemented in BOTH the builder and the `validate_assignment_training` trigger — keep them in sync.
- **Automated Schedule Builder — ONE engine.** `utils/scheduleEngineV2/` (pure, DB-free: `prepare.ts`, then `engine.ts`, which calls `smooth.ts`) + `composables/useScheduleBuilderV2.ts`. Deterministic — no LLM, no solver. 96 x 15-minute slots, cost function. **Per-hour `staffing_targets` are a MINIMUM, not a cap**: after targets are met surplus labour is deployed and over-target is *reported*, not suppressed. A build (or a copy) only shows the day; nothing is saved until Save, via `POST /api/schedule/replace` (transactional delete+insert), which refuses if somebody saved that day since. **Read `docs/SCHEDULE-BUILDER.md` before changing it.**
  - Two engines are gone: "V1" (`composables/useAIScheduleBuilder.ts`, deleted Aug 2026) and a "period engine" (`periodEngine.ts`, the "Builder V2" card, removed Sep 2026 — it let priority 1–2 functions go short). The `V2` in the directory and composable names is that history. The pre-flight "Build Schedule" checklist went with V1, and its successor, a dated coverage preview, was removed in Sep 2026.
  - **The smoothing pass** (`smooth.ts`, Dec 2026) reworks who does what after everyone is placed. In order: the targets; no job left empty and new work staffed in the hour its target goes up; then a full day split between two jobs, changing at lunch or a break; then other jobs than on the last few saved days (`server/utils/recentJobs.ts`). A build is never random; only **Shuffle** on the preview puts luck in, and only into that last step (`shuffle.ts`). No settings: `staffing_priority`, and since Jan 2027 `max_headcount` and `surplus_overflow`, were dropped from the builder and the job form (columns kept, unread), so don't bring a ranking, a limit or a "spare people first" job back without Michael's word. Its prices are `SMOOTHING`, its promises are `tests/builder.test.mjs` (`npm test`).
  - **Required assignments:** each `preferred_assignment_blocks` row uses its OWN job function, and a block the builder cannot place is reported as a thing to fix, never dropped silently. Until Sep 2026 every block got the row's base function, which is why pins looked ignored.
  - `prepare()` reads absences through `describePto()` (every row for the person, not one) and sorts its own inputs, so a build depends on the data alone, not on the order rows were fetched in.
  - Builds are scoped to the caller's current team (Aug 2026). Previously they read every team and wrote to one, which put another site's people on this site's board.
  - The engine returns **`actions`** (a person must fix this) separately from **`warnings`** (context). Each action is `{ message, fix }` — `fix` names where the preview's Fix it goes. The preview leads with actions. Never classify by matching message text.
  - **A failed input load stops the build.** The shared loaders (`useEmployees` etc.) turn a failed request into an empty list, so `loadDay()` in `useScheduleBuilderV2.ts` checks every one and refuses to build rather than schedule without anyone's training, required assignments or time off. The one exception is the past schedules it mixes jobs up from: without them it builds and says so.
  - `scripts/sim-builder.mjs` bundles and calls the **real** engine. It holds no scheduling logic — keep it that way. See `docs/TESTING.md`.
- **PTO hours have exactly one implementation** — `utils/paidHours.ts` (the arithmetic, also behind the Schedule page's tiles) under `server/utils/ptoHours.ts` (with `ptoUsage.ts` and `requestRules.ts`). The approval rule and the availability strip both route through it. They used to compute hours separately and drifted, which made the displayed "hours left" disagree with what approval allowed. `utils/ptoDisplay.ts` is the same deal for *reading* a `pto_days` row — `leave_early` stores a NULL end and `arrive_late` stores `00:00:00` as its start, so anything reading those columns literally gets two of the four types wrong. See `docs/PTO-AND-REQUESTS.md`.
- **One absence at a time.** Every path that records time off (submit, range preview, a supervisor's approval, PTO and call-ins on the schedule page) asks `server/utils/timeOff.ts` whether the person is already off then: an overlap is a 409 and nothing is saved, a call-in replaces what was there. Until Oct 2026 nothing asked, so the same day off was approved and charged twice. A new path that writes `pto_days` or approves a request must use it too. See `docs/PTO-AND-REQUESTS.md`.
- **Leave of absence is not `pto_days`.** A leave (`employee_leaves`, migration 028) is one row with a date range; `leaveDayRows()` in `server/utils/leave.ts` adds an all-day `pto_type 'leave'` row per working day to every "who's off" read (`GET /api/pto/:date`, copy schedule, the PTO calendar). Their ids are `leave:<id>:<date>` — never edit or delete one as time off. A new "who's off" read must add them too. Saturdays/Sundays count only where the team opened them (`open_weekend_days`, `isWorkingDay` in `utils/requestRuleSettings.ts`). See `docs/PTO-AND-REQUESTS.md`.
- **Site Metrics' numbers have one implementation** — `server/utils/siteMetrics.ts`, which prices absences through `getPricedAbsences()` in `ptoUsage.ts` (the PTO-limit pricing). The page, team rows and CSV only format its output. Deactivating someone requires a last day and a reason (`employee_separations`, migration 036, `server/utils/separations.ts`); protected sick time is copied from a request to its `pto_days` row only by `insertPtoForRequest()` in `server/utils/timeOff.ts`. See `docs/SITE-METRICS.md`.
- **Duplicate implementations are this repo's recurring failure mode.** The PTO strip, `ptoTimeLabel`, `sim-builder.mjs` and the two builder engines each drifted from their twin; all four have since been collapsed to one implementation. When you find one rule in two places, extract it — don't patch both.

## Code quality

1. No magic numbers — named constants.
2. Handle NULLs explicitly (especially `team_id`, optional shift/lunch/break times).
3. Error handling at boundaries only — `throw createError({ statusCode, message })` in API routes; don't guard impossible states.
4. Prefer set-based / batched DB writes over row-by-row loops where practical.
5. No stray debug `console.log` in committed code; keep intentional `console.error` for real failures.
6. Never hardcode secrets — everything via env. Don't touch or print `.env` or DB dumps in the repo root.

## When uncertain — how to check

- **Schema / a column's type?** → `sql-schema/setup.sql` + `migrations/`, or query the throwaway Postgres.
- **What an endpoint returns / how team scoping works?** → read the route in `server/api/...` + `server/utils/authorize.ts`.
- **Will this build?** → `npm run build`. **Will this migration apply?** → run it on the throwaway Postgres.
- **Is a change live?** → only after a deploy through the ARC pipeline. Local edits are not in prod.

---

## Response style

- Be precise and concise — no filler.
- Show full file paths as markdown links: `[authorize.ts:65](server/utils/authorize.ts#L65)`.
- When proposing changes: show the diff, explain the *why*, flag downstream impacts (other endpoints, the builder, migrations).
- When writing a new endpoint: include the TS interface, the Nitro route handler, and any migration SQL.
- Flag NULL / edge cases proactively.
- If uncertain about existing behavior, say so and suggest how to verify (which file, which query) — don't guess.

# Documentation Index

Documentation for the Operations Hub (scheduling-app-v2).

**A change and its document go in the same commit**, and git checks it
([TESTING.md](./TESTING.md)).

**Each topic has exactly one home.** If something needs saying in two places, link
instead of restating — the schedule builder was once documented in three files and
all three drifted apart.

## Documents

| Doc | Covers | Changes |
|---|---|---|
| **[CONTEXT.md](./CONTEXT.md)** | Architecture, directory map, data model, auth & multi-tenancy, DB triggers, migrations ledger, env vars, deployment/bootstrap | slowly |
| **[SCHEDULE-BUILDER.md](./SCHEDULE-BUILDER.md)** | The builder engine: pipeline, cost function and weights, the smoothing pass, the two block minimums, the preview, the targets tab, how to validate a change | often |
| **[PTO-AND-REQUESTS.md](./PTO-AND-REQUESTS.md)** | PTO hours model, the shared modules, auto-approval rules and settings keys, `pto_days` storage conventions, PTO calendar, the kiosk UPI lookup, the change log, Employee Overview, attendance points, performance tracking | often |
| **[SCHEDULE-PAGE.md](./SCHEDULE-PAGE.md)** | The Schedule page: how the headcount cards count, opening and closing shifts, attendance and what late means, two leads saving one day, the printed schedule and PTO calendar | when it changes |
| **[ERROR-LOG.md](./ERROR-LOG.md)** | The pick-error log: what the Excel sheet needs, what an upload does, how the error rate is worked out | when it changes |
| **[TESTING.md](./TESTING.md)** | How to verify a change: the four tiers, the engine harness (`sim-builder.mjs`), the browser smoke test (`ui-smoke.mjs`), multi-tenancy checks and fixtures | often |
| **[SUPPLIES.md](./SUPPLIES.md)** | Supplies Management: why it exists, Michael's decisions, who can use it, the screens, how every number is worked out, and the December 2026 review |
| **[HOW-TO-GUIDES.md](./HOW-TO-GUIDES.md)** | The how-to guides: what was decided, how one plays, who sees which, and how to change one or take its pictures again | when a screen a guide shows changes |
| **[UI-STANDARD.md](./UI-STANDARD.md)** | **Read before touching any screen.** The rules (no sideways scrolling, one main button, few plain words), the shared pieces, the checklist, which pages have passed |
| **[UI-CLEANUP.md](./UI-CLEANUP.md)** | How a page is brought up to the standard, step by step; what's done, what's next, lessons |
| **[STAFFING-OUTLOOK.md](./STAFFING-OUTLOOK.md)** | The Staffing Outlook: the days ahead that can't meet the Staffing Targets, who's off, holidays — how it's worked out and why | when it changes |
| **[SITE-METRICS.md](./SITE-METRICS.md)** | Site Metrics (Oct 2026): Michael's decisions, who sees what, the data (contractor, start date, leaving reasons, protected sick time, planned / unplanned) and where it's entered, how every number is worked out, the CSV, what to do after deploying | when it changes |
| **[ROLES.md](./ROLES.md)** | The seven roles and what each can do, the View only role and its pages, the server gates, team and site isolation, how to roll the roles out to an existing install | rarely |
| **[RANCHER-DEPLOYMENT.md](./RANCHER-DEPLOYMENT.md)** | Production deployment on Rancher / Kubernetes, the release checklist (what to check before and after an update), "For IT" (HTTPS, `APP_URL`, backups, the move to a durable database, restoring, the managed CloudNativePG database), plus an architecture reference for IT Q&A | rarely |
| **[DB-DATA-LOSS-INCIDENT.md](./DB-DATA-LOSS-INCIDENT.md)** | The Sep 2026 database loss: summary, what IT needs to check, how the Postgres image and the app bootstrap combine to turn an empty volume into a "fresh install", candidate causes, recovery options, timeline | during the incident |
| **[HARDENING-ROADMAP.md](./HARDENING-ROADMAP.md)** | The plan for a durable deployment: StatefulSet + Retain storage, a bootstrap guard against silent re-init in production, backups, detection, versioned manifests, the persistence test. Storage and backups are written (`deploy/k8s/`), not yet applied | rarely |

## Where to start

- **New to the project?** [CONTEXT.md](./CONTEXT.md).
- **Working on the schedule builder?** [SCHEDULE-BUILDER.md](./SCHEDULE-BUILDER.md) — the two focus areas of this app are the builder and PTO.
- **Working on PTO, requests or availability?** [PTO-AND-REQUESTS.md](./PTO-AND-REQUESTS.md).
- **Working on Supplies Management, sites or the Supplies Coordinator?** [SUPPLIES.md](./SUPPLIES.md).
- **Working on Site Metrics, the Site Manager role, contractors or protected sick time?** [SITE-METRICS.md](./SITE-METRICS.md).
- **About to verify or ship a change?** [TESTING.md](./TESTING.md) — `npm run build` is only the first of four tiers.
- **Deploying?** [RANCHER-DEPLOYMENT.md](./RANCHER-DEPLOYMENT.md).
- **Helping with the Sep 2026 data loss?** [DB-DATA-LOSS-INCIDENT.md](./DB-DATA-LOSS-INCIDENT.md), then [HARDENING-ROADMAP.md](./HARDENING-ROADMAP.md).
- **Setting up roles or teams?** [ROLES.md](./ROLES.md).

## Related

- `../README.md` — project readme (features, quick start, env vars)
- `../CLAUDE.md` — working agreement for AI assistance in this repo
- `../sql-schema/setup.sql` — full schema bootstrap
- `../sql-schema/migrations/` — incremental migrations, auto-applied on boot
- `../deploy/k8s/` — the database StatefulSet, nightly backups and a restore job; the steps are in [RANCHER-DEPLOYMENT.md](./RANCHER-DEPLOYMENT.md) → "For IT"

## Where the editors actually live

This repo used to carry unused twins of its live editors — `components/details/*Tab.vue`
beside `pages/details.vue`, `pages/admin/users.vue` beside the Settings page of the time — and
edits landed in the dead copy more than once. Both twins are gone now (Jul and Sep
2026). The rule survives them: **before editing a component, grep for where it is
mounted.** Today the live homes are:

| What | Where |
|---|---|
| Jobs / Shifts / Daily hours goal editors | inline in `pages/details.vue` (Team Setup) |
| Employees tab (and their training) | `components/team/EmployeesTraining.vue` |
| Leave of absence window (Oct 2026) | `components/team/LeaveModal.vue`, opened from that tab |
| Request rules + blocked dates | `components/team/RequestRules.vue`, the last tab of Team Setup |
| My account | `pages/account.vue` |
| Users, and a Super Admin's teams and sites (Jan 2027) | `pages/users.vue` holds the lists; accounts → `components/users/UsersTab.vue`; teams → `TeamsTab.vue`, with sites in `SitesSection.vue`. `pages/settings.vue` only leads old links on |
| Supplies Management | `pages/supplies/index.vue` (five tabs) and `components/supplies/` — see [SUPPLIES.md](./SUPPLIES.md) |
| Staffing Outlook (Oct 2026) | `pages/staffing-outlook.vue`, `components/staffing-outlook/` (Calendar, DayPanel); the counting → `utils/staffingGaps.ts`; its rows and words → `server/utils/staffingOutlook.ts`; the ⓘ → `utils/staffingOutlookDisplay.ts`; holidays → `server/utils/closedDays.ts` — see [STAFFING-OUTLOOK.md](./STAFFING-OUTLOOK.md) |
| Site Metrics (Oct 2026) | `pages/site-metrics.vue`; the team rows → `components/site-metrics/TeamTable.vue`, the absence chart → `AbsenceChart.vue`, settings → `SettingsModal.vue`, the ⓘ "how it's worked out" windows → `HelpButton.vue` → shared `components/ui/HelpButton.vue` (text in `utils/siteMetricsHelp.ts`) — see [SITE-METRICS.md](./SITE-METRICS.md) |
| Employee Overview | `pages/employee-overview.vue` with the tabs in `components/employee/` and `utils/employeeOverview.ts`; API `server/api/employees/[id]/overview.get.ts`; absence rates from `getPersonAbsenceRates()` in `server/utils/siteMetrics.ts` |
| Change log | `components/audit/ChangeLogModal.vue` |
| The schedule assignment modal | `components/schedule/ShiftGroupedSchedule.vue` |

## Abbott Labs Brand Colors

| Color Name | Hex | RGB | Usage |
| ---------- | --- | --- | ----- |
| Royal Blue | `#2E4AED` | 46, 74, 237 | Primary brand, buttons |
| Portage | `#96A3F5` | 150, 163, 245 | Secondary, accents |
| Hawkes Blue | `#D6DBFC` | 214, 219, 252 | Backgrounds, highlights |
| Navy Blue | `#000075` | 0, 0, 117 | Text, headers |
| White | `#FFFFFF` | 255, 255, 255 | Backgrounds |

---

**Last Updated**: September 2026

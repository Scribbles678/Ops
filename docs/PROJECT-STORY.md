# Project Story — the Operations Scheduling Tool

The plain-language account of this project: what it is, why it exists, who built it, how it
got into production with IT, and what it changed. It's written for someone who will never read
the code — a manager, an interviewer, or anyone helping to describe the work. The technical
detail behind each point lives in the other docs, linked as it comes up.

Facts that aren't recorded anywhere in the repo are marked **[confirm]**. Fill them in rather
than guessing; a figure on a resume has to survive an interview question.

*Last updated: October 24, 2026.*

---

## In one paragraph

Michael built a web application that plans the daily work of a distribution-center team: who
works which job, in 15-minute blocks, across every shift. It builds the day's schedule
automatically from staffing targets, training and time off; it lets employees request time off
from a wall-mounted kiosk and decides each request instantly against the team's rules; and it
shows the day's plan on a display board on the floor. He took it from a prototype (October 2025)
to a system that runs a ~50-person team's schedule every working day, deployed on the company's
own Kubernetes platform through IT, and rebuilt it to serve many teams and sites from one
deployment with each team's data walled off from the others.

## The problem it solves

- **Coverage is complicated.** Each job function needs a different number of people each hour,
  people are trained on only some jobs, and whole shifts take breaks and lunch at the same time.
  Scheduling that by hand is slow and misses short gaps in coverage that only show up at
  15-minute resolution. **[confirm: how scheduling was done before — spreadsheet, whiteboard? —
  and roughly how long it took each day]**
- **Time off was hard to control.** A team can only absorb so many hours of time off per day.
  Requests needed checking against that limit, against blocked dates (quarter-end, month-end),
  notice rules and weekly limits — and the same person could end up approved twice for one day.
- **Records were scattered.** Picking errors were tracked in a separate Excel sheet; attendance
  points and review notes lived elsewhere; there was no record of who approved or changed what.

## What it does

| Area | What it does |
|---|---|
| **Automated schedule builder** | Builds a full day in seconds: 96 × 15-minute slots, every trained person against every job's hourly target, with a business priority deciding which jobs go short first when people are scarce. Explains each gap it couldn't fill and what would fix it. Deterministic — no AI model, no external solver. ([SCHEDULE-BUILDER.md](./SCHEDULE-BUILDER.md)) |
| **Schedule editor** | Visual grid for each day; supervisors adjust assignments, enter time off and call-ins, record shift swaps, copy a day forward. |
| **Time-off and schedule requests** | Full day, partial day, leave early, arrive late, decline overtime, shift change. Decided **instantly** by a rule engine: team hours limit per weekday, blocked dates, business-day notice, weekly limits, one absence per person at a time, weekends only where the site works them. Multi-day requests are checked day by day before anything is saved. ([PTO-AND-REQUESTS.md](./PTO-AND-REQUESTS.md)) |
| **Kiosk and display board** | A shared iPad on the floor: employees submit requests and check their own status with their employee number; a TV board shows today's plan and refreshes itself. |
| **Leave of absence** | Supervisors put someone on leave for a date range; they drop out of scheduling automatically and come back when it ends. |
| **Team setup** | Employees, training matrix, job functions, shifts, staffing targets — every change saves as it's made. |
| **Employee Overview** | One page per person: hours by job, time off, attendance points, picking-error trend and review notes (replaced the separate Excel error sheet). |
| **PTO calendar** | Week and month view of everyone's time off, with each day's hours itemised against the limit. |
| **Change log** | Who approved, rejected, deleted or changed what, in plain sentences — a record that can't be edited. |
| **Many teams and sites** | One deployment serves any number of teams; each team sees only its own data, enforced in the application and in the database. Each site has its own time zone, weekend days and rules. Supervisors who run several teams switch between them. |
| **Roles and security** | Super Admin, Supervisor, Team Lead, Kiosk — each sees and can do only what it needs. Passwords hashed; a password reset signs the person out everywhere; sign-in rate-limited. ([ROLES.md](./ROLES.md)) |

## Who built it, and how

- **Built and maintained by Michael** **[confirm: job title and team/site]**, as a self-directed
  project alongside his operations role. He defined what it had to do from running the floor,
  made every product and policy decision (how limits work, who may approve what, what happens
  to time off when someone goes on leave), tested each change against real data, and ran the
  rollout with IT and the team.
- **Built with AI pair-programming** (Claude Code). The AI wrote much of the code under his
  direction; he set the requirements, reviewed the designs, chose between the options, verified
  the results and owned the deployment. **[confirm how you want this phrased — it's worth being
  upfront about, and directing AI tools well is itself a marketable skill]**
- **Technology:** Nuxt 4 / Vue 3 and TypeScript (web app), Node.js (API), PostgreSQL (database,
  plain SQL, no ORM), Tailwind CSS, Docker, Kubernetes. ([CONTEXT.md](./CONTEXT.md))
- **How quality is kept:** a four-tier test process ([TESTING.md](./TESTING.md)) — type check, a
  harness that runs the real schedule engine against real data, automated browser tests that
  drive the actual screens, and every database change rehearsed on a throwaway copy of the data
  first. Since September 2026 every change is checked on a full copy of the team's data, with
  separate tests that one team can never see or change another team's records.

## Timeline

| When | Milestone |
|---|---|
| **Oct 2025** | First version: schedule grid, employees and training, staffing targets. |
| **Nov 2025** | Most active build month (63 changes): requests, PTO calendar, display board. |
| **Mar–Apr 2026** | Second build push (53 changes). |
| **By Jun 2026** | Running at work, with several real teams on the work server. **[confirm: first go-live date]** |
| **Jun 2026** | Builder redesign; new request types (arrive late, decline overtime); per-weekday time-off limits; kiosk role for the wall iPad. |
| **Jul 2026** | Time-off math unified so what the screen shows always matches what gets approved; multi-day request check; Employee Overview; picking-error and review-note tracking replaced a separate Excel sheet. |
| **Aug 2026** | New 15-minute schedule engine. The team lead compared both and confirmed it built better schedules, so the old engine was retired. Team data isolation tightened; automated test toolkit built. Running ~50 people's schedule daily; preparing to roll out to more Abbott sites. |
| **Sep 2026** | Four-role permission model, change log, attendance points, kiosk self-service lookup. Multi-site audit: database-level walls between teams, per-site time zones, supervisor-managed accounts. **Sep 18:** database loss after IT maintenance (below); app hardened the same week. |
| **Oct 2026** | Worked with IT on a managed database (CloudNativePG) and sized it with a load test. Six improvements in one day (Oct 23): duplicate time-off prevention, Settings rebuild, secure password resets, supervisors across several teams, optional weekend working days, leave of absence. **Oct 25:** built **Supplies Management** in a day — designed from mockups, then sites that group teams, a Supplies Coordinator role, vendors and supplies, the weekly count, orders and deliveries, a calendar of all of it, each supply's run-out chart and status, a Reports tab, purchase requests from team leads, and a change log of every action. |

The git history has 151 commits from October 21, 2025 onward; much of the 2026 work was
committed in large batches, so the commit count understates it.

## Getting it into production with IT

- **Packaged for IT.** One application image plus a standard PostgreSQL database. The app
  creates and upgrades its own database structure when it starts, so a release never needs
  manual SQL — IT builds the image, pushes it and restarts the workload.
- **Runs on the company's platform.** IT hosts it on the corporate Kubernetes cluster (Azure
  AKS, managed through Rancher), from the company's container registry, behind the company
  ingress. Everything stays inside company infrastructure — no third-party services, no outside
  API calls, no license costs.
- **Documented for IT.** Michael wrote the deployment guide, an architecture Q&A (images,
  network, resource use, security posture), release checklists with read-only database checks
  to run before each upgrade, and a "For IT" section on HTTPS, backups and durable storage.
  ([RANCHER-DEPLOYMENT.md](./RANCHER-DEPLOYMENT.md))
- **The September 2026 incident.** On Sep 18 an IT maintenance task restarted every server in
  the cluster, and the scheduling database came back empty — almost certainly because it had
  been set up on temporary rather than permanent storage. Michael:
  - wrote an incident brief for IT with the exact checks to run, ranked causes and recovery
    options ([DB-DATA-LOSS-INCIDENT.md](./DB-DATA-LOSS-INCIDENT.md));
  - reproduced a second failure IT reported (`relation does not exist` errors) on a test
    system, traced it to the app serving requests before its database was ready, and shipped a
    fix the same night (wait for the database, refuse requests until ready, fail loudly instead
    of silently);
  - wrote a hardening plan and ready-to-apply Kubernetes files: permanent storage, nightly
    backups kept 30 days, a restore procedure, and a test to prove data survives a restart
    ([HARDENING-ROADMAP.md](./HARDENING-ROADMAP.md), `deploy/k8s/`).
- **Moving to a managed database (Oct 2026).** IT is provisioning a managed PostgreSQL
  (CloudNativePG) with built-in backups and point-in-time recovery. Michael completed IT's
  intake form with them, tested the app on the newer PostgreSQL version, and load-tested a
  year of simulated data to size it: about **1.2 MB per employee per year**, **under 0.3 CPU
  core at peak for 50 teams**, every query **under 40 ms**.

## Results

What the record shows:

- Runs the daily schedule for a team of about **50 people**, every working day, since at least
  mid-2026.
- Schedules are built automatically instead of by hand; the team lead judged the current engine's
  schedules better than the previous one's.
- Time-off requests are decided the moment they're submitted, by the same rules every time, with
  duplicates and over-limit days refused automatically and every decision on record.
- Replaced a separate Excel picking-error sheet; attendance points, notes and the full change
  history live with each person's record.
- Built to scale: one deployment for many teams and sites, measured at 50 teams with room to spare.
- Self-hosted on company infrastructure, with no license or third-party costs.

**[confirm — numbers make a resume line; any of these you can stand behind]:**

- time to produce a day's schedule before vs. now
- how many teams / sites / employees use it today, and how many are planned
- how many requests it handles per week or month
- problems it removed (double-approved days off, coverage gaps, missed notice rules)
- who sponsored or approved the rollout, and any recognition it got

## Where it stands (October 24, 2026)

- **Last deployment confirmed at work:** the September 24 release. **[confirm whether the
  October 23 commit has been deployed]**
- **Built and tested, not yet committed:** the October 23 improvements, with database
  migrations 026–028. They only add things; nothing existing changes. The read-only checks to run
  on the work database first are in [PTO-AND-REQUESTS.md](./PTO-AND-REQUESTS.md) (weekend
  schedules, stored rule values, duplicate time off) and [RANCHER-DEPLOYMENT.md](./RANCHER-DEPLOYMENT.md).
- **Open with IT:** the move to the managed database; nightly backups and HTTPS
  ([RANCHER-DEPLOYMENT.md](./RANCHER-DEPLOYMENT.md) → "For IT").
- **Built, not yet deployed: Supplies Management.** The sites ship medical devices, and
  running out of a packing supply stops shipping. The section gives each site's supplies
  coordinator the weekly count, orders and vendor deliveries, and gives supervisors a
  calendar of that work with each supply's projected run-out date — accountability as much
  as record-keeping. Built Oct 25: sites, the Supplies Coordinator role, vendors and
  supplies (every change to min, max, usage or price recorded; unit and category lists each
  site edits), the weekly count (each line on time or late; it completes itself), orders with
  vendor-confirmed ETAs whose every change is kept, a calendar with what needs attention and
  what's coming in, each supply's status and run-out chart, four metrics on a Reports tab,
  purchase requests from team leads and supervisors, and a change log of every action
  ([SUPPLIES.md](./SUPPLIES.md)).
- **Open decisions:** whether every team should start with weekends closed (run the weekend
  check first); cleaning up any duplicate time off already on the work database.

## Where the details are

| For | Read |
|---|---|
| How it's built | [CONTEXT.md](./CONTEXT.md) |
| The schedule builder | [SCHEDULE-BUILDER.md](./SCHEDULE-BUILDER.md) |
| Time off, requests, leave, the change log | [PTO-AND-REQUESTS.md](./PTO-AND-REQUESTS.md) |
| Supplies Management | [SUPPLIES.md](./SUPPLIES.md) |
| Roles and team isolation | [ROLES.md](./ROLES.md) |
| How it's tested | [TESTING.md](./TESTING.md) |
| Deployment and IT | [RANCHER-DEPLOYMENT.md](./RANCHER-DEPLOYMENT.md), [DB-DATA-LOSS-INCIDENT.md](./DB-DATA-LOSS-INCIDENT.md), [HARDENING-ROADMAP.md](./HARDENING-ROADMAP.md) |
| Features at a glance | [../README.md](../README.md) |

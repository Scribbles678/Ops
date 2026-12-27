# Roles & Permissions

Six roles. An account holds **exactly one**, and an account with **no role can do
nothing**. The role universe lives in one file, `utils/roles.ts`, used by the server
gates and the Settings page alike — if you change a role's meaning, change it there.

---

## The six roles

| Role | Stored as | Who | Can |
|---|---|---|---|
| **Super Admin** | `is_super_admin` | system owner / IT | everything, on every team: creating and deleting teams and setting their time zones, every team's accounts (including making Super Admins, moving accounts between teams and deleting accounts), switching their own team |
| **Site Manager** | `is_site_manager` (migration 035) | manages a site | **exactly a Supervisor's rights** on the teams they work in (usually given every team at the site as extra teams), including **Site Metrics** ([SITE-METRICS.md](./SITE-METRICS.md)). Only a Super Admin makes someone a Site Manager or changes a Site Manager's role. Its own role so managers can be given more later without touching Supervisor accounts |
| **Supervisor** | `is_admin` | runs the team | everything on the floor **plus** Request Rules, blocked dates, **leaves of absence** (Team Setup → Leave; Team Leads see them read-only), the **change log** (who approved / rejected / deleted what — see PTO-AND-REQUESTS.md), **their own team's accounts** (see "Who manages accounts" below) and **Supplies Management** for their team's site, where they can cover for the coordinator, set the weekly count day and the site's working days, read the Supplies change log and ask for purchases ([SUPPLIES.md](./SUPPLIES.md)), and **Site Metrics** for any site, read-only ([SITE-METRICS.md](./SITE-METRICS.md)) — the one place a Supervisor sees past their own site. *(Labelled "Admin" until Sep 2026 — same flag, same rights.)* |
| **Team Lead / Coordinator** | `is_team_lead` | day-to-day leads | schedules, employees, training, shifts, targets, PTO entries; approve / reject / delete requests; errors, performance notes and attendance points; the full Employee Overview; the **Staffing Outlook** ([STAFFING-OUTLOOK.md](./STAFFING-OUTLOOK.md)); **purchase requests** to the site's Supplies Coordinator and their own requests' status (Purchase requests home card → `/purchase-requests`) — but not Supplies Management itself. On Settings they see only **Change Password** and **Account Information**. |
| **Supplies Coordinator** | `is_supplies_coordinator` (migration 030) | runs a site's supplies | **Supplies Management only** — the calendar, weekly counts, orders, deliveries, working the purchase requests, Reports ([SUPPLIES.md](./SUPPLIES.md)) — plus My account. Not the count day, the working days or the Supplies change log (Supervisors'), and doesn't file purchase requests. Signs in to `/supplies` and is kept there; the API refuses them every team read and write |
| **Kiosk** | `is_display_user` | the shared wall iPad | locked to `/display`; can submit requests and look one employee's requests up by UPI. The API refuses it everything else, and what it reads carries no UPIs, notes or start dates (`server/utils/boardView.ts`) |

**No role** (all six flags false): can sign in, change their password and see their
Account Information — nothing else. Every team-scoped read and write is refused
(403) and the route middleware keeps them on `/settings`, which explains why. A
supervisor of their team, or a Super Admin, assigns a role in Settings → Users.

There is no "regular user" any more. The old no-flag account could build schedules
and edit the team setup; that role was folded into Team Lead / Coordinator when the
roles were tightened in Sep 2026.

---

## How it is enforced

**Server** — `server/utils/authorize.ts`:

| gate | who passes | used by |
|---|---|---|
| `requireAuth` | any active account | what the kiosk needs: the display board's reads, submitting a request and the UPI lookup (all team-scoped) |
| `requireTeamLead` | Team Lead, Supervisor, Site Manager, Super Admin | everything else a kiosk must not do: schedule and time-off writes, shift swaps, required assignments, targets, the request lists and details, request approve/reject/delete, the Employee Overview, performance errors and notes, attendance points; filing a purchase request (`POST /api/supply-requests`), reading your own (`GET /api/supply-requests/mine`) and the site's "What's coming in" (`GET /api/supply-incoming`), by site |
| `requireSupervisor` | Supervisor, Site Manager, Super Admin | team settings (request rules), blocked dates, setting / changing / removing a leave of absence (`/api/leaves`; reading them is `requireTeamLead`), the change log, the team's accounts (narrowed further by `assertAccountManageable`); in Supplies, changing the count day and working days (`PUT /api/supply-settings`) and the Supplies change log (`GET /api/supply-log`), by site |
| `requireSupplies` | Supplies Coordinator, Supervisor, Site Manager, Super Admin | Supplies Management (`/api/supplies/*`, `/api/supply-vendors/*`, `/api/supply-counts/*`, `/api/supply-orders/*`, `/api/supply-options/*`, `GET /api/supply-settings`, `/api/supply-outlook`, `/api/supply-calendar`, `/api/supply-reports`, the site's purchase requests and marking them ordered / received / declined), scoped by site with `getSiteFilter` / `getWriteSiteId` |
| `requireSiteMetrics` | Supervisor, Site Manager, Super Admin | Site Metrics (`GET /api/site-metrics`): **any site** via `?site=` (default the session team's), read-only — counts, rates and team names only (Oct 25 2026) |
| `requireSuperAdmin` | Super Admin | teams, sites, deleting accounts, Site Metrics settings (`PUT /api/site-metrics/settings`) |

`getTeamFilter` / `getWriteTeamId` additionally refuse a **no-role** account, a
**team-less** account and a **Supplies Coordinator**, so those never reach a team
query. The coordinator's refusal lives there, not in each route, because about twenty
team reads need only a signed-in account (they serve the kiosk). `getSiteFilter`
refuses a no-role account and a team that isn't in a site yet. The Employee Overview API
returns its review sections (`performance`, `attendancePoints`) only to Team Lead
and above.

**Client** — `middleware/auth.global.ts` sends Kiosk accounts to `/display`,
Supplies Coordinators to `/supplies` (Settings stays open to them; `homePath` in
`utils/roles.ts`) and no-role accounts to `/settings`; the Settings page shows **Request rules** to Team Leads
and up — locked (view only) below Supervisor — **Users** only to Supervisors and Super
Admins, and **Teams** only to Super Admins (everyone gets **My account**). Client checks are convenience; the server
gates are the authority.

**Exactly one role.** `POST /api/admin/users/create` requires a `role` and
`PUT /api/admin/users/[id]` takes one; both write all six flags together from
`flagsForRole()`. The Settings forms offer a single Role dropdown. Reads derive the
role with `roleOf()` — the **highest flag wins** — so an account that still carries
two flags from before Sep 2026 behaves as its stronger role until it is next edited,
at which point it is normalised. No migration rewrote anyone's flags.

A role change, a team move or a deactivation applies on the person's **next
click**: the API reads the account from the database on every call
(`server/middleware/auth.ts`). Until Sep 2026 the role travelled in the signed
token, so a change waited for the next sign-in — up to 8 hours, and never for a
kiosk, whose session renewed itself.

---

## Team isolation

Unchanged by roles: every account belongs to one team, `getTeamFilter()` returns the
caller's own team for everyone (Super Admins included — they switch team in
the team switcher, per browser), and only a Super Admin's user list (Settings → Users) reads across teams
via the explicit `readsAllTeams()`. A write that names a person, job or shift checks it
is on the caller's team (`server/utils/teamOwnership.ts`), and since migration 024 the
database refuses a cross-team reference too. See `CONTEXT.md` → Multi-Tenancy.

**Sites (Oct 2026, migration 029).** A Super Admin groups teams into sites in Settings →
Teams. Only Supplies Management is site-wide so far: its routes scope by the site of the
session's team (`getSiteFilter`), so every team at a site sees the same supplies and no
other site's. Everything else is still walled by team.

---

## Who manages accounts

Settings → Users (`server/api/admin/users/*`, rules in
`assertAccountManageable`, `server/utils/teamOwnership.ts`):

A **Site Manager** manages accounts exactly as a Supervisor does (the Supervisor column).

| | Super Admin | Supervisor |
|---|---|---|
| Sees | every team's accounts | their own team's |
| Creates | any role, on any team | Supervisor, Team Lead / Coordinator, Supplies Coordinator or Kiosk, on their own team — never a Super Admin or a Site Manager |
| Edits (name, role, active), resets passwords | any account | their team's accounts, except Super Admins' (listed, marked "Managed by a Super Admin"); a Site Manager's name, password and active, but not their role (the box is locked) |
| Moves an account to another team | yes | no |
| Gives an account more teams (Site Managers, Supervisors and Team Leads; never a kiosk or a Supplies Coordinator) | yes | no |
| Changes an account that also works in other teams | yes | only if they work in every one of its teams |
| Deletes an account | yes (API only; the page deactivates) | no — deactivate instead |

Nobody can deactivate their own account or change their own role, so the last Super
Admin can't lock the install out of team management. Nobody resets their **own**
password from Settings → Users either: that goes through My account → Change password,
which asks for the current one, so an unlocked supervisor screen can't be used to
take the account over.

**A password reset signs the person out on every device** — the wall kiosk too — and
cancels any reset link already emailed to them (`server/utils/password.ts`,
migration 026). It is recorded in the change log (Settings → Users → Change log);
nothing is emailed to the person, so the supervisor passes the new password on. Until Sep 2026 all of this was
Super Admin only, and each new site waited on one person for every account.

---

## Rolling the roles out to an existing install

The migration (021) only adds the `is_team_lead` column. On deploy:

1. Nobody's flags change, so nobody is locked out: Super Admins stay Super Admins,
   the kiosk stays the kiosk, and **every Admin is now a Supervisor** with the rights
   they already had.
2. The people who should be **Team Lead / Coordinator** (today's Admins who are
   really leads) need reassigning by hand in Settings → Users: open the
   person, pick the role, save. Their password and team are untouched; it takes
   effect immediately. What they lose is the Request rules tab.
3. **Check for accounts with no flags before deploying** — after this change they
   cannot do anything until given a role:

   ```sql
   SELECT email, team_id FROM user_profiles
   WHERE NOT is_super_admin AND NOT is_admin AND NOT is_team_lead AND NOT is_display_user
     AND NOT is_supplies_coordinator  -- this column exists from migration 030 on
     AND NOT is_site_manager          -- and this one from 035
     AND is_active;
   ```

   Assign each a role (probably Team Lead / Coordinator) in Settings → Users right
   after deploying, or beforehand via SQL:
   `UPDATE user_profiles SET is_team_lead = true WHERE email = '…';`

---

## Assigning a role

Settings → Users → + Create user, or Edit on an existing row → **Role**
dropdown → Save. Every account needs a team as well; the form requires both (a
supervisor's accounts always go on their own team).

Via SQL, set exactly one flag true and the other five false.

**Site Manager (migration 035)** changes nobody on deploy: every account starts with the
flag false. A Super Admin makes each manager one in Settings → Users and, so they reach
the whole site, ticks the site's other teams under "Also works in".

---

## Test fixtures (dev database)

| Login | Role | Team |
|---|---|---|
| `admin@example.com` / `admin123` | Super Admin | Default Team |
| `siteb.admin@example.com` / `testpass123` | Supervisor | Site B |
| `lead@example.com` / `testpass123` | Team Lead / Coordinator | Default Team |
| `kiosk@example.com` / `testpass123` | Kiosk | Default Team |
| `supplies@example.com` / `testpass123` | Supplies Coordinator | Default Team (site Main DC) |
| `tenant.test@example.com` / `testpass123` | **no role** — for testing the lock-out | Default Team |

---

**Last Updated**: October 2026

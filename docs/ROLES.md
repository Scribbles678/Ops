# Roles & Permissions

Seven roles. An account holds **exactly one**, and an account with **no role can do
nothing**. The role universe lives in one file, `utils/roles.ts`, used by the server
gates and the Users page alike — if you change a role's meaning, change it there.

---

## The seven roles

| Role | Stored as | Who | Can |
|---|---|---|---|
| **Super Admin** | `is_super_admin` | system owner / IT | everything, on every team: creating and deleting teams and setting their time zones, every team's accounts (including making Super Admins, moving accounts between teams and deleting accounts), switching their own team |
| **Site Manager** | `is_site_manager` (migration 035) | manages a site | **a Supervisor's rights, and making Supervisors**, on the teams they work in (usually given every team at the site as extra teams), including **Site Metrics** ([SITE-METRICS.md](./SITE-METRICS.md)). Only a Super Admin makes someone a Site Manager or changes a Site Manager's role. Its own role so managers can be given more later without touching Supervisor accounts |
| **Supervisor** | `is_admin` | runs the team | everything on the floor **plus** time off over the limits (a blocked day, no hours left, short notice; see PTO-AND-REQUESTS.md → Going over the limits), Request Rules, blocked dates, **uploading the pick-error log** ([ERROR-LOG.md](./ERROR-LOG.md)), **leaves of absence** (Team Setup → Leave; Team Leads see them read-only), the **change log** (who approved / rejected / deleted what — see PTO-AND-REQUESTS.md), **their own team's accounts** (see "Who manages accounts" below) and **Supplies Management** for their team's site, where they can cover for the coordinator, set the weekly count day and the site's working days, read the Supplies change log and ask for purchases ([SUPPLIES.md](./SUPPLIES.md)), and **Site Metrics** for any site, read-only ([SITE-METRICS.md](./SITE-METRICS.md)) — the one place a Supervisor sees past their own site. *(Labelled "Admin" until Sep 2026 — same flag, same rights.)* |
| **Team Lead / Coordinator** | `is_team_lead` | day-to-day leads | schedules, employees, training, shifts, targets, PTO entries; approve / reject / delete requests, **within the limits** (Dec 2026); errors, performance notes and attendance points; the Employee Overview, without the late history and with **supervisors' notes hidden** (PTO-AND-REQUESTS.md → Employee Overview); the **Staffing Outlook** ([STAFFING-OUTLOOK.md](./STAFFING-OUTLOOK.md)); **purchase requests** to the site's Supplies Coordinator and their own requests' status (Purchase requests home card → `/purchase-requests`) — but not Supplies Management itself. In Team Setup they see the Request rules, view only. No Users page. |
| **Supplies Coordinator** | `is_supplies_coordinator` (migration 030) | runs a site's supplies | **Supplies Management only** — the calendar, weekly counts, orders, deliveries, working the purchase requests, Reports ([SUPPLIES.md](./SUPPLIES.md)) — plus My account. Not the count day, the working days or the Supplies change log (Supervisors'), and doesn't file purchase requests. Signs in to `/supplies` and is kept there; the API refuses them every team read and write |
| **View only** | `is_viewer` (migration 047) | someone who needs to look, not work: an engineer checking hours, a buyer checking stock | opens **only the pages ticked for them, on the teams picked for them**, and changes nothing but their own password. See "View only" below |
| **Kiosk** | `is_display_user` | the shared wall iPad | locked to `/display`; can submit requests and look one employee's requests up by UPI. The API refuses it everything else, and what it reads carries no UPIs, notes or start dates (`server/utils/boardView.ts`) |

**No role** (all seven flags false): can sign in, change their password and see their
Account Information — nothing else. Every team-scoped read and write is refused
(403) and the route middleware keeps them on My account (`/account`), which explains why. A
supervisor of their team, or a Super Admin, assigns a role on the Users page.

There is no "regular user" any more. The old no-flag account could build schedules
and edit the team setup; that role was folded into Team Lead / Coordinator when the
roles were tightened in Sep 2026.

**In the app**, one ⓘ beside the title of the Users page compares every role in a
table (`ROLE_TABLE`); the one on My account says what you can do yourself. Never one on every
row: Michael found that too much (Dec 2026). The words are in `utils/roleHelp.ts`; keep them in
step with this page.

---

## View only

Asked for by Michael in Dec 2026: engineers needed a team's schedule and its hours without
Employee Overview or any way to change things, and someone needed to see Supplies. Unlike
the other roles, what it opens is picked per person, on the Users page.

**The pages** (`VIEW_PAGES` in `utils/roles.ts`):

| Page | About | What they see |
|---|---|---|
| Schedule | the team | the day's schedule, hours by job, the CSV download. **Time off says "Off" and its hours, never why** |
| Staffing Outlook | the team | the outlook, naming who is off but never that someone is on leave |
| Supplies | the team's whole **site** | all five tabs, prices and downloads included; not Settings or the change log |
| Site Metrics | the team's whole **site** | that site only (a Supervisor sees every site) |

**Employee Overview is never on the list**: it shows private things about people. PTO Calendar
and Team Setup were left for later, until someone needs them.

**Teams.** Each tick belongs to a team (`user_view_access`: user, team, page), so one person can
have different pages on different teams, at different sites. They work in one at a time and
change it in the side menu like anyone with several teams. The first team is their home team, and always has a tick.

**Where they land:** on Home, like everyone with a menu (a kiosk goes to `/display`); the side menu
shows only their pages, and the [how-to guides](./HOW-TO-GUIDES.md) only what those pages need. Any other address, `/display` included, sends them back to Home (`mayOpen`,
`homePath`). With no page ticked on the team they're in, they stay on My account; with only
the Staffing Outlook, which isn't in the menu for now, they go straight to it.

**How "view only" is kept**, three times over:

1. **Saving is refused in one place.** `server/middleware/auth.ts` stops every request that
   isn't a read before its route runs, except `/api/auth/*` (their own session, password and Home background).
   A save added next year is covered without anyone thinking of it. `getWriteTeamId` and
   `getWriteSiteId` refuse them too.
2. **Reading is closed unless opened.** `getTeamFilter` and `getSiteFilter` refuse a View only
   account; a route opens itself with `requireView(event, '<page>', <its gate>)`.
3. **The screens leave out** every button and box that saves (`viewOnly` from `useAuth()`).

`tests/view-only.test.mjs` tries every address the app has, as each page's viewer, and fails if
one opens or saves something it shouldn't.

**A read that also saves is a trap.** Opening the weekly count catches it up with added
supplies and can complete it in the opener's name (`syncOpenCount`), and the first read of
Supplies' lists fills them in. Both skip that when `user.viewing` is set.

**What they're sent about people** goes through `server/utils/boardView.ts`, with the kiosk's:
names and shifts; no UPI, note, start date or contractor flag; a call-in, a leave and a day off
all look the same.

**To add a page:** a row in `VIEW_PAGES`, `requireView` on each read it makes, a read-only
version of the screen, its list in `tests/view-only.test.mjs`, and a row in the table above.

---

## How it is enforced

**Server** — `server/utils/authorize.ts`:

| gate | who passes | used by |
|---|---|---|
| `requireAuth` | any active account | what the kiosk needs: the display board's reads, submitting a request and the UPI lookup (all team-scoped) |
| `requireTeamLead` | Team Lead, Supervisor, Site Manager, Super Admin | everything else a kiosk must not do: schedule and time-off writes, shift swaps, required assignments, targets, the request lists and details, request approve/reject/delete, the Employee Overview, performance errors and notes, attendance points; filing a purchase request (`POST /api/supply-requests`), reading your own (`GET /api/supply-requests/mine`) and the site's "What's coming in" (`GET /api/supply-incoming`), by site |
| `requireSupervisor` | Supervisor, Site Manager, Super Admin | team settings (request rules), blocked dates, setting / changing / removing a leave of absence (`/api/leaves`; reading them is `requireTeamLead`), the change log, the team's accounts (narrowed further by `assertAccountManageable`); in Supplies, changing the count day and working days (`PUT /api/supply-settings`) and the Supplies change log (`GET /api/supply-log`), by site |
| `requireSupplies` | Supplies Coordinator, Supervisor, Site Manager, Super Admin | Supplies Management (`/api/supplies/*`, `/api/supply-vendors/*`, `/api/supply-counts/*`, `/api/supply-orders/*`, `/api/supply-options/*`, `GET /api/supply-settings`, `/api/supply-outlook`, `/api/supply-calendar`, `/api/supply-reports`, the site's purchase requests and marking them ordered / received / declined), scoped by site with `getSiteFilter` / `getWriteSiteId` |
| `requireView(event, page, gate)` | View only accounts given `page` on this team; everyone else must pass `gate`, as before | the reads of the pages in the View only table above. Never on a save |
| `requireSuppliesView` | everyone `requireSupplies` lets in, and View only accounts given Supplies | the reads Supplies' five tabs make |
| `requireSiteMetrics` | Supervisor, Site Manager, Super Admin; View only accounts given it, for their own site | Site Metrics (`GET /api/site-metrics`): **any site** via `?site=` (default the session team's), read-only — counts, rates and team names only (Oct 25 2026) |
| `refuseViewer` | everyone but View only | every save (called by `server/middleware/auth.ts`) |
| `requireSuperAdmin` | Super Admin | teams, sites, deleting accounts, Site Metrics settings (`PUT /api/site-metrics/settings`) |

`getTeamFilter` / `getWriteTeamId` additionally refuse a **no-role** account, a
**team-less** account, a **Supplies Coordinator** and a **View only** account the route
didn't open itself to, so those never reach a team query. The coordinator's refusal lives there, not in each route, because about twenty
team reads need only a signed-in account (they serve the kiosk). `getSiteFilter`
refuses a no-role account and a team that isn't in a site yet. The Employee Overview API
returns its review sections (`performance`, `attendancePoints`; `standUps`, the late history, to Supervisors and up) only to Team Lead
and above.

**Client** — `middleware/auth.global.ts` sends Kiosk accounts to `/display`,
Supplies Coordinators to `/supplies` (My account stays open to them; `homePath` in
`utils/roles.ts`), Team Leads from `/supplies` to `/purchase-requests`, View only accounts to their pages (`mayOpen`) and no-role accounts to
`/account`. Each thing has one home since Jan 2027, when Settings was split: **My account**
(`/account`, everyone, from your name at the bottom of the side menu); **Request rules**, a tab of
Team Setup, locked below Supervisor; **Users** (`/users`, Supervisors and up; anyone else is sent
to where they start), with **Teams** as its second tab for a Super Admin. Users isn't a tab of Team
Setup on purpose: the people who sign in aren't the people who are scheduled (Employees), and a
Super Admin's list is every team's. `/settings` only leads old links on. Client checks are convenience; the server
gates are the authority.

**Exactly one role.** `POST /api/admin/users/create` requires a `role` and
`PUT /api/admin/users/[id]` takes one; both write all seven flags together from
`flagsForRole()`. The Users page offers a single Role dropdown. Reads derive the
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
caller's own team for everyone (Super Admins included — they change team in
the side menu, per browser), and only a Super Admin's user list (the Users page) reads across teams
via the explicit `readsAllTeams()`. A write that names a person, job or shift checks it
is on the caller's team (`server/utils/teamOwnership.ts`), and since migration 024 the
database refuses a cross-team reference too. See `CONTEXT.md` → Multi-Tenancy.

**Sites (Oct 2026, migration 029).** A Super Admin groups teams into sites in Users →
Teams. Supplies Management is site-wide (Site Metrics reads site-wide too): its routes scope by the site of the
session's team (`getSiteFilter`), so every team at a site sees the same supplies and no
other site's. Everything else is still walled by team.

---

## Who manages accounts

Users (`server/api/admin/users/*`, rules in
`assertAccountManageable`, `server/utils/teamOwnership.ts`):

A **Site Manager** manages accounts as a Supervisor does (the Supervisor column), and also makes
someone a Supervisor, or changes a Supervisor's role (Michael, Jan 2027; supervisors could until
then). Who may give which role is `canGiveRole` in `utils/roles.ts`, for the page and the server.

| | Super Admin | Supervisor |
|---|---|---|
| Sees | every team's accounts | their own team's |
| Creates | any role, on any team | Team Lead / Coordinator, Supplies Coordinator, View only or Kiosk, on their own team — never a Supervisor, a Site Manager or a Super Admin |
| Edits (name, role, active), resets passwords | any account | their team's accounts, except Super Admins' (listed, marked "Managed by a Super Admin"); a Supervisor's or Site Manager's name, password and active, but not their role (the box is locked), and nobody is made one |
| Moves an account to another team | yes | no |
| Gives an account more teams (Site Managers, Supervisors and Team Leads; never a kiosk or a Supplies Coordinator) | yes | no |
| Ticks a View only account's pages | on any team, and on several | on the team they're in; other teams' ticks show but stay a Super Admin's |
| Changes an account that also works in other teams, or can look at them | yes | only if they work in every one of its teams |
| Deletes an account | yes (API only; the page deactivates) | no — deactivate instead |

Nobody can deactivate their own account or change their own role, so the last Super
Admin can't lock the install out of team management. Nobody resets their **own**
password from the Users page either: that goes through My account → Change password,
which asks for the current one, so an unlocked supervisor screen can't be used to
take the account over.

**The change log** (Users → Change log) keeps who created an account and as what,
every change of role, name, home team or active, extra teams, View only pages, and password
resets, each under the team it concerns. Until Dec 2026 only extra teams and passwords were
kept, so nobody could see who had made someone a Supervisor.

**A password reset signs the person out on every device** — the wall kiosk too — and
cancels any reset link already emailed to them (`server/utils/password.ts`,
migration 026). It is recorded in the change log (Users → Change log);
nothing is emailed to the person, so the supervisor passes the new password on. Until Sep 2026 all of this was
Super Admin only, and each new site waited on one person for every account.

---

## Rolling the roles out to an existing install

The migration (021) only adds the `is_team_lead` column. On deploy:

1. Nobody's flags change, so nobody is locked out: Super Admins stay Super Admins,
   the kiosk stays the kiosk, and **every Admin is now a Supervisor** with the rights
   they already had.
2. The people who should be **Team Lead / Coordinator** (today's Admins who are
   really leads) need reassigning by hand on the Users page: open the
   person, pick the role, save. Their password and team are untouched; it takes
   effect immediately. What they lose is the Request rules tab.
3. **Check for accounts with no flags before deploying** — after this change they
   cannot do anything until given a role:

   ```sql
   SELECT email, team_id FROM user_profiles
   WHERE NOT is_super_admin AND NOT is_admin AND NOT is_team_lead AND NOT is_display_user
     AND NOT is_supplies_coordinator  -- this column exists from migration 030 on
     AND NOT is_site_manager          -- and this one from 035
     AND NOT is_viewer                -- and this one from 047
     AND is_active;
   ```

   Assign each a role (probably Team Lead / Coordinator) on the Users page right
   after deploying, or beforehand via SQL:
   `UPDATE user_profiles SET is_team_lead = true WHERE email = '…';`

---

## Assigning a role

Users → Add user, or Edit on an existing row → **Role**
dropdown → Save. Every account needs a team as well; the form requires both (a
supervisor's accounts always go on their own team).

Via SQL, set exactly one flag true and the other six false. View only also needs its rows in
`user_view_access`, one of them on the home team.

**Site Manager (migration 035)** changes nobody on deploy: every account starts with the
flag false. A Super Admin makes each manager one on the Users page and, so they reach
the whole site, ticks the site's other teams under "Also works in".

**View only (migration 047)** changes nobody on deploy either: every account starts with the
flag false and no ticks exist. Going back to an older image leaves View only accounts with no
role, so they can open nothing until the newer one is back.

---

## Test fixtures (dev database)

| Login | Role | Team |
|---|---|---|
| `admin@example.com` / `admin123` | Super Admin | Default Team |
| `siteb.admin@example.com` / `testpass123` | Supervisor | Site B |
| `lead@example.com` / `testpass123` | Team Lead / Coordinator | Default Team |
| `kiosk@example.com` / `testpass123` | Kiosk | Default Team |
| `supplies@example.com` / `testpass123` | Supplies Coordinator | Default Team (site Main DC) |
| `viewer@mock.dc.example.com` / `testpass123` | View only: all four pages on Mock DC Days, the schedule on Mock DC Nights | from `npm run seed:supplies` |
| `tenant.test@example.com` / `testpass123` | **no role** — for testing the lock-out | Default Team |

---

**Last Updated**: December 2026

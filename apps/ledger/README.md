# Ledger

A personal, accounting-first workspace for recurring client work: every client obligation is visible, every expected
task is accounted for, and missing work is flagged before it becomes a problem.

Ledger is a **personal productivity tool**. It does not connect to, scrape or automate any employer or authority
system, and it is not a replacement for official accounting systems or filing confirmations. Start with the fictional
demo data; only add real client information where your employer allows it, and keep notes free of sensitive details.

## What's in it

| Screen | What it does |
|---|---|
| Home | A dashboard you arrange. **Customize** adds widgets from a gallery of 24 (today, overdue, upcoming, agenda, waiting on clients, documents to collect, key numbers, workload ahead, this month’s pace, on time, clients needing attention, notepad, deadline radar, årsoppgjør…), drags them into place and resizes them from the corner. The layout is saved to the workspace, so it follows you between devices. |
| My Tasks | A list grouped by when things are due (or by client or status), or a board by status, with search, filters (client, status, priority, type, due date), sorting and saved views. Status and due date change inline; a side panel edits the rest without losing your place. |
| Calendar | The same tasks by year, month, week or day, as an agenda, or with a row per client. Drag an open task to another day, or use the date picker in its panel. Moving one task never changes its schedule. |
| Clients | Searchable, sortable list with open/overdue counts and next deadline; a page per client: its tasks, schedules, meetings, documents, årsoppgjør and history, with contact details, what Enhetsregisteret says and your notes beside them. Archive and reactivate without losing history. |
| Recurring Work | Schedules (rules) that create tasks (occurrences), with a live preview of the next periods. Pause, resume, end, and edit with an explicit choice of which open tasks change. |
| Settings | Name, time zone, date format, defaults; appearance (theme, accent colour, density, start page, reset Home); notifications; checklists per type of task; Excel import, JSON backup, CSV export, restore, data status, erase. |

**Meetings.** Book a meeting (New meeting in the calendar, `M`, or Ctrl/⌘ K) with a day, start and end time, an
optional client, a place and notes. The calendar's Week and Day views show the hours of the day: meetings sit at their
time (overlaps side by side, a line for now), tasks stay in a row at the top since they have a day but not a time.
Click an empty time to book a meeting there; drag a meeting to move it. Month view lists each day's meetings first.
Home has an Agenda widget, and a client's page a Meetings tab. Needs `0004_ledger_meetings.sql` (run `ledger.sql`).

**Notifications on your phone and PC.** Tasks remind you on their due date at 08:00 and meetings 15 minutes before
they start; add earlier ones (a few days, a week, …) in Settings → Notifications, or per task, schedule and meeting under
*Notify me*. Turn them on once on each device. They work while Ledger is open straight away; with Ledger closed too after
a one-time setup in Supabase (an edge function and a 5-minute schedule): see [NOTIFICATIONS.md](NOTIFICATIONS.md).
A **morning summary** (off by default) sends one notification at a time you choose with the day ahead: due, overdue,
meetings and time set aside, weekdays only unless you include weekends. With *Hide names* it shows only the counts.

**Import tasks from Excel.** *Import* in My Tasks (or Settings, or drop the file anywhere) reads a deadline list
exported from your practice system (.xlsx or CSV). Columns such as Gjøremål, Kunde, Kunde-ID, Frist, Periode, Status,
Beskrivelse and Oppdrag are recognised by name; each row becomes a task for the right client (matched by client number,
then name, ignoring case and "AS"; new ones can be created), with its due date, period, status, notes and a task type
read from the Norwegian terms (MVA → VAT, lønn/A-melding → Payroll, årsregnskap → Annual accounts, …). You check
everything first, can undo the import, and importing the same file again only adds what is new and moves changed due
dates. The file is read in the browser; people and change-history columns are not imported. Importing a newer list
shows **what changed** for tasks already in Ledger: new due dates (old → new), tasks the file has closed, and open
tasks it no longer lists (same client, a task name the file uses, due before its last date). Those you can mark done in
the same step; Undo takes everything back. The dialog remembers what the last import did.

**Steps that follow each other.** A task can come after another one (Task panel → *Comes after*). Until that
step is done the task shows "after …" in lists and the panel says what it waits for; finishing a step says which ones are
ready next. Importing a deadline list links them for you: tasks for the same client, period and assignment (Oppdrag)
become a chain in deadline order, e.g. lønnsgrunnlag → lønnskjøring → A-melding.

**Chasing documents.** On a client's Documents tab (or from a task, when that client has documents outstanding),
*Request by email* writes the email in Norwegian or English with what's missing and a date to send it by, opens it in
your own email program, marks those documents as requested and adds a follow-up task for that date.

**Time set aside.** Drag a task from the top of the calendar's week or day view into the hours to block time for it;
drag the block to move it, or set it in the Task panel (Time). Home's Agenda shows today's blocks with your meetings,
and a notification arrives as a block starts. Needs `0006_ledger_flow.sql` (run `ledger.sql`).

**Weekly review** (`G` then `W`, or Home on Friday afternoon). The week in numbers (done and on time, still open,
older, meetings), done per day, what didn't get done with *Move to Monday* per task or all at once (with Undo), who you
are waiting for and for how long, and next week day by day with the busiest day and public holidays. *Mark week
reviewed* hides the Friday prompt until next week.

**Årsoppgjør** (year-end). A season per year: each client's steps (documents, shareholder register, closing, annual
accounts, auditor, tax return, approval, filing to Regnskapsregisteret, tax assessment) with their legal deadlines,
a plan that spreads the work over your weekly hours, and focus lists for what needs you now. Tabs (the tab is in the
address, `?tab=`), each but the overview under a one-line summary of the season:
- **Overview**: progress ring and the next deadlines counting down, the season as a road from December to November,
  what needs you now, the coming two weeks (this week's planned closings against your hours, and what falls due), each
  step across the clients as a stacked bar (pick one to see who has it left), and the pace against last season.
- **Clients**: every client against every step, as a table or as cards (the choice is remembered).
- **Deadlines**: every deadline and target in date order with who is left, what is overdue now, and clients with dates
  of their own.
- **Board**: drag a client to a later step, or press its tick, to mark the steps in between done (Undo).
- **Timeline**: planned weeks and deadlines (month, quarter or season zoom).
- **Checklist**: each client's checklist by phase as a heat map, and the items most often left open.
- **Documents**, **Notes** (last year's "husk", this season's notes and what to carry to next year, searchable).
- **Risk & capacity**: days left against hours left per client; planned hours per week against your capacity.
- **Insights**: the share of steps done week by week against the same clients last season, each step now against this
  day last year, how early each step was done last season, and the season by company form.

A **wall screen** (`/year-end/wall`) shows the season on a second monitor or TV: full screen, kept awake, refreshed
every five minutes.
Needs `0007_ledger_year_ends.sql` (run `ledger.sql`).

**Brønnøysundregistrene.** A client can have its organisasjonsnummer. *Look up* (new client, or Refresh on the client's
page) fetches the company's public facts from Enhetsregisteret's open API: name, organisasjonsform, VAT registration,
employees, industry, roles (daglig leder, styreleder, auditor, accountant), the last filed annual accounts, and any
bankruptcy or winding-up. Årsoppgjør → *Check Brønnøysund…* does this for the whole season, ticks "Til
Regnskapsregisteret" for accounts the register shows as filed, and offers the register's facts where a client's profile
differs. Privacy: only the number is sent, only when you press the button, with no name search; birth dates are never
read or stored, and only what Ledger shows is kept with the client. Needs `0008_ledger_registry.sql` (run `ledger.sql`).
Ledger is a planning aid: the register and Altinn remain the record of what is filed.

**The register against the recurring work.** When the facts from Enhetsregisteret and a client's schedules disagree,
the client's page (and *Check Brønnøysund…*) says so and offers a fix: in Merverdiavgiftsregisteret but no VAT schedule
→ *Add MVA-melding* (two-monthly terms, due the 10th of the second month after the term; check May–June, which is due
31 August); out of the register but a VAT schedule still runs → *End it today* (tasks already created stay); employees
registered but no a-melding → *Add A-melding* (monthly, due the 5th). *Not needed* hides a suggestion for that client
(Undo). Nothing changes until you press a button.

**Tidying up after a profile change.** When a year-end profile changes (no employees, not audited, another company
form) or a step is marked not applicable, the open tasks already made for those steps are listed in the client's
year-end panel, on the season page and after *Check Brønnøysund…*: *Cancel* them (Undo) or *Keep* them.

**Copy a schedule to other clients.** In a schedule, *Copy to clients…* (or the copy button on its row in Recurring
Work) makes the same schedule for every client you tick, or a whole group such as VAT clients. Each copy is separate
and starts from the current period; clients that already have one like it are marked and left out of groups.

**One task, several clients.** In New task, choose *Several clients…* and tick the clients (or a group: VAT clients,
Payroll clients, Pinned, All active, built from the work each client already has). Ledger creates one separate task
per client; nothing links them afterwards, and Undo removes the whole batch.

**Checklists.** A task can hold up to 50 steps, ticked as you go (`2/4` shows in lists and on the board). Settings →
Checklist templates sets the steps each task type starts with; a schedule has its own checklist, copied unticked into
every task it creates. **Waiting since** records when a task moved to *Waiting for client*, so Home can show how long
you have been waiting. **Clients** have a contact person and a list of documents to collect (requested, received).
**Your own views**: filter My Tasks, then *Save view*. **Public holidays**: with Norway chosen (the default),
"move to the next/previous weekday" also skips Norwegian public holidays (Easter, Ascension, Whit Monday, 1 and 17 May,
Christmas); the calendar shows them. **Install as an app** from Settings, or the browser's install button: Ledger then
opens in its own window. The service worker caches only the app itself, never data.

**Adding work fast.** Type one line in the quick-add bar (Home, My Tasks, a client's page) or in `Ctrl/⌘ K`:
`Chase receipts @nordvik fri !high #receipts` → client, due date, priority and tag are recognised and shown as chips
before you press Enter. Dates: `today`, `tomorrow`/`i morgen`, weekdays (`fri`, `fredag`), `next week`, `in 3 days`,
`15.11`, `15 nov`, `eom`. Priority: `!` high, `!!` urgent. The New task dialog understands the same shorthand and has
*Create & add another* (Shift+Enter) for a run of similar tasks.

Keyboard: `Ctrl/⌘ K` search, jump or create; `N` new task; `M` new meeting; `/` task search; `G` then
`H T C W L R Y S` to jump to a screen; `?` lists every shortcut. In task lists: `↑↓` move, `Enter` open,
`D` done, `W` waiting for client, `T` move to tomorrow, `X` select (Shift for a range) for bulk done/waiting/move.
Customizing Home: from a widget's handle, arrows move it, Shift + arrows resize it, Delete removes it.

## How it fits next to Home Memory and Post

Ledger lives in this repository and uses the **same Supabase project**, but it is kept apart on purpose:

- Its own app folder (`apps/ledger`), its own `package.json`, build, tests, CI job and Cloudflare Worker (`ledger`).
- Every database object is named `ledger_*`. Its SQL lives in `apps/ledger/supabase/` and is **not** part of
  `supabase/setup.sql`, so setting up or upgrading Home Memory never touches Ledger, and the reverse.
- No foreign keys to `auth.users` or to any other app's tables. A person's Ledger data is tied to their user id, so
  Home Memory's "delete my account" can neither delete Ledger data nor be blocked by it.
- Its own auth storage key (`ledger-auth`) in the browser, so sessions never collide. The same login works in all apps.
- Its own pg_cron job (`ledger-generate`), next to Post's.

## Setup

### 1. Run it (demo mode, no database)

```bash
cd apps/ledger
npm install
npm run dev          # http://localhost:5180
```

Without Supabase settings Ledger runs in **demo mode**: about 20 fictional clients with schedules, history, overdue
work and a few genuine missing tasks, stored only in this browser (localStorage). The sidebar and Settings say so.
This is not a safe place for real work. With Supabase configured, "Explore with fictional demo data" on the sign-in
screen (or `?demo` in the URL) opens the same demo.

### 2. Connect the shared Supabase project

1. In Supabase, open **SQL Editor → New query**, paste the whole of `apps/ledger/supabase/ledger.sql` and press **Run**.
   It only creates `ledger_*` tables and functions, is safe to run again, and schedules the nightly job if pg_cron
   is available (Supabase has it).
2. `cp .env.example .env.local` and fill in the same URL and anon/publishable key as `apps/web/.env.local`.
   Never use the `service_role` key in the app.
3. `npm run dev`, sign in with your existing account (or create one), and either start empty or use
   **Settings → Load fictional demo data**. **Settings → Erase all data** clears it again.

If you open the app before step 1, it shows a setup screen instead of failing.

> Do not use `supabase db push` for Ledger from this repo: the CLI keeps one migration history per project, which
> Home Memory may use too. Run `ledger.sql` in the SQL editor instead.

### Updating the database

When a new version adds to the database, Settings shows **Database update available**. Run `ledger.sql` again (same
steps as above): it only adds columns and functions to Ledger's own tables and keeps everything you have. Until then the
app keeps working and leaves the new features off. Version 3 adds checklists, "waiting since", client contacts and
documents, and holiday-aware due dates; version 4 adds meetings.

### Environment variables

| Variable | Where | What |
|---|---|---|
| `VITE_SUPABASE_URL` | `.env.local` (dev), `.env.production` (builds) | Project URL. Public. |
| `VITE_SUPABASE_ANON_KEY` | `.env.local` (dev), `.env.production` (builds) | Anon/publishable key. Public by design; access is enforced by row level security. |

No other secrets are needed. Nothing is sent to AI services or third parties.

## Data model

- `ledger_workspaces`: one per person (`owner_id` = auth user id), with time zone and settings.
- `ledger_clients`: name, optional unique reference, active/archived, notes.
- `ledger_schedules`: the **rules**. Frequency (weekly, monthly, quarterly, yearly, or every N weeks/months), the month
  periods align to (calendar or fiscal year), start/end, a due-date rule, creation lead time, "due soon" days,
  default priority, automatic creation on/off, status.
- `ledger_schedule_pauses`: pause history; periods due inside a pause are neither created nor expected.
- `ledger_occurrences`: the actual **tasks**. One-off tasks have no schedule. A schedule's task carries its
  `period_key`, and `unique (schedule_id, period_key)` is what makes generation idempotent. `scheduled_due_date`
  remembers the schedule's date when one task is moved by hand.
- `ledger_reviews`: decisions on expected tasks that don't exist (reviewed, or an exception with a required reason).
- `ledger_activity`: history of task, schedule, client and review changes, written by triggers with the actor.
- `ledger_generation_runs`: every generation run, with per-schedule errors.

Due-date rules are a small tagged JSON union (`month_offset`, `days_after_end`, `weekday`, each with an optional
weekend adjustment), validated in the database. New accounting-specific rules (public holidays, authority calendars)
can be added as new kinds without touching existing schedules.

### Integrity rules enforced by the database

- Row level security on every table; signed-out visitors have no access at all; history and runs are read-only.
- A schedule task cannot be deleted (cancel it instead, so the period stays accounted for); one-off tasks can.
- A client with history cannot be deleted (archive it); the client, frequency, alignment and start date of a schedule
  with tasks cannot change (end it and create a new one).
- A task's schedule and period cannot be changed; `completed_at` follows the status.
- Check constraints on every enum, length and date range; a time zone must be valid.

## Recurring tasks and missing-task detection

The engine is in `src/lib/recurrence.ts` and, identically, in SQL (`supabase/migrations/0002_ledger_engine.sql`).
`supabase/tests/engine.test.ts` runs 300 random schedules through both and requires identical periods and due dates.

**Generation** (`ledger_generate_for`) creates, for each active client's schedule with automatic creation on, every
period whose due date is on or after the schedule's start and its *creation start* (`generate_from`), whose creation
date (due − lead days) has arrived, and that isn't paused. It:

- uses `insert … on conflict (schedule_id, period_key) do nothing` plus a per-workspace advisory lock, so any number
  of runs, at the same time or not, never create duplicates and never change an existing task;
- runs nightly via pg_cron (02:10 UTC) **and** every time the app opens or the date changes while it is open, so it
  doesn't depend on the browser, and a missed night is caught up by the next run;
- records failures per schedule without stopping the others; the app shows them.

**Detection** (`src/lib/missing.ts`) compares every period that should exist by today with the tasks that do:

| State | Meaning |
|---|---|
| Missing | Expected, but due before the schedule started creating tasks (added later than its start), or the schedule is check-only. |
| Generation failed | Automatic creation was responsible for it and the task doesn't exist. |
| Not yet due | The next expected task, with the date it will be created. |
| Exception / Reviewed | You recorded a decision; the reason is kept. |

Nothing is created or dismissed automatically. Cancelled tasks count as accounted for.

**Editing a schedule** never rewrites completed, cancelled or earlier tasks. When the change affects tasks (title,
notes, type, due-date rule) and open tasks exist from today, you choose: update those open tasks (keeping dates you
moved by hand and titles/notes you edited on a task), or only affect tasks created from now on.

## How the interface is built

- Colours (light and dark), type sizes, radii, shadows and motion are tokens in `src/index.css`. Components use only
  those, so a change there reaches every screen.
- `src/ui/` holds the shared parts: card, tabs, meter, notice, fields, badges, avatars, tooltips, empty states, dialogs,
  panels and menus. A new screen is put together from them instead of getting its own versions.
- A layout follows the width of the card it is in (container queries), not the window, so the same list works in a
  narrow widget, on a tablet and on a wide screen. On a phone there is a tab bar at the bottom, and small panels (a
  filter, a date) come up as a sheet from the bottom edge.
- *New task* is the one filled button on a screen; what a page offers itself is quieter.
- A dialog or panel takes the keyboard when it opens and gives it back to what opened it (`src/ui/focus.ts`). A field that
  is saved when you leave it is also saved when its panel closes (`src/ui/draft.ts`).
- A hidden table for screen readers goes with every chart, inside a hidden `div`: a hidden `table` still takes up width.

## Tests

```bash
npm test              # Vitest: dates, recurrence, filters, missing detection, seed, demo store,
                      # plus the SQL in an in-process Postgres (PGlite): RLS isolation, constraints,
                      # history, idempotent/concurrent generation, pauses, catch-up, failures, end/apply
npm run test:e2e      # Playwright, against demo mode: dashboard, task create/complete/reload,
                      # rescheduling, schedule preview + no duplicates, missing-task review, calendar, keyboard
npm run build         # type check and production build
npm run build:sql     # regenerate supabase/ledger.sql from the migrations
npm run build:function # regenerate supabase/dashboard/ledger-notify.ts (the notification server)
```

Date handling is tested across month ends, leap years (2024, 2028, 2100, 2000), ISO week-years and the 2026
daylight-saving changes in Europe/Oslo. Due dates are plain calendar dates, so they can't shift with time zones.

## Hosted demo page

`npm run build:artifact` builds the whole app into one self-contained file, `dist-artifact/ledger.html`, in demo
mode. That is the version published as a private page on claude.ai. There the route is kept in memory (the page can't
change its own address) and backup/CSV export copy to the clipboard instead of downloading.

## Deployment: at /ledger/ on the Home Memory site

Like Post at `/post/`, Ledger is served from the same Cloudflare Worker as Home Memory, at
`https://<your reminder site>/ledger/`. Nothing needs setting up in Cloudflare:

- `apps/web`'s `npm run build` runs `apps/web/scripts/add-ledger.mjs`, which builds `apps/ledger` with base `/ledger/` and
  copies it to `dist/ledger/`. If that step fails, it prints a warning and Home Memory and Post still deploy.
- Under `/ledger/` the route lives after the `#` (`/ledger/#/tasks`), so the Worker and Home Memory's service worker
  need no Ledger routes. Home Memory's service worker ignores `/ledger/` (as it does `/post/`).
- `apps/web/public/_headers` gives `/ledger/*` its own Content Security Policy (only this site, `*.supabase.co`, and
  `data.brreg.no` for the organisasjonsnummer lookup).
- The Supabase URL and publishable key come from `apps/ledger/.env.production` (public by design; RLS protects the data).
- Ledger keeps its own sign-in (browser key `ledger-auth`); sign in once with the same account as Home Memory.

## Backup and restore

- **Settings → Import and backup → Download backup** saves one file (JSON) with clients, schedules, pauses, tasks,
  reviews and recent history. Do this regularly; it's also how you move between demo mode and Supabase.
- **Export tasks**, right below it, is for a spreadsheet (CSV).
- **Restore**: on an empty workspace (**Erase all data**, at the bottom of Settings, first if needed), **Restore…** recreates
  clients, schedules, pauses, tasks and reviews with their original ids; generation then fills in anything that came
  due since. The history in a backup is for reference; a restored database starts a new history.
- Supabase also keeps its own daily backups of the whole project (depending on your plan); a point-in-time restore
  there restores Home Memory and Post too, so prefer Ledger's own JSON backup for Ledger-only recovery.

## Not in this version

Multi-user workspaces, time tracking, billing and AI
features. The workspace model leaves room for more than one user.

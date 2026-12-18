# Home Memory: Design Document

Status: draft v1 (pre-code). Working name: Home Memory.
Owner: Andreas. Context: personal project, Norway, iPhone, Windows desktop, buying a large house with a large garden within ~3–4 months.

---

## 1. Problem

Forgetting is a failure of **retrieval cues**, not of storage. Traditional todo lists and time-based reminders fail because the moment a memory is needed (walking past the pharmacy, standing in the hardware store, looking at the boiler) is not a moment in time, it is a *context*.

Second, the user has repeatedly tried reminder apps and they die after about a week: capture depends on discipline, discipline fades, and once the app stops being fed it stops being useful.

## 2. Vision

> A memory that taps you on the shoulder.

Three verbs:

1. **Capture**: under 3 seconds, no decisions, from wherever you already are.
2. **Anchor**: attach the memory to context (place, thing in the house, season, person). The app proposes, the user confirms with one tap or ignores it.
3. **Surface**: show it at the right moment (push) or when asked (pull).

It is an *external memory*, not a productivity system.

## 3. Design principles

1. **Survive a month of adding nothing.** The app must remain useful and must not degrade into a wall of overdue items if unused for weeks.
2. **Two layers.** *Autopilot* (works with zero input: seasonal house calendar, weather nudges, imported house data) and *Capture* (the memory part, extremely low friction).
3. **Capture from where you already are.** Siri, Action button, lock-screen widget, share sheet, camera-roll sweep, a shared inbox for the spouse. Not "remember to open the app".
4. **Push-first, answerable from the lock screen.** Notifications carry actions (Done / Snooze / Not this time). Opening the app should be optional.
5. **Structure only where it fires something.** Places, recurrences and Things (objects with history) are structured. Everything else is found by search / ask.
6. **AI proposes, human confirms.** Raw capture is always preserved. No silent reorganisation. The app works with AI turned off.
7. **No guilt.** No red overdue counters, streaks, priorities, or required due dates.
8. **Every push path has a pull fallback.** Location triggers will sometimes miss, so "what's near me?" and an "I'm heading out" button always work.
9. **The data outlives the app.** Open export (Markdown, JSON, photo folder) from day one. This is a 10-year store.
10. **Offline is normal.** Capture queues locally; emergency info and reference facts are cached.

## 4. Two kinds of memory

| | Tasks / reminders | Reference facts |
|---|---|---|
| Examples | "Buy paracetamol", "clean gutters" | "Bedroom paint NCS S0502-Y", "hall bulbs E27 warm", "fridge filter model X" |
| Trigger | Place, season, completion | At a relevant store, or asked |
| Failure | Never done | "What size was it again?" at the shop |

**Store mode**: on arriving at a place category (hardware store, paint shop, furniture store), show open fix-items with photos and measurements *plus* the reference facts that category usually needs. This is the signature feature.

## 5. Context signals

| Signal | Use |
|---|---|
| Location (fixed place or *category*, e.g. any pharmacy) | Arrival triggers; capture-location stamp (notes made at the house default to the house) |
| Leaving / arriving home | "Heading out" and "just arrived" surfaces |
| Weather forecast | Frost → drain outdoor taps; no gutter jobs in rain; dry weekend → outdoor painting |
| Calendar | "Free Saturday: 3 small jobs fit" (later) |
| Camera / OCR | Photo of appliance label → model, serial, manual, suggested schedule |
| Camera roll | Weekly sweep of photos/screenshots taken at home or in shops → "anything to remember?" |
| NFC / QR tags (later) | Tag on boiler / fuse box / shed → manual, history, log-a-note |
| Car (later) | Spoken cue when passing a target |

## 6. Norway-specific layer

To be verified against local rules and with professionals; treated as an editable starting template, not authority.

- **Import the tilstandsrapport (condition report) and the FINN listing.** TG2/TG3 findings become dated fix-items and maintenance horizons. Year built, heating, roof type, etc. seed the house profile. This is the largest "app does the adding" win.
- **Move-in photo documentation.** Dated photos of the state at handover, valuable if a defect claim (reklamasjon) is ever needed. Check the specifics of avhendingsloven separately.
- **Seasonal template for a large house and garden:** gutters (autumn); outdoor taps before frost; snow/ice on roof and paths; chimney sweep (feier) and fire-safety check; smoke detectors and extinguisher; heat-pump and ventilation filters; facade staining/painting on a multi-year cycle; roof moss; lawn, trees, drainage, fences; septic tank / well if the property has them; radon and moisture checks in basements.
- **Emergency card:** water shutoff, fuse box, gas (if any), key contacts. Offline, two taps, shareable with spouse or house-sitter.

## 7. Notification policy ("somewhere in between")

- Place triggers: fire **once per visit**, with a cooldown. "Not now" keeps the memory for the *next* visit.
- All non-location, non-urgent items are **batched into one weekly digest** at a user-chosen time.
- Time-critical exceptions (e.g. frost warning) may push immediately.
- After a long absence, show one quiet catch-up digest, never a backlog.
- Hard cap on non-location pushes per day (default 1).

## 8. Data model (draft)

Everything starts as a **Memory**; structure is optional and additive.

- **Memory**: id, household_id, author, created_at, raw text, media (photos / voice / links), capture_location, capture_context (weather, at-home flag), status (`inbox`, `active`, `done`, `dismissed`), ai_suggestions (proposed anchors, unconfirmed).
- **Anchor** (zero or more per Memory):
  - `Place`: fixed point or category (pharmacy, hardware store), radius.
  - `Thing`: object/appliance/area in the house.
  - `Season/Window`: e.g. "Sep–Oct, before first frost".
  - `Recurrence`: fixed calendar or from-completion interval.
  - `Condition`: weather predicate (e.g. forecast < 0 °C).
- **Thing**: name, room/zone (free text, optional), facts (key/value: model, serial, paint code, size), documents (manuals, receipts, warranty end), photos, event log.
- **Event** (history): done / serviced / repaired / replaced, date, cost, photo, note, performed_by.
- **Reference fact**: a Thing fact or standalone (measurement, paint code, bulb type) tagged with the place categories where it should surface.
- **Place**: saved locations and categories with resolved POIs.
- **Household**: members (self, spouse), shared inbox, notification prefs.
- **House profile**: year built, heating, roof, garden features, septic/well flags, seeded template.

Completing a recurring Memory writes an Event and schedules the next occurrence automatically.

## 9. Architecture

### Platform (decided)

- **Phone: Expo (React Native, TypeScript).** Built with EAS cloud builds (no Mac needed) and distributed via TestFlight (Apple developer account, $99/year, accepted). Development builds are required for background location (Expo Go cannot do it on iOS).
- **Backend: Supabase.** Auth, Postgres, storage for photos, edge functions for Claude API calls (parsing, OCR, report import) and scheduled jobs (weekly digest, weather checks, push dispatch).
- **Web: React (same TypeScript types) for Windows desktop and as a home-screen web app on the spouse's iPhone.** Web push enables notifications; no geofencing there, which is acceptable for a "just add things" role.
- **Sync/offline:** captures queue locally (SQLite) and sync when online; cached read-only copies of Things, reference facts and the emergency card. Full local-first sync is explicitly deferred.
- **AI:** Claude API from edge functions only (keys never on device). Used for parsing brain dumps, reading labels/receipts, importing reports, and later "ask your house". Everything AI-generated is a suggestion.

### Location on iOS: constraints we design around

- ~20 monitored regions per app: register the most relevant regions dynamically and refresh on significant location change.
- "Always" permission with the two-step prompt; needs a clear in-app explanation.
- Practical radius floor ~100–200 m; events can be delayed.
- ~64 pending local notifications.
- Passing ≠ entering: use dwell and cooldown to reduce false positives.
- Category triggers ("any pharmacy"): pre-resolve nearby POIs around home, work and regular routes; extend to on-demand nearby search later.
- Personal-build caveat: paid developer account and TestFlight builds; expect some yearly OS-driven maintenance.

### Known risks

| Risk | Mitigation |
|---|---|
| Geofence reliability disappoints | Spike first; pull fallback (widget, "heading out", map) |
| Expo native gaps (widgets, Action button, App Intents) | Shortcuts fallback; targeted native modules |
| Capture decay (the real risk) | Autopilot layer, camera-roll sweep, spouse inbox, guilt-free digest |
| Notification fatigue | Notification policy in §7 |
| Photo storage growth | Thumbnails local, originals in object storage |
| Privacy of home photos | Private storage, RLS per household, user's informed choice on cloud AI |
| App abandonment | Dogfood with real errands before the house arrives; success gate below |

### Decisions made while building Milestone 1

- **Capture without native code.** Capture keys + an anonymous `capture_memory` RPC let an iOS Shortcut post text
  to the inbox (Siri, Action button, share sheet, Windows scripts). See `docs/CAPTURE.md`. Native App Intents /
  widgets can come later.
- **Category places** ("any pharmacy") are resolved to real shops with OpenStreetMap (Overpass), cached on the
  device, and re-fetched after moving >2 km or after 24 h.
- **Geofence budget.** At most 19 nearby regions plus one 1.5 km "refresh" region; leaving the refresh region wakes
  the app to re-pick the nearest regions. Only places with active memories are watched.
- **Reminder logic is plain, tested TypeScript** (`apps/mobile/src/core`): region selection, once-per-visit and
  cooldown rules, snooze handling, notification text.
- **"Are you here?"** A place's radius is also its prompt distance (per place, 100 m–1 km). While the app is open,
  a bar at the bottom asks "Are you at IKEA?"; "I'm here" opens that place's checklist (memories at the place, tick to
  complete, add several items at once). In the background the notification carries the same "I'm here" action.
  A Live Activity / Dynamic Island version would need native code and is a later option.
- **Maintenance model.** `maintenance_tasks` (interval or seasonal window) + `maintenance_events` (history with cost
  and note). `complete_maintenance` schedules the next occurrence. No overdue state: tasks are due, coming up, or later.
  `seed_house_template` inserts a Norway-oriented starter calendar switched by a house profile. Timing rules are
  covered by tests in `supabase/tests`.
- **Visual design: "E".** D's look (Bricolage Grotesque + DM Sans, white cards, one red-orange accent) with A's layout
  (title, sections, cards, four tabs). To-do wording: tabs To-do / House / Places / Settings, circles to tick,
  sections Near you / At a place / Anytime. To-do has a List | Map toggle. Floating Liquid Glass tab bar and "Add a
  to-do…" bar (system glass on iOS 26+, blur fallback), adjustable in Settings (Clear / Glass / Frosted). The design
  canvas is the reference.
- **AI place suggestions.** Edge function `suggest` (Claude API, structured output, low effort) proposes a saved place or
  a shop category for a to-do that has none; the model's ids and categories are validated, nothing is applied without a
  tap, and `suggested_at` limits it to one call per to-do. Recurrence suggestions and photo reading are later.
- **House facts.** `house_facts` (emergency card, measurements, paint, appliances) with `surface_at` shop categories;
  facts tagged for a place's category appear as "Useful here" on its list. Emergency facts are cached on the phone.
  A specific place can carry a shop kind (e.g. IKEA = hardware) so facts surface there too.
- **Custom recurring tasks.** `add_maintenance_task` (interval or yearly window, optional last-done date).
- **Hardening.** Longer invite codes, throttled and rotatable; triggers keep places, to-dos and photos inside one household.
- **Recurring suggestions.** The `suggest` function can also say a to-do is really a repeating job ("clean gutters every
  autumn"); "Make recurring" creates the house task and retires the to-do. Only offered when the text implies repetition.
- **Tilstandsrapport import (web).** Edge function `import-report` reads the PDF (Claude, structured output, streamed)
  and returns TG3/TG2/TGIU findings with measure, horizon and NOK estimate; the model output is cleaned and capped.
  You choose findings (TG3/TGIU pre-selected) and they become to-dos. Nothing is stored except the PDF in the private bucket.
- **Export.** Web Settings builds a zip (readable Markdown, JSON, all photos) so the data outlives the app.
- **Reminders without a native app.** Read-only reminder keys (`feed_keys`, hashed, revocable) open links on the web
  app's own domain, served by one Netlify function: `/api/remind` (to-dos at a place or shop kind, or a weekly digest, as
  plain text) and `/calendar.ics` (house tasks). iPhone Shortcuts automations (Arrive, Time of Day) call them and show a
  notification; Calendar subscribes to the feed. It uses iOS's own geofencing, needs no Apple account, and is the bridge
  until the native app exists. The feed is narrow by design: no authors or photos, only shop-tagged facts (the emergency
  card never leaves the database). Tested end to end from the SQL function through the Netlify function to the final text.
  See `docs/REMINDERS.md`.
- **Get set up card + invite link (web).** A compact card on the To-do page shows progress and only the next step (places,
  first to-do, house calendar, emergency card, iPhone reminders, partner); steps tick themselves off from real data and it can
  be hidden. Settings can copy an invite link (`/?join=CODE`); it pre-fills the code for the partner after sign-up.
- **To-dos with a place and a date (web).** The add and edit sheet has one "Where?" search: type a shop ("kiwi myren"), a kind of
  shop ("apotek", which means any pharmacy) or an address. Shops and addresses come from Photon (OpenStreetMap data,
  Norway only); saved places are matched first and reused, so there are no duplicates. "When?" is Today / Tomorrow / Weekend /
  Next week or any date, plus an optional time (migration 0008: `memories.due_on`, `due_time`, `places.address`). The list has
  sections Today, Coming up, At a place, Anytime. Ticking or deleting shows an Undo (deleting is a soft delete, purged after
  30 days); changes from your partner appear live (Supabase Realtime) and when the app returns to the foreground.
- **Map as part of the app (web).** The To-do screen has a List / Map switch. The map is full-bleed behind the same glass
  controls, as a MapLibre vector map (OpenFreeMap, OSM raster fallback; dark theme is a CSS-inverted canvas), pins with counts, quiet dots for saved
  places without to-dos, radius circles, and a draggable bottom sheet (peek, half, full) listing the places by distance.
- **Language and appearance (web).** Norwegian and English (default from the browser, switch in Settings; the reminder links
  and the starter house calendar follow it) and Automatic / Light / Dark. Translations are JSON dictionaries checked at compile
  time for missing keys; the Norwegian wording deserves a native read-through.
- **Glass.** In Safari and Firefox the bars are blurred, saturated and lit (highlights, rim light, ambient background). The
  real refraction of iOS 26 exists only in native apps. In Chromium browsers (Chrome, Edge) the bars additionally refract
  through an SVG displacement filter, enabled by detecting Chromium, never by feature-testing (Safari mis-reports support).
- **More on the web (migration 0009 and friends).** Repeating to-dos (daily, weekly, monthly, yearly; ticking one off creates
  the next, with Undo), a small avatar for who added each to-do and "Done by" at shops, swipe right to finish or left to delete,
  a weekly recap card, a three-step first-run tour, text size and high-contrast settings, offline capture (a service worker
  opens the app without signal; to-dos written offline wait on the device with a "waiting for connection" badge and are sent
  when you are back online), sharing into the app (Android/Windows), notifications when your partner adds something (Web Push;
  `docs/NOTIFICATIONS.md`) and "Add from a photo" for labels, tins and warranties (`read-label`).
- **Phone app parity.** The iPhone app has the same to-do features (dates, times, repeat, place search, edit, undo, swipe, avatars,
  recap, tour, live updates, offline capture, label photos, Norwegian, light/dark) and adds a normal local notification at the
  due time. Shared logic is written once in the web app and copied by `scripts/sync-shared.mjs`. It has been type-checked and
  its pure logic unit-tested, but not run on a device.
- **Known limitation:** a partner's new memory reaches the other phone's geofences only when that app is opened or
  the phone leaves its refresh region (no background push yet).

## 10. Roadmap

**Milestone 0: Location spike (throwaway, ~1–2 weeks of real use).**
Minimal dev-build app logging geofence enter/exit and significant-location events during normal life. Output: measured hit rate, latency, false positives, battery impact. Decides how much weight pull fallbacks need.

**Milestone 1: Capture + place reminders for errands (dogfood ≥ 1 month).**
- Capture: Siri/Shortcuts, widget, share sheet, photo, voice → inbox.
- One-tap AI-suggested anchors (place / recurrence / thing), skippable.
- Place and category triggers with cooldown and snooze-until-next-time.
- Spouse adds via web app (shared household inbox).
- Notification actions (Done / Snooze / Not this time).
- **Success gate:** still adding things in week 3–4; place reminders judged trustworthy.

**Milestone 2: House layer (ready by key date, ~3–4 months).**
- House profile + Norway seasonal template (autopilot).
- Tilstandsrapport / FINN import.
- Things, maintenance with from-completion and seasonal recurrence, history log.
- Reference facts and store mode; emergency card.
- Camera-roll sweep; move-in photo documentation flow.
- Weekly digest; weather-aware nudges (frost).

**Later:** NFC/QR tags, floor plan with photo pins, LiDAR room measurements, "ask your house" search, receipt/email forwarding, browser clipper, free-Saturday planner, sale-ready dossier export.

## 11. Explicitly not doing

Required due dates, priorities, tags/projects/folders, streaks, overdue red counts, social features, silent AI reorganisation, notifications on every pass of a location, elaborate onboarding wizards.

## 12. Open questions

1. Minimum viable set of Milestone 1 capture channels: Siri + share sheet first, widget/Action button second?
2. Spouse: household inbox via web app only, or invite to the phone app later once trust is built?
3. Category triggers: pre-resolved POIs first (simple) vs on-demand search (general).
4. Which Places/POI data source (MapKit, Google Places, OpenStreetMap) fits Norwegian coverage and cost?
5. Supabase region and data-residency preference (EU).
6. Confirm legal/regulatory items in §6 before encoding them as advice.

- **Limits and accounts (migration 0010).** The AI functions refuse after a daily cap per person (suggestions 100, label photos 15,
  report imports 3; `ai_take`), so credits cannot run away. "Delete my account" in Settings removes the login and, if you are alone
  in the household, all of its data and files; in a shared household the to-dos go to the partner. A privacy page is at
  `/privacy.html` (add your contact email there).
- **Smart add, assigning, pinning, shopping view, moving, install, routes (migration 0011).** The add sheet reads free text on the device
  (`lib/quickAdd.ts`, English and Norwegian: places by name or "work/home" words, kinds of shop, today/tomorrow/weekdays/"in 3 days",
  "before 21.00", repeats, "for Kari", several to-dos split on "then", "I need to", new lines; "do that before 21.00" attaches to the
  earlier to-do). A "Sort with AI" button calls the `parse-tasks` function for harder text. `memories.assignee_id` and `pinned` (a
  trigger keeps the assignee inside the household; partner pushes say "gave you"). A place sheet opens in a big-rows shopping view with
  a progress bar. House has a Moving tab (`lib/moving.ts`): a Norwegian checklist with dates counted from moving day. An install card
  offers Chrome's prompt or the iPhone Share steps. **Plan a route** (`lib/route.ts`, `routing.ts`, `RouteSheet`): tick places, pick
  start (default your position) and finish (default a place called home), get the best order (exact up to 8 stops) counting drive
  time from the public OSRM server, time at each stop by kind of shop, rush-hour factors by time of day, and today's "before HH:MM"
  deadlines; draws the line and numbered stops on the map and hands the ordered stops to Google or Apple Maps. Limit: OSRM has no
  live traffic; the rush-hour factors are estimates and the maps apps use live traffic when you drive.
- **Phone app 0.2.0 catches up with the web app.** Smart add (on-phone reader shared with the web through `scripts/sync-shared.mjs`, plus "Sort with AI"),
  who a to-do is for and the filter, pinning, shopping view and list splitting in a place list, the Moving tab, the route planner screen (map line,
  numbered stops, hand-off to Apple or Google Maps), delete-my-account, and an error screen instead of a blank one. The shared logic is tested in
  `apps/web` (`quickAdd`, `route`, `moving`); the phone screens are type-checked and the iOS bundle builds, but have not been run on a device.
  Sideloaded apps stop opening after 7 days (free Apple ID) and update only by installing a new build; there is no over-the-air update path.
- **To-do details (migration 0013), web and phone.** Notes, a checklist (steps tick inside the row; a repeating to-do's steps start unticked again), priority
  (none, low, medium, high: coloured ring and chip, sorted after pins), "remind me" before the time (5 min to 2 days; the phone schedules the local notification
  earlier, the `notify-partner` function's due mode does the same for push), two more repeats (weekdays, every other week; also in the calendar feed), tap the date
  chip to move a to-do (today, tomorrow, weekend, next week, any date, no date, with undo), upcoming grouped by day, a banner to move everything late to today,
  search through notes and steps, keyboard keys on the web (n new, / search), and the app icon badge on the phone. Natural language also understands
  `!!!`, `p1`-`p3`, "urgent", "every weekday", "every other week". Details are only sent when used, so the apps keep working until `upgrade.sql` is run.
- **Tags, manual order, calendar (migration 0014).** `#tag` in the add text (or the Tags field under More) puts small labels on a to-do (`lib/tags.ts`). One Filter sheet narrows the list by person, minimum priority and tag (`lib/todoFilter.ts`), with removable pills, replacing the row of person chips. "⋯" holds Reorder (arrows move a to-do inside its own group; `sort_order` beats priority but not a pin; `lib/order.ts`), the completed list (web) and route planning. A Calendar view (List / Calendar / Map switch) shows a month with a dot per day coloured by the most important item, and the chosen day's list below with an add-on-this-day action (`lib/agenda.ts`). New columns are only sent when used, so the app works before `upgrade.sql` is run.
- **Leave-by reminders, briefing, duration, select (migration 0015).** Reminders sit in plain sight once a to-do has a date: *Remind me* (at the time up to 2 days before), *Tell me when to leave* and *Takes* (15 min to 3 h). Leave-by (`lib/leave.ts`, phone only) works out the drive from the phone's last known position to the place (OSRM, slowed by the rush-hour estimate in `lib/route.ts`) and rings that long plus 5 minutes before the time; it is planned again on every load, so it follows you. The morning briefing (`lib/briefing.ts`, phone Settings) is one notification a day at a chosen time with the day's count and first titles, planned a week ahead. Quick add reads "remind me 30 min before" and "takes 45 min". The To-do menu has *Select* for completing, moving or deleting several at once. Local notification budget on iOS is 64: due reminders 40, leave-by 12, briefing 7.
- **Less clutter (0.8.0).** The to-do header is two rows: title with Search, Filter (count badge) and "⋯", then the List / Calendar / Map switch; active filters show as removable pills only while any is on. Plan a route lives in "⋯" (and the map view). The add sheet keeps Where, When, Reminders and the photo button in view; priority, checklist, tags, notes, who it is for and pin sit behind *More*. The weekly recap card is off by default (Settings → To-do list). First run shows one thing at a time: the guided start, else the setup checklist (web), else the install card (web). The AI "sort this out" button only appears when the server says the reader is set up (`parse-tasks` answers `{probe: true}` with `{ok: true}`, so redeploy it).
- **When I leave (migration 0019).** A to-do at a place has `place_trigger`: `arrive` (default) or `leave`. The geofences already report both directions, so `core/surfacing.ts` now rings leave-to-dos on *exit* ("Leaving Home: buy diapers", once per departure with the usual 3-hour cooldown) and arrive-to-dos on *enter* only. The add sheet shows the choice once a saved place is picked; quick add reads "buy diapers when I leave home", "before I leave", "on my way out of", "når jeg drar hjemmefra". Needs "Always" location on the phone; the web app only shows the setting.
- **General upgrade (0.10.0).** Out-of-date database: both apps check once for the columns they use and show a banner ("run upgrade.sql") with a re-check button; the phone Settings has a Sync and reminders card (last sync, waiting and failed to-dos, database status, the next planned notifications). Photo links no longer hold up the list or the reminder planning (they are cached for 50 minutes and loaded on the side). The phone keeps the last list for offline starts and says when it is offline. Actions that fail offline (delete, move, tick a step, bulk actions) now say so instead of failing silently, and the bulk actions have undo. Quick add reads a bare "30 min before" only at the end of a phrase, so "gift 2 days before the party" keeps its words. Tapping a reminder or leave-by notification opens that to-do. The select bar fits 320 px screens.
- **Computer layout.** At 1000 px and wider the web app switches to a desktop layout (`useDesktop`, CSS block at the end of `styles.css`): a side bar with the four screens and the key hints (N new, / search, 1-4 switch screen) replaces the floating bottom bar; the page is centred beside it; the to-do screen is two columns, the list on the left with the add bar pinned to its top, and a month calendar with the chosen day's agenda on the right; the map keeps the whole window with the places list as a panel on its left; add and edit open as centred dialogs; rows show a delete button on hover. The installed app (Chrome or Edge: install icon in the address bar) opens in its own window, reuses it (`launch_handler`) and has a New to-do shortcut (`/?new=1`). It reads and writes the same database as the phone, so changes show on both within a moment. Below 1000 px nothing changed.
- **More for the computer (web, 1000 px and up).** House, Places and Settings use the width (card grids, two-column Settings). The to-do screen gets a Week board (the next seven days as columns, plus strips for Late and No date; drag a to-do onto another day to move it), drag-and-drop onto a day in the calendar panel, a keyboard cursor (J/K or arrows, X finish, E or Enter edit, T tomorrow, M pick a day, P pin, Delete remove) and a command palette (Ctrl or Cmd + K) that runs commands and jumps to a to-do. The month bar on house jobs now also shows repeating "every N months" jobs, marking the months they come due (`lib/ribbon.ts`, web and phone).
- **Condition report tab (migration 0020).** House > Report keeps the findings of a tilstandsrapport apart from the to-do list (`condition_items`: grade TG3 or TG2, or a health-and-safety or legality note, what was found, what is recommended, when to act, the report's own cost band where it gives one, status open / done / skipped, a note, and a link to a to-do if you sent it there). The tab shows counts per grade, progress, filters (grade, urgency, show finished), groups by part of the house, and per finding: Done, To my to-dos (title = the part, the finding and advice as notes, tags #tilstandsrapport and #tg2, priority from the grade), Not relevant, Note. The 30 findings of the Vestre Einaren 20 report (2 TG3, 22 TG2, 5 safety, 1 legality) are typed in at `lib/conditionSeed.ts` and loaded with one button on an empty tab (safe to press twice). The older PDF reader (`ReportImport`, in House) still turns a report into ordinary to-dos.

- **General UX pass (0.12.0):** contrast and tap-target fixes, labelled form fields, Settings regrouped (one Appearance card), "Recently deleted" (30 days, restorable) on web and phone, discard guard on unsaved new to-dos, house jobs that are due show as a card on the To-do list. Bug fix: the 30-day purge now counts from when an item was deleted (`updated_at`), not when it was created.

- **Weather reminders (0.13.0):** shared household rules (`weather_rules`, migration 0021): a scenario (rain, snow, frost, strong wind, heat, thunderstorm) with a threshold, a checklist, when to remind (the evening before or that morning, at a time), and how often (once per spell, the default, where a new spell needs N dry days in between, or every matching day), plus quiet weekdays, a pause date and one follow-up if not ticked. Forecast from Open-Meteo (daily values only, 3 past days + 7 ahead) for the chosen or Home place, cached an hour. The planning is pure and tested in `lib/weather.ts`. The phone plans local notifications (at most 4 of the 64 iOS allows) every time the list loads or a rule changes; a live alert also shows as a checklist card on the To-do list, and ticks (`weather_done`) are shared with your partner. Limits: no server push on a free Apple ID, so the phone only learns about a changed forecast when the app is opened.

- **Over-the-air updates (0.14.0):** the phone app uses `expo-updates` with the website as the update server (no Expo account): `scripts/publish-ota.mjs` writes an Expo-Updates manifest and the exported bundle under `apps/web/public/ota/<runtimeVersion>/`; `_headers` adds `expo-protocol-version: 1` and no-cache on the manifest. The app checks on open/foreground (every 15 min at most) and offers "Restart now"; Settings > App updates shows the running version. See `docs/UPDATES.md`.

- **House register (0.15.0, migration 0022):** House > Register has three tabs. *Appliances* (name, kind, brand/model/serial, room, bought on, price, store, warranty end with +2/3/5 years from the purchase date, a link to the manual or receipt, who services it, notes) sorted by warranty end; warranties ending within 60 days are marked, a card on the To-do list shows those ending within 30 days, and the phone plans one notification 30 days before the end (at most 3, at 09:00). *Trades* (plumber, electrician, ...; call and email buttons) that can be linked to a recurring house job, a condition-report finding and an appliance. *Costs* for a year: the cost written down when finishing a recurring job (`maintenance_events.cost_nok`), costs logged here (`house_costs`, optionally linked to a tradesperson, an appliance or a report finding) and the price of appliances bought that year, with a total and a month bar. In the condition report each finding has "Log a cost" and shows what has been spent on it; the summary shows the total spent. Files (receipts, manuals) are links only: nothing is uploaded. Pure logic and tests: `lib/register.ts`.
- **Weather v2 (0.15.0):** the forecast also carries the 24 hours of each day (Open-Meteo `hourly`), so a reminder can say "from 14:00" and a rule can ring N hours before the weather starts (`lead = hours_before`, `lead_hours`; not before 06:00, and weather that starts in the small hours rings the evening before at 20:00). A rule can be for one person (`owner_id`); the other phone neither rings nor shows the card. Columns are only sent when used, so rules still save before `upgrade.sql` is run again.

- **"When I leave" waits for you to arrive (0.15.1):** iOS reports "outside" for a spot the moment it starts being watched (expo-location turns that into an *exit* event), so a "when I leave the shop" to-do set up beforehand used to ring at once. A leave to-do now rings only for a departure from a spot you were seen arriving at (`insideIds` in the surface state, one entry per watched shop); an exit with no arrival first is ignored. Set up while you are at the place, the arrival is seen when the spot starts being watched, so it rings when you leave. Tested in `core.test.ts`.

- **Photos open full screen (0.15.2):** tapping a photo on a to-do (the list rows, and the edit screen on the phone and the edit sheet on the web) opens it large: on the phone swipe between the to-do's photos and pinch to zoom, on the web the arrows or left/right keys, Escape closes (`PhotoViewer` on both). Before, the phone thumbnails could not be opened at all.

- **Place events and late-leave catch-up (0.15.3):** a "when I leave" to-do depends on iOS delivering the *left* event of a small area to the app, which can fail (location not set to Always, the app force-quit, a short or weak movement). Settings > Diagnostics now has **Place events**: the last arrive/leave events the phone saw, whether each rang or why not (`not-inside`, `cooldown`, `nothing-due`), when the wide 1.5 km "refresh" area was left (the app was woken), what is being watched, or that location is not Always. Plus a safety net (`lib/geoEvents.ts`, `catchUpExits`): when the refresh area is left, and whenever the app opens, any spot the phone last saw you inside but that it now finds you well outside of (radius + 100 m) is treated as a departure and rings then, a little late but while you are still on your way; the real event arriving later is ignored.

- **Weather places and a reorganised Settings (0.16.0, migration 0023):** the weather no longer reads your saved Places. Settings > Weather has **Home** (set once: search an address, or on the phone "Use my current location"), an optional list of **other places** (a cabin, with a name), the **rules** and a **forecast** for the coming days. A rule uses Home unless it names one of the other places (the choice only appears once another place exists). Under each rule a line says what its next alert is ("Next: Fri 6 Nov, Rain Fri 6 Nov, about 6 mm, from 14:00") or that nothing in the next 7 days matches, and on the phone a "Send a test" button rings that rule's reminder now; a forecast that cannot be fetched shows the error. Data: `weather_places` (one `is_home` per household), `weather_rules.place_id`. Pure logic in `lib/weather.ts` (`homeOf`, `placeFor`, `neededPlaces`, `buildAlerts`, `nextAlert`). Settings is now a list of six areas (Reminders, Weather, Appearance, Household, Data and account, Advanced), each its own page; on a computer the list stays on the left. Note: an alert is only made for the *first* day of a spell (rain that is already falling does not count as a new spell).

- **Weather to-dos (0.16.1, migration 0024):** when a weather alert has rung (it is for today or tomorrow), its checklist is added to the to-do list: one to-do per item, due the day the reminder rings, tagged *weather*, with the reason in the notes. It is made once per alert: the first device to insert the `weather_made` row (primary key rule + day) makes them, the other sees a duplicate and does nothing. The card on the To-do list is then not shown (the to-dos replace it); finished to-dos count as ticked for the follow-up notification. A rule can opt out ("Add the checklist to my to-do list", on by default; `weather_rules.make_todos`), and before the database update the card is shown as before. The to-dos are made when the app or website is open after the reminder time (it is not made by the notification itself).

- **Arrival reminders that were never watched (0.16.3):** a failed lookup of the shops of a kind ("any pharmacy") was stored as "no shops nearby" and kept for a day (or until you moved 3 km), so such a to-do had no place to be watched at. A failed lookup now counts as stale and is tried again at the next refresh, and two more Overpass servers are tried before giving up (15 s each). The phone's position used for choosing the 19 nearest places is a fix from the last 10 minutes (a new one is asked for otherwise, an older one only as a last resort). Settings > Diagnostics > Place events says when a place a to-do is waiting at cannot be watched at all ("Not watched, no location found for: ...").

- **General pass (0.16.4):** an accessibility sweep over every web screen at 320 / 390 / 1280 px (light and dark, English and Norwegian) found no horizontal overflow, no unlabelled control and no low contrast; text buttons and the House view switch now reach 36-38 px. Robustness: place events are handled one after the other (they read and write the same remembered state); a weather alert that claimed its to-dos but could not make them gives the claim back, so the next load tries again. Settings > Data shows when the data was last exported (and nudges after two months). The database tests now run every migration from 0006 on a second time, because `upgrade.sql` is pasted again after each update. Known and left alone: `npm audit` reports two advisories in the phone's build tooling (`query-string` and `deepmerge`, under expo-router and expo), which only a major Expo upgrade removes.

- **Beredskap (0.17.0, migration 0025):** House > Beredskap, built on DSB's advice to manage on your own for a week (sikkerhverdag.no): about 3 litres of water per person a day, food that keeps and needs no power, warmth, light, a battery DAB radio, a way to cook, hygiene, medicines, a little cash, a paper list of numbers. `lib/prep.ts` holds the ~38 items (Norwegian and English, with a tip, a typical shelf life and a check cycle where it makes sense) and the arithmetic: amounts scale with adults, children, pets, days, people for iodine tablets, a baby and a wood stove (your own number per item wins). **Overview**: "you would manage about N of 7 days" (limited by whichever of water, meals and something warm to sleep in runs out first, and it says which), the share of the list in place with a bar per area, a banner when the forecast for Home shows a storm / lots of snow / hard frost in the next days, what expires soon, the household settings, "add what is missing to my to-dos" (one to-do per item, tagged beredskap, set to the right kind of shop so the near-a-shop reminder works; an already open one is not made twice), a recurring 6-month house job to go through it, and a fridge card (print on the web, share on the phone). **Checklist** per area with have / target and *Add to stock*. **Stock** with batches (the same item can have several rows with different dates), a date typed as on the package ("03/2027" is the end of that month), quick +6 months / +1 / +2 / +5 years chips and the item's typical shelf life, **Used one** (takes one off and adds a replacement to-do) and **Checked or replaced** for things with a check cycle (power bank, radio, first-aid kit: the date moves on). **Plan**: meeting place, contact outside the area, notes, emergency numbers with call buttons (110, 112, 113, 116 117, Giftinformasjonen 22 59 13 00, 02800) and short guides (power cut, boil-water notice, leaving home, nuclear incident, storm). The last saved copy is kept on the device so the page opens without a connection. Notifications (phone): items are grouped by the day their reminder falls (the lead time before they expire, 09:00; what has already expired is reported tomorrow morning), one notification per day, the soonest three, so the budget of 64 holds (due reminders were lowered from 36 to 32). A card on the To-do list says how many items expire soon.

- **Checklist box stays put (0.17.1):** in the add/edit sheet the box for a new checklist item is above the list, so adding items does not push it down the screen (the items appear below it, in the order added).
- **More search results, and choose on the map (0.17.2):** the place and address search now shows up to 12 matches (`SEARCH_LIMIT`, it was 6) in a scrollable list, on both the Places / where-picker box and the weather address picker. Under every search box there is **Choose on the map**: a sheet with a map and a fixed pin in the middle (move the map, not the pin), a "go to my location" button, and the name/address of what is under the pin, looked up a moment after the map stops moving (Photon `reverse`, `reverseGeocode` in `lib/placeSearch.ts`). **Use this spot** returns an ordinary search hit (`pinHit`: named after the address found, or "Chosen spot" if there is none, with the exact coordinates), so it saves as a place, a to-do location or the weather address like any search result. Web: `PinPicker.tsx` (maplibre, lazy-loaded). Phone: `PinPicker.tsx` (react-native-maps in a page-sheet modal, opens on the last known position, otherwise Oslo).
- **Polish (0.17.3):** small touches, no new features. Web: buttons, chips, result rows and place cards answer a press (a slight shrink), the check circle squashes when pressed, new to-do rows ease in and the search results fade in (all inside `prefers-reduced-motion: no-preference`). Phone: rows slide and fade instead of jumping when a to-do is completed, deleted, moved or bulk-edited (`lib/glide.ts`, a short `LayoutAnimation`), and switching tab gives a light selection tick. Fix: the web map picker no longer rebuilds its map if the parent hands it a new start object.
- **Overview board and wide screens (web, 1800 px and up):** a new **Overview** view on the to-do screen (first in the view switch, the default on a wide window, the choice is remembered per computer in `hm.mode`; `V` cycles the views). `CommandCenter.tsx` shows everything at once: a header with a live clock, date and ISO week, greeting, five numbers (late, today, next 7 days, open, done this week) and chips for what needs attention (house jobs, warranties, beredskap); then panels for **Today** (late first, a progress ring, tomorrow; drop a to-do on it to do it today), the **Week** board (7 day columns, drag between days), the **Map**, the **Weather** at Home (a 7-day forecast with sky, temperatures, rain/snow and wind, plus any live alert checklist), the month **Calendar**, to-dos **At a place** (and anytime) and **Recently done** (who and when). At 2800 px and up it is a fixed one-screen grid (4 columns, 2 rows, each panel scrolls on its own: built for 5120×1440); between 1800 and 2800 px three columns and the page scrolls. **Wall mode** hides the side bar and goes full screen for a screen you leave on (Esc leaves). `?` opens a list of every keyboard shortcut. Logic is in `lib/command.ts` (stats, progress, ISO week, sky from the WMO code, "ago"), tested. Places gets a big map of all saved places next to the list on a wide window (click a card or a pin), House pages flow their cards into as many columns as fit (up to 3700 px wide), and Settings pages use two columns. **Fix:** the per-page width variables (`--content`) never took effect because a more specific rule overrode them, so House, Places, Settings and the to-do list were all 820 px wide on a computer; they now get their intended widths (1180 / 1240 / 1100 px, wider on very wide windows).
- **Bigger text on the overview board:** from 2800 px wide the header and panels are drawn 1.12 times larger with CSS `zoom` (1.2 from 4000 px; 1.28 and 1.45 were too big), so text is readable on a 5120 px screen without browser zoom. The map keeps its own scale (the panel title is zoomed, the map itself is not, so pointer positions stay exact).
- **Customizable overview board:** the panels sit on a 24-column grid (`lib/dashLayout.ts`, `DashGrid.tsx`) instead of fixed tiers. **Customize** (in the board's header) turns on edit mode: drag a panel by its title bar, resize it from the corner, move it with the arrow keys (Shift + arrows resize) when its bar has focus, hide it with the x, bring hidden ones back from the toolbar, **Tidy up** (slide everything up), **Reset**, and a text-size step (A- / A+, a zoom on the panel contents from 0.85 to 1.3; the default is 1.06 on very wide windows and 1.0 below 2800 px). Panels you drop on another push it down so nothing overlaps. In edit mode the contents are dimmed and not clickable, so dragging never moves a to-do by accident. The layout and text size are saved on that computer (`hm.cmdLayout`, `hm.cmdScale`) and a saved layout is repaired when read (unknown panels dropped, sizes clamped, overlaps resolved, panels added later appear at the bottom). A hidden Weather panel does not fetch the forecast. Tests: `lib/dashLayout.test.ts` (including random moves that must never overlap or leave the grid).
- **Quiet to-dos, quiet places, rename a place (0.18.0, migration 0026):** a to-do kept at a place has three choices under "At the place": *When I arrive* (default), *When I leave*, and **No ping** (`place_trigger = 'none'`: it stays on the list, the map and in the place's list, but never rings). A place can also be **quiet** (`places.silent`): a plain to-do there never rings on arrival, so a list of house jobs can be kept at Home without a ping every time you get home; an explicit "when I leave" at a quiet place still rings. The rule is one function, `core/trigger.ts` `effectiveTrigger`, used by `onRegionEvent` (arrival) and `selectRegions` (a place whose to-dos are all quiet is not watched at all, so it also saves one of the 20 regions and does not trigger the "are you here?" banner). A to-do's sheet explains it when the place is quiet. **Edit a place** (web: the Edit button on a place card, phone: "..." > Edit): rename it (the address and the to-dos kept there stay, because the place keeps its id), move it to a new address (search or choose on the map), or switch quiet on and off; the quiet switch is also on the phone's place card. Deleting a place still leaves its to-dos without a place (`on delete set null`), so the delete confirmation now says how many to-dos are kept there and suggests renaming instead. Places show their number of open to-dos on the web too. Needs `supabase/upgrade.sql` (0026): before it, a rename works but the quiet switch and "No ping" are refused by the database.
- **Overview board: every to-do, fitted to the screen (web):** a new **All to-dos** panel lists every open to-do with no cap, grouped Late / Today / Tomorrow / each coming day / Anytime, with count badges and section headers that stay in view while the list scrolls (the "At a place" panel no longer cuts each place at 4 or Anytime at 12). Rows on the board are denser (title and chips on one line). The grid now **fits the board to the screen**: row height grows (34–84 px) until the lowest panel reaches the bottom edge, so long lists scroll inside their panel and the page itself does not; row height is frozen while arranging so panels don't shrink under the pointer. New default layout has All to-dos as a tall column; a saved layout gets the new panel placed below (use Reset to get the new arrangement). Week-board day headers truncate instead of overlapping in narrow columns.
- **Phone list upgrade (0.18.1):** the to-do list opens with a stat strip (Late / Today / Next 7 days / Open; Late turns red when there is any), section headings carry a count badge, the "At a place" cards show every to-do instead of the first three plus "+ N more", and rows are a little tighter (less padding between rows and chips). Not checked on a device.
- **Overview board: the to-do list is its own box (web):** "All to-dos" is no longer a grid panel but a fixed box on the left of the board, as tall as the window allows (`--cmd-top`, follows the screen size) and scrolling on its own; the panels sit to its right. Customize has a button to hide/show it (`hm.cmdList`). Panel bodies no longer squash their rows (`.cmd-pb > * { flex-shrink: 0 }` — this was what clipped the rows in "At a place"), and the week board keeps its layout in a narrow panel.
- **Store chains, "all Coop Obs Bygg" (0.19.0, no migration):** a chain is a category place whose `category` is `chain:<name>` (`lib/chain.ts`). Any shop whose OpenStreetMap `name` or `brand` matches the words (case-insensitive, space or hyphen between) counts, the same way "Any pharmacy" works: the phone watches the nearest branches (shared with the 20-region limit), the map and route planner use them too. Type a chain name (3+ letters) in the place search, on the Places screen or when choosing where a to-do goes, and pick "All <name> stores". Not offered when editing the location of an existing place. Chain places show a store icon and "any shop of this chain nearby".
- **Places and House on wide screens (web):** the place list is its own scrolling box beside the map (same height as the map); the House title and tabs stay in view while the page scrolls.
- **Moving ("Flytting") tab removed (0.19.1):** House no longer has the Moving tab on web or phone; the checklist code was deleted. To-dos already made from it stay as ordinary to-dos.
- **Review pass (0.19.2):** the date a maintenance task is logged as done, the House "due" state, the date picker default and the weekly recap id used the UTC date, so between midnight and 1-2 am (Norway) they were a day behind; they now use the local date (`todayISO`/`isoDate`). Phone: buttons announce as buttons (and as disabled), small buttons got a larger touch area, "Reduce Motion" turns off the list animations. Known and left alone: a monthly to-do set on the 29th-31st drifts to the 28th after a short month, because the database rule (`complete_memory`) has no anchor day.

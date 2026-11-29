# Decisions

Options, the pick and one reason. No test output, no symptoms. Four lines per entry. Newest at the bottom.

Numbers are sequential. They were renumbered on 2026-11-29 to close the gaps left by entries removed in commit `b9df9e6`; the old numbers appear in no commit message.

<!--
### D-NNN Title (YYYY-MM-DD)
**Options:** A · B · C
**Chose:** B — the one-line reason
**Rejected:** A because … ; C because …
**Revisit when:** …

### A-NNN Title (YYYY-MM-DD)
**Assumption:** …
**Evidence:** where it comes from
**Revisit when:** …
-->

### D-001 Milestone order: stabilise, reschedule, notifications, waitlist (2026-11-28)
**Options:** build features first · stabilise first · notifications after waitlist
**Chose:** stabilise first, then reschedule, notifications, waitlist, write-up — reschedule and the waitlist must obey the booking rules, which were buggy, and a waitlist promotion creates a notification.
**Rejected:** features first, because new code would sit on broken rules; waitlist before notifications, because it would need a throwaway notification stub.
**Revisit when:** time runs short; M5 (collection and write-up) is the first thing to start early.

### D-002 Workflow rules live in AGENTS.md (2026-11-28)
**Options:** edit the personal skills to match this project · record the project's rules in `AGENTS.md`
**Chose:** `AGENTS.md`, which wins over the skills on conflict.
**Rejected:** editing the skills first, because the project files had to exist before we knew what to change.
**Revisit when:** the skills are updated.

### A-001 Target stack: the brief says Angular 22 / Express 5 / Mongoose 9 (2026-11-28)
**Assumption:** the stack to deliver is Angular 22, Express 5 and Mongoose 9, as `docs/problem_statement.md` states. The repo shipped on Angular 19.2, Express 4.21 and Mongoose 8.9.
**Evidence:** `docs/problem_statement.md` line 12 names the three versions; the README said "Angular 19", so the documents disagreed. The assignment email asks for Node 22.22+ or 24.15+, which matches Angular 22's minimum Node version.
**Revisit when:** reviewers confirm the repo's own versions were intended; then the migration commits can be dropped, and the `baseline-original` tag marks where to return to.

### D-003 Migrate the stack before fixing anything (2026-11-28)
**Options:** fix bugs on the current stack · migrate first, then fix · migrate after Part A and B
**Chose:** migrate first, from the tagged baseline (`baseline-original`), in small behaviour-preserving steps with the tests green after each — bug tests and fixes are then written once, on the final tooling.
**Rejected:** fixing first, because every test would be ported later; migrating last, because it could break fixed behaviour close to the deadline.
**Revisit when:** the migration takes more than the 48-hour window allows; then fix bugs on whatever stack works.

### D-004 Upgrade one major version at a time, with only the required migrations (2026-11-28)
**Options:** jump straight to the latest · one major at a time with `ng update` · rewrite on a fresh project
**Chose:** one major at a time (Angular 19 to 22, then Express 4 to 5, then Mongoose 8 to 9), each its own commit with a green build or tests, running only the required migrations — a failure then points at one version.
**Rejected:** jumping, because `ng update` supports one major at a time; a rewrite, because it would not preserve behaviour and cannot be reviewed as a diff.
**Revisit when:** a later step needs an optional migration (the builder one was needed by D-008).

### D-005 Accept the Angular 22 migrations that keep pre-22 behaviour (2026-11-28)
**Options:** accept the opt-outs (`ChangeDetectionStrategy.Eager`, `withXhr()` on `provideHttpClient`) · adopt Angular 22's new defaults and fix what breaks · remove the opt-outs by hand
**Chose:** accept them — the migration notes say they retain pre-v22 behaviour, and the migration must not change behaviour. The same step set TypeScript to 6.0.3 and suppressed two new template diagnostics.
**Rejected:** adopting the new defaults or removing the opt-outs, because they change change detection and the HTTP backend for the whole app.
**Revisit when:** `Eager` was replaced by `OnPush` in D-020; `withXhr()` stays until the HTTP backend is reviewed.

### D-006 Keep `asyncHandler` after the Express 5 upgrade (2026-11-28)
**Options:** keep `asyncHandler` on every route · remove it, since Express 5 forwards rejected promises itself
**Chose:** keep it — it is harmless on Express 5, and removing it touches every route file, which is a refactor and not a migration step.
**Rejected:** removing it now, because the migration must not change code that works.
**Revisit when:** after the fixes and features.

### D-007 Keep MongoDB with the replica set (2026-11-28)
**Options:** keep MongoDB as a replica set · move to a relational database · add a second store next to MongoDB
**Chose:** keep MongoDB — booking, reschedule and waitlist promotion need transactions, and the replica set provides them. Run here on a local MongoDB 9.0.8 as a single-node replica set `rs0`, because Docker is not installed on this machine; `docker-compose.yml` pins `mongo:7` and was not run.
**Rejected:** a relational database or a second store, because nothing in the brief needs one and it would mean rewriting every model and query.
**Revisit when:** a requirement demands relational reporting, or the compose file is run on a machine with Docker.

### D-008 Frontend tests: Vitest with TestBed, instead of Karma (2026-11-28)
**Options:** keep Karma and Jasmine · Vitest with Angular's unit-test builder, keeping TestBed · another runner such as Jest
**Chose:** Vitest with `@angular/build:unit-test` and TestBed, with jsdom as the DOM — Karma is deprecated and Angular's tooling is moving to Vitest.
**Rejected:** staying on Karma, because it is deprecated; Jest, because Angular's own builder supports Vitest and keeps TestBed unchanged.
**Revisit when:** a test needs a real browser. The step also needed the optional `@angular/build` builder migration that D-004 said to revisit.

### D-009 Go zoneless, right after the Vitest step (2026-11-28)
**Options:** stay on zone.js · go zoneless now, with tests in place · go zoneless at the end
**Chose:** zoneless now (zone.js was kept until the Vitest step, so a TestBed test could prove the change) — the code was already written for it: everything that changes after HTTP, timer or router work is a signal. `provideZonelessChangeDetection()` replaces the zone.js polyfills and dependency.
**Rejected:** staying on zone.js, because the code already fits zoneless and it removes a dependency; waiting until the end, because every fix and feature would be built on one change-detection model and moved to another.
**Revisit when:** a library that needs zone.js is added. The rule "anything shown in a template that changes after async work must be a signal" is in `AGENTS.md`.

### D-010 Backend tests: Vitest with Supertest, test assertions unchanged (2026-11-28)
**Options:** keep Jest (on Mongoose 9 it needs `--experimental-vm-modules`, because the driver loads its `os` adapter with a dynamic `import()`) · Vitest with Supertest and the test assertions unchanged · Vitest and edit the tests while porting
**Chose:** Vitest with Supertest, test assertions kept (the files were ported to ES modules with mechanical edits, D-011) — Vitest is ESM-first, which the next step needs, it is the same runner as the frontend, and it removes the Jest flag.
**Rejected:** editing the tests while porting, because existing tests may encode bugs found in Part A, and every edit is a chance to change an assertion by accident; the `db.js` runtime-adapter option, because it changes production code to suit a tool being replaced.
**Revisit when:** a test asserts a wrong rule (the back-to-back one): it is kept until its rule is fixed. Earlier: test files untouched. Now updated (2026-11-29): the import lines were converted to ES modules (D-011); no assertion changed by that.

### D-011 Backend to ES modules, with mechanical edits only (2026-11-28)
**Options:** stay on CommonJS · convert to ES modules with mechanical edits only · convert and tidy the code at the same time
**Chose:** ES modules, mechanical edits only — it is tooling-driven (Vitest is ESM-first, and Express 5 and Mongoose 9 point the same way): `"type": "module"`, every `require` an `import`, `module.exports` an `export`.
**Rejected:** tidying while converting, because a diff that mixes both cannot be reviewed as "nothing changed".
**Revisit when:** a top-level `await` is ever needed.

### D-012 Backend to TypeScript, one layer at a time, types only (2026-11-28)
**Options:** stay on JavaScript · convert one layer at a time with types only · convert everything in one commit. To run it: Node runs the `.ts` files directly · `tsx` · compile with `tsc` into `dist/`.
**Chose:** TypeScript, one layer at a time, types only. Node runs the `.ts` files directly (type stripping) and `tsc --noEmit` only checks, so there is no build step and no new dependency; imports use `.ts`; `erasableSyntaxOnly`, `verbatimModuleSyntax` and `strict` are on; `req.user` is typed as always present in `src/express.d.ts`, because every route that reads it sits behind `authenticate`.
**Rejected:** `tsx` (a dependency for the same result); a `dist/` build (a build step, and `npm run dev` becomes two processes); one big commit (cannot be reviewed).
**Revisit when:** `tsc` cannot catch a public route that reads `req.user`; needs Node 22.18+ (the email asks for 22.22+); the tests stay `.js` and are not type-checked. `app` and `db` were converted too, so D-017 restores their `.js` paths.

### D-013 `npm run check` and lint in both apps, a required JWT secret, no dotenv (2026-11-28)
**Options:** `check` without a linter · ESLint with the recommended typescript-eslint sets plus `no-explicit-any`, `consistent-type-imports` and `eqeqeq` · the same with type-aware rules. For a missing secret: throw in `config.ts` · `process.exit(1)`. For `.env`: `process.loadEnvFile()` · the `--env-file-if-exists` flag · keep `dotenv`.
**Chose:** one `npm run check` per app that runs lint first (backend: lint, `tsc --noEmit`, tests; frontend: lint, tests, build), with ESLint 10, typescript-eslint 8.74 and, in the frontend, angular-eslint 22.8 (the OnPush rule is on since D-020). `config.ts` throws when `JWT_SECRET` is unset (except under `NODE_ENV=test`) and for the `change-me` placeholder in production; `process.loadEnvFile()` replaces `dotenv`.
**Rejected:** type-aware rules (slower, bigger than the "mechanical rules" asked for); `process.exit(1)` (kills whatever imports the config and cannot be tested); the env-file flag (the tests would ignore `.env`, so a custom `MONGO_URL_TEST` would be silently ignored); `dotenv` (Node does the same job).
**Revisit when:** someone starts the server without a `.env` and gets the new error, which the README step (`cp .env.example .env`) prevents.

### A-002 The README's business rules did not match the problem statement (2026-11-28)
**Assumption:** `docs/problem_statement.md` is the authoritative brief, and the README's copy of the business rules was out of date. It says "where the code disagrees with them, the code is wrong".
**Evidence:** both list 8 rules but differ: the README's rule 4 is two rules in the problem statement (back-to-back is allowed, and no double booking), its rules 7 and 8 are the problem statement's rule 7, and its rule 5 leaves out the definition of "upcoming". The problem statement also fixes the `FINDINGS.md` entry format.
**Revisit when:** reviewers say the README wording was intended. The README's business rules now carry the problem statement's text, and `AGENTS.md` and the roadmap follow its numbers.

### D-014 Rule 7: where privacy is enforced (2026-11-28)
**Options:** hash in the model (`select: false` plus a `toJSON` step) · a response-shaping function in every route that returns a user. Free slots: drop `bookedBy` and `reason` for everyone · keep them for staff. Another patient's appointment: 404 · 403. List: `populate` · keep the loop and trim the fields.
**Chose:** the model, so it holds for every route including Part B ones that return users; drop for everyone; 404, as cancel and edit already do; `populate`, which fixes the leak and the N+1 in the same lines.
**Rejected:** per-route shaping (must be remembered on every route); staff-only fields (a role check for something nobody uses); 403 (tells a stranger the appointment exists); trimming in the loop (keeps the extra queries).
**Revisit when:** the staff UI needs the booked-by name on the slot picker; add it back for staff only, behind a role check.

### A-003 Part A commits are grouped per business rule (2026-11-28)
**Assumption:** the brief's "commit the test and the fix separately, so we can see the order in the git history" is met when every failing test is committed before the fix for it, even if one commit holds several tests and the next holds several fixes.
**Evidence:** the brief asks for the order to be visible and incremental commits, and the README says "don't squash". It does not say one commit per defect, and rule 7 first took 9 commits, which made the history hard to read.
**Revisit when:** reviewers want one fix per commit. Each rule is two commits (the comment-only `FIXME(rule N)` markers with its failing tests, then its fixes with their `FINDINGS.md` entries and docs); each defect keeps its own `FINDINGS.md` entry naming its own test.

### D-015 Findings and decisions are separate files (2026-11-28)
**Options:** one merged file · two files split by question
**Chose:** two files: `FINDINGS.md` states facts about one defect, `DECISIONS.md` states options and the pick.
**Rejected:** one merged file, because the brief names two files with different formats.
**Revisit when:** the format in `AGENTS.md` changes.

### D-016 Rule 3: how clinic time is converted and shown (2026-11-28)
**Options:** server: a fixed `+05:30` offset · convert from `CLINIC_TZ` with `Intl` · a date library (Luxon, date-fns-tz). Frontend: Angular's date pipe with an offset · a formatter on `Intl` with the profile zone · a date library.
**Chose:** server: a fixed `+05:30` offset, because the clinic is fixed at Asia/Kolkata and India has no daylight saving. Frontend: `Intl` with the profile zone, because the date pipe cannot take zone names like `Europe/London`.
**Rejected:** the generic `Intl` conversion on the server (more than this project needs) and a library (a new dependency for a ten-line helper); on the frontend, the date pipe (offsets only).
**Revisit when:** the clinic moves to a zone with daylight saving (then `toInstant` and `clinicParts` must follow together). `CLINIC_TZ` stays in `.env.example`, but `config.ts` refuses to start with any other value.

### D-017 Keep `.js` entry points for the stable surface the README names (2026-11-28)
**Options:** leave only the `.ts` files (D-012) · one-line `.js` re-exports of the paths the README that came with the task and the original tests use · rename the source back to `.js`
**Chose:** the re-exports: `src/app.js`, `src/db.js`, `src/models/*.js` and `src/services/time.js` each re-export from their `.ts` file, because the README that came with the task says reviewers' tooling imports `src/app.js` and `src/db.js`; `tests/stable-surface.test.js` guards them.
**Rejected:** `.ts` only, because tooling that imports `src/app.js` would fail (D-012 first accepted that, and it was wrong); renaming back, because it would undo the TypeScript step for a path.
**Revisit when:** reviewers drop in CommonJS `.js` tests: inside `"type": "module"` they fail with `require is not defined`, and fixing that would mean undoing D-011. Updated 2026-11-29: this decision used to say 'the brief'. The source is the README that came with the task (its section 'Please keep these stable'; first commit 45cd5a0), not docs/problem_statement.md.

### D-018 Rules 5 and 8: how a booking is made atomic (2026-11-28)
**Options:** a transaction only · a unique index only · a unique index for the slot plus a transaction that first writes the patient's and the doctor's records · a stored "upcoming count" on the user · a lock on the doctor only
**Chose:** the index plus the transaction with both writes, because each covers what the others cannot: the index makes a second booking of the same slot impossible, the patient write queues one patient's bookings so the count is never stale, and the doctor write queues one doctor's bookings so the overlap check holds for any start times. Part B's reschedule and waitlist promotion reuse `bookSlot`.
**Rejected:** a transaction alone, because two transactions that insert different documents never conflict; the index alone, because it cannot express "at most 3 per patient"; a stored count, because it goes stale as appointments start; a doctor lock without the index, because a code path that skipped it would no longer be refused.
**Revisit when:** one doctor's bookings become frequent enough that queueing them is slow, or a booking path is added that does not use `bookSlot`.

### A-004 "Up to 30 days ahead" means clinic calendar days (2026-11-28)
**Assumption:** a patient can book any slot whose clinic date is up to today + 30, at any time of day; staff have no limit. The brief only says "30 days ahead".
**Evidence:** exactly 30 x 24 hours from the request makes day 30 bookable in the evening but not in the morning (the old check did that), so the same patient gets different answers for the same slot; a date is what users and tests can reason about.
**Revisit when:** reviewers say the window is meant in hours from the request. The check is the single function `isWithinBookingWindow` in `services/booking-rules.ts`.

### A-005 A user may change only name, email and time zone; other fields are ignored (2026-11-28)
**Assumption:** `PATCH /api/users/me` updates only `name`, `email` and `timezone`, each checked first. Anything else in the body (`role`, `passwordHash`, `_id`, timestamps) is ignored, not rejected, so a client that sends the whole user back still works.
**Evidence:** the brief only says "update the current user", and the judgment rule in `AGENTS.md` says the server owns the role, ids and timestamps. A duplicate email is answered with 409 `EMAIL_TAKEN`.
**Revisit when:** reviewers expect an unknown field to be a 400, or a user must change something else.

### A-006 Free-slots `days` is limited to 1–31, and the doctor search text to 100 characters (2026-11-28)
**Assumption:** `GET /api/doctors/:id/availability?days=N` accepts a whole number from 1 to 31 (one day when left out), and `GET /api/doctors?q=` takes one piece of text of at most 100 characters; anything else is a 400 `VALIDATION`.
**Evidence:** a patient can book at most 30 days ahead, so a month is enough, and `days=400` ran 400 database queries in one request; a list or an object as `q` made no sense and `q=(` crashed the search.
**Revisit when:** reviewers' tooling asks for more than 31 days at once (raise `MAX_DAYS` in `services/availability.ts`).

### A-007 An appointment that has started can no longer be cancelled or edited (2026-11-28)
**Assumption:** once an appointment's start time has passed, nobody can cancel it or change its reason; the answer is 400 `ALREADY_STARTED`. An upcoming one can be cancelled or edited while it is still booked. The brief does not say.
**Evidence:** cancelling a started appointment "frees" a slot in the past, which Part B's waitlist would try to fill and notify someone about. Nothing marks an appointment `completed`, so a started one stays `booked`.
**Revisit when:** the front desk needs to cancel a no-show after the start time (then allow staff only, and do not offer the slot to the waitlist).

### D-019 One shared package of Zod contracts for the API and the Angular app (2026-11-28)
**Options:** hand-written checks in each app · Zod in the backend only · a shared package used by both apps. Zod build: the full `zod` · `zod/mini`. Layout: one file with relative imports · one file per entity behind `index.ts`. Install: npm workspaces · its own `npm install` run by each app's `postinstall`.
**Chose:** the package `clinicslot-shared` (`shared/`, `zod/mini`, one file per entity), as `"clinicslot-shared": "file:../shared"` in both apps. Part B adds three features with their own request shapes, and one definition means the API and the UI cannot drift apart. Importing by package name works in Node and in Angular with no `.ts` in a path, which several files with relative imports could not.
**Rejected:** the full `zod` (about 430 kB against about 15 kB in the Angular bundle); backend only (the shapes would be written twice); workspaces (they change the install steps and lockfiles for everyone who runs the README); one file (it cannot grow).
**Revisit when:** a third app appears or `postinstall` is skipped in a reviewer's setup (then workspaces).

### D-020 The frontend follows the coding-rules skill: OnPush, per-page stores, Promises (2026-11-28)
**Options:** keep `Eager`, state in the components, `ngModel` and `subscribe` · adopt the skill's frontend rules before Part B · adopt them after Part B
**Chose:** before Part B, so reschedule, waitlist and the notification bell are built on it: `OnPush` everywhere (lint rule on), a store the page provides (`AppointmentsStore`, `BookStore`; nothing to reset on logout), Promises with RxJS only for the doctor search, the latest-wins free times and the 15 s poll, reactive forms, presentational components, Retry for temporary errors, `returnUrl` after login, and every template in its own `.html` file. The behaviour is unchanged.
**Rejected:** after Part B, because the new screens would be built twice; root-level stores, because they must be reset on logout; a Retry on a failed cancel or booking, because the form stays open and pressing the same button is the retry.
**Revisit when:** two pages must share state (then a root store with a reset in `logout`; the notification bell is the first case, D-025). This replaces the `Eager` line of D-005 and the old switch-off of the OnPush lint rule.

### D-021 Tailwind CSS 4 for the frontend styles (2026-11-28)
**Options:** plain CSS in each component and one `styles.css` · Tailwind CSS 4 through PostCSS · a component library such as Angular Material
**Chose:** Tailwind 4 (`tailwindcss`, `@tailwindcss/postcss`, one `.postcssrc.json`): one theme file holds the colours and the font (`@theme` tokens, the look is unchanged), and six `@utility` classes (`btn`, `btn-secondary`, `btn-danger`, `btn-link`, `field-input`, `panel`) replace the CSS each component repeated.
**Rejected:** plain CSS, because each component repeated the same rules; a component library, because it would change the look and add weight for no requirement.
**Revisit when:** the design changes (the theme in `styles.css` is the one place to edit).

### D-022 Frontend `npm test` runs once (2026-11-28)
**Options:** `"test": "ng test"` (watches in an interactive terminal) · `"test": "ng test --watch=false"` · a separate `test:ci` script
**Chose:** `ng test --watch=false`, because the brief says both test suites must pass with `npm test`, and a reviewer running it must get an exit code, not a watcher.
**Rejected:** keeping the watcher on `npm test`, because it would hang; a separate script, because the brief names `npm test`.
**Revisit when:** a watch mode is wanted for development (run `npx ng test`).

### D-023 Reschedule goes through `bookSlot`, as an option (2026-11-29)
**Options:** a separate `moveSlot` with its own checks · `bookSlot` with a `moving` appointment id · cancel the old appointment and book a new one
**Chose:** `bookSlot` with `moving`, because the guards (patient and doctor writes, overlap check, unique index) stay in one place. A move skips the limit count (it adds no appointment), leaves its own old time out of the overlap check, and updates the appointment in the same transaction, so a 409 leaves it where it was and the id never changes.
**Rejected:** a separate `moveSlot`, because the guards could drift apart; cancel then book, because the id changes and a failure after the cancel loses the patient's slot (invariant 9).
**Revisit when:** a third kind of booking path appears. Earlier: revisit when waitlist promotion uses `bookSlot`. Now updated (2026-11-29): the promotion uses the same guarded write (D-027), and the guarded write now lives in `services/booking.ts` (`writeBooking`, and `bookSlot` at booking.ts:134 calls `runBooking`).

### A-008 What a reschedule may change, and who may do it (2026-11-29)
**Assumption:** only the date and time change; the doctor, patient and reason stay. Patients move their own appointments, staff move any (the patient is notified later, M3). The limit of 3 is not counted again, moving to the appointment's own time succeeds as a no-op, a cancelled or started appointment cannot be moved (400 `NOT_ACTIVE` / `ALREADY_STARTED`, as in A-007), and one whose doctor is no longer active gets 404.
**Evidence:** the brief says the appointment "keeps its id and moves to the new time" and "every business rule applies to the new time"; a move is not a new booking, so the limit does not grow.
**Revisit when:** a patient must be able to change doctor in the same step.

### D-024 Notifications are polled, not pushed (2026-11-29)
**Options:** the bell asks `GET /api/notifications/unread-count` every 30 seconds · push with Socket.IO · server-sent events
**Chose:** the poll, because of the time constraint: the deadline is 30 Nov, and a socket needs a new dependency, JWT authentication on the connection, CORS, reconnect and logout handling, and tests for each, while the brief only asks for a bell with the unread count and a list.
**Rejected:** Socket.IO and server-sent events, for the time they cost, not because they are wrong; the poll gives a delay of up to 30 seconds.
**Revisit when:** there is time, or a delay of seconds matters: a socket would replace only the poll in the store, and the four endpoints stay as they are.

### D-025 The notification bell uses one store for the whole session (2026-11-29)
**Options:** a store the page provides, like the others · a root store that follows the session · the bell's own component state
**Chose:** `NotificationsStore`, provided in root, because the header is on every page, so no page can own it. It listens to `auth.user()`: it starts a 30-second poll for a logged-in patient, and resets and stops for anyone else, so `logout()` does not change. This is the case D-020 said to revisit.
**Rejected:** a page store, because the bell outlives every page; component state, because the count and the list would be lost when the panel closes; a reset call inside `logout()`, because the store reacts to the session by itself and cannot be forgotten.
**Revisit when:** another part of the header (or a second page) needs shared state; give it the same pattern.

### D-026 A notification is written in the same transaction as the change it tells about (2026-11-29)
**Options:** after the commit, best effort · in the same transaction · a queue that retries later
**Chose:** the same transaction (the cancel is now one, and a reschedule already was), so a patient is never cancelled or moved without being told, and never told about a change that did not happen. If the notification cannot be written, the staff member gets an error and the appointment is unchanged.
**Rejected:** after the commit, because a failed write would silently lose the notice; a queue, because it needs a worker and more moving parts than the deadline allows.
**Revisit when:** notifications go to another channel (email, push), which should leave the transaction and retry.

### A-009 What a notification says, who gets it and what the endpoints answer (2026-11-29)
**Assumption:** only patients are notified, and only when staff act: a staff cancel gives `appointment_cancelled`, a staff reschedule to a different time gives `appointment_rescheduled`; a patient's own cancel or move, a staff move to the same time, and a failed attempt give nothing (`waitlist_promoted` is written by the waitlist). The message is one fixed sentence naming the doctor and the time in the patient's profile time zone as it is when written (the app has no screen to change it; the API does), and does not copy the cancel reason. The bell is shown to patients only; the four endpoints answer any logged-in user, with empty results for staff. `GET /api/notifications` is not capped. `read` returns the updated notification and is idempotent, `read-all` returns `{ updated: n }`, and someone else's or a bad id is a 404.
**Evidence:** the brief says patients are notified "when staff cancel or reschedule their appointment" and fixes the three types and the fields; the rest is not stated.
**Revisit when:** reviewers expect staff to get notices too, a patient can change their time zone in the app, or the list grows large (pagination).

### D-027 A freed slot is promoted inside the transaction that frees it (2026-11-29)
**Options:** promote inside the cancel or reschedule transaction · promote right after it, in a second transaction · a background job or outbox that retries
**Chose:** inside the same transaction, through the same guarded write as every booking (`writeBooking`, which `bookSlot` and the reschedule use too). The freed slot, the new appointment, the removed entry and the notification commit together, and nobody can book the slot in between. If any of it fails, the cancel or move does not happen either. A candidate at the limit of 3 is skipped and keeps their place.
**Rejected:** a second transaction, because another patient could book the slot first, and a failure after the commit would leave the slot free with nobody promoted and nothing recording it (invariant 10); a job or outbox, because it needs a worker and more moving parts than the deadline allows.
**Revisit when:** promotions become slow or frequent enough that doing them inside the cancel hurts, or booking moves to a channel with a retry.

### A-010 How the waitlist chooses, joins and promotes (2026-11-29)
**Assumption:** an entry is one patient, doctor and clinic day (one per combination: a second is 409 `ALREADY_ON_WAITLIST`), made at any time from today to 30 days ahead (today only while the doctor still has a slot that has not started: after the last one, 400 `IN_PAST`, "That day is over for this doctor."), by patients only. A freed slot goes to the oldest entry for its doctor and day, skipping the patient who freed it and any patient who already holds 3 upcoming appointments (their entry stays). Nothing is checked against the patient's other appointments, so someone can be promoted into a second slot on the same day. The entry is used up by a promotion, so two slots freed for one entry give it only the first. The promoted appointment is created by the patient, with no reason, and a `waitlist_promoted` notification. The API accepts a join on a day that still has free times; "no free times" is the screen's rule for offering the button, and it counts only the times still to come and only days within 30 days. The waitlist lists only today and later.
**Evidence:** the brief says "the earliest waitlist entry for that doctor and date whose patient can still take it without breaking any rule above" and "joining the same doctor and date twice is an error"; the rest is not stated.
**Revisit when:** reviewers expect an entry per slot, an overlap check across doctors, or a refusal to join a day with free times.

### D-028 The API collection is Postman v3 YAML, run in order on a seeded database (2026-11-29)
**Options:** the v3 folder of YAML files · Collection v2.1 JSON plus an environment file · Bruno
**Chose:** the v3 format (a folder of `*.request.yaml` files and an environment YAML under `api-collection/postman/`), because the Postman app refuses JSON collections in Local Mode; it also reviews request by request in a diff, and `postman collection run` and `lint` work on it. It is one ordered story on a freshly seeded database (tokens, ids and dates are collection variables; dates are worked out on the clinic calendar), with a status, error-code and shape assertion on each request.
**Rejected:** v2.1 JSON, which was the first choice (every Postman version imports it) until the app turned out to refuse it in Local Mode; Bruno, because the project uses Postman.
**Revisit when:** the collection must run against a database that is not reseeded (each request would then create its own data and clean up). Earlier: the reviewer's Postman refused JSON and asked for v3. Now updated (2026-11-29): the attribution to the reviewer is removed; the fact is only that the app refused the JSON collection in Local Mode.

### D-029 The appointment service and store are split by responsibility; the routes stay the controllers (2026-11-29)
**Options:** add a controller layer above the services · split the big service and store by responsibility, with dependencies pointing one way · leave them as they were
**Chose:** the split, as a move with no behaviour change. Backend: `booking-rules.ts` (rules, no database), `booking.ts` (the guarded write, which knows nothing of notifications or the waitlist), `promotion.ts` (uses `booking.ts`), and `appointments.ts` (use cases: who may act, then the write, the notice and the promotion in one transaction); `appointments.ts` went from 357 to 184 lines. Frontend: `appointments.store.ts` (the list and cancel) and `reschedule.store.ts` (the panel and the move). A route is already a thin handler (path, middleware, `parse`, one service call), so controllers would add a hop and no less code.
**Rejected:** controllers, because the size was in the services, not the routes; leaving it, because a reviewer had to read one 357-line file that mixed four jobs.
**Revisit when:** a use case needs the same transaction steps as another (then a shared step in its own file), or a second page needs the reschedule panel.

## With more time
Roughly in the order I would do them. Each is also in the Backlog of `docs/ROADMAP.md` with where it lives.
- **Push instead of poll.** The bell asks for the unread count every 30 seconds, so a notification can be 30 seconds late (D-024). Socket.IO or server-sent events would replace only that poll in `NotificationsStore`; the four endpoints stay. I did not do it because of the time limit.
- **Pagination.** `GET /api/appointments` and `GET /api/notifications` return everything. Both need `limit` and a cursor, and the screens a "load more".
- **Waitlist at scale.** A promotion tries the waiting patients in order, and one who is at the limit of 3 still costs two writes before being skipped (D-027). With very many waiting patients I would check the limit with a read first and accept a narrow race in the order, then measure. Entries for days that have passed stay in the database; a scheduled clean-up or an expiry index would remove them. A promoted patient is not checked against their other appointments (A-010).
- **Notifications beyond the app.** The notification is written in the same transaction as the change (D-026). Email or push should leave that transaction and retry from a queue, so a slow channel never blocks a cancel.
- **Safer defaults.** A login rate limit, an `engines` field so the Node requirement is enforced, and a seed that refuses to run against a database it was not told to (today it prints the database name and nothing more).
- **CI.** Run both `npm run check` commands and the Postman collection (against a freshly seeded database) on every push; today nothing runs automatically.
- **Small things I left.** Editing a visit reason has an endpoint but no screen, and it goes through a transaction it does not need; a failed move or join shows its error away from its button; the bell does not close on a click outside; the staff version of the reschedule panel and the patient's "slot just taken" screen are covered by the API or the specs but not on screen.

## How AI tools were used
I used Claude Code, together with a personal set of workflow skills (`start-project`, `new-task`, `bug-fix`, `check-milestone`, `commit-message`), throughout this project.

- **What Claude Code did:** it planned and ran the stack migration steps, drafted the tests (backend and frontend) and the fixes, and wrote first drafts of these documents.
- **What I did:** I reviewed every diff and approved each step. Work stops at approval gates, and each failing test is committed before its fix.

Specifics:
- **The loop.** Every business rule (Part A) and every feature (Part B) ran the same way: a read-only walkthrough of the code, my decisions on each open question one at a time, a commit of the failing tests (plus the contract), then a commit of the fix or feature with its docs. The history shows it: `test:` before `fix:` or `feat:`.
- **Decisions were mine.** The options and the reasons are in the D- and A- entries above. For example, I chose to promote the waitlist inside the cancel transaction (D-027), to write the notification in the same transaction (D-026), to poll instead of using Socket.IO because of the deadline (D-024), and, in the last review, what to fix and what to leave among seven weaknesses.
- **Checking the checks.** For every fix and feature the code was broken on purpose, one change at a time, to confirm a test fails and then the change was undone (the lists are in the ROADMAP evidence). That caught a test that passed for the wrong reason (promoting on a move to the same time first passed all its tests), and the 404 tests that would have passed even with the route missing.
- **Real runs.** Besides the tests, each feature was run against a real API and a throwaway database, the screens were checked in a browser (some by hand, some with browser automation), and the Postman collection was run with the Postman CLI and opened in the Postman app.
- **Understanding.** Each feature ended with explain-back questions about its riskiest parts (kept open for me to answer).

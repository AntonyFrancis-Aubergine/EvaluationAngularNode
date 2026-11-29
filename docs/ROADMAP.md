# Roadmap

Milestones are features that work end to end. The active milestone has detailed tasks; later
milestones stay at one paragraph until they become active.

---

## Done

| Milestone | Shipped | Date |
|---|---|---|
| M0 — Existing app | The app as received (tag `baseline-original`): login (JWT), doctor list and search, per-day availability, booking by patients and by staff for a patient, appointment list, cancel with reason, edit visit reason. | 2026-11-28 |
| M1 — Stabilise the existing app | The foundation (checks, secret and `.env` handling), privacy, and the Part A rules and slices: every defect fixed test first and recorded in `FINDINGS.md`. | 2026-11-28 |
| M2 — Reschedule | `POST /api/appointments/:id/reschedule`, atomic and subject to every booking rule, with a "Reschedule…" panel on the appointments page. | 2026-11-29 |
| M3 — Notifications | Patients are notified when staff cancel or move an appointment, with a bell in the header (count, list, mark one, mark all). | 2026-11-29 |
| M4 — Waitlist | Patients join the waitlist for a full day, and a freed slot goes to the oldest entry that can still take it. | 2026-11-29 |
| M4b — Review of Part B | Seven weaknesses decided and the relevant ones fixed, test first. | 2026-11-29 |
| M5a — API collection | A Postman v3 collection of all 20 endpoints with failure cases: 132 requests, 267 assertions, 0 failed. | 2026-11-29 |
| R1 — Split the appointment service and store | The appointment service and store split by responsibility with no behaviour change (D-029). | see its entry |

### Migration evidence
One line per decision: what was checked. The choices are in the matching D-number in `DECISIONS.md`; the test counts are in the commits.
- **D-004 (one major at a time):** the Angular 20 step only added generator defaults to `angular.json`; the optional migrations were skipped.
- **D-006 (Express 5):** no code changes were needed. The same requests through the real app on Express 4 and Express 5 (including failures: no body, malformed JSON, bad ids, repeated query keys) gave identical statuses and response shapes.
- **D-007 (MongoDB):** a transaction on Mongoose 9 works, against a local MongoDB 9.0.8 run as a single-node replica set. `docker-compose.yml` pins `mongo:7` and was not run (Docker is not installed on this machine).
- **D-008 (frontend Vitest):** one small TestBed spec proved the runner, TestBed and zone.js work, and it fails when an assertion is wrong. The step removed Karma, Jasmine and `istanbul-lib-instrument`, and added jsdom.
- **D-009 (zoneless):** the initial bundle went from 322 kB to 284 kB. A spec with the real app providers failed with zone.js before the change and passes after it.
- **D-010 (backend Vitest, and the Jest flag it removed):** after the Mongoose 9 upgrade every test failed under Jest until `--experimental-vm-modules` was added (the MongoDB driver loads its `os` adapter with a dynamic `import()`). With Vitest zero lines changed under `backend/tests` and `backend/src`, and the tests kept their names. Changing the patient limit from 3 to 4 failed the limit test, so the suite can fail. One visible change from Mongoose 9: for an over-long value the validation message shortens the echoed value; status and error code are the same.
- **D-011 (ES modules):** mechanical edits only; each replacement was checked to match exactly once, and no assertion changed. The real server answered and the seed ran against a throwaway database (dropped).
- **D-012 (TypeScript):** the runtime code is identical to the old JavaScript: types erased with Node's own stripper and compared with the earlier files, ignoring comments and whitespace. `tsc` shows 0 errors and fails on real mistakes. The real server answered, and `npm start`, `npm run dev` and `npm run seed` ran. Six type assertions were needed (each commented in the code).
- **D-013 (`npm run check`, lint, secret, dotenv):** `check` fails at every stage and passes again after each temporary break was undone (a type error stops it at `tsc`, a changed limit fails a test, a type error in the frontend fails the build). Lint rejects a throwaway file with `any`, `==` and a type imported as a value. Real starts from a clean environment: no secret exits 1, the placeholder in production exits 1, the placeholder in development starts, a `.env` in the working directory sets the port, the real environment beats the file. Node's parser read the real `.env` to the same values as `dotenv`.

---

## Milestone M1 — Stabilise the existing app (done)

**User story:** As the clinic, I can rely on login, booking, cancelling and viewing appointments to follow every business rule, so that "things go wrong sometimes" stops and the new features can be built on it.

Part A defects are fixed one business rule at a time (the loop under "Part A rules" below, A-003 in `DECISIONS.md`), taking items from the Backlog. Each fix adds an entry to `FINDINGS.md`, with the failing-test commit before the fix commit.

### [M1-T0] Foundation
**Story:** As a developer, I can run one command per app to know it is healthy, so that every later task is checked the same way.
**Acceptance** (each names its evidence):
- [x] `backend`: `npm run lint` exists and passes, and `npm run check` runs lint, then the type check, then the tests. A throwaway file with `any`, `==` and a type imported as a value is rejected by lint → command output of both (2026-11-28)
- [x] `frontend`: `npm run lint` exists and passes, and `npm run check` runs lint, then the tests, then the production build. A throwaway file with `any` is rejected by lint → command output of both (2026-11-28)
- [x] The backend refuses to start with a clear message when `JWT_SECRET` is unset, except under `NODE_ENV=test`; with `NODE_ENV=production` it also refuses `change-me`; in development `change-me` still starts → `backend/tests/config.test.js › "refuses to start without JWT_SECRET"`, `› "starts under NODE_ENV=test without JWT_SECRET"`, `› "starts in development with the .env.example value"`, `› "refuses the .env.example placeholder in production"`, `› "starts in production with a real secret"` (the two refusal tests failed first, for the right reason) (2026-11-28)
- [x] The `dotenv` dependency is gone, and Node loads `.env` instead: values in the real environment win over the file, and a missing `.env` does not crash tests or CI → `config.test.js › "reads values from a .env file in the working directory"`, `› "lets the real environment win over the .env file"`, `› "starts when there is no .env file"` (2026-11-28)
**Threat check:** tooling and startup only, no routes change. Env validation moves the signing secret from "silent public default" to "required"; startup errors must not print the secret, and `change-me` is public anyway (it is in `.env.example`).
**Status:** Done
**Also resolved by this task:** the backlog item "Falls back to a known JWT secret when `JWT_SECRET` is unset".

### [M1-T1] Rule 7: Privacy
**Story:** As a patient, I can see and manage only my own appointments, and my visit reason stays private to me and the clinic staff, so that no other patient can read my data.
**Acceptance** (each names its evidence):
- [x] A patient who opens another patient's appointment by id gets 404, while the owner and staff still get 200 → `backend/tests/privacy.test.js › "a patient cannot open another patient's appointment by id"`, `› "the owner and staff can open an appointment by id"` (the first failed with `expected 200 to be 404` before the fix) (2026-11-28)
- [x] A patient cannot change another patient's visit reason, and cannot book for someone else by sending a `patientId` → `› "a patient cannot change another patient's visit reason"`, `› "a patient cannot book for someone else by sending a patientId"` (guards: they passed before the fix too) (2026-11-28)
- [x] Staff see all appointments, and a patient sees only their own → `› "staff see all appointments"`, and `tests/appointments.test.js › "a patient only sees their own appointments"` (guards) (2026-11-28)
- [x] The free-slots response carries no `bookedBy` and no `reason`, and a reason is never visible to another patient through any endpoint → `› "the free-slots response carries no names or reasons"`, `› "another patient never sees a visit reason through any endpoint"` (both failed before the fix) (2026-11-28)
- [x] The appointment lists embed only a patient's `_id`, `name` and `email`, never `passwordHash`, and run no query per appointment → `› "the appointment lists carry no passwordHash"` and the query-count test (both failed before the fix) (2026-11-28)
- [x] Login, `/me` and `PATCH /users/me` return a user without `passwordHash` → `› "login, /me and PATCH /users/me carry no passwordHash"` (failed before the fix) (2026-11-28)
**Threat check:**
- Who may call this? Any logged-in user. An appointment is for its patient and for staff only, and the patients list is staff only.
- What happens with concurrent or duplicate calls? Not applicable: these are read paths. The reason edit is a single write by the owner or staff.
- Which inputs does the client control, and which must the server own? The client sends the appointment id in the URL and, for a booking, a `patientId` (ignored for patients). The server owns the patient (from the token), the role and the status.
- What could the response leak? Another patient's name and reason (free-slots, get-by-id) and every user's `passwordHash` (lists, login, `/me`, `PATCH /users/me`). Each is a defect in `FINDINGS.md`.
**Status:** Done

### Part A rules (fix what's broken, one business rule at a time)
Each rule runs the same loop: walkthrough (read-only), then two commits: (1) the comment-only `FIXME` markers plus all the failing tests for the rule, (2) all the fixes with their `FINDINGS.md` entries and the docs updates. Then close. No `FIXME` may remain at the end. Order: 7, 3, 2, 4, 5+8, 6, then four slices (rule 1 and sessions, input checks, appointment lifecycle, frontend). The rule numbers and wording are those of `docs/problem_statement.md`.
- [x] **Rule 7: Privacy** — done, 4 defects (see `FINDINGS.md`; tests in `privacy.test.js`)
- [x] **Rule 3: Clinic time in, profile time out** — done, 2 defects (tests: `time.test.js`, `appointments.component.spec.ts`)
- [x] **Rule 2: Working hours and slots** — done, 2 defects (tests: `slots.test.js`)
- [x] **Rule 4: Back-to-back appointments are allowed** — done, 1 defect, including the corrected existing test (tests: `overlap.test.js`)
- [x] **Rules 5 + 8: Upcoming limit and no double booking** — done, 3 defects, one atomic booking write (D-018; tests: `limits.test.js`, `concurrency.test.js`, `npm run stress`)
- [x] **Rule 6: Booking window** — done, 2 defects (A-004; tests: `window.test.js`, `book.component.spec.ts`)
- [x] **Slice 1 — Rule 1: roles and sessions** — done, 3 defects: a user changes only their own name, email and time zone; expired tokens are refused; a duplicate email gives 409 and an unknown time zone 400 (A-005; tests: `roles.test.js`, `profile.test.js`, `auth.test.js`). The `// public` markers on open routes came with the same commit (ace2258) as a convention, not a defect, so they are not counted.
- [x] **Slice 2 — Input checks at the edge** — done, 5 defects: doctor search takes escaped text only, `days` is 1 to 31, a bad or missing id gives 400, an impossible date gives 400, a doctor's `workEnd` must be after `workStart` (A-006; tests: `input.test.js`)
- [x] **Slice 3 — Appointment lifecycle** — done, 4 defects: cancel is one conditional update, no cancel or edit once started, free slots treat any overlap as taken, the clinic zone is fixed (A-007; tests: `lifecycle.test.js`, `availability.test.js`, `config.test.js`)
- [x] **Shared Zod contracts** — the `clinicslot-shared` package holds the request schemas and limits for both apps (D-019; tests: `contracts.test.js` and the frontend checks before sending)
- [x] **Slice 4 — Frontend** — done, 4 defects: polling stops when the page is left and survives errors, only the latest slot answer is used, Cancel is not offered for started appointments and a second click is ignored, a failed patients request shows its error, a damaged saved user no longer breaks startup (tests: `appointments.component.spec.ts`, `book.store.spec.ts`, `auth.service.spec.ts`; checked in a real browser too)
- [x] **Frontend refactor (before Part B)** — OnPush, a store per page, Promises, reactive forms, templates in `.html` files, Retry for temporary errors, `returnUrl` after login, and Tailwind CSS 4; the behaviour is unchanged (D-020, D-021, D-022). The failing specs are in commit `fde1b3a`, the refactor is the commit after it. Checked in a real browser (login, book, cancel, Retry with the API stopped, the staff view).
- Left for later: booking locks use `updatedAt`, the old non-unique index stays in existing databases, a login rate limit, some tests that assert less than they could.

## Part B

### [M2] Reschedule
**Story:** As a patient (or the front desk for a patient), I can move an upcoming appointment to another free time, so that I keep it without cancelling and booking again.
**Acceptance** (each names its evidence):
- [x] `POST /api/appointments/:id/reschedule` with `{ date, time }` returns 200 with the same `_id` at the new time; the old slot is free afterwards → `backend/tests/reschedule.test.js › "returns 200 with the same id at the new time…"`, `› "frees the old slot…"` (failed with 404 before the feature)
- [x] A taken slot is a 409 and nothing changes, including under simultaneous moves and bookings (invariant 9, rule 8) → `› "a taken slot is a 409 SLOT_TAKEN, and neither appointment moves"`, `› "simultaneous moves"` (4 tests)
- [x] Every rule applies to the new time: past, grid, hours, the 30-day window for patients (not for staff), back to back allowed, and the limit of 3 does not block a move → `› "a failed move changes nothing"`, `› "a successful move"`
- [x] Only the patient and staff can move it (404 for others), a cancelled or started appointment cannot be moved, a bad body is a 400 → `› "who may reschedule"`, `› "the request body"`, `contracts.test.js › "rescheduleBody"`
- [x] The appointments page offers "Reschedule…" on an upcoming appointment, lists the doctor's free times for a chosen day, moves it, and shows "That slot has just been taken." without losing the old time → `appointments.component.spec.ts › "rescheduling"` (7 specs, failed before the feature)
**Mutations** (each failed the named tests, then was undone): the appointment clashing with itself, the move counted toward the limit, no ownership check, no window check, no started/cancelled check, an optimistic move, no reload of the free times after a 409, no double-send guard, a wrong time sent. Removing only the doctor write is not caught by a reschedule test (the existing concurrency tests cover it for bookings).
**Real server:** against a throwaway database (dropped): book, 409 on a taken slot with the appointment unchanged, a free slot, 404 for another patient, staff beyond 30 days, patient beyond 30 days 400, a bad body 400, and the old slot bookable again. The staff "Reschedule…" panel was also used on screen by the developer during the M3 check (2026-11-29); the patient's 409 "slot just taken" screen is covered by the specs.
**Threat check:**
- Who may call this? The appointment's patient and staff; anyone else gets 404.
- What happens with concurrent or duplicate calls? One transaction through `bookSlot` (D-023); a duplicate click is ignored by the store.
- Which inputs does the client control, and which must the server own? Only the date and time; the doctor, patient, status and reason come from the stored appointment.
- What could the response leak? The same fields as cancel.
**Status:** Done

### Reasons in the appointments list
- [x] The list shows the visit reason, and why a cancelled appointment was cancelled, to the patient (their own rows) and to staff; the reason is shown as plain text, and a cancel shows the typed reason at once → `appointments.component.spec.ts › "reasons"` (4 specs, failed before the change; mutations: no `cancelReason` kept, `innerHTML`, cancelled rows showing the visit reason). The API already returned both fields.

### [M3] Notifications
**Story:** As a patient, I am told when the clinic cancels or moves my appointment, and I can see and clear my notifications from a bell in the header, so that I do not turn up for an appointment that no longer exists.
**Acceptance** (each names its evidence):
- [x] A staff cancel gives the patient one `appointment_cancelled`, and a staff reschedule to a new time one `appointment_rescheduled`, with `_id`, `type`, `message`, `appointment`, `read`, `createdAt` → `backend/tests/notifications.test.js › "a staff cancel gives the patient…"`, `› "a staff reschedule gives…"` (failed with 404/empty before)
- [x] Nothing is written for a patient's own cancel or move, a staff move to the same time, or a failed attempt; the message is in the patient's time zone and does not carry the cancel reason → `› "no notification when there is nothing to tell"`, `› "the message shows the time…"`, `› "the cancel reason is not copied…"`
- [x] The notification and the change are one transaction: a forced notification failure leaves the appointment booked, or at its old time → `› "written together with the change (D-026)"` (3 tests, one with six simultaneous cancels)
- [x] The four endpoints: own notifications newest first, unread count, mark one (idempotent, 404 for another user's or a bad id), mark all (`{ updated }`), 401 without a token → `› "reading notifications (B3)"`
- [x] The patient's header shows a bell with the unread count, polled every 30 seconds, a list with mark one and mark all, Retry for a temporary failure, Escape to close; staff see none; logout stops it and forgets the count and the list, and a late answer is dropped → `app.component.spec.ts › "notification bell"` (16 specs)
**Mutations** (each failed the named tests, then was undone): no notification for staff, a notification for patients too, written after the commit instead of in it, notified for a same-time move, a patient move notified, a list or mark-one or mark-all not scoped to the caller, oldest first, the count including read ones; frontend: no reset at logout, late answers kept (`mergeMap`), staff polled, bell shown to staff, no double-click guard, message as markup, count not lowered, time in the wrong zone.
**Test changes:** while making the committed bell specs pass, `app.component.spec.ts` got a catch-all route (logout navigates to `/login`), a second `settle` in `mount` and a 1 ms timer advance (the store starts asking one change-detection pass after the bell is drawn). No assertion was changed.
**Real server:** against a throwaway database (dropped): a staff cancel and a staff move gave the patient two notifications with exactly the six fields and the expected sentences; the count was 2; another patient got 404 for the id; staff got `[]` and 0; mark one gave count 1, mark all `{ updated: 1 }` and 0; the patient's own cancel added none; no token gave 401. Checked on screen by the developer (2026-11-29, a patient window and a staff window on a throwaway database): the badge and list, mark one and mark all, nothing for a patient's own actions, a clean list for the next patient, Retry with the API stopped; it worked as described. Initial bundle 298.13 kB (was 284.76).
**Threat check:**
- Who may call this? Any logged-in user, scoped to their own notifications; staff never have any.
- What happens with concurrent or duplicate calls? A cancel is one conditional update in a transaction (one winner, one notification); marking is idempotent; the store ignores a second click.
- Which inputs does the client control, and which must the server own? Only the notification id in the path; the recipient, type, text and read state are written by the server.
- What could the response leak? Only the six fields: no `user`, and no cancel reason.
**Status:** Done

### [M4] Waitlist
**Story:** As a patient, when a day has no free times, I can join a waitlist and be booked in automatically if a slot frees up, so that I do not have to keep checking.
**Acceptance** (each names its evidence):
- [x] `POST /api/waitlist` returns 201 with the entry for a patient; the same doctor and day twice (also at the same moment) is a 409; checks for the body, the doctor, past days and the 30-day window; staff get 403 → `backend/tests/waitlist.test.js › "joining the waitlist (B2)"` (failed with 404 before the feature)
- [x] `GET` lists only the caller's entries, earliest day first, without past days; `DELETE` removes only the caller's own (404 otherwise) → `› "seeing and leaving the waitlist (B2)"`
- [x] A cancelled slot, or one moved away from, goes to the oldest entry for that doctor and day: the appointment, the removed entry and a `waitlist_promoted` notification; nothing for a same-time move or a failed attempt → `› "a freed slot goes to the waitlist (invariant 10)"`
- [x] A patient at the limit is skipped and keeps their entry; the patient who freed the slot is skipped; a patient who holds another slot that day can still be promoted → `› "who can still take it"`
- [x] All or nothing, and at the same moment: a failed promotion undoes the cancel; two slots freed at once give each waiting patient one; one entry never gets two; the waitlist wins a slot over a simultaneous ordinary booking (rules 5 and 8) → `› "all or nothing, and at the same moment"`
- [x] Booking a slot you already hold says so (409 `SLOT_TAKEN`, same code) → `› "booking a slot you already hold"`
- [x] The Book page offers "Join waitlist" only for a full day (not for staff), the Waitlist page lists and removes entries, staff are sent away, and the header link is for patients → `book.component.spec.ts › "joining the waitlist"`, `waitlist.component.spec.ts`, `app.component.spec.ts` (failed before)
**Mutations** (17 backend, 8 frontend; each failed the named tests, then was undone; one backend mutation, promoting on a same-time move, first passed, so its test now also checks that the move succeeds): backend: no promotion on cancel or move, promotion on a same-time move, the patient who freed the slot not skipped, newest first, a patient at the limit blocking the cancel, the entry not used up, `createdBy` wrong, no notification, the own-slot message, staff allowed, the list or delete not scoped, no window, past days listed or joinable, no unique index; frontend: the join offered on any day or to staff or with no times, no double-click guard on join or remove, an optimistic remove, staff allowed on the page, the link for everyone.
**Real server:** against a throwaway database (dropped): a join gave 201 with the six documented fields of an entry, a second join 409, staff 403, the list only the caller's; a staff cancel gave the oldest entry the slot (booked, with no reason), used up the entry, wrote `waitlist_promoted` for the promoted patient and `appointment_cancelled` for the other; leaving gave 204 and a second delete 404. Checked on screen (Claude in Chrome, 2026-11-29, throwaway database, a doctor's whole day filled): the empty Waitlist page; "Join waitlist" shown only on the full day (not on a day with free times); the join opens the Waitlist page with the entry; a second join shows "You are already on the waitlist for this day."; Remove empties the list; after staff cancelled a slot, the patient's list was empty, the slot showed as booked on Appointments, and the bell held the promotion message; staff see no Waitlist link, no bell and no Join button, and `/waitlist` sends them to Appointments. Initial bundle 302.79 kB (was 298.13).
**Test changes:** `waitlist.test.js › "if nobody on the list can take it…"` booked the same times for two patients, so the second patient's bookings clashed; the test now gives them different times. `› "a move to the time it already has…"` also asserts that the move succeeds and the booking is unchanged. No assertion was weakened.
**Threat check:**
- Who may call this? Patients only (403 for staff), each scoped to their own entries; 404 for someone else's.
- What happens with concurrent or duplicate calls? The unique index refuses a duplicate join; a promotion is one transaction through the guarded booking write, and a simultaneous promotion of the same entry conflicts and retries.
- Which inputs does the client control, and which must the server own? Only the doctor and the day; the patient is the token's, the appointment's fields and `createdBy` are written by the server.
- What could the response leak? The entry's doctor name and specialty; never the patient or other people's entries.
**Status:** Done

### [M4b] Review of Part B: seven weaknesses (2026-11-29)
**Story:** As the developer, after reviewing the day's work, I decide each weakness found and fix the ones that matter, test first (failing tests in `6dffbf4`, the fixes in the commit after it).
**Outcome per weakness** (each names its evidence):
- [x] **1. "Join waitlist" offered on a day that is over / beyond 30 days.** The Book page offers it only when at least one time is still to come, all of those are taken, and the date is within 30 days (`BookStore.canJoinWaitlist`); the API refuses a join for today once the doctor's last slot has started (400 `IN_PAST`, "That day is over for this doctor.", `lastSlotHasStarted` in `services/waitlist.ts`; A-010). Day 31 and later was already refused (400 `TOO_FAR_AHEAD`). → `waitlist.test.js › "today"` (4 tests, with the clock fixed so they do not depend on when they run; 2 failed before), `book.component.spec.ts › "joining the waitlist"` (3 new specs; 2 failed before). Mutations that failed the named tests: the API check removed, `<=` changed to `<` (the minute the last slot starts), every time counted instead of the ones to come, no 30-day limit on the screen. Checked on screen on a throwaway database: before the fix, at 15:15 Dr. Neha's finished day (all 16 times greyed) offered Join with "Every time on this day is taken"; after it, no Join and no notice; Dr. Arjun's today (7 times to come) none; a full future day still offers it; a day typed in 31 days ahead none. Real API with the real clock: Neha today 400, Arjun today 201, day 31 400, tomorrow 201.
- [x] **2. Staff saw "You already have an appointment…".** When staff book a slot the patient already holds, the 409 `SLOT_TAKEN` says "That patient already has an appointment at this time."; a patient still gets "You…". → `waitlist.test.js › "booking a slot you already hold"` (failed before); mutation: the "You" wording for staff.
- [x] **3. Postman collection not opened in the app.** Opened by the developer in the Postman app (the nine folders and the files showed); the collection ran again from the CLI against the new code: 132 requests, 267 assertions, 0 failed. The scaffolding the app and the CLI write (`api-collection/.postman/`, `postman/globals/`) is now in `.gitignore`, with `.claude/`.
- [x] **4. Skipped waitlist candidates cost writes** and **5. A reason edit opens a transaction it does not need:** left as they are, on purpose (correct, and only matter at a scale or in an API-only path this clinic does not have); described in the Backlog below and in "With more time".
- [x] **6. Tests that passed by absence.** The 404 tests of reschedule, notifications and the waitlist now check the service's own message ("Appointment not found.", "Notification not found.", "Waitlist entry not found."; "Not found." for a malformed id), so the catch-all "Route not found." cannot satisfy them; a spec checks that the Move button is disabled until a time is chosen. Mutations: each of the three routes missing (6, 30 and 6 tests failed; the old status-only checks would have passed), and the Move button enabled without a time.
- [x] **7. The seed left ghost rows.** `npm run seed` also deletes notifications and waitlist entries, and prints the name and host of the database before it deletes anything. Checked on a throwaway database (2 waitlist entries and 10 appointments gone after a reseed; the line was printed). The seed has no test.
- [x] **Found afterwards, by reading the code (not one of the seven): the same wording on a reschedule.** A move passed the appointment's stored creator, so a clash with the patient's own other slot read "You…" or "That patient…" by who made the appointment, not by who was moving it. It now passes the person moving it (`rescheduleAppointment`; a move never writes `createdBy`). → `reschedule.test.js › "onto a slot the patient already holds"` (3 tests; 2 failed before, in `8b0f8a3`).
**Results:** backend `npm run check` 266 tests in 20 files; frontend `npm run check` 81 specs in 9 files; initial bundle 302.79 kB.
**Test changes:** the existing waitlist test "today is allowed" depended on the time of day (it would have failed after 16:30 once the API refused a day that is over); it is replaced by four tests with a fixed clock (only `Date` is faked, and the login happens after the clock is set). No assertion was weakened.
**Status:** Done

### [M5a] API collection
**Story:** As a reviewer, I can import one Postman collection and run every endpoint, with its failure cases, against a seeded API.
**Acceptance** (each names its evidence):
- [x] All 20 endpoints, with failure cases (401, 403, 404, 400 `VALIDATION`, 409 and the business-rule codes), as 132 requests with 267 assertions → `api-collection/postman/collections/ClinicSlot API/` (Postman v3 YAML, D-028)
- [x] It lints clean (`postman collection lint`, 132 requests) and passes from the terminal against a throwaway API and database: `postman collection run "api-collection/postman/collections/ClinicSlot API" -e … --env-var baseUrl=http://localhost:4100` → 132 requests, 267 assertions, 0 failed (2026-11-29)
- [x] It can fail: two assertions were broken on purpose (a 409 expected as 200, an error code changed) and exactly those two failed
- [x] How to import and run it → `api-collection/README.md` (D-028)
**Real-run notes:** the first version was Postman v2.1 JSON; the reviewer's Postman refused it in Local Mode, so it was migrated to v3 YAML with `postman collection migrate` (request order and scripts kept; the environment was rewritten by hand) and the run was repeated. A first run found two defects in the collection itself, not in the API: the Postman script sandbox does not format a date with `Intl` the way Node does (the clinic day is now plain UTC+05:30 arithmetic), and a header set in a script is overridden by the request's own auth (the broken-token request now sends the header itself). The run needs a freshly seeded database (it books appointments).
**Status:** Done

### [R1] Split the appointment service and store
**Story:** As a developer reading the code, I can find the rules, the guarded write, the use cases and the reschedule panel each in their own small file, so that the code is quick to understand (D-029).
**Acceptance** (each names its evidence):
- [x] No behaviour change: the backend suite is identical before and after (266 tests in 20 files, run on the untouched code first and again after the move); the frontend has 81 specs, all passing, with the spec files unchanged; `npm run stress` passes (no slot booked twice, no patient over 3)
- [x] `services/appointments.ts` 357 → 184 lines, with `booking-rules.ts` (64) and `booking.ts` (137) beside it; no file imports another in a circle (`promotion.ts` now imports `booking.ts` instead of being handed the write); the three duplicated `Actor` interfaces are one in `actor.ts`; booking and rescheduling share `checkSlot`
- [x] `appointments.store.ts` 232 → 127 lines, with the reschedule state in `reschedule.store.ts` (145)
**Test changes:** `tests/concurrency.test.js` imports `bookSlot` from `services/booking.ts` instead of `services/appointments.ts`. No assertion changed.
**Status:** Done

---

## Next
- **M5 — Write-up: done (2026-11-29).** `DECISIONS.md` has its "With more time" section and the specific AI-use note, the API collection (above) is done, and so is the README check: every command and version in the three READMEs was compared with the `package.json` scripts, the Angular CLI's `engines`, `docker-compose.yml` and `.env.example` (2026-11-29); the Node wording now follows the CLI (`^22.22.3 || ^24.15.0 || >=26`), the seed's deletion of the development data is stated in the root and backend READMEs, and the models, services, routes and the API collection are listed.

## Backlog
Open items:
- `GET /api/appointments` has no pagination, so the list grows with every appointment ever made → `backend/src/services/appointments.ts` (`listAppointments`).
- The tests drop the whole `MONGO_URL_TEST` database when they finish, so pointing that variable at the development database would wipe the development data → `backend/tests/helpers.js` (`dropDatabase`).
- Existing baseline tests against the business rules (`backend/tests/appointments.test.js`, `backend/tests/auth.test.js`), reviewed 2026-11-29 by reading only (14 tests). One was wrong and is corrected (back-to-back, FINDINGS "Test changes"). Eight are correct and unchanged. Four pass for the wrong reason because they check only the status code: `rejects a time in the past`, `rejects a time off the slot grid`, `a patient can hold at most 3 upcoming appointments` (the limit is covered in `limits.test.js`), `a patient only sees their own appointments` (it never checks whose appointment comes back). Still open: add the error-code and owner assertions to those four, and run the backend suite once to confirm the unchanged tests pass on the current code (the review did not run them).
- Neither `package.json` has an `engines` field, so the Node requirement in the READMEs is not enforced → `backend/package.json`, `frontend/package.json`.
- Reschedule has no test that fails when only the doctor write is removed from `bookSlot`: it needs two overlapping moves with different start times, which only arise if a doctor's slot length changes (the booking version is in `tests/concurrency.test.js`) → `backend/tests/reschedule.test.js`.
- No test races a cancel against a reschedule of the same appointment, so the "still booked and not started" condition in the update itself (`moveAppointment`) is covered only by the earlier check, not by a race → `backend/tests/reschedule.test.js`.
- The reschedule panel is only tested for a patient; the staff version (no latest date on the picker, any patient's appointment) has no spec → `appointments.component.spec.ts`.
- A failed move shows its error at the top of the page, not inside the panel, so on a long list it can be out of sight → `appointments.component.html`.
- The patient's "That slot has just been taken." screen of the reschedule panel (a 409 from another window) has not been checked in a real browser; the specs and the real API cover it → M2 evidence in this file.
- `GET /api/notifications` has no pagination, like the appointments list → `backend/src/services/notifications.ts` (`listNotifications`).
- While the bell's list is open, a new notification (the count goes up at the next poll) does not reload the list until it is reopened → `frontend/src/app/ui/notification-bell.component.ts`.
- The unread count is polled every 30 seconds, so a new notification shows up to 30 seconds late; Socket.IO or server-sent events would remove the wait (D-024).
- The bell is not closed by a click outside the panel, only by Escape or a second click on the bell → `notification-bell.component.html`.
- Waitlist entries for days that have passed stay in the database (the list hides them) → `backend/src/services/waitlist.ts`.
- The Waitlist page is loaded when it opens, so an entry that was just promoted stays on screen until the page is reopened → `frontend/src/app/pages/waitlist/`.
- A patient promoted into a slot is not checked against their other appointments (another doctor, the same time) → A-010.
- On the Book page the error of a failed join appears below the reason box, a long way from the Join button (the booking error sits right above its button) → `frontend/src/app/pages/book/book.component.html`.
- A waitlist promotion tries every waiting patient in order and, for one who is at the limit of 3, still writes the patient's and the doctor's records before the limit check rejects them; with very many waiting patients this makes a long transaction with more write conflicts. It is correct at clinic scale and is revisited when promotions become slow (D-027) → `backend/src/services/promotion.ts`.
- Editing a visit reason (`PATCH /api/appointments/:id`, an endpoint of the original app that no screen calls) goes through the same transaction as a cancel, which it does not need → `backend/src/services/appointments.ts` (`changeUpcoming`).
- The API collection needs a freshly seeded database and a running API; nothing runs it automatically (no CI) → `api-collection/README.md`. (It was run with the Postman CLI and opened in the Postman app by the developer on 2026-11-29.)
- The items under "Left for later" in the Part A list above.

Fixed (each has its entry in `FINDINGS.md`):
- Back-to-back booking was blocked, and an existing test expected that (rule 4).
- Slots ending before 10:00 were refused, and a start just before opening was accepted (rule 2).
- The appointments list ignored the profile time zone, and times depended on the server's time zone (rule 3).
- Free slots sent other patients' names and reasons, and lists and login carried `passwordHash` (rule 7).
- Past and cancelled appointments counted toward the limit, and booking read, checked, then wrote, so parallel requests could double book or pass the limit (rules 5 and 8).
- Expired tokens were accepted, `PATCH /users/me` copied the whole body (a patient could set their own `role`), and a duplicate email gave a 500 (rule 1).
- The doctor search built a `RegExp` from the query, a missing `doctorId` gave 404 instead of 400, a date such as 2026-02-30 was accepted, and `days` had no upper limit (input checks).
- The appointments refresh kept running after leaving the page (frontend).
- The frontend had no tests, so `npm test` failed (M1-T0), and `npm test` watched instead of exiting (D-022).

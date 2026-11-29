# Roadmap

Milestones are features that work end to end. The active milestone has detailed tasks; later
milestones stay at one paragraph until they become active.

---

## Done

| Milestone | Shipped | Date |
|---|---|---|
| M0 — Existing app | The app as received (tag `baseline-original`): login (JWT), doctor list and search, per-day availability, booking by patients and by staff for a patient, appointment list, cancel with reason, edit visit reason. | 2026-11-28 |

### Migration evidence
One line per decision: what was checked. The choices are in the matching D-number in `DECISIONS.md`; the test counts are in the commits.
- **D-004 (one major at a time):** the Angular 20 step only added generator defaults to `angular.json`; the optional migrations were skipped.
- **D-007 (Express 5):** no code changes were needed. The same requests through the real app on Express 4 and Express 5 (including failures: no body, malformed JSON, bad ids, repeated query keys) gave identical statuses and response shapes.
- **D-009 (MongoDB):** a transaction on Mongoose 9 works, against a local MongoDB 9.0.8 run as a single-node replica set. `docker-compose.yml` pins `mongo:7` and was not run (Docker is not installed on this machine).
- **D-010 (frontend Vitest):** one small TestBed spec proved the runner, TestBed and zone.js work, and it fails when an assertion is wrong. The step removed Karma, Jasmine and `istanbul-lib-instrument`, and added jsdom.
- **D-011 (zoneless):** the initial bundle went from 322 kB to 284 kB. A spec with the real app providers failed with zone.js before the change and passes after it.
- **D-012 (backend Vitest, and the Jest flag it removed):** after the Mongoose 9 upgrade every test failed under Jest until `--experimental-vm-modules` was added (the MongoDB driver loads its `os` adapter with a dynamic `import()`). With Vitest zero lines changed under `backend/tests` and `backend/src`, and the tests kept their names. Changing the patient limit from 3 to 4 failed the limit test, so the suite can fail. One visible change from Mongoose 9: for an over-long value the validation message shortens the echoed value; status and error code are the same.
- **D-013 (ES modules):** mechanical edits only; each replacement was checked to match exactly once, and no assertion changed. The real server answered and the seed ran against a throwaway database (dropped).
- **D-014 (TypeScript):** the runtime code is identical to the old JavaScript: types erased with Node's own stripper and compared with the earlier files, ignoring comments and whitespace. `tsc` shows 0 errors and fails on real mistakes. The real server answered, and `npm start`, `npm run dev` and `npm run seed` ran. Six type assertions were needed (each commented in the code).
- **D-016 (`npm run check`, lint, secret, dotenv):** `check` fails at every stage and passes again after each temporary break was undone (a type error stops it at `tsc`, a changed limit fails a test, a type error in the frontend fails the build). Lint rejects a throwaway file with `any`, `==` and a type imported as a value. Real starts from a clean environment: no secret exits 1, the placeholder in production exits 1, the placeholder in development starts, a `.env` in the working directory sets the port, the real environment beats the file. Node's parser read the real `.env` to the same values as `dotenv`.

---

## Active: M1 — Stabilise the existing app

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
- [x] **Rules 5 + 8: Upcoming limit and no double booking** — done, 3 defects, one atomic booking write (D-022; tests: `limits.test.js`, `concurrency.test.js`, `npm run stress`)
- [x] **Rule 6: Booking window** — done, 2 defects (A-004; tests: `window.test.js`, `book.component.spec.ts`)
- [x] **Slice 1 — Rule 1: roles and sessions** — done, 3 defects: a user changes only their own name, email and time zone, expired tokens are refused, `// public` on the open routes (A-005; tests: `roles.test.js`, `profile.test.js`, `auth.test.js`)
- [x] **Slice 2 — Input checks at the edge** — done, 5 defects: doctor search takes escaped text only, `days` is 1 to 31, a bad or missing id gives 400, an impossible date gives 400, a doctor's `workEnd` must be after `workStart` (A-006; tests: `input.test.js`)
- [x] **Slice 3 — Appointment lifecycle** — done, 4 defects: cancel is one conditional update, no cancel or edit once started, free slots treat any overlap as taken, the clinic zone is fixed (A-007; tests: `lifecycle.test.js`, `availability.test.js`, `config.test.js`)
- [x] **Shared Zod contracts** — the `clinicslot-shared` package holds the request schemas and limits for both apps (D-024; tests: `contracts.test.js` and the frontend checks before sending)
- [x] **Slice 4 — Frontend** — done, 4 defects: polling stops when the page is left and survives errors, only the latest slot answer is used, Cancel is not offered for started appointments and a second click is ignored, a failed patients request shows its error, a damaged saved user no longer breaks startup (tests: `appointments.component.spec.ts`, `book.store.spec.ts`, `auth.service.spec.ts`; checked in a real browser too)
- [x] **Frontend refactor (before Part B)** — OnPush, a store per page, Promises, reactive forms, templates in `.html` files, Retry for temporary errors, `returnUrl` after login, and Tailwind CSS 4; the behaviour is unchanged (D-025, D-026, D-027). The failing specs are in commit `fde1b3a`, the refactor is the commit after it. Checked in a real browser (login, book, cancel, Retry with the API stopped, the staff view).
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
**Real server:** against a throwaway database (dropped): book, 409 on a taken slot with the appointment unchanged, a free slot, 404 for another patient, staff beyond 30 days, patient beyond 30 days 400, a bad body 400, and the old slot bookable again. The browser check could not run (the Chrome extension was not connected), so the screen was checked only by the specs.
**Threat check:**
- Who may call this? The appointment's patient and staff; anyone else gets 404.
- What happens with concurrent or duplicate calls? One transaction through `bookSlot` (D-028); a duplicate click is ignored by the store.
- Which inputs does the client control, and which must the server own? Only the date and time; the doctor, patient, status and reason come from the stored appointment.
- What could the response leak? The same fields as cancel.
**Status:** Done

### Reasons in the appointments list
- [x] The list shows the visit reason, and why a cancelled appointment was cancelled, to the patient (their own rows) and to staff; the reason is shown as plain text, and a cancel shows the typed reason at once → `appointments.component.spec.ts › "reasons"` (4 specs, failed before the change; mutations: no `cancelReason` kept, `innerHTML`, cancelled rows showing the visit reason). The API already returned both fields.

---

## Next
- **M3 — Notifications:** types `appointment_cancelled`, `appointment_rescheduled`, `waitlist_promoted`; `GET /api/notifications`, `GET /api/notifications/unread-count`, `POST /api/notifications/:id/read`, `POST /api/notifications/read-all`. Patients are notified when staff cancel or reschedule. UI: a header bell with the unread count and a list to mark items read. It comes before the waitlist because a promotion creates a notification.
- **M4 — Waitlist:** `POST /api/waitlist`, `GET /api/waitlist`, `DELETE /api/waitlist/:id`, patients only, no duplicate doctor and date entry. A freed slot (cancelled or rescheduled away) goes automatically to the earliest eligible entry. UI: "Join waitlist" on a full day, plus show and remove entries.
- **M5 — Write-up:** the API collection in `api-collection/` covering every endpoint with failure cases, final `DECISIONS.md` (with what we would do with more time and the AI-use specifics), README check (setup steps, versions and commands).

## Backlog
Open items:
- `GET /api/appointments` has no pagination, so the list grows with every appointment ever made → `backend/src/services/appointments.ts` (`listAppointments`).
- The tests drop the whole `MONGO_URL_TEST` database when they finish, so pointing that variable at the development database would wipe the development data → `backend/tests/helpers.js` (`dropDatabase`).
- Other existing backend tests may assert buggy behaviour; review each against the business rules (`backend/tests/appointments.test.js`, `backend/tests/auth.test.js`).
- Neither `package.json` has an `engines` field, so the Node requirement in the READMEs is not enforced → `backend/package.json`, `frontend/package.json`.
- Mongoose warns that the `new` option of `findOneAndUpdate` is deprecated; `changeUpcoming` still uses it (the reschedule code uses `returnDocument: 'after'`) → `backend/src/services/appointments.ts`.
- Reschedule has no test that fails when only the doctor write is removed from `bookSlot`: it needs two overlapping moves with different start times, which only arise if a doctor's slot length changes (the booking version is in `tests/concurrency.test.js`) → `backend/tests/reschedule.test.js`.
- No test races a cancel against a reschedule of the same appointment, so the "still booked and not started" condition in the update itself (`moveAppointment`) is covered only by the earlier check, not by a race → `backend/tests/reschedule.test.js`.
- The reschedule panel is only tested for a patient; the staff version (no latest date on the picker, any patient's appointment) has no spec → `appointments.component.spec.ts`.
- The "Move appointment" button is disabled until a time is chosen, but no spec fails without that (the store ignores a move with no time) → `reschedule-panel.component.html`.
- A failed move shows its error at the top of the page, not inside the panel, so on a long list it can be out of sight → `appointments.component.html`.
- The M2 reschedule screen has not been checked in a real browser yet (the extension was not connected); only specs and the real API were checked → M2 evidence in this file.
- `my_docs/PROJECT_WALKTHROUGH.md` (not in git) has no reschedule chapter yet.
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
- The frontend had no tests, so `npm test` failed (M1-T0), and `npm test` watched instead of exiting (D-027).

## Retros
<!-- /check-milestone appends:
**M1 retro (YYYY-MM-DD)**
- Broke: …
- Why: …
- Guardrail: …
-->

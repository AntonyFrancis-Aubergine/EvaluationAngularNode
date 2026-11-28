# Roadmap

Milestones are features that work end to end. The active milestone has detailed tasks; later
milestones stay at one paragraph until they become active.

---

## Done

| Milestone | Shipped | Date |
|---|---|---|
| M0 — Existing app | Login (JWT), doctor list and search, per-day availability, booking by patients and by staff for a patient, appointment list, cancel with reason, edit visit reason. Backend: 14 of 14 tests pass. Frontend builds; it has no tests. | 2026-11-28 |

### Migration evidence (moved here from `DECISIONS.md`, see D-019)
Test output and checks from the stack migration (2026-11-28, commits after the `baseline-original` tag). The choices behind them are in the matching D-number. Every line is a check that was run, not a claim of coverage.
- **D-004 (one major at a time):** the Angular 20 step only added generator defaults to `angular.json` (keeping the `.component` and `.service` file naming); the optional migrations were skipped.
- **D-007 (Express 5):** the upgrade needed no code changes. 25 requests through the real app on Express 4 and Express 5 (health, auth, doctors, availability, booking, listing with filters, edit, cancel, plus failures: no body, malformed JSON, bad ids, repeated query keys) gave identical statuses and response shapes.
- **D-008 (Jest flag, since removed by D-012):** after the Mongoose 9 upgrade all 14 tests failed with "Missing required sub-document 'driver' in the client metadata document" (driver 7.9 loads its `os` adapter with a dynamic `import()`, which Jest refuses without `--experimental-vm-modules`; the driver hides the error). With the flag `npm test` printed an experimental warning and `npx jest` alone could not connect. One visible change from Mongoose 9: for an over-long value the validation message shortens the echoed value (`` `xxxx...`, length 101``); status and error code are unchanged.
- **D-009 (MongoDB):** a transaction on Mongoose 9 was checked and works, against local MongoDB 9.0.8. `docker-compose.yml` pins `mongo:7`, which was not run (Docker is not installed on this machine).
- **D-010 (frontend Vitest):** the project had no frontend specs, so nothing was ported. One small TestBed spec (`app.component.spec.ts`, 2 tests) proves the runner, TestBed and zone.js work, and it fails when an assertion is wrong. The step also removed Karma, Jasmine and `istanbul-lib-instrument`, and added jsdom (the builder asks for jsdom or happy-dom).
- **D-011 (zoneless):** the initial bundle went from 322 kB to 284 kB. `app.config.spec.ts` uses the real app providers and fails with zone.js (checked before the change); `appointments.component.spec.ts` types a cancel reason through `ngModel` and checks it is sent (fails if the reason is not typed). Both specs were written by Claude Code and reviewed by me. A real-browser click-through is still the final check.
- **D-012 (backend Vitest):** zero lines changed under `backend/tests` and `backend/src`; the 14 tests keep their names and pass as on Jest. Settings moved one for one into `backend/vitest.config.mjs`: `--runInBand` became `fileParallelism: false` (the files share one MongoDB database), the 20-second timeout applies to tests and hooks, `globals: true` means no imports were added. With the patient limit changed from 3 to 4 in the source, "a patient can hold at most 3 upcoming appointments" failed (`expected 201 to be 400`); restored. Jest and its 255 packages are gone.
- **D-013 (ES modules):** 22 files, 52 replacements, each checked to match exactly once. The models still carry `STATUSES` and `ROLES` as properties and call sites such as `db.connect()` are untouched (namespace imports). The only structural move: the four router imports in `app.js` went from inside `createApp()` to the top. No `__dirname` was in use. In the tests 13 import and export lines changed and no assertion did; all 14 pass. `server.js` answered requests and `seed.js` ran against a throwaway database (dropped). `require('./src/app.js')` worked on Node 22.12+ at that point (superseded by D-014).
- **D-014 (TypeScript):** the runtime code is identical to the old JavaScript: types erased with Node's own stripper and compared with the earlier files, ignoring comments, whitespace and cast parentheses; the comparison fails if one operator changes. Over all 18 files in `src/` that was 16,324 characters against the JavaScript from before the conversion (commit `06b0613`); `src/express.d.ts` has no runtime code. `tsc` shows 0 errors and fails on real mistakes (tried with a throwaway file); all 14 tests passed; the real server answered (health 200, login 200, wrong password 401); `npm start`, `npm run dev` and `npm run seed` ran (the seed against a throwaway database, dropped). Six type assertions in the backend: `(query.date || todayInClinic()) as string` in `availability.ts`; `Appointment.STATUSES as readonly string[]` and `query.status as AppointmentStatus` in `listAppointments`; `as unknown as ListedAppointment[]` on the lean query (since removed in rule 7); `jwt.verify(...) as jwt.JwtPayload`; `new RegExp(q as string, 'i')` in the doctor search. Conversion notes: `@types/express`, `@types/jsonwebtoken` and `@types/cors` were added (pinned); `errors.js` moved into the routers group because every handler is wrapped in `asyncHandler`; the two `HttpError` fields are `declare` fields (erased); `asyncHandler<{ id: string }>` on the three `/:id` routes, because Express 5's types make `req.params.id` a `string | string[]`; the error handler's `err` is typed `Error & { type?: string }` because body-parser errors carry a `type`; `require('./src/app.js')` failed at that point (restored by D-021), `./src/app.ts` works, and `.js` tests importing `../src/app.js` still work under Vitest.
- **D-015 (`check`):** it fails at every stage and passes again after each temporary break was undone. Backend: a type error stops it at `tsc` with exit code 2, before any test; changing the patient limit from 3 to 4 fails a test with exit code 1. Frontend: emptying the cancel reason fails the page spec with exit code 1; a type error added to `models.ts` fails the production build with exit code 1. Changing the "cannot reach the server" message did not fail `check`, because no frontend spec covers it (4 specs in 3 files at that time). The README files were updated in the same change.
- **D-016 (backend lint, secret, dotenv):** lint rejects a throwaway file with `any`, `==` and two type-only imports written as value imports. `npm run check` passed with 22 tests, 8 of them new in `config.test.js` (the two refusal tests failed first, for the right reason). Real starts from a clean environment: no secret exits 1 with a clear message, the placeholder in production exits 1, the placeholder in development starts, a `.env` in the working directory sets the port, the real environment beats the file. `npm start` with the real `.env` works, and `npm run seed` against a throwaway database works with the dev data untouched. Node's parser read the real `.env` to the same values as `dotenv`. Lint found only an unused import in the new test and a `no-unused-vars` comment on the error handler that named the wrong rule; both fixed with no behaviour change. See also the M1-T0 lines below.
- **D-017 (frontend lint):** the first run found 17 errors: 13 `import type` fixes, applied with `eslint --fix` in 9 files (I had estimated 5 at the plan gate, because the rule also flags framework types such as `OnInit`, `Observable`, `ApplicationConfig` and `CanActivateFn`), and 4 for the OnPush rule, turned off. Only import lines changed, the 4 tests still pass, and the build is the same size (284.33 kB). Lint rejects a throwaway file with `any` and a type imported as a value, and `npm run check` stops at lint before any test or build runs.

---

## Active: M1 — Stabilise the existing app

**User story:** As the clinic, I can rely on login, booking, cancelling and viewing appointments to follow every business rule, so that "things go wrong sometimes" stops and the new features can be built on it.

Part A defects are fixed one business rule at a time (the loop under "Part A rules" below, A-003 in `DECISIONS.md`), taking items from the Backlog. Each fix adds an entry to `FINDINGS.md`, with the failing-test commit before the fix commit.

### [M1-T0] Foundation
**Story:** As a developer, I can run one command per app to know it is healthy, so that every later task is checked the same way.
**Acceptance** (each names its evidence):
- [x] `backend`: `npm run lint` exists and passes (ESLint with typescript-eslint: the recommended rule sets, plus `no-explicit-any`, `consistent-type-imports` and `eqeqeq`), and `npm run check` runs lint, then the type check, then the tests, and passes. A throwaway file containing `any`, `==` and a type imported as a value is rejected by lint → command output of both — `npm run check` passed (lint, `tsc`, 22 tests, exit 0), and lint rejected a throwaway file with `any`, `==` and two type imports written as value imports (2026-11-28)
- [x] `frontend`: `npm run lint` exists and passes (typescript-eslint and angular-eslint TypeScript rules, plus `no-explicit-any` and `consistent-type-imports`), and `npm run check` runs lint, then the tests, then the production build, and passes. A throwaway file containing `any` is rejected by lint → command output of both — `npm run check` passed (lint, 4 tests, production build, exit 0); lint rejected a throwaway file with `any` and a value-style type import, and `check` stopped at lint before any test ran (2026-11-28)
- [x] The backend refuses to start with a clear message when `JWT_SECRET` is unset, except under `NODE_ENV=test`. With `NODE_ENV=production` it also refuses the `.env.example` value `change-me`. In development `change-me` still starts, so the README setup keeps working. Variable names in `.env.example` stay as they are → `backend/tests/config.test.js › "refuses to start without JWT_SECRET"`, `› "starts under NODE_ENV=test without JWT_SECRET"`, `› "starts in development with the .env.example value"`, `› "refuses the .env.example placeholder in production"`, `› "starts in production with a real secret"` — all five tests passed (the two refusal tests failed first, for the right reason); real starts from a clean environment: no secret exits 1, the placeholder in production exits 1, the placeholder in development starts (2026-11-28)
- [x] The `dotenv` dependency is gone, and Node loads `.env` instead, with the same behaviour as today: values in the real environment win over the file, and a missing `.env` does not crash tests or CI → `backend/tests/config.test.js › "reads values from a .env file in the working directory"`, `› "lets the real environment win over the .env file"`, `› "starts when there is no .env file"` — all three tests passed; `npm ls dotenv` is empty; a `.env` in the working directory set the port and the real environment beat it; `npm start` with the real `.env` and `npm run seed` still work (2026-11-28)
**Threat check:**
- Who may call this? Not applicable: tooling and startup only, no routes change.
- What happens with concurrent or duplicate calls? Not applicable.
- Which inputs does the client control, and which must the server own? Not applicable. Env validation moves the signing secret from "silent public default" to "required".
- What could the response leak? Nothing. Startup errors must not print the secret, and the `change-me` placeholder is public anyway (it is in `.env.example`).
**Status:** Done
**Gate 3:** the explain-back quiz was deferred by the developer, for time (2026-11-28); the three questions stay open to answer later.
**Also resolved by this task:** the backlog item "Falls back to a known JWT secret when `JWT_SECRET` is unset".

### [M1-T1] Rule 7: Privacy
**Story:** As a patient, I can see and manage only my own appointments, and my visit reason stays private to me and the clinic staff, so that no other patient can read my data.
**Acceptance** (each names its evidence):
- [x] A patient who opens another patient's appointment by id gets 404, while the owner and staff still get 200 → `backend/tests/privacy.test.js › "a patient cannot open another patient's appointment by id"`, `› "the owner and staff can open an appointment by id"` — both tests pass; the first failed with `expected 200 to be 404` before the fix (2026-11-28)
- [x] A patient cannot change another patient's visit reason, and a patient cannot book for someone else by sending a `patientId` → `› "a patient cannot change another patient's visit reason"`, `› "a patient cannot book for someone else by sending a patientId"` — both pass (guards: they passed before the fix too) (2026-11-28)
- [x] Staff see all appointments, and a patient sees only their own → `› "staff see all appointments"`, and the existing `tests/appointments.test.js › "a patient only sees their own appointments"` — both pass (guards) (2026-11-28)
- [x] The free-slots response carries no `bookedBy` and no `reason`, and a reason is never visible to another patient through any endpoint → `› "the free-slots response carries no names or reasons"`, `› "another patient never sees a visit reason through any endpoint"` — both tests failed before the fix (the reason text was in another patient's response) and pass now (2026-11-28)
- [x] The appointment lists embed only a patient's `_id`, `name` and `email`, never `passwordHash` → `› "the appointment lists carry no passwordHash"` — failed before the fix (9 fields instead of 3), passes now; the query-count test failed with 7 lookups for 3 appointments and passes with 3 (2026-11-28)
- [x] Login, `/me` and `PATCH /users/me` return a user without `passwordHash` → `› "login, /me and PATCH /users/me carry no passwordHash"` — failed before the fix (the login body contained `passwordHash`), passes now; login still works against the stored hashes (2026-11-28)
**Threat check:**
- Who may call this? Any logged-in user. An appointment is for its patient and for staff only, and the patients list is staff only.
- What happens with concurrent or duplicate calls? Not applicable: these are read paths. The reason edit is a single write by the owner or staff.
- Which inputs does the client control, and which must the server own? The client sends the appointment id in the URL and, for a booking, a `patientId` (ignored for patients). The server owns the patient (from the token), the role and the status.
- What could the response leak? Another patient's name and reason (free-slots, get-by-id) and every user's `passwordHash` (lists, login, `/me`, `PATCH /users/me`). Each is a defect below.
**Status:** Done
**Gate:** the explain-back quiz for this rule is open; the developer may answer later.

### Part A rules (fix what's broken, one business rule at a time)
Each rule runs the same loop: walkthrough (read-only), then two commits: (1) the comment-only `FIXME` markers plus all the failing tests for the rule, (2) all the fixes with their `FINDINGS.md` entries and the docs updates. Then close. Two gates per rule: after the walkthrough and after the fixes. No `FIXME` may remain at the end. Order: 7, 3, 2, 4, 5+8, 6, 1 with the cross-cutting items, frontend. The rule numbers and wording are those of `docs/problem_statement.md`. The defects for each rule are in the Backlog below.
- [x] **Rule 7: Privacy** — patients see and manage only their own appointments, staff see all, and a visit reason is private to the patient and staff (done 2026-11-28: 4 defects fixed test first, see `FINDINGS.md`)
- [x] **Rule 3: Clinic time in, profile time out** — API times are clinic time (Asia/Kolkata); elsewhere times show in the user's profile time zone (done 2026-11-28: 2 defects fixed test first, see `FINDINGS.md`; tests: `backend/tests/time.test.js` (4, all failed before the fix), `frontend/src/app/pages/appointments/appointments.component.spec.ts` (2 failed before) and a guard in `book.component.spec.ts`; backend `npm run check` 36 tests and frontend `npm run check` 7 tests pass; the quiz for this rule is open)
- [x] **Rule 2: Working hours and slots** — appointments start on the doctor's slot grid, inside working hours (done 2026-11-28: 2 defects fixed test first, see `FINDINGS.md`; `backend/tests/slots.test.js` has 6 tests, 4 failed before the fix and 2 are guards; backend `npm run check` 42 tests pass; the quiz for this rule is open)
- [x] **Rule 4: Back-to-back appointments are allowed** — one ending at 11:00 and another starting at 11:00 with the same doctor do not conflict (done 2026-11-28: 1 defect fixed test first, see `FINDINGS.md`, including the corrected existing test; `backend/tests/overlap.test.js` has 5 tests, 2 failed before the fix, plus the corrected `appointments.test.js` test; backend `npm run check` 47 tests pass; the quiz for this rule is open)
- [x] **Rules 5 + 8: Upcoming limit and no double booking** — at most 3 upcoming (booked, not started yet) appointments per patient, and never two booked appointments for a doctor at the same time, even when two people click "Book" together (one atomic booking write) (done 2026-11-28: 3 defects fixed test first, see `FINDINGS.md` and D-022; `backend/tests/limits.test.js` (4) and `backend/tests/concurrency.test.js` (4): 6 failed before the fix (the overlap test needs `bookSlot`, so it arrived with the fix and was shown failing without the doctor write); the concurrency file passed 5 runs in a row, and fails again with any guard removed; `npm run stress` (40 users through two API processes on a throwaway database: PASS, and with the index dropped it finds a double booking); backend `npm run check` 60 tests pass; the quiz for this rule is open)
- [x] **Rule 6: Booking window** — patients book up to 30 days ahead, staff have no limit (done 2026-11-28: the audit found 2 defects, fixed test first, see `FINDINGS.md` and A-004; `backend/tests/window.test.js` has 5 tests (2 failed before the fix, 3 guards) and `book.component.spec.ts` 2 (1 failed, 1 guard); backend `npm run check` 65 tests and frontend `npm run check` 9 tests pass; the quiz for this rule is open)
- [ ] **Rule 1: Roles, plus cross-cutting** — roles; expired tokens, doctor-search regex, a missing `doctorId` returns 404, a duplicate email returns 500
- [ ] **Frontend** — the appointments page keeps polling after you leave it, plus anything the walkthroughs find

---

## Next
- **M2 — Reschedule:** `POST /api/appointments/:id/reschedule` with `{ date, time }`. Keeps the id, applies every booking rule to the new time, returns 409 and leaves the appointment unchanged if the slot is taken. UI: a "Reschedule" action on the appointments page that lets the user pick a new free time.
- **M3 — Notifications:** types `appointment_cancelled`, `appointment_rescheduled`, `waitlist_promoted`; `GET /api/notifications`, `GET /api/notifications/unread-count`, `POST /api/notifications/:id/read`, `POST /api/notifications/read-all`. Patients are notified when staff cancel or reschedule. UI: a header bell with the unread count and a list to mark items read. It comes before the waitlist because a promotion creates a notification.
- **M4 — Waitlist:** `POST /api/waitlist`, `GET /api/waitlist`, `DELETE /api/waitlist/:id`, patients only, no duplicate doctor and date entry. A freed slot (cancelled or rescheduled away) goes automatically to the earliest eligible entry. UI: "Join waitlist" on a full day, plus show and remove entries.
- **M5 — Write-up:** the API collection in `api-collection/` covering every endpoint with failure cases, final `DECISIONS.md` (with what we would do with more time and the AI-use note), README check (it still says Angular 19 and Node 20+; the stack, the Node version and the commands changed in the migration).

## Backlog
File and line references were refreshed at the end of the TypeScript conversion, so they point at the `.ts` files.

### Confirmed on screen (pass 1, 9 bugs)
Confirmed in the running app. `/bug-fix` still reproduces each one with a failing test before any fix. The "Where" is my reading of the code, not yet proved.
1. **Back-to-back booking is blocked** (rule 4), and an existing test expected that. **Fixed** in rule 4; see `FINDINGS.md` (the test was corrected). Was → `backend/src/services/appointments.ts:124-129` (`$lte` / `$gte` treat touching slots as a clash). The test `rejects a booking that starts right when another ends` (`backend/tests/appointments.test.js:51-57`) asserts 409 and contradicts rule 4.
2. **Slots ending before 10:00 are refused** (rule 2). **Fixed** in rule 2; see `FINDINGS.md` (it also fixed a start just before opening being accepted). Was → `backend/src/services/appointments.ts:53-55` (the hour is not zero-padded, so `"9:30" > "17:00"` as strings).
3. **Appointments list ignores the profile timezone** (rule 3, seen with Meera, Europe/London). **Fixed** in rule 3; see `FINDINGS.md`. Was → `frontend/src/app/pages/appointments/appointments.component.ts:42` (`date` pipe with no timezone).
4. **Times depend on the server's timezone** (rule 3; under UTC, booking and availability break). **Fixed** in rule 3; see `FINDINGS.md`. Was → `backend/src/services/time.ts:8` (`new Date("…T10:30:00")` is read in the server's zone, not Asia/Kolkata), also used at `backend/src/services/availability.ts:21` and `:34`.
5. **Free-slots API sends other patients' names and reasons** (rule 7: privacy). **Fixed** in M1-T1; see `FINDINGS.md`.
6. **Appointments refresh keeps running after leaving the page** (frontend) → `frontend/src/app/pages/appointments/appointments.component.ts:95-109` (the `interval` subscription is never unsubscribed).
7. **No frontend tests, so `npm test` fails** → tracked as M1-T0, not as a separate defect.
8. **Past appointments count toward the 3-appointment limit** (rule 5). **Fixed** in rules 5 + 8; see `FINDINGS.md`. Was → `backend/src/services/appointments.ts:115`.
9. **Cancelled appointments count toward the 3-appointment limit** (rule 5). **Fixed** with item 8. Was → `backend/src/services/appointments.ts:115`. Same line and root cause as 8; one `/bug-fix` run can cover both and say so at Gate 3.

### Suspected, unverified (found while reading the code)
`/bug-fix` must reproduce one before fixing it.
- Expired tokens are still accepted → `backend/src/middleware/auth.ts:21` (`ignoreExpiration: true`).
- `PATCH /api/users/me` copies the whole request body onto the user, so a patient may be able to set their own `role` → `backend/src/routes/users.ts:12`.
- `GET /api/appointments` has no pagination, so the list grows with every appointment ever made → `backend/src/services/appointments.ts:174` (`listAppointments`). The leak and the extra queries were fixed in M1-T1.
- Booking reads, checks in JavaScript, then writes, so two parallel requests can take the same slot or exceed the 3-appointment limit. **Fixed** in rules 5 + 8; see `FINDINGS.md` and D-022. Was → `backend/src/services/appointments.ts:115-139`.
- Doctor search builds a `RegExp` straight from the query string → `backend/src/routes/doctors.ts:16`.
- `POST /api/appointments` with no `doctorId` returns 404 "Doctor not found" instead of a 400 validation error, because the doctor lookup runs before any input is checked → `backend/src/services/appointments.ts:90-91` (seen during the Express 5 check; same result on Express 4).
- `PATCH /api/users/me` with an email that another user already has returns 500 "Something went wrong" instead of a 400 or 409, because the unique-index error is not mapped in the error handler → `backend/src/middleware/error.ts:12-27`, triggered at `backend/src/routes/users.ts:13` (seen during the Mongoose 9 check; same result on Mongoose 8).
- The tests drop the whole `MONGO_URL_TEST` database when they finish, so pointing that variable at the development database would wipe the development data → `backend/tests/helpers.js:22` (`dropDatabase`). Noticed during M1-T0; not part of it.
- A date that does not exist, such as `2026-02-30`, is accepted and rolls over to 2 March (V8's date parsing; the same before and after rule 3) → `backend/src/services/time.ts` (`toInstant`) and `DATE_RE` in `backend/src/services/appointments.ts`. A profile `timezone` is not validated either (`PATCH /api/users/me` takes any string), and an unknown zone would make the appointments page throw → `frontend/src/app/core/format-time.ts`.
- `GET /api/doctors/:id/availability?days=N` has no upper limit on `days`, and each day runs a database query, so one request can ask for a huge number of days → `backend/src/services/availability.ts:46` (rule 6 audit).
- Other existing backend tests may assert buggy behaviour; review each against the business rules (`backend/tests/appointments.test.js`, `backend/tests/auth.test.js`).

### Tooling and hygiene (not bugs)
- All four components carry `ChangeDetectionStrategy.Eager` (kept by the Angular 22 migration, D-006), so the ESLint rule that asks for OnPush is switched off in `frontend/eslint.config.mjs` (D-017). Moving to OnPush later means checking the plain `ngModel` fields first, for example `cancelReason` in `frontend/src/app/pages/appointments/appointments.component.ts`.
- Neither `package.json` has an `engines` field, so the Node requirement in the READMEs (backend 22.18+, frontend 22.22.3+) is not enforced → `backend/package.json`, `frontend/package.json`.
- The brief (B4) says both test suites must pass with `npm test`. In `frontend/` that is `ng test`, which keeps watching in an interactive terminal instead of exiting (not checked here, because my runs are not interactive), so it may need `ng test --watch=false` → `frontend/package.json`.

## Retros
<!-- /check-milestone appends:
**M1 retro (YYYY-MM-DD)**
- Broke: …
- Why: …
- Guardrail: …
-->

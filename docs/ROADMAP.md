# Roadmap

Milestones are features that work end to end. The active milestone has detailed tasks; later
milestones stay at one paragraph until they become active.

---

## Done

| Milestone | Shipped | Date |
|---|---|---|
| M0 — Existing app | Login (JWT), doctor list and search, per-day availability, booking by patients and by staff for a patient, appointment list, cancel with reason, edit visit reason. Backend: 14 of 14 tests pass. Frontend builds; it has no tests. | 2026-11-28 |

---

## Active: M1 — Stabilise the existing app

**User story:** As the clinic, I can rely on login, booking, cancelling and viewing appointments to follow every business rule, so that "things go wrong sometimes" stops and the new features can be built on it.

Defects are fixed one at a time with `/bug-fix`, taking items from the Backlog below. Each fix adds an entry to `FINDINGS.md`, with the failing-test commit before the fix commit.

### [M1-T0] Foundation
**Story:** As a developer, I can run one command per app to know it is healthy, so that every later task is checked the same way.
**Acceptance** (each names its evidence):
- [ ] `backend`: `npm run check` exists, runs lint and all tests, and passes → command output
- [ ] `frontend`: `npm run check` exists, runs lint, a production build and the tests in headless Chrome, and passes (your pass-1 bug 7: today `ng test` crashes with TS18003 because there are no `*.spec.ts` files, so at least one real spec is needed) → command output
- [ ] Both apps have a linter with the mechanical rules (backend: no unused variables, `eqeqeq`; frontend: no `any`, type-only imports) → `npm run lint` output in each app
- [ ] The backend refuses to start with a clear message when `JWT_SECRET` is unset or still the placeholder (variable names in `.env.example` stay as they are, and the test run is not affected) → command output of a failing and a passing start
**Threat check:**
- Who may call this? Not applicable: tooling only, no routes change.
- What happens with concurrent or duplicate calls? Not applicable.
- Which inputs does the client control, and which must the server own? Not applicable. Env validation moves a secret from "silent default" to "required".
- What could the response leak? Nothing. Startup errors must not print the secret.
**Status:** Defined

**Noted for M1-T0 Gate 1 (not yet in the acceptance list):** drop the `dotenv` dependency, because Node loads `.env` files itself. `dotenv` is used in one place: `backend/src/config.ts:1` (`import dotenv from 'dotenv'`, then `dotenv.config()` at line 3), plus `"dotenv": "16.4.7"` in `backend/package.json`. Node's built-ins are `process.loadEnvFile()` (called in `config.ts`, so the npm scripts stay the same) and the `--env-file` / `--env-file-if-exists` flags. A missing `.env` must not crash tests or CI, because `process.loadEnvFile()` throws when the file is absent. This fits next to the env-validation criterion above, so decide it there, and confirm the exact API on the minimum Node (22.22) when planning. The `.env.example` variable names must stay as they are.

**Update after migration step 7:** `npm run check` now exists in both apps. The backend runs the type check and then the tests; the frontend runs the tests and then the production build. There is no lint step yet, so criteria 1 and 2 still need the linter from criterion 3 before they are met as written. The frontend has only 4 specs in 3 files, so many changes pass `check` (changing the "cannot reach the server" message is one example). Nothing above is ticked: the gate collects the evidence.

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
1. **Back-to-back booking is blocked** (rule 4), and an existing test expects that → `backend/src/services/appointments.ts:124-129` (`$lte` / `$gte` treat touching slots as a clash). The test `rejects a booking that starts right when another ends` (`backend/tests/appointments.test.js:51-57`) asserts 409 and contradicts rule 4.
2. **Slots ending before 10:00 are refused** (rule 2) → `backend/src/services/appointments.ts:53-55` (the hour is not zero-padded, so `"9:30" > "17:00"` as strings).
3. **Appointments list ignores the profile timezone** (rule 3, seen with Meera, Europe/London) → `frontend/src/app/pages/appointments/appointments.component.ts:41` (`date` pipe with no timezone).
4. **Times depend on the server's timezone** (rule 3; under UTC, booking and availability break) → `backend/src/services/time.ts:8` (`new Date("…T10:30:00")` is read in the server's zone, not Asia/Kolkata), also used at `backend/src/services/availability.ts:21` and `:34`.
5. **Free-slots API sends other patients' names and reasons** (rule 7, and rule 8 for the reason) → `backend/src/services/availability.ts:40-41` (`bookedBy`, `reason`).
6. **Appointments refresh keeps running after leaving the page** (frontend) → `frontend/src/app/pages/appointments/appointments.component.ts:94-108` (the `interval` subscription is never unsubscribed).
7. **No frontend tests, so `npm test` fails** → tracked as M1-T0, not as a separate defect.
8. **Past appointments count toward the 3-appointment limit** (rule 5) → `backend/src/services/appointments.ts:115`.
9. **Cancelled appointments count toward the 3-appointment limit** (rule 5) → `backend/src/services/appointments.ts:115`. Same line and root cause as 8; one `/bug-fix` run can cover both and say so at Gate 3.

### Suspected, unverified (found while reading the code)
`/bug-fix` must reproduce one before fixing it.
- Expired tokens are still accepted → `backend/src/middleware/auth.ts:21` (`ignoreExpiration: true`).
- Falls back to a known JWT secret when `JWT_SECRET` is unset → `backend/src/config.ts:10`.
- `PATCH /api/users/me` copies the whole request body onto the user, so a patient may be able to set their own `role` → `backend/src/routes/users.ts:12`.
- Login, `GET /api/auth/me` and `PATCH /api/users/me` return the whole user document, including `passwordHash` → `backend/src/routes/auth.ts:19`, `routes/auth.ts:24`, `routes/users.ts:14`.
- `GET /api/appointments/:id` has no ownership check, so a patient can read another patient's appointment and visit reason → `backend/src/services/appointments.ts:159-165`. **Reproduced** on the dev server during the routes check: Asha, a patient, fetched Meera's appointment by id and got 200 with the `reason` field. This breaks rules 7 and 8.
- `GET /api/appointments` returns full patient user documents (including `passwordHash`) and makes two extra queries per appointment, with no pagination → `backend/src/services/appointments.ts:149-155`.
- Booking reads, checks in JavaScript, then writes, so two parallel requests can take the same slot or exceed the 3-appointment limit → `backend/src/services/appointments.ts:115-139`.
- Doctor search builds a `RegExp` straight from the query string → `backend/src/routes/doctors.ts:16`.
- `POST /api/appointments` with no `doctorId` returns 404 "Doctor not found" instead of a 400 validation error, because the doctor lookup runs before any input is checked → `backend/src/services/appointments.ts:98-99` (seen during the Express 5 check; same result on Express 4).
- `PATCH /api/users/me` with an email that another user already has returns 500 "Something went wrong" instead of a 400 or 409, because the unique-index error is not mapped in the error handler → `backend/src/middleware/error.ts:11-26`, triggered at `backend/src/routes/users.ts:13` (seen during the Mongoose 9 check; same result on Mongoose 8).
- Other existing backend tests may assert buggy behaviour; review each against the business rules (`backend/tests/appointments.test.js`, `backend/tests/auth.test.js`).

## Retros
<!-- /check-milestone appends:
**M1 retro (YYYY-MM-DD)**
- Broke: …
- Why: …
- Guardrail: …
-->

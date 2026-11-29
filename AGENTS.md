# AGENTS.md — ClinicSlot

ClinicSlot is the appointment system for a small outpatient clinic. Patients book time with a doctor; the front desk (receptionists, admins) books on their behalf and manages the day. We took over an app that "goes wrong sometimes": first stabilise it, then add reschedule, waitlist and notifications.

## Stack & commands

| App | Stack | Dev | Check (must pass before a task is done) | Production build |
|---|---|---|---|---|
| `backend/` | Node 22.18+ (the email asks for 22.22+), TypeScript 6 with ES modules (Node runs the `.ts` files directly and `tsc --noEmit` only type-checks, see D-012), Express 5.3, Mongoose 9.13, Vitest + Supertest, MongoDB 7 replica set | `npm run dev` (port 4000) | `npm run check` (lint, then the type check, then the tests) | none |
| `frontend/` | Angular 22.3 (standalone, zoneless, OnPush), Tailwind CSS 4, RxJS 7.8, Vitest + jsdom via `ng test` | `npm start` (port 4200) | `npm run check` (lint, then the tests, then the production build) | `npm run build` |

Setup: `docker compose up -d` (MongoDB as replica set `rs0`), `cp backend/.env.example backend/.env`, `npm run seed` in `backend/`. Backend tests need MongoDB running and use the separate `clinicslot_test` database. In both apps `npm run check` runs lint first.

**Contracts live in:** the assignment brief `docs/problem_statement.md` (fixed API shapes, business rules, error format) the request contracts in `shared/` (the `clinicslot-shared` package, Zod, used by both apps, see D-019) and the API collection in `api-collection/`. Update the contract before any implementation.

## How we work
- One agent session per slice. Use `/new-task <task>` for every feature. Part A defects are fixed one business rule at a time, with the two-commit loop below (A-003); use `/bug-fix <defect>` for a single defect found outside that loop. `/check-milestone` closes a milestone. `/commit-message` suggests the commit message; the developer runs it.
- For Angular/Express patterns, use the `coding-rules` skill. This file holds the rules and wins on conflict. (Where they differ, this file wins, and versions follow `package.json`. The stack now matches the skill's assumptions: Angular 22 without zone.js (see D-009), Express 5 and Vitest. The skill's controllers and `{ success, data }` response envelope are not used here; its Zod validation is, through `clinicslot-shared`; see Conventions.)
- Tasks, decisions and other workflow files live where `## Project files` says. One file per purpose.
- **Never tick a box without linked evidence:** a passing test, a screenshot, or command output.
- Anything out of scope goes in the ROADMAP backlog. Don't fix it in the current slice.
- New code follows the conventions below and mirrors the nearest existing example of the same kind.
- **Branch:** all work happens on `submission/jaymin`. Never commit to `main`. Commit as you go and never squash: reviewers read the history.
- **Test first:** for every bug, the commit with the failing test comes before the commit with the fix.
- **Commits for Part A:** two per business rule. The first has the comment-only `FIXME(rule N)` markers and all the failing tests for the rule; the second has all the fixes with their `FINDINGS.md` entries and the docs updates. The tests always come before the fixes. (Rule 7 has three commits: markers, tests, fixes.)
- Every change to the base (these rules, the skills, the stack) gets an entry in `DECISIONS.md`.

## Project files
One file per purpose. Skills read these paths; never create a second file for the same purpose.

| Purpose | File | Required by | Format |
|---|---|---|---|
| Tasks, backlog, retros | `docs/ROADMAP.md` | workflow | template |
| Decisions | `DECISIONS.md` (repo root) | assignment brief and email | Options, the pick and one reason; no test output and no symptoms (those go in `FINDINGS.md`, the commit or the ROADMAP evidence). Every assumption or judgement call, especially where the instructions were ambiguous, plus a short note on how AI tools were used (the brief asks for both); a short "With more time" section is our own addition. A decision is `### D-NNN Title (YYYY-MM-DD)` with at most four lines: `**Options:**`, `**Chose:**` (the pick and one reason), `**Rejected:**`, `**Revisit when:**`. An assumption is `### A-NNN Title (YYYY-MM-DD)` with `**Assumption:**`, `**Evidence:**` (where it comes from), `**Revisit when:**`. |
| Findings | `FINDINGS.md` (repo root) | assignment brief, Part A | Facts about one defect only: no alternatives, no history. One `### <Short title>` entry per defect, with these bullets in this order (the format in `docs/problem_statement.md`): `Symptom` (what a user sees), `Root cause` (what is actually wrong, with file and line), `Fix` (what changed, in one or two lines; if a real choice was involved, end with `(see D-NNN)` and keep the options in `DECISIONS.md`), `Verified by` (test name, or manual steps). Optional bullets after those: `Existing data` (what to do about documents already in the database) and `Test changes` (an existing test that was changed or deleted, and why). |
| API collection | `api-collection/` | assignment brief, Part C | Postman or Bruno collection covering every endpoint, including failure cases. |
| README | `README.md` (repo root), `backend/README.md`, `frontend/README.md` | assignment email (root only) | The root README is the assignment brief with its setup parts kept current; the two folder READMEs describe each app's scripts, layout and notes. Update them in the same commit whenever setup, scripts or layout change. |

## Conventions
- **Contracts:** `shared/` is a package, `clinicslot-shared` (Zod, the `zod/mini` build), that both apps depend on (`"clinicslot-shared": "file:../shared"`) and import by name, never by a relative path: `import { bookBody, check } from 'clinicslot-shared'`. It has one file per entity (`common`, `auth`, `users`, `doctors`, `appointments`) behind `index.ts`; those files import each other by the package name too (`clinicslot-shared/common`), through the `exports` map in `shared/package.json`. It holds the request schemas and the limits both apps use. A route checks its body or query with `parse(schema, req.body)` from `backend/src/validation.ts` (a bad one is a 400 `VALIDATION`), then calls one service with the typed result; the Angular app checks with `check(schema, value)` before it sends. Shape goes in the contract; rules that depend on data (window, hours, limit, overlap) stay in the service. `shared/` has its own `npm install`, which each app's `postinstall` runs. A new endpoint gets its schema in the file of its entity.
- **Backend layers:** `routes/<entity>.ts` stays thin (path, middleware, `asyncHandler`, `parse`, one service call). Rules, validation and data access go in `services/<entity>.ts`; a service that grows is split by responsibility, as the appointment one is: `booking-rules.ts` (the rules, no database), `booking.ts` (the guarded write), `appointments.ts` (the use cases), with `notifications.ts` and `promotion.ts` for what happens in the same transaction (D-029). Mongoose models are `models/<Entity>.ts` (PascalCase). Imports use explicit `.ts` extensions, because Node runs the files directly. Models, routers and `config` are default exports, and everything else is a named export.
- **Backend TypeScript:** `strict` is on and `npx tsc --noEmit` must show 0 errors. Use only syntax that can be erased (no enums, namespaces or parameter properties), `import type` for types, and `declare` for class fields that are only assigned in the constructor. Avoid type assertions; when one is needed, say why in a comment. `src/express.d.ts` types `req.user` as always present, so a route that reads it must sit behind `authenticate`. Tests stay plain JavaScript. ESLint (part of `npm run check`) enforces no `any`, `import type` for types, and `===`.
- **Errors:** services throw `HttpError(status, code, message)` from `errors.ts`. The global handler returns `{ "error": { "code", "message" } }`. Never change this shape and never send other error bodies.
- **Environment:** in `backend/src`, only `config.ts` reads `process.env`. Node loads `backend/.env` itself (`process.loadEnvFile()`; there is no `dotenv`), and values already in the real environment win over the file. The server refuses to start without `JWT_SECRET` (except under `NODE_ENV=test`), and in production it refuses the `change-me` placeholder from `.env.example`.
- **Backend tests:** Vitest + Supertest in `backend/tests/<area>.test.js` (`describe`, `test` and `expect` are globals; files run one at a time because they share one database; see `backend/vitest.config.mjs`), using `tests/helpers.js` (`reset()` seeds fresh users and a doctor before each test; real MongoDB).
- **Frontend tests:** `*.spec.ts` next to the file they test, using Vitest with TestBed (`describe`, `it` and `expect` are globals; the DOM comes from jsdom). Run once with `npx ng test --watch=false`.
- **Frontend:** follow the `coding-rules` skill (`references/frontend.md`); where it differs, this file wins (D-020, D-021).
  - **Pages** are `frontend/src/app/pages/<name>/`: a smart `<name>.component.ts` (standalone, `templateUrl` (the template is a `<name>.component.html` file next to it, never an inline `template:`), `@if` / `@for`, `ChangeDetectionStrategy.OnPush` on every component, the lint rule enforces it) that injects the page's store, plus presentational components that only use `input()` and `output()`. Shared pieces are in `ui/`.
  - **Stores** are `<name>.store.ts`, an `@Injectable()` the page provides: private `#signals` exposed read-only, and mutations return `Promise<boolean>`. The one exception is `core/notifications.store.ts` (the header bell): provided in root, it follows `auth.user()` and resets when the session changes (D-025).
  - **HTTP** calls live only in `core/api.service.ts` (Promises; RxJS only for real streams: the doctor search, the latest-wins free times, the poll).
  - **Errors:** error text and `isTemporary` come from `core/error-message.ts`. A temporary failure shows a Retry button, a permanent one only the message.
  - **Forms** are reactive (`NonNullableFormBuilder`).
  - **Styles** are Tailwind classes, with the theme tokens and the few `@utility` classes in `src/styles.css`; no component `styles:` and no `::ng-deep`.
  - **Session state** lives in `core/auth.service.ts`. ESLint (typescript-eslint and angular-eslint TypeScript rules, part of `npm run check`) enforces no `any`, `import type` for types and OnPush.
- **Dates and times:** the API takes clinic-local (Asia/Kolkata) `date` as `YYYY-MM-DD` and `time` as `HH:mm`. Convert only through `backend/src/services/time.ts` (backend) and `frontend/src/app/core/format-time.ts` (profile time zone on screen); a test that depends on the server's zone sets `process.env.TZ` itself and restores it. The booking screen shows clinic time; everywhere else show the user's profile timezone.
- **Stable surface (the README that came with the task says reviewers depend on it):** `createApp()` in `src/app.js` and `connect(url)` and `disconnect()` in `src/db.js` (one-line re-exports of `app.ts` and `db.ts`, as are `models/*.js` and `services/time.js`; `tests/stable-surface.test.js` guards them, see D-017), the names and existing fields of `User`, `Doctor` and `Appointment`, the variables in `.env.example`, existing endpoints, and the error format. Adding fields, models and files is fine.

## Definition of Done
1. The check commands pass for every app the change touched.
2. Every acceptance criterion links to a passing test or a screenshot.
3. The diff was reviewed, and the developer passed the explain-back quiz.

## Judgment rules (lint can't enforce these)
- Every route declares who may call it: `authenticate`, `requireRole(...)`, or a `// public` comment.
- The server owns `patient` (for patient bookings), `createdBy`, `status`, `role`, ids and timestamps. Never copy a request body onto a document.
- Ownership and role checks happen in the service, scoped by the acting user, never by an id the client sent. Return 404 for another patient's appointment.
- Never return a raw user document: no `passwordHash`. This is enforced in `backend/src/models/User.ts` (`select: false`, and the hash is stripped when a user is turned into JSON); only login selects it, to check the password. A visit `reason` goes only to its patient and staff, and an appointment can be opened only by its patient or by staff (404 for anyone else).
- Contested writes (booking, reschedule, waitlist promotion) must be atomic. Never read, check in JavaScript, then write. A transaction alone is not enough: two transactions that insert different documents never conflict. Use the unique index on booked `(doctor, startsAt)` for slots and writes to shared documents (the patient's and the doctor's records) so bookings for one patient or one doctor queue up, as `writeBooking` and `bookSlot` in `services/booking.ts` do (D-018); new booking paths reuse them.
- Don't assume existing tests are right. Check each against the business rules before relying on it.
- Tests must not depend on the machine's timezone or on today's date.
- The app is zoneless: anything shown in a template that changes after async work (HTTP, timers, the router) must be a signal. Every component is OnPush, so a value that changes must be a signal (or a form control, which marks its own view); a plain field would never refresh.

## Invariants (must never break; each should have a test)
Rules 1 to 8 are the business rules from `docs/problem_statement.md`, with the same numbers. Where the code disagrees with them, the code is wrong.
1. **Roles.** There are three roles (patient, receptionist, admin). Receptionists and admins are staff.
2. **Working hours and slots.** Appointments start on the doctor's slot grid (for example 09:00–17:00 with 30-minute slots: 09:00, 09:30 and so on, up to 16:30).
3. **Clinic time in, profile time out.** API dates and times are clinic time (Asia/Kolkata). The booking screen shows clinic time; everywhere else times show in the user's profile timezone.
4. **Back-to-back appointments are allowed.** An appointment ending at 11:00 and another starting at 11:00 with the same doctor do not conflict.
5. **Upcoming appointment limit.** A patient holds at most 3 upcoming appointments, however they were booked (directly, by staff, by reschedule or by waitlist promotion). Upcoming means booked and not started yet; cancelled and past appointments don't count.
6. **Booking window.** Patients can book up to 30 days ahead. Staff have no limit.
7. **Privacy.** Patients see and manage only their own appointments; staff see and manage all of them. A visit reason is private to the patient and clinic staff.
8. **No double booking, ever.** A doctor never ends up with two booked appointments at the same time, even if two people book at the same moment.

Added by Part B:
9. A failed reschedule leaves the original appointment unchanged. The patient never loses their slot.
10. A freed slot goes to the earliest waitlist entry for that doctor and date whose patient can still take it without breaking any rule above.

# AGENTS.md — ClinicSlot

ClinicSlot is the appointment system for a small outpatient clinic. Patients book time with a doctor; the front desk (receptionists, admins) books on their behalf and manages the day. We took over an app that "goes wrong sometimes": first stabilise it, then add reschedule, waitlist and notifications.

## Stack & commands

| App | Stack | Dev | Check (must pass before a task is done) | Production build |
|---|---|---|---|---|
| `backend/` | Node 22.18+ (the email asks for 22.22+), TypeScript 6 with ES modules (Node runs the `.ts` files directly and `tsc --noEmit` only type-checks, see D-014), Express 5.3, Mongoose 9.13, Vitest + Supertest, MongoDB 7 replica set | `npm run dev` (port 4000) | `npm run check` (lint, then the type check, then the tests) | none |
| `frontend/` | Angular 22.3 (standalone, zoneless), RxJS 7.8, Vitest + jsdom via `ng test` | `npm start` (port 4200) | `npm run check` (lint, then the tests, then the production build) | `npm run build` |

Setup: `docker compose up -d` (MongoDB as replica set `rs0`), `cp backend/.env.example backend/.env`, `npm run seed` in `backend/`. Backend tests need MongoDB running and use the separate `clinicslot_test` database. In both apps `npm run check` runs lint first.

**Contracts live in:** the assignment brief `docs/problem_statement.md` (fixed API shapes, business rules, error format) and the API collection in `api-collection/`. There is no `shared/` folder. Update the contract before any implementation.

## How we work
- One agent session per slice. Use `/new-task <task>` for every feature and `/bug-fix <defect>` for every defect. `/check-milestone` closes a milestone. `/commit-message` suggests the commit message; the developer runs it.
- For Angular/Express patterns, use the `coding-rules` skill. This file holds the rules and wins on conflict. (Where they differ, this file wins, and versions follow `package.json`. The stack now matches the skill's assumptions: Angular 22 without zone.js (see D-011), Express 5 and Vitest. The skill's controllers, Zod validation and `{ success, data }` response envelope are not used here; see Conventions.)
- Tasks, decisions and other workflow files live where `## Project files` says. One file per purpose.
- **Never tick a box without linked evidence:** a passing test, a screenshot, or command output.
- Anything out of scope goes in the ROADMAP backlog. Don't fix it in the current slice.
- New code follows the conventions below and mirrors the nearest existing example of the same kind.
- **Branch:** all work happens on `submission/jaymin`. Never commit to `main`. Commit as you go and never squash: reviewers read the history.
- **Test first:** for every bug, the commit with the failing test comes before the commit with the fix.
- Every change to the base (these rules, the skills, the stack) gets an entry in `DECISIONS.md`.

## Project files
One file per purpose. Skills read these paths; never create a second file for the same purpose.

| Purpose | File | Required by | Format |
|---|---|---|---|
| Tasks, backlog, retros | `docs/ROADMAP.md` | workflow | template |
| Decisions | `DECISIONS.md` (repo root) | assignment brief, Part C | Important decisions and trade-offs, what we would do with more time, and a short note on how AI tools were used. Entries use the `D-NNN Title (date)` shape: Options, Chose, Rejected, Consequence / revisit when. Also record every assumption or judgement call. |
| Findings | `FINDINGS.md` (repo root) | assignment brief, Part A | One `### <title>` entry per bug, with these bullets in this order: `What it is`, `Where` (file:line), `Impact`, `How I found it`, `How I fixed it`. Optional bullets after those: `Verified by` (test file › test name), `Existing data`, `Test changes`. |
| API collection | `api-collection/` | assignment brief, Part C | Postman or Bruno collection covering every endpoint, including failure cases. |
| README | `README.md` (repo root), `backend/README.md`, `frontend/README.md` | assignment email (root only) | The root README is the assignment brief with its setup parts kept current; the two folder READMEs describe each app's scripts, layout and notes. Update them in the same commit whenever setup, scripts or layout change. |

## Conventions
- **Backend layers:** `routes/<entity>.ts` stays thin (path, middleware, `asyncHandler`, one service call). Rules, validation and data access go in `services/<entity>.ts`. Mongoose models are `models/<Entity>.ts` (PascalCase). Imports use explicit `.ts` extensions, because Node runs the files directly. Models, routers and `config` are default exports, and everything else is a named export.
- **Backend TypeScript:** `strict` is on and `npx tsc --noEmit` must show 0 errors. Use only syntax that can be erased (no enums, namespaces or parameter properties), `import type` for types, and `declare` for class fields that are only assigned in the constructor. Avoid type assertions; when one is needed, say why in a comment. `src/express.d.ts` types `req.user` as always present, so a route that reads it must sit behind `authenticate`. Tests stay plain JavaScript. ESLint (part of `npm run check`) enforces no `any`, `import type` for types, and `===`.
- **Errors:** services throw `HttpError(status, code, message)` from `errors.ts`. The global handler returns `{ "error": { "code", "message" } }`. Never change this shape and never send other error bodies.
- **Environment:** in `backend/src`, only `config.ts` reads `process.env`. Node loads `backend/.env` itself (`process.loadEnvFile()`; there is no `dotenv`), and values already in the real environment win over the file. The server refuses to start without `JWT_SECRET` (except under `NODE_ENV=test`), and in production it refuses the `change-me` placeholder from `.env.example`.
- **Backend tests:** Vitest + Supertest in `backend/tests/<area>.test.js` (`describe`, `test` and `expect` are globals; files run one at a time because they share one database; see `backend/vitest.config.mjs`), using `tests/helpers.js` (`reset()` seeds fresh users and a doctor before each test; real MongoDB).
- **Frontend tests:** `*.spec.ts` next to the file they test, using Vitest with TestBed (`describe`, `it` and `expect` are globals; the DOM comes from jsdom). Run once with `npx ng test --watch=false`.
- **Frontend:** pages are `frontend/src/app/pages/<name>/<name>.component.ts` (standalone, inline template, signals, `@if` / `@for`, and `changeDetection: ChangeDetectionStrategy.Eager` as set by the Angular 22 migration; see D-006). HTTP calls live only in `core/api.service.ts`. Error text comes from `core/error-message.ts`. Session state lives in `core/auth.service.ts`. ESLint (typescript-eslint and angular-eslint TypeScript rules, part of `npm run check`) enforces no `any` and `import type` for types. The rule that asks for OnPush is off on purpose (D-006, D-017).
- **Dates and times:** the API takes clinic-local (Asia/Kolkata) `date` as `YYYY-MM-DD` and `time` as `HH:mm`. Convert only through `backend/src/services/time.ts`. The booking screen shows clinic time; everywhere else show the user's profile timezone.
- **Stable surface (the brief says reviewers depend on it):** `createApp()` in `src/app.ts` and `connect(url)` and `disconnect()` in `src/db.ts` (they were `app.js` and `db.js`; Vitest imports of `../src/app.js` still resolve, but plain Node's `require('./src/app.js')` no longer finds the file, see D-014), the names and existing fields of `User`, `Doctor` and `Appointment`, the variables in `.env.example`, existing endpoints, and the error format. Adding fields, models and files is fine.

## Definition of Done
1. The check commands pass for every app the change touched.
2. Every acceptance criterion links to a passing test or a screenshot.
3. The diff was reviewed, and the developer passed the explain-back quiz.

## Judgment rules (lint can't enforce these)
- Every route declares who may call it: `authenticate`, `requireRole(...)`, or a `// public` comment.
- The server owns `patient` (for patient bookings), `createdBy`, `status`, `role`, ids and timestamps. Never copy a request body onto a document.
- Ownership and role checks happen in the service, scoped by the acting user, never by an id the client sent. Return 404 for another patient's appointment.
- Responses are built explicitly. Never return a raw user document: no `passwordHash`, and a visit `reason` goes only to its patient and staff.
- Contested writes (booking, reschedule, waitlist promotion) must be atomic: one guarded write or a transaction (the replica set supports transactions). Never read, check in JavaScript, then write.
- Don't assume existing tests are right. Check each against the business rules before relying on it.
- Tests must not depend on the machine's timezone or on today's date.
- The app is zoneless: anything shown in a template that changes after async work (HTTP, timers, the router) must be a signal. A plain field may only change from a user event, through `ngModel`.

## Invariants (must never break; each should have a test)
1. There are three roles (patient, receptionist, admin). Receptionists and admins are staff.
2. Appointments start on the doctor's slot grid (for example 09:00–17:00 with 30-minute slots: 09:00, 09:30 … 16:30).
3. API dates and times are clinic local time (Asia/Kolkata). The booking screen shows clinic time; elsewhere times show in the user's profile timezone.
4. A doctor never has two booked appointments at the same time. Back-to-back is fine.
5. A patient holds at most 3 upcoming booked appointments, however they were booked (directly, by staff, by reschedule or by waitlist promotion).
6. Patients can book up to 30 days ahead. Staff have no limit.
7. Patients see and manage only their own appointments. Staff see and manage all of them.
8. A visit reason is private to the patient and clinic staff.
9. A failed reschedule leaves the original appointment unchanged. The patient never loses their slot.
10. A freed slot goes to the earliest waitlist entry for that doctor and date whose patient can still take it without breaking any rule above.

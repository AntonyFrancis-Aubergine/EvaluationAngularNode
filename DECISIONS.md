# Decisions

The assignment requires this file at the repo root. It records the important decisions and
trade-offs, what we would do with more time, and a short note on how AI tools were used.
Add an entry whenever real options were weighed or an assumption was made. Keep each entry to
5–10 lines. Newest at the bottom.

<!--
### D-001 Title (YYYY-MM-DD)
**Options:** A · B · C
**Chose:** B — the main reason.
**Rejected:** A because … ; C because …
**Consequence / revisit when:** …
-->

### D-001 Milestone order: stabilise, reschedule, notifications, waitlist (2026-11-28)
**Options:** build features first · stabilise first · notifications after waitlist
**Chose:** stabilise first, then reschedule, notifications, waitlist, write-up — reschedule and the waitlist must obey the booking rules, which are currently buggy, and a waitlist promotion creates a notification.
**Rejected:** features first, because new code would sit on broken rules; waitlist before notifications, because it would need a throwaway notification stub.
**Consequence / revisit when:** time runs short; M5 (collection and write-up) is the first thing to start early.

### D-002 Workflow rules live in AGENTS.md; the personal skills are the base (2026-11-28)
**Options:** edit the `coding-rules` skill to match this project now · record this project's stack in `AGENTS.md` and fix the skill later
**Chose:** record the stack and conventions in `AGENTS.md` (Express 4, CommonJS, Jest, Angular 19, Karma, the `{ error }` shape) because the skills say `AGENTS.md` wins on conflict; the `coding-rules` skill (written for Angular 22 and Express 5) will be updated separately, and each such change is logged here.
**Rejected:** editing the skill first, because the project files had to exist before we knew what the skill should say.
**Consequence / revisit when:** the `coding-rules` skill is updated; then drop the version warning in `AGENTS.md`.

### A-001 Target stack: the brief says Angular 22 / Express 5 / Mongoose 9 (2026-11-28)
**Assumption:** the stack to deliver is Angular 22, Express 5 and Mongoose 9, as `docs/problem_statement.md` states. The repo shipped on Angular 19.2, Express 4.21 and Mongoose 8.9.
**Evidence:** `docs/problem_statement.md` line 12 names Angular 22, Express 5 and Mongoose 9. The README says "Angular 19", so the two documents disagree. The assignment email asks for Node 22.22+ or 24.15+, which matches Angular 22's minimum Node version.
**Consequence / revisit when:** the migration is done before any bug fix or feature. If the reviewers confirm the repo's own versions were intended, the migration commits can be dropped; the `baseline-original` tag marks where to return to.

### D-003 Migrate the stack before fixing anything (2026-11-28)
**Options:** fix bugs on the current stack · migrate first, then fix · migrate after Part A and B
**Chose:** migrate first, from a tagged baseline (`baseline-original`, the original commit), in small steps that keep behaviour the same, with the tests green after each step — the brief names the newer stack, and bug tests and fixes should be written once, on the final tooling.
**Rejected:** fixing first, because every test written for a bug would be ported to new tooling later; migrating last, because it could break fixed behaviour close to the deadline.
**Consequence / revisit when:** no behaviour changes in this phase. Any defect noticed along the way goes to the ROADMAP backlog. If the migration takes more time than the 48-hour window allows, stop and fix bugs on whatever stack is working.

### D-004 Upgrade one major version at a time, with only the required migrations (2026-11-28)
**Options:** jump straight to the latest version · one major at a time with `ng update` · rewrite on a fresh project
**Chose:** one major at a time (Angular 19 to 20 to 21 to 22, then Express 4 to 5, then Mongoose 8 to 9), each as its own commit with a green build or tests — each `ng update` runs the migrations for that version, and a failure points at one version.
**Rejected:** jumping straight to the latest, because `ng update` supports one major at a time; a rewrite, because it would not preserve behaviour and cannot be reviewed as a diff.
**Consequence / revisit when:** the optional migrations (new application builder, control-flow syntax, router signal) are skipped because nothing breaks without them and they rewrite code. The Angular 20 step only added generator defaults to `angular.json` (keeping the existing `.component` and `.service` file naming). Revisit if a later step needs the optional builder migration.

### D-005 Keep zone.js; do not go zoneless (2026-11-28) — superseded by D-011
**Options:** keep zone.js · move to zoneless change detection
**Chose:** keep zone.js (0.15.1; Angular 22 accepts 0.15 or 0.16) — zoneless is a separate migration with no benefit for this brief.
**Rejected:** zoneless, because it changes how change detection works across the app, which is a behaviour risk during a migration that must preserve behaviour.
**Consequence / revisit when:** `provideZoneChangeDetection` stays in `app.config.ts` and `zone.js` stays in the build and test polyfills. Revisit right after the Karma to Vitest step (step 3), so a TestBed test can prove the change. Going zoneless needs three small edits (`app.config.ts`, the polyfills in `angular.json`, and the `zone.js` dependency), and a new entry that replaces this one.

### D-006 Accept the Angular 22 migrations that keep pre-22 behaviour (2026-11-28)
**Options:** accept the migrations' opt-outs (`ChangeDetectionStrategy.Eager` on every component, `withXhr()` on `provideHttpClient`) · adopt Angular 22's new defaults and fix what breaks · remove the opt-outs by hand
**Chose:** accept them — the migration notes say they retain pre-v22 behaviour, and this task must not change behaviour. It also set `typescript` to 6.0.3, suppressed two new template diagnostics in `tsconfig.app.json` and `tsconfig.spec.json`, and added `istanbul-lib-instrument` for Karma coverage.
**Rejected:** adopting the new defaults, because that changes change detection and the HTTP backend for the whole app, which is a behaviour change with no frontend tests to catch it; removing the opt-outs by hand, for the same reason.
**Consequence / revisit when:** the 4 components and `app.config.ts` carry these lines on purpose. `istanbul-lib-instrument` is only needed for Karma, so it goes away with the Karma to Vitest step. Revisit the opt-outs after the fixes and features, if time allows.

### D-007 Keep `asyncHandler` after the Express 5 upgrade (2026-11-28)
**Options:** keep `asyncHandler` on every route · remove it, since Express 5 forwards rejected promises itself
**Chose:** keep it — it is harmless on Express 5, and removing it touches every route file, which is a refactor and not a migration step.
**Rejected:** removing it now, because this task must not change code that works; it can be done later with its own test run.
**Consequence / revisit when:** Express 5 upgrade needed no code changes. I sent 25 requests through the real app on both Express 4 and Express 5 (health, auth, doctors, availability, booking, listing with filters, edit, cancel, plus failures: no body, malformed JSON, bad ids, repeated query keys). Every status and response shape was identical. Revisit `asyncHandler` after the fixes and features.

### D-008 Mongoose 9: run Jest with `--experimental-vm-modules` (2026-11-28) — removed by D-012
**Options:** add `runtimeAdapters: { os }` to the client options in `db.js` · run Jest with `node --experimental-vm-modules` · do the Vitest step before this upgrade
**Chose:** the Jest flag in the `test` script — after the upgrade all 14 tests failed with "Missing required sub-document 'driver' in the client metadata document". The MongoDB driver 7.9 loads its `os` adapter with a dynamic `import()`, which Jest refuses without that flag; the driver hides the error and sends empty metadata, and the server rejects it. The flag changes no source file and no test.
**Rejected:** the `db.js` option, because it changes production code to suit a test tool that is being replaced; doing Vitest first, because it breaks the agreed order.
**Consequence / revisit when:** `npm test` prints an experimental-warning, and `npx jest` on its own can no longer connect, so always use `npm test`. The flag goes away with the Jest to Vitest step. One visible change from the upgrade: for an over-long value, Mongoose 9's validation message shortens the echoed value (`` `xxxx...`, length 101``); status and error code are unchanged.

### D-009 Keep MongoDB with the replica set (2026-11-28)
**Options:** keep MongoDB as a replica set · move to a relational database · add a second store next to MongoDB
**Chose:** keep MongoDB — transactions are required (booking, reschedule and waitlist promotion must succeed or fail together), and the replica set provides them. A transaction on Mongoose 9 was checked and works.
**Rejected:** a relational database or a second store, because nothing in the brief needs one and it would mean rewriting every model and query.
**Consequence / revisit when:** I would change the database, or add a second store, only if a requirement strongly demanded it, for example relational reporting. Checked against the local MongoDB 9.0.8; the `docker-compose.yml` pins `mongo:7`, which was not run here (Docker is not installed on this machine).

### D-010 Frontend tests: Vitest with TestBed, instead of Karma (2026-11-28)
**Options:** keep Karma and Jasmine · move to Vitest with Angular's unit-test builder, keeping TestBed · another runner such as Jest
**Chose:** Vitest with `@angular/build:unit-test` and TestBed, with jsdom as the DOM — Karma is deprecated and Angular's tooling is moving to Vitest. Because of limited time I chose not to go deep into writing tests with a new library. Instead I read tests written in Vitest with TestBed, which I can understand and explain faster. I cannot yet write them from scratch, and I say so honestly.
**Rejected:** staying on Karma, because it is deprecated; Jest, because Angular's own builder supports Vitest and keeps TestBed unchanged.
**Consequence / revisit when:** the project had no frontend specs, so there was nothing to port. I added one small TestBed spec (`app.component.spec.ts`, 2 tests) only to prove the runner, TestBed and zone.js work, and checked that it fails when an assertion is wrong. The step also needed the optional `@angular/build` builder migration that `D-004` said to revisit, jsdom as the DOM (the builder asks for jsdom or happy-dom), and removing Karma, Jasmine and `istanbul-lib-instrument`. Revisit browser-based tests only if a test needs a real browser.

### D-011 Go zoneless, right after the Vitest step (2026-11-28)
**Options:** stay on zone.js · go zoneless now, with tests in place · go zoneless at the end
**Chose:** zoneless now — the code was already written for it: everything that changes after HTTP, timer or router work is a signal, and the plain fields (`date`, `reason`, `patientId`, `cancelReason`) only change from user events through `ngModel`. Three small edits: `provideZonelessChangeDetection()` in `app.config.ts`, the zone.js polyfills removed from `angular.json` (build and testing), and the `zone.js` dependency removed. This replaces `D-005`, which was written for the version upgrades and decided to revisit zoneless right after step 3.
**Rejected:** staying on zone.js, because the code already fits zoneless and it removes a dependency and a polyfill (the initial bundle went from 322 kB to 284 kB); waiting until the end, because every fix and feature would then be built on one change-detection model and moved to another.
**Consequence / revisit when:** anything shown in a template that changes after async work must be a signal (rule added to `AGENTS.md`). Two specs back this: `app.config.spec.ts` uses the real app providers and fails with zone.js (checked before the change), and `appointments.component.spec.ts` types a cancel reason through `ngModel` and checks it is sent (checked: it fails if the reason is not typed). Both were written by Claude Code and reviewed by me. A real-browser click-through is still the final check. Revisit if a library that needs zone.js is added.

### D-012 Backend tests: Vitest with Supertest, ported 1:1 (2026-11-28)
**Options:** keep Jest · move to Vitest with Supertest and leave the test files exactly as they are · move to Vitest and edit the tests while porting
**Chose:** Vitest with Supertest, test files untouched. Because of limited time, I chose not to go deep into writing tests with a new library. Instead I read tests written in Vitest with Supertest, which I can understand and explain faster. I cannot yet write them from scratch, and I say so honestly. Vitest is also ESM-first, which the next step needs, and it is the same runner as the frontend.
**Rejected:** editing the tests while porting, because existing tests may encode bugs I must find in Part A, and every edit is a chance to change an assertion by accident.
**Consequence / revisit when:** zero lines changed under `backend/tests` and `backend/src`. The 14 tests keep the same names and all pass, as they did on Jest. Settings moved one for one into `backend/vitest.config.mjs`: `--runInBand` became `fileParallelism: false` (the files share one MongoDB database), the 20-second timeout applies to tests and hooks, and `globals: true` means no imports were added. The runner reports failures: with the patient limit changed from 3 to 4 in the source, "a patient can hold at most 3 upcoming appointments" failed (`expected 201 to be 400`), and I restored it. This removes the `--experimental-vm-modules` flag from `D-008`: Vitest runs real ES modules, so the MongoDB driver's dynamic import works. Jest and its 255 packages are gone. The tests still use `require`; they work under Vitest as they are, and step 5 (ES modules) is where their imports change. Tests that assert a wrong rule, such as the back-to-back one (ROADMAP bug 1), are kept as they are until the bug is fixed.

### D-013 Backend to ES modules, with mechanical edits only (2026-11-28)
**Options:** stay on CommonJS · convert to ES modules with mechanical edits only · convert and tidy the code at the same time
**Chose:** ES modules, mechanical edits only — it is tooling-driven: Vitest is ESM-first, and Express 5 and Mongoose 9 point the same way. It was done as a mechanical, reviewable change, not a rewrite, and not to suit a skill. `"type": "module"` in `package.json`, every `require` became an `import` with an explicit `.js` extension, and `module.exports` became `export`. 22 files, 52 replacements, each checked to match exactly once.
**Rejected:** tidying while converting, because a diff that mixes both cannot be reviewed as "nothing changed".
**Consequence / revisit when:** what stayed the same: the models still carry `STATUSES` and `ROLES` as properties, and call sites such as `db.connect()` and `service.createAppointment()` are untouched (namespace imports). The only structural move is in `app.js`, where the four router `require` calls inside `createApp()` became imports at the top. No `__dirname` was in use. In the tests, 13 import and export lines changed and no assertion did; all 14 still pass. Reviewers' tooling: `require('./src/app.js')` still works on Node 22.12 or newer (the email asks for 22.22+), checked for `createApp`, `connect` and `disconnect`, as long as no top-level `await` is added. `server.js` ran for real and answered requests, and `seed.js` ran against a throwaway database that I then dropped. Revisit if a top-level `await` is ever needed.

### D-014 Backend to TypeScript, one layer at a time, types only (2026-11-28)
**Options:** stay on JavaScript · convert one layer at a time with types only · convert everything in one commit. And for how it runs: Node runs the `.ts` files directly · `tsx` · compile with `tsc` into `dist/`.
**Chose:** TypeScript, one layer at a time (models, services, middleware, routes, then the entry files), types only — tooling-driven: typed API contracts, and Express 5 and Mongoose 9 ship types. It is done as mechanical, reviewable commits, not a rewrite, and not to suit a skill. Node runs the `.ts` files directly (type stripping), and `tsc --noEmit` only checks types: no build step, no new dependency, and `npm run dev`, `seed` and `start` stay one-liners. Imports of converted files use the `.ts` extension. `erasableSyntaxOnly` and `verbatimModuleSyntax` are on. `strict: true` is on from the start, with `allowJs` and `checkJs` off, so a file becomes strictly checked the moment it is renamed to `.ts`. TypeScript 6.0.3, the same version as the frontend.
**Rejected:** `tsx`, because it adds a dependency for the same result; a `dist/` build, because it adds a build step and makes `npm run dev` two processes; one big commit, because it cannot be reviewed.
**Consequence / revisit when:** needs Node 22.18 or newer (the email asks for 22.22+; checked on Node 26.13). Tests stay `.js` and are not type-checked; Vitest resolves `../src/x.js` to `x.ts`. Group 1 (the three models) is done: schema fields and options are unchanged, `ROLES` and `STATUSES` are `as const` (the same runtime arrays) and are still attached as `User.ROLES` and `Appointment.STATUSES`, now typed. Checked: `tsc` shows 0 errors and fails on real mistakes (tried with a throwaway file), all 14 tests pass, the real server answers (health 200, login 200, wrong password 401), and `seed.js` ran against a throwaway database. By my choice, `app` and `db` are converted too, although the brief says to keep `src/app.js` and `src/db.js` stable: Vitest imports of `../src/app.js` still resolve (probed), but plain Node `require('./src/app.js')` will no longer find the file, only `./src/app.ts`. If reviewers' tooling needs the old path, a one-line `src/app.js` that re-exports from `app.ts` would restore it. Revisit when `app` and `db` are converted.

Group 2 (the three services) is done the same way. The runtime code is identical to the old JavaScript: I erased the types with Node's own stripper and compared the result with the old files, ignoring comments, whitespace and the parentheses a cast leaves behind, and that comparison fails if even one operator is changed. Request bodies and query values are typed `unknown` and keep their runtime checks. The only four type assertions are: `(query.date || todayInClinic()) as string` in `availability.ts`; `Appointment.STATUSES as readonly string[]` and `query.status as AppointmentStatus` in `listAppointments`; and `as unknown as ListedAppointment[]` on the lean query result, because that function replaces the doctor and patient ids with documents in place (the N+1 and `passwordHash` item in the ROADMAP backlog), so the type describes the end state. The proper fix for that belongs to the bug fix, not to this task.

Group 3 (the two middleware files) is done the same way, with `@types/express` and `@types/jsonwebtoken` added (pinned exactly), and the same erase-and-compare check showing identical runtime code. One assertion: `jwt.verify(...) as jwt.JwtPayload`, because `verify` is typed as `string | JwtPayload` and the tokens signed in `signToken` always carry an object. One typing choice to know about: `req.user` is declared in `src/express.d.ts` (types only, Node never loads it) as always present, because every route that reads it sits behind `authenticate`. That means tsc cannot catch a public route that reads `req.user`; the alternative, an optional `req.user`, would need a `!` at every read. The error handler's `err` parameter is typed `Error & { type?: string }`, because body-parser errors carry a `type`.

Group 4 (the four routers) is done the same way, and the same erase-and-compare check shows identical runtime code. One change to my own order: `errors.js` was converted in this group too, because every handler is wrapped in `asyncHandler`; while that stayed untyped, `req` and `res` inside all handlers would have been `any` and the `req.user` type would not have reached them. In `HttpError` the two fields are `declare` fields, which are erased completely, so no class field is added at runtime. `asyncHandler` takes the route's parameter type as a type parameter (default `Request['params']`), and the three `/:id` routes say `asyncHandler<{ id: string }>`, because Express 5's types make `req.params.id` a `string | string[]` (wildcard routes can produce arrays). That is a declaration, not a cast. The one assertion in this group: `new RegExp(q as string, 'i')` in the doctor search, because the query value is typed as text, a list or an object; checking it is the doctor-search item in the ROADMAP backlog.

Group 5 (`app`, `config`, `db`, `seed`, `server`) finishes the conversion; with `@types/cors` added, none of the five needed a single annotation, because the types are inferred. `allowJs` and `checkJs` are removed from `tsconfig.json` since `src/` is now all TypeScript. The `start`, `dev` and `seed` scripts and `main` now point at the `.ts` files. Whole-step check: I erased the types from all 18 TypeScript files in `src/` and compared them with the JavaScript from before step 6 (commit `06b0613`), and the runtime code is identical in every one (16,324 characters compared; `src/express.d.ts` has no runtime code). Across the whole backend there are six type assertions: the four in the services, the `jwt.verify` one, and the doctor-search `RegExp` one. `npm start`, `npm run dev` and `npm run seed` were each run for real (the seed against a throwaway database, dropped afterwards). What reviewers will see: `require('./src/app.ts')` works, `require('./src/app.js')` fails because that file no longer exists, and `.js` tests importing `../src/app.js` still work under Vitest. If their tooling needs the old paths, a one-line `src/app.js` and `src/db.js` re-exporting from the `.ts` files would restore them. The README still says Node 20+ and Angular 19; it is on the M5 list.

### D-015 `npm run check` in each app, without a linter (2026-11-28)
**Options:** `check` runs the type check, the tests and the build, with no lint step · add ESLint with its recommended rules now · wait and add `check` together with lint in M1-T0
**Chose:** the first. Backend: `tsc --noEmit && vitest run`. Frontend: `ng test --watch=false && ng build`. The step says to add `check` and not to add new rules, and neither app has a linter, so a lint step would mean a new tool and a new rule set. `tsc` and the Angular compiler already catch type errors, and the linter stays in M1-T0.
**Rejected:** adding ESLint now, because it brings new rules and possibly code changes, which this task must not do; waiting, because there would be no single command to run before a commit.
**Consequence / revisit when:** I checked that `check` fails at every stage and passes again after each temporary break was undone. Backend: a type error stops it at `tsc` with exit code 2, before any test runs; changing the patient limit from 3 to 4 fails a test with exit code 1. Frontend: emptying the cancel reason fails the page spec with exit code 1; a type error added to `models.ts` fails the production build with exit code 1. One finding: changing the "cannot reach the server" message did not fail `check`, because no frontend spec covers it (there are only 4 specs, in 3 files). `check` is only as strong as the tests behind it. Revisit when M1-T0 adds the linter, and when the bug fixes add their tests. The README files were updated in the same change, as `AGENTS.md` requires.

## With more time
To be filled in at the end of the work.

## How AI tools were used
I use Claude Code, together with a personal set of workflow skills (`start-project`, `new-task`, `bug-fix`, `check-milestone`, `commit-message`), throughout this project.

- **Stack migration:** the steps were planned and executed with Claude Code. It proposed each step and ran the commands, and I reviewed every diff and approved each step before the next one started.
- **Process:** work stops at approval gates, and tests are written before fixes and committed separately.
- **Tests:** the backend tests are the original ones; only the runner changed. The frontend specs (`app.component.spec.ts`, `app.config.spec.ts`, `appointments.component.spec.ts`) were written by Claude Code. I read and review them; I cannot yet write Vitest tests from scratch.

I will add specifics for the bug fixes and features at the end of the work.

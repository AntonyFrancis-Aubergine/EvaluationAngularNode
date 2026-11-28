# Decisions

Options, the pick and one reason. No test output, no symptoms. Max 5 lines.

The assignment asks for every assumption or judgement call (especially where the instructions were ambiguous) and a short note on how AI tools were used. The `D-NNN` shape and the "With more time" section are our own additions. A defect's symptom and proof live in `FINDINGS.md`; the checks behind a decision live in the commit or in `docs/ROADMAP.md` (the migration ones are under "Migration evidence"). Newest at the bottom.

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
**Chose:** stabilise first, then reschedule, notifications, waitlist, write-up — reschedule and the waitlist must obey the booking rules, which are currently buggy, and a waitlist promotion creates a notification.
**Rejected:** features first, because new code would sit on broken rules; waitlist before notifications, because it would need a throwaway notification stub.
**Revisit when:** time runs short; M5 (collection and write-up) is the first thing to start early.

### D-002 Workflow rules live in AGENTS.md; the personal skills are the base (2026-11-28)
**Options:** edit the `coding-rules` skill to match this project now · record this project's stack in `AGENTS.md` and fix the skill later
**Chose:** record the stack and conventions in `AGENTS.md` (Express 4, CommonJS, Jest, Angular 19, Karma, the `{ error }` shape) because the skills say `AGENTS.md` wins on conflict; the `coding-rules` skill (written for Angular 22 and Express 5) will be updated separately, and each such change is logged here.
**Rejected:** editing the skill first, because the project files had to exist before we knew what the skill should say.
**Revisit when:** the `coding-rules` skill is updated; then drop the version warning in `AGENTS.md`.

### A-001 Target stack: the brief says Angular 22 / Express 5 / Mongoose 9 (2026-11-28)
**Assumption:** the stack to deliver is Angular 22, Express 5 and Mongoose 9, as `docs/problem_statement.md` states. The repo shipped on Angular 19.2, Express 4.21 and Mongoose 8.9.
**Evidence:** `docs/problem_statement.md` line 12 names the three versions; the README said "Angular 19", so the documents disagreed. The assignment email asks for Node 22.22+ or 24.15+, which matches Angular 22's minimum Node version.
**Revisit when:** reviewers confirm the repo's own versions were intended; then the migration commits can be dropped, and the `baseline-original` tag marks where to return to.

### D-003 Migrate the stack before fixing anything (2026-11-28)
**Options:** fix bugs on the current stack · migrate first, then fix · migrate after Part A and B
**Chose:** migrate first, from a tagged baseline (`baseline-original`), in small steps that keep behaviour the same, with the tests green after each — the brief names the newer stack, and bug tests and fixes should be written once, on the final tooling.
**Rejected:** fixing first, because every test written for a bug would be ported to new tooling later; migrating last, because it could break fixed behaviour close to the deadline.
**Revisit when:** the migration takes more than the 48-hour window allows; then stop and fix bugs on whatever stack works. Defects noticed along the way go to the ROADMAP backlog.

### D-004 Upgrade one major version at a time, with only the required migrations (2026-11-28)
**Options:** jump straight to the latest version · one major at a time with `ng update` · rewrite on a fresh project
**Chose:** one major at a time (Angular 19 to 20 to 21 to 22, then Express 4 to 5, then Mongoose 8 to 9), each its own commit with a green build or tests, running only the required migrations — a failure then points at one version; the optional ones (new application builder, control-flow syntax, router signal) are skipped because nothing breaks without them and they rewrite code.
**Rejected:** jumping straight to the latest, because `ng update` supports one major at a time; a rewrite, because it would not preserve behaviour and cannot be reviewed as a diff.
**Revisit when:** a later step needs an optional migration (the builder one was needed by D-010).

### D-005 Keep zone.js; do not go zoneless (2026-11-28) — superseded by D-011
**Options:** keep zone.js · move to zoneless change detection
**Chose:** keep zone.js (0.15.1; Angular 22 accepts 0.15 or 0.16) — zoneless is a separate migration with no benefit for this brief.
**Rejected:** zoneless, because it changes how change detection works across the app, which is a behaviour risk during a migration that must preserve behaviour.
**Revisit when:** right after the Karma to Vitest step, so a TestBed test can prove the change (done in D-011).

### D-006 Accept the Angular 22 migrations that keep pre-22 behaviour (2026-11-28) — the `Eager` part superseded by D-025
**Options:** accept the migrations' opt-outs (`ChangeDetectionStrategy.Eager` on every component, `withXhr()` on `provideHttpClient`) · adopt Angular 22's new defaults and fix what breaks · remove the opt-outs by hand
**Chose:** accept them — the migration notes say they retain pre-v22 behaviour, and this task must not change behaviour. The same step set `typescript` to 6.0.3, suppressed two new template diagnostics in `tsconfig.app.json` and `tsconfig.spec.json`, and added `istanbul-lib-instrument` for Karma coverage (removed with Karma in D-010).
**Rejected:** adopting the new defaults, because that changes change detection and the HTTP backend for the whole app, which is a behaviour change with no frontend tests to catch it; removing the opt-outs by hand, for the same reason.
**Revisit when:** after the fixes and features, if time allows. The 4 components and `app.config.ts` carry these lines on purpose; D-017 keeps the OnPush lint rule off meanwhile.

### D-007 Keep `asyncHandler` after the Express 5 upgrade (2026-11-28)
**Options:** keep `asyncHandler` on every route · remove it, since Express 5 forwards rejected promises itself
**Chose:** keep it — it is harmless on Express 5, and removing it touches every route file, which is a refactor and not a migration step.
**Rejected:** removing it now, because this task must not change code that works; it can be done later with its own test run.
**Revisit when:** after the fixes and features.

### D-008 Mongoose 9: run Jest with `--experimental-vm-modules` (2026-11-28) — removed by D-012
**Options:** add `runtimeAdapters: { os }` to the client options in `db.js` · run Jest with `node --experimental-vm-modules` · do the Vitest step before this upgrade
**Chose:** the Jest flag in the `test` script — the MongoDB driver 7.9 loads its `os` adapter with a dynamic `import()`, which Jest refuses without that flag, and the flag changes no source file and no test.
**Rejected:** the `db.js` option, because it changes production code to suit a test tool that is being replaced; doing Vitest first, because it breaks the agreed order.
**Revisit when:** the Jest to Vitest step (done in D-012). Until then `npm test` is the only way to run the tests.

### D-009 Keep MongoDB with the replica set (2026-11-28)
**Options:** keep MongoDB as a replica set · move to a relational database · add a second store next to MongoDB
**Chose:** keep MongoDB — transactions are required (booking, reschedule and waitlist promotion must succeed or fail together), and the replica set provides them.
**Rejected:** a relational database or a second store, because nothing in the brief needs one and it would mean rewriting every model and query.
**Revisit when:** a requirement strongly demands one, for example relational reporting. `docker-compose.yml` pins `mongo:7`, which has not been run here.

### D-010 Frontend tests: Vitest with TestBed, instead of Karma (2026-11-28)
**Options:** keep Karma and Jasmine · move to Vitest with Angular's unit-test builder, keeping TestBed · another runner such as Jest
**Chose:** Vitest with `@angular/build:unit-test` and TestBed, with jsdom as the DOM — Karma is deprecated and Angular's tooling is moving to Vitest. Because of limited time I chose not to go deep into writing tests with a new library. Instead I read tests written in Vitest with TestBed, which I can understand and explain faster. I cannot yet write them from scratch, and I say so honestly.
**Rejected:** staying on Karma, because it is deprecated; Jest, because Angular's own builder supports Vitest and keeps TestBed unchanged.
**Revisit when:** a test needs a real browser. The step also needed the optional `@angular/build` builder migration that D-004 said to revisit.

### D-011 Go zoneless, right after the Vitest step (2026-11-28)
**Options:** stay on zone.js · go zoneless now, with tests in place · go zoneless at the end
**Chose:** zoneless now — the code was already written for it: everything that changes after HTTP, timer or router work is a signal, and the plain fields (`date`, `reason`, `patientId`, `cancelReason`) only change from user events through `ngModel`. Three small edits: `provideZonelessChangeDetection()` in `app.config.ts`, the zone.js polyfills removed from `angular.json`, and the `zone.js` dependency removed. This replaces D-005.
**Rejected:** staying on zone.js, because the code already fits zoneless and it removes a dependency and a polyfill; waiting until the end, because every fix and feature would then be built on one change-detection model and moved to another.
**Revisit when:** a library that needs zone.js is added. The rule "anything shown in a template that changes after async work must be a signal" is in `AGENTS.md`.

### D-012 Backend tests: Vitest with Supertest, ported 1:1 (2026-11-28)
**Options:** keep Jest · move to Vitest with Supertest and leave the test files exactly as they are · move to Vitest and edit the tests while porting
**Chose:** Vitest with Supertest, test files untouched. Because of limited time, I chose not to go deep into writing tests with a new library. Instead I read tests written in Vitest with Supertest, which I can understand and explain faster. I cannot yet write them from scratch, and I say so honestly. Vitest is also ESM-first, which the next step needs, and it is the same runner as the frontend. It removes the flag from D-008.
**Rejected:** editing the tests while porting, because existing tests may encode bugs I must find in Part A, and every edit is a chance to change an assertion by accident.
**Revisit when:** a test that asserts a wrong rule, such as the back-to-back one (ROADMAP bug 1), is kept as it is until its rule is fixed. The tests still used `require` here; D-013 changed their imports.

### D-013 Backend to ES modules, with mechanical edits only (2026-11-28)
**Options:** stay on CommonJS · convert to ES modules with mechanical edits only · convert and tidy the code at the same time
**Chose:** ES modules, mechanical edits only — it is tooling-driven (Vitest is ESM-first, and Express 5 and Mongoose 9 point the same way), done as a reviewable change, not a rewrite and not to suit a skill. `"type": "module"` in `package.json`, every `require` became an `import` with an explicit `.js` extension, and `module.exports` became `export`.
**Rejected:** tidying while converting, because a diff that mixes both cannot be reviewed as "nothing changed".
**Revisit when:** a top-level `await` is ever needed. The note that plain `require('./src/app.js')` still worked was superseded by D-014.

### D-014 Backend to TypeScript, one layer at a time, types only (2026-11-28)
**Options:** stay on JavaScript · convert one layer at a time with types only · convert everything in one commit. And for how it runs: Node runs the `.ts` files directly · `tsx` · compile with `tsc` into `dist/`. For `req.user`: typed as always present · optional, with a `!` at every read.
**Chose:** TypeScript, one layer at a time (models, services, middleware, routes, then the entry files), types only — tooling-driven: typed API contracts, and Express 5 and Mongoose 9 ship types. Node runs the `.ts` files directly (type stripping) and `tsc --noEmit` only checks, so there is no build step and no new dependency, and `dev`, `seed` and `start` stay one-liners. Imports use the `.ts` extension; `erasableSyntaxOnly`, `verbatimModuleSyntax` and `strict` are on from the start, with `allowJs` and `checkJs` off; TypeScript 6.0.3, the same as the frontend. `req.user` is typed as always present in `src/express.d.ts`, because every route that reads it sits behind `authenticate`. By my choice `app` and `db` were converted too, although the brief says `src/app.js` and `src/db.js` are stable.
**Rejected:** `tsx`, because it adds a dependency for the same result; a `dist/` build, because it adds a build step and makes `npm run dev` two processes; one big commit, because it cannot be reviewed; an optional `req.user`, because it needs a `!` at every read.
**Revisit when:** (the old paths for `app` and `db` were restored by D-021.) `tsc` cannot catch a public route that reads `req.user`; needs Node 22.18+ (the email asks for 22.22+); the tests stay `.js` and are not type-checked.

### D-015 `npm run check` in each app, without a linter (2026-11-28)
**Options:** `check` runs the type check, the tests and the build, with no lint step · add ESLint with its recommended rules now · wait and add `check` together with lint in M1-T0
**Chose:** the first. Backend: `tsc --noEmit && vitest run`. Frontend: `ng test --watch=false && ng build`. The step says to add `check` and not to add new rules, and neither app has a linter; `tsc` and the Angular compiler already catch type errors.
**Rejected:** adding ESLint now, because it brings new rules and possibly code changes, which this task must not do; waiting, because there would be no single command to run before a commit.
**Revisit when:** the linter arrives (done in D-016 and D-017) and as the bug fixes add tests: `check` is only as strong as the tests behind it.

### D-016 Backend: lint, a required JWT secret, and no dotenv (2026-11-28)
**Options:** lint with ESLint and typescript-eslint rules (the recommended sets plus `no-explicit-any`, `consistent-type-imports` and `eqeqeq`) · the same with type-aware rules · none. For a missing secret: throw in `config.ts` · `process.exit(1)`. For `.env`: `process.loadEnvFile()` in `config.ts` · the `--env-file-if-exists` flag in the npm scripts · keep `dotenv`.
**Chose:** ESLint 10 with typescript-eslint 8.74 (it supports TypeScript 6.0.3) over `src/` and `tests/`, run first in `npm run check`. A thrown error in `config.ts` when `JWT_SECRET` is unset (except under `NODE_ENV=test`), and for the `change-me` placeholder when `NODE_ENV=production`; in development the placeholder still starts, so the README setup works. `process.loadEnvFile()` in `config.ts`, ignoring only a missing file, so `start`, `dev`, `seed` and the tests all keep reading `.env`; the `dotenv` package is removed.
**Rejected:** type-aware rules, because they are slower and a bigger rule set than the "mechanical rules" asked for; `process.exit(1)`, because it kills whatever imports the config and cannot be tested in-process; the `--env-file-if-exists` flag, because the tests would stop reading `.env`, so a custom `MONGO_URL_TEST` there would be silently ignored; keeping `dotenv`, because Node does the same job.
**Revisit when:** someone starts the server without a `.env` and without `JWT_SECRET` and gets the new error, which the README step (`cp .env.example .env`) prevents. This closes the ROADMAP item "Falls back to a known JWT secret".

### D-017 Frontend lint, with the OnPush rule switched off (2026-11-28) — the OnPush part superseded by D-025
**Options:** typescript-eslint plus the angular-eslint TypeScript rules, with `no-explicit-any` and `consistent-type-imports` (the `import type` style) · the same plus template rules · typescript-eslint only. For the four components that carry `ChangeDetectionStrategy.Eager`: keep them and turn the rule off · switch them to OnPush · drop angular-eslint.
**Chose:** ESLint 10, typescript-eslint 8.74 and angular-eslint 22.8 over `src/**/*.ts`, run first in `npm run check`; the config file is `eslint.config.mjs` because the frontend package is not `"type": "module"`. The rule `prefer-on-push-component-change-detection` is off, with a comment in the config, because the four components keep the `Eager` line from D-006 and OnPush is a behaviour change.
**Rejected:** template rules, because nothing asked for them (the templates were inline then; they are `.html` files now, D-025, and still have no template rules); switching to OnPush now, because it changes change detection in four components and needs a new click-through of every page; dropping angular-eslint, because the acceptance criterion names it.
**Revisit when:** the OnPush item in the ROADMAP backlog is picked up.

### A-002 The README's business rules did not match the problem statement (2026-11-28)
**Assumption:** `docs/problem_statement.md` is the authoritative brief, and the README's copy of the business rules was out of date. It says "where the code disagrees with them, the code is wrong".
**Evidence:** both list 8 rules but differ. The README's rule 4 is two rules in the problem statement (rule 4, back-to-back is allowed, and rule 8, no double booking even when two people click "Book" together). The README's rules 7 and 8 are the problem statement's rule 7 (privacy). The README's rule 5 leaves out the definition of "upcoming". The problem statement also fixes the `FINDINGS.md` entry format, which differs from the README's description.
**Revisit when:** reviewers say the README wording was intended. The README's business rules now carry the problem statement's text, and `AGENTS.md` and the roadmap follow its numbers; the README's Part A text still describes the entry format in its old words, and the problem statement's format is the one used.

### D-018 Rule 7: where privacy is enforced (2026-11-28)
**Options:** hash in the model (`select: false` plus a `toJSON` step) · a response-shaping function in every route that returns a user. Free slots: drop `bookedBy` and `reason` for everyone · keep them for staff. Another patient's appointment: 404 · 403. List: `populate` · keep the loop and trim the fields.
**Chose:** the model, so it holds for every route including Part B ones that return users; drop for everyone; 404, as cancel and edit already do; `populate`, which fixes the leak and the N+1 in the same lines.
**Rejected:** per-route shaping (must be remembered on every route, including Part B); staff-only fields (a role check for something nobody uses); 403 (tells a stranger the appointment exists, and get-by-id would differ from cancel and edit); trimming in the loop (keeps the extra queries).
**Revisit when:** the staff UI needs the booked-by name on the slot picker; add it back for staff only, behind a role check.

### A-003 Part A commits are grouped per business rule (2026-11-28)
**Assumption:** the brief's "commit the test and the fix separately, so we can see the order in the git history" is met when every failing test is committed before the fix for it, even if one commit holds several tests and the next holds several fixes.
**Evidence:** the brief asks for the order to be visible and says commits must be incremental, and the README says "don't squash". It does not say one commit per defect. Rule 7 first took 9 commits, which made the history hard to read.
**Revisit when:** reviewers want one fix per commit. Each rule is two commits (the comment-only `FIXME(rule N)` markers with all its failing tests, then all its fixes with their `FINDINGS.md` entries and docs); rule 7 has the markers as a separate third commit because it was regrouped. Each defect keeps its own `FINDINGS.md` entry naming its own test.

### D-019 Separate FINDINGS.md from DECISIONS.md (2026-11-28)
**Options:** keep both files as they were · one merged file · split by question: findings = what broke and is it provably fixed, decisions = what we chose and why. And for the skills: edit them to match · leave them, since they follow the `AGENTS.md` table.
**Chose:** the split. A finding states facts about one defect, with a D-number if a choice was involved; a decision states options, the pick and one reason, with no symptoms or test output; verification evidence lives in the commit or `docs/ROADMAP.md` (the migration checks moved to its "Migration evidence" section). The skills in `~/.claude/skills` are left unchanged on purpose.
**Rejected:** keeping both as they were, because the same reasoning appeared in both files and `DECISIONS.md` had grown to 33 KB; one merged file, because the brief names two files with different formats; editing the skills, because `bug-fix` copies the findings format from the `AGENTS.md` table "exactly", so changing that table is enough.
**Revisit when:** the `start-project` template for `DECISIONS.md` is reused on a new repo (it still says "Consequence / revisit when").

### D-020 Rule 3: how clinic time is converted and shown (2026-11-28)
**Options:** server: a fixed `+05:30` offset · convert from `CLINIC_TZ` with `Intl` · a date library (Luxon, date-fns-tz). Frontend: Angular's date pipe with an offset · a formatter on `Intl` with the profile zone · a date library.
**Chose:** server: a fixed `+05:30` offset, because the clinic is fixed at Asia/Kolkata and India has no daylight saving. Frontend: `Intl` with the profile zone, because the date pipe cannot take zone names like `Europe/London`.
**Rejected:** the generic `Intl` conversion on the server (more than this project needs) and a library (a new dependency); on the frontend, the date pipe (offsets only) and a library (a new dependency for a ten-line helper).
**Revisit when:** the clinic moves to a zone with daylight saving, or really changes zone (then `toInstant` and `clinicParts` must follow it together). `CLINIC_TZ` stays in `.env.example`, but `config.ts` fixes the zone and refuses to start with any other value.

### D-021 Keep `.js` entry points for the stable surface the brief names (2026-11-28)
**Options:** leave only the `.ts` files (D-014) · one-line `.js` re-exports of the paths the brief and the original tests use · rename the source back to `.js`
**Chose:** the re-exports: `src/app.js`, `src/db.js`, `src/models/User.js`, `Doctor.js`, `Appointment.js` and `src/services/time.js` each re-export from their `.ts` file, because the brief says reviewers' tooling imports `src/app.js` and `src/db.js` and the original tests also imported the models and `time`. `import` and `require()` both work in plain Node, and `tests/stable-surface.test.js` guards them.
**Rejected:** `.ts` only, because tooling that imports `src/app.js` would fail (I accepted that in D-014, and it was wrong to); renaming back, because it would undo the TypeScript step for a path.
**Revisit when:** reviewers drop in CommonJS `.js` tests: inside `"type": "module"` they fail with `require is not defined` (checked with the original tests), and fixing that would mean undoing D-013.

### D-022 Rules 5 and 8: how a booking is made atomic (2026-11-28)
**Options:** a transaction only · a unique index only · a unique index for the slot plus a transaction that first writes the patient's and the doctor's records · a stored "upcoming count" on the user · a lock on the doctor only
**Chose:** the index plus the transaction with both writes, because each covers what the others cannot: the index makes a second booking of the same slot impossible at the database level, the patient write queues one patient's bookings so the count is never stale, and the doctor write queues one doctor's bookings so the overlap check holds for any start times, not only the same one. Taking any of the three out fails a test, and Part B's reschedule and waitlist promotion reuse `bookSlot`.
**Rejected:** a transaction alone, because two transactions that insert different documents never conflict (all 8 got in); the index alone, because it cannot express "at most 3 per patient" and only knows the same start time; a stored count, because it goes stale as appointments start; a doctor lock without the index, because the database would stop refusing a double booking the moment a code path skipped it.
**Revisit when:** one doctor's bookings become frequent enough that queueing them is slow, or a booking path is added that does not use `bookSlot`.

### A-004 "Up to 30 days ahead" means clinic calendar days (2026-11-28)
**Assumption:** a patient can book any slot whose clinic date is up to today + 30, at any time of day; staff have no limit. The brief only says "30 days ahead".
**Evidence:** the other reading, exactly 30 x 24 hours from the moment of the request, makes day 30 bookable in the evening but not in the morning (the old check did that), so the same patient gets different answers for the same slot. A date is what users and tests can reason about, and it matches how the booking screen works (a date, then a time).
**Revisit when:** reviewers say the window is meant in hours from the request. The check is the single function `isWithinBookingWindow` in `services/appointments.ts`, used by booking and by the free-slots list.

### A-005 A user may change only name, email and time zone; other fields are ignored (2026-11-28)
**Assumption:** `PATCH /api/users/me` updates only `name`, `email` and `timezone`, each checked before it is stored. Anything else in the body (`role`, `passwordHash`, `_id`, timestamps) is ignored, not rejected, so a client that sends the whole user back still works.
**Evidence:** the brief only says "update the current user", and the `AGENTS.md` judgment rule says the server owns the role, ids and timestamps and a body is never copied onto a document. A duplicate email is answered with 409 `EMAIL_TAKEN`.
**Revisit when:** reviewers expect an unknown field to be a 400, or a user must be able to change something else (for example a phone number).

### A-006 Free-slots `days` is limited to 1–31, and the doctor search text to 100 characters (2026-11-28)
**Assumption:** `GET /api/doctors/:id/availability?days=N` accepts a whole number from 1 to 31 (one day when left out), and `GET /api/doctors?q=` takes one piece of text of at most 100 characters; anything else is a 400 `VALIDATION`. The brief only says `days=N` and `q`.
**Evidence:** a patient can book at most 30 days ahead, so a month of days is enough, and `days=400` ran 400 database queries in one request. A list or an object as `q` made no sense and `q=(` crashed the search.
**Revisit when:** reviewers' tooling asks for more than 31 days at once (raise `MAX_DAYS` in `services/availability.ts`).

### A-007 An appointment that has started can no longer be cancelled or edited (2026-11-28)
**Assumption:** once an appointment's start time has passed, nobody (patient or staff) can cancel it or change its reason; the answer is 400 `ALREADY_STARTED`. An upcoming one can be cancelled or edited while it is still booked. The brief does not say.
**Evidence:** cancelling a started appointment "frees" a slot in the past, which Part B's waitlist would then try to fill and notify someone about. Nothing in the app ever marks an appointment `completed`, so a started one simply stays `booked`.
**Revisit when:** the front desk needs to cancel a no-show after the start time (then allow staff only, and do not offer the slot to the waitlist).

### D-023 One shared folder of Zod contracts for the API and the Angular app (2026-11-28)
**Options:** hand-written checks in each app · Zod in the backend only · a `shared/` folder with Zod used by both apps. For the build of Zod: the full `zod` · `zod/mini`. For installing `shared/`: npm workspaces · its own `npm install` run by each app's `postinstall`.
**Chose:** `shared/contracts.ts` with `zod/mini` (since D-024 the package `clinicslot-shared`, split per entity), installed by each app's `postinstall` — Part B adds three features with their own request shapes, and one definition means the API and the UI cannot drift apart; the Angular app now stops a bad booking or cancel reason with the same message the API would give. Tried first on a throwaway copy: Node runs it, Angular builds it, no config change.
**Rejected:** the full `zod`, because it adds about 430 kB (74 kB gzipped) to the Angular bundle against about 15 kB for `zod/mini`; backend only, because the shapes would be written twice and drift; workspaces, because they change the install steps and lockfiles for everyone who runs the README; several contract files, because they could not import each other (Node needs `.ts` in the path, Angular does not accept it; D-024 solves that with a package name).
**Revisit when:** the contracts outgrow one file or a third app appears (then workspaces), or a reviewer's setup skips the `postinstall` (the README says `shared/` installs by itself).

### D-024 `shared/` becomes the package `clinicslot-shared`, split per entity (2026-11-28)
**Options:** keep one `shared/contracts.ts` imported by a relative path · a package that both apps depend on, with an `exports` map, split into one file per entity · npm workspaces
**Chose:** the package, as `"clinicslot-shared": "file:../shared"` in both apps (a link, no copy): the files import each other and are imported by name (`clinicslot-shared`, `clinicslot-shared/common`), which works in Node and in Angular with no `.ts` in a path, so the contracts can grow into `common`, `auth`, `users`, `doctors` and `appointments` behind one `index.ts` before Part B adds more. Tried on a throwaway copy first: Node runs it through the link, `tsc`, the 140 backend and 20 frontend tests and `ng build` pass, and the Angular bundle is unchanged (272.02 kB initial, same chunks). A side-by-side run of the old file and the new package gave the same result and message for 276 inputs.
**Rejected:** one file with relative imports, because it cannot grow past one file (D-023); workspaces, because they still change the install steps and lockfiles for everyone who runs the README.
**Revisit when:** a third app appears or `postinstall` is skipped in a reviewer's setup (then workspaces).

### D-025 The frontend follows the coding-rules skill: OnPush, per-page stores, Promises (2026-11-28)
**Options:** keep `Eager`, state in the components, `ngModel` and `subscribe` · adopt the skill's frontend rules before Part B · adopt them after Part B
**Chose:** before Part B, so reschedule, waitlist and the notification bell are built on it. `OnPush` on every component (the lint rule is on again), state in a store the page provides (`AppointmentsStore`, `BookStore`; polling and state end with the page, so there is nothing to reset on logout), requests as Promises with RxJS only for the doctor search, the latest-wins free times and the 15 s poll, reactive forms, presentational components with `input()` and `output()`, a Retry button for temporary errors (no connection, 5xx), `returnUrl` after login, and every template in its own `.html` file (`templateUrl`). The behaviour is unchanged: the same specs pass.
**Rejected:** after Part B, because the new screens would be built twice; root-level stores, because they must be reset on logout (skill rule 3); a Retry on a failed cancel or booking, because the form stays open and pressing the same button is the retry.
**Revisit when:** two pages must share state (then a root store with a reset in `logout`). This replaces the `Eager` line of D-006 and the lint switch in D-017.

### D-026 Tailwind CSS 4 for the frontend styles (2026-11-28)
**Options:** plain CSS in each component and one `styles.css` · Tailwind CSS 4 through PostCSS · a component library such as Angular Material
**Chose:** Tailwind 4 (`tailwindcss`, `@tailwindcss/postcss`, one `.postcssrc.json`), because the owner asked for it and it removes the per-component `styles:` blocks. The colours and the font are `@theme` tokens in `styles.css` (the look is unchanged), and six `@utility` classes (`btn`, `btn-secondary`, `btn-danger`, `btn-link`, `field-input`, `panel`) hold what repeats.
**Rejected:** plain CSS, because each component repeated the same rules; a component library, because it would change the look and add weight for no requirement.
**Revisit when:** the design changes (the theme in `styles.css` is the one place to edit).

## With more time
To be filled in at the end of the work.

## How AI tools were used
I use Claude Code, together with a personal set of workflow skills (`start-project`, `new-task`, `bug-fix`, `check-milestone`, `commit-message`), throughout this project.

- **Stack migration:** the steps were planned and executed with Claude Code. It proposed each step and ran the commands, and I reviewed every diff and approved each step before the next one started.
- **Process:** work stops at approval gates, and tests are written before fixes and committed separately.
- **Tests:** the backend tests are the original ones; only the runner changed. The frontend specs (`app.component.spec.ts`, `app.config.spec.ts`, `appointments.component.spec.ts`) were written by Claude Code. I read and review them; I cannot yet write Vitest tests from scratch.

I will add specifics for the bug fixes and features at the end of the work.

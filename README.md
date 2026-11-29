# ClinicSlot

ClinicSlot is the appointment system for a small outpatient clinic. Patients book time with a doctor; the front desk books on patients' behalf and manages the day. The developer who built it has moved on, and the clinic has reported that "things go wrong sometimes". You are taking it over.

The stack is an Angular 22 frontend (`frontend/`, zoneless, standalone components, signals) and an Express 5 + MongoDB (Mongoose 9) API (`backend/`, TypeScript). Each folder has its own README with its scripts, layout and notes: [backend/README.md](backend/README.md) and [frontend/README.md](frontend/README.md).

## Run it

You need Node 22.22.3 or newer in the 22 line, 24.15 or newer, or 26 and up (what the Angular 22 CLI accepts), and Docker (or a local MongoDB 7 running as a replica set). The backend on its own needs Node 22.18 or newer, because Node runs its TypeScript files directly and there is no build step.

```bash
docker compose up -d                 # MongoDB as a single-node replica set

cd backend
cp .env.example .env
npm install                          # also installs shared/ (the clinicslot-shared package: the Zod contracts both apps use)
npm run seed                         # demo users and doctors (first deletes the users, doctors, appointments, notifications and waitlist entries in MONGO_URL)
npm run dev                          # http://localhost:4000
npm test                             # needs MongoDB running
npm run check                        # lint, type-check, then the tests

cd ../frontend
npm install                          # also installs shared/
npm start                            # http://localhost:4200
npm test                             # frontend tests, run once
npm run build                        # frontend production build
npm run check                        # frontend lint, tests, then the production build
```

The API collection (Postman, every endpoint with its failure cases) is in [`api-collection/`](api-collection/README.md): seed, start the API, then run it.

**No Docker?** A local MongoDB run as a single-node replica set named `rs0` works too (transactions need a replica set). In `mongod.conf` set `replication:` / `replSetName: rs0`, restart `mongod`, and run once `mongosh --eval "rs.initiate({_id:'rs0', members:[{_id:0, host:'localhost:27017'}]})"`. The URLs in `.env.example` already use `directConnection=true`. The project was run this way (a local MongoDB 9), because Docker was not available; `docker-compose.yml` pins `mongo:7` (D-007).

Decisions and trade-offs are in [DECISIONS.md](DECISIONS.md). The rules for working in this repository are in [AGENTS.md](AGENTS.md), and the task list and the known-defect backlog are in [docs/ROADMAP.md](docs/ROADMAP.md).

Every seeded account uses the password `password123`:

| Email | Role |
|---|---|
| admin@clinic.test | admin |
| reception@clinic.test | receptionist |
| asha@clinic.test, rohan@clinic.test | patient |
| meera@clinic.test | patient (profile timezone Europe/London) |

## Business rules

These are the rules the product is supposed to follow. Where the code disagrees with them, the code is wrong. (They are taken from `docs/problem_statement.md`, which is the authoritative brief.)

1. **Roles.** There are three roles: patient, receptionist and admin. Receptionists and admins are "staff".
2. **Working hours and slots.** Each doctor has working hours and a fixed slot length, and appointments start on that grid. A doctor working 09:00–17:00 with 30-minute slots can be booked at 09:00, 09:30 and so on, up to 16:30.
3. **Clinic time in, profile time out.** All dates and times sent to the API are clinic time (Asia/Kolkata). The booking screen shows clinic time. Everywhere else, times are shown to a user in the timezone set on their profile.
4. **Back-to-back appointments are allowed.** An appointment ending at 11:00 and another starting at 11:00 with the same doctor do not conflict.
5. **Upcoming appointment limit.** A patient can hold at most 3 *upcoming* appointments, however they were booked. An upcoming appointment is one that is booked and has not started yet. Cancelled and past appointments don't count.
6. **Booking window.** Patients can book up to 30 days ahead. Staff have no limit.
7. **Privacy.** Patients can see and manage only their own appointments; staff can see and manage all of them. A visit reason is private to the patient and clinic staff.
8. **No double booking, ever.** A doctor must never end up with two booked appointments at the same time, even if two people click "Book" at the same moment.

## Your tasks

These follow `docs/problem_statement.md`, the authoritative brief.

### Part A: stabilise the existing code

The repository has defects across the backend, the frontend and the tests; how many and where is not given. For each defect:

1. Reproduce it and describe the symptom a user would see.
2. Write a test that fails because of it, **before** fixing it. (For a frontend-only defect, a clear written reproduction is acceptable.)
3. Fix the root cause, not the symptom.
4. Commit the test and the fix separately, so the order shows in the git history.

Record each defect in `FINDINGS.md` at the repository root, one entry per defect: `### <Short title>`, then the bullets **Symptom** (what a user sees), **Root cause** (what is actually wrong, with file and line), **Fix** (what changed and why this approach) and **Verified by** (test name, or manual steps). Two optional bullets follow when they apply: **Existing data** (what to do about documents already in the database) and **Test changes** (an existing test that was changed or deleted, and why; existing tests are not guaranteed to be correct).

### Part B: new features

Build each feature end to end: API and Angular UI. The API shapes are fixed, because the reviewers' tooling depends on them.

**B1. Reschedule**
- `POST /api/appointments/:id/reschedule` with `{ "date": "2026-12-01", "time": "10:30" }` returns `200` and the updated appointment.
- The appointment keeps its id and moves to the new time. Every business rule applies to the new time.
- If the new slot is taken, return `409` and leave the appointment unchanged. A patient must never lose their original slot because a move failed.
- UI: a "Reschedule" action on the appointments page that lets the user pick a new free time.

**B2. Waitlist**
- `POST /api/waitlist` with `{ "doctorId", "date" }` returns `201`. Patients only. Joining the same doctor and date twice is an error.
- `GET /api/waitlist` lists the caller's own entries, and `DELETE /api/waitlist/:id` removes one of them.
- Whenever a booked slot is freed (cancelled or rescheduled away), it goes automatically to the earliest waitlist entry for that doctor and date whose patient can still take it without breaking any rule above. That patient gets the appointment and a notification, and their entry is removed.
- UI: when a day has no free times, offer "Join waitlist", and let the patient see and remove their entries.

**B3. Notifications**
- Patients are notified when staff cancel or reschedule their appointment, and when the waitlist books them in. Types: `appointment_cancelled`, `appointment_rescheduled`, `waitlist_promoted`.
- `GET /api/notifications` returns the caller's notifications, newest first. Each has `_id`, `type`, `message`, `appointment`, `read` and `createdAt`.
- `GET /api/notifications/unread-count` returns `{ "count": n }`. `POST /api/notifications/:id/read` marks one as read, and `POST /api/notifications/read-all` marks them all.
- UI: a bell in the header with the unread count; clicking it lists the notifications and lets the user mark them as read.

**B4. Tests**
- Backend tests for every business rule above, including the concurrency rule (rule 8).
- Component tests for the Angular features you build.
- The test suites must pass with `npm test` in both `backend/` and `frontend/`.

### Deliverables

- The repository with your changes on a branch named `submission/<your-name>`, with incremental commits (not one giant commit at the end). Leave `main` untouched.
- `FINDINGS.md`: Part A.
- `DECISIONS.md`: every assumption or judgement call, especially where the instructions were ambiguous, plus a short note on how you used AI tools.
- An API collection (Postman or Bruno) in `api-collection/` covering every endpoint, including failure cases.
- An updated `README.md` if setup changed.

## Use of AI tools

Any AI tools are allowed; treat them like a colleague you can ask questions. In the live session you will be asked to explain any part of the code, modify it and debug it while the reviewers watch. You are judged on your understanding of the code you submit, not on how much of it there is: something you can't explain counts against you.

## What we look for

- Do you find the real problems, and understand why they happen?
- Do your fixes hold up under edge cases, concurrent requests and existing data?
- Is the code structured so someone else can work on it after you?
- Do you test the risky logic, not the easy parts?
- When something is unclear, do you ask, or make a reasonable decision and write it down?

## Please keep these stable

This list is from the README that came with the task (first commit 45cd5a0).

Our review tooling relies on them:

- `backend/src/app.js` exports `createApp()`, and `backend/src/db.js` exports `connect(url)` and `disconnect()`. (The backend is now TypeScript: the code is in `backend/src/app.ts` and `backend/src/db.ts`, and `app.js` and `db.js` re-export them, as do the model files and `services/time.js`. See D-017 in [DECISIONS.md](DECISIONS.md).)
- The `User`, `Doctor` and `Appointment` models keep their names and existing fields. You may add fields, models and files.
- The environment variables in `.env.example`.
- Existing endpoints and the error format `{ "error": { "code", "message" } }`.

## Ground rules

- **Time:** 48 hours from the kickoff call.
- **AI tools are allowed.** In the follow-up session you'll walk us through your code and make changes without them, so make sure you understand everything you commit.
- **Commit as you go**, and don't squash. We read the history.
- **Submit** by pushing a branch named `submission/<your-name>`. Leave `main` untouched.
- **Questions are welcome.** Email them to your reviewer; asking is part of the job.

# ClinicSlot backend

The API for ClinicSlot: Express 5 on Node, TypeScript, Mongoose 9 on MongoDB 7 (a replica set, so transactions are available). The business rules and the fixed API shapes are in the [root README](../README.md).

## Requirements

- **Node 22.18 or newer**. Node runs the `.ts` files directly (type stripping), so there is no build step and no `dist/` folder. The frontend needs a newer Node, see its README.
- **MongoDB 7 as a replica set.** From the repository root, `docker compose up -d` starts one.

## Run it

```bash
cp .env.example .env
npm install
npm run seed       # demo users and doctors
npm run dev        # http://localhost:4000, restarts on file changes
```

Every seeded account uses the password `password123`. The accounts are listed in the [root README](../README.md).

## Environment

Read from `.env` (copied from `.env.example`) or from the real environment. Node loads the `.env` in the folder you run the command from, and values already in the real environment win over the file.

| Variable | Used for | Default when unset |
|---|---|---|
| `PORT` | Port the API listens on | `4000` |
| `MONGO_URL` | The development database | `mongodb://127.0.0.1:27017/clinicslot?replicaSet=rs0&directConnection=true` |
| `MONGO_URL_TEST` | The database the tests use | `…/clinicslot_test?replicaSet=rs0&directConnection=true` |
| `JWT_SECRET` | Signing login tokens | none: it is required. The server refuses to start without it, except under `NODE_ENV=test`. With `NODE_ENV=production` it also refuses the `.env.example` value `change-me`. |
| `CLINIC_TZ` | The clinic's time zone. It is fixed: API times are converted with a +05:30 offset (D-016), so the server refuses to start with any value other than `Asia/Kolkata`. | `Asia/Kolkata` |
| `CORS_ORIGIN` | The one browser origin allowed to call the API | `http://localhost:4200` |

## Scripts

| Command | What it does |
|---|---|
| `npm start` | Runs the server once (`node src/server.ts`) |
| `npm run dev` | Runs the server and restarts it when a file changes |
| `npm run seed` | **Deletes all users, doctors, appointments, notifications and waitlist entries** in the `MONGO_URL` database (the default is the development database), then creates the demo data. It prints the name and host of the database first. Set `MONGO_URL` to a throwaway database to try things out. |
| `npm test` | Runs the tests once with Vitest. Needs MongoDB running. |
| `npx tsc --noEmit` | Type-checks `src/` (strict mode). It never writes files. |
| `npm run lint` | ESLint over the backend, then over `../shared`: no `any`, `import type` for types, `===`. |
| `npm run stress` | Many users book at the same moment through two API processes on a throwaway database, then checks that no slot was booked twice and no patient went over 3 upcoming appointments. See [scripts/README.md](scripts/README.md). |
| `npm run check` | Lint, then the type check, then the tests. It stops at the first failure, so run it before every commit. |

**The tests drop the whole `MONGO_URL_TEST` database when they finish.** Never point `MONGO_URL_TEST` at the development database. The test files run one at a time, because they share that database.

## API

Every route needs a login token (`Authorization: Bearer <token>`) except `GET /api/health` and `POST /api/auth/login`. Successful responses are plain JSON. Errors always look like `{ "error": { "code", "message" } }`.

| Method and path | Who | What |
|---|---|---|
| `GET /api/health` | anyone | `{ "ok": true }` |
| `POST /api/auth/login` | anyone | `{ email, password }` returns `{ token, user }` |
| `GET /api/auth/me` | logged in | the current user |
| `PATCH /api/users/me` | logged in | update your own `name`, `email` and `timezone` (checked; anything else is ignored). A duplicate email gives 409 `EMAIL_TAKEN`. |
| `GET /api/users/patients` | staff | patients, to pick one when booking for them |
| `GET /api/doctors?q=` | logged in | active doctors, optionally filtered by name (`q` is one piece of text of at most 100 characters, matched as plain text) |
| `GET /api/doctors/:id/availability?date=YYYY-MM-DD&days=N` | logged in | the doctor's slots for one or more days (`days` is a whole number from 1 to 31, `date` must be a real date). A slot is `time`, `startsAt` and `available`, never who booked it or why. For a patient, `available` is also `false` beyond 30 days ahead (rule 6). |
| `GET /api/appointments?status=` | logged in | patients get their own, staff get all. Each carries its doctor and the patient's `_id`, `name` and `email`. |
| `POST /api/appointments` | logged in | book `{ doctorId, date, time, reason }`. Staff also send `patientId`. |
| `GET /api/appointments/:id` | its patient or staff | one appointment. Anyone else gets a 404. |
| `PATCH /api/appointments/:id` | its patient or staff | change the visit reason of an upcoming appointment (400 `ALREADY_STARTED` once it has started) |
| `POST /api/appointments/:id/cancel` | its patient or staff | cancel an upcoming appointment, with an optional `reason` (400 `NOT_ACTIVE` if it is not booked, 400 `ALREADY_STARTED` once it has started) |
| `POST /api/appointments/:id/reschedule` | its patient or staff | move an upcoming appointment to `{ date, time }`: same id, every booking rule applies to the new time, the limit of 3 is not counted again. 409 `SLOT_TAKEN` leaves it unchanged. 400 `NOT_ACTIVE` / `ALREADY_STARTED` as for cancel. |
| `POST /api/waitlist` | patients | join the waitlist for `{ doctorId, date }` (a clinic day, today to 30 days ahead). 201 with the entry; 409 `ALREADY_ON_WAITLIST` for the same doctor and day twice; 400 `IN_PAST` for a day that has passed, or for today once the doctor's last slot has started. Staff get 403. |
| `GET /api/waitlist` | patients | your entries, earliest day first (days that have passed are left out), each with the doctor's `_id`, `name` and `specialty` |
| `DELETE /api/waitlist/:id` | patients | leave the waitlist: 204, and 404 for anyone else's entry |
| `GET /api/notifications` | logged in | your notifications, newest first: `_id`, `type` (`appointment_cancelled`, `appointment_rescheduled`, `waitlist_promoted`), `message`, `appointment`, `read`, `createdAt`. Only patients receive any, so staff get `[]`. |
| `GET /api/notifications/unread-count` | logged in | `{ "count": n }` |
| `POST /api/notifications/read-all` | logged in | marks all of yours as read, `{ "updated": n }` |
| `POST /api/notifications/:id/read` | logged in | marks one of yours as read and returns it (again is fine); someone else's id is a 404 |

Dates are `YYYY-MM-DD` and times are `HH:mm`, both in the clinic's local time (Asia/Kolkata). The staff roles are receptionist and admin.

A Postman collection with every endpoint and its failure cases is in [`../api-collection`](../api-collection) (how to run it is in its README).

Every request body and query is checked against a contract in the [`clinicslot-shared`](../shared) package (`import { bookBody } from 'clinicslot-shared'`) before the service runs; a bad one is a 400 `VALIDATION` with a message that names the field, and fields a contract does not name are dropped. The same package is used by the Angular app (D-019).

## Layout

```
src/
  server.ts        starts the API (connects to MongoDB, then listens)
  app.ts           createApp(): middleware and routers (app.js re-exports it, see below)
  db.ts            connect(url) and disconnect() (db.js re-exports it)
  config.ts        reads the environment
  errors.ts        HttpError and asyncHandler
  validation.ts    parse(): checks a request body or query against a contract from the clinicslot-shared package (../shared)
  seed.ts          the demo data
  express.d.ts     types only: adds req.user to Express's Request
  models/          Mongoose models: User, Doctor, Appointment, Notification, Waitlist
  services/        the rules and all database access (D-029):
    actor.ts         Actor (who is asking) and isStaff
    booking-rules.ts the booking rules, no database: slot grid, booking window, the limit of 3
    booking.ts       the guarded write: writeBooking, runBooking (one transaction), bookSlot
    appointments.ts  the appointment use cases: book, list, get, cancel, reschedule, change the reason
    promotion.ts     a freed slot goes to the earliest waitlist entry that can take it
    waitlist.ts      join, list and leave the waitlist
    notifications.ts notifyPatient, and list, count and mark notifications read
    availability.ts  a doctor's slots for one or more days
    doctors.ts       the doctor search
    users.ts         profile updates
    time.ts          clinic-time conversion (time.js re-exports it)
  routes/          thin routers: path, middleware, one service call
  middleware/      authenticate, requireRole, error handling
tests/             Vitest and Supertest, against a real MongoDB
scripts/           stress-booking.js, a check for double booking (see scripts/README.md)
```

## Notes

- Imports use explicit `.ts` extensions, because Node runs the files directly. `clinicslot-shared` is a `file:../shared` dependency (a link, no copy), and `npm install` here also installs its own dependency (the `postinstall` script), and `npm run lint` checks it too.
- Strict TypeScript is on. The decisions behind the TypeScript setup, and the few places that need a type assertion, are in D-012 in [DECISIONS.md](../DECISIONS.md).
- The README that came with the task says reviewers import `src/app.js` and `src/db.js` (and the original tests also used the models and `services/time`). Those paths are one-line re-exports of the `.ts` files (`src/app.js`, `src/db.js`, `src/models/*.js`, `src/services/time.js`), so `import` and `require('./src/app.js')` both work in plain Node, and `tests/stable-surface.test.js` guards them (D-017). New code imports the `.ts` files directly. The package is `"type": "module"`, so a CommonJS `.js` test file will not run in it.
- Booking, rescheduling and waitlist promotion go through one guarded write, `writeBooking` in `services/booking.ts` (`runBooking` runs a step in one transaction and turns a duplicate-key error into 409 `SLOT_TAKEN`; `bookSlot` is a booking in its own transaction; D-018, D-023, D-027): a transaction that first writes the patient's and the doctor's records, plus a unique index on booked `(doctor, startsAt)`. `connect()` builds the indexes before the server starts, so a database that already holds two booked appointments for the same doctor and start time stops at startup with the index error; cancel one of each pair and start again.
- Known defects are listed in the Backlog of [docs/ROADMAP.md](../docs/ROADMAP.md).

# ClinicSlot API collection (Postman)

Every endpoint of the API, with its failure cases: 132 requests and 267 assertions (status, error code and the fields that matter). It is in Postman's v3 format: a folder of YAML files, one per request (current Postman no longer supports JSON collections in Local Mode).

| Path | What it is |
|---|---|
| `postman/collections/ClinicSlot API/` | the collection: one `*.request.yaml` per request in a folder per area, the run order in each `order`, and the shared date script in `.resources/definition.yaml` |
| `postman/environments/ClinicSlot local.environment.yaml` | `baseUrl` (`http://localhost:4000`) and the seeded accounts (admin, receptionist, Asha, Rohan) |

## Run it

1. Start MongoDB, then seed and start the API (from `backend/`): `npm run seed`, then `npm run dev`. **Seed before every run**: the collection books appointments and uses the seeded accounts, and the seed gives it a clean database. It must not be pointed at a database with data you want to keep.
2. In the Postman app, import the collection folder `postman/collections/ClinicSlot API` and the environment file `postman/environments/ClinicSlot local.environment.yaml` (Import, then choose the folder or the file), pick the environment "ClinicSlot local", and run the collection (the Runner keeps the order). The `postman/collections` and `postman/environments` layout is the one the Postman CLI discovers as a local workspace.
3. Or from a terminal, with the Postman CLI, from the repo root: `postman collection run "api-collection/postman/collections/ClinicSlot API" -e "api-collection/postman/environments/ClinicSlot local.environment.yaml"` (add `--env-var baseUrl=http://localhost:4100` for another port). `postman collection lint "api-collection/postman/collections/ClinicSlot API"` checks the files. The folder has no `.postman/` file on purpose: the CLI writes one that is bound to a Postman cloud workspace (an account), and nothing here needs it.

A single request also works on its own once the run has logged in: the tokens, ids and dates are collection variables set while it runs.

## What it covers

| Folder | Endpoints | Failure cases |
|---|---|---|
| Health | `GET /api/health` | |
| Auth | `POST /api/auth/login`, `GET /api/auth/me` | wrong password, unknown email, missing field, no token, a broken token |
| Users | `PATCH /api/users/me`, `GET /api/users/patients` | taken email, bad time zone, empty name, a role in the body ignored, wrong role, no token |
| Doctors | `GET /api/doctors`, `GET /api/doctors/:id/availability` | search too long, bad date, `days` out of range, unknown or malformed id, the 30-day window, no token |
| Appointments | `GET`, `POST`, `GET /:id`, `PATCH /:id` | taken slot, your own slot, past time, off the grid, outside hours, over 30 days, the limit of 3, missing fields, another patient's appointment (404), no token |
| Reschedule | `POST /api/appointments/:id/reschedule` | taken slot (and the appointment did not move), every booking rule, another patient, cancelled |
| Notifications | `GET`, `GET /unread-count`, `POST /:id/read`, `POST /read-all` | another user's notification (404), a bad id, no token, staff have none |
| Waitlist | `POST`, `GET`, `DELETE /:id`, and a promotion | duplicate join, staff (403), past day, over 30 days, bad body, another patient's entry, no token |
| Cancel | `POST /api/appointments/:id/cancel` | cancelling twice, another patient, reason too long, no token, editing or moving a cancelled one |

The run follows one story on the seeded data: Asha books and holds three appointments, Rohan is booked by the desk, staff move and cancel Asha's appointments (she is notified), Rohan waits for her day and is booked into the freed slot, and a patient's own cancel tells nobody.

The password in the environment file is the seeded test password (`npm run seed` prints it); no real account or secret is involved.

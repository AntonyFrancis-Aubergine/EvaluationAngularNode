# Findings

Facts about one defect only. No alternatives, no history. Link a D-number if a choice was made.

Defects found and fixed in Part A, one entry per defect, newest at the bottom. Line numbers are from before the fix. The business rule numbers are those in `docs/problem_statement.md`.

### A patient can open any other patient's appointment, visit reason included
- Symptom: a logged-in patient who knows an appointment id can call `GET /api/appointments/:id` and read another patient's appointment, including the visit reason and the patient's name and email. On the running app, Asha (a patient) opened Meera's appointment and got a 200 with the `reason` field. This breaks business rule 7 (privacy).
- Root cause: `getAppointment` in `backend/src/services/appointments.ts:161` loads the appointment by id and returns it without checking who is asking. The ownership rule already exists in `findManageable` (`appointments.ts:169`), but only cancelling and editing the reason used it, so reading was left open.
- Fix: `getAppointment` now loads the appointment through `findManageable`, the ownership check cancel and edit already use, so a patient gets their own appointment, staff get any, and anyone else gets a 404; the response shape is unchanged (see D-018).
- Verified by: `backend/tests/privacy.test.js › "a patient cannot open another patient's appointment by id"`, which failed with `expected 200 to be 404` before the fix and passes after it. The guard `› "the owner and staff can open an appointment by id"` shows owners and staff are unaffected.

### The free-slots response tells every patient who booked a slot and why
- Symptom: when any logged-in patient looks at a doctor's free slots, each taken slot also shows the name of the patient who booked it and that patient's visit reason. Asha, for example, saw "Meera Iyer" on Meera's slot, and a test showed the text of a real reason ("Private worry") inside a different patient's response. This breaks business rule 7 (privacy): the visit reason is private to the patient and the clinic staff, and patients can see only their own appointments.
- Root cause: `dayAvailability` in `backend/src/services/availability.ts` loads each booked appointment together with its patient (`:28`, `populate('patient', 'name')`) and copies `taken.patient.name` and `taken.reason` into every taken slot (`:41-42`). The endpoint only needs to say whether a slot is free, but it was built to return who took it and why, and it has no role check, so everyone gets it.
- Fix: a slot now carries only `time`, `startsAt` and `available`; the two fields and the patient lookup behind them are removed, for staff too (see D-018).
- Verified by: `backend/tests/privacy.test.js › "the free-slots response carries no names or reasons"` and `› "another patient never sees a visit reason through any endpoint"`. Both failed before the fix (the second with the reason text present in the response) and pass after it.

### The appointment lists send every patient's password hash and run two extra queries per appointment
- Symptom: `GET /api/appointments` returns, for each appointment, the whole user document of its patient: email, role, time zone, timestamps and the `passwordHash`. A patient receives their own hash, and staff receive the hash of every patient in the list. The same call also gets slower with every appointment: a list of 3 appointments ran 7 database lookups (1 for the logged-in user plus 2 per appointment). This is a security defect in the same endpoint that business rule 7 (privacy) covers; the hash itself is not named by any written rule.
- Root cause: `listAppointments` in `backend/src/services/appointments.ts:149-156` loads the appointments with `.lean()` and then loops over them, replacing each `doctor` and `patient` id with a whole document through `Doctor.findById` and `User.findById` (`:154-155`). That puts everything stored on the user into the response, hash included, and issues two queries per appointment. The cast `as unknown as ListedAppointment[]` existed only to describe that in-place swap.
- Fix: the query uses `populate('doctor')` and `populate('patient', 'name email')`, so the patient has only `_id`, `name` and `email` and each lookup runs once for the whole list; the loop, the cast and the two types behind them are removed (see D-018).
- Verified by: `backend/tests/privacy.test.js › "the appointment lists carry no passwordHash"` (failed: the patient had 9 fields instead of 3) and `› "the appointment list does not run a query per appointment"` (failed with 7 lookups for 3 appointments; passes with 3: the logged-in user, one for the doctors, one for the patients). Also checked read-only on the running app: for both a patient and staff, the embedded patient has only `_id`, `name` and `email`.
- Existing data: none affected. The hash is stored as before; it is just no longer sent here.

### Login, the profile and the profile update return the user's password hash
- Symptom: `POST /api/auth/login`, `GET /api/auth/me` and `PATCH /api/users/me` all answer with the whole user, including `passwordHash`, so the stored bcrypt hash of the logged-in user is sent to the browser (and kept in the browser's local storage by the app). Together with the appointment lists, this meant no response containing a user was free of the hash. Like the previous entry, this is a security defect in the area business rule 7 covers, and the hash is not named by any written rule.
- Root cause: the `passwordHash` field in `backend/src/models/User.ts:31` is selected by every query by default, and the three routes send the user document as it is: `backend/src/routes/auth.ts:20` (login), `:26` (`/me`) and `backend/src/routes/users.ts:15` (`PATCH /users/me`). Nothing between the database and the response ever removes it.
- Fix: `passwordHash` is `select: false` in the model and is stripped whenever a user becomes JSON; only login selects it, to check the password (see D-018).
- Verified by: `backend/tests/privacy.test.js › "login, /me and PATCH /users/me carry no passwordHash"`, which failed before the fix (the login body contained `passwordHash`) and passes after it. The existing login tests still pass, so a correct password logs in and a wrong one does not. Also checked on the running app against the existing dev data: login works with the hashes already stored, and `/me` and login return the same fields as before without the hash. A seed into a throwaway database still stores a hash for every user.
- Existing data: none affected. The hashes already stored stay as they are and keep working.

### Booking and free slots are off by hours when the server is not on Indian time
- Symptom: with the API running in any zone other than Asia/Kolkata, a booking made for 10:00 clinic time is saved at the wrong moment: on a UTC server it is stored as 10:00 UTC (15:30 in the clinic), on a New York server as 15:00 UTC (20:30). The free-slots list shifts the same way, and bookings late in the day (for example 16:30) are refused as outside working hours. The same clinic times also run up to 5½ hours early or late against the "in the past" check. This breaks business rule 3 (API dates and times are clinic time). It never showed on the development machine, which runs on Indian time.
- Root cause: `toInstant` in `backend/src/services/time.ts:9` builds the date with `new Date(`${date}T${time}:00`)`, which JavaScript reads in the server's local zone, not in `CLINIC_TZ`. Booking calls it through `readSlotInput` (`backend/src/services/appointments.ts:68`), and availability calls it for the day boundaries and each slot (`backend/src/services/availability.ts:18` and `:31`). The checks that read an instant back as clinic time (`clinicParts`) were already correct, so the two halves disagreed.
- Fix: `toInstant` now reads the clinic time as Asia/Kolkata (+05:30), so it no longer depends on the server's zone (see D-020).
- Verified by: `backend/tests/time.test.js › "toInstant reads 10:00 as clinic time when the server runs in UTC"`, `› "a booking at 10:00 clinic time is stored as 04:30 UTC on a UTC server"`, `› "the last slot of the day (16:30) can be booked on a UTC server"` and `› "free slots carry clinic-time instants and mark a booked slot taken on a UTC server"`. All four failed before the fix (for example `expected '2026-12-01T10:00:00.000Z' to be '2026-12-01T04:30:00.000Z'`) and pass after it. Each test sets the server's zone itself, so the result does not depend on the machine running it.
- Existing data: appointments created while the API ran outside Indian time are stored at the wrong instant, and nothing in the data says which server made them. The development data was created on an Indian-time machine and is correct. For a deployment that ran on another zone, I would list its appointments by `createdAt`, and shift the affected ones by that zone's offset after confirming with the clinic which bookings were wrong.

### The appointments list shows times in the browser's zone, not the user's profile time zone
- Symptom: Meera, whose profile time zone is Europe/London, sees her appointment times on the appointments page in whatever zone her browser is set to, so a 10:00 clinic visit can read 10:00, 04:30 or any other time depending on the laptop. This breaks business rule 3 (outside the booking screen, times show in the profile time zone).
- Root cause: the "When" cell in `frontend/src/app/pages/appointments/appointments.component.ts:43` used `a.startsAt | date: 'EEE d MMM, HH:mm'` with no time zone, so Angular's date pipe uses the browser's. The profile zone (`auth.user().timezone`) was never read on this page.
- Fix: the cell now calls `when(a)`, which formats the instant on the signed-in user's profile zone with `Intl` (new `core/format-time.ts`); the date pipe cannot be used because it accepts offsets, not zone names (see D-020). The booking screen is unchanged and still shows clinic time.
- Verified by: `frontend/src/app/pages/appointments/appointments.component.spec.ts › "shows the appointment time in the profile time zone of a user in America/New_York"` and `› "… in Asia/Tokyo"`. Both failed before the fix (`expected 'Tue 1 Jan, 10:00' to match /Mon 31 Dec, 23:30/`, 10:00 being this machine's zone) and pass after it; any machine zone matches at most one of the two. The guard `frontend/src/app/pages/book/book.component.spec.ts › "shows slot times as clinic time, not in the profile time zone"` passed before and after.

### The first slots of the day cannot be booked, although the slot list offers them
- Symptom: a patient picks the 09:00 slot for a doctor who works 09:00–17:00 and gets a 400 "Dr. … sees patients between 09:00 and 17:00", although the free-slots list showed it as available. For a 15-minute doctor starting at 09:00, the 09:00, 09:15 and 09:30 slots all fail the same way. Every slot that ends before 10:00 is affected. This breaks business rule 2 (appointments start on the doctor's slot grid, inside working hours), because a slot on the grid and inside the hours is refused. No existing test books before 09:30.
- Root cause: `validateSlot` in `backend/src/services/appointments.ts:46-48` builds the clock times as text without padding the hour (`"9:30"`) and compares them with the padded working hours (`"17:00"`) using `>` and `<`. As text, `"9"` sorts after `"1"`, so `endClock > doctor.workEnd` is true for any end time before 10:00 and the slot is reported as outside hours.
- Fix: the check now compares minutes since midnight (using `minutesOf`, which the grid check already used), so it no longer depends on how a clock is written.
- Verified by: `backend/tests/slots.test.js › "the first slot of the day (09:00) can be booked"`, `› "15-minute slots that end before 10:00 can be booked (09:00 and 09:30)"` and `› "a slot that the free-slots list offers can be booked"`. All three failed before the fix (`expected 400 to be 201`) and pass after it. The guards `› "a time before opening is refused for a doctor who opens at 09:00"` and `› "the last slot (16:30) can be booked and a start at closing time (17:00) cannot"` passed before and after.
- Existing data: none affected. A refused booking writes nothing, and a read-only check of the development database found 4 appointments, all inside their doctor's hours and on the grid.

### A time just before a doctor opens is accepted
- Symptom: Dr. Imran works 10:00–16:00 in 20-minute slots. A booking for 09:40, twenty minutes before the clinic opens for him, is accepted (201) and shows on his day. The free-slots list never offers it, so only a direct API call or a stale screen reaches it. This breaks business rule 2 (inside working hours).
- Root cause: the same unpadded text comparison as the entry above, `backend/src/services/appointments.ts:46-48`: `"9:40" < "10:00"` is false as text, so the start is not seen as early. Earlier starts were only refused by accident, because their end time failed the faulty end check. A start exactly one slot before opening ends at the opening time and passes it. The grid check does not catch it either, because `(580 − 600) % 20` is `-0`, which equals 0 in JavaScript.
- Fix: the same change as above: the start is compared to opening time in minutes.
- Verified by: `backend/tests/slots.test.js › "a time just before the doctor opens is refused"`, which failed before the fix (`expected 201 to be 400`) and passes after it.
- Existing data: none found. Only a booking exactly one slot before a 10:00 opening could have been created, and the read-only check of the development database found none.

### Back-to-back appointments are refused as a clash
- Symptom: with a doctor booked 10:00–10:30, a patient who picks the 10:30 slot (shown as free) gets a 409 "That slot has just been taken". The slot before, 09:30, is refused the same way, so one booking blocks both of its neighbours and the doctor's day cannot be filled. This breaks business rule 4 (an appointment ending at 11:00 and another starting at 11:00 with the same doctor do not conflict).
- Root cause: the clash query in `createAppointment`, `backend/src/services/appointments.ts:119-120`, uses `startsAt: { $lte: endsAt }` and `endsAt: { $gte: startsAt }`. Those include equality, so two appointments that only touch at one instant count as overlapping.
- Fix: the two comparisons are now strict, `$lt` and `$gt`, so only a real overlap is a clash. The check is still read-then-write; making it atomic is rule 8.
- Verified by: `backend/tests/overlap.test.js › "a booking that ends right when another starts is allowed"` and `› "three consecutive slots with the same doctor can all be booked"`, and the corrected `backend/tests/appointments.test.js › "allows a booking that starts right when another ends"`. All three failed before the fix (`expected 409 to be 201`) and pass after it. The guards `› "the same slot cannot be booked twice with the same doctor"`, `› "two different doctors can be booked at the same time"` and `› "a cancelled slot can be booked again"` passed before and after.
- Existing data: none affected. A refused booking writes nothing, and the fix only allows bookings that were wrongly refused.
- Test changes: `backend/tests/appointments.test.js › "rejects a booking that starts right when another ends"` booked 10:00 and then 10:30 and asserted a 409, with the comment "Doctors need a short gap between patients". That contradicts rule 4, so it now asserts 201 and is renamed `allows a booking that starts right when another ends`. It is the only existing test that depended on the bug; the other tests in the file are unchanged.

### Cancelled and past appointments count toward the 3-appointment limit
- Symptom: a patient who cancels an appointment is still counted as holding it, and so is one whose visits are over. In the development data Asha and Meera each have two old appointments and nothing upcoming, yet each would hit the limit after one more booking. This breaks business rule 5 (at most 3 upcoming appointments; cancelled and past ones don't count).
- Root cause: `createAppointment` in `backend/src/services/appointments.ts:107` counts with `Appointment.countDocuments({ patient: patientId })`, which has no filter on status or start time.
- Fix: the count is now limited to `status: 'booked'` with `startsAt` in the future, so only upcoming appointments count.
- Verified by: `backend/tests/limits.test.js › "a cancelled appointment does not count toward the limit"`, `› "past appointments do not count toward the limit"` and `› "three upcoming appointments still block a fourth, even next to old ones"`. All three failed before the fix (`expected 400 to be 201`) and pass after it. The guard `› "staff booking for a patient is held to the same limit"` passed before and after.
- Existing data: none affected. Old and cancelled appointments simply stop counting.

### Simultaneous bookings can pass the 3-appointment limit
- Symptom: a patient who sends several booking requests at the same moment (for example from two tabs, or while the front desk books for them) can end up with more than 3 upcoming appointments. Six simultaneous requests from one patient all succeeded, and she held 6. This breaks business rule 5, which applies however an appointment was booked.
- Root cause: `createAppointment` in `backend/src/services/appointments.ts:107-139` counts the patient's appointments, and only afterwards inserts the new one, in separate database calls. Simultaneous requests all count the same number before any of them inserts. A transaction around those steps does not help on its own, because each request inserts a different document and MongoDB sees no conflict.
- Fix: the booking now runs in one transaction that first writes the patient's own record, so two bookings for the same patient conflict and one is retried; its count then includes the other's appointment (see D-022).
- Verified by: `backend/tests/concurrency.test.js › "six simultaneous bookings by one patient: exactly three succeed, three hit the limit"` and `› "a patient and the front desk booking for the same patient at once cannot pass the limit together"`. Before the fix five of six succeeded and both patient and desk succeeded; after it exactly three (and exactly one) succeed. With the patient write taken out of the code both tests fail again. The file passed in five runs in a row.
- Existing data: none affected by the fix. A patient who already holds more than 3 upcoming appointments keeps them; the limit only applies to new bookings.

### Two people booking the same slot at the same moment both get it
- Symptom: when several people book the same slot at the same moment, more than one booking succeeds, so the doctor ends up with two or more appointments at the same time. Eight simultaneous requests for one slot produced five booked appointments. This breaks business rule 8 (no double booking, even if two people book at the same moment).
- Root cause: `createAppointment` in `backend/src/services/appointments.ts:118-126` looks for a clash with `findOne` and then inserts with `Appointment.create`, as two separate steps, so simultaneous requests all see "free". The database could not stop it either: the index on `(doctor, startsAt)` in `backend/src/models/Appointment.ts:42` was not unique.
- Fix: a partial unique index on `(doctor, startsAt)` for booked appointments makes the database refuse the second booking, and the duplicate-key error is returned as the existing 409 `SLOT_TAKEN`; the clash check now runs inside the same transaction as the insert, after writing the doctor's record so one doctor's bookings queue up and overlaps with different start times are caught too (see D-022).
- Verified by: `backend/tests/concurrency.test.js › "eight people booking the same slot at once: exactly one gets it, the rest get 409"`, which failed before the fix (five of eight succeeded) and passes after it; with the unique index taken out it fails again. `› "overlapping bookings with different start times cannot both succeed"` covers the case the index cannot (10:00–10:30 and 10:15–10:45 at once): both succeeded without the doctor write, and exactly one does with it. Also `npm run stress` in `backend/` (40 users through two API processes on a throwaway database): one 201 and 39 409s with the index, and `-- --self-test` shows the check can fail.
- Existing data: the new index cannot be built if two booked appointments already share a doctor and start time. A read-only check of the development database found none. On a database that has such a pair, cancel one of each pair first (find them by grouping booked appointments on `doctor` and `startsAt`); the server now stops at startup with the index error instead of running unguarded.

### The 30-day booking window moves with the time of day
- Symptom: a patient can book a slot on day 30 in the evening but not in the morning. With today being 28 November, a booking for 28 December at 09:00 is refused at 08:00 and accepted at 18:00. This breaks business rule 6 (patients can book up to 30 days ahead), as a date, and it also makes any test of day 30 depend on the time it runs.
- Root cause: `createAppointment` in `backend/src/services/appointments.ts:100` compares `startsAt.getTime() - Date.now()` with `30 * DAY_MS`, so the limit is 30 x 24 hours from this exact moment, not 30 days.
- Fix: the check compares clinic dates: a slot is allowed when its clinic date is at most today + 30, at any time of day (see A-004).
- Verified by: `backend/tests/window.test.js › "a patient can book any time on day 30, even the last slot of the day"`, which failed before the fix (`expected 400 to be 201`) and passes after it. The guards `› "a patient cannot book on day 31"` and `› "staff can book far beyond 30 days for a patient"` passed before and after.
- Existing data: none affected. The fix only allows bookings that were wrongly refused.

### Patients are offered times that the booking window will refuse
- Symptom: a patient who opens the booking page and picks a date 45 days ahead sees every slot as free; clicking one and pressing "Book" ends in "Patients can book up to 30 days ahead". The screen offers what the server always refuses. This breaks business rule 6 as the patient experiences it.
- Root cause: the free-slots list in `backend/src/services/availability.ts:37` sets `available` from "not taken and not in the past" only, and does not know who is asking. The date picker in `frontend/src/app/pages/book/book.component.ts:57` has a `min` but no `max`.
- Fix: for patients, a slot beyond the window comes back `available: false` (staff unchanged), using the same `isWithinBookingWindow` as booking, and a patient's date picker stops at today + 30 clinic days (see A-004).
- Verified by: `backend/tests/window.test.js › "free slots for a patient are not available beyond day 30"` (failed before the fix: `expected false to be true`) and `frontend/src/app/pages/book/book.component.spec.ts › "stops a patient from picking a date more than 30 days ahead"` (failed: `expected '' to be '2026-12-28'`). The guards `› "free slots for staff stay available beyond day 30, and for a patient on day 30"` and `› "lets staff pick any later date"` passed before and after.
- Existing data: none affected.

### Any patient can make themselves an admin
- Symptom: a logged-in patient who sends `PATCH /api/users/me` with `{"role": "admin"}` gets a 200 and is an admin from then on. Asha did exactly that, and `GET /api/appointments` then returned another patient's appointment with its private reason. The same body can also overwrite the user's own `_id` and `passwordHash`. This breaks business rule 1 (roles) and undoes rule 7 (privacy).
- Root cause: the route in `backend/src/routes/users.ts:13` runs `Object.assign(req.user, req.body)`, copying every field of the request onto the user and saving it, with no list of allowed fields.
- Fix: the update moves to `updateProfile` in `backend/src/services/users.ts`, which copies only `name`, `email` and `timezone`, each checked first; everything else in the body is ignored (see A-005).
- Verified by: `backend/tests/profile.test.js › "a patient cannot make themselves an admin by sending a role"` (failed: `expected 'admin' to be 'patient'`) and `› "a user cannot overwrite their password hash or their id"` (failed: the response carried another user's `_id`). Both pass after the fix. The guard `› "a patient can change their own name and time zone"` passed before and after.
- Existing data: a user who used this hole keeps the role they gave themselves. A read-only check of the development database found 5 users, all with the expected roles and a bcrypt hash. Elsewhere, list users whose role is not the one the clinic gave them and reset it, and reset the password of anyone whose `passwordHash` is not a bcrypt hash.

### Expired login tokens are still accepted
- Symptom: a login token keeps working after its 2-hour lifetime, so a leaked or stolen token never stops working. A token signed to expire 60 seconds ago still got a 200 from `GET /api/auth/me`. This breaks business rule 1's idea of who is logged in, and the frontend never gets the 401 that would log the user out.
- Root cause: `authenticate` in `backend/src/middleware/auth.ts:22` verifies the token with `{ ignoreExpiration: true }`, so the expiry set in `signToken` is never checked.
- Fix: the option is removed, and an expired token gets a 401 `UNAUTHENTICATED` with the message "Your session has expired. Log in again."
- Verified by: `backend/tests/auth.test.js › "an expired token is refused with 401"`, which failed before the fix (`expected 200 to be 401`) and passes after it. The guards `› "a fresh token is accepted"` and `› "a token signed with another secret is refused with 401"` passed before and after.
- Existing data: none affected. Tokens already issued keep their original 2-hour limit and now stop working when it passes.

### A duplicate email gives a 500, and any time zone is accepted
- Symptom: changing your email to one another user already has returns 500 "Something went wrong" instead of a clear message, and a time zone such as `Mars/Phobos` is saved, after which the appointments page breaks for that user because the time cannot be formatted. This is in the same endpoint as the entry above and concerns rule 3, which shows times in the profile time zone.
- Root cause: the update in `backend/src/routes/users.ts:13` stores the values unchecked, and the unique-index error for the email is not handled in `backend/src/middleware/error.ts:12-27`, so it falls through to the 500.
- Fix: `updateProfile` checks the email and the time zone (400 `VALIDATION`) and returns a duplicate email as 409 `EMAIL_TAKEN`.
- Verified by: `backend/tests/profile.test.js › "an email that another user already has is refused with 409"` (failed: `expected 500 to be 409`) and `› "an unknown time zone is refused with 400"` (failed: `expected 200 to be 400`). Both pass after the fix; the guard `› "an empty name is refused with 400"` passed before and after.
- Existing data: a user who already saved an invalid time zone would still break the formatter. A read-only check of the development database found all 5 time zones valid. Elsewhere, reset any that `Intl.DateTimeFormat` rejects to `Asia/Kolkata`.

### Doctor search crashes on `(` and treats the search text as a pattern
- Symptom: typing `(` in the doctor search returns 500 "Something went wrong". A `.` in the search matches any character, so `T.st` finds "Test", and a long crafted pattern can keep the database busy. Two `q` values in one request are accepted too.
- Root cause: the route in `backend/src/routes/doctors.ts:16` builds `new RegExp(q, 'i')` straight from the query value, with no check that it is text and no escaping.
- Fix: the search moves to `searchDoctors` in `backend/src/services/doctors.ts`: `q` must be one piece of text of at most 100 characters (400 otherwise), and its characters are escaped, so it matches part of a name (see A-006).
- Verified by: `backend/tests/input.test.js › "a search text that is not a valid pattern does not break the search"` (failed: `expected 500 to be 200`), `› "characters like \".\" are plain text, not a pattern"`, `› "a search with two values is refused with 400"` and `› "a very long search text is refused with 400"` (all failed before the fix). The guard `› "part of a name finds the doctor, ignoring case, and no search lists every active doctor"` passed before and after.
- Existing data: none affected.

### One request can ask for unlimited days of free slots
- Symptom: `GET /api/doctors/:id/availability?days=400` returned 400 days and ran 400 database queries one after another, so any logged-in user could tie up the API. `days=0`, `days=1.5` and `days=abc` were accepted and quietly meant 1 or 2.
- Root cause: `availability` in `backend/src/services/availability.ts:51` reads `Number(query.days) || 1` and loops that many times, with no check of the value.
- Fix: `days` must be a whole number from 1 to 31 (one day when left out), otherwise 400 `VALIDATION` (see A-006).
- Verified by: `backend/tests/input.test.js › "days=%s is refused with 400"` for `0`, `-1`, `1.5`, `abc`, `32` and `400` (all failed with `expected 200 to be 400`). The guard `› "no days gives one day, and days=7 and days=31 give that many"` passed before and after.
- Existing data: none affected.

### A missing or malformed id in a booking request is a 404, not a 400
- Symptom: `POST /api/appointments` with no `doctorId`, with `doctorId: "not-an-id"`, or with `patientId: {"$gt": ""}` all answer 404 "Not found", as if the doctor or patient did not exist, instead of telling the client that the request is wrong.
- Root cause: `createAppointment` and `resolvePatient` in `backend/src/services/appointments.ts:89-99` pass the body value to `findById` unchecked, and the global handler answers every `CastError` with 404.
- Fix: ids in a body are checked first (`readId`): a missing or malformed one is a 400 `VALIDATION`. An id in the URL path keeps its 404, and a well-formed id that does not exist is still a 404.
- Verified by: `backend/tests/input.test.js › "a missing doctorId is a 400, not a 404"`, `› "a doctorId that is not an id is a 400"`, `› "a doctorId that is an object is a 400"` and `› "staff booking with patientId %j is a 400"` (all failed with `expected 404 to be 400`). The guards `› "an id that looks right but does not exist is a 404"` and `› "a bad id in the URL path is still a 404"` passed before and after.
- Existing data: none affected.

### A date that does not exist is accepted and moves to the next month
- Symptom: booking `2099-02-30`, or asking for free slots on `2027-02-30`, is accepted and means 2 March. A staff member who mistypes the date books the wrong day without any warning.
- Root cause: `readSlotInput` in `backend/src/services/appointments.ts:67` and `availability` in `backend/src/services/availability.ts:48` only check that the date looks like `YYYY-MM-DD`; JavaScript's date parsing rolls an impossible day into the next month.
- Fix: a date must also exist (`isRealDate` in `services/time.ts` checks it reads back unchanged); otherwise 400 `VALIDATION`.
- Verified by: `backend/tests/input.test.js › "booking 2099-02-30 is refused with 400, not booked on 2 March"` (failed: `expected 201 to be 400`) and `› "a date that does not exist is refused with 400"` (failed: `expected 200 to be 400`). The guard `› "2096-02-29 (a leap day) can be booked"` passed before and after.
- Existing data: none found. Appointments are stored as real instants, so an earlier mistyped date shows as a booking on the following month's day; there is no record that would identify them.

### A doctor can be saved with working hours that end before they start
- Symptom: a doctor created with `workStart` 17:00 and `workEnd` 09:00 (or equal times) is accepted and then has no slots, so the booking page shows an empty day for them.
- Root cause: the `Doctor` model in `backend/src/models/Doctor.ts:19` checks only that each time looks like `HH:mm`, not that the end is after the start.
- Fix: a validator on `workEnd` requires it to be after `workStart`.
- Verified by: `backend/tests/input.test.js › "workEnd before workStart is refused"` and `› "workEnd equal to workStart is refused"` (both failed: the doctor was created). The guard `› "ordinary working hours are accepted"` passed before and after.
- Existing data: none affected; the four seeded doctors have valid hours.

### Two cancels at the same moment both succeed
- Symptom: when a patient and the front desk (or two tabs) cancel the same appointment at the same moment, both get a 200, and the second overwrites who cancelled it and why. Four of six simultaneous cancels succeeded in a test. With Part B this would also promote someone from the waitlist and send notifications twice.
- Root cause: `cancelAppointment` in `backend/src/services/appointments.ts:222-232` reads the appointment, checks `status` in JavaScript, then saves, as separate steps, so simultaneous requests all see "booked". This is the same read-check-write pattern the `AGENTS.md` judgment rule forbids for contested writes.
- Fix: cancelling is one conditional update (`changeUpcoming`: match `status: 'booked'` and a start in the future, then set the new values), so only one request can match; the others get 400 `NOT_ACTIVE`.
- Verified by: `backend/tests/lifecycle.test.js › "six cancels at the same moment: exactly one succeeds, the rest get 400 NOT_ACTIVE"`, which failed before the fix (`[200, 200, 200, 200, 400, 400]`) and passes after it, in 5 runs in a row. The guards `› "cancelling an upcoming appointment records who cancelled it and why"` and `› "cancelling twice one after the other: the second is 400 NOT_ACTIVE"` passed before and after.
- Existing data: none affected.

### An appointment that has already started can still be cancelled or edited
- Symptom: a booked appointment from 48 hours ago can be cancelled with a 200, and its reason can be changed, and the page still shows "Cancel…" on it. Nothing ever marks a past appointment as completed. Cancelling a past appointment frees a slot in the past, which the waitlist (Part B) would try to fill.
- Root cause: `cancelAppointment` (`backend/src/services/appointments.ts:222`) and `updateReason` (`:236`) check only that the status is `booked`, never the start time.
- Fix: both go through `changeUpcoming`, which also requires the start to be in the future; otherwise 400 `ALREADY_STARTED` (see A-007).
- Verified by: `backend/tests/lifecycle.test.js › "an appointment that has already started cannot be cancelled"` and `› "the reason of an appointment that has already started cannot be edited"` (both failed with `expected 200 to be 400`). The guard `› "the reason of an upcoming appointment can be edited, and a cancelled one cannot"` passed before and after.
- Existing data: the development database has 2 booked appointments in the past; they stay as they are and can no longer be cancelled.

### A slot that overlaps a booked appointment is shown as free
- Symptom: after a doctor's slot length changed from 30 to 20 minutes, the 10:20 slot showed as available although the 10:00–10:30 appointment overlaps it, and booking it gave a 409. The screen offered something booking refuses. This is in the rule 8 area (no double booking) and the same kind of mismatch as rule 6's free slots.
- Root cause: `dayAvailability` in `backend/src/services/availability.ts:35` marks a slot taken only when an appointment starts at exactly the slot's start, while booking (`bookSlot`) refuses any overlap.
- Fix: a slot is taken when any booked appointment overlaps it (`startsAt < slotEnd && endsAt > slotStart`), the same test booking uses, and the day's query now finds any appointment overlapping the day.
- Verified by: `backend/tests/availability.test.js › "a slot that overlaps a longer appointment is not available"`, which failed before the fix (`expected true to be false`) and passes after it. The guard `› "the slot right after a booked one is still available"` passed before and after.
- Existing data: none affected.

### Changing `CLINIC_TZ` silently brings back the time-zone bug
- Symptom: starting the server with `CLINIC_TZ` set to another zone works, but then every booking time is read wrongly: bookings are shifted or refused as outside hours, exactly the rule 3 defect. Nothing warns the operator. `CLINIC_TZ` is in `.env.example`, so it looks like a setting.
- Root cause: `backend/src/config.ts:27` takes the zone from the environment, while `toInstant` in `backend/src/services/time.ts` converts with a fixed `+05:30` offset (D-020). Only half the code followed the variable.
- Fix: the clinic zone is a constant in `config.ts`; `CLINIC_TZ` stays in `.env.example` (it is on the stable list) but a value other than `Asia/Kolkata` stops the server at startup with a clear message (see D-020).
- Verified by: `backend/tests/config.test.js › "refuses a CLINIC_TZ other than Asia/Kolkata"` (failed: the server started) and the guard `› "starts with CLINIC_TZ=Asia/Kolkata, or without it, and the clinic zone is Asia/Kolkata"`, which passed before and after.
- Existing data: none affected.

### The appointments page keeps polling after you leave it, and one failed request ends the polling
- Symptom: the appointments page refreshes itself every 15 seconds, and it never stops: after you go to another page it still sends a request every 15 seconds (3 requests in 45 seconds after the page was gone), and each visit adds another poller. After logging out, every poll gets a 401 and logs out and redirects again. In the other direction, a single failed request (the server restarting) stops the refreshing for good, so the list goes stale until you reload.
- Root cause: `ngOnInit` in `frontend/src/app/pages/appointments/appointments.component.ts:97-109` subscribes to `interval(...)` and never unsubscribes, and the error handler is on the outer stream, so an error ends it.
- Fix: the subscription is tied to the page (`takeUntilDestroyed`), and each request catches its own error (it shows the message and the next poll still runs; the message clears when a poll succeeds).
- Verified by: `frontend/src/app/pages/appointments/appointments.component.spec.ts › "stops polling when the page is destroyed"` (failed: 3 requests found after the page was destroyed) and `› "keeps polling after a failed request, and clears the error when one succeeds"` (failed: no further request was made). Both pass after the fix. Also checked in a real browser against a throwaway API and database: on the appointments page one poll went out in about 18 seconds; after moving to the Book page there were 0 requests in 36 seconds; with the API stopped the page showed "Cannot reach the server", and after the API was started again it recovered by itself (two successful polls) and the message cleared.
- Existing data: none affected.

### The slot list can show another doctor's times, and clearing the date keeps the old slot
- Symptom: with Dr. B selected, a late answer for Dr. A (or for the previous date) replaces Dr. B's slots, so the screen offers times that are not Dr. B's, for example 09:00 before Dr. B opens; booking one fails or books the wrong thing. Clearing the date field also leaves the old slot chosen, so Book then sends an empty date. A failed patients request for staff showed nothing at all.
- Root cause: `loadSlots` in `frontend/src/app/pages/book/book.component.ts:154` subscribes to each availability request and never cancels the earlier ones, so whichever answer arrives last wins; it returns early on an empty date before clearing the chosen slot; and `api.patients()` at `:144` has no error handler.
- Fix: the requests go through one stream with `switchMap`, so only the latest answer is used; an empty date clears the slot and the list; the patients request shows its error.
- Verified by: `frontend/src/app/pages/book/book.component.spec.ts › "shows the slots of the doctor you picked last, even if an earlier answer arrives late"` (failed: the late answer's `09:00` replaced `11:00`), `› "clears the chosen slot and the list when the date is cleared"` and `› "shows an error when the patients list cannot be loaded for staff"` (both failed). All pass after the fix.
- Existing data: none affected.

### Cancel is offered on appointments that have already started, and a double click sends two cancels
- Symptom: the appointments page shows "Cancel…" on an appointment that has already started, although the API now refuses it (A-007). Clicking "Cancel appointment" twice quickly sends two requests, and the second shows an error for a cancel that had worked.
- Root cause: the template in `frontend/src/app/pages/appointments/appointments.component.ts:51` shows the action for every `booked` appointment without looking at the start time, and `confirmCancel` (`:126`) has nothing that ignores a second click while the first is on its way.
- Fix: Cancel is offered only for a booked appointment that has not started (`canCancel`), and `confirmCancel` ignores clicks while one is being sent (the button is disabled meanwhile).
- Verified by: `frontend/src/app/pages/appointments/appointments.component.spec.ts › "does not offer Cancel on an appointment that has already started"` (failed: the button was there) and `› "sends a cancel once, however many times the button is clicked"` (failed: 2 requests).
- Existing data: none affected.

### A saved user that is not valid JSON stops the app at startup
- Symptom: if the saved login in the browser's local storage is damaged (an old version, or edited by hand), the app fails when it starts and the user cannot even reach the login page.
- Root cause: `readStoredUser` in `frontend/src/app/core/auth.service.ts:49` runs `JSON.parse` on the stored text with nothing to catch the error, and it runs when the service is created.
- Fix: a stored value that cannot be parsed counts as "not logged in".
- Verified by: `frontend/src/app/core/auth.service.spec.ts › "starts with no user when the stored user is not valid JSON, instead of failing at startup"` (failed: `SyntaxError`). The guard `› "reads a stored user"` passed before and after.
- Existing data: none affected.

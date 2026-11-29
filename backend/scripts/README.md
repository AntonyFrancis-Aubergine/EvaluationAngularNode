# scripts

## `stress-booking.js` (`npm run stress`)

Many users book at the same moment, through **two separate API processes on one database** (like two servers behind a load balancer). Afterwards the script queries the database for the two things that must never happen:

- a doctor with two booked appointments at the same start time (rule 8),
- a patient with more than 3 upcoming appointments (rule 5).

It exits 0 on PASS and 1 if either is broken. It only touches its own database, `clinicslot_stress`, and drops it at the end. Needs MongoDB running, and ports 4101 and 4102 free.

`npm run stress -- --self-test` skips the servers and writes a double booking and an over-limit patient straight into the database, to prove the check can fail (exit 0 means it found both, as expected). Removing only the unique index no longer breaks a normal run, because the doctor write covers the same slot.

## What stops a double booking

Booking, rescheduling and waitlist promotion are one guarded write, `writeBooking` in `src/services/appointments.ts` (`bookSlot` runs it in its own transaction; a promotion runs it inside the cancel or move that freed the slot; a reschedule passes `moving`: it skips the limit count, leaves the appointment's own old time out of the overlap check, and updates instead of inserting). It has three guards, and each covers what the others cannot:

| Guard | Stops | How |
|---|---|---|
| **Unique index** `one_booked_per_doctor_and_start` on `(doctor, startsAt)`, only for `status: 'booked'` | two bookings of the same slot (rule 8) | the database refuses the second insert; the service returns the usual 409 `SLOT_TAKEN` |
| **Patient write inside a transaction**: the booking first updates the patient's own record, then counts upcoming appointments, then inserts | more than 3 upcoming appointments (rule 5) | two bookings for the same patient both write that record, so MongoDB makes one retry, and its count sees the other's booking |
| **Doctor write in the same transaction** | two overlapping bookings with *different* start times (rule 8) | bookings for one doctor queue up the same way, so the overlap check is reliable for any start times |

A transaction alone is **not** enough: two transactions that insert different documents never conflict, so all of them commit. Taking any guard out makes a concurrency test fail (`tests/concurrency.test.js`).

## Trade-offs

- **Bookings for one patient, and for one doctor, queue up.** Correct, but a burst is slower (retries). Fine for one clinic; it would not scale to a doctor taking thousands of bookings a second.
- **The index only knows "same start time".** That is why the doctor write exists; the index stays as the database-level backstop.
- **A cancelled booking frees its slot.** The index is partial (`booked` only), which is what we want.
- **Startup is stricter.** `connect()` builds the index, and a database that already holds a duplicate pair refuses to start, instead of running unguarded.
- **It is a check, not proof.** It runs a few hundred requests from one machine. Passing shows the guards work under that load; the guarantee itself comes from the index and the transaction.

## When it might break

- **Someone removes the index, the patient write or the doctor write.** The concurrency tests fail.
- **A database restored from a backup without the index**, or one that already has duplicates: the server stops at startup; cancel one of each pair, then start again.
- **A new booking path that does not use `writeBooking` or `bookSlot`** would skip all the guards. Reschedule and the waitlist promotion already use them.

The reasoning behind the choices is in D-022 in `DECISIONS.md`.

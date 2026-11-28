# **ClinicSlot: Practical Evaluation (Angular \+ Node)**

## **Context**

ClinicSlot is the appointment system for a small outpatient clinic. Patients book time with a doctor, and the front desk books on patients' behalf and manages the day. A previous developer built the first version and left. It mostly works, but the clinic has been complaining: appointments show up at strange times, some patients can't book the first slots of the day, and a few things just feel "off".

You are taking over the codebase. Your job has two parts:

> 1. **Stabilise it.** Find what is broken, understand why, and fix it properly.  
> 2. **Extend it.** Build the next set of features the clinic has asked for.

You'll receive the repository separately. Setup instructions are in its `README.md`. The stack is Angular 22 on the frontend and Express 5 with MongoDB (Mongoose 9\) on the backend.

## **Business rules**

These are the rules the product is supposed to follow. Where the code disagrees with them, the code is wrong.

> 1. **Roles.** There are three roles: patient, receptionist and admin. Receptionists and admins are "staff".  
> 2. **Working hours and slots.** Each doctor has working hours and a fixed slot length, and appointments start on that grid. A doctor working 09:00–17:00 with 30-minute slots can be booked at 09:00, 09:30 and so on, up to 16:30.  
> 3. **Clinic time in, profile time out.** All dates and times sent to the API are clinic time (Asia/Kolkata). The booking screen shows clinic time. Everywhere else, times are shown to a user in the timezone set on their profile.  
> 4. **Back-to-back appointments are allowed.** An appointment ending at 11:00 and another starting at 11:00 with the same doctor do not conflict.  
> 5. **Upcoming appointment limit.** A patient can hold at most 3 *upcoming* appointments, however they were booked. An upcoming appointment is one that is booked and has not started yet. Cancelled and past appointments don't count.  
> 6. **Booking window.** Patients can book up to 30 days ahead. Staff have no limit.  
> 7. **Privacy.** Patients can see and manage only their own appointments; staff can see and manage all of them. A visit reason is private to the patient and clinic staff.  
> 8. **No double booking, ever.** A doctor must never end up with two booked appointments at the same time, even if two people click "Book" at the same moment.

## **Part A: Stabilise the existing code**

The repository has a number of defects across the backend, the frontend, and the tests. We are not telling you how many there are or where.

For each defect you find:

> 1. Reproduce it and describe the symptom a user would see.  
> 2. Write a test that fails because of it, **before** fixing it. (For frontend-only defects, a clear written reproduction is acceptable.)  
> 3. Fix the root cause, not the symptom.  
> 4. Commit the test and the fix separately, so we can see the order in the git history.

Record everything in a `FINDINGS.md` at the root of the repo, one entry per defect:

\#\#\# \<Short title\>  
\- Symptom: what a user sees  
\- Root cause: what is actually wrong, with file and line  
\- Fix: what you changed and why this approach  
\- Verified by: test name, or manual steps

Existing tests are not guaranteed to be correct. If you change or delete one, explain why in `FINDINGS.md`.

If a fix affects data already in the database, say what you'd do about existing documents.

## **Part B: New features**

Build each feature end to end: API and Angular UI. The API shapes below are fixed, because our tooling depends on them.

### **B1. Reschedule**

> * `POST /api/appointments/:id/reschedule` with `{ "date": "2026-12-01", "time": "10:30" }` returns 200 and the updated appointment.  
> * The appointment keeps its id and moves to the new time. Every business rule applies to the new time.  
> * If the new slot is taken, return 409 and leave the appointment unchanged. A patient must never lose their original slot because a move failed.  
> * Add a "Reschedule" action on the appointments page that lets the user pick a new free time.

### **B2. Waitlist**

> * `POST /api/waitlist` with `{ "doctorId", "date" }` returns 201\. Patients only. Joining the same doctor and date twice is an error.  
> * `GET /api/waitlist` lists the caller's own entries, and `DELETE /api/waitlist/:id` removes one of them.  
> * Whenever a booked slot is freed (cancelled or rescheduled away), it goes automatically to the earliest waitlist entry for that doctor and date whose patient can still take it without breaking any rule above. That patient gets the appointment and a notification, and their entry is removed.  
> * When a day has no free times, the UI offers "Join waitlist" and lets the patient see and remove their entries.

### **B3. Notifications**

> * Patients are notified when staff cancel or reschedule their appointment, and when the waitlist books them in. Types: `appointment_cancelled`, `appointment_rescheduled`, `waitlist_promoted`.  
> * `GET /api/notifications` returns the caller's notifications, newest first. Each has `_id`, `type`, `message`, `appointment`, `read` and `createdAt`.  
> * `GET /api/notifications/unread-count` returns `{ "count": n }`. `POST /api/notifications/:id/read` marks one as read, and `POST /api/notifications/read-all` marks them all.  
> * Add a notification bell to the header showing the unread count. Clicking it lists notifications and lets the user mark them as read.

### **B4. Tests**

> * Backend tests for every business rule above, including the concurrency rule (rule 8).  
> * Component tests for the Angular features you build.  
> * Your test suites must pass with `npm test` in both `backend/` and `frontend/`.

## **Deliverables**

> * The repository with your changes on a branch named `submission/<your-name>`, with incremental commits (not one giant commit at the end). Leave `main` untouched.  
> * `FINDINGS.md`: Part A.  
> * `DECISIONS.md`: every assumption or judgement call you made, especially where these instructions were ambiguous, plus a short note on how you used AI tools.  
> * An API collection (Postman or Bruno) in `api-collection/` covering every endpoint, including failure cases.  
> * Updated `README.md` if setup changed.

## **Use of AI tools**

You may use any AI tools you like. Treat them like a colleague you can ask questions.

Be aware that in the live session you will be asked to explain any part of the code, modify it, and debug it while we watch. You will be evaluated on your understanding of the code you submit, not on how much of it there is. If you can't explain something you submitted, it counts against you.

## **What we look for**

> * Do you find the real problems, and do you understand why they happen?  
> * Do your fixes hold up under edge cases, concurrent requests, and existing data?  
> * Is the code structured so someone else can work on it after you?  
> * Do you test the risky logic, not the easy parts?  
> * When something is unclear, do you ask, or make a reasonable decision and write it down?


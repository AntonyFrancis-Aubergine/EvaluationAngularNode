# ClinicSlot frontend

The web app for ClinicSlot: Angular 22 with standalone components and signals. It runs **zoneless** (there is no zone.js). It talks to the backend API; the business rules are in the [root README](../README.md).

## Requirements

- **Node 22.22.3 or newer in the 22 line, 24.15 or newer, or 26 and up** (what the Angular 22 CLI accepts).
- The backend running on `http://localhost:4000`. See [backend/README.md](../backend/README.md).

## Run it

```bash
npm install
npm start          # http://localhost:4200
```

Log in with any seeded account, for example `asha@clinic.test` (a patient) or `reception@clinic.test` (staff), with the password `password123`. The full list is in the [root README](../README.md).

The API address is set in `src/environments/environment.ts` (`http://localhost:4000/api`).

## Scripts

| Command | What it does |
|---|---|
| `npm start` | Serves the app on port 4200 and reloads on changes |
| `npm run build` | Production build into `dist/frontend` |
| `npm run watch` | Development build that rebuilds on changes |
| `npm test` | Runs the tests once (D-022) |
| `npx ng test` | Runs the tests in watch mode |
| `npm run lint` | ESLint over `src/**/*.ts`: no `any`, `import type` for types, and the Angular TypeScript rules. |
| `npm run check` | Lint, then the tests once, then the production build. It stops at the first failure, so run it before every commit. |

The tests use Vitest with Angular's `TestBed`, and jsdom as the DOM. `describe`, `it` and `expect` are globals. Spec files sit next to the file they test (`*.spec.ts`).

## Layout

```
.postcssrc.json            turns Tailwind on (the only PostCSS plugin)
src/
  main.ts                  bootstraps the app
  styles.css               Tailwind, the theme tokens (colours, font) and the few @utility classes
  app/
    app.config.ts          providers: zoneless change detection, router, HttpClient with the auth interceptor
    app.routes.ts          routes: login, book, appointments and waitlist (lazy-loaded), with the auth guard (and the patient guard for the waitlist)
    app.component.ts       the header and the router outlet
    testing.ts             `settle(fixture)`, used by the specs after a request is answered
    core/
      api.service.ts       every HTTP call to the API lives here (Promises)
      auth.service.ts      the logged-in user (a read-only signal), login (Promise<boolean>) and the token
      auth.interceptor.ts  adds the token to requests and logs out on a 401
      auth.guard.ts        sends logged-out users to /login?returnUrl=...
      patient.guard.ts     sends anyone who is not a patient away from the waitlist page
      error-message.ts     the text shown to the user, and whether a failure is temporary (Retry) or permanent
      format-time.ts       formats a time on the user's profile time zone, and today's date on the clinic calendar
      models.ts            the types the API returns
      notifications.store.ts  the bell's state (lasts the session, D-025): the polled unread count and the list
    ui/
      alert.component.ts   an error message, with a Retry button for temporary failures
      notification-bell + notification-list   the header bell (patients only) and its panel
    (every *.component.ts has its *.component.html next to it)
    pages/
      login/               the login form
      book/                book.component (smart) + book.store, doctor-list and slot-picker (presentational)
      appointments/        appointments.component (smart), appointments-table, cancel-action and reschedule-panel (presentational)
                           appointments.store.ts (the list, cancel) and reschedule.store.ts (the reschedule panel, the move)
      waitlist/            waitlist.component (smart) + waitlist.store and waitlist-table (patients only)
  environments/environment.ts
```

## How it works

- **Login:** the token and the user are kept in `localStorage` (`clinicslot.token` and `clinicslot.user`). The interceptor sends the token on every request and logs the user out when the API answers 401.
- **Pages:** `book` lets a patient (or staff, for a patient) pick a doctor, a day and a free slot; a patient's date picker stops 30 clinic days ahead, staff have no limit. `appointments` lists appointments with a Reason column (the visit reason, or "Cancelled: <why>"; shown to the patient and to staff, rule 7), cancels upcoming ones, and moves them ("Reschedule…": pick a day and one of the doctor's free times; a taken slot shows "That slot has just been taken." and the appointment keeps its time), and refreshes itself every 15 seconds while the page is open (it stops when you leave, and keeps trying after an error).
- **Waitlist:** on the Book page, when every time of the chosen day is taken, a patient sees "Join waitlist" (not staff, and not when the doctor has no times that day). Joining opens the Waitlist page (header link, patients only), which lists the entries and removes them. A freed slot is given to the earliest entry by the API, and the patient is told by the bell; the list is loaded when the page opens, not polled.
- **Notifications:** a patient's header shows a bell with the unread count, asked every 30 seconds (D-024). Opening it loads the list; each unread item can be marked read, or all at once. It stops and forgets everything at logout. Staff have no bell.
- **Times:** the booking screen shows clinic time (Asia/Kolkata). Every other screen shows the user's profile time zone: the appointments store formats each time with `formatWhen` in `core/format-time.ts` (the date pipe cannot take zone names). A new screen that shows a time must do the same.

## Notes for working in this code

- **The app is zoneless and every component is OnPush.** Anything shown in a template that changes after async work (HTTP, timers, the router) must be a signal; a form control also refreshes its own view. A plain field would never refresh. The decisions are D-009 and D-020 in [DECISIONS.md](../DECISIONS.md), and the ESLint rule that asks for OnPush is on.
- **Every component has a `templateUrl`**: the template is the `<name>.component.html` file next to the `.ts` (no inline `template:`), and Tailwind sees the classes in it.
- **Pages and stores.** A page is the smart component: it injects its store and passes data down. The store (`@Injectable()`, provided by the page) keeps private `#signals` and exposes them read-only; a mutation returns `Promise<boolean>` and sets the store's error when it fails, and nothing about a contested slot is optimistic. The doctor search, the free times (latest answer wins) and the 15 s poll are the only RxJS streams. Presentational components use only `input()` and `output()`.
- **Errors.** A temporary failure (no connection, 5xx) shows a Retry button, a permanent one (4xx) shows only the message (`isTemporary` in `core/error-message.ts`, `ui/alert.component.ts`).
- **Styles are Tailwind classes** (D-021). The colours and the font are theme tokens in `src/styles.css` (`bg-surface`, `text-muted`, `border-line`, `text-danger`, ...); `btn`, `btn-secondary`, `btn-danger`, `btn-link`, `field-input` and `panel` are the repeated pieces. There are no component `styles:` and no `::ng-deep`. A class that is added by `routerLinkActive` needs the `!` modifier to win over the plain one.
- HTTP calls go only through `core/api.service.ts`, and error text only through `core/error-message.ts`.
- **Specs** find things by role and text (a button named "Retry"), not by CSS class, and call `settle(fixture)` after answering a request.
- Requests are checked with the same contract as the API, from the `clinicslot-shared` package (`import { check, bookBody } from 'clinicslot-shared'`; `check(bookBody, …)` before a booking is sent, `check(reasonBody, …)` before a cancel, `check(rescheduleBody, …)` before a move). It is a `file:../shared` dependency (a link), and `npm install` here also installs its own dependency (the `postinstall` script). The decision is D-019.
- Known defects are listed in the Backlog of [docs/ROADMAP.md](../docs/ROADMAP.md).

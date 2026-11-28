# ClinicSlot frontend

The web app for ClinicSlot: Angular 22 with standalone components and signals. It runs **zoneless** (there is no zone.js). It talks to the backend API; the business rules are in the [root README](../README.md).

## Requirements

- **Node 22.22.3 or newer, or 24.15+** (the Angular 22 CLI requires it).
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
| `npm test` | Runs the tests in watch mode |
| `npx ng test --watch=false` | Runs the tests once |
| `npm run lint` | ESLint over `src/**/*.ts`: no `any`, `import type` for types, and the Angular TypeScript rules. |
| `npm run check` | Lint, then the tests once, then the production build. It stops at the first failure, so run it before every commit. |

The tests use Vitest with Angular's `TestBed`, and jsdom as the DOM. `describe`, `it` and `expect` are globals. Spec files sit next to the file they test (`*.spec.ts`).

## Layout

```
src/
  main.ts                  bootstraps the app
  app/
    app.config.ts          providers: zoneless change detection, router, HttpClient with the auth interceptor
    app.routes.ts          routes: login, book and appointments (lazy-loaded), with the auth guard
    app.component.ts       the header and the router outlet
    core/
      api.service.ts       every HTTP call to the API lives here
      auth.service.ts      the logged-in user (a signal) and the token
      auth.interceptor.ts  adds the token to requests and logs out on a 401
      auth.guard.ts        sends logged-out users to /login
      error-message.ts     turns an error into the text shown to the user
      format-time.ts       formats a time on the user's profile time zone
      models.ts            the types the API returns
    pages/
      login/  book/  appointments/
  environments/environment.ts
```

## How it works

- **Login:** the token and the user are kept in `localStorage` (`clinicslot.token` and `clinicslot.user`). The interceptor sends the token on every request and logs the user out when the API answers 401.
- **Pages:** `book` lets a patient (or staff, for a patient) pick a doctor, a day and a free slot; a patient's date picker stops 30 clinic days ahead, staff have no limit. `appointments` lists appointments and cancels upcoming ones, and refreshes itself every 15 seconds while the page is open (it stops when you leave, and keeps trying after an error).
- **Times:** the booking screen shows clinic time (Asia/Kolkata). Every other screen shows the user's profile time zone: the appointments list formats each time with `formatWhen` in `core/format-time.ts` (the date pipe cannot take zone names). A new screen that shows a time must do the same.

## Notes for working in this code

- **The app is zoneless.** Anything shown in a template that changes after async work (HTTP, timers, the router) must be a signal. A plain field may only change from a user event, through `ngModel`. The decision is D-011 in [DECISIONS.md](../DECISIONS.md).
- Components carry `changeDetection: ChangeDetectionStrategy.Eager`, which the Angular 22 migration added to keep the old behaviour (D-006). The ESLint rule that asks for OnPush is switched off for that reason (D-017).
- HTTP calls go only through `core/api.service.ts`, and error text only through `core/error-message.ts`.
- Requests are checked with the same contract as the API, from the `clinicslot-shared` package (`import { check, bookBody } from 'clinicslot-shared'`; `check(bookBody, …)` before a booking is sent, `check(reasonBody, …)` before a cancel). It is a `file:../shared` dependency (a link), and `npm install` here also installs its own dependency (the `postinstall` script). The decisions are D-023 and D-024.
- Known defects are listed in the Backlog of [docs/ROADMAP.md](../docs/ROADMAP.md).

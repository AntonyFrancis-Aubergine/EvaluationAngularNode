import type User from './models/User.ts';

// Types only: Node never loads this file.
declare global {
  namespace Express {
    interface Request {
      // Set by `authenticate`. It is typed as always present because every route that reads it
      // sits behind `authenticate`; tsc cannot catch a public route that reads it.
      user: InstanceType<typeof User>;
    }
  }
}

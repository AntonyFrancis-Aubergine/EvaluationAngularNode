import { execFileSync } from 'node:child_process';
import * as appJs from '../src/app.js';
import * as appTs from '../src/app.ts';
import * as dbJs from '../src/db.js';
import * as dbTs from '../src/db.ts';
import User from '../src/models/User.js';
import Doctor from '../src/models/Doctor.js';
import Appointment from '../src/models/Appointment.js';
import UserTs from '../src/models/User.ts';
import * as timeJs from '../src/services/time.js';

// The brief lists what the reviewers' tooling relies on: src/app.js exports createApp(), src/db.js exports
// connect(url) and disconnect(), and the User, Doctor and Appointment models keep their names (D-021).
describe('the stable surface the brief names', () => {
  test('src/app.js exports createApp, and it is the same function as in app.ts', () => {
    expect(typeof appJs.createApp).toBe('function');
    expect(appJs.createApp).toBe(appTs.createApp);
  });

  test('src/db.js exports connect and disconnect, the same functions as in db.ts', () => {
    expect(typeof dbJs.connect).toBe('function');
    expect(typeof dbJs.disconnect).toBe('function');
    expect(dbJs.connect).toBe(dbTs.connect);
    expect(dbJs.disconnect).toBe(dbTs.disconnect);
  });

  test('the models keep their names, and the .js path gives the same model as the .ts file', () => {
    expect([User.modelName, Doctor.modelName, Appointment.modelName]).toEqual(['User', 'Doctor', 'Appointment']);
    expect(User).toBe(UserTs);
  });

  test('src/services/time.js still exports what the original tests used', () => {
    expect(typeof timeJs.addDays).toBe('function');
    expect(typeof timeJs.todayInClinic).toBe('function');
  });

  test('plain Node can require() the entry points, as review tooling would', () => {
    const script =
      "const { createApp } = require('./src/app.js'); const db = require('./src/db.js');" +
      "console.log(typeof createApp, typeof db.connect, typeof db.disconnect)";
    const out = execFileSync(process.execPath, ['-e', script], {
      cwd: new URL('..', import.meta.url),
      env: { ...process.env, NODE_ENV: 'test' },
      encoding: 'utf8',
    });

    expect(out.trim()).toBe('function function function');
  });
});

import {
  MAX_DAYS,
  MAX_SEARCH_LENGTH,
  NOTIFICATION_TYPES,
  PATIENT_WINDOW_DAYS,
  availabilityQuery,
  bookBody,
  check,
  loginBody,
  profileBody,
  reasonBody,
  rescheduleBody,
  searchQuery,
  waitlistBody,
} from 'clinicslot-shared';

// The contracts in clinicslot-shared describe every request the API takes, and the Angular app uses the same package.
// `check(schema, input)` gives `{ data }` for a good input and `{ error }` with a readable message for a bad one.
const id = '64b64b64b64b64b64b64b64b';
const booking = { doctorId: id, date: '2026-12-01', time: '10:30' };

describe('shared contracts', () => {
  test('the limits the rules name are shared constants', () => {
    expect([PATIENT_WINDOW_DAYS, MAX_DAYS, MAX_SEARCH_LENGTH]).toEqual([30, 31, 100]);
  });

  describe('bookBody', () => {
    test('accepts a booking and trims the reason', () => {
      expect(check(bookBody, { ...booking, reason: '  Check-up  ' })).toEqual({ data: { ...booking, reason: 'Check-up' } });
    });

    test('accepts the staff form with a patientId, and no reason', () => {
      expect(check(bookBody, { ...booking, patientId: id }).data.patientId).toBe(id);
    });

    test.each([
      ['a missing doctorId', { date: '2026-12-01', time: '10:30' }, 'doctorId'],
      ['a doctorId that is not an id', { ...booking, doctorId: 'not-an-id' }, 'doctorId'],
      ['a patientId that is an object', { ...booking, patientId: { $gt: '' } }, 'patientId'],
      ['a date that does not exist', { ...booking, date: '2027-02-30' }, 'date'],
      ['a date with the wrong shape', { ...booking, date: '1 December' }, 'date'],
      ['a time with the wrong shape', { ...booking, time: '9:30' }, 'time'],
      ['a reason longer than 500 characters', { ...booking, reason: 'a'.repeat(501) }, 'reason'],
      ['a reason that is not text', { ...booking, reason: 5 }, 'reason'],
    ])('refuses %s with a message that names the field', (_label, input, field) => {
      const result = check(bookBody, input);

      expect(result.data).toBeUndefined();
      expect(result.error).toContain(field);
    });

    test('refuses a body that is not an object', () => {
      expect(check(bookBody, null).error).toBeTruthy();
      expect(check(bookBody, 'text').error).toBeTruthy();
    });
  });

  describe('rescheduleBody', () => {
    test('takes a date and a time, and drops everything else', () => {
      expect(check(rescheduleBody, { date: '2026-12-01', time: '10:30', doctorId: id, status: 'cancelled' }).data).toEqual({
        date: '2026-12-01',
        time: '10:30',
      });
    });

    test.each([
      ['a missing date', { time: '10:30' }, 'date'],
      ['a missing time', { date: '2026-12-01' }, 'time'],
      ['a date that does not exist', { date: '2027-02-30', time: '10:30' }, 'date'],
      ['a time with the wrong shape', { date: '2026-12-01', time: '9:30' }, 'time'],
      ['a date that is an object', { date: { $gt: '' }, time: '10:30' }, 'date'],
    ])('refuses %s with a message that names the field', (_label, input, field) => {
      expect(check(rescheduleBody, input).error).toContain(field);
    });
  });

  test('the notification types are the three the brief names', () => {
    expect(NOTIFICATION_TYPES).toEqual(['appointment_cancelled', 'appointment_rescheduled', 'waitlist_promoted']);
  });

  describe('waitlistBody', () => {
    test('takes a doctor and a date, and drops everything else', () => {
      expect(check(waitlistBody, { doctorId: id, date: '2026-12-01', patient: id, time: '10:30' }).data).toEqual({
        doctorId: id,
        date: '2026-12-01',
      });
    });

    test.each([
      ['a missing doctorId', { date: '2026-12-01' }, 'doctorId'],
      ['a doctorId that is not an id', { doctorId: 'not-an-id', date: '2026-12-01' }, 'doctorId'],
      ['a missing date', { doctorId: id }, 'date'],
      ['a date that does not exist', { doctorId: id, date: '2027-02-30' }, 'date'],
      ['a date that is an object', { doctorId: id, date: { $gt: '' } }, 'date'],
    ])('refuses %s with a message that names the field', (_label, input, field) => {
      expect(check(waitlistBody, input).error).toContain(field);
    });
  });

  describe('profileBody', () => {
    test('keeps only name, email and timezone, trimmed, with the email in lower case', () => {
      const result = check(profileBody, { name: ' Asha M ', email: ' Asha@Test.dev ', timezone: 'Europe/London', role: 'admin' });

      expect(result.data).toEqual({ name: 'Asha M', email: 'asha@test.dev', timezone: 'Europe/London' });
    });

    test.each([
      ['an empty name', { name: '' }, 'name'],
      ['a name over 100 characters', { name: 'a'.repeat(101) }, 'name'],
      ['an email without an @', { email: 'asha' }, 'email'],
      ['an unknown time zone', { timezone: 'Mars/Phobos' }, 'timezone'],
    ])('refuses %s', (_label, input, field) => {
      expect(check(profileBody, input).error).toContain(field);
    });
  });

  describe('queries and the other bodies', () => {
    test('availabilityQuery takes a real date and days from 1 to 31, both optional', () => {
      expect(check(availabilityQuery, {}).data).toEqual({});
      expect(check(availabilityQuery, { date: '2028-02-29', days: '31' }).data).toEqual({ date: '2028-02-29', days: '31' });
    });

    test.each([['0'], ['32'], ['1.5'], ['abc']])('availabilityQuery refuses days=%s', (days) => {
      expect(check(availabilityQuery, { days }).error).toContain('days');
    });

    test('availabilityQuery refuses a date that does not exist, and a list of dates', () => {
      expect(check(availabilityQuery, { date: '2027-02-30' }).error).toContain('date');
      expect(check(availabilityQuery, { date: ['2026-12-01', '2026-12-02'] }).error).toContain('date');
    });

    test('searchQuery takes one piece of text of at most 100 characters, and nothing', () => {
      expect(check(searchQuery, {}).data).toEqual({});
      expect(check(searchQuery, { q: 'kav' }).data).toEqual({ q: 'kav' });
      expect(check(searchQuery, { q: 'a'.repeat(101) }).error).toContain('q');
      expect(check(searchQuery, { q: ['a', 'b'] }).error).toContain('q');
    });

    test('reasonBody trims the reason, allows none, and caps it at 500 characters', () => {
      expect(check(reasonBody, { reason: ' flu ' }).data).toEqual({ reason: 'flu' });
      expect(check(reasonBody, {}).data).toEqual({});
      expect(check(reasonBody, { reason: 'a'.repeat(501) }).error).toContain('reason');
    });

    test('loginBody needs an email and a password, both text', () => {
      expect(check(loginBody, { email: 'a@b.dev', password: 'x' }).data).toEqual({ email: 'a@b.dev', password: 'x' });
      expect(check(loginBody, { email: 'a@b.dev' }).error).toContain('password');
      expect(check(loginBody, { email: 5, password: 'x' }).error).toContain('email');
    });
  });
});

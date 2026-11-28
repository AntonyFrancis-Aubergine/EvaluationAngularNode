import type User from '../models/User.ts';
import { HttpError, isDuplicateKeyError } from '../errors.ts';

type Profile = InstanceType<typeof User>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isTimeZone(value: string) {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

// A user may change only their own name, email and time zone. Everything else in the body (role, passwordHash, _id,
// timestamps) belongs to the server and is ignored, and each value is checked before it is stored (rule 1).
async function updateProfile(user: Profile, body: unknown) {
  const input = typeof body === 'object' && body !== null ? body : {};

  if ('name' in input) {
    if (typeof input.name !== 'string' || !input.name.trim() || input.name.trim().length > 100) {
      throw new HttpError(400, 'VALIDATION', 'name must be text of 1 to 100 characters.');
    }
    user.name = input.name.trim();
  }
  if ('email' in input) {
    if (typeof input.email !== 'string' || !EMAIL_RE.test(input.email.trim())) {
      throw new HttpError(400, 'VALIDATION', 'email must look like name@example.com.');
    }
    user.email = input.email.trim().toLowerCase();
  }
  if ('timezone' in input) {
    if (typeof input.timezone !== 'string' || !isTimeZone(input.timezone)) {
      throw new HttpError(400, 'VALIDATION', 'timezone must be a time zone such as Europe/London.');
    }
    user.timezone = input.timezone;
  }

  try {
    await user.save();
  } catch (err) {
    if (isDuplicateKeyError(err)) throw new HttpError(409, 'EMAIL_TAKEN', 'That email is already in use.');
    throw err;
  }
  return user;
}

export { updateProfile };

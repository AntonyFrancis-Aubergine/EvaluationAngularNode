import type User from '../models/User.ts';
import { HttpError, isDuplicateKeyError } from '../errors.ts';
import type { ProfileBody } from '../../../shared/contracts.ts';

type Profile = InstanceType<typeof User>;

// A user may change only their own name, email and time zone. The contract (shared/contracts.ts) has already checked each
// value and dropped everything else in the body (role, passwordHash, _id, timestamps), which belongs to the server (rule 1).
async function updateProfile(user: Profile, input: ProfileBody) {
  if (input.name !== undefined) user.name = input.name;
  if (input.email !== undefined) user.email = input.email;
  if (input.timezone !== undefined) user.timezone = input.timezone;

  try {
    await user.save();
  } catch (err) {
    if (isDuplicateKeyError(err)) throw new HttpError(409, 'EMAIL_TAKEN', 'That email is already in use.');
    throw err;
  }
  return user;
}

export { updateProfile };

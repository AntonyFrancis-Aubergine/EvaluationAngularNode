import * as z from 'zod/mini';
import { MAX_NAME_LENGTH, isTimeZone } from 'clinicslot-shared/common';

// PATCH /api/users/me: only these three fields can be changed; anything else in the body is dropped (A-005).
const nameMessage = `name must be text of 1 to ${MAX_NAME_LENGTH} characters.`;
export const profileBody = z.object({
  name: z.optional(z.string(nameMessage).check(z.trim(), z.minLength(1, nameMessage), z.maxLength(MAX_NAME_LENGTH, nameMessage))),
  email: z.optional(
    z
      .string('email must look like name@example.com.')
      .check(z.trim(), z.toLowerCase(), z.regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'email must look like name@example.com.')),
  ),
  timezone: z.optional(
    z.string('timezone must be a time zone such as Europe/London.').check(
      z.refine(isTimeZone, 'timezone must be a time zone such as Europe/London.'),
    ),
  ),
});

export type ProfileBody = z.infer<typeof profileBody>;

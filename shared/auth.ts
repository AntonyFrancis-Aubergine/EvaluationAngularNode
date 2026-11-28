import * as z from 'zod/mini';

// POST /api/auth/login
const loginMessage = 'Enter your email and password.';
export const loginBody = z.object({ email: z.string(loginMessage), password: z.string(loginMessage) });

export type LoginBody = z.infer<typeof loginBody>;

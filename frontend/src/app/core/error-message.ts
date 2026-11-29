import { HttpErrorResponse } from '@angular/common/http';
import type { ApiError } from './models';

// What a failed request shows: the text, and whether trying again can help (no connection or a server error, not a 4xx)
export interface AppError {
  message: string;
  temporary: boolean;
}

export function errorMessage(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) return 'Cannot reach the server. Check that the API is running.';
    const body = err.error as ApiError | null;
    if (body?.error?.message) return body.error.message;
  }
  return 'Something went wrong. Try again.';
}

export function isTemporary(err: unknown): boolean {
  return err instanceof HttpErrorResponse && (err.status === 0 || err.status >= 500);
}

export function toAppError(err: unknown): AppError {
  return { message: errorMessage(err), temporary: isTemporary(err) };
}

// A request's answer as a value instead of a thrown error, for code that keeps both outcomes in signals.
export type Loaded<T> = { data: T } | { error: AppError };

export async function attempt<T>(request: Promise<T>): Promise<Loaded<T>> {
  try {
    return { data: await request };
  } catch (err) {
    return { error: toAppError(err) };
  }
}

import { HttpErrorResponse } from '@angular/common/http';
import type { ApiError } from './models';

export function errorMessage(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) return 'Cannot reach the server. Check that the API is running.';
    const body = err.error as ApiError | null;
    if (body?.error?.message) return body.error.message;
  }
  return 'Something went wrong. Try again.';
}

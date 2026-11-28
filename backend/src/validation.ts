import { check } from '../../shared/contracts.ts';
import { HttpError } from './errors.ts';

type Contract = Parameters<typeof check>[0];

// Checks a request body or query against a contract from shared/contracts.ts. A bad one is a 400 VALIDATION with the
// contract's message; a good one comes back typed, trimmed, and without the fields the contract does not name.
export function parse<S extends Contract>(schema: S, input: unknown) {
  const result = check(schema, input);
  if (result.error !== undefined) throw new HttpError(400, 'VALIDATION', result.error);
  return result.data;
}

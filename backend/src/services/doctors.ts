import Doctor from '../models/Doctor.ts';
import { HttpError } from '../errors.ts';

const MAX_SEARCH_LENGTH = 100;

// The search text is plain text: regular-expression characters in it mean themselves.
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Active doctors, optionally filtered by part of the name (any case). The query value arrives as text, a list or an object.
async function searchDoctors(q: unknown) {
  if (q !== undefined && typeof q !== 'string') {
    throw new HttpError(400, 'VALIDATION', 'q must be a single piece of text.');
  }
  if (q !== undefined && q.length > MAX_SEARCH_LENGTH) {
    throw new HttpError(400, 'VALIDATION', `q must be ${MAX_SEARCH_LENGTH} characters or fewer.`);
  }
  const filter: { active: boolean; name?: RegExp } = { active: true };
  if (q) filter.name = new RegExp(escapeRegExp(q), 'i');
  return Doctor.find(filter).sort({ name: 1 });
}

export { searchDoctors };

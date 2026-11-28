import Doctor from '../models/Doctor.ts';

// The search text is plain text: regular-expression characters in it mean themselves.
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Active doctors, optionally filtered by part of the name (any case). The text was checked by the contract.
async function searchDoctors(q?: string) {
  const filter: { active: boolean; name?: RegExp } = { active: true };
  if (q) filter.name = new RegExp(escapeRegExp(q), 'i');
  return Doctor.find(filter).sort({ name: 1 });
}

export { searchDoctors };

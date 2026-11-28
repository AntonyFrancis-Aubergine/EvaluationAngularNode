import config from '../config.ts';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;

// Turns a clinic-local date ("2026-12-01") and time ("10:30") into a Date.
function toInstant(date: string, time: string): Date {
  // FIXME(rule 3): read in the server's time zone, not the clinic's, so every booked and listed slot shifts on a non-IST server
  return new Date(`${date}T${time}:00`);
}

const partsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: config.clinicTz,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: 'numeric',
  minute: 'numeric',
  hourCycle: 'h23',
});

interface ClinicParts {
  date: string;
  hour: number;
  minute: number;
}

// Clinic-local calendar parts for an instant.
function clinicParts(instant: Date): ClinicParts {
  const parts: Record<string, string> = Object.fromEntries(
    partsFormatter.formatToParts(instant).map((p) => [p.type, p.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
    minute: Number(parts.minute),
  };
}

function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function formatMinutes(total: number): string {
  const h = String(Math.floor(total / 60)).padStart(2, '0');
  const m = String(total % 60).padStart(2, '0');
  return `${h}:${m}`;
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function todayInClinic(): string {
  return clinicParts(new Date()).date;
}

export {
  DATE_RE,
  TIME_RE,
  toInstant,
  clinicParts,
  minutesOf,
  formatMinutes,
  addDays,
  todayInClinic,
};

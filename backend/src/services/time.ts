import config from '../config.ts';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;

// Turns a clinic-local date ("2026-12-01") and time ("10:30") into a Date, whatever zone the server runs in.
// The clinic is fixed at Asia/Kolkata (UTC+05:30, no daylight saving). Anything that is not a real date and time gives an Invalid Date.
function toInstant(date: string, time: string): Date {
  return new Date(`${date}T${time}:00+05:30`);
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

// An instant as "Mon 31 Dec, 23:30" on the clock of the given IANA time zone: the same text the Angular app shows.
function formatInZone(instant: Date, timeZone: string): string {
  const parts: Record<string, string> = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(instant)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.weekday} ${parts.day} ${parts.month}, ${parts.hour}:${parts.minute}`;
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
  formatInZone,
};

// Shows an instant as "Mon 31 Dec, 23:30" on the clock of the given IANA time zone (for example the
// user's profile time zone). Angular's date pipe cannot do this: it takes offsets, not zone names.
export function formatWhen(instant: string, timeZone: string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(instant))
      .map((p) => [p.type, p.value]),
  );
  return `${parts['weekday']} ${parts['day']} ${parts['month']}, ${parts['hour']}:${parts['minute']}`;
}

// Today's date on the clinic's calendar (Asia/Kolkata), as YYYY-MM-DD
export function clinicToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

export function clinicDayPlus(days: number): string {
  const day = new Date(`${clinicToday()}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

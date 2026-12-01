/**
 * How far the known collection dates reach ("calendar end"), as an early warning that the
 * upstream has not published the next period yet - or that a yearly ICS link needs renewing.
 * Same for every data source; computed from the cached upcoming dates, no upstream request.
 */

/** Below this many days of known dates the calendar counts as "expiring". */
export const CALENDAR_EXPIRING_DAYS = 21;

export interface CalendarHorizon {
  /** Last known collection day, YYYY-MM-DD; "" when no upcoming date is known. */
  end: string;
  /** Calendar days from today to `end`; -1 when no upcoming date is known. */
  daysLeft: number;
  /** daysLeft below CALENDAR_EXPIRING_DAYS (also when nothing is known any more). */
  expiring: boolean;
}

function localIsoDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Whole calendar days between two local dates (DST-safe). */
function daysBetween(fromIso: string, toIso: string): number {
  const [a, b] = [fromIso, toIso].map((s) => {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  });
  return Math.round((b - a) / 86_400_000);
}

export function calendarHorizon(upcoming: Record<string, string[]> | undefined, now: Date = new Date()): CalendarHorizon {
  const today = localIsoDay(now);
  let end = "";
  for (const days of Object.values(upcoming ?? {})) {
    for (const d of days ?? []) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d >= today && d > end) end = d;
    }
  }
  const daysLeft = end ? daysBetween(today, end) : -1;
  return { end, daysLeft, expiring: daysLeft < CALENDAR_EXPIRING_DAYS };
}

/** YYYY-MM-DD → DD.MM.YYYY (the date format of the other outputs). */
export function isoToDatum(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : "";
}

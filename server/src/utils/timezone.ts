/**
 * IANA timezone, quiet-hours deferral, and DST-safe scheduling helpers using standard Intl APIs.
 */

export interface LocalDateTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  /** YYYY-MM-DD formatted in the target IANA timezone */
  dateKey: string;
}

export function isValidIanaTimezone(timezone: string): boolean {
  if (!timezone || typeof timezone !== 'string' || timezone.length > 64) {
    return false;
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function normalizeTimezone(timezone?: string | null): string {
  if (timezone && isValidIanaTimezone(timezone)) {
    return timezone;
  }
  return 'UTC';
}

export function getLocalTimeParts(date: Date, timezone: string): LocalDateTimeParts {
  const tz = normalizeTimezone(timezone);
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const parts = fmt.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') {
      map[p.type] = p.value;
    }
  }

  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  let hour = Number(map.hour);
  if (hour === 24) hour = 0;
  const minute = Number(map.minute);
  const second = Number(map.second);

  const dateKey = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { year, month, day, hour, minute, second, dateKey };
}

export function parseHhMmToMinutes(hhmm: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec((hhmm || '').trim());
  if (!match) {
    throw new Error(`Invalid HH:mm time value: "${hhmm}"`);
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

export function isWithinQuietHours(
  localMinutes: number,
  startMinutes: number,
  endMinutes: number
): boolean {
  if (startMinutes === endMinutes) return false;
  if (startMinutes < endMinutes) {
    // Daytime window e.g. 12:00 -> 14:00
    return localMinutes >= startMinutes && localMinutes < endMinutes;
  }
  // Overnight window e.g. 22:00 -> 07:00
  return localMinutes >= startMinutes || localMinutes < endMinutes;
}

/**
 * If `now` falls inside user's quiet-hours window in their IANA timezone,
 * returns the exact future Date when quiet hours end (handles DST transitions safely).
 * Returns null if not currently in quiet hours.
 */
export function computeQuietHoursDeferral(
  now: Date,
  settings: {
    timezone?: string | null;
    quietHoursEnabled: boolean;
    quietHoursStart: string;
    quietHoursEnd: string;
  }
): Date | null {
  if (!settings.quietHoursEnabled) return null;

  const tz = normalizeTimezone(settings.timezone);
  const startMin = parseHhMmToMinutes(settings.quietHoursStart);
  const endMin = parseHhMmToMinutes(settings.quietHoursEnd);
  if (startMin === endMin) return null;

  const parts = getLocalTimeParts(now, tz);
  const localMin = parts.hour * 60 + parts.minute;
  if (!isWithinQuietHours(localMin, startMin, endMin)) {
    return null;
  }

  // Step forward in 5-minute increments up to 24h (then refine by 1 min) to locate exact quietHoursEnd instant across any DST shift.
  const baseMs = Math.floor(now.getTime() / 60_000) * 60_000;
  for (let offsetMin = 1; offsetMin <= 24 * 60 + 120; offsetMin++) {
    const candidate = new Date(baseMs + offsetMin * 60_000);
    const cParts = getLocalTimeParts(candidate, tz);
    const cMin = cParts.hour * 60 + cParts.minute;
    if (!isWithinQuietHours(cMin, startMin, endMin)) {
      return candidate;
    }
  }

  return new Date(now.getTime() + 60 * 60_000);
}

/**
 * Converts a local (year, month, day, hour, minute=0) in `timezone` into a UTC Date.
 * Uses iterative approximation to handle DST spring-forward gaps and fall-back folds reliably.
 */
export function zonedDateTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timezone: string
): Date {
  const tz = normalizeTimezone(timezone);
  const targetUtcApprox = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let guess = targetUtcApprox;

  for (let i = 0; i < 4; i++) {
    const actual = getLocalTimeParts(new Date(guess), tz);
    const actualAsUtc = Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute, 0, 0);
    const diffMs = targetUtcApprox - actualAsUtc;
    if (diffMs === 0) break;
    guess += diffMs;
  }

  // If spring-forward skipped the exact hour (e.g. 02:00 doesn't exist), push cleanly into the next valid hour
  const check = getLocalTimeParts(new Date(guess), tz);
  if (check.hour < hour && check.day === day) {
    guess += (hour - check.hour) * 60 * 60_000;
  }

  return new Date(guess);
}

/**
 * Schedules a reminder `offsetDays` from `baseDate` (in `timezone` calendar days) at `sendHour`:00 in `timezone`.
 */
export function addCalendarDaysAtHourInTz(
  baseDate: Date,
  offsetDays: number,
  sendHour: number,
  timezone: string
): Date {
  const tz = normalizeTimezone(timezone);
  const startParts = getLocalTimeParts(baseDate, tz);
  const shiftedUtcDate = new Date(Date.UTC(startParts.year, startParts.month - 1, startParts.day + offsetDays));
  return zonedDateTimeToUtc(
    shiftedUtcDate.getUTCFullYear(),
    shiftedUtcDate.getUTCMonth() + 1,
    shiftedUtcDate.getUTCDate(),
    sendHour,
    0,
    tz
  );
}

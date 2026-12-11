import { describe, it, expect } from 'vitest';
import {
  addCalendarDaysAtHourInTz,
  computeQuietHoursDeferral,
  getLocalTimeParts,
  isValidIanaTimezone,
  zonedDateTimeToUtc,
} from '../../src/utils/timezone.js';
import {
  NOTIFICATION_EVENT_TYPES,
  NOTIFICATION_EVENT_CATALOGUE,
  sanitizeRelativeLinkPath,
} from '../../src/constants/notification-events.js';

describe('Sub-Phase 8B/8C — Timezone/DST Helpers & Notification Event Catalogue', () => {
  it('validates IANA timezones cleanly', () => {
    expect(isValidIanaTimezone('America/New_York')).toBe(true);
    expect(isValidIanaTimezone('Asia/Kolkata')).toBe(true);
    expect(isValidIanaTimezone('UTC')).toBe(true);
    expect(isValidIanaTimezone('Mars/Olympus_Mons')).toBe(false);
    expect(isValidIanaTimezone('')).toBe(false);
  });

  it('handles US DST spring-forward (2026-03-08) and fall-back (2026-11-01) accurately in calendar scheduling', () => {
    // 2026-03-07 14:00 UTC = 09:00 EST (UTC-5) in America/New_York
    const beforeSpringForward = zonedDateTimeToUtc(2026, 3, 7, 9, 0, 'America/New_York');
    expect(beforeSpringForward.toISOString()).toBe('2026-03-07T14:00:00.000Z');

    // +2 calendar days at 09:00 America/New_York spans DST jump -> 2026-03-09 09:00 EDT (UTC-4 = 13:00Z)
    const afterSpringForward = addCalendarDaysAtHourInTz(beforeSpringForward, 2, 9, 'America/New_York');
    expect(afterSpringForward.toISOString()).toBe('2026-03-09T13:00:00.000Z');
    const springLocal = getLocalTimeParts(afterSpringForward, 'America/New_York');
    expect(springLocal.hour).toBe(9);
    expect(springLocal.dateKey).toBe('2026-03-09');

    // Fall-back: 2026-10-31 09:00 EDT (UTC-4 = 13:00Z) + 2 days -> 2026-11-02 09:00 EST (UTC-5 = 14:00Z)
    const beforeFallBack = zonedDateTimeToUtc(2026, 10, 31, 9, 0, 'America/New_York');
    const afterFallBack = addCalendarDaysAtHourInTz(beforeFallBack, 2, 9, 'America/New_York');
    expect(afterFallBack.toISOString()).toBe('2026-11-02T14:00:00.000Z');
  });

  it('computes quiet-hours overnight & daytime deferrals accurately across timezones', () => {
    // 23:30 America/New_York on 2026-12-01 (EST, UTC-5) -> 2026-12-02T04:30:00Z; quiet hours 22:00..07:00
    const lateNy = new Date('2026-12-02T04:30:00.000Z');
    const wakeUp = computeQuietHoursDeferral(lateNy, {
      timezone: 'America/New_York',
      quietHoursEnabled: true,
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
    });
    expect(wakeUp).not.toBeNull();
    // 07:00 EST = 12:00Z
    expect(wakeUp!.toISOString()).toBe('2026-12-02T12:00:00.000Z');

    // 14:00 America/New_York is outside 22:00..07:00
    const afternoonNy = new Date('2026-12-02T19:00:00.000Z');
    const noDefer = computeQuietHoursDeferral(afternoonNy, {
      timezone: 'America/New_York',
      quietHoursEnabled: true,
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
    });
    expect(noDefer).toBeNull();
  });

  it('handles day/month boundaries and DST transitions across UTC, Asia/Kolkata, America/Los_Angeles, and Pacific/Auckland', () => {
    const cases = [
      // Month boundary Jan 31 -> Feb 1 in UTC
      {
        tz: 'UTC',
        base: new Date('2026-01-31T23:30:00.000Z'),
        offsetDays: 1,
        sendHour: 9,
        expectedDateKey: '2026-02-01',
        expectedUtc: '2026-02-01T09:00:00.000Z',
      },
      // Month boundary in Asia/Kolkata (UTC+05:30): 2026-01-31T20:00Z is already 2026-02-01 01:30 IST
      {
        tz: 'Asia/Kolkata',
        base: new Date('2026-01-31T20:00:00.000Z'),
        offsetDays: 1,
        sendHour: 9,
        expectedDateKey: '2026-02-02',
        expectedUtc: '2026-02-02T03:30:00.000Z',
      },
      // America/Los_Angeles spring-forward (2026-03-08 02:00 PST -> 03:00 PDT)
      {
        tz: 'America/Los_Angeles',
        base: new Date('2026-03-07T17:00:00.000Z'), // 09:00 PST
        offsetDays: 2,
        sendHour: 9,
        expectedDateKey: '2026-03-09',
        expectedUtc: '2026-03-09T16:00:00.000Z', // 09:00 PDT (UTC-7)
      },
      // America/Los_Angeles fall-back (2026-11-01 02:00 PDT -> 01:00 PST)
      {
        tz: 'America/Los_Angeles',
        base: new Date('2026-10-31T16:00:00.000Z'), // 09:00 PDT
        offsetDays: 2,
        sendHour: 9,
        expectedDateKey: '2026-11-02',
        expectedUtc: '2026-11-02T17:00:00.000Z', // 09:00 PST (UTC-8)
      },
      // Pacific/Auckland spring-forward (2026-09-27 02:00 NZST -> 03:00 NZDT)
      {
        tz: 'Pacific/Auckland',
        base: new Date('2026-09-26T21:00:00.000Z'), // 2026-09-27 09:00 NZDT? Wait: 2026-09-26 21:00Z = Sep 27 10:00 NZDT (after 02:00 jump)
        offsetDays: 1,
        sendHour: 9,
        expectedDateKey: '2026-09-28',
        expectedUtc: '2026-09-27T20:00:00.000Z', // Sep 28 09:00 NZDT (UTC+13)
      },
      // Pacific/Auckland fall-back (2026-04-05 03:00 NZDT -> 02:00 NZST) & month boundary
      {
        tz: 'Pacific/Auckland',
        base: new Date('2026-04-04T20:00:00.000Z'), // Apr 5 08:00 NZST? Wait: 2026-04-04T20:00Z is Apr 5 08:00 NZST (after 03:00 fall-back)
        offsetDays: 1,
        sendHour: 9,
        expectedDateKey: '2026-04-06',
        expectedUtc: '2026-04-05T21:00:00.000Z', // Apr 6 09:00 NZST (UTC+12)
      },
    ];

    for (const c of cases) {
      const scheduled = addCalendarDaysAtHourInTz(c.base, c.offsetDays, c.sendHour, c.tz);
      expect(scheduled.toISOString(), `${c.tz} UTC`).toBe(c.expectedUtc);
      const local = getLocalTimeParts(scheduled, c.tz);
      expect(local.dateKey, `${c.tz} dateKey`).toBe(c.expectedDateKey);
      expect(local.hour, `${c.tz} hour`).toBe(c.sendHour);
    }

    // Quiet hours end across UTC, Asia/Kolkata, America/Los_Angeles, Pacific/Auckland
    const aucklandQuiet = computeQuietHoursDeferral(new Date('2026-09-26T11:30:00.000Z'), {
      timezone: 'Pacific/Auckland', // 2026-09-26 23:30 NZST -> wakes at 2026-09-27 07:00 NZDT (after 02:00->03:00 DST jump!)
      quietHoursEnabled: true,
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
    });
    expect(aucklandQuiet).not.toBeNull();
    expect(getLocalTimeParts(aucklandQuiet!, 'Pacific/Auckland').hour).toBe(7);
    expect(aucklandQuiet!.toISOString()).toBe('2026-09-26T18:00:00.000Z'); // 07:00 NZDT (UTC+13)

    const istOutside = computeQuietHoursDeferral(new Date('2026-01-31T20:00:00.000Z'), {
      timezone: 'Asia/Kolkata', // 01:30 IST -> inside 22:00..07:00
      quietHoursEnabled: true,
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
    });
    expect(istOutside).not.toBeNull();
    expect(istOutside!.toISOString()).toBe('2026-02-01T01:30:00.000Z'); // 07:00 IST (UTC+5:30)
  });

  it('exposes the typed 15-event notification catalogue and enforces relative-path deep link validation', () => {
    expect(NOTIFICATION_EVENT_TYPES).toHaveLength(15);
    for (const evt of NOTIFICATION_EVENT_TYPES) {
      expect(NOTIFICATION_EVENT_CATALOGUE[evt]).toBeDefined();
      expect(NOTIFICATION_EVENT_CATALOGUE[evt].label.length).toBeGreaterThan(2);
    }

    expect(sanitizeRelativeLinkPath('/app/agreements/123e4567-e89b-12d3-a456-426614174000')).toBe(
      '/app/agreements/123e4567-e89b-12d3-a456-426614174000'
    );
    expect(sanitizeRelativeLinkPath('/app/notifications?unreadOnly=true')).toBe(
      '/app/notifications?unreadOnly=true'
    );
    expect(sanitizeRelativeLinkPath('https://evil.example/phish')).toBeNull();
    expect(sanitizeRelativeLinkPath('//evil.example/phish')).toBeNull();
    expect(sanitizeRelativeLinkPath('/app/agreements/123#secret')).toBeNull();
    expect(sanitizeRelativeLinkPath('/sign#rawtoken')).toBeNull();
    expect(sanitizeRelativeLinkPath('javascript:alert(1)')).toBeNull();
  });
});

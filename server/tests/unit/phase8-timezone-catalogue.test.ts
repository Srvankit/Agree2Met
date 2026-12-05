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

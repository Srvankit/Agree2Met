import { z } from 'zod';
import { isValidIanaTimezone } from '../../utils/timezone.js';
import { isValidNotificationEventType } from '../../constants/notification-events.js';

const hhmmRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const listNotificationsQuerySchema = z.object({
  unreadOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  eventType: z
    .string()
    .max(64)
    .refine((v) => isValidNotificationEventType(v), 'Unknown notification event type')
    .optional(),
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const updatePreferencesSchema = z
  .object({
    settings: z
      .object({
        timezone: z
          .string()
          .min(1)
          .max(64)
          .refine((tz) => isValidIanaTimezone(tz), 'Invalid IANA timezone identifier')
          .optional(),
        digestMode: z.enum(['IMMEDIATE', 'DAILY_DIGEST']).optional(),
        digestHour: z.number().int().min(0).max(23).optional(),
        quietHoursEnabled: z.boolean().optional(),
        quietHoursStart: z.string().regex(hhmmRegex, 'Quiet hours start must be HH:mm').optional(),
        quietHoursEnd: z.string().regex(hhmmRegex, 'Quiet hours end must be HH:mm').optional(),
      })
      .optional(),
    events: z
      .array(
        z.object({
          eventType: z
            .string()
            .max(64)
            .refine((v) => isValidNotificationEventType(v), 'Unknown notification event type'),
          inAppEnabled: z.boolean(),
          emailEnabled: z.boolean(),
        })
      )
      .max(50)
      .optional(),
  })
  .refine((d) => Boolean(d.settings || (d.events && d.events.length > 0)), {
    message: 'At least settings or events updates must be provided.',
  });

export const createReminderSchema = z.object({
  agreementPartyId: z.string().uuid().optional(),
  recipientType: z.enum(['SIGNER', 'CREATOR']).optional(),
  scheduledFor: z.string().datetime({ offset: true }).max(64).or(z.string().min(4).max(64)),
  message: z.string().max(500).optional(),
});

export const listRemindersQuerySchema = z.object({
  from: z.string().max(64).optional(),
  to: z.string().max(64).optional(),
  status: z.enum(['PENDING', 'PROCESSING', 'SENT', 'FAILED', 'CANCELLED']).optional(),
  limit: z.coerce.number().int().min(1).max(250).optional(),
});

export const updateOrgReminderDefaultsSchema = z.object({
  enabled: z.boolean().optional(),
  signingReminderDays: z.array(z.number().int().min(1).max(90)).min(1).max(10).optional(),
  expirationReminderDays: z.array(z.number().int().min(1).max(90)).min(1).max(10).optional(),
  maxDailyPerSigner: z.number().int().min(1).max(10).optional(),
  defaultSendHour: z.number().int().min(0).max(23).optional(),
});

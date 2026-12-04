import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../../src/app.js';
import {
  listAgreementsQuerySchema,
  finalizeAgreementSchema,
  paymentTermsInputSchema,
  bulkAgreementActionSchema,
} from '../../src/validators/agreement.validator.js';
import {
  createReminderSchema,
  listRemindersQuerySchema,
  updateOrgReminderDefaultsSchema,
  updatePreferencesSchema,
} from '../../src/api/validators/notification.validator.js';
import { analyticsOverviewQuerySchema } from '../../src/validators/analytics.validator.js';
import { acceptInvitationSchema } from '../../src/validators/organization.validator.js';
import { changePasswordSchema, deleteAccountSchema } from '../../src/validators/user.validator.js';

describe('Zod GHSA-mrhx-c7xc-m3w5 Defense-in-Depth: Collection & String Bounds + Body Size Cap', () => {
  it('rejects oversized arrays beyond explicit .max() limits in agreement, payment milestone, notification, and reminder schemas', () => {
    const party = { name: 'Signer', email: 'signer@example.com', role: 'SIGNER' as const };
    const clause = { sectionNumber: '1.0', title: 'Clause', content: 'Body' };

    const tooManyParties = finalizeAgreementSchema.safeParse({
      title: 'Test',
      categoryId: '123e4567-e89b-12d3-a456-426614174000',
      parties: Array.from({ length: 21 }, (_, i) => ({ ...party, email: `s${i}@example.com` })),
      clauses: [clause],
    });
    expect(tooManyParties.success).toBe(false);

    const tooManyClauses = finalizeAgreementSchema.safeParse({
      title: 'Test',
      categoryId: '123e4567-e89b-12d3-a456-426614174000',
      parties: [party],
      clauses: Array.from({ length: 201 }, () => clause),
    });
    expect(tooManyClauses.success).toBe(false);

    const tooManyMilestones = paymentTermsInputSchema.safeParse({
      milestones: Array.from({ length: 51 }, (_, i) => ({ name: `M${i}`, percentage: 1 })),
    });
    expect(tooManyMilestones.success).toBe(false);

    const tooManyBulkIds = bulkAgreementActionSchema.safeParse({
      action: 'archive',
      agreementIds: Array.from({ length: 101 }, () => '123e4567-e89b-12d3-a456-426614174000'),
    });
    expect(tooManyBulkIds.success).toBe(false);

    const tooManyReminderDays = updateOrgReminderDefaultsSchema.safeParse({
      signingReminderDays: Array.from({ length: 11 }, (_, i) => i + 1),
    });
    expect(tooManyReminderDays.success).toBe(false);

    const tooManyPrefEvents = updatePreferencesSchema.safeParse({
      events: Array.from({ length: 51 }, () => ({
        eventType: 'AGREEMENT_SENT',
        inAppEnabled: true,
        emailEnabled: true,
      })),
    });
    expect(tooManyPrefEvents.success).toBe(false);
  });

  it('rejects oversized string inputs beyond explicit .max() limits across validators', () => {
    expect(listAgreementsQuerySchema.safeParse({ search: 'a'.repeat(201) }).success).toBe(false);
    expect(analyticsOverviewQuerySchema.safeParse({ timezone: 'a'.repeat(65) }).success).toBe(false);
    expect(acceptInvitationSchema.safeParse({ token: 't'.repeat(256) }).success).toBe(false);
    expect(changePasswordSchema.safeParse({ currentPassword: 'p'.repeat(129), newPassword: 'ValidPassword#1234' }).success).toBe(false);
    expect(deleteAccountSchema.safeParse({ confirmation: 'DELETE', password: 'p'.repeat(129) }).success).toBe(false);
    expect(createReminderSchema.safeParse({ scheduledFor: '2'.repeat(65) }).success).toBe(false);
    expect(listRemindersQuerySchema.safeParse({ from: '2'.repeat(65) }).success).toBe(false);
  });

  it('rejects HTTP JSON payloads larger than 1MB at Express body parser before Zod runs (413 Payload Too Large)', async () => {
    const oversizedPayload = { data: 'x'.repeat(1_200_000) };
    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send(oversizedPayload);
    expect(res.status).toBe(413);
  });
});

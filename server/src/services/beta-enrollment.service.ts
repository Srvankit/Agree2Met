import type { Prisma } from '@prisma/client';
import { env } from '../config/env.js';
import { isEmailSignupAllowedByList } from './auth.service.js';

// Fixed 64-bit advisory lock key for atomic beta signup enrollment checks.
const BETA_ENROLLMENT_LOCK_KEY = 927410519;

/**
 * Atomically enforces enrollment mode, BETA_MAX_USERS, and BETA_MAX_SIGNUPS_PER_HOUR
 * inside an active Prisma transaction so concurrent registration requests cannot
 * exceed the configured caps.
 */
export async function assertBetaEnrollmentAllowed(
  tx: Prisma.TransactionClient,
  input: { email: string; hasValidInvitation?: boolean },
): Promise<boolean> {
  const mode = env.REGISTRATION_MODE;
  if (mode === 'closed') {
    return false;
  }

  if (mode === 'invite-only') {
    if (input.hasValidInvitation || isEmailSignupAllowedByList(input.email)) {
      return true;
    }
    return false;
  }

  // REGISTRATION_MODE === 'open'
  if (!env.BETA_ENROLLMENT_ENABLED) {
    return true;
  }

  // Serialize enrollment checks across concurrent requests/instances.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${BETA_ENROLLMENT_LOCK_KEY})`;

  const oneHourAgo = new Date(Date.now() - 3_600_000);
  const [totalUsers, recentUsers] = await Promise.all([
    tx.user.count(),
    tx.user.count({ where: { createdAt: { gte: oneHourAgo } } }),
  ]);

  if (totalUsers >= env.BETA_MAX_USERS) {
    return false;
  }
  if (recentUsers >= env.BETA_MAX_SIGNUPS_PER_HOUR) {
    return false;
  }
  return true;
}

export async function getBetaEnrollmentSummary(): Promise<{
  mode: string;
  betaEnrollmentEnabled: boolean;
  maxUsers: number;
  maxSignupsPerHour: number;
}> {
  return {
    mode: env.REGISTRATION_MODE,
    betaEnrollmentEnabled: env.BETA_ENROLLMENT_ENABLED,
    maxUsers: env.BETA_MAX_USERS,
    maxSignupsPerHour: env.BETA_MAX_SIGNUPS_PER_HOUR,
  };
}

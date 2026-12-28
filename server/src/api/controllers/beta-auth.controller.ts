import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { prisma } from '../../config/db.js';
import { env } from '../../config/env.js';
import { sendSuccess, sendError } from '../../utils/response.js';
import { hashToken, generateRandomToken } from '../../utils/crypto.util.js';
import { hashPassword, verifyPassword, dummyPasswordVerify } from '../../utils/password.util.js';
import { setAuthCookies } from '../../utils/cookie.util.js';
import { escapeHtml } from '../../utils/html.js';
import {
  registerSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from '../../validators/auth.validator.js';
import { GENERIC_REGISTER_MESSAGE } from '../../services/auth.service.js';
import { assertBetaEnrollmentAllowed } from '../../services/beta-enrollment.service.js';
import { securityEmailOutboxService } from '../../services/security-email-outbox.service.js';
import {
  googleOAuthService,
  OAUTH_TX_COOKIE_NAME,
} from '../../services/google-oauth.service.js';
import { vaultService } from '../../services/vault.service.js';
import { emailService } from '../../services/email.service.js';
import { z } from 'zod';

const setPasswordSchema = z.object({
  currentPassword: z.string().optional(),
  newPassword: z
    .string()
    .min(12, 'Password must be at least 12 characters long.')
    .max(128, 'Password is too long.'),
});

function getOAuthCookieOpts() {
  const isProd = env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax' as const, // Required strictly for top-level OAuth redirect callback
    path: '/api/v1/auth/oauth/google',
    maxAge: 10 * 60 * 1000,
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  };
}

export class BetaAuthController {
  public async getRegistrationConfig(_req: Request, res: Response): Promise<void> {
    sendSuccess(
      res,
      {
        mode: env.REGISTRATION_MODE,
        signupEnabled: env.REGISTRATION_MODE !== 'closed',
        inviteRequired: env.REGISTRATION_MODE === 'invite-only',
        betaProfile: true,
        betaEnrollmentEnabled: env.BETA_ENROLLMENT_ENABLED,
        googleOAuthEnabled: env.GOOGLE_OAUTH_ENABLED,
      },
      'Beta registration configuration retrieved.',
    );
  }

  public async register(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = registerSchema.parse(req.body);
      const email = parsed.email.toLowerCase().trim();

      const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
      if (existing) {
        await dummyPasswordVerify();
        sendSuccess(res, { message: GENERIC_REGISTER_MESSAGE }, GENERIC_REGISTER_MESSAGE, 202);
        return;
      }

      const passwordHash = await hashPassword(parsed.password);
      const rawToken = generateRandomToken(32);
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

      const created = await prisma.$transaction(async (tx) => {
        const allowed = await assertBetaEnrollmentAllowed(tx, { email });
        if (!allowed) return null;

        const user = await tx.user.create({
          data: {
            email,
            passwordHash,
            authProvider: 'LOCAL',
            isEmailVerified: false,
            verificationTokenHash: tokenHash,
            verificationTokenExpiresAt: expiresAt,
          },
        });

        await tx.userProfile.create({
          data: {
            userId: user.id,
            firstName: parsed.firstName.trim(),
            lastName: parsed.lastName.trim(),
            displayName: `${parsed.firstName.trim()} ${parsed.lastName.trim()}`.trim(),
          },
        });

        const org = await tx.organization.create({
          data: {
            name: `${parsed.firstName.trim()}'s Workspace`,
            slug: `personal-${user.id.slice(0, 8)}-${crypto.randomBytes(3).toString('hex')}`,
            billingEmail: email,
          },
        });

        await tx.organizationMember.create({
          data: { organizationId: org.id, userId: user.id, role: 'OWNER' },
        });

        await tx.userAuthIdentity.create({
          data: {
            userId: user.id,
            provider: 'LOCAL',
            providerSubject: user.id,
            providerEmail: email,
            emailVerified: false,
          },
        });

        return user;
      });

      if (!created) {
        await dummyPasswordVerify();
        sendSuccess(res, { message: GENERIC_REGISTER_MESSAGE }, GENERIC_REGISTER_MESSAGE, 202);
        return;
      }

      const verifyUrl = `${env.CLIENT_URL}/verify-email?token=${rawToken}`;
      const html = emailService.getBaseHtmlTemplate(
        'Verify your Agree2Met Beta account',
        `<p>Welcome to Agree2Met, ${escapeHtml(parsed.firstName.trim())}!</p>
         <p>Please verify your email address within 24 hours:</p>
         <p><a href="${escapeHtml(verifyUrl)}" class="button">Verify Email Address</a></p>
         <p>Or copy this link into your browser:<br>${escapeHtml(verifyUrl)}</p>`,
      );
      const text = `Welcome to Agree2Met!\n\nVerify your email address (expires in 24h):\n${verifyUrl}`;

      await securityEmailOutboxService.enqueueAndDispatch({
        userId: created.id,
        purpose: 'VERIFY_EMAIL',
        recipientEmail: email,
        subject: 'Verify your Agree2Met account',
        html,
        text,
        deliveryKey: securityEmailOutboxService.buildDeliveryKey('VERIFY_EMAIL', created.id, tokenHash),
        expiresAt,
      });

      sendSuccess(res, { message: GENERIC_REGISTER_MESSAGE }, GENERIC_REGISTER_MESSAGE, 201);
    } catch (err) {
      next(err);
    }
  }

  public async resendVerification(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const genericMsg =
        'If an unverified account exists for this email, a verification link has been sent.';
      const email = String(req.body?.email || '').toLowerCase().trim();
      if (!email || !email.includes('@')) {
        sendSuccess(res, { message: genericMsg }, genericMsg);
        return;
      }

      const rate = await securityEmailOutboxService.canResendVerification(email);
      if (!rate.allowed) {
        sendSuccess(res, { message: genericMsg }, genericMsg);
        return;
      }

      const user = await prisma.user.findUnique({
        where: { email },
        include: { profile: { select: { firstName: true } } },
      });
      if (!user || user.isEmailVerified) {
        await dummyPasswordVerify();
        sendSuccess(res, { message: genericMsg }, genericMsg);
        return;
      }

      const rawToken = generateRandomToken(32);
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

      await prisma.user.update({
        where: { id: user.id },
        data: {
          verificationTokenHash: tokenHash,
          verificationTokenExpiresAt: expiresAt,
        },
      });

      const verifyUrl = `${env.CLIENT_URL}/verify-email?token=${rawToken}`;
      const html = emailService.getBaseHtmlTemplate(
        'Verify your Agree2Met account',
        `<p>Hello ${escapeHtml(user.profile?.firstName || 'there')},</p>
         <p>Here is your verification link (valid for 24 hours):</p>
         <p><a href="${escapeHtml(verifyUrl)}" class="button">Verify Email Address</a></p>
         <p>Or copy this link:<br>${escapeHtml(verifyUrl)}</p>`,
      );

      await securityEmailOutboxService.enqueueAndDispatch({
        userId: user.id,
        purpose: 'VERIFY_EMAIL',
        recipientEmail: email,
        subject: 'Verify your Agree2Met account',
        html,
        text: `Verify your Agree2Met account:\n${verifyUrl}`,
        deliveryKey: securityEmailOutboxService.buildDeliveryKey('VERIFY_EMAIL', user.id, tokenHash),
        expiresAt,
      });

      sendSuccess(res, { message: genericMsg }, genericMsg);
    } catch (err) {
      next(err);
    }
  }

  public async forgotPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const genericMsg =
        'If an account exists for this email, a password reset link has been sent.';
      const parsed = forgotPasswordSchema.parse(req.body);
      const email = parsed.email.toLowerCase().trim();

      const user = await prisma.user.findUnique({ where: { email } });
      if (!user) {
        await dummyPasswordVerify();
        sendSuccess(res, { message: genericMsg }, genericMsg);
        return;
      }

      const rawToken = generateRandomToken(32);
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

      await prisma.user.update({
        where: { id: user.id },
        data: {
          passwordResetTokenHash: tokenHash,
          passwordResetExpiresAt: expiresAt,
        },
      });

      const resetUrl = `${env.CLIENT_URL}/reset-password?token=${rawToken}`;
      const html = emailService.getBaseHtmlTemplate(
        'Reset your Agree2Met password',
        `<p>A password reset was requested for your Agree2Met account.</p>
         <p>This single-use link expires in 1 hour:</p>
         <p><a href="${escapeHtml(resetUrl)}" class="button">Reset Password</a></p>
         <p>Or copy this link:<br>${escapeHtml(resetUrl)}</p>
         <p>If you did not request this, you can safely ignore this email.</p>`,
      );

      await securityEmailOutboxService.enqueueAndDispatch({
        userId: user.id,
        purpose: 'PASSWORD_RESET',
        recipientEmail: email,
        subject: 'Reset your Agree2Met password',
        html,
        text: `Reset your Agree2Met password (expires in 1 hour):\n${resetUrl}`,
        deliveryKey: securityEmailOutboxService.buildDeliveryKey('PASSWORD_RESET', user.id, tokenHash),
        expiresAt,
      });

      sendSuccess(res, { message: genericMsg }, genericMsg);
    } catch (err) {
      next(err);
    }
  }

  public async resetPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = resetPasswordSchema.parse(req.body);
      const tokenHash = hashToken(parsed.token.trim());
      const user = await prisma.user.findFirst({
        where: {
          passwordResetTokenHash: tokenHash,
          passwordResetExpiresAt: { gt: new Date() },
        },
      });
      if (!user) {
        sendError(res, 'INVALID_TOKEN', 'Password reset link is invalid or expired.', 400);
        return;
      }

      const passwordHash = await hashPassword(parsed.password);
      await prisma.$transaction([
        prisma.user.update({
          where: { id: user.id },
          data: {
            passwordHash,
            passwordResetTokenHash: null,
            passwordResetExpiresAt: null,
            failedLoginAttempts: 0,
            lockedUntil: null,
          },
        }),
        prisma.userSession.updateMany({
          where: { userId: user.id, isRevoked: false },
          data: { isRevoked: true },
        }),
        prisma.userAuthIdentity.upsert({
          where: { uq_auth_identity_user_provider: { userId: user.id, provider: 'LOCAL' } },
          update: { providerEmail: user.email, emailVerified: user.isEmailVerified },
          create: {
            userId: user.id,
            provider: 'LOCAL',
            providerSubject: user.id,
            providerEmail: user.email,
            emailVerified: user.isEmailVerified,
          },
        }),
      ]);

      sendSuccess(res, { message: 'Password updated. All previous sessions have been revoked.' }, 'Password reset successful.');
    } catch (err) {
      next(err);
    }
  }

  public startGoogleOAuth(_req: Request, res: Response, next: NextFunction): void {
    try {
      const { authUrl, cookieValue } = googleOAuthService.startFlow();
      res.cookie(OAUTH_TX_COOKIE_NAME, cookieValue, getOAuthCookieOpts());
      res.redirect(302, authUrl);
    } catch (err) {
      next(err);
    }
  }

  public startGoogleLink(req: Request, res: Response, next: NextFunction): void {
    try {
      if (!req.user) {
        sendError(res, 'UNAUTHORIZED', 'Authentication required.', 401);
        return;
      }
      const { authUrl, cookieValue } = googleOAuthService.startFlow({ linkUserId: req.user.id });
      res.cookie(OAUTH_TX_COOKIE_NAME, cookieValue, getOAuthCookieOpts());
      sendSuccess(res, { authUrl }, 'Google link authorization URL generated.');
    } catch (err) {
      next(err);
    }
  }

  public async handleGoogleCallback(req: Request, res: Response): Promise<void> {
    const clearOpts = { ...getOAuthCookieOpts() };
    delete (clearOpts as { maxAge?: number }).maxAge;
    const rawCookie = typeof req.cookies?.oauth_tx === 'string' ? req.cookies.oauth_tx : undefined;
    res.clearCookie(OAUTH_TX_COOKIE_NAME, clearOpts);

    try {
      const code = String(req.query.code || '');
      const state = String(req.query.state || '');
      const result = await googleOAuthService.handleCallback({
        code,
        state,
        rawTxCookie: rawCookie,
        userAgent: req.headers['user-agent'],
        ipAddress: req.ip,
      });

      if (result.outcome === 'authenticated') {
        setAuthCookies(res, result.accessToken, result.refreshToken, result.csrfToken);
        res.redirect(302, `${env.CLIENT_URL}/app`);
        return;
      }
      if (result.outcome === 'linked') {
        res.redirect(302, `${env.CLIENT_URL}/app/settings?google=linked`);
        return;
      }
      if (result.outcome === 'link_required') {
        res.redirect(302, `${env.CLIENT_URL}/login?reason=link_required`);
        return;
      }
      res.redirect(302, `${env.CLIENT_URL}/register?reason=enrollment_closed`);
    } catch {
      res.redirect(302, `${env.CLIENT_URL}/login?reason=oauth_failed`);
    }
  }

  public async listIdentities(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        sendError(res, 'UNAUTHORIZED', 'Authentication required.', 401);
        return;
      }
      const data = await googleOAuthService.listIdentities(req.user.id);
      sendSuccess(res, data, 'Linked authentication identities retrieved.');
    } catch (err) {
      next(err);
    }
  }

  public async unlinkGoogle(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        sendError(res, 'UNAUTHORIZED', 'Authentication required.', 401);
        return;
      }
      await googleOAuthService.unlinkGoogle(req.user.id);
      sendSuccess(res, { unlinked: true }, 'Google account unlinked.');
    } catch (err) {
      next(err);
    }
  }

  public async setOrChangePassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        sendError(res, 'UNAUTHORIZED', 'Authentication required.', 401);
        return;
      }
      const parsed = setPasswordSchema.parse(req.body);
      const user = await prisma.user.findUnique({ where: { id: req.user.id } });
      if (!user) {
        sendError(res, 'UNAUTHORIZED', 'User not found.', 401);
        return;
      }
      if (user.passwordHash) {
        const ok = parsed.currentPassword
          ? await verifyPassword(user.passwordHash, parsed.currentPassword)
          : false;
        if (!ok) {
          sendError(res, 'INVALID_CREDENTIALS', 'Current password is incorrect.', 401);
          return;
        }
      }
      const passwordHash = await hashPassword(parsed.newPassword);
      await prisma.$transaction([
        prisma.user.update({ where: { id: user.id }, data: { passwordHash } }),
        prisma.userAuthIdentity.upsert({
          where: { uq_auth_identity_user_provider: { userId: user.id, provider: 'LOCAL' } },
          update: { providerEmail: user.email, emailVerified: user.isEmailVerified },
          create: {
            userId: user.id,
            provider: 'LOCAL',
            providerSubject: user.id,
            providerEmail: user.email,
            emailVerified: user.isEmailVerified,
          },
        }),
      ]);
      sendSuccess(res, { updated: true }, 'Password saved.');
    } catch (err) {
      next(err);
    }
  }

  public async deleteAccountWithCleanup(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        sendError(res, 'UNAUTHORIZED', 'Authentication required.', 401);
        return;
      }
      const user = await prisma.user.findUnique({ where: { id: req.user.id } });
      if (!user) {
        sendError(res, 'UNAUTHORIZED', 'User not found.', 401);
        return;
      }
      if (user.passwordHash) {
        const supplied = String(req.body?.password || '');
        const valid = supplied ? await verifyPassword(user.passwordHash, supplied) : false;
        if (!valid) {
          sendError(res, 'INVALID_CREDENTIALS', 'Current password is required to delete account.', 401);
          return;
        }
      }

      await vaultService.deleteAllForUser(user.id);

      const memberships = await prisma.organizationMember.findMany({
        where: { userId: user.id },
        select: { organizationId: true },
      });

      await prisma.$transaction(async (tx) => {
        await tx.user.delete({ where: { id: user.id } });
        for (const m of memberships) {
          const remaining = await tx.organizationMember.count({
            where: { organizationId: m.organizationId },
          });
          if (remaining === 0) {
            await tx.organization.delete({ where: { id: m.organizationId } });
          }
        }
      });

      const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
      await securityEmailOutboxService.enqueueAndDispatch({
        userId: null,
        purpose: 'ACCOUNT_DELETED',
        recipientEmail: user.email,
        subject: 'Agree2Met Account Deleted',
        html: emailService.getBaseHtmlTemplate(
          'Account Deleted',
          '<p>Your Agree2Met account and personal documents have been deleted.</p>',
        ),
        text: 'Your Agree2Met account and personal documents have been deleted.',
        deliveryKey: securityEmailOutboxService.buildDeliveryKey('ACCOUNT_DELETED', user.id, hashToken(user.id)),
        expiresAt,
      });

      sendSuccess(res, { deleted: true }, 'Account deleted.');
    } catch (err) {
      next(err);
    }
  }
}

export const betaAuthController = new BetaAuthController();

import crypto from 'node:crypto';
import { OAuth2Client, CodeChallengeMethod } from 'google-auth-library';
import { prisma } from '../config/db.js';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { hashToken, generateRandomToken, generateCsrfToken, signAccessToken } from '../utils/crypto.util.js';
import { AppError, BadRequestError, UnauthorizedError } from '../errors/app-error.js';
import { assertBetaEnrollmentAllowed } from './beta-enrollment.service.js';

export const OAUTH_TX_COOKIE_NAME = 'oauth_tx';
const OAUTH_TX_TTL_MS = 10 * 60 * 1000; // 10 minutes
const GOOGLE_ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);

export interface OAuthTransaction {
  state: string;
  nonce: string;
  codeVerifier: string;
  linkUserId?: string;
  exp: number;
  txId: string;
}

export interface VerifiedGoogleClaims {
  sub: string;
  email: string;
  emailVerified: boolean;
  givenName: string;
  familyName: string;
  name: string;
  nonce?: string;
  iss: string;
  aud: string;
  exp: number;
}

export interface GoogleOAuthClientAdapter {
  generateAuthUrl(params: {
    state: string;
    nonce: string;
    codeChallenge: string;
  }): string;
  exchangeCodeAndVerifyIdToken(params: {
    code: string;
    codeVerifier: string;
    expectedNonce: string;
  }): Promise<VerifiedGoogleClaims>;
}

function getTxSigningKey(): Buffer {
  // Derive an isolated purpose-scoped HMAC key from JWT_REFRESH_SECRET (survives Render restarts).
  return crypto
    .createHmac('sha256', env.JWT_REFRESH_SECRET)
    .update('agree2met:oauth_tx:v1')
    .digest();
}

export function sealOAuthTransaction(tx: OAuthTransaction): string {
  const payload = Buffer.from(JSON.stringify(tx), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getTxSigningKey()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function openOAuthTransaction(rawCookie: string | undefined): OAuthTransaction | null {
  if (!rawCookie || typeof rawCookie !== 'string') return null;
  const dotIdx = rawCookie.indexOf('.');
  if (dotIdx <= 0) return null;
  const payload = rawCookie.slice(0, dotIdx);
  const sig = rawCookie.slice(dotIdx + 1);
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getTxSigningKey())
    .update(payload)
    .digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as OAuthTransaction;
    if (
      !parsed ||
      typeof parsed.state !== 'string' ||
      typeof parsed.nonce !== 'string' ||
      typeof parsed.codeVerifier !== 'string' ||
      typeof parsed.exp !== 'number' ||
      typeof parsed.txId !== 'string'
    ) {
      return null;
    }
    if (parsed.exp <= Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function createPkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier, 'ascii').digest('base64url');
  return { codeVerifier, codeChallenge };
}

function createOfficialGoogleAdapter(): GoogleOAuthClientAdapter {
  const client = new OAuth2Client({
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    redirectUri: env.GOOGLE_REDIRECT_URI,
  });

  return {
    generateAuthUrl({ state, nonce, codeChallenge }) {
      return client.generateAuthUrl({
        access_type: 'online',
        scope: ['openid', 'email', 'profile'],
        prompt: 'select_account',
        state,
        nonce,
        code_challenge: codeChallenge,
        code_challenge_method: CodeChallengeMethod.S256,
        include_granted_scopes: false,
      });
    },
    async exchangeCodeAndVerifyIdToken({ code, codeVerifier, expectedNonce }) {
      const { tokens } = await client.getToken({
        code,
        codeVerifier,
        redirect_uri: env.GOOGLE_REDIRECT_URI,
      });
      if (!tokens.id_token) {
        throw new UnauthorizedError('Google did not return an ID token.');
      }

      // Official Google library validates signature against Google's JWKS, iss, aud, and exp.
      const ticket = await client.verifyIdToken({
        idToken: tokens.id_token,
        audience: env.GOOGLE_CLIENT_ID,
      });
      const payload = ticket.getPayload();
      if (!payload || !payload.sub || !payload.email) {
        throw new UnauthorizedError('Google ID token payload is incomplete.');
      }

      const iss = String(payload.iss ?? '');
      if (!GOOGLE_ISSUERS.has(iss)) {
        throw new UnauthorizedError('Invalid Google ID token issuer.');
      }

      const aud = String(payload.aud ?? '');
      if (aud !== env.GOOGLE_CLIENT_ID) {
        throw new UnauthorizedError('Invalid Google ID token audience.');
      }

      const exp = Number(payload.exp ?? 0);
      if (!Number.isFinite(exp) || exp * 1000 <= Date.now()) {
        throw new UnauthorizedError('Google ID token has expired.');
      }

      // Constant-time nonce verification (prevents replay / mix-up attacks).
      const gotNonce = String(payload.nonce ?? '');
      const a = crypto.createHash('sha256').update(gotNonce).digest();
      const b = crypto.createHash('sha256').update(expectedNonce).digest();
      if (!gotNonce || !crypto.timingSafeEqual(a, b)) {
        throw new UnauthorizedError('Invalid Google ID token nonce.');
      }

      return {
        sub: payload.sub,
        email: payload.email.toLowerCase().trim(),
        emailVerified: Boolean(payload.email_verified),
        givenName: (payload.given_name ?? '').trim().slice(0, 100) || 'User',
        familyName: (payload.family_name ?? '').trim().slice(0, 100) || '',
        name: (payload.name ?? '').trim().slice(0, 200),
        nonce: payload.nonce,
        iss,
        aud,
        exp,
      };
    },
  };
}

export class GoogleOAuthService {
  private readonly adapterFactory: () => GoogleOAuthClientAdapter;

  constructor(adapterFactory?: () => GoogleOAuthClientAdapter) {
    this.adapterFactory = adapterFactory ?? createOfficialGoogleAdapter;
  }

  public isEnabled(): boolean {
    return env.GOOGLE_OAUTH_ENABLED;
  }

  private assertEnabled(): void {
    if (!env.GOOGLE_OAUTH_ENABLED) {
      throw new AppError('Google sign-in is not enabled.', 404, 'GOOGLE_OAUTH_DISABLED');
    }
  }

  public startFlow(options?: { linkUserId?: string }): {
    authUrl: string;
    cookieValue: string;
  } {
    this.assertEnabled();
    const { codeVerifier, codeChallenge } = createPkcePair();
    const tx: OAuthTransaction = {
      state: generateRandomToken(24),
      nonce: generateRandomToken(24),
      codeVerifier,
      linkUserId: options?.linkUserId,
      exp: Date.now() + OAUTH_TX_TTL_MS,
      txId: crypto.randomUUID(),
    };
    const authUrl = this.adapterFactory().generateAuthUrl({
      state: tx.state,
      nonce: tx.nonce,
      codeChallenge,
    });
    return { authUrl, cookieValue: sealOAuthTransaction(tx) };
  }

  public async handleCallback(params: {
    code: string;
    state: string;
    rawTxCookie: string | undefined;
    userAgent?: string;
    ipAddress?: string;
  }): Promise<
    | { outcome: 'authenticated'; accessToken: string; refreshToken: string; csrfToken: string; userId: string }
    | { outcome: 'link_required' }
    | { outcome: 'linked'; userId: string }
    | { outcome: 'enrollment_closed' }
  > {
    this.assertEnabled();

    if (!params.code || !params.state) {
      throw new BadRequestError('Missing OAuth authorization code or state.');
    }

    const tx = openOAuthTransaction(params.rawTxCookie);
    if (!tx) {
      throw new UnauthorizedError('Invalid or expired OAuth transaction.');
    }

    // Constant-time state check
    const sa = crypto.createHash('sha256').update(params.state).digest();
    const sb = crypto.createHash('sha256').update(tx.state).digest();
    if (!crypto.timingSafeEqual(sa, sb)) {
      throw new UnauthorizedError('OAuth state verification failed.');
    }

    // Atomic server-side one-time consumption BEFORE token exchange.
    // Prevents callback/cookie replay even across concurrent requests or server restarts.
    await prisma.oauthConsumedTransaction
      .deleteMany({ where: { expiresAt: { lt: new Date() } } })
      .catch(() => {});

    try {
      await prisma.oauthConsumedTransaction.create({
        data: {
          txId: tx.txId,
          expiresAt: new Date(tx.exp),
        },
      });
    } catch (err: unknown) {
      const prismaCode = (err as { code?: string })?.code;
      if (prismaCode === 'P2002') {
        throw new AppError('OAuth transaction has already been consumed.', 401, 'OAUTH_TX_REPLAYED');
      }
      throw err;
    }

    const claims = await this.adapterFactory().exchangeCodeAndVerifyIdToken({
      code: params.code,
      codeVerifier: tx.codeVerifier,
      expectedNonce: tx.nonce,
    });

    if (!claims.emailVerified) {
      throw new UnauthorizedError('Google email address must be verified.');
    }

    // Explicit authenticated account-linking path (never auto-links on email alone).
    if (tx.linkUserId) {
      const targetUser = await prisma.user.findUnique({ where: { id: tx.linkUserId } });
      if (!targetUser) {
        throw new UnauthorizedError('Account linking target no longer exists.');
      }

      const existingSub = await prisma.userAuthIdentity.findUnique({
        where: {
          uq_auth_identity_provider_subject: {
            provider: 'GOOGLE',
            providerSubject: claims.sub,
          },
        },
      });
      if (existingSub && existingSub.userId !== targetUser.id) {
        throw new AppError(
          'This Google account is already linked to another Agree2Met account.',
          409,
          'OAUTH_IDENTITY_CONFLICT',
        );
      }

      await prisma.userAuthIdentity.upsert({
        where: {
          uq_auth_identity_user_provider: {
            userId: targetUser.id,
            provider: 'GOOGLE',
          },
        },
        update: {
          providerSubject: claims.sub,
          providerEmail: claims.email,
          emailVerified: claims.emailVerified,
          lastUsedAt: new Date(),
        },
        create: {
          userId: targetUser.id,
          provider: 'GOOGLE',
          providerSubject: claims.sub,
          providerEmail: claims.email,
          emailVerified: claims.emailVerified,
          lastUsedAt: new Date(),
        },
      });

      logger.info({ userId: targetUser.id }, 'Google account explicitly linked');
      return { outcome: 'linked', userId: targetUser.id };
    }

    // 1. Existing linked Google identity -> login
    const identity = await prisma.userAuthIdentity.findUnique({
      where: {
        uq_auth_identity_provider_subject: {
          provider: 'GOOGLE',
          providerSubject: claims.sub,
        },
      },
      include: { user: { include: { profile: true } } },
    });

    if (identity) {
      if (identity.user.lockedUntil && identity.user.lockedUntil > new Date()) {
        throw new AppError('Account is temporarily locked.', 423, 'ACCOUNT_LOCKED');
      }
      await prisma.userAuthIdentity.update({
        where: { id: identity.id },
        data: { lastUsedAt: new Date(), providerEmail: claims.email, emailVerified: claims.emailVerified },
      });
      const tokens = await this.issueSession(identity.user.id, identity.user.email, params.userAgent, params.ipAddress);
      return { outcome: 'authenticated', userId: identity.user.id, ...tokens };
    }

    // 2. Existing user with matching email NOT linked to this Google sub -> refuse auto-link!
    const existingByEmail = await prisma.user.findUnique({
      where: { email: claims.email },
      select: { id: true },
    });
    if (existingByEmail) {
      logger.info({ userId: existingByEmail.id }, 'Google sign-in refused auto-link for existing email');
      return { outcome: 'link_required' };
    }

    // 3. New account creation (subject to atomic bounded beta enrollment!)
    const createdUser = await prisma.$transaction(async (txDb) => {
      const allowed = await assertBetaEnrollmentAllowed(txDb, { email: claims.email });
      if (!allowed) return null;

      const user = await txDb.user.create({
        data: {
          email: claims.email,
          passwordHash: null,
          authProvider: 'GOOGLE',
          providerId: claims.sub,
          isEmailVerified: true,
          lastLoginAt: new Date(),
        },
      });

      await txDb.userProfile.create({
        data: {
          userId: user.id,
          firstName: claims.givenName,
          lastName: claims.familyName || 'User',
          displayName: claims.name || `${claims.givenName} ${claims.familyName}`.trim(),
        },
      });

      const orgSlug = `personal-${user.id.slice(0, 8)}-${crypto.randomBytes(3).toString('hex')}`;
      const org = await txDb.organization.create({
        data: {
          name: `${claims.givenName}'s Workspace`,
          slug: orgSlug,
          billingEmail: claims.email,
        },
      });

      await txDb.organizationMember.create({
        data: {
          organizationId: org.id,
          userId: user.id,
          role: 'OWNER',
        },
      });

      await txDb.userAuthIdentity.create({
        data: {
          userId: user.id,
          provider: 'GOOGLE',
          providerSubject: claims.sub,
          providerEmail: claims.email,
          emailVerified: true,
          lastUsedAt: new Date(),
        },
      });

      return user;
    });

    if (!createdUser) {
      return { outcome: 'enrollment_closed' };
    }

    const tokens = await this.issueSession(createdUser.id, createdUser.email, params.userAgent, params.ipAddress);
    return { outcome: 'authenticated', userId: createdUser.id, ...tokens };
  }

  public async unlinkGoogle(userId: string): Promise<void> {
    const [user, googleIdentity] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } }),
      prisma.userAuthIdentity.findUnique({
        where: {
          uq_auth_identity_user_provider: { userId, provider: 'GOOGLE' },
        },
      }),
    ]);

    if (!googleIdentity) {
      throw new AppError('No Google account is linked.', 404, 'OAUTH_NOT_LINKED');
    }
    if (!user?.passwordHash) {
      throw new AppError(
        'Cannot unlink Google before setting a local password.',
        409,
        'LAST_LOGIN_METHOD',
      );
    }

    await prisma.userAuthIdentity.delete({ where: { id: googleIdentity.id } });
  }

  public async listIdentities(userId: string) {
    const [user, rows] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } }),
      prisma.userAuthIdentity.findMany({
        where: { userId },
        select: { provider: true, providerEmail: true, emailVerified: true, linkedAt: true, lastUsedAt: true },
      }),
    ]);

    return {
      hasPassword: Boolean(user?.passwordHash),
      identities: rows,
    };
  }

  private async issueSession(
    userId: string,
    email: string,
    userAgent?: string,
    ipAddress?: string,
  ): Promise<{ accessToken: string; refreshToken: string; csrfToken: string }> {
    const rawRefreshToken = generateRandomToken(40);
    const refreshTokenHash = hashToken(rawRefreshToken);
    const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

    const session = await prisma.userSession.create({
      data: {
        userId,
        refreshTokenHash,
        userAgent: (userAgent || '').slice(0, 500) || null,
        ipAddress: (ipAddress || '').slice(0, 45) || null,
        expiresAt,
      },
    });

    await prisma.user.update({
      where: { id: userId },
      data: { lastLoginAt: new Date() },
    });

    const accessToken = signAccessToken({
      userId,
      sessionId: session.id,
      email,
    });
    const csrfToken = generateCsrfToken();

    return { accessToken, refreshToken: rawRefreshToken, csrfToken };
  }
}

export const googleOAuthService = new GoogleOAuthService();
